'use client';

import React from 'react';
import type { KidsLayerProgress, StandaloneCalendarLayer } from '@/services/calendarLayerService';
import type { CalendarEventItem } from '@/types/calendar';
import { formatHebrewDate } from '@/utils/bookingSlots';

interface CalendarKidsStreakBannerProps {
  layer: StandaloneCalendarLayer;
  userId: string;
  progress: KidsLayerProgress;
  pendingApprovalXp?: number;
  nextUpcomingEvent?: CalendarEventItem | null;
  todayIso: string;
  onOpenCelebration?: () => void;
}

function diffDays(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const a = new Date(y1, (m1 || 1) - 1, d1 || 1).getTime();
  const b = new Date(y2, (m2 || 1) - 1, d2 || 1).getTime();
  return Math.round((b - a) / 86_400_000);
}

/**
 * Apple Fitness + Duolingo Teen/Kids Motivation Strip (Rule 6, 8, 13).
 * Rendered ONLY for kids/teens on layers marked `isKidsLayer === true` (never clutters parent views!).
 * Features: Personal Override Reward, 🧊 Streak Freeze shield, Deadline Pacing Coach, Pending Approval XP, Confetti trigger.
 */
export const CalendarKidsStreakBanner: React.FC<CalendarKidsStreakBannerProps> = ({
  layer,
  userId,
  progress,
  pendingApprovalXp = 0,
  nextUpcomingEvent,
  todayIso,
  onOpenCelebration,
}) => {
  const override = layer.kidsOverridesByUser?.[userId];
  const goalXp = Math.max(20, Number(override?.goalXp || layer.kidsRewardGoalXp || 200));
  const xp = Math.max(0, Number(progress?.xp || 0));
  const streak = Math.max(0, Number(progress?.streakDays || 0));
  const freezes = typeof progress?.streakFreezes === 'number' ? progress.streakFreezes : 1;
  const pct = Math.min(100, Math.round((xp / goalXp) * 100));
  const reached = xp >= goalXp;
  const remainingXp = Math.max(0, goalXp - xp);
  const rewardTitle = (override?.rewardTitle || layer.kidsRewardTitle || '').trim() || 'פרס מיוחד 🏆';

  // Smart Deadline Pacing Coach
  let pacingMessage = '';
  if (!reached && layer.kidsRewardDeadline && /^\d{4}-\d{2}-\d{2}$/.test(layer.kidsRewardDeadline)) {
    const daysLeft = diffDays(todayIso, layer.kidsRewardDeadline);
    if (daysLeft > 0) {
      const perDay = Math.max(1, Math.ceil(remainingXp / daysLeft));
      if (pct >= 80) {
        pacingMessage = `🚀 עוד ${remainingXp} נק׳ בלבד עד ${formatHebrewDate(layer.kidsRewardDeadline)} — אתה כמעט שם!`;
      } else if (perDay <= 25) {
        pacingMessage = `🔥 נשארו ${daysLeft} ימים • אתה בול בקצב! (עוד ~${perDay} נק׳ ביום)`;
      } else {
        pacingMessage = `⚡ נשארו ${daysLeft} ימים • השלם היום 2 משימות כדי להאיץ ליעד!`;
      }
    } else if (daysLeft === 0) {
      pacingMessage = `🏆 היום יום היעד! עוד ${remainingXp} נק׳ לפרס!`;
    }
  }

  let countdownLabel = '';
  if (!pacingMessage && nextUpcomingEvent?.date) {
    const days = diffDays(todayIso, nextUpcomingEvent.date);
    if (days === 0) countdownLabel = `היום${nextUpcomingEvent.time ? ` ${nextUpcomingEvent.time}` : ''}: ${nextUpcomingEvent.title}`;
    else if (days === 1) countdownLabel = `מחר${nextUpcomingEvent.time ? ` ${nextUpcomingEvent.time}` : ''}: ${nextUpcomingEvent.title}`;
    else if (days > 1 && days <= 14) countdownLabel = `עוד ${days} ימים: ${nextUpcomingEvent.title}`;
  }

  return (
    <div
      dir="rtl"
      style={{
        margin: '0 0.5rem 0.55rem',
        padding: '0.75rem 0.9rem',
        borderRadius: '18px',
        background: reached
          ? 'linear-gradient(135deg, #065f46 0%, #059669 100%)'
          : 'linear-gradient(135deg, #1e1b4b 0%, #312e81 55%, #4338ca 100%)',
        color: '#ffffff',
        boxShadow: '0 8px 22px rgba(49, 46, 129, 0.22)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.45rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <span
            style={{
              background: 'rgba(255,255,255,0.16)',
              padding: '3px 9px',
              borderRadius: '999px',
              fontSize: '0.73rem',
              fontWeight: 900,
            }}
          >
            🔥 {streak > 0 ? `${streak} ימים` : 'התחל רצף!'}
          </span>
          <span
            style={{
              background: 'rgba(250, 204, 21, 0.22)',
              border: '1px solid rgba(250, 204, 21, 0.45)',
              color: '#fef08a',
              padding: '3px 9px',
              borderRadius: '999px',
              fontSize: '0.73rem',
              fontWeight: 900,
            }}
          >
            ⭐ {xp} / {goalXp}
          </span>
          {freezes > 0 && (
            <span
              title="מגן רצף שומר על הרצף שלך גם אם פספסת יום אחד"
              style={{
                background: 'rgba(56, 189, 248, 0.2)',
                border: '1px solid rgba(125, 211, 252, 0.4)',
                color: '#bae6fd',
                padding: '3px 8px',
                borderRadius: '999px',
                fontSize: '0.7rem',
                fontWeight: 800,
              }}
            >
              🧊 {freezes}
            </span>
          )}
        </div>
        <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#e0e7ff' }}>
          {reached ? `🎉 מגיע לך: ${rewardTitle}!` : `🏆 ${rewardTitle}`}
        </span>
      </div>

      {/* Smooth Apple Progress Bar */}
      <div
        style={{
          height: '8px',
          borderRadius: '999px',
          background: 'rgba(255,255,255,0.2)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            borderRadius: '999px',
            background: reached
              ? 'linear-gradient(90deg, #fde047, #ffffff)'
              : 'linear-gradient(90deg, #38bdf8, #a78bfa, #f472b6)',
            transition: 'width 0.4s ease',
          }}
        />
      </div>

      {reached && onOpenCelebration ? (
        <button
          type="button"
          onClick={onOpenCelebration}
          style={{
            marginTop: '0.1rem',
            padding: '0.48rem 0.8rem',
            borderRadius: '11px',
            border: 'none',
            background: 'linear-gradient(90deg, #facc15 0%, #f59e0b 100%)',
            color: '#0f172a',
            fontWeight: 900,
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          🎉 פתח את הגביע וקרא להורה לממש את הפרס!
        </button>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          {(pacingMessage || countdownLabel) && (
            <div
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: 'rgba(255,255,255,0.9)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {pacingMessage || `⏳ ${countdownLabel}`}
            </div>
          )}
          {pendingApprovalXp > 0 && (
            <span
              style={{
                fontSize: '0.69rem',
                fontWeight: 800,
                background: 'rgba(251, 191, 36, 0.22)',
                color: '#fde68a',
                padding: '2px 8px',
                borderRadius: '999px',
                whiteSpace: 'nowrap',
              }}
            >
              ⏳ +{pendingApprovalXp} ממתין לאישור הורה
            </span>
          )}
        </div>
      )}
    </div>
  );
};
