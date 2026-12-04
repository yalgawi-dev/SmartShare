'use client';

import { ReactNode, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { SpacesProvider } from './context/SpacesContext';
import { AuthProvider } from './context/AuthContext';
import { AuthGuard } from './AuthGuard';
import { ChatProvider } from './context/ChatContext';
import { useTelemetryTracker } from '../hooks/useTelemetryTracker';
import { AssistantProvider } from '../components/common/AssistantEngine/AssistantContext';

// Dynamically load heavy GlobalAssistantDrawer off the critical initial paint path!
const GlobalAssistantDrawer = dynamic(
  () => import('../components/common/AssistantEngine/GlobalAssistantDrawer').then((m) => m.GlobalAssistantDrawer),
  { ssr: false }
);

function GlobalTelemetryWatcher() {
  useTelemetryTracker();
  return null;
}

// Dynamically import heavy SharedFileHandler (3,000+ lines + PDF.js/OCR) ONLY when an actual
// Web Share Target payload arrives (`?shared=...` or SW `SHARE_BLOBS_AVAILABLE`), keeping normal
// Calendar & Home cold boots completely free of PDF/OCR chunk overhead!
const SharedFileHandler = dynamic(() => import('../components/widgets/SharedFileHandler'), { ssr: false });

function LazySharedFileHandler() {
  const [needed, setNeeded] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('shared')) {
      setNeeded(true);
      return;
    }
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.action === 'SHARE_BLOBS_AVAILABLE') {
        setNeeded(true);
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, []);

  if (!needed) return null;
  return <SharedFileHandler />;
}

// Defer mounting the heavy floating assistant drawer until after the primary route (Calendar / Dashboard)
// has painted and become interactive — eliminates CPU & chunk contention during the critical 1st second!
function DeferredAssistantDrawer() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    const activate = () => {
      if (!cancelled) setReady(true);
    };
    const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
    if (typeof ric === 'function') {
      const id = ric(activate, { timeout: 1100 });
      return () => {
        cancelled = true;
        (window as any).cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(activate, 850);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  if (!ready) return null;
  return <GlobalAssistantDrawer />;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <SpacesProvider>
        <ChatProvider>
          <AssistantProvider>
            <AuthGuard>
              <LazySharedFileHandler />
              <GlobalTelemetryWatcher />
              {children}
              <DeferredAssistantDrawer />
            </AuthGuard>
          </AssistantProvider>
        </ChatProvider>
      </SpacesProvider>
    </AuthProvider>
  );
}
