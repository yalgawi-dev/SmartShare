'use client';

import React, { useEffect, useState } from 'react';
import { ActiveUploadItem, subscribeGlobalUploads } from '@/utils/globalUploadTracker';

function formatMB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Global, Single-Source-of-Truth Cloud Upload Progress Dock (Rule 2 DRY + Rule 8 Psychology + Rule 21 Real Bytes).
 * Automatically reflects REAL `bytesTransferred / totalBytes` from Firebase Storage across EVERY screen in the app
 * (Vault Documents, FileShare, Finance Receipts, Chat, Gallery, External Guest Portal, Logos, etc.).
 */
export default function GlobalUploadProgressDock() {
  const [uploads, setUploads] = useState<ActiveUploadItem[]>([]);

  useEffect(() => {
    return subscribeGlobalUploads(setUploads);
  }, []);

  if (uploads.length === 0) return null;

  const uploadingItems = uploads.filter((u) => u.status === 'uploading');
  const errorItems = uploads.filter((u) => u.status === 'error');
  const allDone = uploadingItems.length === 0 && errorItems.length === 0;
  const hasError = uploadingItems.length === 0 && errorItems.length > 0;

  // Aggregate real bytes across all active uploads for a rock-solid overall percentage
  const relevant = uploadingItems.length > 0 ? uploadingItems : uploads;
  const totalBytes = relevant.reduce((sum, u) => sum + (u.totalBytes || 0), 0);
  const transferredBytes = relevant.reduce((sum, u) => sum + (u.bytesTransferred || 0), 0);
  const overallPercent = allDone
    ? 100
    : totalBytes > 0
      ? Math.min(99, Math.round((transferredBytes / totalBytes) * 100))
      : Math.round(relevant.reduce((s, u) => s + u.percent, 0) / Math.max(1, relevant.length));

  // Filter out internal companion uploads (e.g. _original.pdf / thumb_ / page_ uploaded alongside 1 invoice/doc)
  // when computing the user-facing file count, while STILL summing 100% of real bytesTransferred / totalBytes!
  const isCompanionFile = (name: string) =>
    /_original\.pdf$|thumb_|_thumb\.|^עמוד\s+\d+$/i.test((name || '').trim());
  const logicalUploading = uploadingItems.filter((u) => !isCompanionFile(u.fileName));
  const logicalAll = uploads.filter((u) => !isCompanionFile(u.fileName));
  const displayUploadingCount = uploadingItems.length > 0 ? Math.max(1, logicalUploading.length) : 0;
  const displayDoneCount = uploads.length > 0 ? Math.max(1, logicalAll.length) : 0;
  const primaryDisplayItem = logicalUploading[0] || uploadingItems[0] || logicalAll[0] || uploads[0];

  const primaryLabel =
    displayUploadingCount > 1
      ? `מעלה ${displayUploadingCount} קבצים לענן...`
      : displayUploadingCount === 1
        ? `מעלה: ${primaryDisplayItem.fileName}`
        : hasError
          ? `שגיאה בהעלאת ${errorItems[0].fileName}`
          : displayDoneCount > 1
            ? `${displayDoneCount} קבצים הועלו בהצלחה לענן!`
            : `הועלה בהצלחה: ${primaryDisplayItem.fileName}`;

  const accent = hasError
    ? '#dc2626'
    : allDone
      ? '#059669'
      : '#2563eb';

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        top: '14px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 1000000,
        width: 'min(92vw, 390px)',
        background: 'rgba(255, 255, 255, 0.96)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        borderRadius: '18px',
        border: `1.5px solid ${hasError ? '#fca5a5' : allDone ? '#86efac' : '#bfdbfe'}`,
        boxShadow: '0 14px 36px rgba(15, 23, 42, 0.22)',
        padding: '0.72rem 0.9rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.42rem',
        pointerEvents: 'none',
      }}
    >
      <style>{`
        @keyframes ssCloudPulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.18); opacity: 0.65; }
        }
      `}</style>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
          <span
            style={{
              fontSize: '1.25rem',
              lineHeight: 1,
              display: 'inline-block',
              animation: !allDone && !hasError ? 'ssCloudPulse 1.2s ease-in-out infinite' : undefined,
              flexShrink: 0,
            }}
          >
            {hasError ? '⚠️' : allDone ? '✅' : '☁️'}
          </span>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: '0.82rem',
                fontWeight: 900,
                color: '#0f172a',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {primaryLabel}
            </div>
            {!allDone && !hasError && totalBytes > 0 && (
              <div style={{ fontSize: '0.69rem', color: '#64748b', fontWeight: 700, marginTop: '1px' }}>
                {formatMB(transferredBytes)} מתוך {formatMB(totalBytes)} • שומר בענן...
              </div>
            )}
          </div>
        </div>

        <span
          style={{
            fontSize: '0.88rem',
            fontWeight: 900,
            color: accent,
            fontVariantNumeric: 'tabular-nums',
            flexShrink: 0,
          }}
        >
          {hasError ? 'נכשל' : `${overallPercent}%`}
        </span>
      </div>

      {/* Smooth Real-Bytes Progress Bar */}
      <div
        style={{
          width: '100%',
          height: '7px',
          borderRadius: '999px',
          background: '#e2e8f0',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${hasError ? 100 : overallPercent}%`,
            height: '100%',
            borderRadius: '999px',
            background: hasError
              ? '#ef4444'
              : allDone
                ? 'linear-gradient(90deg, #10b981, #059669)'
                : 'linear-gradient(90deg, #3b82f6, #4f46e5)',
            transition: 'width 0.18s ease-out',
          }}
        />
      </div>
    </div>
  );
}
