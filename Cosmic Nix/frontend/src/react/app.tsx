// React App — Phase 9 full adoption + Cosmic Workspace V1 design integration
// Replaces the entire editor UI layout with React components
// Vanilla app.ts continues to handle engine logic (WebGL, Three.js, media, state)

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { createIcon } from '../ui/shadcn-primitives';

// ── Icon helper ──────────────────────────────────────────────────
interface IconProps {
    name: string;
    size?: number;
    className?: string;
    [key: string]: unknown;
}

function Icon({ name, size = 16, className = '', ...rest }: IconProps) {
    const el = createIcon(name, { size, className, ...rest });
    return <object data={null} ref={node => { if (node) Object.assign(node, el); }} />;
}

// ── Panel component with collapse/expand ─────────────────────────
interface PanelProps {
    title: string;
    icon?: string;
    children: React.ReactNode;
    onCollapse?: (collapsed: boolean) => void;
    collapsed?: boolean;
    className?: string;
    headerControls?: React.ReactNode;
}

function Panel({ title, icon, children, onCollapse, collapsed = false, className = '', headerControls }: PanelProps) {
    const chevron = collapsed ? 'chevron-down' : 'chevron-up';
    return (
        <div className={`flex flex-col h-full bg-white/5 backdrop-blur-sm border border-white/10 rounded-lg overflow-hidden ${className}`}>
            <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/10 shrink-0">
                <div className="flex items-center gap-2">
                    {icon && <Icon name={icon} size={13} className="text-white/70" />}
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-white/80">{title}</span>
                </div>
                <div className="flex items-center gap-1">
                    {headerControls}
                    {onCollapse !== undefined && (
                        <button onClick={() => onCollapse(!collapsed)} className="p-0.5 hover:bg-white/10 rounded transition-colors">
                            <Icon name={chevron} size={12} className="text-white/50" />
                        </button>
                    )}
                </div>
            </div>
            {!collapsed && (
                <div className="flex-1 overflow-auto">
                    {children}
                </div>
            )}
        </div>
    );
}

// ── Resizable Panel wrapper ──────────────────────────────────────
interface ResizablePanelProps {
    children: React.ReactNode;
    direction?: 'left' | 'right' | 'top' | 'bottom';
    minSize?: number;
    maxSize?: number;
    defaultSize?: number;
    onSizeChange?: (size: number) => void;
}

function ResizablePanel({ children, direction = 'right', minSize = 100, maxSize = 600, defaultSize = 280, onSizeChange }: ResizablePanelProps) {
    const [size, setSize] = useState(defaultSize);
    const [isDragging, setIsDragging] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    const startDrag = useCallback((e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
        const startX = e.clientX;
        const startSize = size;

        const onMove = (ev: MouseEvent) => {
            const delta = direction === 'left' || direction === 'right'
                ? (ev.clientX - startX)
                : (ev.clientY - startY);
            // For right resize, positive delta = wider
            // For left resize, positive delta = narrower (panel grows left)
            // For bottom resize, positive delta = taller
            // For top resize, positive delta = shorter (panel grows up)
            let newSize = direction === 'left'
                ? Math.min(maxSize, Math.max(minSize, startSize - delta))
                : direction === 'top'
                    ? Math.min(maxSize, Math.max(minSize, startSize - delta))
                    : Math.min(maxSize, Math.max(minSize, startSize + delta));
            setSize(newSize);
            onSizeChange?.(newSize);
        };

        const onUp = () => {
            setIsDragging(false);
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
        };

        const startY = e.clientY;
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    }, [direction, size, minSize, maxSize, onSizeChange]);

    const handleStyle: React.CSSProperties = direction === 'right'
        ? { position: 'absolute', right: 0, top: 0, bottom: 0, width: '3px', cursor: 'col-resize', zIndex: 50 }
        : direction === 'left'
            ? { position: 'absolute', left: 0, top: 0, bottom: 0, width: '3px', cursor: 'col-resize', zIndex: 50 }
            : direction === 'bottom'
                ? { position: 'absolute', bottom: 0, left: 0, right: 0, height: '3px', cursor: 'row-resize', zIndex: 50 }
                : { position: 'absolute', top: 0, left: 0, right: 0, height: '3px', cursor: 'row-resize', zIndex: 50 };

    return (
        <div ref={containerRef} className="relative flex flex-col" style={{ width: direction === 'left' || direction === 'right' ? size + 'px' : 'auto', height: direction === 'top' || direction === 'bottom' ? size + 'px' : 'auto' }}>
            <div style={handleStyle} onMouseDown={startDrag} className={isDragging ? 'bg-white/30' : 'hover:bg-white/20 transition-colors'} />
            {children}
        </div>
    );
}

