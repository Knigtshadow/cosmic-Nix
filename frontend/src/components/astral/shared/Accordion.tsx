import React from 'react';

/* ── Accordion ────────────────────────────────────────────────────────
   Collapsible inspector card. Open state is controlled by the parent
   (persisted in astralLayout.openSections).
   ────────────────────────────────────────────────────────────────── */

interface AccordionProps {
  id: string;
  title: string;
  icon?: string;
  open: boolean;
  onToggle: (id: string) => void;
  badge?: React.ReactNode;
  children: React.ReactNode;
}

export const Accordion: React.FC<AccordionProps> = ({ id, title, icon, open, onToggle, badge, children }) => (
  <div className={`ast-accordion ${open ? 'is-open' : ''}`}>
    <button
      className="ast-accordion-head"
      aria-expanded={open}
      aria-controls={`ast-acc-${id}`}
      onClick={() => onToggle(id)}
    >
      <i className="fa-solid fa-chevron-right ast-accordion-chevron" />
      {icon && <i className={`${icon} ast-accordion-icon`} />}
      <span className="ast-accordion-title">{title}</span>
      {badge}
    </button>
    <div id={`ast-acc-${id}`} className="ast-accordion-body" hidden={!open}>
      {children}
    </div>
  </div>
);
