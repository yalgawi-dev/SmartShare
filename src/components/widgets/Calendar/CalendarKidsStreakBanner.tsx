'use client';

import React, { useState } from 'react';
import {
  KIDS_STREAK_MILESTONES,
  type KidsLayerProgress,
  type KidsThemeId,
  type StandaloneCalendarLayer,
} from '@/services/calendarLayerService';
import type { CalendarEventItem } from '@/types/calendar';
import { formatHebrewDate } from '@/utils/bookingSlots';
import { isKidsSoundMuted, playUiTapSound, setKidsSoundMuted, unlockKidsAudio } from '@/utils/kidsSoundEngine';
import { getStudyWeekKey } from '@/utils/kidsStudyEngine';
import { getArenaHeroById } from '@/utils/kidsArenaCatalog';

interface CalendarKidsStreakBannerProps {
  layer: StandaloneCalendarLayer;
  userId: string;
  progress: KidsLayerProgress;
  pendingApprovalXp?: number;
  nextUpcomingEvent?: CalendarEventItem | null;
  todayIso: string;
  onOpenCelebration?: () => void;
  onOpenChest?: (chestType: 'daily' | 'midway' | 'key_vault') => void;
  onOpenStudy?: (mode: 'daily' | 'weekly_boss') => void;
  onOpenCurriculum?: () => void;
  onOpenArena?: (initialTab: 'battle' | 'shop') => void;
  onOpenWordMatch?: () => void;
  onOpenSpelling?: () => void;
  onOpenLeaderboard?: () => void;
  onOpenDuel?: () => void;
  onOpenAdventure?: () => void;
  onOpenStageHub?: () => void;
  onOpenParentCommandHub?: () => void;
  onOpenVocabBank?: () => void;
  onUpdateStyle?: (style: { avatarEmoji?: string; themeId?: KidsThemeId }) => void;
}

const AVATAR_OPTIONS = ['🥷', '🚀', '🤖', '🦁', '⚽', '🎮', '👑', '⚡'];

const THEME_PALETTES: Record<KidsThemeId, { label: string; bg: string; bar: string; border: string; glow: string }> = {
  galaxy: {
    label: 'גלקסיה',
    bg: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 52%, #4c1d95 100%)',
    bar: 'linear-gradient(90deg, #38bdf8, #a78bfa, #f472b6)',
    border: 'rgba(167, 139, 250, 0.45)',
    glow: 'rgba(76, 29, 149, 0.32)',
  },
  cyber: {
    label: 'סייבר',
    bg: 'linear-gradient(135deg, #0c192c 0%, #0f3460 55%, #0284c7 100%)',
    bar: 'linear-gradient(90deg, #22d3ee, #38bdf8, #818cf8)',
    border: 'rgba(56, 189, 248, 0.5)',
    glow: 'rgba(2, 132, 199, 0.32)',
  },
  matrix: {
    label: 'מטריקס',
    bg: 'linear-gradient(135deg, #052e16 0%, #065f46 55%, #047857 100%)',
    bar: 'linear-gradient(90deg, #4ade80, #2dd4bf, #facc15)',
    border: 'rgba(74, 222, 128, 0.45)',
    glow: 'rgba(5, 150, 105, 0.32)',
  },
  fire: {
    label: 'אש',
    bg: 'linear-gradient(135deg, #450a0a 0%, #9a3412 55%, #c2410c 100%)',
    bar: 'linear-gradient(90deg, #facc15, #fb923c, #f43f5e)',
    border: 'rgba(251, 146, 60, 0.5)',
    glow: 'rgba(194, 65, 12, 0.32)',
  },
};

function diffDays(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const a = new Date(y1, (m1 || 1) - 1, d1 || 1).getTime();
  const b = new Date(y2, (m2 || 1) - 1, d2 || 1).getTime();
  return Math.round((b - a) / 86_400_000);
}

function getKidLevel(xp: number): { level: number; rank: string } {
  if (xp >= 250) return { level: 5, rank: 'אגדה 👑' };
  if (xp >= 150) return { level: 4, rank: 'מאסטר ⚡' };
  if (xp >= 80) return { level: 3, rank: 'אלוף 🔥' };
  if (xp >= 30) return { level: 2, rank: 'נינג׳ה 🥷' };
  return { level: 1, rank: 'מתחיל 🚀' };
}

/**
 * Roblox / Fortnite Battle Pass + Daily Mystery Chest Hub for Kids & Teens (Rule 6, 8, 13).
 * Rendered ONLY for kids/teens on layers marked `isKidsLayer === true` (never clutters parent views!).
 */
