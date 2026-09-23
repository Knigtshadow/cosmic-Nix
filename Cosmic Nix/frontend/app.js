(function() {
    // Initialize lucide icons
    lucide.createIcons();

    // ========================================
    // GLOBAL STATE
    // ========================================
    const state = {
        panX: -4500, panY: -4800, zoom: 1,
        isPanning: false, startX: 0, startY: 0,
        nodes: [], connections: [],
        playheadX: 284, isPlaying: false,
        safeMargins: false,
        isWiring: false, wireStartNode: null, wireStartPort: null,
        loopPlayback: false,
        snapEnabled: true,
        proxyMode: false,
        currentTime: 0,
        sequenceDuration: 90,
        fps: 23.976,
        selectedNode: null,
        selectedClip: null,
        markers: [],
        keyframes: {},
        audioMeters: { a1: 0, a2: 0, master: 0 },
        scopeData: { waveform: [], parade: { r: [], g: [], b: [] }, vectorscope: [] },
        scopeAnimationId: null,
        exportProgress: 0,
        exportInterval: null,
        aiRunning: false,
        transcriptItems: [],
        transcriptActiveIndex: 0,
    };

    let contextX = 0, contextY = 0;
    let isScrubbing = false;
    let prevDragging = false, prevStartX = 0, prevStartY = 0, prevInitX = 0, prevInitY = 0;
    let playInterval = null;
    let meterAnimationId = null;

    // ========================================
    // DOM ELEMENTS - Full functional mapping
    // ========================================
    const els = {
        viewport: document.getElementById('canvas-viewport'),
        content: document.getElementById('canvas-content'),
        svgLayer: document.getElementById('completed-wires'),
        playhead: document.getElementById('playhead'),
        timecode: document.getElementById('main-timecode'),
        playIcon: document.getElementById('play-icon'),
        previewWindow: document.getElementById('preview-monitor'),
        previewHeader: document.getElementById('preview-header'),
        timelineArea: document.getElementById('timeline-area'),
        timelineRuler: document.getElementById('timeline-ruler'),
        timelineLanes: document.getElementById('timeline-lanes'),
        sequenceDuration: document.getElementById('sequence-duration'),
        previewTimecode: document.getElementById('preview-timecode'),
        previewPlayIcon: document.getElementById('preview-play-icon'),
        previewSource: document.getElementById('preview-source'),
        previewTitle: document.getElementById('preview-title'),
        previewProxyBadge: document.getElementById('preview-proxy-badge'),
        previewZoomPct: document.getElementById('preview-zoom-pct'),
        previewResolution: document.getElementById('preview-resolution'),
        safeMargins: document.getElementById('safe-margins'),
        safeMarginsAction: document.getElementById('safe-margins-action'),
        proxyToggleBtn: document.getElementById('proxy-toggle-btn'),
        snapToggle: document.getElementById('snap-toggle'),
        timelineZoomSlider: document.getElementById('timeline-zoom-slider'),
        timelineZoomIn: document.getElementById('timeline-zoom-in'),
        timelineZoomOut: document.getElementById('timeline-zoom-out'),
        timelineInfo: document.getElementById('timeline-info'),
        markerCount: document.getElementById('marker-count'),
        zoomDisplay: document.getElementById('zoom-display'),
        statusSelection: document.getElementById('status-selection'),
        statusProject: document.getElementById('status-project'),
        metaFile: document.getElementById('meta-file'),
        metaRes: document.getElementById('meta-res'),
        metaFps: document.getElementById('meta-fps'),
        metaCodec: document.getElementById('meta-codec'),
        metaDuration: document.getElementById('meta-duration'),
        metaAudio: document.getElementById('meta-audio'),
        metaProxy: document.getElementById('meta-proxy'),
        clipInfoName: document.getElementById('clip-info-name'),
        clipInfoDur: document.getElementById('clip-info-dur'),
        clipInfoRes: document.getElementById('clip-info-res'),
        clipInfoFps: document.getElementById('clip-info-fps'),
        clipInfoProxy: document.getElementById('clip-info-proxy'),
        clipInfoIn: document.getElementById('clip-info-in'),
        clipInfoOut: document.getElementById('clip-info-out'),
        inspectorClipName: document.getElementById('inspector-clip-name'),
        masterMeterFill: document.getElementById('master-meter-fill'),
        masterDb: document.getElementById('master-db'),
        masterFader: document.getElementById('master-fader'),
        tempSlider: document.getElementById('temp-slider'),
        tintSlider: document.getElementById('tint-slider'),
        contrastSlider: document.getElementById('contrast-slider'),
        pivotSlider: document.getElementById('pivot-slider'),
        tempValue: document.getElementById('temp-value'),
        tintValue: document.getElementById('tint-value'),
        contrastValue: document.getElementById('contrast-value'),
        pivotValue: document.getElementById('pivot-value'),
        exportModal: document.getElementById('export-modal'),
        exportProgress: document.getElementById('export-progress'),
        exportBar: document.getElementById('export-bar'),
        exportPct: document.getElementById('export-pct'),
        exportStatus: document.getElementById('export-status'),
        exportBtn: document.getElementById('export-btn'),
        toastContainer: document.getElementById('toast-container'),
        shortcutOverlay: document.getElementById('shortcut-overlay'),
        shortcutSearch: document.getElementById('shortcut-search'),
        aiPanel: document.getElementById('ai-panel'),
        aiProgressContainer: document.getElementById('ai-progress-container'),
        aiProgressBar: document.getElementById('ai-progress-bar'),
        aiProgressText: document.getElementById('ai-progress-text'),
        transcriptList: document.getElementById('transcript-list'),
        captionOverlay: document.getElementById('captions-overlay'),
        addTrackBtn: document.getElementById('add-track-btn'),
        deleteTrackBtn: document.getElementById('delete-track-btn'),
        trackCount: document.getElementById('track-count'),
        scopeWaveform: document.getElementById('waveform-canvas'),
        scopeParade: document.getElementById('parade-canvas'),
        scopeVectorscope: document.getElementById('vectorscope-canvas'),
        waveformValue: document.getElementById('waveform-value'),
        paradeValue: document.getElementById('parade-value'),
        vectorscopeValue: document.getElementById('vectorscope-value'),
        meterA1: document.getElementById('meter-a1'),
        meterA2: document.getElementById('meter-a2'),
        meterMstr: document.getElementById('meter-mstr'),
        dbA1: document.getElementById('db-a1'),
        dbA2: document.getElementById('db-a2'),
        dbMstr: document.getElementById('db-mstr'),
        muteA1: document.getElementById('mute-a1'),
        muteA2: document.getElementById('mute-a2'),
        muteMstr: document.getElementById('mute-mstr'),
        soloA1: document.getElementById('solo-a1'),
        soloA2: document.getElementById('solo-a2'),
        eqToggle: document.getElementById('eq-toggle'),
        compressorToggle: document.getElementById('compressor-toggle'),
        noiseGateToggle: document.getElementById('noise-gate-toggle'),
        duckerToggle: document.getElementById('ducker-toggle'),
        peakMaster: document.getElementById('peak-master'),
        peakValue: document.getElementById('peak-value'),
        aiDialogueCoverage: document.getElementById('ai-dialogue-coverage'),
        aiCutRhythm: document.getElementById('ai-cut-rhythm'),
        aiColorConsistency: document.getElementById('ai-color-consistency'),
        aiAudioPeaks: document.getElementById('ai-audio-peaks'),
        aiRun: document.getElementById('ai-run'),
        aiStop: document.getElementById('ai-stop'),
        aiPrompt: document.getElementById('ai-prompt'),
        generateCaptionsBtn: document.getElementById('generate-captions-btn'),
        previewLoopIcon: document.getElementById('preview-loop-icon'),
        aiStatusText: document.getElementById('ai-status-text'),
        effectsSearch: document.getElementById('effects-search'),
        mediaSearch: document.getElementById('media-search'),
        exportResolutionModal: document.getElementById('export-resolution-modal'),
        exportFramerateModal: document.getElementById('export-framerate-modal'),
        exportQualityModal: document.getElementById('export-quality-modal'),
        exportEstimatedSize: document.getElementById('export-estimated-size'),
        lumetriTemp: document.getElementById('lumeti-temp'),
        lumetriContrast: document.getElementById('lumetri-contrast'),
        lumetriSat: document.getElementById('lumeti-sat'),
        lumetriTempVal: document.getElementById('lumeti-temp-val'),
        lumetriContrastVal: document.getElementById('lumeti-contrast-val'),
        lumetiSatVal: document.getElementById('lumeti-sat-val'),
        curvesCanvas: document.getElementById('curves-canvas'),
        previewFrame: document.getElementById('preview-frame'),
        propertiesContent: document.getElementById('properties-content'),
        safeMarginsBtn: document.getElementById('safe-margins-btn'),
        toggleAi: document.getElementById('toggle-ai'),
        toggleScopes: document.getElementById('toggle-scopes'),
        toggleEffects: document.getElementById('toggle-effects'),
        toggleCaptions: document.getElementById('toggle-captions'),
        workspaceStrip: document.getElementById('workspace-strip'),
    };

// --- API CLIENT ---
        const API_BASE = '';  // Auto-detect: same origin

        async function apiPost(endpoint, data = {}) {
            try {
                const url = API_BASE + endpoint;
                const resp = await fetch(url, {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify(data)
                });
                return await resp.json();
            } catch (e) {
                console.warn('API POST failed:', endpoint, e);
                return { success: false, error: e.message || 'Network error' };
            }
        }

        async function apiGet(endpoint) {
            try {
                const url = API_BASE + endpoint;
                const resp = await fetch(url);
                return await resp.json();
            } catch (e) {
                console.warn('API GET failed:', endpoint, e);
                return { success: false, error: e.message || 'Network error' };
            }
        }

        async function apiDelete(endpoint) {
            try {
                const url = API_BASE + endpoint;
                const resp = await fetch(url, { method: 'DELETE' });
                return await resp.json();
            } catch (e) {
                console.warn('API DELETE failed:', endpoint, e);
                return { success: false, error: e.message || 'Network error' };
            }
        }

        async function apiPut(endpoint, data = {}) {
            try {
                const url = API_BASE + endpoint;
                const resp = await fetch(url, {
                    method: 'PUT',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify(data)
                });
                return await resp.json();
            } catch (e) {
                console.warn('API PUT failed:', endpoint, e);
                return { success: false, error: e.message || 'Network error' };
            }
        }


        // --- COMPOSITING LOGIC ENGINE ---
        // Rules defining what can connect to what based on professional NLE/VFX workflows
        const nodeRules = {
            'media': { allowed: ['fx', 'transition', 'color', 'media'], desc: 'A-Roll/B-Roll' },
            'text': { allowed: ['fx', 'transition', 'color'], desc: 'Typography' },
            'fx': { allowed: ['fx', 'transition', 'color'], desc: 'Visual Effects' },
            'color': { allowed: ['fx', 'transition'], desc: 'Color Grading' },
            'audio': { allowed: ['audio_fx', 'media'], desc: 'SFX / Score' },
            '3d': { allowed: ['media', 'text', 'solid'], desc: '3D Camera/Light' },
            'null': { allowed: ['media', 'text', '3d', 'solid', 'null'], desc: 'Null Controller' },
            'solid': { allowed: ['fx', 'transition', 'color'], desc: 'Solid Layer' },
            'transition': { allowed: ['media', 'text'], desc: 'Transition' }
        };

        function getNodeColor(type) {
            switch(type) {
                case 'media': return '#0A84FF'; // Blue
                case 'text': return '#FF9F1C'; // Orange
                case 'fx': return '#BF5AF2'; // Purple
                case 'color': return '#FF375F'; // Pink/Red
                case '3d': return '#32ADE6'; // Cyan
                case 'null': return '#8E8E93'; // Gray
                case 'audio': return '#28BC4E'; // Green
                case 'solid': return '#E5E5EA'; // White-ish
                case 'transition': return '#FFD60A'; // Yellow
                default: return '#ffffff';
            }
        }

        function validateConnection(sourceType, targetType) {
            return nodeRules[sourceType] && nodeRules[sourceType].allowed.includes(targetType);
        }

        function getConnectionErrorMessage(sourceType, targetType) {
            if (sourceType === 'audio' && ['fx', 'color', '3d', 'solid'].includes(targetType)) {
                return "Audio layers cannot receive visual effects or 3D transforms.";
            }
            if (['fx', 'color'].includes(sourceType) && ['null', 'audio'].includes(targetType)) {
                return "Visual effects cannot be applied to Null objects or Audio tracks.";
            }
            if (sourceType === '3d' && ['fx', 'audio', 'color'].includes(targetType)) {
                return "Cameras and Lights control 3D space. They do not accept 2D filters.";
            }
            if (targetType === 'null' && sourceType !== 'null') {
                return "Nulls are controllers (Parents). You link layers TO Nulls, not the other way around.";
            }
            return `Cannot route ${nodeRules[sourceType]?.desc || sourceType} into ${nodeRules[targetType]?.desc || targetType}. Invalid compositing flow.`;
        }

        const canvasMenu = document.getElementById('canvas-context-menu');
        const nodeMenu = document.getElementById('node-context-menu');

        function hideContextMenus() {
            canvasMenu.style.display = 'none';
            nodeMenu.style.display = 'none';
        }

        document.addEventListener('click', hideContextMenus);

        els.viewport.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            hideContextMenus();
            
            const targetNode = e.target.closest('.workflow-node');
            
            // Calculate coordinates for node spawning factoring in pan/zoom
            const rect = els.viewport.getBoundingClientRect();
            contextX = (e.clientX - rect.left - state.panX) / state.zoom;
            contextY = (e.clientY - rect.top - state.panY) / state.zoom;

            if (targetNode) {
                nodeMenu.style.left = `${e.clientX}px`;
                nodeMenu.style.top = `${e.clientY}px`;
                nodeMenu.style.display = 'block';
            } else {
                canvasMenu.style.left = `${e.clientX}px`;
                canvasMenu.style.top = `${e.clientY}px`;
                canvasMenu.style.display = 'block';
            }
        });

        function updateMinimap() {
            const mapContent = document.getElementById('minimap-content');
            const mapViewport = document.getElementById('minimap-viewport');
            
            // Assuming canvas is 10000x10000, minimap is 160x100
            const scaleX = 160 / 10000;
            const scaleY = 100 / 10000;

            // Sync nodes to minimap (debounced in real app, simplified here)
            mapContent.innerHTML = '';
            document.querySelectorAll('.workflow-node').forEach(node => {
                const x = parseFloat(node.style.left);
                const y = parseFloat(node.style.top);
                const dot = document.createElement('div');
                dot.className = 'minimap-node';
                dot.style.left = `${x * scaleX}px`;
                dot.style.top = `${y * scaleY}px`;
                dot.style.width = '4px'; dot.style.height = '4px';
                if(node.dataset.type === 'text') dot.style.background = '#FF9F1C';
                if(node.dataset.type === '3d') dot.style.background = '#28BC4E';
                mapContent.appendChild(dot);
            });

            // Update viewport box
            const viewW = els.viewport.clientWidth / state.zoom;
            const viewH = els.viewport.clientHeight / state.zoom;
            
            mapViewport.style.left = `${-state.panX * scaleX}px`;
            mapViewport.style.top = `${-state.panY * scaleY}px`;
            mapViewport.style.width = `${viewW * scaleX}px`;
            mapViewport.style.height = `${viewH * scaleY}px`;
        }

        // --- PREVIEW WINDOW DRAGGING ---
        els.previewHeader.addEventListener('pointerdown', (e) => {
            if(e.button !== 0) return;
            prevDragging = true;
            els.previewHeader.setPointerCapture(e.pointerId);
            prevStartX = e.clientX; prevStartY = e.clientY;
            
            // Get current transform or absolute pos
            const rect = els.previewWindow.getBoundingClientRect();
            const parentRect = els.viewport.getBoundingClientRect();
            prevInitX = rect.left - parentRect.left;
            prevInitY = rect.top - parentRect.top;
            
            els.previewWindow.style.right = 'auto'; // Disable right anchoring
            e.stopPropagation();
        });
        els.previewHeader.addEventListener('pointermove', (e) => {
            if(!prevDragging) return;
            const dx = e.clientX - prevStartX;
            const dy = e.clientY - prevStartY;
            els.previewWindow.style.left = `${prevInitX + dx}px`;
            els.previewWindow.style.top = `${prevInitY + dy}px`;
        });
        const stopPrevDrag = (e) => { 
            if(!prevDragging) return;
            prevDragging = false; 
            els.previewHeader.releasePointerCapture(e.pointerId); 
        };
        els.previewHeader.addEventListener('pointerup', stopPrevDrag);

        // --- CANVAS PANNING & ZOOM ---
        function updateTransform() {
            els.content.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
            els.svgLayer.parentElement.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
        }

        els.viewport.addEventListener('pointerdown', (e) => {
            // Ignore if clicking UI elements over canvas
            if(e.target.closest('.glass-panel') || e.target.closest('.workflow-node') || e.target.closest('.wire-path') || e.target.closest('.port-container')) return;
            
            if(e.button === 1 || e.button === 0) {
                state.isPanning = true;
                els.viewport.setPointerCapture(e.pointerId);
                state.startX = e.clientX - state.panX;
                state.startY = e.clientY - state.panY;
                els.viewport.style.cursor = 'grabbing';
            }
        });

        els.viewport.addEventListener('pointermove', (e) => {
            if(state.isPanning) {
                state.panX = e.clientX - state.startX;
                state.panY = e.clientY - state.startY;
                updateTransform();
                updateMinimap();
            }

            if(state.isWiring) {
                const activeWire = document.getElementById('active-drag-wire');
                const startCoords = getPortCoords(state.wireStartPort);
                const contentRect = els.content.getBoundingClientRect();
                const endX = (e.clientX - contentRect.left) / state.zoom;
                const endY = (e.clientY - contentRect.top) / state.zoom;
                
                const ctrlX = (startCoords.x + endX) / 2;
                activeWire.setAttribute('d', `M ${startCoords.x} ${startCoords.y} C ${ctrlX} ${startCoords.y}, ${ctrlX} ${endY}, ${endX} ${endY}`);

                // Real-time Logic Validation & Glow Feedback
                let isHoveringPort = false;
                const dropTarget = document.elementFromPoint(e.clientX, e.clientY);
                
                if(dropTarget) {
                    const portIn = dropTarget.closest('.port-container.in');
                    if(portIn) {
                        const targetNode = portIn.closest('.workflow-node');
                        if(targetNode && targetNode.id !== state.wireStartNode) {
                            isHoveringPort = true;
                            const sourceNode = document.getElementById(state.wireStartNode);
                            const sourceType = sourceNode.dataset.type;
                            const targetType = targetNode.dataset.type;
                            
                            if(validateConnection(sourceType, targetType)) {
                                // Valid Connection: Glow in source node color
                                const color = getNodeColor(sourceType);
                                activeWire.style.stroke = color;
                                activeWire.style.filter = `drop-shadow(0 0 12px ${color})`;
                            } else {
                                // Invalid Connection: Glow Bright Red
                                activeWire.style.stroke = '#FF453A';
                                activeWire.style.filter = `drop-shadow(0 0 15px rgba(255, 69, 58, 1))`;
                            }
                        }
                    }
                }

                // Default dragging color if not hovering over a target port
                if(!isHoveringPort) {
                    activeWire.style.stroke = '#FF9F1C'; 
                    activeWire.style.filter = `drop-shadow(0 0 8px rgba(255, 159, 28, 0.8))`;
                }
            }
        });

        const stopPan = (e) => {
            if(state.isPanning) {
                state.isPanning = false;
                els.viewport.releasePointerCapture(e.pointerId);
                els.viewport.style.cursor = 'grab';
            }
            if(state.isWiring) {
                state.isWiring = false;
                const activeWire = document.getElementById('active-drag-wire');
                activeWire.classList.add('hidden');
                
                // Drop port detection & Logic Enforcer
                const dropTarget = document.elementFromPoint(e.clientX, e.clientY);
                if(dropTarget) {
                    const portIn = dropTarget.closest('.port-container.in');
                    if(portIn) {
                        const targetNodeId = portIn.closest('.workflow-node').id;
                        if(targetNodeId && targetNodeId !== state.wireStartNode) {
                            
                            const sourceNode = document.getElementById(state.wireStartNode);
                            const targetNode = document.getElementById(targetNodeId);
                            const sourceType = sourceNode.dataset.type;
                            const targetType = targetNode.dataset.type;

                            if(validateConnection(sourceType, targetType)) {
                                // Check for duplicates
                                const exists = state.connections.some(c => c.from === state.wireStartNode && c.to === targetNodeId);
                                if(!exists) {
                                    state.connections.push({from: state.wireStartNode, to: targetNodeId});
                                    drawConnections();
                                    showToast("Nodes successfully linked.");
                                }
                            } else {
                                // Block connection and educate the user
                                const errorMsg = getConnectionErrorMessage(sourceType, targetType);
                                showToast(`Connection Failed: ${errorMsg}`);
                            }
                        }
                    }
                }
            }
        };
        els.viewport.addEventListener('pointerup', stopPan);

        els.viewport.addEventListener('wheel', (e) => {
            if(e.ctrlKey || e.metaKey) {
                e.preventDefault();
                const zoomIntensity = 0.05;
                const delta = e.deltaY > 0 ? -zoomIntensity : zoomIntensity;
                const newZoom = Math.min(Math.max(0.2, state.zoom + delta), 2);
                
                const rect = els.viewport.getBoundingClientRect();
                const mouseX = e.clientX - rect.left;
                const mouseY = e.clientY - rect.top;
                
                state.panX = mouseX - (mouseX - state.panX) * (newZoom / state.zoom);
                state.panY = mouseY - (mouseY - state.panY) * (newZoom / state.zoom);
                state.zoom = newZoom;
                updateTransform();
                updateMinimap();
            }
        }, { passive: false });

        // --- NODE & WIRING SYSTEM ---
        function getPortCoords(portEl) {
            const portRect = portEl.getBoundingClientRect();
            const contentRect = els.content.getBoundingClientRect();
            return {
                x: (portRect.left + portRect.width / 2 - contentRect.left) / state.zoom,
                y: (portRect.top + portRect.height / 2 - contentRect.top) / state.zoom
            };
        }

        function drawConnections() {
            const svgGroup = document.getElementById('completed-wires');
            svgGroup.innerHTML = ''; // clear
            
            state.connections.forEach((conn, index) => {
                const nodeFrom = document.getElementById(conn.from);
                const nodeTo = document.getElementById(conn.to);
                
                if(nodeFrom && nodeTo) {
                    const portOut = nodeFrom.querySelector('.port-container.out');
                    const portIn = nodeTo.querySelector('.port-container.in');
                    
                    if(portOut && portIn) {
                        const start = getPortCoords(portOut);
                        const end = getPortCoords(portIn);
                        const ctrlX = (start.x + end.x) / 2;
                        
                        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                        path.setAttribute('d', `M ${start.x} ${start.y} C ${ctrlX} ${start.y}, ${ctrlX} ${end.y}, ${end.x} ${end.y}`);
                        path.setAttribute('class', 'wire-path connected');
                        
                        // Pick color based on source node type
                        const type = nodeFrom.dataset.type;
                        const color = getNodeColor(type);
                        
                        path.style.stroke = color;
                        path.style.filter = `drop-shadow(0 0 8px ${color})`;
                        
                        // Double click to disconnect
                        path.addEventListener('dblclick', (e) => {
                            state.connections.splice(index, 1);
                            drawConnections();
                            showToast("Connection severed");
                            e.stopPropagation();
                        });
                        
                        svgGroup.appendChild(path);
                    }
                }
            });
        }

        function spawnMockNode(type, x, y, title) {
            // Try API first (silent fallback to local)
            if (currentProjectId) {
                const typeMap = {
                    'media': 'media', 'text': 'text', '3d': 'camera',
                    'fx': 'fx', 'color': 'color', 'audio': 'audio',
                    'null': 'null', 'solid': 'solid'
                };
                const nodeType = typeMap[type] || type;
                apiPost('/api/compositor/nodes', {
                    project_id: currentProjectId,
                    node_type: nodeType,
                    label: title || type,
                    x: x, y: y
                });
            }
            const nodeId = 'node_' + Date.now() + Math.floor(Math.random() * 1000);
            const node = document.createElement('div');
            node.className = 'workflow-node';
            node.id = nodeId;
            node.dataset.type = type;
            node.style.left = `${x}px`; node.style.top = `${y}px`;
            
            let colorClass = 'white';
            let icon = 'box';
            
            switch(type) {
                case 'media': colorClass = 'brand-blue'; icon = 'video'; break;
                case 'text': colorClass = 'brand-orange'; icon = 'type'; break;
                case '3d': colorClass = 'cyan-400'; icon = 'camera'; node.style.borderColor = '#32ADE6'; break;
                case 'fx': colorClass = 'purple-400'; icon = 'wand-2'; node.style.borderColor = '#BF5AF2'; break;
                case 'color': colorClass = 'rose-500'; icon = 'palette'; node.style.borderColor = '#FF375F'; break;
                case 'audio': colorClass = 'brand-green'; icon = 'music'; break;
                case 'null': colorClass = 'gray-400'; icon = 'target'; break;
            }
            
            node.innerHTML = `
                <div class="node-header border-b border-white/5">
                    <div class="flex items-center gap-2">
                        <i data-lucide="${icon}" class="w-3 h-3 text-${colorClass}"></i>
                        <span class="text-[10px] font-bold text-white uppercase">${title}</span>
                    </div>
                </div>
                <div class="p-3 text-[10px] text-brand-muted pointer-events-none">
                    Properties mapped to panel.
                </div>
                <div class="port-container in" style="top: 50%;"><div class="node-port border-${colorClass} text-${colorClass}"></div></div>
                <div class="port-container out" style="top: 50%;"><div class="node-port border-${colorClass} text-${colorClass}"></div></div>
            `;
            
            // Selection logic
            node.addEventListener('pointerdown', (e) => {
                if(!e.target.closest('.port-container')) {
                    document.querySelectorAll('.workflow-node').forEach(n => n.classList.remove('selected'));
                    node.classList.add('selected');
                }
            });

            // Node Dragging Logic
            const header = node.querySelector('.node-header');
            let isDraggingNode = false, nodeStartX = 0, nodeStartY = 0, initLeft = 0, initTop = 0;
            
            header.addEventListener('pointerdown', (e) => {
                isDraggingNode = true;
                header.setPointerCapture(e.pointerId);
                nodeStartX = e.clientX; nodeStartY = e.clientY;
                initLeft = parseFloat(node.style.left) || 0; 
                initTop = parseFloat(node.style.top) || 0;
                node.classList.add('dragging');
                e.stopPropagation();
            });

            header.addEventListener('pointermove', (e) => {
                if(!isDraggingNode) return;
                const dx = (e.clientX - nodeStartX) / state.zoom;
                const dy = (e.clientY - nodeStartY) / state.zoom;
                node.style.left = `${initLeft + dx}px`;
                node.style.top = `${initTop + dy}px`;
                drawConnections();
                updateMinimap();
            });

            const stopNodeDrag = (e) => {
                if(isDraggingNode) {
                    isDraggingNode = false;
                    header.releasePointerCapture(e.pointerId);
                    node.classList.remove('dragging');
                }
            };
            header.addEventListener('pointerup', stopNodeDrag);
            header.addEventListener('pointercancel', stopNodeDrag);

            // Wiring Logic
            const portOut = node.querySelector('.port-container.out');
            portOut.addEventListener('pointerdown', (e) => {
                state.isWiring = true;
                state.wireStartNode = nodeId;
                state.wireStartPort = portOut;
                
                const activeWire = document.getElementById('active-drag-wire');
                activeWire.classList.remove('hidden');
                
                // Initialize start position immediately
                const startCoords = getPortCoords(portOut);
                activeWire.setAttribute('d', `M ${startCoords.x} ${startCoords.y} L ${startCoords.x} ${startCoords.y}`);
                
                e.stopPropagation();
            });

            els.content.appendChild(node);
            lucide.createIcons();
            updateMinimap();
            
            return nodeId;
        }
        
        // Spawn some initial nodes for the look
        setTimeout(() => {
            updateTransform();
            // Clear existing mock DOM nodes
            els.content.innerHTML = '';
            
            const n1 = spawnMockNode('media', 4500, 4850, "A-Roll Interview");
            const n2 = spawnMockNode('color', 4850, 4800, "Lumetri Grade");
            const n3 = spawnMockNode('fx', 5200, 4850, "Gaussian Blur");
            const n4 = spawnMockNode('audio', 4500, 5000, "Dialogue Mic 1");
            const n5 = spawnMockNode('null', 4850, 4600, "Transform Controller");
            
            // Connect them automatically
            state.connections.push({from: n1, to: n2});
            state.connections.push({from: n2, to: n3});
            state.connections.push({from: n5, to: n1});
            
            setTimeout(() => { drawConnections(); }, 50); // Small delay to ensure DOM layout
            lucide.createIcons();
        }, 100);

        // --- TIMELINE PLAYHEAD SCRUBBING ---
        els.playhead.querySelector('.playhead-cap').addEventListener('pointerdown', (e) => {
            isScrubbing = true;
            document.body.style.cursor = 'ew-resize';
        });
        document.addEventListener('pointermove', (e) => {
            if(!isScrubbing) return;
            const timelineRect = document.getElementById('timeline-area').getBoundingClientRect();
            // Account for track header width (80px)
            let newX = e.clientX - timelineRect.left;
            newX = Math.max(0, Math.min(newX, 2000)); // clamp to timeline width
            state.playheadX = newX;
            updatePlayheadUI();
        });
        document.addEventListener('pointerup', () => {
            if(isScrubbing) { isScrubbing = false; document.body.style.cursor = ''; }
        });

        // Clicking ruler jumps playhead
        document.getElementById('timeline-ruler').addEventListener('click', (e) => {
            const timelineRect = document.getElementById('timeline-area').getBoundingClientRect();
            state.playheadX = Math.max(0, e.clientX - timelineRect.left);
            updatePlayheadUI();
        });

        function updatePlayheadUI() {
            els.playhead.style.left = `${state.playheadX}px`;
            // Fake timecode calc: 100px = 5 seconds = 120 frames
            const seconds = (state.playheadX / 100) * 5;
            const mins = Math.floor(seconds / 60);
            const secs = Math.floor(seconds % 60);
            const frames = Math.floor((seconds - Math.floor(seconds)) * 24);
            const tc = `00:${mins.toString().padStart(2,'0')}:${secs.toString().padStart(2,'0')}:${frames.toString().padStart(2,'0')}`;
            els.timecode.textContent = tc;
            document.querySelector('#preview-monitor .text-brand-blue').textContent = tc;
        }

        // --- PLAYBACK ---
        function togglePlay() {
            state.isPlaying = !state.isPlaying;
            // Send playback state to backend
            if (currentProjectId) {
                apiPost('/api/timeline/' + currentProjectId + '/play', {
                    playing: state.isPlaying
                });
            }
            if(state.isPlaying) {
                els.playIcon.setAttribute('data-lucide', 'pause');
                playInterval = setInterval(() => {
                    state.playheadX += 2; // move right
                    if(state.playheadX > 800) state.playheadX = 0; // loop
                    updatePlayheadUI();
                }, 33); // ~30fps
            } else {
                els.playIcon.setAttribute('data-lucide', 'play');
                clearInterval(playInterval);
            }
            lucide.createIcons();
        }

        // --- KEYBOARD SHORTCUTS / COMMAND SYSTEM ---
        function openShortcuts(){
            const o=document.getElementById('shortcut-overlay');
            if(!o) return;
            o.classList.add('show');
            o.setAttribute('aria-hidden','false');
            document.getElementById('shortcut-search')?.focus();
        }
        function closeShortcuts(){
            const o=document.getElementById('shortcut-overlay');
            if(!o) return;
            o.classList.remove('show');
            o.setAttribute('aria-hidden','true');
        }
        document.getElementById('open-shortcuts')?.addEventListener('click',openShortcuts);
        document.getElementById('close-shortcuts')?.addEventListener('click',closeShortcuts);
        document.getElementById('shortcut-overlay')?.addEventListener('click',e=>{
            if(e.target.id==='shortcut-overlay') closeShortcuts();
        });
        document.getElementById('shortcut-search')?.addEventListener('input',e=>{
            const q=e.target.value.trim().toLowerCase();
            document.querySelectorAll('#shortcut-list .shortcut-row').forEach(row=>{
                row.style.display=(!q || (row.dataset.search||'').includes(q))?'grid':'none';
            });
        });

        function triggerShortcutAction(action){
            if(action==='play') togglePlay();
            if(action==='marker'){
                const ruler=document.getElementById('timeline-ruler');
                const marker=document.createElement('i');
                marker.setAttribute('data-lucide','flag');
                marker.className='w-3 h-3 marker-flag text-brand-blue';
                marker.style.left=`${state.playheadX}px`;
                ruler.appendChild(marker);
                lucide.createIcons();
                showToast('Marker added at current timecode');
            }
            if(action==='snap'){ document.getElementById('snap-btn')?.click(); }
            if(action==='split'){ showToast('Split command armed at playhead'); }
            if(action==='ripple'){ document.getElementById('ripple-btn')?.click(); }
        }

        window.addEventListener('keydown', (e) => {
            const tag=(e.target?.tagName||'').toLowerCase();
            const typing=['input','textarea','select'].includes(tag) || e.target?.isContentEditable;
            if(e.code==='Escape'){ closeShortcuts(); document.querySelectorAll('.menu-pop').forEach(x=>x.remove()); return; }
            if(typing) return;

            if(e.code==='F1'){ e.preventDefault(); openShortcuts(); return; }
            if(e.code==='Space'){ e.preventDefault(); triggerShortcutAction('play'); return; }
            if(e.ctrlKey && e.key.toLowerCase()==='s'){ e.preventDefault(); showToast('Project saved'); return; }
            if(e.ctrlKey && e.key.toLowerCase()==='z'){ e.preventDefault(); showToast(e.shiftKey?'Redo':'Undo'); return; }
            if(e.ctrlKey && e.key.toLowerCase()==='k'){ e.preventDefault(); triggerShortcutAction('split'); return; }
            if(e.shiftKey && e.key==='Delete'){ e.preventDefault(); triggerShortcutAction('ripple'); return; }
            if(e.key.toLowerCase()==='m'){ triggerShortcutAction('marker'); return; }
            if(e.key.toLowerCase()==='n'){ triggerShortcutAction('snap'); return; }

            if(e.key.toLowerCase()==='v'){ showToast('Selection tool'); }
            if(e.key.toLowerCase()==='c'){ showToast('Razor tool'); }
            if(e.key.toLowerCase()==='t'){ showToast('Text tool'); }
            if(e.key.toLowerCase()==='s'){ showToast('Shape tool'); }
            if(e.key.toLowerCase()==='h'){ showToast('Hand tool'); }

            const panelKeys={F3:'effects-panel',F4:'ai-panel',F5:'scopes-panel'};
            if(panelKeys[e.key]){ e.preventDefault(); togglePanel(panelKeys[e.key]); }
            if(e.key==='F6'){ e.preventDefault(); document.querySelector('[data-workspace="color"]')?.click(); }
            if(e.key==='F7'){ e.preventDefault(); document.querySelector('[data-workspace="audio"]')?.click(); }
            if(e.key==='F8'){ e.preventDefault(); document.querySelector('[data-workspace="deliver"]')?.click(); }
            if(e.ctrlKey && e.shiftKey && e.key.toLowerCase()==='f'){
                e.preventDefault();
                document.documentElement.requestFullscreen?.();
            }
        });

        // --- EXPORT MODAL ---
        function showExport() { document.getElementById('export-modal').style.display = 'flex'; }
        function closeExport() { 
            const m = document.getElementById('export-modal');
            if(m) { m.style.display = 'none'; m.classList.add('hidden'); }
            const p = document.getElementById('export-progress');
            if(p) p.classList.add('hidden');
            const b = document.getElementById('export-btn');
            if(b) b.classList.remove('hidden');
        }

        function startExport() {
            const btn = document.getElementById('export-btn');
            if(btn) btn.classList.add('hidden');
            const prog = document.getElementById('export-progress');
            if(prog) prog.classList.remove('hidden');
    
            let val = 0;
            const bar = document.getElementById('export-bar');
            const pct = document.getElementById('export-pct');
            const stat = document.getElementById('export-status');
            if(bar) bar.style.width = '0%';
    
            const steps = [
                { at: 10, text: "Analyzing sequence..." },
                { at: 20, text: "Preparing media..." },
                { at: 30, text: "Encoding audio..." },
                { at: 45, text: "Encoding video stream..." },
                { at: 60, text: "Applying effects..." },
                { at: 75, text: "Rendering captions..." },
                { at: 85, text: "Multiplexing..." },
                { at: 95, text: "Finalizing..." },
                { at: 100, text: "Export complete!" }
            ];
    
            if(window._exportInterval) clearInterval(window._exportInterval);
            window._exportInterval = setInterval(() => {
                val += Math.random() * 4 + 0.5;
                for(const step of steps) {
                    if(val >= step.at && stat) stat.textContent = step.text;
                }
                if(val >= 100) {
                    val = 100;
                    clearInterval(window._exportInterval);
                    window._exportInterval = null;
                    if(bar) bar.style.width = '100%';
                    if(pct) pct.textContent = '100';
                    setTimeout(() => {
                        closeExport();
                        showToast("Export completed successfully: AI_Commercial_V1.mp4", 'success');
                    }, 800);
                }
                if(bar) bar.style.width = `${val}%`;
                if(pct) pct.textContent = Math.floor(val);
            }, 80);
        }
        
        function startExport() {
            document.getElementById('export-btn').classList.add('hidden');
            const prog = document.getElementById('export-progress');
            prog.classList.remove('hidden');
            // Create render job via API
            if (currentProjectId) {
                apiPost('/api/render-jobs', {
                    name: 'Export_' + new Date().toISOString().slice(0,10),
                    project_id: String(currentProjectId),
                    format: 'mp4',
                    resolution: '1920x1080',
                    fps: 30
                });
            }
            const bar = document.getElementById('export-bar');
            const pct = document.getElementById('export-pct');
            const stat = document.getElementById('export-status');
            
            let val = 0;
            bar.style.width = '0%';
            
            const int = setInterval(() => {
                val += Math.random() * 5;
                if(val > 30) stat.textContent = "Encoding video stream...";
                if(val > 80) stat.textContent = "Multiplexing...";
                if(val >= 100) {
                    val = 100;
                    clearInterval(int);
                    setTimeout(() => {
                        closeExport();
                        showToast("Export completed successfully: AI_Commercial_V1.mp4");
                    }, 500);
                }
                bar.style.width = `${val}%`;
                pct.textContent = Math.floor(val);
            }, 100);
        }

        // --- TOAST SYSTEM ---
        function showToast(msg) {
            const container = document.getElementById('toast-container');
            const toast = document.createElement('div');
            toast.className = 'bg-brand-blue text-white px-4 py-2 rounded-lg shadow-xl text-xs font-medium border border-blue-400/30 transform transition-all translate-y-4 opacity-0 flex items-center gap-2';
            toast.innerHTML = `<i data-lucide="check-circle-2" class="w-4 h-4"></i> ${msg}`;
            container.appendChild(toast);
            lucide.createIcons();
            
            requestAnimationFrame(() => {
                toast.classList.remove('translate-y-4', 'opacity-0');
            });
            
            setTimeout(() => {
                toast.classList.add('opacity-0');
                setTimeout(() => toast.remove(), 300);
            }, 3000);
        }


