import React, { useState } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { Icon } from '@/components/Icon.tsx';

/* ── Project Panel ─────────────────────────────────────────────────────
   Left sidebar in Crimson workspace.
   Collapsible folders matching the design file's project panel.
   ────────────────────────────────────────────────────────────────── */

const PROJECT_SECTIONS = [
  {
    name: 'Assets',
    icon: 'folder',
    items: ['Deep Space Suite.mp4', 'Main Titles.mov', 'B-Roll Pack.zip', 'Logo Animation.mp4'],
    defaultOpen: true,
  },
  {
    name: 'Sequences',
    icon: 'film',
    items: ['Deep Space Sequence', 'Title Sequence', 'VFX Shots'],
    defaultOpen: false,
  },
  {
    name: 'Audio',
    icon: 'music',
    items: ['Ambient Score.wav', 'Sound Effects.sfx', 'Dialogue Tracks'],
    defaultOpen: false,
  },
];

interface SectionState {
  [key: string]: boolean;
}

export const ProjectPanel: React.FC = () => {
  const [sections, setSections] = useState<SectionState>(
    Object.fromEntries(PROJECT_SECTIONS.map((s, i) => [s.name, s.defaultOpen]))
  );
  const { activeProject, setActiveProject } = useWorkspaceStore();

  const toggleSection = (section: string) => {
    setSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  return (
    <div className="project-panel flex flex-col" style={{ width: '280px' }}>
      <div className="panel-header flex justify-between items-center" style={{ height: '32px' }}>
        <span className="text-[10px] font-bold tracking-wider text-[#777] uppercase">Project</span>
        <div className="flex gap-1">
          <button className="btn btn-sm">
            <Icon name="search" size={10} />
          </button>
          <button className="btn btn-sm">
            <Icon name="filter" size={10} />
          </button>
        </div>
      </div>

      <div className="px-2 py-1 text-[10px] font-mono text-[#666] truncate">
        {activeProject?.name || 'No Project'}
      </div>

      <div className="project-tree flex-1 overflow-y-auto">
        {PROJECT_SECTIONS.map((section) => (
          <div key={section.name}>
            <div
              className="folder-header flex items-center gap-1 px-2 py-1 cursor-pointer hover:bg-[#222222] select-none"
              onClick={() => toggleSection(section.name)}
            >
              <Icon
                name={section.icon}
                size={11}
                className={sections[section.name] ? 'text-blue-400' : 'text-[#888]'}
              />
              <span className="text-[11px] text-[#AAA]">{section.name}</span>
              <Icon
                name={sections[section.name] ? 'chevron-down' : 'chevron-right'}
                size={10}
                className="text-[#666] ml-auto"
              />
            </div>

            {sections[section.name] && (
              <div className="folder-items">
                {section.items.map((item) => (
                  <div
                    key={item}
                    className="folder-item flex items-center gap-2 px-4 py-1 mx-2 cursor-pointer rounded-sm hover:bg-[#222222] select-none group"
                  >
                    <Icon
                      name={section.icon === 'folder' ? 'file-video' : section.icon}
                      size={10}
                      className="text-[#888] group-hover:text-blue-400 transition-colors"
                    />
                    <span className="text-[10px] text-[#AAA] group-hover:text-white transition-colors truncate">
                      {item}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