export const CalendarKidsStreakBanner: React.FC<CalendarKidsStreakBannerProps> = ({
  layer,
  userId,
  progress,
  pendingApprovalXp = 0,
  nextUpcomingEvent,
  todayIso,
  onOpenCelebration,
  onOpenChest,
  onOpenStudy,
  onOpenCurriculum,
  onOpenArena,
  onOpenWordMatch,
  onOpenSpelling,
  onOpenLeaderboard,
  onOpenDuel,
  onOpenAdventure,
  onOpenStageHub,
  onOpenParentCommandHub,
  onOpenVocabBank,
  onUpdateStyle,
}) => {
  const [showCustomizer, setShowCustomizer] = useState(false);
  const [activeBadgeHelp, setActiveBadgeHelp] = useState<'streak' | 'xp' | 'freeze' | null>(null);
  const [soundMuted, setSoundMuted] = useState<boolean>(() => isKidsSoundMuted());
  const [studySnoozedToday, setStudySnoozedToday] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(`smartshare_kids_hide_study_${todayIso}`) === '1';
    } catch {
      return false;
    }
  });

  const handleToggleSnoozeStudy = (hide: boolean) => {
    setStudySnoozedToday(hide);
    try {
      if (hide) window.localStorage.setItem(`smartshare_kids_hide_study_${todayIso}`, '1');
      else window.localStorage.removeItem(`smartshare_kids_hide_study_${todayIso}`);
    } catch {}
  };

  const override = layer.kidsOverridesByUser?.[userId];
  const goalXp = Math.max(20, Number(override?.goalXp || layer.kidsRewardGoalXp || 200));
  const xp = Math.max(0, Number(progress?.xp || 0));
  const streak = Math.max(0, Number(progress?.streakDays || 0));
  const freezes = typeof progress?.streakFreezes === 'number' ? progress.streakFreezes : 1;
  const goldenKeys = Math.max(0, Number(progress?.goldenKeys || 0));
  const pct = Math.min(100, Math.round((xp / goalXp) * 100));
  const reached = xp >= goalXp;
  const overdriveBonusXp = Math.max(0, xp - goalXp);
  const finishedEarly = Boolean(
    reached &&
      layer.kidsRewardDeadline &&
      /^\d{4}-\d{2}-\d{2}$/.test(layer.kidsRewardDeadline) &&
      diffDays(todayIso, layer.kidsRewardDeadline) > 0
  );
  const remainingXp = Math.max(0, goalXp - xp);
  const rewardTitle = (override?.rewardTitle || layer.kidsRewardTitle || '').trim() || 'פרס מיוחד 🏆';
  const avatar = progress?.avatarEmoji || '🥷';
  const equippedHero = getArenaHeroById(progress?.equippedHeroId);
  const arenaCoins = Math.max(0, Number(progress?.arenaCoins || 0));
  const themeId: KidsThemeId = progress?.themeId && THEME_PALETTES[progress.themeId] ? progress.themeId : 'galaxy';
  const theme = THEME_PALETTES[themeId];
  const { level, rank } = getKidLevel(xp);

  const currentRound = progress?.challengesWon || 0;
  const canOpenDailyChest = Boolean(onOpenChest && progress?.lastChestDate !== todayIso);
  const canOpenMidwayChest = Boolean(
    onOpenChest && pct >= 50 && !reached && progress?.midwayChestClaimedRound !== currentRound
  );
  const canOpenKeyVault = Boolean(onOpenChest && goldenKeys >= 3);

  // Smart Deadline Pacing / Daily Quest
  let questLine = '';
  if (!reached && layer.kidsRewardDeadline && /^\d{4}-\d{2}-\d{2}$/.test(layer.kidsRewardDeadline)) {
    const daysLeft = diffDays(todayIso, layer.kidsRewardDeadline);
    if (daysLeft > 0) {
      const perDay = Math.max(1, Math.ceil(remainingXp / daysLeft));
      if (pct >= 80) {
        questLine = `🚀 עוד ${remainingXp} נק׳ בלבד עד ${formatHebrewDate(layer.kidsRewardDeadline)} — כמעט שם!`;
      } else if (perDay <= 25) {
        questLine = `🔥 נשארו ${daysLeft} ימים • בול בקצב! (עוד ~${perDay} נק׳ ביום)`;
      } else {
        questLine = `⚡ נשארו ${daysLeft} ימים • השלם היום 2 משימות להאיץ לפרס!`;
      }
    } else if (daysLeft === 0) {
      questLine = `🏆 היום יום היעד! עוד ${remainingXp} נק׳ לפרס!`;
    }
  }
  if (!questLine && nextUpcomingEvent?.date) {
    const days = diffDays(todayIso, nextUpcomingEvent.date);
    if (days === 0) questLine = `⚔️ היום${nextUpcomingEvent.time ? ` ${nextUpcomingEvent.time}` : ''}: ${nextUpcomingEvent.title}`;
    else if (days === 1) questLine = `⚔️ מחר${nextUpcomingEvent.time ? ` ${nextUpcomingEvent.time}` : ''}: ${nextUpcomingEvent.title}`;
    else if (days > 1 && days <= 14) questLine = `⏳ עוד ${days} ימים: ${nextUpcomingEvent.title}`;
  }

  return (
    <div
      dir="rtl"
      style={{
        margin: '0 0.5rem 0.6rem',
        padding: '0.82rem 0.9rem',
        borderRadius: '20px',
        background: reached ? 'linear-gradient(135deg, #065f46 0%, #059669 100%)' : theme.bg,
        border: `1.5px solid ${reached ? '#fde047' : theme.border}`,
        color: '#ffffff',
        boxShadow: `0 10px 26px ${reached ? 'rgba(5, 150, 105, 0.3)' : theme.glow}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.52rem',
      }}
    >
      <style>{`
        @keyframes chestPulseBtn {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.025); }
        }
      `}</style>

      {/* Row 1: Roblox / Brawl Stars Hero Header (Portrait + LV Badge + Single-Line Goal + Top-Left Audio/Theme Controls) */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0, flex: 1 }}>
          <button
            type="button"
            onClick={() => {
              unlockKidsAudio();
              playUiTapSound();
              if (onOpenArena) onOpenArena('shop');
              else setShowCustomizer((v) => !v);
            }}
            title="הדמות שלי וחנות הסקינים"
            style={{
              position: 'relative',
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              border: `2px solid ${equippedHero.accentColor}`,
              boxShadow: `0 0 14px ${equippedHero.glowColor}`,
              background: 'rgba(15,23,42,0.55)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'visible',
              padding: 0,
              flexShrink: 0,
            }}
          >
            <img
              src={equippedHero.imageUrl}
              alt={equippedHero.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '12px' }}
            />
            <span
              dir="ltr"
              style={{
                position: 'absolute',
                bottom: '-5px',
                left: '-5px',
                background: 'linear-gradient(135deg, #facc15, #f97316)',
                color: '#0f172a',
                fontSize: '0.58rem',
                fontWeight: 900,
                padding: '1px 5px',
                borderRadius: '6px',
                border: '1.5px solid #1e1b4b',
                lineHeight: 1.15,
                boxShadow: '0 2px 6px rgba(0,0,0,0.4)',
              }}
            >
              LV.{level}
            </span>
          </button>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, flex: 1 }}>
            <span style={{ fontSize: '0.88rem', fontWeight: 900, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {rank}
            </span>
            <span
              style={{
                fontSize: '0.73rem',
                fontWeight: 800,
                color: '#fde047',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
              title={rewardTitle}
            >
              🏆 {rewardTitle}
            </span>
          </div>
        </div>

        {/* Clean Top-Left Utility Pills (Audio + Theme) — never orphaned on a second line! */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
          {onUpdateStyle && (
            <button
              type="button"
              onClick={() => {
                unlockKidsAudio();
                playUiTapSound();
                setShowCustomizer((v) => !v);
              }}
              title="עיצוב דמות וצבעים"
              style={{
                width: '32px',
                height: '32px',
                border: '1px solid rgba(255,255,255,0.25)',
                background: showCustomizer ? '#ffffff' : 'rgba(255,255,255,0.14)',
                color: showCustomizer ? '#0f172a' : '#ffffff',
                borderRadius: '10px',
                fontSize: '0.85rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              🎨
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const next = !soundMuted;
              setSoundMuted(next);
              setKidsSoundMuted(next);
              if (!next) {
                unlockKidsAudio();
                playUiTapSound();
              }
            }}
            title={soundMuted ? 'הפעל צלילי משחק' : 'השתק צלילי משחק'}
            style={{
              width: '32px',
              height: '32px',
              border: soundMuted ? '1px solid rgba(248,113,113,0.5)' : '1px solid rgba(255,255,255,0.25)',
              background: soundMuted ? 'rgba(239,68,68,0.25)' : 'rgba(255,255,255,0.14)',
              color: '#ffffff',
              borderRadius: '10px',
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {soundMuted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>

      {/* Row 1.5: Crisp Equal-Width Gaming HUD Stat Tiles (Zero awkward wrapping!) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${2 + (onOpenArena ? 1 : 0) + (freezes > 0 ? 1 : 0)}, minmax(0, 1fr))`,
          gap: '0.32rem',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveBadgeHelp((cur) => (cur === 'streak' ? null : 'streak'))}
          style={{
            border: activeBadgeHelp === 'streak' ? '1.5px solid #fb923c' : '1px solid rgba(255,255,255,0.18)',
            background: activeBadgeHelp === 'streak' ? 'rgba(251,146,60,0.3)' : 'rgba(15,23,42,0.34)',
            color: '#ffffff',
            padding: '5px 4px',
            borderRadius: '11px',
            fontSize: '0.7rem',
            fontWeight: 900,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '3px',
            whiteSpace: 'nowrap',
          }}
        >
          <span>🔥</span>
          <span>{streak > 0 ? `${streak} ימים` : 'חדש'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveBadgeHelp((cur) => (cur === 'xp' ? null : 'xp'))}
          style={{
            background: activeBadgeHelp === 'xp' ? 'rgba(250, 204, 21, 0.3)' : 'rgba(250, 204, 21, 0.16)',
            border: activeBadgeHelp === 'xp' ? '1.5px solid #fde047' : '1px solid rgba(250, 204, 21, 0.4)',
            color: '#fef08a',
            padding: '5px 4px',
            borderRadius: '11px',
            fontSize: '0.7rem',
            fontWeight: 900,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '3px',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          <span>⭐</span>
          <span dir="ltr">{xp}/{goalXp}</span>
        </button>

        {onOpenArena && (
          <button
            type="button"
            onClick={() => {
              unlockKidsAudio();
              playUiTapSound();
              onOpenArena('shop');
            }}
            title="מטבעות זירה — לקניית סקינים 3D"
            style={{
              background: 'rgba(245, 158, 11, 0.2)',
              border: '1px solid rgba(251, 191, 36, 0.5)',
              color: '#fde68a',
              padding: '5px 4px',
              borderRadius: '11px',
              fontSize: '0.7rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '3px',
              whiteSpace: 'nowrap',
            }}
          >
            <span>💰</span>
            <span dir="ltr">{arenaCoins}</span>
          </button>
        )}

        {freezes > 0 && (
          <button
            type="button"
            onClick={() => setActiveBadgeHelp((cur) => (cur === 'freeze' ? null : 'freeze'))}
            style={{
              background: activeBadgeHelp === 'freeze' ? 'rgba(56, 189, 248, 0.38)' : 'rgba(56, 189, 248, 0.18)',
              border: activeBadgeHelp === 'freeze' ? '1.5px solid #7dd3fc' : '1px solid rgba(125,211,252,0.35)',
              color: '#bae6fd',
              padding: '5px 4px',
              borderRadius: '11px',
              fontSize: '0.69rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '3px',
              whiteSpace: 'nowrap',
            }}
          >
            <span>🛡️</span>
            <span>מגן {freezes}</span>
          </button>
        )}
      </div>

      {/* OWNER-ONLY FIXED PARENT COMMAND HUB ENTRY CTA (Apple Screen Time x Roblox Parental Controls) */}
      {onOpenParentCommandHub && (
        <button
          type="button"
          onClick={() => {
            playUiTapSound();
            onOpenParentCommandHub();
          }}
          style={{
            width: '100%',
            border: '1.5px solid rgba(196, 181, 253, 0.8)',
            borderBottom: '3px solid #1e293b',
            background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)',
            color: '#f8fafc',
            borderRadius: '14px',
            padding: '0.6rem 0.85rem',
            fontSize: '0.84rem',
            fontWeight: 900,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.45rem',
            boxShadow: '0 6px 16px rgba(15, 23, 42, 0.35)',
          }}
        >
          <span>🧭</span>
          <span>מרכז ההורה (בונה הכתבות, מאגר מילים, ניתוח ילדים ויעדים)</span>
        </button>
      )}

      {/* CENTRAL FORTNITE / ROBLOX STAGE LOBBY HERO ENTRY CTA (Single Source of Truth!) */}
      {onOpenStageHub && (
        <button
          type="button"
          onClick={() => {
            unlockKidsAudio();
            playUiTapSound();
            onOpenStageHub();
          }}
          style={{
            width: '100%',
            border: '1.5px solid rgba(250, 204, 21, 0.72)',
            borderBottom: '4px solid #312e81',
            background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 52%, #0284c7 100%)',
            color: '#ffffff',
            borderRadius: '15px',
            padding: '0.68rem 0.85rem',
            fontSize: '0.88rem',
            fontWeight: 900,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.45rem',
            boxShadow: '0 8px 20px rgba(79, 70, 229, 0.38)',
            textShadow: '0 1px 2px rgba(0,0,0,0.35)',
          }}
        >
          <span>🎭</span>
          <span>כנס לבמה וללובי (סקינים, חנות, חברים ומשחקים!)</span>
        </button>
      )}

      {/* UNMISSABLE ROBLOX / BRAWL STARS 3D BOSS ARENA HERO CTA (ALWAYS VISIBLE whenever onOpenArena exists!) */}
      {onOpenArena && (
        <div style={{ display: 'flex', gap: '0.4rem' }}>
          <button
            type="button"
            onClick={() => {
              unlockKidsAudio();
              playUiTapSound();
              onOpenArena('battle');
            }}
            style={{
              flex: 1.55,
              border: '1.5px solid rgba(254, 240, 138, 0.78)',
              borderBottom: '4px solid #991b1b',
              background: 'linear-gradient(90deg, #f59e0b 0%, #ef4444 52%, #7c3aed 100%)',
              color: '#ffffff',
              borderRadius: '14px',
              padding: '0.62rem 0.75rem',
              fontSize: '0.86rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.4rem',
              boxShadow: '0 6px 18px rgba(239, 68, 68, 0.42)',
              textShadow: '0 1px 2px rgba(0,0,0,0.35)',
            }}
          >
            <span>⚔️</span>
            <span>כניסה לזירת הקרב!</span>
          </button>
          {onOpenWordMatch && (
            <button
              type="button"
              onClick={() => {
                unlockKidsAudio();
                playUiTapSound();
                onOpenWordMatch();
              }}
              style={{
                flex: 1.15,
                border: '1.5px solid rgba(253, 186, 116, 0.85)',
                borderBottom: '4px solid #9a3412',
                background: 'linear-gradient(135deg, #f97316 0%, #dc2626 100%)',
                color: '#ffffff',
                borderRadius: '14px',
                padding: '0.62rem 0.55rem',
                fontSize: '0.8rem',
                fontWeight: 900,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.3rem',
                boxShadow: '0 6px 16px rgba(234, 88, 12, 0.38)',
                textShadow: '0 1px 2px rgba(0,0,0,0.35)',
              }}
            >
              <span>🐉</span>
              <span>חיבור מילים</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              unlockKidsAudio();
              playUiTapSound();
              onOpenArena('shop');
            }}
            style={{
              flex: 0.72,
              border: '1.5px solid rgba(250, 204, 21, 0.45)',
              borderBottom: '4px solid #1e293b',
              background: 'rgba(15,23,42,0.55)',
              color: '#fef08a',
              borderRadius: '14px',
              padding: '0.62rem 0.5rem',
              fontSize: '0.78rem',
              fontWeight: 900,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.28rem',
            }}
          >
            <span>🛍️</span>
            <span>סקינים</span>
          </button>
        </div>
      )}

      {/* Tap-to-Explain Kid-Friendly Badge Guide (works on Touch Mobile — zero mysterious icons!) */}
      {activeBadgeHelp && (
        <div
          onClick={() => setActiveBadgeHelp(null)}
          style={{
            background: 'rgba(15, 23, 42, 0.68)',
            border: '1px solid rgba(255,255,255,0.28)',
            borderRadius: '13px',
            padding: '0.58rem 0.78rem',
            fontSize: '0.76rem',
            lineHeight: 1.5,
            color: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            cursor: 'pointer',
          }}
        >
          <div>
            {activeBadgeHelp === 'freeze' && (
              <span>
                <strong>🧊 מגן רצף (יש לך {freezes}):</strong> אם תשכח להיכנס יום אחד — המגן שומר על הרצף שלך שלא יתאפס! מקבלים מגן נוסף כל 7 ימים ברצף.
              </span>
            )}
            {activeBadgeHelp === 'streak' && (() => {
              const nextMs = KIDS_STREAK_MILESTONES.find((m) => m.days > streak);
              return (
                <span>
                  <strong>🔥 רצף ימים ({streak}):</strong> בכל יום שאתה משלים משימה או אתגר, הרצף גדל!{' '}
                  {nextMs
                    ? `עוד ${nextMs.days - streak} ימים ליעד ${nextMs.days} ימים ← בונוס +${nextMs.bonusXp} ⭐!`
                    : 'הגעת לשיא האלופים 👑!'}
                </span>
              );
            })()}
            {activeBadgeHelp === 'xp' && (
              <span>
                <strong>⭐ הנקודות שלך ({xp} מתוך {goalXp}):</strong> צוברים נקודות ממשימות, שיעורי בית ואתגרי שאלות. ב־{goalXp} ⭐ זוכים ב־{rewardTitle}!
              </span>
            )}
          </div>
          <span style={{ opacity: 0.75, fontWeight: 900, flexShrink: 0 }}>✕</span>
        </div>
      )}

      {/* Clear Next Streak Milestone Reward Strip (Roblox / Duolingo style motivation!) */}
      {(() => {
        const nextMs = KIDS_STREAK_MILESTONES.find((m) => m.days > streak);
        if (!nextMs) return null;
        const daysNeeded = nextMs.days - streak;
        return (
          <div
            style={{
              background: 'rgba(255,255,255,0.1)',
              border: '1px solid rgba(255,255,255,0.18)',
              borderRadius: '11px',
              padding: '0.35rem 0.65rem',
              fontSize: '0.71rem',
              fontWeight: 800,
              color: '#fef9c3',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.4rem',
            }}
          >
            <span>
              🔥 עוד {daysNeeded === 1 ? 'יום אחד' : `${daysNeeded} ימים`} לרצף {nextMs.days} ימים
            </span>
            <span
              style={{
                background: 'rgba(250,204,21,0.24)',
                border: '1px solid rgba(250,204,21,0.45)',
                color: '#fef08a',
                padding: '1px 7px',
                borderRadius: '999px',
                fontSize: '0.68rem',
                fontWeight: 900,
                whiteSpace: 'nowrap',
              }}
            >
              🎁 +{nextMs.bonusXp} ⭐ בונוס
            </span>
          </div>
        );
      })()}

      {/* Inline Character & Neon Theme Customizer (IKEA Effect!) */}
      {showCustomizer && onUpdateStyle && (
        <div
          style={{
            background: 'rgba(15, 23, 42, 0.55)',
            border: '1px solid rgba(255,255,255,0.2)',
            borderRadius: '14px',
            padding: '0.55rem 0.65rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.3rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#e2e8f0' }}>בחר דמות:</span>
            <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
              {AVATAR_OPTIONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => onUpdateStyle({ avatarEmoji: em })}
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '9px',
                    border: avatar === em ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.2)',
                    background: avatar === em ? 'rgba(250,204,21,0.24)' : 'rgba(255,255,255,0.08)',
                    fontSize: '1rem',
                    cursor: 'pointer',
                  }}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.3rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#e2e8f0' }}>ערכת ניאון:</span>
            <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
              {(Object.keys(THEME_PALETTES) as KidsThemeId[]).map((tid) => (
                <button
                  key={tid}
                  type="button"
                  onClick={() => onUpdateStyle({ themeId: tid })}
                  style={{
                    padding: '3px 9px',
                    borderRadius: '999px',
                    border: themeId === tid ? '1.5px solid #facc15' : '1px solid rgba(255,255,255,0.22)',
                    background: THEME_PALETTES[tid].bg,
                    color: '#ffffff',
                    fontSize: '0.69rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {THEME_PALETTES[tid].label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Active 2x XP Power-Up Pill */}
      {progress?.activeDoubleXp && !reached && (
        <div
          style={{
            background: 'linear-gradient(90deg, rgba(250,204,21,0.28), rgba(249,115,22,0.28))',
            border: '1px solid rgba(250,204,21,0.65)',
            borderRadius: '10px',
            padding: '0.3rem 0.6rem',
            fontSize: '0.73rem',
            fontWeight: 900,
            color: '#fef08a',
            textAlign: 'center',
          }}
        >
          ⚡ כוח 2x XP פעיל! המשימה הבאה שתבצע שווה כפול נקודות!
        </div>
      )}

      {/* Row 2: Visual Fortnite/Roblox Battle Pass Track (25% -> 50% 💎 -> 75% -> 100% 🏆) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
        <div style={{ position: 'relative', height: '10px', borderRadius: '999px', background: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              borderRadius: '999px',
              background: reached ? 'linear-gradient(90deg, #fde047, #ffffff)' : theme.bar,
              transition: 'width 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.65rem', fontWeight: 800, color: 'rgba(255,255,255,0.75)', padding: '0 2px' }}>
          <span style={{ color: pct >= 0 ? '#ffffff' : undefined }}>0%</span>
          <span style={{ color: pct >= 25 ? '#93c5fd' : undefined }}>25%</span>
          <span style={{ color: pct >= 50 ? '#f472b6' : undefined }}>50% 💎</span>
          <span style={{ color: pct >= 75 ? '#c4b5fd' : undefined }}>75%</span>
          <span style={{ color: pct >= 100 ? '#fde047' : undefined }}>100% 🏆</span>
        </div>
      </div>

      {/* Row 3: Interactive Mystery Chests, 3-Key Vault & Overdrive Celebration */}
      {reached && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          {finishedEarly && (
            <div
              style={{
                background: 'rgba(250, 204, 21, 0.2)',
                border: '1px solid rgba(250, 204, 21, 0.55)',
                borderRadius: '10px',
                padding: '0.32rem 0.6rem',
                fontSize: '0.72rem',
                fontWeight: 900,
                color: '#fef08a',
                textAlign: 'center',
              }}
            >
              ⚡ שובר שיאים — הקדמת את הזמן!{' '}
              {overdriveBonusXp > 0
                ? `🔥 בונוס Overdrive: +${overdriveBonusXp} ⭐ שיעברו לסבב הבא!`
                : 'כל נקודה נוספת שתצבור תעבור כבונוס לסבב הבא!'}
            </div>
          )}
          {onOpenCelebration && (
            <button
              type="button"
              onClick={onOpenCelebration}
              style={{
                padding: '0.56rem 0.85rem',
                borderRadius: '13px',
                border: 'none',
                background: 'linear-gradient(90deg, #facc15 0%, #f59e0b 100%)',
                color: '#0f172a',
                fontWeight: 900,
                fontSize: '0.84rem',
                cursor: 'pointer',
                animation: 'chestPulseBtn 1.6s ease-in-out infinite',
              }}
            >
              🎉 פתח את הגביע וקרא להורה לממש את הפרס!
            </button>
          )}
        </div>
      )}

      {/* Golden Keys 3/3 Treasure Vault Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.45rem',
          background: 'rgba(15, 23, 42, 0.34)',
          border: `1px solid ${canOpenKeyVault ? 'rgba(250,204,21,0.75)' : 'rgba(255,255,255,0.16)'}`,
          borderRadius: '11px',
          padding: '0.38rem 0.65rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.74rem', fontWeight: 800 }}>
          <span>{[0, 1, 2].map((idx) => (idx < goldenKeys ? '🔑' : '🔒')).join(' ')}</span>
          <span style={{ color: '#e2e8f0' }}>
            {canOpenKeyVault ? 'תיבת האוצר מוכנה!' : `מפתחות לאוצר (${Math.min(3, goldenKeys)}/3)`}
          </span>
        </div>
        {canOpenKeyVault && onOpenChest && (
          <button
            type="button"
            onClick={() => onOpenChest('key_vault')}
            style={{
              border: 'none',
              background: 'linear-gradient(90deg, #f59e0b, #fde047)',
              color: '#0f172a',
              borderRadius: '999px',
              padding: '0.26rem 0.7rem',
              fontSize: '0.73rem',
              fontWeight: 900,
              cursor: 'pointer',
              animation: 'chestPulseBtn 1.4s ease-in-out infinite',
            }}
          >
            🧰 פתח אוצר!
          </button>
        )}
      </div>

      {/* Prominent Unmissable Daily Brain Quest + Study Track Bar (never squeezed off-screen!) */}
      {onOpenStudy && layer.kidsStudyEnabled !== false && (() => {
        const doneToday = progress?.lastStudyDate === todayIso;
        const bossAvailable = progress?.lastBossWeekKey !== getStudyWeekKey();
        const qCount = layer.kidsStudyQuestionCount === 5 ? 5 : 3;
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
            <button
              type="button"
              onClick={() => onOpenStudy('daily')}
              style={{
                width: '100%',
                border: doneToday ? '1px solid rgba(255,255,255,0.32)' : 'none',
                background: doneToday
                  ? 'rgba(255,255,255,0.15)'
                  : 'linear-gradient(90deg, #10b981 0%, #06b6d4 100%)',
                color: '#ffffff',
                borderRadius: '13px',
                padding: '0.56rem 0.85rem',
                fontSize: '0.84rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.45rem',
                boxShadow: doneToday ? 'none' : '0 4px 14px rgba(16,185,129,0.35)',
              }}
            >
              <span>🧠</span>
              <span>
                {doneToday
                  ? 'אימון שאלות נוסף (צבור עוד ⭐ בונוס!)'
                  : `אתגר השאלות היומי — ${qCount} שאלות (+${qCount * 5} ⭐)`}
              </span>
            </button>
            {(bossAvailable || onOpenCurriculum) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.38rem', flexWrap: 'wrap' }}>
                {bossAvailable && (
                  <button
                    type="button"
                    onClick={() => onOpenStudy('weekly_boss')}
                    style={{
                      flex: 1,
                      minWidth: '120px',
                      border: '1px solid rgba(250,204,21,0.7)',
                      background: 'linear-gradient(90deg, #7c3aed, #ec4899)',
                      color: '#ffffff',
                      borderRadius: '11px',
                      padding: '0.38rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    🏆 אתגר השבוע (+30 ⭐)
                  </button>
                )}
                {onOpenCurriculum && (
                  <button
                    type="button"
                    onClick={onOpenCurriculum}
                    style={{
                      flex: 1,
                      minWidth: '120px',
                      border: '1px solid rgba(255,255,255,0.32)',
                      background: 'rgba(255,255,255,0.16)',
                      color: '#ffffff',
                      borderRadius: '11px',
                      padding: '0.38rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    📚 מסלול למידה
                  </button>
                )}
                {onOpenSpelling && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockKidsAudio();
                      playUiTapSound();
                      onOpenSpelling();
                    }}
                    style={{
                      flex: 1,
                      minWidth: '105px',
                      border: '1px solid rgba(147, 197, 253, 0.65)',
                      background: 'linear-gradient(135deg, rgba(59,130,246,0.35), rgba(99,102,241,0.35))',
                      color: '#ffffff',
                      borderRadius: '11px',
                      padding: '0.38rem 0.6rem',
                      fontSize: '0.74rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    🔤 הכתבה
                  </button>
                )}
                {onOpenAdventure && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockKidsAudio();
                      playUiTapSound();
                      onOpenAdventure();
                    }}
                    style={{
                      flex: 1,
                      minWidth: '132px',
                      border: '1px solid rgba(52, 211, 153, 0.85)',
                      borderBottom: '3px solid #047857',
                      background: 'linear-gradient(135deg, #10b981, #0284c7)',
                      color: '#ffffff',
                      borderRadius: '11px',
                      padding: '0.38rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      boxShadow: '0 4px 12px rgba(16, 185, 129, 0.35)',
                    }}
                  >
                    🌍 עולם ההרפתקאות 🚙🚁
                  </button>
                )}
                {onOpenDuel && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockKidsAudio();
                      playUiTapSound();
                      onOpenDuel();
                    }}
                    style={{
                      flex: 1,
                      minWidth: '125px',
                      border: '1px solid rgba(251, 146, 60, 0.85)',
                      borderBottom: '3px solid #9a3412',
                      background: 'linear-gradient(135deg, #f97316, #dc2626)',
                      color: '#ffffff',
                      borderRadius: '11px',
                      padding: '0.38rem 0.6rem',
                      fontSize: '0.74rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      boxShadow: '0 4px 12px rgba(234, 88, 12, 0.35)',
                    }}
                  >
                    ⚔️ אתגר הורה / חבר
                  </button>
                )}
                {onOpenLeaderboard && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockKidsAudio();
                      playUiTapSound();
                      onOpenLeaderboard();
                    }}
                    style={{
                      flex: 1,
                      minWidth: '115px',
                      border: '1px solid rgba(250, 204, 21, 0.7)',
                      background: 'linear-gradient(135deg, rgba(245,158,11,0.34), rgba(234,88,12,0.3))',
                      color: '#fef08a',
                      borderRadius: '11px',
                      padding: '0.38rem 0.6rem',
                      fontSize: '0.74rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    🏆 טופ 10 ארצי
                  </button>
                )}
                {onOpenVocabBank && (
                  <button
                    type="button"
                    onClick={onOpenVocabBank}
                    style={{
                      flex: 1,
                      minWidth: '120px',
                      border: '1px solid rgba(253, 224, 71, 0.55)',
                      background: 'rgba(250, 204, 21, 0.2)',
                      color: '#fef08a',
                      borderRadius: '11px',
                      padding: '0.38rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    📖 מאגר מילים ({(layer.kidsCustomVocab || []).length})
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {!reached && (canOpenDailyChest || canOpenMidwayChest) ? (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {canOpenMidwayChest && onOpenChest && (
            <button
              type="button"
              onClick={() => onOpenChest('midway')}
              style={{
                flex: 1,
                padding: '0.52rem 0.75rem',
                borderRadius: '12px',
                border: '1px solid #f472b6',
                background: 'linear-gradient(90deg, #9333ea 0%, #db2777 100%)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.78rem',
                cursor: 'pointer',
                animation: 'chestPulseBtn 1.5s ease-in-out infinite',
              }}
            >
              💎 פתח תיבת אמצע דרך (50%)!
            </button>
          )}
          {canOpenDailyChest && onOpenChest && (
            <button
              type="button"
              onClick={() => onOpenChest('daily')}
              style={{
                flex: 1,
                padding: '0.52rem 0.75rem',
                borderRadius: '12px',
                border: '1px solid #fde047',
                background: 'linear-gradient(90deg, #eab308 0%, #f59e0b 100%)',
                color: '#0f172a',
                fontWeight: 900,
                fontSize: '0.79rem',
                cursor: 'pointer',
                animation: 'chestPulseBtn 1.7s ease-in-out infinite',
              }}
            >
              🎁 פתח תיבת הפתעות יומית!
            </button>
          )}
        </div>
      ) : null}

      {/* Row 4: Smart Pacing / Daily Quest + Pending Approval + Collector Badges */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
        {questLine && (
          <div style={{ fontSize: '0.71rem', fontWeight: 700, color: 'rgba(255,255,255,0.9)' }}>
            {questLine}
          </div>
        )}
        {pendingApprovalXp > 0 && (
          <span
            style={{
              fontSize: '0.68rem',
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

      {Array.isArray(progress?.badges) && progress.badges.length > 0 && (
        <div style={{ display: 'flex', gap: '0.28rem', flexWrap: 'wrap', paddingTop: '2px' }}>
          {progress.badges.slice(0, 4).map((b) => (
            <span
              key={b}
              style={{
                fontSize: '0.65rem',
                fontWeight: 800,
                background: 'rgba(255,255,255,0.12)',
                border: '1px solid rgba(255,255,255,0.2)',
                padding: '1px 7px',
                borderRadius: '999px',
                color: '#e0e7ff',
              }}
            >
              {b}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
