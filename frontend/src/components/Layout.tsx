import React, { Suspense, lazy, useEffect, useState } from 'react';
import AeMenuBar from './workspace/AeMenuBar';
import LayerQuickBar from './workspace/LayerQuickBar';
import AeStartupSplash from './workspace/AeStartupSplash';

const NoirEditor = lazy(() => import('./workspace/NoirEditor'));
const RenderQueueModal = lazy(() => import('./panels/RenderQueueModal'));
const AeHomeScreen = lazy(() => import('./workspace/AeHomeScreen'));

function hasNoSplashFlag(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('nosplash') === '1';
  } catch {
    return false;
  }
}

export const Layout: React.FC = () => {
  const [splashState, setSplashState] = useState<{ open: boolean; manualReplay: boolean }>(() => {
    if (hasNoSplashFlag()) {
      return { open: false, manualReplay: false };
    }
    try {
      const seen = Boolean(window.sessionStorage.getItem('cosmicnex.splashSeen'));
      return { open: !seen, manualReplay: false };
    } catch {
      return { open: false, manualReplay: false };
    }
  });
  const [homeModal, setHomeModal] = useState<'home' | 'new-comp' | null>(() => {
    if (hasNoSplashFlag()) {
      return null;
    }
    try {
      const splashSeen = Boolean(window.sessionStorage.getItem('cosmicnex.splashSeen'));
      const homeDismissed = Boolean(window.sessionStorage.getItem('cosmicnex.homeDismissed'));
      return splashSeen && !homeDismissed ? 'home' : null;
    } catch {
      return null;
    }
  });

  // Preload heavy workstation modules quietly while splash/home are displayed
  useEffect(() => {
    const timer = window.setTimeout(() => {
      import('./workspace/NoirEditor').catch(() => {});
      import('./workspace/AeHomeScreen').catch(() => {});
    }, 50);
    return () => window.clearTimeout(timer);
  }, []);

  const completeSplash = () => {
    const wasManual = splashState.manualReplay;
    try {
      window.sessionStorage.setItem('cosmicnex.splashSeen', '1');
    } catch {
      /* ignore */
    }
    setSplashState({ open: false, manualReplay: false });
    if (!wasManual) {
      try {
        if (!window.sessionStorage.getItem('cosmicnex.homeDismissed')) {
          setHomeModal('home');
        }
      } catch {
        setHomeModal('home');
      }
    }
  };

  const closeHome = () => {
    try {
      window.sessionStorage.setItem('cosmicnex.homeDismissed', '1');
    } catch {
      /* ignore */
    }
    setHomeModal(null);
  };

  useEffect(() => {
    const onSplashEvent = () => {
      setSplashState({ open: true, manualReplay: true });
    };
    const onHomeEvent = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail === 'toggle') {
        setHomeModal((prev) => (prev ? null : 'home'));
      } else if (detail === 'new-comp') {
        setHomeModal('new-comp');
      } else {
        setHomeModal('home');
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key.toLowerCase() === 'n' || e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        setHomeModal('new-comp');
      }
    };
    window.addEventListener('cx:splash', onSplashEvent);
    window.addEventListener('cx:home', onHomeEvent);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('cx:splash', onSplashEvent);
      window.removeEventListener('cx:home', onHomeEvent);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <div className="h-screen w-screen bg-[#121922] text-gray-300 overflow-hidden flex flex-col">
      {/* Global AE-style compact menu bar */}
      <AeMenuBar />
      <LayerQuickBar />

      {/* Final Locked AE Noir Workstation */}
      <div
        className="flex-1 min-h-0 overflow-hidden grid"
        style={{
          gridTemplateColumns: 'minmax(0, 1fr)',
          gridTemplateRows: 'minmax(0, 1fr)',
        }}
      >
        <div className="min-w-0 min-h-0 overflow-hidden">
          <Suspense fallback={<div className="h-full w-full bg-[#05060b]" />}>
            <NoirEditor />
          </Suspense>
        </div>
      </div>

      <Suspense fallback={null}>
        <RenderQueueModal />
      </Suspense>
      {homeModal && (
        <Suspense fallback={null}>
          <AeHomeScreen initialTab={homeModal} onClose={closeHome} />
        </Suspense>
      )}
      {splashState.open && (
        <AeStartupSplash manualReplay={splashState.manualReplay} onComplete={completeSplash} />
      )}
    </div>
  );
};

export default Layout;