// Proxy toggle
const proxyBtn = document.getElementById('proxy-toggle-btn');
if(proxyBtn) {
    proxyBtn.addEventListener('click', () => {
        state.proxyMode = !state.proxyMode;
        const icon = proxyBtn.querySelector('i');
        if(icon) icon.setAttribute('data-lucide', state.proxyMode ? 'monitor-play' : 'monitor');
        proxyBtn.innerHTML = state.proxyMode ? 'Proxy: On' : 'Proxy: Off';
        proxyBtn.classList.toggle('bg-brand-blue/20', state.proxyMode);
        
        document.querySelectorAll('.tl-clip').forEach(clip => {
            const badge = clip.querySelector('.proxy-badge');
            if(badge) badge.classList.toggle('hidden', !state.proxyMode);
        });
        
        const mp = document.getElementById('meta-proxy');
        if(mp) mp.textContent = state.proxyMode ? 'On (720p)' : 'Off';
        
        const cp = document.getElementById('clip-info-proxy');
        if(cp) cp.innerHTML = state.proxyMode ? '<span class="proxy-badge">720p Proxy</span>' : '<span class="proxy-badge hidden">Off</span>';
        
        showToast(state.proxyMode ? "Proxy mode enabled" : "Proxy mode disabled", 'info');
    });
}

