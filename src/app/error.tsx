'use client';

import React, { useEffect, useState } from 'react';

const CHUNK_RECOVERY_KEY = 'myspace_chunk_auto_reload_ts';

function isChunkOrDeploySkewError(err?: Error): boolean {
  const msg = String(err?.message || '').toLowerCase();
  const name = String(err?.name || '').toLowerCase();
  return (
    name.includes('chunkloaderror') ||
    msg.includes('loading chunk') ||
    msg.includes('failed to load chunk') ||
    msg.includes('dynamically imported module') ||
    msg.includes('failed to fetch') ||
    msg.includes('importing a module script failed')
  );
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [isAutoReloading, setIsAutoReloading] = useState(false);

  useEffect(() => {
    console.error('[App ErrorBoundary]', error);

    // Silent auto-recovery for Vercel deploy skew / ChunkLoadError (throttled to max 1 reload per 15s)
    if (typeof window !== 'undefined' && isChunkOrDeploySkewError(error)) {
      try {
        const lastTs = Number(sessionStorage.getItem(CHUNK_RECOVERY_KEY) || '0');
        if (!lastTs || Date.now() - lastTs > 15000) {
          sessionStorage.setItem(CHUNK_RECOVERY_KEY, String(Date.now()));
          setIsAutoReloading(true);
          window.location.reload();
          return;
        }
      } catch {}
    }
  }, [error]);

  if (isAutoReloading) {
    return (
      <div
        dir="rtl"
        style={{
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#f8fafc',
          color: '#475569',
          fontSize: '0.9rem',
          fontWeight: 700,
          gap: '0.6rem',
        }}
      >
        <div style={{ fontSize: '1.8rem' }}>✨</div>
        <div>מעדכן לגרסה החדשה...</div>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
        background: '#f8fafc',
        textAlign: 'center',
        gap: '1rem',
      }}
    >
      <div style={{ fontSize: '2.5rem' }}>🔄</div>
      <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 900, color: '#0f172a' }}>
        הדף זקוק לרענון מהיר
      </h2>
      <p style={{ margin: 0, fontSize: '0.86rem', color: '#475569', maxWidth: '320px' }}>
        התרחשה שגיאה רגעית בטעינה. לחיצה למטה תטען את האפליקציה מחדש בצורה נקייה.
      </p>
      <div style={{ display: 'flex', gap: '0.6rem' }}>
        <button
          type="button"
          onClick={() => reset()}
          style={{
            padding: '0.65rem 1.2rem',
            borderRadius: '12px',
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: '#334155',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          נסה שוב
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            padding: '0.65rem 1.2rem',
            borderRadius: '12px',
            border: 'none',
            background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
            color: '#ffffff',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          רענן אפליקציה
        </button>
      </div>
      {error?.message && (
        <div
          style={{
            marginTop: '0.5rem',
            fontSize: '0.68rem',
            color: '#94a3b8',
            maxWidth: '320px',
            wordBreak: 'break-word',
          }}
        >
          {error.message.slice(0, 140)}
        </div>
      )}
    </div>
  );
}
