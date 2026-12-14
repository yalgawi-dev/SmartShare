'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CalendarEventItem } from '@/types/calendar';
import { formatHebrewDate } from '@/utils/bookingSlots';

interface CalendarEventApprovalPopupProps {
  event: CalendarEventItem;
  recipientName: string;
  mode?: 'new_event' | 'urgent_update';
  isKidsMode?: boolean;
  onRespond: (status: 'accepted' | 'declined', note?: string) => Promise<void>;
  onDismissLater: () => void;
}

/**
 * Flagship Apple Full-Attention Approval / Urgent-Update Card for shared calendar events.
 * - Supports BOTH newly assigned events (`mode === 'new_event'`) AND on-demand urgent highlighted updates
 *   (`mode === 'urgent_update'`, e.g. "השיעור הוקדם לשעה 15:00!").
 * - Speaks the announcement warmly via Dana's TTS (`/api/assistant/tts`) on appear (with 1-tap mute).
 * - Completely independent from the 30-minute-before meeting reminder.
 */
export const CalendarEventApprovalPopup: React.FC<CalendarEventApprovalPopupProps> = ({
  event,
  recipientName,
  mode = 'new_event',
  isKidsMode = false,
  onRespond,
  onDismissLater,
}) => {
  const [busy, setBusy] = useState(false);
  const [showNoteBox, setShowNoteBox] = useState(false);
  const [note, setNote] = useState('');
  const [isMuted, setIsMuted] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('smartshare_cal_approval_tts') === '0';
    } catch {
      return false;
    }
  });
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const isUrgent = mode === 'urgent_update' && Boolean(event.urgentAlert?.highlight);

  useEffect(() => {
    try {
      if (localStorage.getItem('smartshare_cal_approval_tts') === '0') return;
    } catch {}
    let cancelled = false;
    const creator = isUrgent ? (event.urgentAlert?.sentByName || 'שותף') : (event.createdByName || 'שותף');
    const dayLabel = formatHebrewDate(event.date);
    const timePart = event.time ? ` בשעה ${event.time}` : '';
    const spoken = isUrgent
      ? `היי ${recipientName}, עדכון חשוב מ${creator} לגבי ${event.title}: ${event.urgentAlert?.highlight}. לחץ על מאשר כדי לעדכן שראית.`
      : `היי ${recipientName}, ${creator} קבע לך: ${event.title}, ב-${dayLabel}${timePart}. לחץ על מאשר כדי לעדכן שראית.`;

    (async () => {
      try {
        const res = await fetch('/api/assistant/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: spoken }),
        });
        if (!res.ok || cancelled) return;
        const blob = await res.blob();
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => URL.revokeObjectURL(url);
        await audio.play().catch(() => {});
      } catch {}
    })();

    return () => {
      cancelled = true;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [event.id, event.title, event.date, event.time, event.createdByName, event.urgentAlert?.id, event.urgentAlert?.highlight, event.urgentAlert?.sentByName, isUrgent, recipientName]);

  const toggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      if (next && audioRef.current) audioRef.current.pause();
      return next;
    });
  };

  const handleAction = async (status: 'accepted' | 'declined') => {
    if (busy) return;
    setBusy(true);
    try {
      if (audioRef.current) audioRef.current.pause();
      await onRespond(status, status === 'declined' ? note.trim() : undefined);
    } finally {
      setBusy(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100005,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '410px',
          background: '#ffffff',
          borderRadius: '26px',
          padding: '1.35rem 1.25rem',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
          textAlign: 'right',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span
            style={{
              fontSize: '0.74rem',
              fontWeight: 900,
              color: isUrgent ? '#b45309' : '#1d4ed8',
              background: isUrgent ? '#fef3c7' : '#eff6ff',
              border: `1px solid ${isUrgent ? '#fcd34d' : '#bfdbfe'}`,
              padding: '3px 10px',
              borderRadius: '999px',
            }}
          >
            {isUrgent ? '🚨 עדכון דחוף — נדרש אישור צפייה' : '✋ ממתין לאישור קבלה'}
          </span>
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            <button
              type="button"
              onClick={toggleMute}
              title={isMuted ? 'השתקה פעילה' : 'השתק הקראה'}
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '50%',
                border: '1px solid #e2e8f0',
                background: '#f8fafc',
                cursor: 'pointer',
                fontSize: '0.85rem',
              }}
            >
              {isMuted ? '🔇' : '🔊'}
            </button>
            <button
              type="button"
              onClick={onDismissLater}
              title="אשר מאוחר יותר"
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '50%',
                border: 'none',
                background: '#f1f5f9',
                color: '#475569',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <div style={{ fontSize: '0.86rem', color: '#475569', fontWeight: 700 }}>
            {isUrgent ? (
              <>
                📢 היי {recipientName}, <strong>{event.urgentAlert?.sentByName || 'שותף'}</strong> שלח עדכון חשוב:
              </>
            ) : (
              <>
                👋 היי {recipientName}, <strong>{event.createdByName || 'שותף'}</strong> קבע עבורך:
              </>
            )}
          </div>
          <div style={{ fontSize: '1.22rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.25 }}>
            {event.title}
          </div>
        </div>

        {isUrgent && event.urgentAlert?.highlight && (
          <div
            style={{
              background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
              border: '2px solid #f59e0b',
              borderRadius: '16px',
              padding: '0.85rem 0.95rem',
              color: '#92400e',
              fontWeight: 900,
              fontSize: '0.96rem',
              lineHeight: 1.4,
              boxShadow: '0 6px 18px rgba(245, 158, 11, 0.18)',
            }}
          >
            ⚡ {event.urgentAlert.highlight}
          </div>
        )}

        <div
          style={{
            background: 'linear-gradient(135deg, #f8fafc 0%, #eff6ff 100%)',
            border: '1px solid #cbd5e1',
            borderRadius: '16px',
            padding: '0.78rem 0.9rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.3rem',
          }}
        >
          <div style={{ fontSize: '0.9rem', fontWeight: 900, color: '#0f172a' }}>
            📅 {formatHebrewDate(event.date)}
            {event.time ? ` • 🕐 ${event.time}` : ''}
          </div>
          {event.location && (
            <div style={{ fontSize: '0.8rem', color: '#334155', fontWeight: 700 }}>📍 {event.location}</div>
          )}
          {event.notes && (
            <div style={{ fontSize: '0.8rem', color: '#475569' }}>📝 {event.notes}</div>
          )}
        </div>

        {showNoteBox && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="כתוב הערה או שעה חלופית..."
              style={{
                width: '100%',
                borderRadius: '12px',
                border: '1.5px solid #cbd5e1',
                padding: '0.6rem 0.75rem',
                fontSize: '0.86rem',
                boxSizing: 'border-box',
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction('declined')}
              style={{
                padding: '0.68rem',
                borderRadius: '12px',
                border: 'none',
                background: '#dc2626',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.86rem',
                cursor: busy ? 'wait' : 'pointer',
              }}
            >
              {busy ? 'שולח...' : '📤 שלח הערה (לא מסתדר)'}
            </button>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleAction('accepted')}
            style={{
              flex: 1.5,
              padding: '0.82rem',
              borderRadius: '14px',
              border: 'none',
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
              color: '#ffffff',
              fontWeight: 900,
              fontSize: '0.94rem',
              cursor: busy ? 'wait' : 'pointer',
              boxShadow: '0 6px 16px rgba(16, 185, 129, 0.32)',
            }}
          >
            {busy ? 'מאשר...' : isKidsMode ? '🔥 על זה! (+15 נק׳)' : '✅ מאשר, ראיתי!'}
          </button>
          {!showNoteBox && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowNoteBox(true)}
              style={{
                flex: 1,
                padding: '0.82rem',
                borderRadius: '14px',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                color: '#334155',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              {isKidsMode ? '😅 שנדבר?' : '💬 לא מסתדר'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