// ── Menu Bar ─────────────────────────────────────────────────────
function MenuBar() {
    const [activeMenu, setActiveMenu] = useState<string | null>(null);

    const menus = [
        { id: 'file', label: 'File', items: ['New Project', 'Open Project', 'Save', 'Save As...', 'Import Media', 'Export', 'Close'] },
        { id: 'edit', label: 'Edit', items: ['Undo', 'Redo', 'Cut', 'Copy', 'Paste', 'Select All', 'Preferences'] },
        { id: 'composition', label: 'Composition', items: ['New Composition', 'Composition Settings', 'Add to Render Queue'] },
        { id: 'layer', label: 'Layer', items: ['New Layer', 'Pre-compose', 'Duplicate', 'Delete', 'Group'] },
        { id: 'effect', label: 'Effect', items: ['Apply Effect', 'Remove Effect', 'Effect Controls'] },
        { id: 'tools', label: 'Tools', items: ['Selection', 'Razor', 'Text', 'Shape', 'Hand', 'Zoom'] },
        { id: 'view', label: 'View', items: ['Timeline', 'Scopes', 'Effects', '3D Viewport', 'Safe Margins'] },
        { id: 'window', label: 'Window', items: ['AI Panel', 'Media Browser', 'Inspector', 'Project Settings'] },
        { id: 'preferences', label: 'Preferences', items: ['General', 'Playback', 'Audio', 'Media'] },
        { id: 'help', label: 'Help', items: ['Documentation', 'Keyboard Shortcuts', 'About'] },
    ];

    return (
        <nav className="h-7 bg-[#050505] border-b border-white/5 flex items-center px-2 text-[11px] text-brand-text/70 z-50 shrink-0 w-full">
            <div className="flex items-center gap-0.5">
                {menus.map(menu => (
                    <div key={menu.id}>
                        <button
                            onClick={() => setActiveMenu(activeMenu === menu.id ? null : menu.id)}
                            className={`px-2.5 py-1 hover:bg-white/10 hover:text-white rounded cursor-pointer transition ${activeMenu === menu.id ? 'bg-white/10 text-white' : ''}`}
                        >
                            {menu.label}
                        </button>
                        {activeMenu === menu.id && (
                            <div className="absolute top-full left-0 bg-[#1a1a1a] border border-white/10 rounded-lg shadow-2xl py-1 min-w-[180px] z-50">
                                {menu.items.map(item => (
                                    <div key={item} className="px-3 py-1.5 hover:bg-white/10 cursor-pointer text-[11px] text-white/80 flex items-center gap-2">
                                        <span className="text-brand-muted text-[9px]">{item === 'New Project' ? '⌘N' : item === 'Open Project' ? '⌘O' : item === 'Save' ? '⌘S' : item === 'Undo' ? '⌘Z' : item === 'Redo' ? '⇧⌘Z' : ''}</span>
                                        {item}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                ))}
            </div>
            <div className="ml-auto flex items-center gap-3 pr-2">
                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded text-[9px] text-brand-muted hover:text-white cursor-pointer transition">
                    <div className="w-1.5 h-1.5 rounded-full bg-brand-green shadow-[0_0_5px_#28BC4E]"></div>
                    <span id="ai-status-text">AI Engine Active</span>
                </div>
                <div className="w-px h-3 bg-white/10"></div>
                <div className="flex items-center gap-2">
                    <button className="px-2 py-0.5 text-[10px] bg-white/5 rounded hover:bg-white/10 transition" id="proxy-toggle-btn">
                        <Icon name="monitor" size={10} className="inline mr-1" /> Proxy: Off
                    </button>
                    <div className="text-[10px] text-brand-blue cursor-pointer hover:text-blue-400 transition">Workspace: Default</div>
                </div>
            </div>
        </nav>
    );
}

// ── Top Bar (Playback + Tools) ────────────────────────────────────
function TopBar() {
    const [isPlaying, setIsPlaying] = useState(false);
    const [snapEnabled, setSnapEnabled] = useState(true);

    return (
        <header className="h-12 glass-panel border-b-0 flex items-center justify-between px-4 z-40 shrink-0">
            {/* Playback Controls */}
            <div className="flex items-center gap-2">
                <button onClick={() => setIsPlaying(!isPlaying)} className="p-1.5 hover:bg-white/10 rounded transition text-white" title="Play/Pause (Space)">
                    <Icon name={isPlaying ? 'pause' : 'play'} size={14} className="fill-current" />
                </button>
                <button className="p-1.5 hover:bg-white/10 rounded transition text-white/70" title="Previous Frame (Left Arrow)">
                    <Icon name="skip-back" size={14} />
                </button>
                <button className="p-1.5 hover:bg-white/10 rounded transition text-white/70" title="Next Frame (Right Arrow)">
                    <Icon name="skip-forward" size={14} />
                </button>
                <button className="p-1.5 hover:bg-white/10 rounded transition text-white/70" title="Loop Playback">
                    <Icon name="repeat" size={14} />
                </button>
                <div className="w-px h-4 bg-white/10 mx-1"></div>
                <div className="flex items-center gap-1 bg-black/40 rounded px-2 py-0.5">
                    <span className="font-mono text-sm tracking-wider text-brand-blue" id="main-timecode">00:00:00:00</span>
                    <span className="font-mono text-xs text-brand-muted">/ <span id="sequence-duration">00:01:30:00</span></span>
                </div>
            </div>

            {/* Canvas Tools */}
            <div className="flex items-center bg-black/40 rounded-lg p-1 border border-white/5">
                {[
                    { icon: 'mouse-pointer-2', label: 'Move (V)', active: true },
                    { icon: 'scissors', label: 'Razor (C)', active: false },
                    { icon: 'type', label: 'Text (T)', active: false },
                    { icon: 'hexagon', label: 'Shape (S)', active: false },
                    { icon: 'split', label: 'Transition', active: false },
                    { icon: 'video', label: '3D Camera', active: false },
                    { icon: 'hand', label: 'Hand (H)', active: false },
                ].map((tool, i) => (
                    <button key={i} className={`p-1.5 rounded transition ${tool.active ? 'text-brand-blue tool-btn-active' : 'text-brand-muted hover:text-white'}`} title={tool.label}>
                        <Icon name={tool.icon} size={14} />
                    </button>
                ))}
                <div className="w-px h-4 bg-white/10 mx-1"></div>
                <button onClick={() => setSnapEnabled(!snapEnabled)} className={`p-1.5 rounded text-brand-blue ${snapEnabled ? 'tool-btn-active' : 'text-brand-muted hover:text-white'}`} title="Toggle Snapping (N)">
                    <Icon name="crosshair" size={11} />
                    <span className="text-[8px] ml-1">SNAP</span>
                </button>
            </div>

            {/* Window Controls */}
            <div className="flex items-center gap-2">
                <button className="text-xs text-brand-muted hover:text-white transition" id="safe-margins-btn">
                    <Icon name="maximize" size={11} className="mr-1" /> Safe Margins
                </button>
                <div className="w-px h-4 bg-white/10"></div>
                <button className="px-3 py-1 bg-brand-blue hover:bg-blue-500 text-white text-xs font-semibold rounded transition shadow-[0_0_10px_rgba(10,132,255,0.3)]">
                    <Icon name="download" size={12} className="mr-1" /> Export
                </button>
            </div>
        </header>
    );
}

// ── Workspace Strip ──────────────────────────────────────────────
function WorkspaceStrip() {
    const [activeWorkspace, setActiveWorkspace] = useState('edit');

    const workspaces = [
        { id: 'edit', label: 'Edit', icon: 'scissors' },
        { id: 'color', label: 'Color', icon: 'palette' },
        { id: 'fusion', label: 'Fusion', icon: 'nodes' },
        { id: 'audio', label: 'Fairlight', icon: 'audio-lines' },
        { id: 'motion', label: 'Motion', icon: 'key-round' },
    ];

    return (
        <div className="workspace-strip overflow-x-auto no-scrollbar" id="workspace-strip">
            <span className="text-[9px] text-brand-muted mr-2 flex-shrink-0">WORKSPACE</span>
            {workspaces.map(ws => (
                <button
                    key={ws.id}
                    onClick={() => setActiveWorkspace(ws.id)}
                    className={`workspace-tab flex-shrink-0 ${activeWorkspace === ws.id ? 'active' : ''}`}
                    data-workspace={ws.id}
                >
                    <Icon name={ws.icon} size={10} className="w-3 h-3" />{ws.label}
                </button>
            ))}

            {/* Categorized Tool Dropdowns */}
            <div className="ml-4 flex items-center gap-2 flex-shrink-0">
                {/* Panels Dropdown */}
                <div className="relative group inline-block">
                    <button className="tool-btn"><Icon name="layout-panel-left" size={10} className="w-3 h-3" /> Panels <Icon name="chevron-down" size={8} className="w-2.5 h-2.5 opacity-50" /></button>
                    <div className="absolute left-0 top-full mt-1 w-36 bg-[#121214] border border-white/10 rounded-md shadow-xl overflow-hidden opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-[100] translate-y-[-5px] group-hover:translate-y-0 flex flex-col">
                        <button className="px-3 py-2 text-[9px] text-left text-white hover:bg-white/10 flex items-center gap-2" id="toggle-project-panel"><Icon name="folder" size={10} className="w-3 h-3" /> Project Bin</button>
                        <button className="px-3 py-2 text-[9px] text-left text-white hover:bg-white/10 flex items-center gap-2" id="toggle-effect-controls"><Icon name="sliders-horizontal" size={10} className="w-3 h-3" /> Effect Controls</button>
                        <button className="px-3 py-2 text-[9px] text-left text-white hover:bg-white/10 flex items-center gap-2" id="toggle-effects"><Icon name="wand-2" size={10} className="w-3 h-3" /> Effects Library</button>
                    </div>
                </div>

                {/* Scopes Dropdown */}
                <div className="relative group inline-block">
                    <button className="tool-btn"><Icon name="activity" size={10} className="w-3 h-3" /> Scopes <Icon name="chevron-down" size={8} className="w-2.5 h-2.5 opacity-50" /></button>
                    <div className="absolute left-0 top-full mt-1 w-32 bg-[#121214] border border-white/10 rounded-md shadow-xl overflow-hidden opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-[100] translate-y-[-5px] group-hover:translate-y-0 flex flex-col">
                        <button className="px-3 py-2 text-[9px] text-left text-white hover:bg-white/10 flex items-center gap-2" id="toggle-scopes"><Icon name="bar-chart-2" size={10} className="w-3 h-3" /> Open Scopes</button>
                        <button className="px-3 py-2 text-[9px] text-left text-white hover:bg-white/10 flex items-center gap-2" data-close="scopes-panel"><Icon name="x" size={10} className="w-3 h-3 text-brand-red" /> Close Scopes</button>
                    </div>
                </div>

                {/* AI Tools Dropdown */}
                <div className="relative group inline-block">
                    <button className="tool-btn ai-glow-btn text-brand-blue border-brand-blue/30 bg-brand-blue/10"><Icon name="bot" size={10} className="w-3 h-3" /> AI Tools <Icon name="chevron-down" size={8} className="w-2.5 h-2.5 opacity-50" /></button>
                    <div className="absolute left-0 top-full mt-1 w-40 bg-[#121214] border border-brand-blue/30 rounded-md shadow-[0_0_15px_rgba(10,132,255,0.15)] overflow-hidden opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-[100] translate-y-[-5px] group-hover:translate-y-0 flex flex-col">
                        <button className="px-3 py-2 text-[9px] text-left hover:bg-brand-blue/20 text-brand-blue flex items-center gap-2 ai-glow-btn" id="toggle-ai"><Icon name="sparkles" size={10} className="w-3 h-3" /> AI Copilot</button>
                        <button className="px-3 py-2 text-[9px] text-left hover:bg-white/10 text-white flex items-center gap-2 ai-glow-btn"><Icon name="scissors" size={10} className="w-3 h-3" /> Auto-Cut Silence</button>
                        <button className="px-3 py-2 text-[9px] text-left hover:bg-white/10 text-white flex items-center gap-2 ai-glow-btn"><Icon name="type" size={10} className="w-3 h-3" /> Auto-Captions</button>
                    </div>
                </div>
            </div>

            {/* Canvas Tools (liquid-glass bar) */}
            <div className="liquid-glass rounded-lg px-2 py-1 flex items-center gap-1 overflow-x-auto no-scrollbar mx-auto shadow-[0_0_15px_rgba(255,255,255,0.05)] border border-white/10 max-w-[350px]">
                <button className="flex-shrink-0 p-1 hover:bg-white/10 rounded text-brand-blue" title="Move (V)"><Icon name="mouse-pointer-2" size={11} className="w-3.5 h-3.5" /></button>
                <button className="flex-shrink-0 p-1 hover:bg-white/10 rounded text-brand-muted" title="Razor (C)"><Icon name="scissors" size={11} className="w-3.5 h-3.5" /></button>
                <button className="flex-shrink-0 p-1 hover:bg-white/10 rounded text-brand-muted" title="Text (T)"><Icon name="type" size={11} className="w-3.5 h-3.5" /></button>
                <button className="flex-shrink-0 p-1 hover:bg-white/10 rounded text-brand-muted" title="Shape (S)"><Icon name="hexagon" size={11} className="w-3.5 h-3.5" /></button>
                <button className="flex-shrink-0 p-1 hover:bg-white/10 rounded text-brand-muted" title="Transition"><Icon name="split" size={11} className="w-3.5 h-3.5" /></button>
                <button className="flex-shrink-0 p-1 hover:bg-white/10 rounded text-brand-muted" title="3D Camera"><Icon name="video" size={11} className="w-3.5 h-3.5" /></button>
                <button className="flex-shrink-0 p-1 hover:bg-white/10 rounded text-brand-muted" title="Hand (H)"><Icon name="hand" size={11} className="w-3.5 h-3.5" /></button>
                <button className="flex-shrink-0 p-1 hover:bg-white/10 rounded text-brand-muted" title="Zoom (Z)"><Icon name="zoom-in" size={11} className="w-3.5 h-3.5" /></button>
                <button className="flex-shrink-0 p-1 hover:bg-white/10 rounded text-brand-muted" title="Pen (P)"><Icon name="pen-tool" size={11} className="w-3.5 h-3.5" /></button>
            </div>
        </div>
    );
}

// ── Media Browser Panel (React) ──────────────────────────────────
function MediaBrowserPanel() {
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');
    const [collapsed, setCollapsed] = useState(false);

    const clips = [
        { name: 'A001_C005.mp4', duration: '00:15', type: 'video', color: 'blue' },
        { name: 'Drone_Shot.mov', duration: '02:34', type: 'video', color: 'emerald' },
        { name: 'Ambient_Track.wav', duration: '03:45', type: 'audio', color: 'green' },
        { name: 'Interview_Broll_01.mp4', duration: '01:20', type: 'video', color: 'purple' },
    ];

    const filtered = clips.filter(c => {
        const matchSearch = c.name.toLowerCase().includes(search.toLowerCase());
        const matchFilter = filter === 'all' || (filter === 'video' && c.type === 'video') || (filter === 'audio' && c.type === 'audio');
        return matchSearch && matchFilter;
    });

    const colorMap: Record<string, string> = {
        blue: 'from-blue-900/40 to-slate-900',
        emerald: 'from-emerald-900/40 to-slate-900',
        green: 'bg-black/40',
        purple: 'from-purple-900/40 to-slate-900',
    };

    return (
        <div className="flex-1 flex flex-col border-b border-white/5 collapsible" data-collapse-id="project-media">
            <div className="h-10 px-3 flex items-center justify-between border-b border-white/5 collapsible-header" data-collapse-target="project-media">
                <span className="text-xs font-semibold uppercase tracking-wider text-brand-muted flex items-center gap-1.5">
                    <Icon name="chevron-down" size={10} className="w-3 h-3 collapse-chevron" />Project Media
                </span>
                <div className="flex gap-1">
                    <button className="p-1 hover:bg-white/10 rounded" title="Search"><Icon name="search" size={11} /></button>
                    <button className="p-1 hover:bg-white/10 rounded" title="Import"><Icon name="folder-plus" size={11} /></button>
                </div>
            </div>
            {!collapsed && (
                <div className="flex-1 flex flex-col overflow-hidden">
                    {/* Search + Filter */}
                    <div className="p-2 border-b border-white/5 space-y-2" data-collapse-body="project-media">
                        <div className="relative">
                            <Icon name="search" size={9} className="absolute left-2 top-1.5 text-brand-muted" />
                            <input
                                type="text"
                                placeholder="Search project..."
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                className="w-full bg-black/40 border border-white/10 rounded text-[10px] pl-6 py-1 text-white focus:outline-none focus:border-brand-blue"
                            />
                        </div>
                        <div className="flex gap-1 overflow-x-auto no-scrollbar">
                            {['all', 'video', 'audio', 'comps'].map(f => (
                                <button
                                    key={f}
                                    onClick={() => setFilter(f)}
                                    className={`px-2 py-0.5 rounded text-[9px] cursor-pointer whitespace-nowrap ${(filter === f ? 'bg-brand-blue/20 text-brand-blue border border-brand-blue/30' : 'bg-white/5 text-brand-muted hover:text-white')}`}
                                >
                                    {f.charAt(0).toUpperCase() + f.slice(1)}
                                </button>
                            ))}
                        </div>
                    </div>
                    {/* Bins */}
                    <div className="p-2 space-y-1 text-xs text-brand-text">
                        {[
                            { icon: 'folder', label: 'Videos (12)', color: 'blue' },
                            { icon: 'folder', label: 'Audio (5)', color: 'green' },
                            { icon: 'folder', label: 'Assets (8)', color: 'orange' },
                        ].map((bin, i) => (
                            <div key={i} className="flex items-center gap-2 p-1.5 hover:bg-white/5 rounded cursor-pointer">
                                <Icon name={bin.icon} size={12} className={`text-brand-${bin.color} fill-brand-${bin.color}/20`} />
                                {bin.label}
                            </div>
                        ))}
                    </div>
                    {/* Thumbnails */}
                    <div className="flex-1 overflow-y-auto p-2 grid grid-cols-2 gap-2 content-start" id="media-thumbnails">
                        {filtered.map((clip, i) => (
                            <div key={clip.name} className="bg-black/50 border border-white/10 rounded hover:border-brand-blue cursor-grab group relative overflow-hidden h-20 media-item" draggable={true} data-clip={clip.name}>
                                <div className={`absolute inset-0 bg-gradient-to-br ${colorMap[clip.color] || colorMap.blue} flex items-center justify-center`}>
                                    <Icon name="play" size={16} className="text-white/50 group-hover:text-white transition" />
                                </div>
                                {clip.type === 'audio' && (
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <Icon name="music" size={16} className="text-brand-green/50" />
                                    </div>
                                )}
                                <div className="absolute bottom-1 left-1 text-[9px] font-mono bg-black/60 px-1 rounded">{clip.name}</div>
                                <div className="absolute top-1 right-1 text-[9px] font-mono bg-brand-blue/80 text-white px-1 rounded">{clip.duration}</div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

// ── Metadata Panel ───────────────────────────────────────────────
function MetadataPanel() {
    const [collapsed, setCollapsed] = useState(false);

    return (
        <div className={`h-1/3 bg-black/20 p-3 flex flex-col gap-2 overflow-y-auto collapsible ${collapsed ? 'hidden' : ''}`} data-collapse-id="metadata">
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-muted border-b border-white/5 pb-2 collapsible-header cursor-pointer" onClick={() => setCollapsed(!collapsed)} data-collapse-target="metadata">
                <Icon name="chevron-down" size={10} className="w-3 h-3 collapse-chevron inline-block mr-1" />Metadata
            </span>
            {!collapsed && (
                <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]" data-collapse-body="metadata">
                    <span className="text-brand-muted">File</span><span className="text-brand-text truncate" id="meta-file">A001_C005.mp4</span>
                    <span className="text-brand-muted">Resolution</span><span className="text-brand-text" id="meta-res">3840 x 2160</span>
                    <span className="text-brand-muted">FPS</span><span className="text-brand-text" id="meta-fps">23.976</span>
                    <span className="text-brand-muted">Codec</span><span className="text-brand-text" id="meta-codec">Apple ProRes 422</span>
                    <span className="text-brand-muted">Duration</span><span className="text-brand-text" id="meta-duration">00:00:15:00</span>
                    <span className="text-brand-muted">Audio</span><span className="text-brand-text" id="meta-audio">48kHz / 24-bit</span>
                    <span className="text-brand-muted">Proxy</span><span className="text-brand-text" id="meta-proxy">Off</span>
                </div>
            )}
        </div>
    );
}

// ── Preview Monitor ──────────────────────────────────────────────
function PreviewMonitor() {
    const [isPlaying, setIsPlaying] = useState(false);
    const [loop, setLoop] = useState(false);
    const [timecode, setTimecode] = useState('00:00:14:12');
    const [zoom, setZoom] = useState(42);
    const [collapsed, setCollapsed] = useState(false);

    return (
        <div className="absolute top-6 right-6 w-[420px] glass-panel rounded-xl overflow-hidden shadow-2xl z-40 border border-white/10 flex flex-col" id="preview-monitor">
            <button id="preview-collapsed-icon" className="preview-collapsed-icon" title="Expand Program monitor" aria-label="Expand Program monitor"><Icon name="monitor-play" size={16} className="w-5 h-5" /></button>
            <div className="h-8 bg-white/5 flex items-center justify-between px-3 cursor-move border-b border-white/5" id="preview-header">
                <div className="flex items-center gap-2">
                    <Icon name="monitor-play" size={12} className="w-3.5 h-3.5 text-brand-blue" />
                    <span className="text-[11px] font-semibold text-brand-text tracking-wide">Program</span>
                </div>
                <div className="flex gap-1">
                    <button className="dock-collapse-btn" id="preview-collapse-btn" title="Collapse Program monitor" aria-label="Collapse Program monitor"><Icon name="chevron-up" size={12} className="w-3.5 h-3.5" /></button>
                    <button className="w-2.5 h-2.5 rounded-full bg-brand-muted hover:bg-brand-red transition"></button>
                </div>
            </div>
            <div className="aspect-video bg-[#050505] relative flex flex-col items-center justify-center overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent z-10 pointer-events-none"></div>
                <img src="https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop" className="absolute inset-0 w-full h-full object-cover opacity-60" alt="Preview Frame" />
                <div className="z-20 text-center">
                    <p className="text-xs font-mono text-white/50 bg-black/50 px-2 rounded mb-1 border border-white/10">V1: A001_C005.mp4</p>
                    <h2 className="text-3xl font-bold tracking-tight text-white drop-shadow-lg" style={{ fontFamily: 'Inter, sans-serif' }}>AI EDITORIAL</h2>
                </div>
                <div className="absolute inset-[5%] border border-white/20 border-dashed z-20 pointer-events-none hidden" id="safe-margins"></div>
                <div className="absolute inset-[10%] border border-brand-red/30 border-dashed z-20 pointer-events-none hidden" id="safe-margins-action"></div>
            </div>
            <div className="h-10 bg-[#121214] flex items-center justify-between px-3 text-brand-muted">
                <span className="font-mono text-[10px]">Fit (42%)</span>
                <div className="flex gap-3">
                    <Icon name="skip-back" size={13} className="w-4 h-4 hover:text-white cursor-pointer" />
                    <Icon name={isPlaying ? 'pause' : 'play'} size={13} className="w-4 h-4 hover:text-white cursor-pointer fill-current text-brand-text" onClick={() => setIsPlaying(!isPlaying)} />
                    <Icon name="skip-forward" size={13} className="w-4 h-4 hover:text-white cursor-pointer" />
                </div>
                <span className="font-mono text-[10px] text-brand-blue">{timecode}</span>
            </div>
        </div>
    );
}

// ── Effect Controls Panel (React) ───────────────────────────────
function EffectControlsPanel() {
    const [selectedClip, setSelectedClip] = useState<string | null>(null);
    const [activeSection, setActiveSection] = useState<string | null>('transform');
    const [collapseSections, setCollapseSections] = useState<Record<string, boolean>>({
        transform: false,
        text: false,
        camera: false,
        lumetri: false,
        effects: false,
        info: false,
    });

    const toggleSection = (section: string) => {
        setCollapseSections(prev => ({ ...prev, [section]: !prev[section] }));
    };

    const sections = [
        { id: 'transform', label: 'Transform', icon: 'sliders-horizontal', defaultOpen: true },
        { id: 'text', label: 'Text Properties', icon: 'type' },
        { id: 'camera', label: '3D Camera', icon: 'video' },
        { id: 'lumetri', label: 'Lumetri Color', icon: 'palette' },
        { id: 'fx', label: 'Add Effect', icon: 'plus' },
        { id: 'info', label: 'Clip Info', icon: 'info' },
    ];

    return (
        <div className="flex-1 overflow-y-auto p-3 space-y-4" id="properties-content" data-collapse-body="effect-controls">
            {/* Transform */}
            <div className="border border-white/5 rounded-lg bg-black/20 overflow-hidden">
                <div className="bg-white/5 px-2 py-1.5 flex items-center justify-between collapsible-header cursor-pointer" onClick={() => toggleSection('transform')}>
                    <div className="flex items-center gap-2">
                        <Icon name={collapseSections.transform ? 'chevron-down' : 'chevron-right'} size={10} className="text-brand-muted" />
                        <span className="text-[11px] font-semibold text-brand-text">Transform</span>
                    </div>
                    <Icon name="rotate-ccw" size={10} className="text-brand-muted hover:text-white" />
                </div>
                {!collapseSections.transform && (
                    <div className="p-2 space-y-3" data-collapse-body="transform-params">
                        {[
                            { label: 'Position', keys: ['x', 'y'], values: [960, 540], kf: 'pos' },
                            { label: 'Scale', key: 'scale', value: 100, kf: 'scale', suffix: '%' },
                            { label: 'Rotation', key: 'rot', value: 0, kf: 'rot', suffix: '°' },
                            { label: 'Opacity', key: 'opacity', value: 100, kf: 'opacity', suffix: '%', slider: true },
                        ].map((field, i) => (
                            <div key={i} className="flex items-center gap-2">
                                <div className={`kf-diamond ${field.kf === 'pos' || field.kf === 'opacity' ? 'active' : ''}`}></div>
                                <span className="pro-label w-16 mb-0">{field.label}</span>
                                {field.keys ? (
                                    <div className="flex gap-1 flex-1">
                                        <input type="number" value={field.values[0]} className="pro-input w-full text-center" />
                                        <input type="number" value={field.values[1]} className="pro-input w-full text-center" />
                                    </div>
                                ) : field.slider ? (
                                    <>
                                        <input type="range" value={field.value} className="flex-1 accent-brand-blue" />
                                        <span className="text-[10px] text-brand-text w-6 text-right">{field.value}%</span>
                                    </>
                                ) : (
                                    <div className="flex gap-1 flex-1 items-center">
                                        <input type="number" value={field.value} className="pro-input w-12 text-right" />
                                        <span className="text-[10px] text-brand-muted">{field.suffix}</span>
                                    </div>
                                )}
                            </div>
                        ))}
                        <div className="border border-white/5 rounded p-2 mt-2">
                            <div className="flex items-center justify-between text-[8px] text-brand-muted mb-1">
                                <span>Keyframes</span>
                                <span className="text-brand-blue cursor-pointer">+ Add</span>
                            </div>
                            <div className="space-y-1">
                                <div className="flex items-center gap-2 text-[9px]"><span className="text-brand-blue">●</span> <span className="font-mono">00:00:14:12</span> <span>Position</span><span className="text-[7px] text-brand-muted">(960, 540)</span></div>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Text Properties */}
            <div className="border border-white/5 rounded-lg bg-black/20 overflow-hidden">
                <div className="bg-white/5 px-2 py-1.5 flex items-center justify-between collapsible-header cursor-pointer" onClick={() => toggleSection('text')}>
                    <div className="flex items-center gap-2">
                        <Icon name={collapseSections.text ? 'chevron-down' : 'chevron-right'} size={10} className="text-brand-muted" />
                        <span className="text-[11px] font-semibold text-brand-text">Text Properties</span>
                    </div>
                    <Icon name="type" size={10} className="text-brand-muted hover:text-white" />
                </div>
                {!collapseSections.text && (
                    <div className="p-2 space-y-3" data-collapse-body="text-params">
                        <div>
                            <span className="pro-label">Font Family</span>
                            <select className="pro-input w-full">
                                <option>Inter</option><option>Helvetica Neue</option><option>Bebas Neue</option>
                            </select>
                        </div>
                        <div className="flex gap-2">
                            <div className="flex-1"><span className="pro-label">Size</span><input type="number" value="72" className="pro-input w-full" /></div>
                            <div className="flex-1"><span className="pro-label">Tracking</span><input type="number" value="50" className="pro-input w-full" /></div>
                        </div>
                        <div><span className="pro-label">Color</span><input type="color" value="#FFFFFF" className="w-full h-6 rounded cursor-pointer" /></div>
                        <div className="flex items-center gap-2">
                            <label className="pro-label mb-0">Bold</label><input type="checkbox" className="accent-brand-blue" />
                            <label className="pro-label mb-0 ml-3">Italic</label><input type="checkbox" className="accent-brand-blue" />
                        </div>
                    </div>
                )}
            </div>

            {/* 3D Camera */}
            <div className="border border-white/5 rounded-lg bg-black/20 overflow-hidden">
                <div className="bg-white/5 px-2 py-1.5 flex items-center justify-between collapsible-header cursor-pointer" onClick={() => toggleSection('camera')}>
                    <div className="flex items-center gap-2">
                        <Icon name={collapseSections.camera ? 'chevron-down' : 'chevron-right'} size={10} className="text-brand-muted" />
                        <span className="text-[11px] font-semibold text-brand-text">3D Camera</span>
                    </div>
                    <Icon name="video" size={10} className="text-brand-muted hover:text-white" />
                </div>
                {!collapseSections.camera && (
                    <div className="p-2 space-y-3" data-collapse-body="camera-3d">
                        <div className="flex items-center gap-2">
                            <div className="kf-diamond active"></div>
                            <span className="pro-label w-16 mb-0">Z-Position</span>
                            <input type="number" value="-1500" className="pro-input flex-1 text-center" />
                        </div>
                        <div className="flex items-center gap-2">
                            <div className="kf-diamond"></div>
                            <span className="pro-label w-16 mb-0">Depth of Field</span>
                            <input type="checkbox" checked className="accent-brand-blue" />
                            <span className="text-[10px] text-brand-muted ml-2">Enabled</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="pro-label w-16 mb-0">Focal Length</span>
                            <input type="number" value="35" className="pro-input w-16 text-center" />
                            <span className="text-[10px] text-brand-muted">mm</span>
                        </div>
                    </div>
                )}
            </div>

            {/* Lumetri Color */}
            <div className="border border-white/5 rounded-lg bg-black/20 overflow-hidden">
                <div className="bg-white/5 px-2 py-1.5 flex items-center justify-between collapsible-header cursor-pointer" onClick={() => toggleSection('lumetri')}>
                    <div className="flex items-center gap-2">
                        <input type="checkbox" checked className="accent-brand-blue" />
                        <span className="text-[11px] font-semibold text-brand-text">Lumetri Color</span>
                    </div>
                </div>
                {!collapseSections.lumetri && (
                    <div className="p-2 space-y-2" data-collapse-body="lumetri-color">
                        {[
                            { label: 'Temperature', value: -15, min: -100, max: 100, color: 'brand-orange', display: -15 },
                            { label: 'Contrast', value: 20, min: -100, max: 100, color: 'brand-text', display: 20 },
                            { label: 'Saturation', value: 110, min: 0, max: 200, color: 'brand-blue', display: 110 },
                            { label: 'Exposure', value: 0, min: -100, max: 100, color: 'brand-green', display: 0 },
                        ].map((field, i) => (
                            <div key={i}>
                                <div className="flex justify-between mb-1"><span className="pro-label">{field.label}</span><span className="text-[10px] font-mono text-brand-muted">{field.display}</span></div>
                                <input type="range" min={field.min} max={field.max} value={field.value} className={`accent-${field.color}`} />
                            </div>
                        ))}
                        <div className="flex gap-1 mt-2">
                            <button className="tool-btn w-full text-[8px]">Reset</button>
                            <button className="tool-btn w-full text-[8px]">Copy</button>
                            <button className="tool-btn w-full text-[8px]">Paste</button>
                        </div>
                    </div>
                )}
            </div>

            {/* Added Effects (cosmic-effect-panel) */}
            <div className="cosmic-effect-panel border border-white/5 rounded-lg bg-black/20 overflow-hidden" data-effect-panel="add-effects">
               <div className="cosmic-effect-panel-head bg-white/5 px-2 py-1.5 flex items-center justify-between collapsible-header cursor-pointer" data-effect-collapse="add-effects" onClick={() => toggleSection('effects')}>
                   <div className="flex items-center gap-2">
                       <Icon name={collapseSections.effects ? 'chevron-down' : 'chevron-right'} size={10} className="w-3 h-3 text-brand-muted cosmic-effect-chevron" />
                       <span className="text-[11px] font-semibold text-brand-text">Added Effects</span>
                   </div>
                   <span className="text-[8px] text-brand-muted uppercase tracking-wider">FX</span>
               </div>
               {!collapseSections.effects && (
                   <div className="cosmic-effect-panel-body p-2 space-y-2 text-xs">
                       <label className="cosmic-effect-option flex items-center gap-2"><input type="checkbox" className="accent-brand-blue" /><span>Gaussian Blur</span><span className="cosmic-fx-badge ml-auto">FX</span></label>
                       <label className="cosmic-effect-option cosmic-effect-option-glow flex items-center gap-2"><input type="checkbox" checked className="accent-brand-blue" /><span>Glow</span><span className="cosmic-fx-badge ml-auto">FX</span></label>
                       <label className="cosmic-effect-option flex items-center gap-2"><input type="checkbox" className="accent-brand-blue" /><span>Film Grain</span><span className="cosmic-fx-badge ml-auto">FX</span></label>
                       <label className="cosmic-effect-option cosmic-effect-option-sweep flex items-center gap-2"><input id="light-sweep-effect" type="checkbox" className="accent-brand-blue" /><span>Light Sweep</span><span className="cosmic-fx-badge sweep ml-auto">TEXT</span></label>
                       <div className="cosmic-fx-controls" data-for="light-sweep-effect">
                           <div className="cosmic-fx-control-row flex items-center gap-2 text-[10px] text-brand-muted"><span>Angle</span><input type="range" min="-180" max="180" value="15" className="accent-brand-blue flex-1" /><span>15°</span></div>
                           <div className="cosmic-fx-control-row flex items-center gap-2 text-[10px] text-brand-muted"><span>Width</span><input type="range" min="1" max="100" value="28" className="accent-brand-blue flex-1" /><span>28%</span></div>
                           <div className="cosmic-fx-control-row flex items-center gap-2 text-[10px] text-brand-muted"><span>Speed</span><input type="range" min="0" max="100" value="45" className="accent-brand-blue flex-1" /><span>45</span></div>
                       </div>
                       <label className="cosmic-effect-option cosmic-effect-option-deep flex items-center gap-2"><input id="deep-glow-effect" type="checkbox" className="accent-brand-purple" /><span>Deep Glow</span><span className="cosmic-fx-badge deep ml-auto">TEXT</span></label>
                       <div className="cosmic-fx-controls" data-for="deep-glow-effect">
                           <div className="cosmic-fx-control-row flex items-center gap-2 text-[10px] text-brand-muted"><span>Radius</span><input type="range" min="0" max="100" value="55" className="accent-brand-purple flex-1" /><span>55</span></div>
                           <div className="cosmic-fx-control-row flex items-center gap-2 text-[10px] text-brand-muted"><span>Intensity</span><input type="range" min="0" max="100" value="62" className="accent-brand-purple flex-1" /><span>62</span></div>
                           <div className="cosmic-fx-control-row flex items-center gap-2 text-[10px] text-brand-muted"><span>Spread</span><input type="range" min="0" max="100" value="38" className="accent-brand-purple flex-1" /><span>38</span></div>
                       </div>
                   </div>
               )}
            </div>

            {/* Clip Info */}
            <div className="border border-white/5 rounded-lg bg-black/20 overflow-hidden">
                <div className="bg-white/5 px-2 py-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-brand-text">Clip Info</span>
                    <Icon name="info" size={10} className="text-brand-muted" />
                </div>
                <div className="p-2 text-[10px] space-y-1">
                    {[
                        { label: 'Name:', value: 'Intro_Shot.mp4', id: 'clip-info-name' },
                        { label: 'Duration:', value: '00:00:15:00', id: 'clip-info-dur' },
                        { label: 'Resolution:', value: '3840x2160', id: 'clip-info-res' },
                        { label: 'FPS:', value: '23.976', id: 'clip-info-fps' },
                        { label: 'Proxy:', value: 'Off', id: 'clip-info-proxy' },
                        { label: 'In Point:', value: '00:00:00:00', id: 'clip-info-in' },
                        { label: 'Out Point:', value: '00:00:15:00', id: 'clip-info-out' },
                    ].map(row => (
                        <div key={row.id} className="flex justify-between">
                            <span className="text-brand-muted">{row.label}</span>
                            <span className="text-brand-text font-mono truncate" id={row.id}>{row.value}</span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

// ── Timeline ──────────────────────────────────────────────────────
function Timeline() {
    const [zoom, setZoom] = useState(50);
    const [snapEnabled, setSnapEnabled] = useState(true);
    const [rippleEnabled, setRippleEnabled] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [tracks, setTracks] = useState([
        { id: 'V3', label: 'V3', type: 'video', visible: true, locked: false, clips: [{ name: 'MAIN TITLE', start: 120, width: 150, type: 'text' }] },
        { id: 'V2', label: 'V2', type: 'video', visible: true, locked: false, clips: [{ name: 'B-Roll_02', start: 200, width: 80, type: 'video' }] },
        { id: 'V1', label: 'V1', type: 'video', visible: true, locked: false, clips: [
            { name: 'Intro_Shot.mp4', start: 0, width: 140, type: 'video' },
            { name: 'Interview_Main.mov', start: 140, width: 220, type: 'video' },
        ]},
        { id: 'A1', label: 'A1', type: 'audio', visible: true, locked: false, clips: [{ name: 'Sync_Audio_Mic1.wav', start: 0, width: 360, type: 'audio' }] },
        { id: 'A2', label: 'A2', type: 'audio', visible: true, locked: false, clips: [{ name: 'Cinematic_Riser_SFX.wav', start: 50, width: 400, type: 'audio' }] },
    ]);
    const [captionsVisible, setCaptionsVisible] = useState(false);
    const [audioVisible, setAudioVisible] = useState(false);
    const [playing, setPlaying] = useState(false);
    const [selectedClip, setSelectedClip] = useState<{ trackId: string; clipIdx: number } | null>(null);

    // Phase 6: pointer-drag state lives in a ref so the global mousemove
    // listener always reads the latest value without re-binding.
    const dragRef = useRef<{
        mode: 'move' | 'trimL' | 'trimR';
        trackId: string; clipIdx: number;
        startX: number; baseStart: number; baseWidth: number;
    } | null>(null);

    const addTrack = () => {
        const num = tracks.length + 1;
        setTracks([...tracks, { id: `V${num}`, label: `V${num}`, type: 'video', visible: true, locked: false, clips: [] }]);
    };

    const deleteTrack = () => {
        if (tracks.length > 2) setTracks(tracks.slice(0, -1));
    };

    // ── Phase 6: Geometry & clip operations ─────────────────────────
    // zoom% maps to a px scale (50 = 1.0x). Clip/timecode positions scale
    // with the zoom slider so it is a real operation, not a label change.
    const scale = zoom / 50;
    const TRACK_W = 1000; // base timeline width in ticks (matches ruler + seek slider)

    // Every clip edge (start / start+width) plus marker positions, for snapping.
    const allEdges = (() => {
        const e: number[] = [];
        tracks.forEach(t => t.clips.forEach(c => {
            e.push(c.start);
            e.push(c.start + c.width);
        }));
        [150, 320, 450].forEach(m => e.push(m));
        return e.filter(v => v >= 0 && v <= TRACK_W);
    })();

    const snapToGrid = (ticks: number): number => {
        if (!snapEnabled) return Math.round(ticks);
        const pxThreshold = 10; // screen px
        const near = allEdges.find(x => Math.abs((x - ticks) * scale) < pxThreshold);
        return near !== undefined ? near : Math.round(ticks);
    };

    const moveClip = (trackId: string, clipIdx: number, newStart: number) => {
        setTracks(ts => ts.map(t =>
            t.id === trackId ? {
                ...t,
                clips: t.clips.map((c, i) => i === clipIdx ? { ...c, start: Math.max(0, Math.min(TRACK_W - c.width, newStart)) } : c),
            } : t,
        ));
    };

    const trimClip = (trackId: string, clipIdx: number, start: number, width: number) => {
        const w = Math.max(10, width);
        setTracks(ts => ts.map(t =>
            t.id === trackId ? {
                ...t,
                clips: t.clips.map((c, i) => i === clipIdx ? { ...c, start: Math.max(0, Math.min(TRACK_W - w, start)), width: w } : c),
            } : t,
        ));
    };

    const splitClip = (trackId: string, clipIdx: number, atTick: number) => {
        setTracks(ts => ts.map(t => {
            if (t.id !== trackId) return t;
            const clip = t.clips[clipIdx];
            if (!clip || atTick <= clip.start || atTick >= clip.start + clip.width) return t;
            const left = { ...clip, start: clip.start, width: atTick - clip.start };
            const right = { ...clip, start: atTick, width: clip.start + clip.width - atTick };
            const next = [...t.clips];
            next.splice(clipIdx, 1, left, right);
            return { ...t, clips: next };
        }));
        setSelectedClip({ trackId, clipIdx });
    };

    // Global pointer handler: move / edge-trim with snap.
    useEffect(() => {
        const onMove = (e: MouseEvent) => {
            const d = dragRef.current;
            if (!d) return;
            const dt = (e.clientX - d.startX) / scale;
            if (d.mode === 'move') {
                moveClip(d.trackId, d.clipIdx, snapToGrid(d.baseStart + dt));
            } else if (d.mode === 'trimR') {
                const right = snapToGrid(d.baseStart + d.baseWidth + dt);
                trimClip(d.trackId, d.clipIdx, d.baseStart, right - d.baseStart);
            } else if (d.mode === 'trimL') {
                const left = snapToGrid(d.baseStart + dt);
                trimClip(d.trackId, d.clipIdx, left, d.baseStart + d.baseWidth - left);
            }
        };
        const onUp = () => { dragRef.current = null; };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        return () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
        };
    }, [scale, snapEnabled]);

    // Space = play/pause; advances the playhead while playing.
    useEffect(() => {
        if (!playing) return;
        const id = setInterval(() => setCurrentTime(c => Math.min(TRACK_W, c + 1)), 50);
        return () => clearInterval(id);
    }, [playing]);

    // Keyboard shortcuts (Space play/pause, N snap, U ripple, A add track, C split).
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
            if (e.code === 'Space') { setPlaying(p => !p); e.preventDefault(); }
            if (e.code === 'KeyN') setSnapEnabled(s => !s);
            if (e.code === 'KeyU') setRippleEnabled(r => !r);
            if (e.code === 'KeyA') addTrack();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [selectedClip]);

    return (
            {/* Timeline Toolbar */}
            <div className="h-8 bg-black/40 border-b border-white/5 flex items-center px-4 justify-between">
                <div className="flex items-center gap-4 text-xs font-semibold text-brand-muted">
                    <span className="text-white bg-white/10 px-2 py-0.5 rounded cursor-pointer" id="sequence-name">Sequence 01</span>
                    <span className="hover:text-white cursor-pointer" id="draft-cut-name">AI Draft Cut</span>
                    <div className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-brand-green" id="auto-save-indicator"></span>
                        <span className="text-[8px] text-brand-muted">Auto-saved</span>
                    </div>
                    <button className="flex items-center gap-1 text-brand-blue hover:text-blue-400 ml-4" id="ai-polish-btn">
                        <Icon name="sparkles" size={10} /> AI Polish Edit
                    </button>
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-[8px] text-brand-muted" id="timeline-info">{zoom}%</span>
                    <Icon name="minus" size={10} className="text-brand-muted cursor-pointer" onClick={() => setZoom(Math.max(10, zoom - 10))} id="timeline-zoom-out" title="Zoom Out" />
                    <input type="range" className="w-24 accent-brand-muted" value={zoom} onChange={e => setZoom(parseInt(e.target.value))} id="timeline-zoom-slider" title="Timeline Zoom" />
                    <Icon name="plus" size={10} className="text-brand-muted cursor-pointer" onClick={() => setZoom(Math.min(100, zoom + 10))} id="timeline-zoom-in" title="Zoom In" />
                    <div className="w-px h-3 bg-white/10 mx-1"></div>
                    <button onClick={addTrack} className="tool-btn text-[8px]" id="add-track-btn"><Icon name="plus" size={8} className="mr-0.5" />Track</button>
                    <button onClick={deleteTrack} className="tool-btn text-[8px]" id="delete-track-btn"><Icon name="trash-2" size={8} className="mr-0.5" /></button>
                    <div className="w-px h-3 bg-white/10 mx-1"></div>
                    <button onClick={() => setSnapEnabled(!snapEnabled)} className={`tool-btn text-[8px] ${snapEnabled ? 'tool-btn-active' : ''}`} id="snap-btn" title="Toggle Snapping (N)">
                        <Icon name="grid-3x3" size={8} />
                    </button>
                    <button onClick={() => setRippleEnabled(!rippleEnabled)} className={`tool-btn text-[8px] ${rippleEnabled ? 'tool-btn-active' : ''}`} id="ripple-btn" title="Toggle Ripple Edit (U)">
                        <Icon name="waves" size={8} />
                    </button>
                    <button onClick={() => setCaptionsVisible(!captionsVisible)} className={`tool-btn text-[8px] ${captionsVisible ? 'tool-btn-active' : ''}`} id="caption-btn" title="Toggle Captions">
                        <Icon name="captions" size={8} />
                    </button>
                    <button onClick={() => setAudioVisible(!audioVisible)} className={`tool-btn text-[8px] ${audioVisible ? 'tool-btn-active' : ''}`} id="audio-btn" title="Toggle Audio Mixer">
                        <Icon name="volume-2" size={8} />
                    </button>
                </div>
            </div>

            {/* Track Area */}
            <div className="flex-1 flex relative overflow-hidden">
                {/* Track Headers */}
                <div className="w-20 bg-[#121214] border-r border-white/5 flex flex-col shrink-0 z-20">
                    <div className="h-6 bg-black/50 border-b border-white/5 text-[9px] text-brand-muted flex items-center px-2">Tracks <span className="text-[7px] ml-1" id="track-count">{tracks.length}</span></div>
                    {tracks.map(track => (
                        <div key={track.id} className="h-[32px] flex items-center justify-between px-2 border-b border-white/5 text-[10px] font-mono text-brand-muted track-header" data-track={track.id}>
                            <span className={`font-bold ${track.type === 'video' ? 'text-white' : track.type === 'audio' ? 'text-brand-green' : 'text-brand-purple'}`}>{track.label}</span>
                            <div className="flex gap-1 track-controls">
                                <Icon name={track.visible ? 'eye' : 'eye-off'} size={9} className="cursor-pointer toggle-visibility" onClick={() => setTracks(t => t.map(tr => tr.id === track.id ? { ...tr, visible: !tr.visible } : tr))} />
                                <Icon name={track.locked ? 'lock' : 'unlock'} size={9} className="cursor-pointer toggle-lock" onClick={() => setTracks(t => t.map(tr => tr.id === track.id ? { ...tr, locked: !tr.locked } : tr))} />
                            </div>
                        </div>
                    ))}
                </div>

                {/* Timeline Canvas */}
                <div className="flex-1 overflow-x-auto relative" id="timeline-area">
                    {/* Ruler */}
                    <div className="h-6 bg-black/50 border-b border-white/5 relative overflow-hidden" id="timeline-ruler" style={{ width: TRACK_W * scale }}>
                        <div className="absolute inset-0" style={{ backgroundImage: 'repeating-linear-gradient(to right, rgba(255,255,255,0.1) 0px, transparent 1px, transparent 100px)', backgroundSize: `${100 * scale}px 6px`, backgroundRepeat: 'repeat-x' }}></div>
                        <div className="absolute inset-0" style={{ backgroundImage: 'repeating-linear-gradient(to right, rgba(255,255,255,0.05) 0px, transparent 1px, transparent 10px)', backgroundSize: `${10 * scale}px 3px`, backgroundRepeat: 'repeat-x' }}></div>
                        {Array.from({ length: 11 }, (_, i) => (
                            <div key={i} className="absolute top-1 px-1 text-[9px] font-mono text-brand-muted" style={{ left: i * 100 * scale }}>{String(i * 5).padStart(2, '0')}:00</div>
                        ))}
                        <Icon name="flag" size={10} className="marker-flag" style={{ left: 150 * scale }} title="Scene Start" />
                        <Icon name="flag" size={10} className="marker-flag text-brand-orange" style={{ left: 320 * scale }} title="Key moment" />
                        <Icon name="flag" size={10} className="marker-flag text-brand-blue" style={{ left: 450 * scale }} title="Transition point" />
                        {/* Playhead */}
                        <div className="absolute top-0 bottom-6 w-px bg-brand-blue" style={{ left: currentTime * scale }} />
                        <input type="range" id="timeline-seek" className="absolute bottom-0 left-0 right-0 h-1 opacity-0 cursor-pointer" min={0} max={TRACK_W} value={currentTime} onChange={e => setCurrentTime(parseInt(e.target.value))} style={{ pointerEvents: 'auto' }} />
                    </div>

                    {/* Lanes */}
                    <div className="relative" id="timeline-lanes" style={{ width: TRACK_W * scale }}>
                        {tracks.filter(t => t.type === 'video' && t.visible).map(track => (
                            <div key={track.id} className="track-lane" data-track={track.id}>
                                {track.clips.map((clip, ci) => {
                                    const sel = selectedClip?.trackId === track.id && selectedClip?.clipIdx === ci;
                                    const edgeDown = (e: React.MouseEvent, mode: 'move' | 'trimL' | 'trimR') => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        if (track.locked) return;
                                        setSelectedClip({ trackId: track.id, clipIdx: ci });
                                        // Alt+Click on the clip body = split (razor)
                                        if (mode === 'move' && e.altKey) {
                                            splitClip(track.id, ci, clip.start + e.nativeEvent.offsetX / scale);
                                            return;
                                        }
                                        dragRef.current = {
                                            mode,
                                            trackId: track.id,
                                            clipIdx: ci,
                                            startX: e.clientX,
                                            baseStart: clip.start,
                                            baseWidth: clip.width,
                                        };
                                    };
                                    return (
                                        <div
                                            key={ci}
                                            className={`tl-clip ${clip.type} ${sel ? 'selected' : ''}`}
                                            style={{ left: clip.start * scale, width: clip.width * scale }}
                                            onMouseDown={e => edgeDown(e, 'move')}
                                            data-clip={clip.name} data-type={clip.type} title={sel ? '' : (e.altKey ? 'Split (Alt+Click)' : 'Drag to move; Alt+Click to split')}
                                        >
                                            {!track.locked && (
                                                <>
                                                    <div className="clip-edge clip-edge-l" title="Trim start (drag)"
                                                        style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 10, cursor: 'col-resize', zIndex: 2 }}
                                                        onMouseDown={e => edgeDown(e, 'trimL')} />
                                                    <div className="clip-edge clip-edge-r" title="Trim end (drag)"
                                                        style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 10, cursor: 'col-resize', zIndex: 2 }}
                                                        onMouseDown={e => edgeDown(e, 'trimR')} />
                                                </>
                                            )}
                                            <span className="clip-label" style={{ position: 'absolute', inset: '0 20px', padding: '0 6px', display: 'flex', alignItems: 'center', fontSize: '9px', whiteSpace: 'nowrap', overflow: 'hidden' }}>
                                                <Icon name={clip.type === 'text' ? 'type' : clip.type === 'video' ? 'video' : 'image'} size={10} className="mr-1" />
                                                {clip.name}
                                                {clip.type === 'audio' && <span className="proxy-badge hidden">PROXY</span>}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        ))}
                        <div className="h-1 w-full bg-black/50"></div>
                        {tracks.filter(t => t.type === 'audio' && t.visible).map(track => (
                            <div key={track.id} className={`track-lane has-waveform-audio ${audioVisible ? '' : 'hidden'}`} data-track={track.id}>
                                {track.clips.map((clip, ci) => {
                                    const sel = selectedClip?.trackId === track.id && selectedClip?.clipIdx === ci;
                                    return (
                                        <div
                                            key={ci}
                                            className={`tl-clip audio ${sel ? 'selected' : ''}`}
                                            style={{ left: clip.start * scale, width: clip.width * scale }}
                                            onMouseDown={e => {
                                                e.preventDefault(); e.stopPropagation();
                                                if (track.locked) return;
                                                setSelectedClip({ trackId: track.id, clipIdx: ci });
                                                if (e.altKey) { splitClip(track.id, ci, clip.start + e.nativeEvent.offsetX / scale); return; }
                                                dragRef.current = { mode: 'move', trackId: track.id, clipIdx: ci, startX: e.clientX, baseStart: clip.start, baseWidth: clip.width };
                                            }}
                                            data-clip={clip.name} data-type="audio">
                                            <span className="absolute top-0.5 left-1 z-10 text-[8px] text-white/70 font-mono">{clip.name}</span>
                                            <canvas className="tl-waveform-canvas audio-wave" data-waveform={`audio${ci + 1}`} style={{ width: '100%', height: '100%' }}></canvas>
                                        </div>
                                    );
                                })}
                            </div>
                        ))}
                        {captionsVisible && (
                            <div className="track-lane" data-track="C1">
                                <div className="tl-clip captions selected" style={{ left: 0, width: 200 * scale }} data-clip="Caption 1" data-type="caption">
                                    <Icon name="captions" size={10} className="mr-1" /> Caption 1
                                </div>
                            </div>
                        )}
                    </div>
                </div>
                </div>
            </div>
        </div>
    );
}

// ── Main Editor App ──────────────────────────────────────────────
export function App() {
    const [activePanels, setActivePanels] = useState({
        media: true,
        effects: true,
        scopes: false,
        ai: false,
        preview: true,
        timeline: true,
    });

    const togglePanel = (panel: keyof typeof activePanels) => {
        setActivePanels(prev => ({ ...prev, [panel]: !prev[panel] }));
    };

    return (
        <div className="flex flex-col h-full">
            <MenuBar />
            <TopBar />
            <WorkspaceStrip />

            <div className="flex-1 flex overflow-hidden relative">
                {/* Left Column */}
                <aside className="w-[280px] glass-panel border-r border-white/5 flex flex-col z-30 shrink-0 relative">
                    <div className="resize-handle-right absolute right-0 top-0 bottom-0 w-1.5 z-50 cursor-col-resize hover:bg-white/20 active:bg-white/30 transition-colors"></div>
                    {activePanels.media && (
                        <div className="flex-1 flex flex-col">
                            <MediaBrowserPanel />
                            <MetadataPanel />
                        </div>
                    )}
                </aside>

                {/* Center */}
                <main id="canvas-viewport" className="flex-1 relative dot-grid overflow-hidden cursor-grab active:cursor-grabbing">
                    {activePanels.preview && <PreviewMonitor />}

                    <svg id="svg-wiring-layer" className="absolute inset-0 w-[10000px] h-[10000px] pointer-events-none z-10 transform-origin-top-left">
                        <g id="completed-wires"></g>
                        <path id="active-drag-wire" className="active-wire hidden" d=""></path>
                    </svg>

                    <div id="canvas-content" className="absolute inset-0 w-[10000px] h-[10000px] transform-origin-top-left"></div>

                    <div id="minimap" className="absolute bottom-4 left-4 w-32 h-24 glass-panel rounded border border-white/10 z-30">
                        <div id="minimap-content" className="relative w-full h-full"></div>
                        <div id="minimap-viewport" className="absolute border border-brand-blue/50" style={{ top: 20, left: 20, width: 60, height: 12 }}></div>
                    </div>

                    <div id="canvas-context-menu" className="context-menu hidden">
                        <div className="context-menu-item"><Icon name="type" size={10} /> New Text</div>
                        <div className="context-menu-item"><Icon name="video" size={10} /> New Camera</div>
                        <div className="context-menu-item"><Icon name="box" size={10} /> New Null</div>
                        <div className="context-menu-item"><Icon name="square" size={10} /> New Solid</div>
                        <div className="context-menu-divider"></div>
                        <div className="context-menu-item"><Icon name="settings" size={10} /> Composition Settings</div>
                        <div className="context-menu-divider"></div>
                        <div className="context-menu-item"><Icon name="image" size={10} /> Import Media</div>
                    </div>
                </main>

                {/* Right Column */}
                <aside className="w-[280px] glass-panel border-l border-white/5 flex flex-col z-30 shrink-0 relative hidden" id="effects-panel">
                    <div className="resize-handle-left absolute left-0 top-0 bottom-0 w-1.5 z-50 cursor-col-resize hover:bg-white/20 active:bg-white/30 transition-colors"></div>
                    <div className="h-10 px-3 flex items-center border-b border-white/5 bg-[#151515] collapsible-header cursor-pointer" onClick={() => togglePanel('effects')}>
                        <span className="text-xs font-semibold uppercase tracking-wider text-brand-muted flex items-center gap-2">
                            <Icon name="chevron-down" size={10} className="w-3 h-3 collapse-chevron" />
                            <Icon name="sliders-horizontal" size={11} /> Effect Controls
                        </span>
                        <span className="text-[8px] text-brand-muted ml-2" id="inspector-clip-name">Selected: None</span>
                    </div>
                    {activePanels.effects && (
                        <EffectControlsPanel />
                    )}
                </aside>
            </div>

            {/* Bottom Timeline */}
            {activePanels.timeline && <Timeline />}
        </div>
    );
}
