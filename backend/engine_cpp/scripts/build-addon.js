'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');

/**
 * Build target:
 *   node scripts/build-addon.js                 -> host Node ABI (unit tests)
 *   node scripts/build-addon.js --electron      -> installed Electron ABI (app)
 *   node scripts/build-addon.js --electron 45.3.0
 *
 * The two targets cannot share one binary. A .node file imports the N-API
 * symbols from the executable that loads it (`node.exe` or `electron.exe`), so
 * each target gets its own output directory:
 *
 *   build/Release/          -> loaded by `node` (engine_cpp tests)
 *   build/Release-electron/ -> loaded by Electron (the app)
 */
function outputDir(wantsElectronTarget, wantsPackagedTarget) {
  if (wantsPackagedTarget) return path.join(rootDir, 'build', 'Release-packaged');
  return path.join(rootDir, 'build', wantsElectronTarget ? 'Release-electron' : 'Release');
}
function argValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  const next = process.argv[index + 1];
  return next && !next.startsWith('--') ? next : true;
}

function readElectronVersion() {
  const packagePath = path.resolve(
    rootDir,
    '..',
    '..',
    'frontend',
    'node_modules',
    'electron',
    'package.json'
  );
  if (fs.existsSync(packagePath)) {
    try {
      return JSON.parse(fs.readFileSync(packagePath, 'utf8')).version;
    } catch (_) {
      // fall through
    }
  }
  return null;
}

const electronFlag = argValue('--electron');
const packagedFlag = argValue('--packaged');
const wantsPackaged = packagedFlag !== null;
const wantsElectron = electronFlag !== null || wantsPackaged;
const customHostExe = argValue('--host-exe');
const targetVersion = wantsElectron
  ? typeof electronFlag === 'string'
    ? electronFlag
    : typeof packagedFlag === 'string'
      ? packagedFlag
      : readElectronVersion()
  : process.versions.node;