// Snap toggle
const snapBtn = document.getElementById('snap-toggle');
if(snapBtn) {
    snapBtn.addEventListener('click', () => {
        state.snapEnabled = !state.snapEnabled;
        snapBtn.classList.toggle('active', state.snapEnabled);
        showToast(state.snapEnabled ? "Snapping enabled" : "Snapping disabled", 'info');
    });
}

// Safe margins
const safeBtn = document.getElementById('safe-margins-btn');
if(safeBtn) {
    safeBtn.addEventListener('click', () => {
        state.safeMargins = !state.safeMargins;
        const sm = document.getElementById('safe-margins');
        const sma = document.getElementById('safe-margins-action');
        if(sm) sm.classList.toggle('hidden', !state.safeMargins);
        if(sma) sma.classList.toggle('hidden', !state.safeMargins);
        showToast(state.safeMargins ? "Safe margins enabled" : "Safe margins disabled", 'info');
    });
}
const panelMap={scopes:'scopes-panel',effects:'effects-panel',ai:'ai-panel',color:'color-panel',audio:'audio-panel',deliver:'deliver-panel',captions:'captions-overlay'};
function togglePanel(id){const el=document.getElementById(id);if(!el)return;el.classList.toggle('hidden');}
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>document.getElementById(b.dataset.close)?.classList.add('hidden')));
document.getElementById('toggle-ai')?.addEventListener('click',()=>togglePanel('ai-panel'));
document.getElementById('toggle-scopes')?.addEventListener('click',()=>togglePanel('scopes-panel'));
document.getElementById('toggle-effects')?.addEventListener('click',()=>togglePanel('effects-panel'));
document.querySelectorAll('.workspace-tab').forEach(tab=>tab.addEventListener('click',()=>{
 document.querySelectorAll('.workspace-tab').forEach(t=>t.classList.remove('active'));tab.classList.add('active');
 const w=tab.dataset.workspace;
 ['color-panel','audio-panel','deliver-panel'].forEach(id=>document.getElementById(id)?.classList.add('hidden'));
 if(w==='color')togglePanel('color-panel');
 if(w==='audio')togglePanel('audio-panel');
 if(w==='deliver')togglePanel('deliver-panel');
 if(w==='motion')showToast('Motion workspace activated: keyframes, masks and 3D controls ready');
 if(w==='fusion')showToast('Fusion workspace activated: node compositor ready');
 if(w==='edit')showToast('Edit workspace activated');
}));
// AI Actions with progress
let aiInterval = null;
function executeAIAction(action, btn, prompt) {
    if(state.aiRunning && action !== 'analyze') {
        showToast("AI is already running.", 'warning');
        return;
    }
    if(btn) { btn.classList.add('running'); state.aiRunning = true; }
    
    const container = document.getElementById('ai-progress-container');
    const bar = document.getElementById('ai-progress-bar');
    const text = document.getElementById('ai-progress-text');
    if(container) container.style.display = 'block';
    if(bar) bar.style.width = '0%';
    
    const names = {
        'analyze': 'Analyzing sequence...',
        'takes': 'Finding best takes...',
        'reframe': 'Auto-reframing...',
        'captions': 'Generating captions...',
        'color': 'Matching color...',
        'silence': 'Removing silence...',
        'custom-prompt': `Executing: ${prompt?.substring(0, 40) || '...'}`
    };
    if(text) text.textContent = names[action] || `Running ${action}...`;
    
    let step = 0;
    if(aiInterval) clearInterval(aiInterval);
    aiInterval = setInterval(() => {
        step++;
        const p = Math.min(95, (step / 10) * 100);
        if(bar) bar.style.width = `${p}%`;
        if(step === 3 && text) text.textContent = names[action]?.replace('...', ' (optimizing)...') || 'Processing...';
        if(step >= 10) {
            clearInterval(aiInterval);
            aiInterval = null;
            state.aiRunning = false;
            document.querySelectorAll('.ai-action').forEach(b => b.classList.remove('running'));
            if(bar) bar.style.width = '100%';
            if(text) text.textContent = 'Complete!';
            setTimeout(() => {
                if(container) container.style.display = 'none';
                if(bar) bar.style.width = '0%';
                showToast(`AI "${names[action]?.split(' ')[0] || action}" completed`, 'success');
                // Update analysis stats if applicable
                if(action === 'analyze') {
                    const d = document.getElementById('ai-dialogue-coverage');
                    const r = document.getElementById('ai-cut-rhythm');
                    const c = document.getElementById('ai-color-consistency');
                    const p = document.getElementById('ai-audio-peaks');
                    if(d) d.textContent = '97%';
                    if(r) r.textContent = 'Dynamic';
                    if(c) { c.textContent = 'Good'; c.className = 'text-brand-green'; }
                    if(p) { p.textContent = '0 alerts'; p.className = 'text-brand-green'; }
                }
                if(action === 'captions') generateMockCaptions();
                if(action === 'silence') {
                    setTimeout(() => showToast("Removed 3 silence segments (4.2s total)", 'success'), 1500);
                }
            }, 500);
        }
    }, 150);
}

