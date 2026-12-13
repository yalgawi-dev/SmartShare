'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BookingAppointment } from '@/types/booking';
import { buildWhatsAppUrl, formatHebrewDate } from '@/utils/bookingSlots';

interface BookingCancellationAckPopupProps {
  appointment: BookingAppointment;
  viewerRole: 'owner' | 'client';
  otherPartyName: string;
  otherPartyPhone?: string;
  onAcknowledge: () => Promise<void>;
  onDismissLater: () => void;
}

/**
 * Shared Flagship Apple Full-Attention Cancellation Acknowledgment Popup (DRY, Rule 2 & 13).
 * Used symmetrically by BOTH Business Owners (when a client cancels) and Clients (when a business cancels):
 * - Speaks a calm, clear announcement via Dana TTS (`/api/assistant/tts`) with 1-tap mute.
 * - Requires explicit 1-tap `✅ הבנתי, התור בוטל` confirmation so the cancelling party gets live feedback.
 * - Offers a 1-tap `💬 הודעה בוואטסאפ` button directly to the other side for instant human coordination.
 */
export const BookingCancellationAckPopup: React.FC<BookingCancellationAckPopupProps> = ({
  appointment,
  viewerRole,
  otherPartyName,
  otherPartyPhone,
  onAcknowledge,
  onDismissLater,
}) => {
  const [busy, setBusy] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const dayLabel = formatHebrewDate(appointment.date);

  useEffect(() => {
    let cancelled = false;
    const spoken =
      viewerRole === 'owner'
        ? `שים לב, הלקוח ${otherPartyName} ביטל את התור ל-${appointment.serviceName} ב-${dayLabel} בשעה ${appointment.startTime}. לחץ על הבנתי כדי לעדכן אותו שראית.`
        : `שים לב, ${otherPartyName} ביטל את התור שלך ל-${appointment.serviceName} ב-${dayLabel} בשעה ${appointment.startTime}. לחץ על הבנתי כדי לעדכן שראית.`;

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
  }, [appointment.id, appointment.serviceName, appointment.startTime, dayLabel, otherPartyName, viewerRole]);

  const toggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      if (next && audioRef.current) audioRef.current.pause();
      return next;
    });
  };

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (audioRef.current) audioRef.current.pause();
      await onAcknowledge();
    } finally {
      setBusy(false);
    }
  };

  const waLink = otherPartyPhone
    ? buildWhatsAppUrl(
        otherPartyPhone,
        `היי ${otherPartyName}, ראיתי שהתור ל-${appointment.serviceName} ב-${dayLabel} (${appointment.startTime}) בוטל. תודה על העדכון!`
      )
    : '';

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100006,
        background: 'rgba(15, 23, 42, 0.74)',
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
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.36)',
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
              color: '#b91c1c',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              padding: '3px 10px',
              borderRadius: '999px',
            }}
          >
            ⚠️ ביטול תור — ממתין לאישור צפייה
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

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
          <div style={{ fontSize: '0.86rem', color: '#475569', fontWeight: 700 }}>
            {viewerRole === 'owner'
              ? `הלקוח ${otherPartyName} ביטל את התור הבא:`
              : `${otherPartyName} ביטל את התור שלך:`}
          </div>
          <div style={{ fontSize: '1.18rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.25 }}>
            {appointment.serviceName}
          </div>
        </div>

        <div
          style={{
            background: 'linear-gradient(135deg, #fff5f5 0%, #fef2f2 100%)',
            border: '1px solid #fecaca',
            borderRadius: '16px',
            padding: '0.75rem 0.9rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.3rem',
            fontSize: '0.84rem',
            color: '#7f1d1d',
            fontWeight: 700,
          }}
        >
          <div>📅 {dayLabel}</div>
          <div>🕐 {appointment.startTime}–{appointment.endTime}</div>
          {appointment.cancelReason && (
            <div style={{ fontWeight: 600, color: '#991b1b' }}>💬 {appointment.cancelReason}</div>
          )}
        </div>

        <div style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 600, lineHeight: 1.4 }}>
          לחיצה על אישור מעדכנת מיד את {otherPartyName} שראית את הביטול, כדי שלא תהיה אי-הבנה.
        </div>

        <button
          type="button"
          onClick={handleConfirm}
          disabled={busy}
          style={{
            width: '100%',
            padding: '0.82rem 1rem',
            borderRadius: '15px',
            border: 'none',
            background: 'linear-gradient(135deg, #16a34a, #15803d)',
            color: '#ffffff',
            fontWeight: 900,
            fontSize: '0.94rem',
            cursor: busy ? 'not-allowed' : 'pointer',
            boxShadow: '0 8px 20px rgba(22, 163, 74, 0.28)',
            opacity: busy ? 0.7 : 1,
          }}
        >
          {busy ? 'מעדכן...' : '✅ הבנתי, התור בוטל'}
        </button>

        {waLink && (
          <a
            href={waLink}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              width: '100%',
              padding: '0.68rem 1rem',
              borderRadius: '14px',
              border: '1px solid #bbf7d0',
              background: '#f0fdf4',
              color: '#15803d',
              fontWeight: 800,
              fontSize: '0.84rem',
              textDecoration: 'none',
              textAlign: 'center',
              display: 'block',
            }}
          >
            💬 שלח הודעה ישירה ל-{otherPartyName} בוואטסאפ
          </a>
        )}
      </div>
    </div>,
    document.body
  );
};
