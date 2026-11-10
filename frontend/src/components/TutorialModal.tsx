import React, { useEffect, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore.ts';

/* ── Interactive 5-Step Guided Spotlight Onboarding Tutorial ───────────────
   Zero React Error #300: Standalone React.memo component.
   Touch-First tablet ergonomics (44px min button targets).
   ────────────────────────────────────────────────────────────────────────── */

interface TutorialStepData {
  step: number;
  title: string;
  subtitle: string;
  description: string;
  icon: string;
  badge: string;
  selector: string;
  posTip: 'bottom' | 'top' | 'center';
}

const TUTORIAL_STEPS: TutorialStepData[] = [
  {
    step: 0,
    title: 'Import Footage',
    subtitle: 'Project Bin & Video Ingestion',
    description:
      'Drag and drop video, audio, or image files anywhere over the studio, or tap "Browse Media". Files are processed with instant thumbnail generation and one-tap "Add to Timeline".',
    icon: 'fa-solid fa-cloud-arrow-up text-sky-400',
    badge: 'Step 1 of 5',
    selector: '[data-tour="project-bin"]',
    posTip: 'bottom',
  },
  {
    step: 1,
    title: 'Timeline & Clips',
    subtitle: 'Touch-Responsive NLE Tracks',
    description:
      'Scrub the ruler or use the timeline tracks. Clips feature touch drag handles on their edges for trimming, and tools for Selection (V), Razor Split (B), Ripple Trim (R), and Delete.',
    icon: 'fa-solid fa-film text-indigo-400',
    badge: 'Step 2 of 5',
    selector: '[data-tour="timeline-tracks"]',
    posTip: 'top',
  },
  {
    step: 2,
    title: 'Accordion Properties & Keyframes',
    subtitle: 'Inline Keyframe Lanes (◆)',
    description:
      'Tap any layer chevron (▸) to reveal Transform properties (Position, Scale, Rotation, Opacity). Tap the stopwatch (⏱) to toggle keyframes at the playhead and drag diamonds (◆) directly.',
    icon: 'fa-solid fa-stopwatch text-amber-400',
    badge: 'Step 3 of 5',
    selector: '[data-tour="accordion-layer"]',
    posTip: 'top',
  },
  {
    step: 3,
    title: 'Transport & Monitor',
    subtitle: '60 FPS Viewport & Frame Stepping',
    description:
      'Control playback with 44px touch buttons: Step 1 Frame (◀ / ▶), Play/Pause (▶ / ⏸), and Razor Split (✂) at the exact playhead position with timecode readout.',
    icon: 'fa-solid fa-desktop text-emerald-400',
    badge: 'Step 4 of 5',
    selector: '[data-tour="program-monitor"]',
    posTip: 'bottom',
  },
  {
    step: 4,
    title: 'Cosmos Node Graph',
    subtitle: 'Clean Dual Workspaces',
    description:
      'Decluttered and streamlined! Toggle cleanly between Crimson (NLE Timeline) and Cosmos (Node Compositor) without hybrid split clutter.',
    icon: 'fa-solid fa-atom text-purple-400',
    badge: 'Step 5 of 5',
    selector: '[data-tour="workspace-toggle"]',
    posTip: 'bottom',
  },
];

export const TutorialModal: React.FC = React.memo(() => {
  const {
    showTutorial,
    setShowTutorial,
    tutorialStep,
    setTutorialStep,
    nextTutorialStep,
    prevTutorialStep,
  } = useStudioStore();

  const [highlightRect, setHighlightRect] = useState<DOMRect | null>(null);

  const currentStep = TUTORIAL_STEPS[tutorialStep] || TUTORIAL_STEPS[0];

  // Update spotlight highlight rectangle whenever the step changes
  useEffect(() => {
    if (!showTutorial) {
      setHighlightRect(null);
      return;
    }

    const updateRect = () => {
      const el = document.querySelector(currentStep.selector);
      if (el) {
        const rect = el.getBoundingClientRect();
        setHighlightRect(rect);
      } else {
        setHighlightRect(null);
      }
    };

    updateRect();
    window.addEventListener('resize', updateRect);
    const timer = setTimeout(updateRect, 150);

    return () => {
      window.removeEventListener('resize', updateRect);
      clearTimeout(timer);
    };
  }, [showTutorial, currentStep.selector]);

  if (!showTutorial) return null;

  const handleDismiss = () => {
    setShowTutorial(false);
    try {
      localStorage.setItem('cosmic_nix_v5_tutorial_seen', 'true');
    } catch {
      // safe fallback
    }
  };

  const isFirst = tutorialStep === 0;
  const isLast = tutorialStep === TUTORIAL_STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-[120] pointer-events-auto select-none">
      {/* Dimmed backdrop with spotlight hole */}
      <div
        className="absolute inset-0 bg-black/75 backdrop-blur-[4px] transition-all duration-300"
        onClick={handleDismiss}
      />

      {/* Target element spotlight glow ring if element found */}
      {highlightRect && (
        <div
          className="absolute pointer-events-none rounded-lg border-2 border-[#38bdf8] transition-all duration-300 ease-out z-[121]"
          style={{
            top: `${Math.max(0, highlightRect.top - 6)}px`,
            left: `${Math.max(0, highlightRect.left - 6)}px`,
            width: `${highlightRect.width + 12}px`,
            height: `${highlightRect.height + 12}px`,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.65), 0 0 25px rgba(56, 189, 248, 0.75)',
          }}
        />
      )}

      {/* Tutorial Guidance Card */}
      <div className="absolute inset-0 flex items-center justify-center p-4 z-[125] pointer-events-none">
        <div className="pointer-events-auto w-full max-w-lg bg-[#121622]/95 border border-indigo-500/40 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.85)] p-6 space-y-5 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-200">
          {/* Header Row */}
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-lg shadow-inner">
                <i className={currentStep.icon}></i>
              </div>
              <div>
                <span className="text-[10px] font-mono font-bold tracking-wider uppercase text-sky-400 bg-sky-500/15 px-2 py-0.5 rounded-full border border-sky-400/30">
                  {currentStep.badge}
                </span>
                <h2 className="text-base font-bold text-white tracking-wide mt-0.5">
                  {currentStep.title}
                </h2>
              </div>
            </div>

            <button
              onClick={handleDismiss}
              aria-label="Skip Tutorial"
              className="touch-target text-slate-400 hover:text-white hover:bg-white/10 rounded-full transition-colors text-xs"
              title="Close Tutorial"
            >
              <i className="fa-solid fa-xmark text-sm"></i>
            </button>
          </div>

          {/* Subtitle & Description */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-indigo-300">
              {currentStep.subtitle}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {currentStep.description}
            </p>
          </div>

          {/* Navigation & Progress Dots */}
          <div className="flex items-center justify-between pt-2 border-t border-white/10">
            {/* Progress dots (● ○ ○ ○ ○) */}
            <div className="flex items-center gap-2">
              {TUTORIAL_STEPS.map((s, idx) => (
                <button
                  key={s.step}
                  onClick={() => setTutorialStep(idx)}
                  aria-label={`Jump to step ${idx + 1}`}
                  className="touch-target p-1 min-w-[28px] min-h-[28px]"
                >
                  <span
                    className={`block rounded-full transition-all duration-200 ${
                      idx === tutorialStep
                        ? 'w-6 h-2 bg-gradient-to-r from-sky-400 to-indigo-500 shadow-[0_0_8px_rgba(56,189,248,0.7)]'
                        : 'w-2 h-2 bg-slate-600 hover:bg-slate-400'
                    }`}
                  />
                </button>
              ))}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2">
              <button
                onClick={handleDismiss}
                className="touch-target px-3.5 py-2 text-xs font-medium text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
              >
                Skip
              </button>

              {!isFirst && (
                <button
                  onClick={prevTutorialStep}
                  className="touch-target px-4 py-2 text-xs font-semibold text-slate-200 bg-white/5 border border-white/10 hover:bg-white/10 rounded-lg transition-colors"
                >
                  Back
                </button>
              )}

              <button
                onClick={isLast ? handleDismiss : nextTutorialStep}
                className="touch-target px-5 py-2 text-xs font-bold text-slate-950 bg-gradient-to-r from-[#38bdf8] to-[#818cf8] hover:brightness-110 rounded-lg transition-all shadow-[0_0_16px_rgba(56,189,248,0.4)]"
              >
                {isLast ? (
                  <span className="flex items-center gap-1.5">
                    <span>Get Started</span>
                    <i className="fa-solid fa-arrow-right text-[10px]"></i>
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <span>Next</span>
                    <i className="fa-solid fa-arrow-right text-[10px]"></i>
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

TutorialModal.displayName = 'TutorialModal';
export default TutorialModal;