function generateMockCaptions() {
    const list = document.getElementById('transcript-list');
    if(!list) return;
    const items = [
        { tc: '00:35.12', text: 'The future of video editing is here.' },
        { tc: '00:38.44', text: 'AI-powered tools transform workflows.' },
        { tc: '00:42.01', text: 'From rough cut to final export.' },
        { tc: '00:46.33', text: 'Smart captions auto-sync to speech.' },
        { tc: '00:50.18', text: 'Color matching across all shots.' },
    ];
    items.forEach(item => {
        const div = document.createElement('div');
        div.className = 'transcript-item';
        div.dataset.tc = item.tc;
        div.innerHTML = `
            <div class="flex items-start">
                <span class="tc">${item.tc}</span>
                <span class="text flex-1">${item.text.split(' ').map(w => '<span class="word">'+w+'</span>').join(' ')}</span>
            </div>
            <div class="mt-1 h-1.5 bg-black/30 rounded-full overflow-hidden transcript-wave-mini"></div>
        `;
        list.appendChild(div);
    });
    showToast(`Generated ${items.length} captions`, 'success');
}

// Override AI action handlers
document.querySelectorAll('.ai-action').forEach(b => {
    b.addEventListener('click', () => {
        const action = b.dataset.ai || b.textContent.trim().toLowerCase().replace(/\s+/g, '-');
        executeAIAction(action, b);
    });
});

