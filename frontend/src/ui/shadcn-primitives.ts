// React shadcn/ui-inspired component primitives (vanilla TS port
// until full React migration — matches design language)

// Lucide is loaded via CDN (unpkg.com/lucide) — access via window.lucide
const lucideIcons = (window as any)?.lucide?.icons || {};

// ── Tiny createElement shim ──────────────────────────────────────
function shadcnCreateElement(tag: string, attrs: Record<string, unknown> = {}, children?: unknown): HTMLElement {
    const el = document.createElement(tag);
    if (attrs) {
        for (const [k, v] of Object.entries(attrs)) {
            if (k === 'className') el.className = v as string;
            else if (k === 'onClick') el.addEventListener('click', v as EventListener);
            else if (k === 'style') Object.assign(el.style, v as Record<string, string>);
            else if (k === 'innerHTML') el.innerHTML = v as string;
            else if (k === 'ref') { /* no-op */ }
            else if (v != null && k !== 'children') el.setAttribute(k, String(v));
        }
    }
    if (children != null) {
        if (typeof children === 'string') el.textContent = children;
        else if (children instanceof HTMLElement) el.appendChild(children);
        else if (Array.isArray(children)) children.forEach((c) => { if (c instanceof HTMLElement) el.appendChild(c); });
    }
    return el;
}

const createElement = (window as any)?.React?.createElement || shadcnCreateElement;

function createIcon(name: string, props: Record<string, unknown> = {}): HTMLElement {
    const icon = lucideIcons[name];
    if (!icon) {
        // Graceful fallback: a missing icon name must never crash the editor.
        // (Previously this threw, which unmounted the entire React root.)
        const placeholder = document.createElement('span');
        if (props.className) placeholder.className = props.className as string;
        if (props.size) { (placeholder.style as any).width = props.size as string; (placeholder.style as any).height = props.size as string; }
        return placeholder;
    }
    return Object.assign(icon(createElement), props);
}

// ── shadcn/ui-style button ──────────────────────────────────────
import type { ReactNode, CSSProperties } from 'react';

interface ButtonProps {
    variant?: 'default' | 'secondary' | 'ghost' | 'destructive';
    className?: string;
    children?: ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    [key: string]: unknown;
}

export function Button({ variant = 'default', className = '', children, onClick, disabled, ...rest }: ButtonProps) {
    const base = 'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';
    const variants: Record<string, string> = {
        default: 'bg-brand-blue text-white hover:bg-brand-blue/90 focus:ring-brand-blue',
        secondary: 'bg-white/10 text-white hover:bg-white/20 focus:ring-white/20 border border-white/10',
        ghost: 'text-white/70 hover:bg-white/10 focus:ring-white/20',
        destructive: 'bg-red-500 text-white hover:bg-red-600 focus:ring-red-500',
    };
    const el = document.createElement('button');
    el.className = `${base} ${variants[variant] || variants.default} ${className}`;
    el.addEventListener('click', onClick || (() => {}));
    if (disabled) el.disabled = true;
    for (const [k, v] of Object.entries(rest)) {
        if (k !== 'className' && k !== 'variant' && k !== 'children' && v != null) el.setAttribute(k, String(v));
    }
    if (typeof children === 'string') el.textContent = children;
    else if (children instanceof HTMLElement) el.appendChild(children);
    return el;
}

// ── shadcn/ui-style input ───────────────────────────────────────
interface InputProps {
    className?: string;
    type?: string;
    placeholder?: string;
    value?: string | number;
    onChange?: EventListener;
    id?: string;
    [key: string]: unknown;
}

export function Input(props: InputProps) {
    const className = props.className || '';
    const el = document.createElement('input');
    el.className = `flex h-9 w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-brand-blue focus:border-brand-blue ${className}`;
    for (const [k, v] of Object.entries(props)) {
        if (k === 'className') continue;
        if (k === 'onChange') el.addEventListener('input', v as EventListener);
        else if (v != null) (el as any)[k] = v;
    }
    return el;
}

// ── shadcn/ui-style label ───────────────────────────────────────
interface LabelProps {
    className?: string;
    children?: ReactNode;
    htmlFor?: string;
    [key: string]: unknown;
}

export function Label({ className = '', children, htmlFor, ...rest }: LabelProps) {
    const el = document.createElement('label');
    el.className = `text-xs font-medium text-brand-muted ${className}`;
    if (htmlFor) el.htmlFor = htmlFor;
    if (typeof children === 'string') el.textContent = children;
    else if (children instanceof HTMLElement) el.appendChild(children);
    for (const [k, v] of Object.entries(rest)) {
        if (k !== 'className' && k !== 'children' && v != null) el.setAttribute(k, String(v));
    }
    return el;
}

