// React UI layer — Phase 9: React + component architecture
// Provides React components that mirror the existing vanilla TS panels
// Can be incrementally adopted alongside current app.ts

import React, { useState, useEffect, useRef, useCallback, createContext, useContext } from 'react';
import { createIcon } from '../ui/shadcn-primitives.ts';

// ── Icon component ──────────────────────────────────────────────
function Icon({ name, size = 16, className = '', ...rest }) {
    const icon = createIcon(name, { size, className, ...rest });
    return React.createElement('span', { dangerouslySetInnerHTML: { __html: icon } }, null);
}

// ── App Context (shared state bridge to editor-store) ──────────
const AppContext = createContext(null);

function useApp() {
    return useContext(AppContext);
}

// ── Panel component (collapsible + resizable wrapper) ──────────
function Panel({ title, icon, children, collapsible = true, resizable = false, minSize = 120, maxSize = 500, side = 'right', defaultOpen = true }) {
    const [open, setOpen] = useState(defaultOpen);
    const [size, setSize] = useState(minSize + (maxSize - minSize) / 2);
    const panelRef = useRef(null);
    const handleRef = useRef(null);

    useEffect(() => {
        if (!resizable || !panelRef.current) return;
        const panel = panelRef.current;
        const handle = document.createElement('div');
        handle.className = `absolute z-50 cursor-col-resize hover:bg-white/20 active:bg-white/30 transition-colors`;
        if (side === 'right') {
            handle.className += ' right-0 top-0 bottom-0 w-1.5';
        } else {
            handle.className += ' left-0 top-0 bottom-0 w-1.5';
        }
        panel.appendChild(handle);

        let startPos = 0, startSize = 0;
        const onMove = (e) => {
            const rect = panel.getBoundingClientRect();
            startPos = side === 'right' ? rect.right : rect.left;
            startSize = rect.width;
            const delta = side === 'right' ? e.clientX - startPos : startPos - e.clientX;
            const newSize = Math.max(minSize, Math.min(maxSize, startSize + delta));
            setSize(newSize);
            panel.style.width = `${newSize}px`;
            panel.style.flexShrink = '0';
        };
        const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
        };
        handle.addEventListener('mousedown', (e) => {
            e.preventDefault();
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
        });
        return () => { handle.remove(); };
    }, [resizable, side, minSize, maxSize]);

    return React.createElement('aside', {
        ref: panelRef,
        className: `glass-panel border z-30 shrink-0 flex flex-col relative ${side === 'right' ? 'border-l border-white/5' : 'border-r border-white/5'}`,
        style: { width: `${size}px` },
    }, [
        // Header
        React.createElement('div', {
            className: 'h-10 px-3 flex items-center justify-between border-b border-white/5 bg-[#151515] cursor-pointer',
            onClick: () => setOpen(v => !v),
        }, [
            React.createElement('span', { className: 'text-xs font-semibold uppercase tracking-wider text-brand-muted flex items-center gap-1.5' }, [
                React.createElement(Icon, { name: open ? 'chevron-down' : 'chevron-right', size: 12 }),
                title,
            ]),
            icon ? React.createElement(Icon, { name: icon, size: 14, className: 'text-brand-muted' }) : null,
        ]),
        // Body
        open ? React.createElement('div', { className: 'flex-1 overflow-y-auto p-3' }, children) : null,
    ]);
}

// ── Button component ────────────────────────────────────────────
function ButtonComponent({ variant = 'default', size = 'default', className = '', children, onClick, disabled, ...rest }) {
    const variants = {
        default: 'bg-brand-blue text-white hover:bg-brand-blue/90 active:bg-brand-blue/80',
        secondary: 'bg-white/10 text-white hover:bg-white/20 border border-white/10',
        ghost: 'text-white/70 hover:bg-white/10',
        destructive: 'bg-red-500 text-white hover:bg-red-600',
        outline: 'border border-white/10 text-white hover:bg-white/10',
    };
    const sizes = {
        default: 'h-8 px-3 text-xs',
        sm: 'h-7 px-2 text-[10px]',
        lg: 'h-10 px-4 text-sm',
    };
    return React.createElement('button', {
        className: `inline-flex items-center justify-center gap-1.5 rounded font-medium transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-blue disabled:pointer-events-none disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`,
        onClick, disabled: !!disabled, ...rest,
    }, children);
}

// ── Input component ─────────────────────────────────────────────
function InputComponent({ label, className = '', ...rest }) {
    return React.createElement('div', { className: 'flex flex-col gap-1' }, [
        label ? React.createElement('label', { className: 'text-xs font-medium text-brand-muted' }, label) : null,
        React.createElement('input', {
            className: `flex h-8 w-full rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-brand-blue focus:border-brand-blue ${className}`,
            ...rest,
        }),
    ]);
}

// ── Tooltip component ───────────────────────────────────────────
function TooltipComponent({ content, children, side = 'top' }) {
    return React.createElement('div', {
        className: 'relative group',
        title: content,
    }, [
        children,
        React.createElement('div', {
            className: `absolute z-50 px-1.5 py-0.5 text-[9px] font-medium text-white bg-black/80 backdrop-blur-md rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none ${side === 'top' ? '-bottom-6 left-1/2 -translate-x-1/2' : side === 'bottom' ? '-top-6 left-1/2 -translate-x-1/2' : side === 'left' ? '-right-6 top-1/2 -translate-y-1/2' : '-left-6 top-1/2 -translate-y-1/2'}`,
        }, content),
    ]);
}

// ── ScrollArea component ────────────────────────────────────────
function ScrollAreaComponent({ children, className = '' }) {
    return React.createElement('div', {
        className: `overflow-auto rounded-md ${className}`,
    }, children);
}

// ── Tabs component ──────────────────────────────────────────────
function Tabs({ tabs, active, onChange, className = '' }) {
    return React.createElement('div', { className }, [
        React.createElement('div', { className: 'flex gap-1 border-b border-white/5 pb-1' }, [
            tabs.map((t, i) => React.createElement('button', {
                key: i,
                className: `px-2 py-1 text-[10px] font-medium rounded-t transition-all ${active === i ? 'text-white bg-white/5 border-b-2 border-brand-blue' : 'text-brand-muted hover:text-white'}`,
                onClick: () => onChange(i),
            }, t.label)),
        ]),
        React.createElement('div', { className: 'pt-2' }, tabs[active]?.content),
    ]);
}

// ── Scrollbar styling (global via CSS) ─────────────────────────
const scrollbarCSS = `
  .panel-scroll::-webkit-scrollbar { width: 5px; height: 5px; }
  .panel-scroll::-webkit-scrollbar-track { background: transparent; }
  .panel-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); border-radius: 3px; }
  .panel-scroll::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.3); }
`;

// ── Export all React UI primitives ─────────────────────────────
export {
    Icon, Panel, ButtonComponent as Button, InputComponent as Input,
    TooltipComponent as Tooltip, ScrollAreaComponent as ScrollArea,
    Tabs, AppContext, useApp, scrollbarCSS,
};
export default { Icon, Panel, Button: ButtonComponent, Input: InputComponent, Tooltip: TooltipComponent, ScrollArea: ScrollAreaComponent, Tabs };
