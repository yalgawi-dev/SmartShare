'use client';

import React, { useEffect, useMemo } from 'react';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { playVictoryFanfareSound } from '@/utils/kidsSoundEngine';

interface CalendarKidsCelebrationModalProps {
  rewardTitle: string;
  xp: number;
  goalXp: number;
  streakDays: number;
  challengesWon: number;
  onNotifyParent: () => void;
  onClose: () => void;
}

const CONFETTI_COLORS = ['#facc15', '#38bdf8', '#a855f7', '#4ade80', '#f472b6', '#fb923c'];

/**
 * Pure CSS/DOM Apple Victory Confetti Overlay (zero heavy external libraries, Rule 6 & 8).
 * Celebrates reaching 100% of the Kids/Teens reward goal and lets the child ping the parent in 1 tap.
 */
export const CalendarKidsCelebrationModal: React.FC<CalendarKidsCelebrationModalProps> = ({
  rewardTitle,
  xp,
  goalXp,
  streakDays,
  challengesWon,
  onNotifyParent,
  onClose,
}) => {
  useHardwareBack(true, onClose, 'kids_celebration_modal');

  useEffect(() => {
    playVictoryFanfareSound();
  }, []);

  const confettiPieces = useMemo(
    () =>
      Array.from({ length: 34 }, (_, idx) => ({
        id: idx,
        left: `${(idx * 29 + 7) % 96}%`,
        delay: `${((idx * 13) % 18) * 0.08}s`,
        duration: `${2.1 + ((idx * 7) % 12) * 0.14}s`,
        color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
        size: 7 + (idx % 5) * 2,
        rotate: (idx * 47) % 360,
      })),
    []
  );

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.2rem',
        overflow: 'hidden',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <style>{`
        @keyframes kidsConfettiFall {
          0% { transform: translateY(-15vh) rotate(0deg); opacity: 1; }
          100% { transform: translateY(105vh) rotate(540deg); opacity: 0.15; }
        }
        @keyframes trophyPop {
          0% { transform: scale(0.65); opacity: 0; }
          70% { transform: scale(1.06); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>

      {/* Confetti Rain */}
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
        {confettiPieces.map((p) => (
          <span
            key={p.id}
            style={{
              position: 'absolute',
              top: '-24px',
              left: p.left,
              width: `${p.size}px`,
              height: `${p.size * 1.4}px`,
              borderRadius: '3px',
              background: p.color,
              transform: `rotate(${p.rotate}deg)`,
              animation: `kidsConfettiFall ${p.duration} linear ${p.delay} infinite`,
            }}
          />
        ))}
      </div>

      {/* Victory Glass Card */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '390px',
          background: 'linear-gradient(155deg, #1e1b4b 0%, #312e81 48%, #065f46 100%)',
          color: '#ffffff',
          borderRadius: '26px',
          padding: '1.6rem 1.35rem',
          textAlign: 'center',
          border: '1.5px solid rgba(250, 204, 21, 0.55)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
          animation: 'trophyPop 0.42s ease-out',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.75rem',
        }}
      >
        <div style={{ fontSize: '3.6rem', lineHeight: 1 }}>🏆</div>
        <div style={{ fontWeight: 900, fontSize: '1.35rem', color: '#fef08a' }}>
          כל הכבוד!! הגעת ליעד! 🎉
        </div>
        <div style={{ fontSize: '0.92rem', color: '#e0e7ff', lineHeight: 1.45 }}>
          צברת <strong>{xp} / {goalXp} ⭐</strong> והרווחת ביושר את הפרס המוסכם:
        </div>

        <div
          style={{
            width: '100%',
            padding: '0.85rem 1rem',
            borderRadius: '16px',
            background: 'rgba(255, 255, 255, 0.14)',
            border: '1px solid rgba(255, 255, 255, 0.28)',
            fontWeight: 900,
            fontSize: '1.12rem',
            color: '#ffffff',
          }}
        >
          🎁 {rewardTitle}
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <span style={{ background: 'rgba(255,255,255,0.14)', padding: '4px 10px', borderRadius: '999px', fontSize: '0.76rem', fontWeight: 800 }}>
            🔥 רצף {streakDays} ימים
          </span>
          {challengesWon > 0 && (
            <span style={{ background: 'rgba(250,204,21,0.2)', color: '#fef08a', padding: '4px 10px', borderRadius: '999px', fontSize: '0.76rem', fontWeight: 800 }}>
              🏅 {challengesWon} אתגרים הושלמו
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            onNotifyParent();
            onClose();
          }}
          style={{
            width: '100%',
            marginTop: '0.35rem',
            padding: '0.85rem 1rem',
            borderRadius: '14px',
            border: 'none',
            background: 'linear-gradient(90deg, #facc15 0%, #f59e0b 100%)',
            color: '#0f172a',
            fontWeight: 900,
            fontSize: '0.95rem',
            cursor: 'pointer',
            boxShadow: '0 8px 20px rgba(250, 204, 21, 0.35)',
          }}
        >
          🎁 שלח הודעה להורה לממש את הפרס!
        </button>

        <button
          type="button"
          onClick={onClose}
          style={{
            border: 'none',
            background: 'transparent',
            color: 'rgba(255,255,255,0.75)',
            fontWeight: 700,
            fontSize: '0.82rem',
            cursor: 'pointer',
            padding: '0.25rem 0.6rem',
          }}
        >
          סגור
        </button>
      </div>
    </div>
  );
};