// ── shadcn/ui-style select ──────────────────────────────────────
interface SelectProps {
    className?: string;
    children?: HTMLElement[];
    value?: string;
    onChange?: EventListener;
    id?: string;
    [key: string]: unknown;
}

export function Select({ className = '', children, onChange, id, ...rest }: SelectProps) {
    const el = document.createElement('select');
    el.className = `flex h-9 w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-blue focus:border-brand-blue ${className}`;
    if (id) el.id = id;
    if (onChange) el.addEventListener('change', onChange);
    for (const [k, v] of Object.entries(rest)) {
        if (k === 'className' || k === 'children' || k === 'onChange' || k === 'id') continue;
        if (v != null) (el as any)[k] = v;
    }
    if (Array.isArray(children)) children.forEach((c) => { if (c instanceof HTMLElement) el.appendChild(c); });
    return el;
}

// ── shadcn/ui-style option ──────────────────────────────────────
interface OptionProps {
    value: string;
    children?: string;
    [key: string]: unknown;
}

export function Option({ value, children, ...rest }: OptionProps) {
    const el = document.createElement('option');
    el.value = value;
    el.textContent = typeof children === 'string' ? children : '';
    for (const [k, v] of Object.entries(rest)) {
        if (v != null) el.setAttribute(k, String(v));
    }
    return el;
}

// ── shadcn/ui-style tooltip ─────────────────────────────────────
interface TooltipProps {
    content: string;
    children: HTMLElement;
    side?: 'top' | 'bottom' | 'left' | 'right';
}

export function Tooltip({ content, children, side = 'top' }: TooltipProps) {
    const wrapper = document.createElement('div');
    wrapper.className = 'relative group';
    wrapper.appendChild(children);
    const tip = document.createElement('div');
    const positions = {
        top: 'bottom-full mb-1 left-1/2 -translate-x-1/2',
        bottom: 'top-full mt-1 left-1/2 -translate-x-1/2',
        left: 'right-full mr-1 top-1/2 -translate-y-1/2',
        right: 'left-full ml-1 top-1/2 -translate-y-1/2',
    };
    tip.className = `absolute z-50 px-2 py-1 text-[10px] font-medium text-white bg-black/80 backdrop-blur-md rounded whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none ${positions[side]}`;
    tip.textContent = content;
    wrapper.appendChild(tip);
    return wrapper;
}

// ── shadcn/ui-style dialog ──────────────────────────────────────
interface DialogProps {
    open: boolean;
    onClose: () => void;
    children: HTMLElement;
    className?: string;
}

export function Dialog({ open, onClose, children, className = '' }: DialogProps) {
    const overlay = document.createElement('div');
    overlay.className = `fixed inset-0 z-50 flex items-center justify-center p-4 ${open ? '' : 'hidden'}`;
    overlay.style.background = 'rgba(0,0,0,0.7)';
    overlay.style.backdropFilter = 'blur(4px)';
    const panel = document.createElement('div');
    panel.className = `bg-[#121214] border border-white/10 rounded-xl shadow-2xl w-full max-w-lg max-h-[85vh] overflow-auto ${className}`;
    panel.appendChild(children);
    overlay.appendChild(panel);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) onClose(); });
    return overlay;
}

// ── shadcn/ui-style scroll-area ────────────────────────────────
interface ScrollAreaProps {
    children: HTMLElement;
    className?: string;
    type?: 'auto' | 'scroll' | 'hidden';
}

export function ScrollArea({ children, className = '', type = 'auto' }: ScrollAreaProps) {
    const el = document.createElement('div');
    el.className = `overflow-${type} rounded-md ${className}`;
    el.appendChild(children);
    return el;
}

// ── shadcn/ui-style separator ───────────────────────────────────
interface SeparatorProps {
    className?: string;
}

export function Separator({ className = '' }: SeparatorProps) {
    const el = document.createElement('div');
    el.className = `h-[1px] w-full bg-white/5 ${className}`;
    return el;
}

// ── Full primitives object ──────────────────────────────────────
export const ui = {
    Button,
    Input,
    Label,
    Select,
    Option,
    Tooltip,
    Dialog,
    ScrollArea,
    Separator,
} as const;

export type { ButtonProps, InputProps, LabelProps, SelectProps, OptionProps, TooltipProps, DialogProps, ScrollAreaProps, SeparatorProps };
export { createIcon };
export default ui;
