import React, { useCallback, useEffect, useState } from 'react';
import { useTransportControls } from '@/hooks/useTransportControls';
import {
  INSPECTOR_WIDTH_PX,
  Layout,
  PROJECT_BIN_WIDTH_PX,
  TIMELINE_MIN_HEIGHT_PX,
} from './Layout';

const BIN_STORAGE_KEY = 'cosmic-nix.layout.binOpen';
const INSPECTOR_STORAGE_KEY = 'cosmic-nix.layout.inspectorOpen';
const BIN_WIDTH_STORAGE_KEY = 'cosmic-nix.layout.binWidth';
const INSPECTOR_WIDTH_STORAGE_KEY = 'cosmic-nix.layout.inspectorWidth';
const TIMELINE_HEIGHT_STORAGE_KEY = 'cosmic-nix.layout.timelineHeight';

const MIN_BIN_WIDTH = 220;
const MAX_BIN_WIDTH = 480;
const MIN_INSPECTOR_WIDTH = 260;
const MAX_INSPECTOR_WIDTH = 520;
const DEFAULT_TIMELINE_HEIGHT = 280;

function readStoredFlag(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch (_) {
    // Storage may be unavailable; fall back to the default.
  }
  return fallback;
}

function writeStoredValue(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch (_) {
    // Persisting the layout preference is best-effort.
  }
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function readStoredSize(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) {
        return clampNumber(parsed, min, max);
      }
    }
  } catch (_) {
    // Storage may be unavailable; fall back to the default.
  }
  return fallback;
}

function getMaxTimelineHeight(): number {
  if (typeof window === 'undefined') return 520;
  return Math.max(TIMELINE_MIN_HEIGHT_PX, Math.floor(window.innerHeight * 0.55));
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return Boolean(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable);
}

export const CosmicApp: React.FC = () => {
  useTransportControls();

  const [binOpen, setBinOpen] = useState<boolean>(() => readStoredFlag(BIN_STORAGE_KEY, true));
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() =>
    readStoredFlag(INSPECTOR_STORAGE_KEY, true)
  );
  const [binWidth, setBinWidth] = useState<number>(() =>
    readStoredSize(BIN_WIDTH_STORAGE_KEY, PROJECT_BIN_WIDTH_PX, MIN_BIN_WIDTH, MAX_BIN_WIDTH)
  );
  const [inspectorWidth, setInspectorWidth] = useState<number>(() =>
    readStoredSize(
      INSPECTOR_WIDTH_STORAGE_KEY,
      INSPECTOR_WIDTH_PX,
      MIN_INSPECTOR_WIDTH,
      MAX_INSPECTOR_WIDTH
    )
  );
  const [timelineHeight, setTimelineHeight] = useState<number>(() =>
    readStoredSize(
      TIMELINE_HEIGHT_STORAGE_KEY,
      DEFAULT_TIMELINE_HEIGHT,
      TIMELINE_MIN_HEIGHT_PX,
      getMaxTimelineHeight()
    )
  );

  const toggleBin = useCallback(() => {
    setBinOpen((prev) => {
      writeStoredValue(BIN_STORAGE_KEY, String(!prev));
      return !prev;
    });
  }, []);

  const toggleInspector = useCallback(() => {
    setInspectorOpen((prev) => {
      writeStoredValue(INSPECTOR_STORAGE_KEY, String(!prev));
      return !prev;
    });
  }, []);

  const handleResizeBin = useCallback((nextWidth: number) => {
    const clamped = clampNumber(nextWidth, MIN_BIN_WIDTH, MAX_BIN_WIDTH);
    setBinWidth(clamped);
    writeStoredValue(BIN_WIDTH_STORAGE_KEY, String(clamped));
  }, []);

  const handleResizeInspector = useCallback((nextWidth: number) => {
    const clamped = clampNumber(nextWidth, MIN_INSPECTOR_WIDTH, MAX_INSPECTOR_WIDTH);
    setInspectorWidth(clamped);
    writeStoredValue(INSPECTOR_WIDTH_STORAGE_KEY, String(clamped));
  }, []);

  const handleResizeTimeline = useCallback((nextHeight: number) => {
    const clamped = clampNumber(nextHeight, TIMELINE_MIN_HEIGHT_PX, getMaxTimelineHeight());
    setTimelineHeight(clamped);
    writeStoredValue(TIMELINE_HEIGHT_STORAGE_KEY, String(clamped));
  }, []);

  // "[" folds the Project Bin, "]" folds the Inspector (ignored while typing).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      if (e.key === '[') {
        e.preventDefault();
        toggleBin();
      } else if (e.key === ']') {
        e.preventDefault();
        toggleInspector();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toggleBin, toggleInspector]);

  return (
    <Layout
      binOpen={binOpen}
      inspectorOpen={inspectorOpen}
      binWidth={binWidth}
      inspectorWidth={inspectorWidth}
      timelineHeight={timelineHeight}
      onToggleBin={toggleBin}
      onToggleInspector={toggleInspector}
      onResizeBin={handleResizeBin}
      onResizeInspector={handleResizeInspector}
      onResizeTimeline={handleResizeTimeline}
    />
  );
};

export default CosmicApp;
