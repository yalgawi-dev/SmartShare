'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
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
 * Flagship Apple Midnight Glass Full-Attention Approval & Urgent-Update Overlay.
 * Matches the exact visual prestige of `CalendarAlarmOverlay` (dark sapphire glass, glowing time ring,
 * tagged person avatar, Dana auto-TTS readout + `🗣️ הקרא שוב` button for iOS Safari fallback).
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
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cachedAudioUrlRef = useRef<string | null>(null);

  const isUrgent = mode === 'urgent_update' && Boolean(event.urgentAlert?.highlight);
  const dayLabel = formatHebrewDate(event.date);
  const creator = isUrgent ? (event.urgentAlert?.sentByName || 'שותף') : (event.createdByName || 'שותף');

  const spokenText = isUrgent
    ? `היי ${recipientName}, עדכון חשוב מ${creator} לגבי ${event.title}: ${event.urgentAlert?.highlight}. לחץ על מאשר כדי לעדכן שראית.`
    : `היי ${recipientName}, ${creator} קבע לך: ${event.title}, ב-${dayLabel}${event.time ? ` בשעה ${event.time}` : ''}. לחץ על מאשר כדי לעדכן שראית.`;

  const playDanaReadout = useCallback(async () => {
    try {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setSpeaking(true);

      let audioUrl = cachedAudioUrlRef.current;
      if (!audioUrl) {
        const res = await fetch('/api/assistant/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: spokenText }),
        });
        if (!res.ok) {
          setSpeaking(false);
          return;
        }
        const blob = await res.blob();
        audioUrl = URL.createObjectURL(blob);
        cachedAudioUrlRef.current = audioUrl;
      }

      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      audio.onended = () => setSpeaking(false);
      audio.onerror = () => setSpeaking(false);
      await audio.play().catch(() => {
        setSpeaking(false);
      });
    } catch {
      setSpeaking(false);
    }
  }, [spokenText]);

  useEffect(() => {
    let ttsDisabled = false;
    try {
      ttsDisabled = localStorage.getItem('smartshare_cal_approval_tts') === '0';
    } catch {}

    if (!ttsDisabled) {
      void playDanaReadout();
    }

    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (cachedAudioUrlRef.current) {
        URL.revokeObjectURL(cachedAudioUrlRef.current);
        cachedAudioUrlRef.current = null;
      }
    };
  }, [playDanaReadout]);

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

  const accentColor = isUrgent ? '#f59e0b' : '#6366f1';
  const accentGlow = isUrgent ? 'rgba(245, 158, 11, 0.35)' : 'rgba(99, 102, 241, 0.35)';

  return createPortal(
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100005,
        background: 'rgba(10, 14, 28, 0.86)',
        backdropFilter: 'blur(14px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '400px',
          background: 'linear-gradient(180deg, #161c3a 0%, #111630 100%)',
          borderRadius: '28px',
          padding: '1.35rem 1.25rem',
          border: `1.5px solid ${isUrgent ? 'rgba(245, 158, 11, 0.55)' : 'rgba(129, 140, 248, 0.45)'}`,
          boxShadow: `0 28px 70px rgba(0, 0, 0, 0.65), 0 0 36px ${accentGlow}`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.95rem',
          textAlign: 'center',
          color: '#ffffff',
        }}
      >
        {/* Top Bar: Status Pill + Replay Voice + Close */}
        <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
          <span
            style={{
              fontSize: '0.74rem',
              fontWeight: 900,
              color: isUrgent ? '#fde68a' : '#c7d2fe',
              background: isUrgent ? 'rgba(245, 158, 11, 0.16)' : 'rgba(99, 102, 241, 0.18)',
              border: `1px solid ${isUrgent ? 'rgba(245, 158, 11, 0.45)' : 'rgba(129, 140, 248, 0.4)'}`,
              padding: '4px 11px',
              borderRadius: '999px',
            }}
          >
            {isUrgent ? '🚨 עדכון דחוף מהיומן' : '✋ הזמנה חדשה מהיומן'}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <button
              type="button"
              onClick={() => void playDanaReadout()}
              style={{
                padding: '4px 10px',
                borderRadius: '999px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: speaking ? 'rgba(56, 189, 248, 0.22)' : 'rgba(255, 255, 255, 0.08)',
                color: '#e2e8f0',
                fontSize: '0.73rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {speaking ? '🔊 מקריאה...' : '🗣️ הקרא שוב'}
            </button>
            <button
              type="button"
              onClick={onDismissLater}
              title="סגור בינתיים"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                border: '1px solid rgba(148, 163, 184, 0.25)',
                background: 'rgba(255, 255, 255, 0.08)',
                color: '#cbd5e1',
                fontWeight: 900,
                cursor: 'pointer',
                fontSize: '0.78rem',
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Glowing Apple Watch Time Ring */}
        <div
          style={{
            width: '132px',
            height: '132px',
            borderRadius: '50%',
            border: `4px solid rgba(255, 255, 255, 0.12)`,
            borderTopColor: accentColor,
            boxShadow: `0 0 28px ${accentGlow}`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.15rem',
            background: 'rgba(15, 23, 42, 0.45)',
          }}
        >
          <div style={{ fontSize: event.time ? '1.9rem' : '1.2rem', fontWeight: 900, letterSpacing: '0.5px', direction: 'ltr' }}>
            {event.time || '📅'}
          </div>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8' }}>
            {dayLabel}
          </div>
        </div>

        {/* Tagged Person Avatar (when available) + Event Title */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem', width: '100%' }}>
          {event.taggedPersonAvatar && (
            <img
              src={event.taggedPersonAvatar}
              alt={event.taggedPersonName || recipientName}
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '50%',
                objectFit: 'cover',
                border: '2.5px solid #38bdf8',
                boxShadow: '0 0 16px rgba(56, 189, 248, 0.4)',
              }}
            />
          )}
          <div style={{ fontSize: '0.82rem', color: '#94a3b8', fontWeight: 700 }}>
            {isUrgent ? `📢 עדכון מ-${creator}` : `👋 ${creator} קבע עבורך`}
          </div>
          <div style={{ fontSize: '1.28rem', fontWeight: 900, color: '#ffffff', lineHeight: 1.25 }}>
            {event.title}
          </div>
          {event.taggedPersonName && (
            <span
              style={{
                fontSize: '0.74rem',
                fontWeight: 800,
                color: '#cbd5e1',
                background: 'rgba(255, 255, 255, 0.1)',
                padding: '2px 10px',
                borderRadius: '999px',
              }}
            >
              👤 {event.taggedPersonName}
            </span>
          )}
        </div>

        {/* Glowing Highlighted Change Banner (Urgent Update Mode) */}
        {isUrgent && event.urgentAlert?.highlight && (
          <div
            style={{
              width: '100%',
              background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.22) 0%, rgba(217, 119, 6, 0.3) 100%)',
              border: '1.5px solid rgba(251, 191, 36, 0.75)',
              borderRadius: '16px',
              padding: '0.8rem 0.95rem',
              color: '#fef3c7',
              fontWeight: 900,
              fontSize: '0.98rem',
              lineHeight: 1.4,
              boxShadow: '0 8px 24px rgba(245, 158, 11, 0.2)',
            }}
          >
            ⚡ {event.urgentAlert.highlight}
          </div>
        )}

        {(event.location || event.notes) && (
          <div
            style={{
              width: '100%',
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              borderRadius: '14px',
              padding: '0.6rem 0.8rem',
              fontSize: '0.78rem',
              color: '#cbd5e1',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.2rem',
            }}
          >
            {event.location && <div>📍 {event.location}</div>}
            {event.notes && <div>📝 {event.notes}</div>}
          </div>
        )}

        {showNoteBox && (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="כתוב הערה או שעה חלופית..."
              style={{
                width: '100%',
                borderRadius: '12px',
                border: '1px solid rgba(148, 163, 184, 0.4)',
                background: 'rgba(15, 23, 42, 0.7)',
                color: '#ffffff',
                padding: '0.6rem 0.75rem',
                fontSize: '0.84rem',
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
                background: '#ef4444',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.84rem',
                cursor: busy ? 'wait' : 'pointer',
              }}
            >
              {busy ? 'שולח...' : '📤 שלח הערה'}
            </button>
          </div>
        )}

        {/* Primary Glowing Green Action Button + Secondary Dark Glass Button */}
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.15rem' }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleAction('accepted')}
            style={{
              width: '100%',
              padding: '0.88rem',
              borderRadius: '16px',
              border: 'none',
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
              color: '#ffffff',
              fontWeight: 900,
              fontSize: '0.98rem',
              cursor: busy ? 'wait' : 'pointer',
              boxShadow: '0 10px 26px rgba(16, 185, 129, 0.4)',
            }}
          >
            {busy ? 'מאשר...' : isKidsMode ? '🔥 על זה! (+15 נק׳)' : '✅ הבנתי — מאשר שראיתי'}
          </button>
          {!showNoteBox && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowNoteBox(true)}
              style={{
                width: '100%',
                padding: '0.68rem',
                borderRadius: '14px',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                background: 'rgba(255, 255, 255, 0.08)',
                color: '#e2e8f0',
                fontWeight: 800,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              {isKidsMode ? '😅 שנדבר?' : '💬 לא מסתדר — שלח הערה'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
