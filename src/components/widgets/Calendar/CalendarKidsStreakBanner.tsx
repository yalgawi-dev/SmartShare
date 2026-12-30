'use client';

import React, { useState } from 'react';
import {
  type KidsLayerProgress,
  type KidsThemeId,
  type StandaloneCalendarLayer,
} from '@/services/calendarLayerService';
import type { CalendarEventItem } from '@/types/calendar';
import { formatHebrewDate } from '@/utils/bookingSlots';
import { isKidsSoundMuted, playUiTapSound, setKidsSoundMuted, unlockKidsAudio } from '@/utils/kidsSoundEngine';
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
  onOpenVocabBank?: () => void;
  onUpdateStyle?: (style: { avatarEmoji?: string; themeId?: KidsThemeId }) => void;
}

const THEME_PALETTES: Record<KidsThemeId, { label: string; bg: string; bar: string; border: string; glow: string }> = {
  galaxy: {
    label: 'גלקסיה',
    bg: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 55%, #4c1d95 100%)',
    bar: 'linear-gradient(90deg, #38bdf8, #a78bfa, #f472b6)',
    border: 'rgba(167, 139, 250, 0.45)',
    glow: 'rgba(76, 29, 149, 0.28)',
  },
  cyber: {
    label: 'סייבר',
    bg: 'linear-gradient(135deg, #0c192c 0%, #0f3460 55%, #0284c7 100%)',
    bar: 'linear-gradient(90deg, #22d3ee, #38bdf8, #818cf8)',
    border: 'rgba(56, 189, 248, 0.5)',
    glow: 'rgba(2, 132, 199, 0.28)',
  },
  matrix: {
    label: 'מטריקס',
    bg: 'linear-gradient(135deg, #052e16 0%, #065f46 55%, #047857 100%)',
    bar: 'linear-gradient(90deg, #4ade80, #2dd4bf, #facc15)',
    border: 'rgba(74, 222, 128, 0.45)',
    glow: 'rgba(5, 150, 105, 0.28)',
  },
  fire: {
    label: 'אש',
    bg: 'linear-gradient(135deg, #450a0a 0%, #9a3412 55%, #c2410c 100%)',
    bar: 'linear-gradient(90deg, #facc15, #fb923c, #f43f5e)',
    border: 'rgba(251, 146, 60, 0.5)',
    glow: 'rgba(194, 65, 12, 0.28)',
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
 * Lobby-First Roblox / Apple Kids Hero Card (Rules 3, 6, 8).
 * Replaces the legacy 12-button wall with ONE sleek compact card above the Calendar
 * that opens the full-screen 3D Roblox Stage & Lobby cleanly.
 */
export const CalendarKidsStreakBanner: React.FC<CalendarKidsStreakBannerProps> = ({
  layer,
  userId,
  progress,
  nextUpcomingEvent,
  todayIso,
  onOpenCelebration,
  onOpenChest,
  onOpenStudy,
  onOpenAdventure,
  onOpenStageHub,
  onUpdateStyle,
}) => {
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(() => isKidsSoundMuted());

  const override = layer.kidsOverridesByUser?.[userId];
  const goalXp = Math.max(20, Number(override?.goalXp || layer.kidsRewardGoalXp || 200));
  const xp = Math.max(0, Number(progress?.xp || 0));
  const streak = Math.max(0, Number(progress?.streakDays || 0));
  const goldenKeys = Math.max(0, Number(progress?.goldenKeys || 0));
  const pct = Math.min(100, Math.round((xp / goalXp) * 100));
  const reached = xp >= goalXp;
  const rewardTitle = (override?.rewardTitle || layer.kidsRewardTitle || '').trim() || 'פרס מיוחד 🏆';
  const equippedHero = getArenaHeroById(progress?.equippedHeroId);
  const arenaCoins = Math.max(0, Number(progress?.arenaCoins || 0));
  const themeId: KidsThemeId = progress?.themeId && THEME_PALETTES[progress.themeId] ? progress.themeId : 'galaxy';
  const theme = THEME_PALETTES[themeId];
  const { level, rank } = getKidLevel(xp);

  const dailyStudyDone = progress?.lastStudyDate === todayIso;
  const canOpenKeyVault = Boolean(onOpenChest && goldenKeys >= 3);
  const canOpenDailyChest = Boolean(onOpenChest && progress?.lastChestDate !== todayIso);

  let upcomingBadge = '';
  if (nextUpcomingEvent?.date) {
    const d = diffDays(todayIso, nextUpcomingEvent.date);
    if (d === 0) upcomingBadge = `היום: ${nextUpcomingEvent.title}`;
    else if (d === 1) upcomingBadge = `מחר: ${nextUpcomingEvent.title}`;
    else if (d > 1 && d <= 7) upcomingBadge = `${formatHebrewDate(nextUpcomingEvent.date)}: ${nextUpcomingEvent.title}`;
  }

  const handleOpenLobby = () => {
    unlockKidsAudio();
    playUiTapSound();
    if (onOpenStageHub) onOpenStageHub();
    else if (onOpenAdventure) onOpenAdventure();
  };

  return (
    <div
      dir="rtl"
      style={{
        margin: '0 0.5rem 0.6rem',
        padding: '0.8rem 0.9rem',
        borderRadius: '20px',
        background: reached ? 'linear-gradient(135deg, #065f46 0%, #059669 100%)' : theme.bg,
        border: `1.5px solid ${reached ? '#fde047' : theme.border}`,
        color: '#ffffff',
        boxShadow: `0 10px 26px ${reached ? 'rgba(5, 150, 105, 0.3)' : theme.glow}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.55rem',
      }}
    >
      {/* Row 1: Compact Hero Profile + Audio/Theme Controls */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.55rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1 }}>
          <button
            type="button"
            onClick={handleOpenLobby}
            title="הדמות שלי והלובי"
            style={{
              position: 'relative',
              width: '48px',
              height: '48px',
              flexShrink: 0,
              borderRadius: '14px',
              border: `2px solid ${equippedHero.accentColor}`,
              boxShadow: `0 0 14px ${equippedHero.glowColor}`,
              background: 'rgba(15,23,42,0.6)',
              cursor: 'pointer',
              padding: 0,
              overflow: 'hidden',
            }}
          >
            <img
              src={equippedHero.imageUrl}
              alt={equippedHero.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
            <span
              dir="ltr"
              style={{
                position: 'absolute',
                bottom: '1px',
                right: '2px',
                background: 'rgba(15,23,42,0.88)',
                color: '#fde047',
                fontSize: '0.58rem',
                fontWeight: 900,
                padding: '0 4px',
                borderRadius: '5px',
                lineHeight: 1.35,
              }}
            >
              LV.{level}
            </span>
          </button>

          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 900, fontSize: '0.94rem', lineHeight: 1.2 }}>{rank}</span>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  color: '#fde047',
                  background: 'rgba(250,204,21,0.14)',
                  border: '1px solid rgba(250,204,21,0.3)',
                  borderRadius: '999px',
                  padding: '0.08rem 0.45rem',
                  whiteSpace: 'nowrap',
                }}
              >
                🔥 {streak} ימים
              </span>
              <span
                dir="ltr"
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  color: '#fef08a',
                  background: 'rgba(245,158,11,0.18)',
                  border: '1px solid rgba(245,158,11,0.32)',
                  borderRadius: '999px',
                  padding: '0.08rem 0.45rem',
                  whiteSpace: 'nowrap',
                }}
              >
                🪙 {arenaCoins}
              </span>
            </div>
            <div
              style={{
                fontSize: '0.74rem',
                color: 'rgba(255,255,255,0.86)',
                fontWeight: 700,
                marginTop: '0.18rem',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={rewardTitle}
            >
              🏆 יעד: {rewardTitle}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
          {onUpdateStyle && (
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                setShowThemePicker((v) => !v);
              }}
              title="ערכת צבעים"
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '10px',
                border: '1px solid rgba(255,255,255,0.22)',
                background: 'rgba(255,255,255,0.1)',
                color: '#fff',
                cursor: 'pointer',
                fontSize: '0.9rem',
                display: 'flex',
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
              setKidsSoundMuted(next);
              setSoundMuted(next);
              if (!next) {
                unlockKidsAudio();
                playUiTapSound();
              }
            }}
            title={soundMuted ? 'הפעל צלילים' : 'השתק צלילים'}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.22)',
              background: 'rgba(255,255,255,0.1)',
              color: '#fff',
              cursor: 'pointer',
              fontSize: '0.9rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {soundMuted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>

      {/* Optional compact Theme Picker */}
      {showThemePicker && onUpdateStyle && (
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          {(Object.keys(THEME_PALETTES) as KidsThemeId[]).map((tid) => (
            <button
              key={tid}
              type="button"
              onClick={() => {
                playUiTapSound();
                onUpdateStyle({ themeId: tid });
                setShowThemePicker(false);
              }}
              style={{
                padding: '0.28rem 0.65rem',
                borderRadius: '999px',
                border: tid === themeId ? '2px solid #fde047' : '1px solid rgba(255,255,255,0.28)',
                background: THEME_PALETTES[tid].bg,
                color: '#fff',
                fontSize: '0.72rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {THEME_PALETTES[tid].label}
            </button>
          ))}
        </div>
      )}

      {/* Row 2: Slim Goal Progress Bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <div
          style={{
            flex: 1,
            height: '8px',
            borderRadius: '999px',
            background: 'rgba(15,23,42,0.45)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              borderRadius: '999px',
              background: reached ? 'linear-gradient(90deg, #fde047, #f59e0b)' : theme.bar,
              transition: 'width 0.35s ease',
            }}
          />
        </div>
        <span dir="ltr" style={{ fontSize: '0.72rem', fontWeight: 900, color: '#e2e8f0', whiteSpace: 'nowrap' }}>
          ⭐ {xp}/{goalXp} ({pct}%)
        </span>
      </div>

      {/* Row 3: THE SINGLE FRONT DOOR -> Full-Screen 3D Roblox Lobby + Optional 1 Contextual Quick Pill */}
      <div style={{ display: 'flex', alignItems: 'stretch', gap: '0.45rem' }}>
        <button
          type="button"
          onClick={handleOpenLobby}
          style={{
            flex: 1,
            minHeight: '46px',
            padding: '0.6rem 0.9rem',
            borderRadius: '14px',
            border: '1.5px solid rgba(125,211,252,0.75)',
            background: 'linear-gradient(135deg, #2563eb 0%, #7c3aed 55%, #06b6d4 100%)',
            color: '#ffffff',
            fontWeight: 900,
            fontSize: '0.94rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.45rem',
            boxShadow: '0 8px 20px rgba(37, 99, 235, 0.38)',
          }}
        >
          <span>🎮</span>
          <span>כנס ללובי והמשחקים</span>
        </button>

        {reached && onOpenCelebration ? (
          <button
            type="button"
            onClick={() => {
              unlockKidsAudio();
              playUiTapSound();
              onOpenCelebration();
            }}
            style={{
              padding: '0.55rem 0.85rem',
              borderRadius: '14px',
              border: '1.5px solid #fde047',
              background: 'linear-gradient(135deg, #f59e0b, #eab308)',
              color: '#0f172a',
              fontWeight: 900,
              fontSize: '0.82rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            🏆 פרס!
          </button>
        ) : canOpenKeyVault ? (
          <button
            type="button"
            onClick={() => {
              unlockKidsAudio();
              playUiTapSound();
              onOpenChest?.('key_vault');
            }}
            style={{
              padding: '0.55rem 0.85rem',
              borderRadius: '14px',
              border: '1.5px solid #fde047',
              background: 'linear-gradient(135deg, #eab308, #f97316)',
              color: '#0f172a',
              fontWeight: 900,
              fontSize: '0.82rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            🗝️ כספת!
          </button>
        ) : canOpenDailyChest ? (
          <button
            type="button"
            onClick={() => {
              unlockKidsAudio();
              playUiTapSound();
              onOpenChest?.('daily');
            }}
            style={{
              padding: '0.55rem 0.85rem',
              borderRadius: '14px',
              border: '1.5px solid #fde047',
              background: 'linear-gradient(135deg, #f59e0b, #ec4899)',
              color: '#ffffff',
              fontWeight: 900,
              fontSize: '0.82rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            🎁 תיבה!
          </button>
        ) : !dailyStudyDone && onOpenStudy ? (
          <button
            type="button"
            onClick={() => {
              unlockKidsAudio();
              playUiTapSound();
              onOpenStudy('daily');
            }}
            style={{
              padding: '0.55rem 0.82rem',
              borderRadius: '14px',
              border: '1.5px solid rgba(52,211,153,0.7)',
              background: 'linear-gradient(135deg, #059669, #10b981)',
              color: '#ffffff',
              fontWeight: 900,
              fontSize: '0.8rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            🧠 אתגר היום
          </button>
        ) : null}
      </div>

      {upcomingBadge && (
        <div
          style={{
            fontSize: '0.72rem',
            color: '#cbd5e1',
            fontWeight: 700,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          📅 {upcomingBadge}
        </div>
      )}
    </div>
  );
};