const aiRunBtn = document.getElementById('ai-run');
if(aiRunBtn) {
    aiRunBtn.addEventListener('click', () => {
        const prompt = document.getElementById('ai-prompt')?.value.trim() || '';
        if(!prompt) { showToast("Enter a prompt for the AI", 'warning'); return; }
        executeAIAction('custom-prompt', aiRunBtn, prompt);
    });
}

const aiStopBtn = document.getElementById('ai-stop');
if(aiStopBtn) {
    aiStopBtn.addEventListener('click', () => {
        if(aiInterval) { clearInterval(aiInterval); aiInterval = null; state.aiRunning = false; }
        document.querySelectorAll('.ai-action').forEach(b => b.classList.remove('running'));
        const c = document.getElementById('ai-progress-container');
        if(c) c.style.display = 'none';
        showToast("AI action stopped", 'warning');
    });
}

const genCapBtn = document.getElementById('generate-captions-btn');
if(genCapBtn) {
    genCapBtn.addEventListener('click', () => executeAIAction('captions', genCapBtn));
}
// Add richer timeline lanes and controls without changing the existing visual system.
const lanes=document.querySelector('#timeline-area .relative.w-\\[2000px\\]');
if(lanes){
 const extra=document.createElement('div');extra.innerHTML=`
 <div class="track-lane"><div class="tl-clip text" style="left:360px;width:210px;background:rgba(191,90,242,.18);border-color:rgba(191,90,242,.5)"><i data-lucide="captions" class="w-3 h-3 mr-1"></i> CAPTIONS</div></div>
 <div class="track-lane"><div class="tl-clip audio" style="left:0;width:520px;background:rgba(10,132,255,.12);border-color:rgba(10,132,255,.35)"><i data-lucide="audio-lines" class="w-3 h-3 mr-1"></i> MUSIC / STEM</div></div>`;
 lanes.appendChild(extra);lucide.createIcons();
}
// Add a compact toolbar to the timeline header.
const tlbar=document.querySelector('#timeline-area')?.parentElement?.previousElementSibling;
if(tlbar){const tools=document.createElement('div');tools.className='flex items-center gap-1 ml-3';tools.innerHTML='<button class="tool-btn" id="snap-btn">SNAP</button><button class="tool-btn" id="ripple-btn">RIPPLE</button><button class="tool-btn" id="caption-btn"><i data-lucide="captions" class="w-3 h-3"></i></button><button class="tool-btn" id="audio-btn"><i data-lucide="sliders-horizontal" class="w-3 h-3"></i></button>';tlbar.querySelector('.flex.items-center.gap-4')?.appendChild(tools);lucide.createIcons();document.getElementById('snap-btn')?.addEventListener('click',e=>{e.currentTarget.classList.toggle('active');showToast('Timeline snapping toggled')});document.getElementById('ripple-btn')?.addEventListener('click',e=>{e.currentTarget.classList.toggle('active');showToast('Ripple edit toggled')});document.getElementById('caption-btn')?.addEventListener('click',()=>togglePanel('captions-overlay'));document.getElementById('audio-btn')?.addEventListener('click',()=>togglePanel('audio-panel'));}
// Upgrade selected clip with keyframe lane when clicked.
document.querySelectorAll('.tl-clip').forEach(c=>c.addEventListener('dblclick',()=>{showToast('Clip opened in Inspector');document.getElementById('properties-content')?.scrollTo({top:0,behavior:'smooth'});}));


