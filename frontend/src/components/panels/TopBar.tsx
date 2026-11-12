import React, { useState } from 'react';
import { ToolMode, useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { AepProjectImporter } from '@/engine/AepProjectImporter';
import { probeMediaMetadata } from '@/engine/MediaProbe';

const TOOLS: ReadonlyArray<{ id: ToolMode; label: string; keyHint: string; icon: string }> = [
  { id: 'select', label: 'Selection', keyHint: 'V', icon: '↖' },
  { id: 'hand', label: 'Hand', keyHint: 'H', icon: '✋' },
  { id: 'rotate', label: 'Rotation', keyHint: 'W', icon: '↻' },
  { id: 'anchor', label: 'Pan Behind (Anchor)', keyHint: 'Y', icon: '⌖' },
  { id: 'shape', label: 'Shape Tool', keyHint: 'Q', icon: '⬡' },
  { id: 'pen', label: 'Pen / Mask', keyHint: 'G', icon: '✒' },
  { id: 'text', label: 'Type Tool', keyHint: 'T', icon: 'T' },
  { id: 'razor', label: 'Razor Split', keyHint: 'B', icon: '✂' },
];

type OpenMenu = 'file' | 'edit' | 'layer' | 'animation' | null;

export const TopBar: React.FC = () => {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const workspaceMode = useStudioStore((s) => s.workspaceMode);
  const setWorkspaceMode = useStudioStore((s) => s.setWorkspaceMode);
  const activeTool = useStudioStore((s) => s.activeTool);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const composition = useStudioStore((s) => s.composition);
  const setComposition = useStudioStore((s) => s.setComposition);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const selectedPropertyKey = useStudioStore((s) => s.selectedPropertyKey);
  const showGraphEditor = useStudioStore((s) => s.showGraphEditor);
  const toggleGraphEditor = useStudioStore((s) => s.toggleGraphEditor);

  const currentFrame = usePlayheadStore((s) => s.currentFrame);

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice((prev) => (prev === msg ? null : prev)), 2800);
  };

  const handleImportDialog = async () => {
    setOpenMenu(null);
    const api = window.electronAPI;
    if (!api?.openMediaOrProject) {
      flashNotice('Use Project Bin file picker in browser mode');
      return;
    }
    const dialogRes = await api.openMediaOrProject();
    if (dialogRes.status !== 'success' || dialogRes.files.length === 0) return;

    const store = useStudioStore.getState();
    for (const file of dialogRes.files) {
      const ext = file.ext.toLowerCase();
      if ((ext === '.aep' || ext === '.aepx' || ext === '.cnix') && api.parseAepProject) {
        const parsed = await api.parseAepProject(file.path);
        if (parsed.status === 'success') {
          try {
            const payload =
              parsed.format === 'aep' && parsed.bytes
                ? AepProjectImporter.parseAepBinary(parsed.bytes, parsed.name)
                : parsed.format === 'aepx' && parsed.text
                  ? AepProjectImporter.parseAepxXml(parsed.text, parsed.name)
                  : parsed.format === 'cnix' && parsed.text
                    ? AepProjectImporter.parseCnix(parsed.text, parsed.name)
                    : null;
            if (payload) {
              store.loadImportedProject(payload);
              flashNotice(`Imported ${payload.sourceFormat.toUpperCase()} (${payload.clips.length} layers)`);
            }
          } catch (err) {
            flashNotice(err instanceof Error ? err.message : 'Project import failed');
          }
        }
      } else {
        const meta = await probeMediaMetadata(file.path, file.ext, store.composition.fps);
        store.addClipToTrack({ name: file.name, path: file.path, ext: file.ext, meta }, undefined, currentFrame);
        flashNotice(`Added ${file.name}`);
      }
    }
  };

  const handleSaveCnix = async () => {
    setOpenMenu(null);
    const state = useStudioStore.getState();
    const json = AepProjectImporter.serializeCnix(state.composition, state.clips, state.nodeParams);
    if (window.electronAPI?.saveCnixProject) {
      const res = await window.electronAPI.saveCnixProject(
        json,
        `${state.composition.name.replace(/\s+/g, '_')}.cnix`
      );
      if (res.status === 'success') {
        flashNotice(`Saved ${res.filePath?.split(/[\\/]/).pop()}`);
      }
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.composition.name.replace(/\s+/g, '_')}.cnix`;
    a.click();
    URL.revokeObjectURL(url);
    flashNotice('Exported .cnix v5');
  };

  const handleMenuAction = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  return (
    <header className="relative z-40 h-11 px-3 border-b border-[#252525] bg-[#141820]/95 backdrop-blur-md flex items-center justify-between gap-3 select-none">
      {/* Left: App Badge + Desktop Menus */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-2 pr-2 border-r border-[#282828] shrink-0">
          <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
          <span className="text-sm font-semibold tracking-wide uppercase text-gray-100 whitespace-nowrap">
            Cosmic Nix
          </span>
        </div>

        {/* Desktop Menu Strip */}
        <div className="relative flex items-center gap-1">
          {(['file', 'edit', 'layer', 'animation'] as const).map((menuId) => (
            <div key={menuId} className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === menuId ? null : menuId))}
                className={`py-1.5 px-3 rounded text-xs font-medium capitalize transition-colors ${
                  openMenu === menuId
                    ? 'bg-sky-500/20 text-cyan-300 border border-sky-500/40'
                    : 'text-gray-300 hover:bg-[#1e2633] border border-transparent'
                }`}
              >
                {menuId}
              </button>

              {openMenu === menuId && (
                <div
                  onMouseLeave={() => setOpenMenu(null)}
                  className="absolute left-0 top-full mt-1 w-64 rounded-md border border-[#2b394d] bg-[#10161f]/98 shadow-2xl py-1.5 z-50 backdrop-blur-xl"
                >
                  {menuId === 'file' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleImportDialog()}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-gray-200 hover:bg-sky-500/20 flex justify-between"
                      >
                        <span>Import Media / .aep / .aepx...</span>
                        <span className="font-mono text-gray-400">Ctrl+I</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveCnix()}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-gray-200 hover:bg-sky-500/20 flex justify-between"
                      >
                        <span>Save Native Project (.cnix)</span>
                        <span className="font-mono text-gray-400">CNIX_V5</span>
                      </button>
                      <div className="my-1 border-t border-[#1f2937]" />
                      <button
                        type="button"
                        onClick={() =>
                          handleMenuAction(() =>
                            setComposition({ width: 1920, height: 1080, name: '1080p Master Comp' })
                          )
                        }
                        className="w-full px-3 py-2 text-left text-xs font-medium text-gray-300 hover:bg-sky-500/20"
                      >
                        Set Comp: 1920×1080 (16:9 HD)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleMenuAction(() =>
                            setComposition({ width: 1080, height: 1920, name: '9:16 Vertical Reel' })
                          )
                        }
                        className="w-full px-3 py-2 text-left text-xs font-medium text-gray-300 hover:bg-sky-500/20"
                      >
                        Set Comp: 1080×1920 (9:16 Vertical)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleMenuAction(() =>
                            setComposition({ width: 1080, height: 1080, name: '1:1 Square Comp' })
                          )
                        }
                        className="w-full px-3 py-2 text-left text-xs font-medium text-gray-300 hover:bg-sky-500/20"
                      >
                        Set Comp: 1080×1080 (1:1 Square)
                      </button>
                    </>
                  )}

                  {menuId === 'edit' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleMenuAction(() => useStudioStore.getState().undo())}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-gray-200 hover:bg-sky-500/20 flex justify-between"
                      >
                        <span>Undo</span>
                        <span className="font-mono text-gray-400">Ctrl+Z</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMenuAction(() => useStudioStore.getState().redo())}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-gray-200 hover:bg-sky-500/20 flex justify-between"
                      >
                        <span>Redo</span>
                        <span className="font-mono text-gray-400">Ctrl+Shift+Z</span>
                      </button>
                      <div className="my-1 border-t border-[#1f2937]" />
                      <button
                        type="button"
                        onClick={() =>
                          handleMenuAction(() => {
                            if (selectedClipId) {
                              useStudioStore.getState().splitClip(selectedClipId, currentFrame);
                              flashNotice('Layer split at playhead');
                            }
                          })
                        }
                        className="w-full px-3 py-2 text-left text-xs font-medium text-gray-200 hover:bg-sky-500/20 flex justify-between"
                      >
                        <span>Split Layer at Playhead</span>
                        <span className="font-mono text-gray-400">Ctrl+Shift+D</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleMenuAction(() => {
                            if (selectedClipId) {
                              useStudioStore.getState().duplicateClip(selectedClipId);
                            }
                          })
                        }
                        className="w-full px-3 py-2 text-left text-xs font-medium text-gray-200 hover:bg-sky-500/20 flex justify-between"
                      >
                        <span>Duplicate Selected Layer</span>
                        <span className="font-mono text-gray-400">Ctrl+D</span>
                      </button>
                    </>
                  )}

                  {menuId === 'layer' && (
                    <>
                      {(['text', 'solid', 'shape', 'null', 'adjustment'] as const).map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          onClick={() =>
                            handleMenuAction(() =>
                              useStudioStore.getState().addGeneratedLayer(kind, currentFrame)
                            )
                          }
                          className="w-full px-3 py-2 text-left text-xs font-medium text-gray-200 hover:bg-sky-500/20 capitalize"
                        >
                          New {kind} Layer
                        </button>
                      ))}
                    </>
                  )}

                  {menuId === 'animation' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          handleMenuAction(() => {
                            if (selectedClipId) {
                              useStudioStore
                                .getState()
                                .applyKeyframeEasing(selectedClipId, selectedPropertyKey, null, 'bezier');
                              flashNotice('Applied Easy Ease (F9)');
                            }
                          })
                        }
                        className="w-full px-3 py-2 text-left text-xs font-medium text-gray-200 hover:bg-sky-500/20 flex justify-between"
                      >
                        <span>Keyframe Assistant: Easy Ease</span>
                        <span className="font-mono text-gray-400">F9</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMenuAction(toggleGraphEditor)}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-gray-200 hover:bg-sky-500/20 flex justify-between"
                      >
                        <span>{showGraphEditor ? 'Hide Graph Editor' : 'Open Graph Editor'}</span>
                        <span className="font-mono text-gray-400">Shift+F3</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Center: AE Tool Strip */}
      <div className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#0e131b] border border-[#252525]">
        {TOOLS.map((tool) => {
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => setActiveTool(tool.id)}
              title={`${tool.label} (${tool.keyHint})`}
              aria-pressed={active}
              className={`py-1.5 px-2.5 rounded text-xs font-medium flex items-center gap-1 transition-colors ${
                active
                  ? 'bg-sky-500/25 text-cyan-300 border border-cyan-400/50'
                  : 'text-gray-300 hover:bg-[#1a2230] border border-transparent'
              }`}
            >
              <span>{tool.icon}</span>
              <span className="hidden 2xl:inline text-xs">{tool.keyHint}</span>
            </button>
          );
        })}
      </div>

      {/* Right: Status + Comp Dimensions + Crimson <-> Cosmos Switcher */}
      <div className="flex items-center gap-2 shrink-0">
        {statusNotice && (
          <span className="hidden lg:inline text-xs font-mono text-cyan-300 px-2.5 py-1 rounded bg-sky-500/15 border border-sky-500/30">
            {statusNotice}
          </span>
        )}
        <span className="hidden xl:inline text-xs font-mono text-cyan-300 px-2.5 py-1 rounded bg-[#182230] border border-[#2b394d]">
          {composition.width}×{composition.height} • {composition.fps}fps
        </span>

        <div className="flex items-center p-0.5 rounded-md bg-[#0d1219] border border-[#2b394d]">
          <button
            type="button"
            onClick={() => setWorkspaceMode('crimson')}
            className={`py-1.5 px-3 rounded text-xs font-medium transition-colors ${
              workspaceMode === 'crimson'
                ? 'bg-sky-500/25 text-cyan-300 border border-sky-400/40'
                : 'text-gray-400 hover:text-gray-200 border border-transparent'
            }`}
          >
            Crimson
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceMode('cosmos')}
            className={`py-1.5 px-3 rounded text-xs font-medium transition-colors ${
              workspaceMode === 'cosmos'
                ? 'bg-purple-500/25 text-purple-200 border border-purple-400/40'
                : 'text-gray-400 hover:text-gray-200 border border-transparent'
            }`}
          >
            Cosmos
          </button>
        </div>
      </div>
    </header>
  );
};

export default TopBar;
