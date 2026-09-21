1101|        lucide.createIcons();
1102|
1103|        // --- GLOBAL STATE ---
1104|        const state = {
1105|            panX: -4500, panY: -4800, zoom: 1,
1106|            isPanning: false, startX: 0, startY: 0,
1107|            nodes: [], connections: [],
1108|            playheadX: 284, isPlaying: false,
1109|            safeMargins: false,
1110|            // Wiring State
1111|            isWiring: false, wireStartNode: null, wireStartPort: null
1112|        };
1113|
1114|        // --- API CLIENT ---
1115|        const API_BASE = window.location.origin;
1116|        async function api(path, options = {}) {
1117|            const url = API_BASE + path;
1118|            const config = {
1119|                headers: { 'Content-Type': 'application/json' },
1120|                ...options
1121|            };
1122|            if (options.body && typeof options.body === 'object') {
1123|                config.body = JSON.stringify(options.body);
1124|            }
1125|            const resp = await fetch(url, config);
1126|            const data = await resp.json();
1127|            if (!resp.ok) {
1128|                console.error('API Error', path, data);
1129|                showToast('API Error: ' + (data.error || 'Unknown error'), 'error');
1130|                return null;
1131|            }
1132|            return data;
1133|        }
1134|        function apiGet(path) { return api(path, { method: 'GET' }); }
1135|        function apiPost(path, body) { return api(path, { method: 'POST', body }); }
1136|        function apiPut(path, body) { return api(path, { method: 'PUT', body }); }
1137|        function apiDelete(path) { return api(path, { method: 'DELETE' }); }
1138|
1139|        // --- PROJECT STATE ---
1140|        let currentProjectId = null;
1141|        let currentProject = null;
1142|
1143|        let contextX = 0, contextY = 0; // For spawning nodes via menu
1144|
1145|        // --- COMPOSITING LOGIC ENGINE ---
1146|        // Rules defining what can connect to what based on professional NLE/VFX workflows
1147|        const nodeRules = {
1148|            'media': { allowed: ['fx', 'transition', 'color', 'media'], desc: 'A-Roll/B-Roll' },
1149|            'text': { allowed: ['fx', 'transition', 'color'], desc: 'Typography' },
1150|            'fx': { allowed: ['fx', 'transition', 'color'], desc: 'Visual Effects' },
1151|            'color': { allowed: ['fx', 'transition'], desc: 'Color Grading' },
1152|            'audio': { allowed: ['audio_fx', 'media'], desc: 'SFX / Score' },
1153|            '3d': { allowed: ['media', 'text', 'solid'], desc: '3D Camera/Light' },
1154|            'null': { allowed: ['media', 'text', '3d', 'solid', 'null'], desc: 'Null Controller' },
1155|            'solid': { allowed: ['fx', 'transition', 'color'], desc: 'Solid Layer' },
1156|            'transition': { allowed: ['media', 'text'], desc: 'Transition' }
1157|        };
1158|
1159|        function getNodeColor(type) {
1160|            switch(type) {
1161|                case 'media': return '#0A84FF'; // Blue
1162|                case 'text': return '#FF9F1C'; // Orange
1163|                case 'fx': return '#BF5AF2'; // Purple
1164|                case 'color': return '#FF375F'; // Pink/Red
1165|                case '3d': return '#32ADE6'; // Cyan
1166|                case 'null': return '#8E8E93'; // Gray
1167|                case 'audio': return '#28BC4E'; // Green
1168|                case 'solid': return '#E5E5EA'; // White-ish
1169|                case 'transition': return '#FFD60A'; // Yellow
1170|                default: return '#ffffff';
1171|            }
1172|        }
1173|
1174|        function validateConnection(sourceType, targetType) {
1175|            return nodeRules[sourceType] && nodeRules[sourceType].allowed.includes(targetType);
1176|        }
1177|
1178|        function getConnectionErrorMessage(sourceType, targetType) {
1179|            if (sourceType === 'audio' && ['fx', 'color', '3d', 'solid'].includes(targetType)) {
1180|                return "Audio layers cannot receive visual effects or 3D transforms.";
1181|            }
1182|            if (['fx', 'color'].includes(sourceType) && ['null', 'audio'].includes(targetType)) {
1183|                return "Visual effects cannot be applied to Null objects or Audio tracks.";
1184|            }
1185|            if (sourceType === '3d' && ['fx', 'audio', 'color'].includes(targetType)) {
1186|                return "Cameras and Lights control 3D space. They do not accept 2D filters.";
1187|            }
1188|            if (targetType === 'null' && sourceType !== 'null') {
1189|                return "Nulls are controllers (Parents). You link layers TO Nulls, not the other way around.";
1190|            }
1191|            return `Cannot route ${nodeRules[sourceType]?.desc || sourceType} into ${nodeRules[targetType]?.desc || targetType}. Invalid compositing flow.`;
1192|        }
1193|
1194|        const els = {
1195|            viewport: document.getElementById('canvas-viewport'),
1196|            content: document.getElementById('canvas-content'),
1197|            svgLayer: document.getElementById('completed-wires'),
1198|            playhead: document.getElementById('playhead'),
1199|            timecode: document.getElementById('main-timecode'),
1200|            playIcon: document.getElementById('play-icon'),
1201|            previewWindow: document.getElementById('preview-monitor'),
1202|            previewHeader: document.getElementById('preview-header')
1203|        };
1204|
1205|        const canvasMenu = document.getElementById('canvas-context-menu');
1206|        const nodeMenu = document.getElementById('node-context-menu');
1207|
1208|        function hideContextMenus() {
1209|            canvasMenu.style.display = 'none';
1210|            nodeMenu.style.display = 'none';
1211|        }
1212|
1213|        document.addEventListener('click', hideContextMenus);
1214|
1215|        els.viewport.addEventListener('contextmenu', (e) => {
1216|            e.preventDefault();
1217|            hideContextMenus();
1218|            
1219|            const targetNode = e.target.closest('.workflow-node');
1220|            
1221|            // Calculate coordinates for node spawning factoring in pan/zoom
1222|            const rect = els.viewport.getBoundingClientRect();
1223|            contextX = (e.clientX - rect.left - state.panX) / state.zoom;
1224|            contextY = (e.clientY - rect.top - state.panY) / state.zoom;
1225|
1226|            if (targetNode) {
1227|                nodeMenu.style.left = `${e.clientX}px`;
1228|                nodeMenu.style.top = `${e.clientY}px`;
1229|                nodeMenu.style.display = 'block';
1230|            } else {
1231|                canvasMenu.style.left = `${e.clientX}px`;
1232|                canvasMenu.style.top = `${e.clientY}px`;
1233|                canvasMenu.style.display = 'block';
1234|            }
1235|        });
1236|
1237|        function updateMinimap() {
1238|            const mapContent = document.getElementById('minimap-content');
1239|            const mapViewport = document.getElementById('minimap-viewport');
1240|            
1241|            // Assuming canvas is 10000x10000, minimap is 160x100
1242|            const scaleX = 160 / 10000;
1243|            const scaleY = 100 / 10000;
1244|
1245|            // Sync nodes to minimap (debounced in real app, simplified here)
1246|            mapContent.innerHTML = '';
1247|            document.querySelectorAll('.workflow-node').forEach(node => {
1248|                const x = parseFloat(node.style.left);
1249|                const y = parseFloat(node.style.top);
1250|                const dot = document.createElement('div');
1251|                dot.className = 'minimap-node';
1252|                dot.style.left = `${x * scaleX}px`;
1253|                dot.style.top = `${y * scaleY}px`;
1254|                dot.style.width = '4px'; dot.style.height = '4px';
1255|                if(node.dataset.type === 'text') dot.style.background = '#FF9F1C';
1256|                if(node.dataset.type === '3d') dot.style.background = '#28BC4E';
1257|                mapContent.appendChild(dot);
1258|            });
1259|
1260|            // Update viewport box
1261|            const viewW = els.viewport.clientWidth / state.zoom;
1262|            const viewH = els.viewport.clientHeight / state.zoom;
1263|            
1264|            mapViewport.style.left = `${-state.panX * scaleX}px`;
1265|            mapViewport.style.top = `${-state.panY * scaleY}px`;
1266|            mapViewport.style.width = `${viewW * scaleX}px`;
1267|            mapViewport.style.height = `${viewH * scaleY}px`;
1268|        }
1269|
1270|        // --- PREVIEW WINDOW DRAGGING ---
1271|        let prevDragging = false, prevStartX = 0, prevStartY = 0, prevInitX = 0, prevInitY = 0;
1272|        els.previewHeader.addEventListener('pointerdown', (e) => {
1273|            if(e.button !== 0) return;
1274|            prevDragging = true;
1275|            els.previewHeader.setPointerCapture(e.pointerId);
1276|            prevStartX = e.clientX; prevStartY = e.clientY;
1277|            
1278|            // Get current transform or absolute pos
1279|            const rect = els.previewWindow.getBoundingClientRect();
1280|            const parentRect = els.viewport.getBoundingClientRect();
1281|            prevInitX = rect.left - parentRect.left;
2001|
2002|
2003|// Professional application menus + functional panel toggles
2004|const menuNames=['File','Edit','Composition','Layer','Effect','Tools','View','Window','Preferences','Help'];
2005|const menuItems={
2006|File:['New Project','Open Project…','Save','Save As…','Import Media…','Export / Deliver','Exit'],
2007|Edit:['Undo','Redo','Cut','Copy','Paste','Duplicate','Select All'],
2008|Composition:['New Sequence…','Sequence Settings…','Add Track','Render Preview'],
2009|Layer:['New Text Layer','New Adjustment Layer','New Camera','New Null','Pre-compose','Enable Motion Blur'],
2010|Effect:['Effect Controls','Effects & Presets','Color Grade','Audio Effects'],
2011|Tools:['Selection','Razor','Pen / Mask','Text','Shape','Hand','Zoom'],
2012|View:['Fit','100%','Safe Margins','Guides','Scopes','Full Screen'],
2013|Window:['Project','Source Monitor','Program Monitor','Inspector','Effects','Scopes','Audio Mixer','AI Editor'],
2014|Preferences:['Keyboard Shortcuts','Appearance','Media Cache','GPU / AI Engine'],
2015|Help:['Keyboard Shortcuts','Documentation','System Diagnostics']
2016|};
2017|function runMenuCommand(a){
2018|    if(a==='Keyboard Shortcuts'){openShortcuts();return;}
2019|    if(a.includes('Effects')) togglePanel('effects-panel');
2020|    else if(a.includes('Scopes')) togglePanel('scopes-panel');
2021|    else if(a.includes('Color')) togglePanel('color-panel');
2022|    else if(a.includes('Audio')) togglePanel('audio-panel');
2023|    else if(a.includes('AI')) togglePanel('ai-panel');
2024|    else if(a.includes('Export') || a.includes('Deliver')) showExport();
2025|    else if(a.includes('New Text')) spawnMockNode('text', contextX||4600, contextY||4700, 'Text Layer');
2026|    else if(a.includes('New Camera')) spawnMockNode('3d', contextX||4600, contextY||4700, '3D Camera');
2027|    else if(a.includes('New Null')) spawnMockNode('null', contextX||4600, contextY||4700, 'Null Object');
2028|    else showToast(a+' selected');
2029|}
2030|const topMenu=document.querySelectorAll('nav:first-of-type > div:first-child > div');
2031|topMenu.forEach((item,i)=>{
2032|    item.addEventListener('click',e=>{
2033|        e.stopPropagation();
2034|        const existing=document.querySelector('.menu-pop');
2035|        if(existing && existing.dataset.menu===menuNames[i]){existing.remove();return;}
2036|        document.querySelectorAll('.menu-pop').forEach(x=>x.remove());
2037|        const pop=document.createElement('div');
2038|        pop.className='menu-pop show';
2039|        pop.dataset.menu=menuNames[i];
2040|        pop.style.left=Math.max(4,item.getBoundingClientRect().left)+'px';
2041|        pop.innerHTML=menuItems[menuNames[i]].map(x=>`<div class="menu-row"><span>${x}</span><span class="menu-key">${x.includes('…')?'›':''}</span></div>`).join('');
2042|        document.body.appendChild(pop);
2043|        pop.querySelectorAll('.menu-row').forEach(row=>row.addEventListener('click',()=>{
2044|            runMenuCommand(row.firstElementChild.textContent);
2045|            pop.remove();
2046|        }));
2047|    });
2048|});
2049|
2050|document.addEventListener('click',e=>{
2051|    if(!e.target.closest('.menu-pop') && !e.target.closest('nav:first-of-type > div:first-child > div')){
2052|        document.querySelectorAll('.menu-pop').forEach(x=>x.remove());
2053|    }
2054|});
2055|
2056|// Click-to-collapse inspector/effect groups only.
2057|// Project pane sections use the dedicated handler above.
2058|document.querySelectorAll('.collapsible-header').forEach(header=>{
2059|    if(header.closest('#project-pane')) return;
2060|
2061|    header.addEventListener('click',e=>{
2062|        e.stopPropagation();
2063|
2064|        const target=header.dataset.collapseTarget;
2065|        let body=target ? document.querySelector(`[data-collapse-body="${target}"]`) : null;
2066|
2067|        if(!body) body=header.nextElementSibling;
2068|        if(!body) return;
2069|
2070|        body.classList.toggle('hidden');
2071|
2072|        const icon=header.querySelector('.collapse-chevron');
2073|        if(icon){
2074|            icon.style.transform=body.classList.contains('hidden')
2075|                ? 'rotate(-90deg)'
2076|                : 'rotate(0deg)';
2077|        }
2078|    });
2079|});
2080|
2081|
2082|        // ============================================================
2083|        // UNIFIED TIMELINE SYSTEM
2084|        // One shared project model rendered through three editing UIs.
2085|        // Switching mode never creates a second sequence or duplicates media.
2086|        // ============================================================
2087|        const unifiedTimelineProject = {
2088|            name: 'Sequence 01',
2089|            duration: 90,
2090|            fps: 24,
2091|            playhead: 14.5,
2092|            clips: [
2093|                {id:'intro', track:'V1', type:'video', name:'Intro_Shot.mp4', start:0, dur:7, color:'blue'},
2094|                {id:'interview', track:'V1', type:'video', name:'Interview_Main.mov', start:7, dur:18, color:'blue'},
2095|                {id:'broll', track:'V2', type:'video', name:'B-Roll_02', start:12, dur:9, color:'cyan'},
2096|                {id:'title', track:'V3', type:'text', name:'MAIN TITLE', start:6, dur:11, color:'orange'},
2097|                {id:'dialogue', track:'A1', type:'audio', name:'Sync_Audio_Mic1.wav', start:0, dur:27, color:'green'},
2098|                {id:'sfx', track:'A2', type:'audio', name:'Cinematic_Riser_SFX.wav', start:3, dur:31, color:'orange'},
2099|                {id:'music', track:'A3', type:'audio', name:'Music_Stem.wav', start:0, dur:52, color:'blue'},
2100|                {id:'captions', track:'SUB', type:'caption', name:'English Captions', start:6, dur:38, color:'purple'}
2101|            ],
2102|            markers: [
2103|                {time:12, label:'Beat'},
2104|                {time:26, label:'Color change'}
2105|            ]
2106|        };
2107|
2108|        const timelineModeConfig = {
2109|            premiere: {
2110|                label:'PREMIERE', title:'Premiere Edit',
2111|                tracks:['V3','V2','V1','A1','A2','A3','SUB'],
2112|                colors:{video:'rgba(10,132,255,.20)',audio:'rgba(40,188,78,.20)',text:'rgba(255,159,28,.20)',caption:'rgba(191,90,242,.18)'}
2113|            },
2114|            ae: {
2115|                label:'AFTER EFFECTS', title:'After Effects Motion',
2116|                tracks:['V3','V2','V1','A1','A2','SUB'],
2117|                colors:{video:'rgba(191,90,242,.18)',audio:'rgba(40,188,78,.16)',text:'rgba(255,159,28,.18)',caption:'rgba(191,90,242,.18)'}
2118|            },
2119|            resolve: {
2120|                label:'RESOLVE', title:'Resolve Cut & Color',
2121|                tracks:['V3','V2','V1','A1','A2','A3','SUB'],
2122|                colors:{video:'rgba(10,132,255,.16)',audio:'rgba(40,188,78,.15)',text:'rgba(255,159,28,.17)',caption:'rgba(191,90,242,.16)'}
2123|            }
2124|        };
2125|
2126|        function timelinePxPerSecond(){
2127|            const zoom = Number(document.getElementById('timeline-zoom')?.value || 50);
2128|            return 20 + zoom * 1.6;
2129|        }
2130|        function timelineX(seconds){ return Math.round(seconds * timelinePxPerSecond()); }
2131|
2132|        function timelineClipHTML(clip, mode){
2133|            const left=timelineX(clip.start), width=Math.max(38,timelineX(clip.dur));
2134|            const icon = clip.type==='audio'?'audio-lines':clip.type==='caption'?'captions':clip.type==='text'?'type':'video';
2135|            const cls = mode==='resolve'
2136|                ? (clip.type==='audio'?'resolve-audio':'resolve-video')
2137|                : (mode==='ae' ? 'ae-layer-bar' : `tl-clip ${clip.type}`);
2138|            const bg = timelineModeConfig[mode].colors[clip.type] || timelineModeConfig[mode].colors.video;
2139|            const label = mode==='ae' && clip.type==='video'
2140|                ? `<span class="ae-switch mr-1">◉</span>${clip.name}`
2141|                : clip.name;
2142|            return `<div class="${cls}" data-clip-id="${clip.id}" style="position:absolute;left:${left}px;width:${width}px;top:3px;height:${mode==='ae'?24:26}px;background:${bg};border:1px solid rgba(255,255,255,.18);display:flex;align-items:center;padding:2px 6px;overflow:hidden;font-size:9px;white-space:nowrap;cursor:pointer">
2143|                <i data-lucide="${icon}" class="w-3 h-3 mr-1 shrink-0"></i>${label}
2144|                ${mode==='resolve'?'<span class="resolve-edit-tag">CUT</span>':''}
2145|            </div>`;
2146|        }
2147|
2148|        function renderUnifiedTimeline(mode){
2149|            const area=document.getElementById('timeline-area');
2150|            const lanes=document.querySelector('#timeline-area > .relative.w-\\[2000px\\]');
2151|            if(!area || !lanes) return;
2152|
2153|            area.classList.remove('timeline-premiere','timeline-ae','timeline-resolve');
2154|            area.classList.add(`timeline-${mode}`);
2155|
2156|            // Rebuild only the ruler and lane content. The project data stays shared.
2157|            const ruler = document.getElementById('timeline-ruler');
2158|            if(ruler){
2159|                const maxTime=90, step=5, pps=timelinePxPerSecond();
2160|                ruler.style.width=`${timelineX(maxTime)+120}px`;
2161|                ruler.innerHTML=`
2162|                    <div class="absolute inset-0" style="background-image:repeating-linear-gradient(to right,rgba(255,255,255,.10) 0px,transparent 1px,transparent ${pps}px);background-position:0 100%;background-size:${pps}px 6px;background-repeat:repeat-x"></div>
2163|                    <div class="absolute inset-0" style="background-image:repeating-linear-gradient(to right,rgba(255,255,255,.045) 0px,transparent 1px,transparent ${Math.max(5,pps/5)}px);background-position:0 100%;background-size:${Math.max(5,pps/5)}px 3px;background-repeat:repeat-x"></div>
2164|                    ${Array.from({length:19},(_,i)=>`<span class="absolute top-1 text-[9px] font-mono text-brand-muted px-1" style="left:${timelineX(i*5)}px">${String(Math.floor(i*5/60)).padStart(2,'0')}:${String((i*5)%60).padStart(2,'0')}</span>`).join('')}
2165|                    ${unifiedTimelineProject.markers.map(m=>`<i data-lucide="flag" title="${m.label}" class="w-3 h-3 marker-flag ${m.label==='Color change'?'text-brand-orange':''}" style="left:${timelineX(m.time)}px"></i>`).join('')}
2166|                `;
2167|            }
2168|
2169|            lanes.innerHTML = timelineModeConfig[mode].tracks.map(track=>{
2170|                const clips=unifiedTimelineProject.clips.filter(c=>c.track===track);
2171|                if(mode==='ae' && ['V3','V2','V1'].includes(track)){
2172|                    const clipHTML=clips.map(c=>timelineClipHTML(c,mode)).join('');
2173|                    return `<div class="track-lane relative">
2174|                        <div class="absolute left-1 top-0.5 text-[8px] ae-track-label">${track}</div>
2175|                        ${clipHTML}
2176|                        ${track==='V1'?'<div class="ae-property-row absolute left-0 right-0 top-[30px] px-2">Transform   Position ◇   Scale ◇   Opacity ◇</div>':''}
2177|                    </div>`;
2178|                }
2179|                return `<div class="track-lane relative">${clips.map(c=>timelineClipHTML(c,mode)).join('')}</div>`;
2180|            }).join('') + `
2181|                <div class="absolute top-0 bottom-0 z-50" id="playhead" style="left:${timelineX(unifiedTimelineProject.playhead)}px">
2182|                    <div class="playhead-cap"></div><div class="playhead-line"></div>
2183|                </div>`;
2184|
2185|            lanes.style.width=`${timelineX(90)+120}px`;
2186|
2187|            // Keep track labels synchronized with the active timeline.
2188|            const headers=document.querySelector('#timeline-area')?.parentElement?.querySelector(':scope > .w-20');
2189|            if(headers){
2190|                const labels=timelineModeConfig[mode].tracks;
2191|                headers.innerHTML=`
2192|                    <div class="h-6 bg-black/50 border-b border-white/5 text-[9px] text-brand-muted flex items-center px-2">${mode==='ae'?'Layers':'Tracks'}</div>
2193|                    ${labels.map((t,i)=>{
2194|                        const isAudio=t.startsWith('A'), isSub=t==='SUB';
2195|                        return `<div class="h-[${mode==='ae'?'30':'32'}px] flex items-center justify-between px-2 border-b border-white/5 text-[10px] font-mono ${isAudio?'text-brand-green':isSub?'text-purple-400':'text-white'}">
2196|                            <span class="font-bold">${t}</span>
2197|                            <div class="flex gap-1">${mode==='ae'?'<span class="ae-switch">◉ ◇</span>':isAudio?'<span class="px-0.5 border border-white/20 rounded">M</span><span class="px-0.5 border border-white/20 rounded">S</span>':'<i data-lucide="eye" class="w-3 h-3"></i>'}</div>
2198|                        </div>`;
2199|                    }).join('')}
2200|                `;
2201|            }
2202|
2203|            // Rebind playhead and clip interactions after the render.
2204|            bindUnifiedTimelineInteractions();
2205|            lucide.createIcons();
2206|
2207|            const badge=document.getElementById('timeline-mode-badge');
2208|            if(badge){
2209|                badge.textContent=timelineModeConfig[mode].label;
2210|                badge.className=`timeline-mode-badge ${mode}`;
2211|            }
2212|            showToast(`Timeline switched to ${timelineModeConfig[mode].title}. Same project data retained.`);
2213|        }
2214|
2215|        function bindUnifiedTimelineInteractions(){
2216|            const ph=document.getElementById('playhead');
2217|            if(ph){
2218|                const cap=ph.querySelector('.playhead-cap');
2219|                cap?.addEventListener('pointerdown',()=>{isScrubbing=true;document.body.style.cursor='ew-resize';});
2220|            }
2221|            document.querySelectorAll('#timeline-area [data-clip-id]').forEach(clip=>{
2222|                clip.addEventListener('dblclick',()=>{
2223|                    const data=unifiedTimelineProject.clips.find(c=>c.id===clip.dataset.clipId);
2224|                    if(data){
2225|                        unifiedTimelineProject.playhead=data.start;
2226|                        updateUnifiedPlayhead();
2227|                        showToast(`${data.name} opened in Inspector`);
2228|                    }
2229|                });
2230|            });
2231|        }
2232|
2233|        function updateUnifiedPlayhead(){
2234|            const ph=document.getElementById('playhead');
2235|            if(ph) ph.style.left=`${timelineX(unifiedTimelineProject.playhead)}px`;
2236|            state.playheadX=timelineX(unifiedTimelineProject.playhead);
2237|            updatePlayheadUI();
2238|        }
2239|
2240|        document.getElementById('timeline-mode-select')?.addEventListener('change',e=>{
2241|            renderUnifiedTimeline(e.target.value);
2242|        });
2243|        document.getElementById('timeline-zoom')?.addEventListener('input',()=>{
2244|            const mode=document.getElementById('timeline-mode-select')?.value||'premiere';
2245|            renderUnifiedTimeline(mode);
2246|        });
2247|
2248|        const originalRenderUnifiedTimeline=renderUnifiedTimeline;
2249|        renderUnifiedTimeline=function(style){
2250|            const base=(style==='resolve-cut'||style==='resolve-color')?'resolve':(style==='ae-motion'?'ae':style);
2251|            originalRenderUnifiedTimeline(base);
2252|            const badge=document.getElementById('timeline-mode-badge');
2253|            if(badge){const labels={premiere:'PREMIERE EDIT',ae:'AFTER EFFECTS',resolve:'RESOLVE EDIT','resolve-cut':'RESOLVE CUT','resolve-color':'RESOLVE COLOR','ae-motion':'AE MOTION'};badge.textContent=labels[style]||style.toUpperCase()}
2254|            try{localStorage.setItem('cosmic-timeline-style',style)}catch(_){}
2255|        };
2256|
2257|        // Initialize the shared project in the user's last timeline style.
2258|        const savedTimelineStyle=(()=>{try{return localStorage.getItem('cosmic-timeline-style')||'premiere'}catch(_){return 'premiere'}})();
2259|        const timelineStyleSelect=document.getElementById('timeline-mode-select');
2260|        if(timelineStyleSelect)timelineStyleSelect.value=savedTimelineStyle;
2261|        renderUnifiedTimeline(savedTimelineStyle);
2262|
2263|        // --- AUTO-INIT PROJECT ---
2264|        // Try to load existing project, or create a new one
2265|        (async function initProject() {
2266|            try {
2267|                // List existing projects
2268|                const projects = await apiGet('/api/project');
2269|                if (projects && projects.projects && projects.projects.length > 0) {
2270|                    // Load the most recent project
2271|                    const proj = projects.projects[0];
2272|                    currentProjectId = proj.id;
2273|                    currentProject = proj;
2274|                    showToast('Loaded project: ' + proj.name, 'success');
2275|                    // Load nodes from compositor
2276|                    const nodesResult = await apiPost('/api/compositor/nodes', { project_id: currentProjectId });
2277|                    if (nodesResult && nodesResult.nodes) {
2278|                        state.nodes = nodesResult.nodes;
2279|                    }
2280|                    // Load connections
2281|                    const connResp = await fetch(API_BASE + '/api/compositor/connections?project_id=' + currentProjectId);
2282|                    const connData = await connResp.json();
2283|                    if (connData && connData.connections) {
2284|                        state.connections = connData.connections;
2285|                    }
2286|                } else {
2287|                    // Create a new project
2288|                    const result = await apiPost('/api/project', {
2289|                        name: 'Untitled Project',
2290|                        width: 1920,
2291|                        height: 1080,
2292|                        fps: 24
2293|                    });
2294|                    if (result && result.project_id) {
2295|                        currentProjectId = result.project_id;
2296|                        currentProject = result.project;
2297|                        showToast('Created new project: ' + result.project.name, 'success');
2298|                    }
2299|                }
2300|            } catch(e) {
2301|                console.warn('Auto-init project skipped (server may not be running):', e);
2302|                showToast('Backend not connected — running in offline mode', 'info');
2303|            }
2304|        })();
2305|
2306|