// Professional application menus + functional panel toggles
const menuNames=['File','Edit','Composition','Layer','Effect','Tools','View','Window','Preferences','Help'];
const menuItems={
File:['New Project','Open Project…','Save','Save As…','Import Media…','Export / Deliver','Exit'],
Edit:['Undo','Redo','Cut','Copy','Paste','Duplicate','Select All'],
Composition:['New Sequence…','Sequence Settings…','Add Track','Render Preview'],
Layer:['New Text Layer','New Adjustment Layer','New Camera','New Null','Pre-compose','Enable Motion Blur'],
Effect:['Effect Controls','Effects & Presets','Color Grade','Audio Effects'],
Tools:['Selection','Razor','Pen / Mask','Text','Shape','Hand','Zoom'],
View:['Fit','100%','Safe Margins','Guides','Scopes','Full Screen'],
Window:['Project','Source Monitor','Program Monitor','Inspector','Effects','Scopes','Audio Mixer','AI Editor'],
Preferences:['Keyboard Shortcuts','Appearance','Media Cache','GPU / AI Engine'],
Help:['Keyboard Shortcuts','Documentation','System Diagnostics']
};
function runMenuCommand(a){
    if(a==='Keyboard Shortcuts'){openShortcuts();return;}
    if(a.includes('Effects')) togglePanel('effects-panel');
    else if(a.includes('Scopes')) togglePanel('scopes-panel');
    else if(a.includes('Color')) togglePanel('color-panel');
    else if(a.includes('Audio')) togglePanel('audio-panel');
    else if(a.includes('AI')) togglePanel('ai-panel');
    else if(a.includes('Export') || a.includes('Deliver')) showExport();
    else if(a.includes('New Text')) spawnMockNode('text', contextX||4600, contextY||4700, 'Text Layer');
    else if(a.includes('New Camera')) spawnMockNode('3d', contextX||4600, contextY||4700, '3D Camera');
    else if(a.includes('New Null')) spawnMockNode('null', contextX||4600, contextY||4700, 'Null Object');
    else showToast(a+' selected');
}
const topMenu=document.querySelectorAll('nav:first-of-type > div:first-child > div');
topMenu.forEach((item,i)=>{
    item.addEventListener('click',e=>{
        e.stopPropagation();
        const existing=document.querySelector('.menu-pop');
        if(existing && existing.dataset.menu===menuNames[i]){existing.remove();return;}
        document.querySelectorAll('.menu-pop').forEach(x=>x.remove());
        const pop=document.createElement('div');
        pop.className='menu-pop show';
        pop.dataset.menu=menuNames[i];
        pop.style.left=Math.max(4,item.getBoundingClientRect().left)+'px';
        pop.innerHTML=menuItems[menuNames[i]].map(x=>`<div class="menu-row"><span>${x}</span><span class="menu-key">${x.includes('…')?'›':''}</span></div>`).join('');
        document.body.appendChild(pop);
        pop.querySelectorAll('.menu-row').forEach(row=>row.addEventListener('click',()=>{
            runMenuCommand(row.firstElementChild.textContent);
            pop.remove();
        }));
    });
});

