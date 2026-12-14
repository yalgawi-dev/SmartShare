'use client';

import React from 'react';
import type { KidsLayerProgress, StandaloneCalendarLayer } from '@/services/calendarLayerService';
import type { CalendarEventItem } from '@/types/calendar';

interface CalendarKidsStreakBannerProps {
  layer: StandaloneCalendarLayer;
  progress: KidsLayerProgress;
  nextUpcomingEvent?: CalendarEventItem | null;
  todayIso: string;
}

function diffDays(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const a = new Date(y1, (m1 || 1) - 1, d1 || 1).getTime();
  const b = new Date(y2, (m2 || 1) - 1, d2 || 1).getTime();
  return Math.round((b - a) / 86_400_000);
}

/**
 * Compact Apple/Duolingo-style Teen/Kids Motivation Strip (Rule 8 & Rule 13).
 * Rendered ONLY for kids/teens on layers marked `isKidsLayer === true` (never clutters parent views!).
 */
export const CalendarKidsStreakBanner: React.FC<CalendarKidsStreakBannerProps> = ({
  layer,
  progress,
  nextUpcomingEvent,
  todayIso,
}) => {
  const goalXp = Math.max(50, Number(layer.kidsRewardGoalXp || 200));
  const xp = Math.max(0, Number(progress?.xp || 0));
  const streak = Math.max(0, Number(progress?.streakDays || 0));
  const pct = Math.min(100, Math.round((xp / goalXp) * 100));
  const reached = xp >= goalXp;
  const rewardTitle = layer.kidsRewardTitle?.trim() || 'פרס מיוחד 🏆';

  let countdownLabel = '';
  if (nextUpcomingEvent?.date) {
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
        padding: '0.72rem 0.88rem',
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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <span
            style={{
              background: 'rgba(255,255,255,0.16)',
              padding: '3px 9px',
              borderRadius: '999px',
              fontSize: '0.74rem',
              fontWeight: 900,
            }}
          >
            🔥 {streak > 0 ? `${streak} ימים ברצף` : 'התחל רצף היום!'}
          </span>
          <span
            style={{
              background: 'rgba(250, 204, 21, 0.22)',
              border: '1px solid rgba(250, 204, 21, 0.45)',
              color: '#fef08a',
              padding: '3px 9px',
              borderRadius: '999px',
              fontSize: '0.74rem',
              fontWeight: 900,
            }}
          >
            ⭐ {xp} / {goalXp} נק׳
          </span>
        </div>
        <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#e0e7ff' }}>
          {reached ? `🎉 מגיע לך: ${rewardTitle}!` : `🏆 פרס: ${rewardTitle}`}
        </span>
      </div>

      {/* Smooth Apple Progress Bar */}
      <div
        style={{
          height: '7px',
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

      {countdownLabel && (
        <div
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            color: 'rgba(255,255,255,0.88)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <span>⏳</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{countdownLabel}</span>
        </div>
      )}
    </div>
  );
};
