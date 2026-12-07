'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ActiveCalendarReminder } from '@/hooks/useCalendarEventReminders';
import { playNotificationChime } from '@/utils/soundEffects';

/** Plays a distinctive 4-note ascending melodic Apple-style alarm bell (Web Audio API, zero external files). */
function playCalendarAlarmMelody() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) {
      playNotificationChime();
      return;
    }
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 -> E5 -> G5 -> C6 bright crystal chord
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.24, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.6);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    playNotificationChime();
  }
}

interface CalendarAlarmOverlayProps {
  reminder: ActiveCalendarReminder;
  onDismiss: () => void;
  onSnooze: (minutes: number) => void;
}

/**
 * Out-of-the-Box Apple StandBy / Live Alarm Clock Overlay:
 * - Full-screen glassmorphic Midnight Obsidian backdrop
 * - Animated SVG Radial Countdown Clock + Live Ticking Countdown
 * - Real Circular Child/Person Photo with Glowing Halo
 * - Distinctive 4-Note Melodic Alarm Chime + AI Assistant Hebrew Voice Announcement (`/api/assistant/tts` + Web Speech fallback)
 * - 1-Tap Snooze (5m / 10m) & Dismiss
 */
export const CalendarAlarmOverlay: React.FC<CalendarAlarmOverlayProps> = ({
  reminder,
  onDismiss,
  onSnooze,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isSpeaking, setIsSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const speakAnnouncement = useCallback(async () => {
    const diffMin = Math.max(0, Math.round((reminder.eventTimestampMs - Date.now()) / 60_000));
    const whenPhrase = diffMin <= 1 ? 'עכשיו' : `בעוד ${diffMin} דקות`;
    const speechText = `תזכורת מהיומן: ${reminder.title}, בשעה ${reminder.time}, ${whenPhrase}.${reminder.location ? ` מיקום: ${reminder.location}.` : ''}`;

    setIsSpeaking(true);
    try {
      // Stop any previous audio
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      // 1. Try our natural Hebrew AI Assistant TTS voice first!
      const res = await fetch('/api/assistant/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: speechText }),
      });
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 200) {
          const objUrl = URL.createObjectURL(blob);
          const audio = new Audio(objUrl);
          audioRef.current = audio;
          audio.onended = () => {
            setIsSpeaking(false);
            URL.revokeObjectURL(objUrl);
          };
          audio.onerror = () => {
            setIsSpeaking(false);
            URL.revokeObjectURL(objUrl);
          };
          await audio.play();
          return;
        }
      }
    } catch {
      // Fall through to native browser Hebrew TTS
    }

    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(speechText);
        utter.lang = 'he-IL';
        utter.rate = 1.02;
        utter.onend = () => setIsSpeaking(false);
        utter.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utter);
        return;
      }
    } catch {}
    setIsSpeaking(false);
  }, [reminder.eventTimestampMs, reminder.title, reminder.time, reminder.location]);

  useEffect(() => {
    playCalendarAlarmMelody();
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([240, 100, 240, 100, 320]);
      }
    } catch {}

    // Wake up the Hebrew Voice Assistant right after the chime!
    const speakTimer = window.setTimeout(() => {
      void speakAnnouncement();
    }, 650);

    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.clearTimeout(speakTimer);
      window.clearInterval(id);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch {}
    };
  }, [reminder.eventId, speakAnnouncement]);

  const remainingSec = Math.max(0, Math.floor((reminder.eventTimestampMs - nowMs) / 1000));
  const totalWindowSec = Math.max(60, (reminder.minutesBefore || 30) * 60);
  const progressRatio = Math.min(1, Math.max(0, 1 - remainingSec / totalWindowSec));

  const hours = Math.floor(remainingSec / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;
  const countdownText =
    remainingSec <= 0
      ? 'הגיע הזמן!'
      : hours > 0
        ? `עוד ${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `עוד ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} דק׳`;

  // SVG Ring geometry
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0.08, progressRatio));

  const content = (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999999,
        backgroundColor: 'rgba(2, 6, 23, 0.86)',
        backdropFilter: 'blur(16px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '370px',
          borderRadius: '28px',
          backgroundColor: '#0f172a',
          background: 'linear-gradient(160deg, #0f172a 0%, #1e1b4b 55%, #0f172a 100%)',
          border: '1.5px solid rgba(129, 140, 248, 0.45)',
          boxShadow: '0 28px 70px rgba(0, 0, 0, 0.65), 0 0 40px rgba(99, 102, 241, 0.28)',
          padding: '1.5rem 1.25rem 1.25rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1rem',
          textAlign: 'center',
          color: '#ffffff',
        }}
      >
        {/* Top Live Alarm Pill + Voice Assistant Replay Button */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              background: 'rgba(245, 158, 11, 0.2)',
              border: '1px solid rgba(251, 191, 36, 0.55)',
              color: '#fde68a',
              padding: '0.26rem 0.85rem',
              borderRadius: '999px',
              fontSize: '0.76rem',
              fontWeight: 900,
            }}
          >
            <span>⏰</span>
            <span>תזכורת פעילה מהיומן</span>
          </div>
          <button
            type="button"
            onClick={() => void speakAnnouncement()}
            style={{
              border: '1px solid rgba(125, 211, 252, 0.45)',
              background: isSpeaking ? 'rgba(56, 189, 248, 0.28)' : 'rgba(255, 255, 255, 0.1)',
              color: '#bae6fd',
              borderRadius: '999px',
              padding: '0.26rem 0.7rem',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {isSpeaking ? '🔊 הסוכן מדבר...' : '🗣️ הקרא שוב'}
          </button>
        </div>

        {/* Animated Radial Countdown Clock */}
        <div style={{ position: 'relative', width: '154px', height: '154px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="154" height="154" style={{ transform: 'rotate(-90deg)', position: 'absolute', inset: 0 }}>
            <defs>
              <linearGradient id="alarmRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="50%" stopColor="#818cf8" />
                <stop offset="100%" stopColor="#f59e0b" />
              </linearGradient>
            </defs>
            <circle
              cx="77"
              cy="77"
              r={radius}
              fill="none"
              stroke="rgba(148, 163, 184, 0.2)"
              strokeWidth="10"
            />
            <circle
              cx="77"
              cy="77"
              r={radius}
              fill="none"
              stroke="url(#alarmRingGrad)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 0.8s ease' }}
            />
          </svg>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', zIndex: 2 }}>
            <span
              style={{
                fontSize: '2.15rem',
                fontWeight: 900,
                letterSpacing: '-0.02em',
                fontVariantNumeric: 'tabular-nums',
                lineHeight: 1,
                color: '#ffffff',
              }}
            >
              {reminder.time}
            </span>
            <span
              style={{
                fontSize: '0.74rem',
                fontWeight: 800,
                color: remainingSec <= 0 ? '#fbbf24' : '#7dd3fc',
                fontVariantNumeric: 'tabular-nums',
                marginTop: '4px',
              }}
            >
              {countdownText}
            </span>
          </div>
        </div>

        {/* Person Avatar + Event Title */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.45rem', width: '100%' }}>
          {reminder.personAvatar && (
            <img
              src={reminder.personAvatar}
              alt={reminder.personName || ''}
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                objectFit: 'cover',
                border: '2.5px solid #38bdf8',
                boxShadow: '0 0 20px rgba(56, 189, 248, 0.45)',
              }}
            />
          )}
          <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#ffffff', lineHeight: 1.35, wordBreak: 'break-word' }}>
            {reminder.title}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            {reminder.personName && (
              <span style={{ fontSize: '0.75rem', fontWeight: 800, background: 'rgba(56,189,248,0.18)', color: '#bae6fd', padding: '2px 9px', borderRadius: '999px' }}>
                👤 {reminder.personName}
              </span>
            )}
            {reminder.location && (
              <a
                href={`https://waze.com/ul?q=${encodeURIComponent(reminder.location)}&navigate=yes`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  background: 'rgba(56,189,248,0.22)',
                  border: '1px solid rgba(125,211,252,0.45)',
                  color: '#e0f2fe',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
                title="פתח ניווט ב-Waze"
              >
                <span>📍 {reminder.location}</span>
                <span style={{ fontSize: '0.68rem', color: '#7dd3fc' }}>• נווט 🧭</span>
              </a>
            )}
            {reminder.driverName && (
              <span style={{ fontSize: '0.75rem', fontWeight: 700, background: 'rgba(255,255,255,0.1)', color: '#e2e8f0', padding: '2px 9px', borderRadius: '999px' }}>
                🚗 {reminder.driverName}
              </span>
            )}
          </div>
        </div>

        {/* Snooze Row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', width: '100%', marginTop: '0.2rem' }}>
          <button
            type="button"
            onClick={() => onSnooze(5)}
            style={{
              padding: '0.62rem',
              borderRadius: '14px',
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.1)',
              color: '#f8fafc',
              fontSize: '0.8rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ⏰ נודניק 5 דק׳
          </button>
          <button
            type="button"
            onClick={() => onSnooze(10)}
            style={{
              padding: '0.62rem',
              borderRadius: '14px',
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.1)',
              color: '#f8fafc',
              fontSize: '0.8rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ⏰ נודניק 10 דק׳
          </button>
        </div>

        {/* Primary Dismiss CTA */}
        <button
          type="button"
          onClick={onDismiss}
          style={{
            width: '100%',
            padding: '0.82rem',
            borderRadius: '16px',
            border: 'none',
            background: 'linear-gradient(135deg, #10b981, #059669)',
            color: '#ffffff',
            fontSize: '0.95rem',
            fontWeight: 900,
            cursor: 'pointer',
            boxShadow: '0 8px 22px rgba(16, 185, 129, 0.38)',
          }}
        >
          ✅ הבנתי — סגור התראה
        </button>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(content, document.body);
};
