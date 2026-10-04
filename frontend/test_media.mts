import { mediaEngine, getMediaSnapshot } from './src/engines/mediaEngine';
import { getFolderSnapshot } from './src/engines/folderEngine';
import { getCompSnapshot } from './src/engines/compEngine';

console.log('folders:', JSON.stringify(getFolderSnapshot()));
console.log('media-init:', JSON.stringify(getMediaSnapshot()));

const a = mediaEngine.addFootage({ name: 'intro', filePath: '/v/intro.mp4', mediaType: 'video', hasAlpha: true, colorSpace: 'Rec.709', frameRateMode: 'source' } as any);
const b = mediaEngine.addFootage({ name: 'bg', filePath: '/v/bg.mp4', mediaType: 'video', hasAlpha: false, colorSpace: 'Rec.709', frameRateMode: 'source' } as any);
mediaEngine.setMissing(a.id, 'missing');
mediaEngine.setProxy(b.id, '/v/bg_proxy.mp4');
console.log('media-after:', JSON.stringify(getMediaSnapshot()));
console.log('missing-list:', JSON.stringify(mediaEngine.findMissingAssets().map(x => x.name)));

mediaEngine.relink(a.id, '/v/intro2.mp4');
console.log('media-after-relink:', JSON.stringify(getMediaSnapshot()));
console.log('relinked-filePath:', mediaEngine.getFootage(a.id)?.filePath);
console.log('relinked-status:', mediaEngine.getFootage(a.id)?.status);

// Phase 6: interpretation (conform fps w/o touching file), proxy profile, collect/archive
const p = mediaEngine.applyProxyProfile(a.id, { name: 'low', proxyPath: '/v/intro_proxy.mp4', status: 'created', codec: 'h264', width: 640, height: 360 });
console.log('after-proxy:', JSON.stringify(getMediaSnapshot()));
const it = mediaEngine.interpretFootage(a.id, { frameRate: 24, width: 1920, height: 1080, pixelAspect: 1.0, alphaMode: 'premultiplied', removePulldown: true });
console.log('interpreted:', it?.frameRateMode, it?.interpretFrameRate, it?.removePulldown, it?.alphaMode);
const collected = mediaEngine.collectFiles('/gathered');
console.log('collected:', JSON.stringify(collected.map(c => `${c.from}->${c.to}`)));
console.log('paths-after-collect:', mediaEngine.getFootage(a.id)!.filePath, mediaEngine.getFootage(b.id)!.filePath);
const archived = mediaEngine.archive('/archive');
console.log('archived:', archived.archived);

// Phase 7 — composition engine
import { compEngine } from './src/engines/compEngine';
const c = compEngine.createComp({ name: 'Main', duration: 12.5 });
console.log('comp-init:', JSON.stringify(getCompSnapshot()));
console.log('comp-defaults:', c.frameRate, c.width, c.height, c.bgColor, c.workAreaStart, c.workAreaDuration);
console.log('frames->sec(600,24):', compEngine.framesToSeconds(600, 24));
console.log('sec->frames(12.5,24):', compEngine.secondsToFrames(12.5, 24));
console.log('compFrameCount:', compEngine.compFrameCount(c));
compEngine.setWorkArea(c.id, 2, 5);
console.log('workArea-after:', c.workAreaStart, c.workAreaDuration, 'frames:', compEngine.workAreaFrameCount(c));
const d = compEngine.duplicateComp(c.id)!;
console.log('duplicate:', d.name, d.id !== c.id, d.duration);

// Phase 8 — nested compositions & precomp graph
const A = compEngine.createComp({ name: 'A' }).id;
const B = compEngine.createComp({ name: 'B' }).id;
const C = compEngine.createComp({ name: 'C' }).id;
compEngine.nest(A, B); compEngine.nest(B, C);
console.log('nestedOf A:', compEngine.nestedOf(A).length);
console.log('parentsOf C:', compEngine.parentsOf(C).length);
console.log('hasCycle-chain:', compEngine.hasCycle());
console.log('depth A:', compEngine.depth(A), 'depth C:', compEngine.depth(C));
compEngine.markReusable(A);
console.log('reusable A:', compEngine.isReusable(A));
compEngine.nest(C, A);
console.log('hasCycle-cycle:', compEngine.hasCycle());


