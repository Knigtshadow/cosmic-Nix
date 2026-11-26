import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { BrandEmblem } from './AppLogo';
import BootManifest from './BootManifest';
import AiLogoReveal from './AiLogoReveal';
import { useBootManifest } from '@/hooks/useBootManifest';

export interface AeStartupSplashProps {
  onComplete: () => void;
  manualReplay?: boolean;
}

const MIN_BOOT_MS = 1500;

export const AeStartupSplash: React.FC<AeStartupSplashProps> = ({ onComplete, manualReplay = false }) => {
  const [phase, setPhase] = useState<'boot' | 'reveal'>('boot');
  const [closing, setClosing] = useState(false);
  const { items, meta, progress, bootDone } = useBootManifest(phase === 'boot');

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);
  const dismissTimerRef = useRef<number | null>(null);
  const mountStartRef = useRef<number>(performance.now());
  const finishRef = useRef<() => void>(() => {});

  const dismiss = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    setClosing(true);
    let fired = false;
    const finishOnce = () => {
      if (fired) return;
      fired = true;
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      onComplete();
    };
    if (cardRef.current && backdropRef.current) {
      gsap.to(cardRef.current, { scale: 0.97, y: -6, opacity: 0, duration: 0.22, ease: 'power2.in' });
      gsap.to(backdropRef.current, { opacity: 0, duration: 0.24, ease: 'power2.inOut', onComplete: finishOnce });
      dismissTimerRef.current = window.setTimeout(finishOnce, 280);
    } else {
      dismissTimerRef.current = window.setTimeout(finishOnce, 240);
    }
  }, [onComplete]);

  finishRef.current = dismiss;

  /* Card entrance + emblem / nebula icon animation. */
  useEffect(() => {
    if (!cardRef.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(cardRef.current, { opacity: 0, scale: 0.94, y: 12 }, { opacity: 1, scale: 1, y: 0, duration: 0.42, ease: 'power3.out' });
      gsap.fromTo('.ae-splash-brand > *', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.08, delay: 0.12, ease: 'power2.out' });
      gsap.to('.ae-splash-nebula', { scale: 1.12, opacity: 0.85, duration: 1.6, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      gsap.to('.ae-splash-emblem', { boxShadow: '0 0 36px rgba(34, 211, 238, 0.45)', duration: 1.4, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      gsap.to('.ae-splash-orbit', { rotation: 360, transformOrigin: '50% 50%', duration: 14, repeat: -1, ease: 'none' });
    }, cardRef);
    return () => ctx.revert();
  }, []);

  /* boot -> reveal once the real manifest resolves (respect a minimum icon beat). */
  useEffect(() => {
    if (phase !== 'boot' || !bootDone) return;
    const elapsed = performance.now() - mountStartRef.current;
    const wait = Math.max(0, MIN_BOOT_MS - elapsed);
    const t = window.setTimeout(() => setPhase('reveal'), wait);
    return () => window.clearTimeout(t);
  }, [bootDone, phase]);

  /* Click / Esc: fast-forward boot -> reveal, or reveal -> home. */
  const advance = useCallback(() => {
    if (completedRef.current) return;
    if (phase === 'boot') setPhase('reveal');
    else finishRef.current();
  }, [phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [advance]);

  useEffect(() => () => {
    if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
  }, []);

  const resolved = items.filter((i) => i.status !== 'loading').length;
  const readyCount = items.filter((i) => i.status === 'ready').length;
  const stageText =
    phase === 'reveal'
      ? 'Synthesizing neural logo ident…'
      : !meta.backendLive
        ? 'Connecting local compute backend & probing GPU shaders…'
        : `Loading engines, tools & effects in background (${resolved}/${items.length} resolved · ${readyCount} ready)…`;

  return (
    <div
      ref={backdropRef}
      className={`ae-splash-backdrop ${closing ? 'is-closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Cosmic NIX Startup Splash"
      onClick={advance}
    >
      <div ref={cardRef} className="ae-splash-card" onClick={(e) => e.stopPropagation()}>
        {phase === 'boot' ? (
          <>
            <div className="ae-splash-hero">
              <div className="ae-splash-grid" />
              <div className="ae-splash-nebula" />
              <svg className="ae-splash-orbit" viewBox="0 0 220 220" aria-hidden="true">
                <defs>
                  <linearGradient id="aeSplashRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#a855f7" />
                    <stop offset="50%" stopColor="#22d3ee" />
                    <stop offset="100%" stopColor="#ec4899" />
                  </linearGradient>
                </defs>
                <circle cx="110" cy="110" r="88" stroke="url(#aeSplashRingGrad)" strokeWidth="1" strokeDasharray="6 6" fill="none" opacity="0.5" />
                <circle cx="110" cy="110" r="64" stroke="#22d3ee" strokeWidth="1.2" strokeDasharray="36 18" fill="none" opacity="0.65" />
                <circle cx="198" cy="110" r="3" fill="#22d3ee" />
                <circle cx="46" cy="110" r="2.5" fill="#c084fc" />
              </svg>
              <div className="ae-splash-emblem">
                <BrandEmblem size={42} gradientId="cxSplashLogoGrad" />
              </div>
              <div className="ae-splash-hud-tl">MFR · CUDA / WEBGL2 · NOIR</div>
              <div className="ae-splash-hud-tr">{meta.deviceLabel}</div>
              <div className="ae-splash-brand">
                <div className="ae-splash-title">COSMIC NIX</div>
                <div className="ae-splash-sub">
                  After Effects Noir Compositor · {meta.effectsCount || '—'} effects · {meta.modelsLoaded}/{meta.modelsTotal} neural weights
                  {manualReplay ? ' · About' : ''}
                </div>
              </div>
            </div>

            <BootManifest items={items} />

            <div className="ae-splash-console">
              <div className="ae-splash-stage-row">
                <span className="ae-splash-stage-text">{stageText}</span>
                <span className="ae-splash-pct">{progress}%</span>
              </div>
              <div className="ae-splash-progress-track">
                <div className="ae-splash-progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <div className="ae-splash-pills">
                <span className={`ae-splash-pill ${meta.backendLive ? 'is-ready' : ''}`}>{meta.backendLive ? '● Compute Online' : '○ Local Compute'}</span>
                <span className="ae-splash-pill is-ready">● {meta.effectsCount || 0} VFX Shaders</span>
                <span className={`ae-splash-pill ${meta.modelsLoaded >= meta.modelsTotal ? 'is-ready' : ''}`}>
                  ● {meta.modelsLoaded}/{meta.modelsTotal} Neural Weights
                </span>
                <span className={`ae-splash-pill ${meta.systemsReady >= 25 ? 'is-ready' : ''}`}>● {meta.systemsReady}/25 Subsystems</span>
              </div>
              <div className="ae-splash-foot">
                <span>Cosmic NIX Compositor Architecture · GPU Shaders · Scriptable Docks</span>
                <span className="ae-splash-skip">Click or Esc to continue</span>
              </div>
            </div>
          </>
        ) : (
          <AiLogoReveal seed={meta.seed} deviceLabel={meta.deviceLabel} aiDevice={meta.aiDevice} onDone={dismiss} />
        )}
      </div>
    </div>
  );
};

export default AeStartupSplash;