document.addEventListener('click',e=>{
    if(!e.target.closest('.menu-pop') && !e.target.closest('nav:first-of-type > div:first-child > div')){
        document.querySelectorAll('.menu-pop').forEach(x=>x.remove());
    }
});

// Click-to-collapse panels and inspector groups.
// Every collapsible header hides only its own sibling content, keeping the UI predictable.
document.querySelectorAll('.collapsible-header').forEach(header=>{
    header.addEventListener('click',e=>{
        e.stopPropagation();
        const target=header.dataset.collapseTarget;
        let body=null;

        // Explicit panel body, when one is named.
        if(target) body=document.querySelector(`[data-collapse-body="${target}"]`);

        // Inspector/effect cards: their content is the next sibling of the header.
        if(!body && header.parentElement){
            body=header.nextElementSibling;
        }

        if(body){
            body.classList.toggle('hidden');
            header.classList.toggle('collapsed');
            const icon=header.querySelector('.collapse-chevron');
            if(icon) icon.style.transform=body.classList.contains('hidden')?'rotate(-90deg)':'rotate(0deg)';
        }
    });
});
})();
// ============================================================
// ENHANCED FUNCTIONALITY LAYER
// ============================================================

// Step forward/backward
window.stepForward = function() {
    if(state.isPlaying) {
        state.isPlaying = false;
        if(playInterval) { clearInterval(playInterval); playInterval = null; }
        els.playIcon.setAttribute('data-lucide', 'play');
        const pp = document.getElementById('preview-play-icon');
        if(pp) pp.setAttribute('data-lucide', 'play');
        if(typeof lucide !== 'undefined') lucide.createIcons();
    }
    state.playheadX = Math.min(2000, state.playheadX + 2);
    updatePlayheadUI();
};

window.stepBackward = function() {
    if(state.isPlaying) {
        state.isPlaying = false;
        if(playInterval) { clearInterval(playInterval); playInterval = null; }
        els.playIcon.setAttribute('data-lucide', 'play');
        const pp = document.getElementById('preview-play-icon');
        if(pp) pp.setAttribute('data-lucide', 'play');
        if(typeof lucide !== 'undefined') lucide.createIcons();
    }
    state.playheadX = Math.max(0, state.playheadX - 2);
    updatePlayheadUI();
};

window.loopPlayback = function() {
    state.loopPlayback = !state.loopPlayback;
    const li = document.getElementById('preview-loop-icon');
    if(li) { li.setAttribute('data-lucide', 'repeat'); li.style.color = state.loopPlayback ? '#0A84FF' : ''; }
    showToast(state.loopPlayback ? "Loop enabled" : "Loop disabled", 'info');
};