function tryNodeGyp() {
  const gypArgs = ['node-gyp', 'configure'];
  if (wantsElectron) {
    gypArgs.push(`--target=${targetVersion}`, '--dist-url=https://electronjs.org/headers', '--arch=x64');
  }

  const npmExec = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const cfg = spawnSync(npmExec, gypArgs, {
    cwd: rootDir,
    stdio: 'pipe',
    shell: process.platform === 'win32',
  });
  if (cfg.status !== 0) {
    return false;
  }
  const rebuild = spawnSync(npmExec, ['node-gyp', 'rebuild'], {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (rebuild.status !== 0) {
    process.exit(rebuild.status || 1);
  }
  return true;
}

function findNodeGypCache(version) {
  const bases = [
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'node-gyp', 'Cache') : null,
    process.env.USERPROFILE ? path.join(process.env.USERPROFILE, '.node-gyp') : null,
  ].filter(Boolean);

  for (const base of bases) {
    const verDir = path.join(base, version);
    const incDir = path.join(verDir, 'include', 'node');
    // Node caches under x64/, Electron caches under win-x64/.
    const libPath = [path.join(verDir, 'x64', 'node.lib'), path.join(verDir, 'win-x64', 'node.lib')].find(
      (candidate) => fs.existsSync(candidate)
    );
    if (fs.existsSync(incDir) && libPath) {
      return { incDir, libPath };
    }
  }
  return null;
}

function ensureElectronHeaders(version) {
  if (findNodeGypCache(version)) return;
  console.log(`[cosmic-engine] Downloading Electron ${version} headers...`);
  const npmExec = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const result = spawnSync(
    npmExec,
    [
      'node-gyp',
      'install',
      `--target=${version}`,
      '--dist-url=https://electronjs.org/headers',
      '--arch=x64',
    ],
    { cwd: rootDir, stdio: 'inherit', shell: process.platform === 'win32' }
  );
  if (result.status !== 0) {
    console.error('[cosmic-engine] Could not install Electron headers.');
    process.exit(result.status || 1);
  }
}

/**
 * MSVC-only crutch we do not have: node-gyp normally delay-loads `node.exe`
 * and hooks the loader so the host executable satisfies the imports. Without
 * MSVC we cannot use `delayimp`, so instead we link against an import library
 * whose DLL name is the *host executable that will load the addon*
 * (`electron.exe` for the app, `node.exe` for unit tests).
 *
 * Electron exports every `napi_*` symbol from `electron.exe`, so a static
 * import of `electron.exe` resolves as soon as the addon is loaded there.
 * Linking the stock `node.lib` instead bakes in `node.exe` as the import DLL,
 * which no Electron process provides - the loader then fails the addon inside
 * `DllMain` and Electron dies before the first window.
 */
function findLlvmTool(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;

  const clangDir = (() => {
    try {
      const found = execFileSync(process.platform === 'win32' ? 'where.exe' : 'which', ['clang++'], {
        encoding: 'utf8',
        windowsHide: true,
      })
        .split(/\r?\n/)[0]
        .trim();
      return found ? path.dirname(found) : null;
    } catch (_) {
      return null;
    }
  })();

  if (clangDir) {
    const sibling = path.join(clangDir, exe);
    if (fs.existsSync(sibling)) return sibling;
  }

  try {
    const found = execFileSync(process.platform === 'win32' ? 'where.exe' : 'which', [name], {
      encoding: 'utf8',
      windowsHide: true,
    })
      .split(/\r?\n/)[0]
      .trim();
    if (found && fs.existsSync(found)) return found;
  } catch (_) {
    // fall through
  }

  return null;
}

function makeHostImportLibrary(cache, hostExe, buildReleaseDir) {
  const nm = findLlvmTool('llvm-nm');
  const dlltool = findLlvmTool('llvm-dlltool');
  if (!nm || !dlltool) {
    console.error(
      '[cosmic-engine] llvm-nm / llvm-dlltool not found. Install LLVM or Visual Studio Build Tools.'
    );
    process.exit(1);
  }

  const nmOut = execFileSync(nm, [cache.libPath], {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  const symbols = new Set();
  for (const line of nmOut.split(/\r?\n/)) {
    const match = line.trim().match(/^[0-9a-fA-F]+\s+\w\s+__imp_(napi_[A-Za-z0-9_]+|node_api_[A-Za-z0-9_]+)$/);
    if (match) symbols.add(match[1]);
  }

  if (symbols.size === 0) {
    console.error(`[cosmic-engine] No N-API imports found in ${cache.libPath}`);
    process.exit(1);
  }

  const safeTag = hostExe.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const defPath = path.join(buildReleaseDir, `napi-${safeTag}.def`);
  const libPath = path.join(buildReleaseDir, `libnapi-${safeTag}.a`);
  const defBody = [
    `LIBRARY "${hostExe}"`,
    'EXPORTS',
    ...[...symbols].sort().map((name) => `  ${name}`),
    '',
  ].join('\n');
  fs.writeFileSync(defPath, defBody, 'utf8');

  execFileSync(dlltool, ['-m', 'i386:x86-64', '-d', defPath, '-l', libPath], {
    cwd: rootDir,
    stdio: 'inherit',
    windowsHide: true,
  });

  console.log(
    `[cosmic-engine] Host import library for ${hostExe} (${symbols.size} N-API symbols)`
  );
  return libPath;
}

function buildWithClangWin() {
  const cache = findNodeGypCache(targetVersion);
  if (!cache) {
    console.error(
      `Missing cached node headers/node.lib for ${
        wantsElectron ? `Electron ${targetVersion}` : `Node v${targetVersion}`
      }`
    );
    process.exit(1);
  }
  const napiPkgDir = path.resolve(rootDir, 'node_modules', 'node-addon-api');
  const napiInc = (() => {
    try {
      const resolved = require(napiPkgDir).include_dir;
      const absolute = path.resolve(rootDir, resolved);
      if (fs.existsSync(path.join(absolute, 'napi.h'))) return absolute;
    } catch (_) {
      // fall through
    }
    return napiPkgDir;
  })();
  if (!fs.existsSync(path.join(napiInc, 'napi.h'))) {
    console.error(
      `[cosmic-engine] napi.h not found in ${napiInc}. Run "npm install" in backend/engine_cpp.`
    );
    process.exit(1);
  }
  const buildReleaseDir = outputDir(wantsElectron, wantsPackaged);
  const outputAddon = path.join(buildReleaseDir, 'cosmic_engine.node');
  fs.mkdirSync(buildReleaseDir, { recursive: true });

  const hostExe =
    typeof customHostExe === 'string'
      ? customHostExe
      : wantsPackaged
        ? 'Cosmic Nix.exe'
        : wantsElectron
          ? 'electron.exe'
          : 'node.exe';
  const importLib = makeHostImportLibrary(cache, hostExe, buildReleaseDir);

  const args = [
    '-std=c++20',
    '-O3',
    '-shared',
    '-DBUILDING_NODE_EXTENSION',
    '-DNAPI_VERSION=8',
    '-DNAPI_CPP_EXCEPTIONS',
    '-DCOSMIC_HAS_CUDA=1',
    '-DCOSMIC_CUDA_DYNAMIC=1',
    '-I' + cache.incDir,
    '-I' + napiInc,
    '-I' + path.join(rootDir, 'src'),
    path.join(rootDir, 'src', 'engine_main.cpp'),
    path.join(rootDir, 'src', 'cpu_pipeline.cpp'),
    path.join(rootDir, 'src', 'cuda_nvrtc_pipeline.cpp'),
    path.join(rootDir, 'src', 'shared_texture_win.cpp'),
    importLib,
    '-static',
    '-lpthread',
    '-o',
    outputAddon,
  ];
  console.log(
    `[cosmic-engine] Compiling via clang++ for ${
      wantsElectron ? `Electron ${targetVersion}` : `Node ${targetVersion}`
    }...`
  );
  execFileSync('clang++', args, { cwd: rootDir, stdio: 'inherit' });
  console.log('[cosmic-engine] Built', outputAddon);
}

if (wantsElectron) {
  if (!targetVersion) {
    console.error('[cosmic-engine] Could not determine the Electron version.');
    process.exit(1);
  }
  ensureElectronHeaders(targetVersion);
}

if (!tryNodeGyp()) {
  if (process.platform === 'win32') {
    buildWithClangWin();
  } else {
    console.error('[cosmic-engine] node-gyp configure failed.');
    process.exit(1);
  }
} else if (wantsElectron) {
  // node-gyp always writes build/Release. Keep Electron/Packaged copies separate so a
  // later `npm run build` (host Node, for the unit tests) cannot overwrite the
  // binary the app loads.
  const built = path.join(rootDir, 'build', 'Release', 'cosmic_engine.node');
  const target = path.join(outputDir(true, wantsPackaged), 'cosmic_engine.node');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(built, target);
  console.log('[cosmic-engine] Copied to', target);
}
