'use client';

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import type { CalendarEventItem } from '@/types/calendar';
import {
  computeEventKidsXp,
  KidsLayerProgress,
  StandaloneCalendarLayer,
} from '@/services/calendarLayerService';
import { HEBREW_MONTHS, parseYMD } from '@/utils/calendarCustodyEngine';
import { CalendarKidParentReportTab } from './CalendarKidParentReportTab';

interface CalendarKidProfileModalProps {
  layer: StandaloneCalendarLayer;
  kidUserId: string;
  kidName: string;
  events: CalendarEventItem[];
  todayIso: string;
  isParent: boolean;
  onApproveEvent?: (ev: CalendarEventItem, xpVal: number) => void;
  onResetRound?: () => void;
  onRenameKid?: (newName: string) => Promise<void>;
  onOpenCurriculum?: () => void;
  onClose: () => void;
}

const HEBREW_SHORT_DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

function shiftDateIso(baseIso: string, deltaDays: number): string {
  const dt = parseYMD(baseIso);
  dt.setDate(dt.getDate() + deltaDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortDate(ymd: string): string {
  try {
    const dt = parseYMD(ymd);
    return `${dt.getDate()} ב${HEBREW_MONTHS[dt.getMonth()]}`;
  } catch {
    return ymd;
  }
}

/**
 * Apple HIG "Kid Profile & Progress" Screen — Strictly 3 Clean Cards (Rule 6, 8, 13):
 * 1. Hero Card (Fitness Ring: Today + Next Reward Goal)
 * 2. Historical Trend (Apple Screen Time Bar Chart: Week | Month + 1 human insight sentence)
 * 3. Filtered History Feed (All | Completed | Pending | Missed — shows the "Why" behind the numbers)
 */
export const CalendarKidProfileModal: React.FC<CalendarKidProfileModalProps> = ({
  layer,
  kidUserId,
  kidName,
  events,
  todayIso,
  isParent,
  onApproveEvent,
  onResetRound,
  onRenameKid,
  onOpenCurriculum,
  onClose,
}) => {
  useHardwareBack(true, onClose, 'calendar_kid_profile_modal');

  const [activeTab, setActiveTab] = useState<'overview' | 'parent_report'>('overview');
  const [rangeMode, setRangeMode] = useState<'week' | 'month'>('week');
  const [feedFilter, setFeedFilter] = useState<'all' | 'completed' | 'pending' | 'missed'>('all');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(kidName);

  const progress: KidsLayerProgress = layer.kidsProgressByUser?.[kidUserId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
    goldenKeys: 0,
  };

  const override = layer.kidsOverridesByUser?.[kidUserId];
  const goalXp = Math.max(20, Number(override?.goalXp || layer.kidsRewardGoalXp || 200));
  const rewardTitle = (override?.rewardTitle || layer.kidsRewardTitle || 'פרס מיוחד 🏆').trim();
  const xp = Math.max(0, Number(progress.xp || 0));
  const pct = Math.min(100, Math.round((xp / goalXp) * 100));
  const reached = xp >= goalXp;
  const avatar = progress.avatarEmoji || '🥷';
  const streak = Math.max(0, Number(progress.streakDays || 0));
  const goldenKeys = Math.max(0, Number(progress.goldenKeys || 0));

  // Filter active non-deleted events for this layer (optionally matched to kid when multiple kids exist)
  const activeEvents = useMemo(() => {
    const clean = events.filter((e) => e && !e.deletedAt && computeEventKidsXp(e) > 0);
    return clean.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [events]);

  // Card 1: Today's tasks summary
  const todayStats = useMemo(() => {
    const todays = activeEvents.filter((e) => e.date === todayIso);
    const doneToday = todays.filter((e) => e.completed || e.kidsCompletionStatus === 'approved').length;
    return { total: todays.length, done: doneToday };
  }, [activeEvents, todayIso]);

  // Card 2: Bar Chart buckets (7 days for Week, 4 weeks for Month) + Human Insight (Includes Tasks + Chests + Study + Bonus XP!)
  const xpHistoryEntries = useMemo(
    () => (Array.isArray(progress.xpHistory) ? progress.xpHistory : []),
    [progress.xpHistory]
  );

  const trendData = useMemo(() => {
    const getEventEarnedXp = (e: CalendarEventItem) =>
      e.completed || e.kidsCompletionStatus === 'approved'
        ? typeof e.kidsXpAwarded === 'number' && e.kidsXpAwarded > 0
          ? e.kidsXpAwarded
          : computeEventKidsXp(e)
        : 0;

    const getDayTotalXp = (iso: string) => {
      const fromTasks = activeEvents
        .filter((e) => e.date === iso)
        .reduce((sum, e) => sum + getEventEarnedXp(e), 0);
      const fromExtras = xpHistoryEntries
        .filter((h) => h.date === iso)
        .reduce((sum, h) => sum + (h.delta || 0), 0);
      return fromTasks + fromExtras;
    };

    if (rangeMode === 'week') {
      const days: Array<{ label: string; iso: string; xp: number; isToday: boolean }> = [];
      let thisWeekTotal = 0;
      let prevWeekTotal = 0;

      for (let i = 6; i >= 0; i--) {
        const iso = shiftDateIso(todayIso, -i);
        const dt = parseYMD(iso);
        const dayXp = getDayTotalXp(iso);
        thisWeekTotal += dayXp;
        days.push({
          label: HEBREW_SHORT_DAYS[dt.getDay()],
          iso,
          xp: dayXp,
          isToday: iso === todayIso,
        });
      }
      for (let i = 13; i >= 7; i--) {
        const iso = shiftDateIso(todayIso, -i);
        prevWeekTotal += getDayTotalXp(iso);
      }

      const maxVal = Math.max(20, ...days.map((d) => d.xp));
      let insight = '';
      if (prevWeekTotal > 0 && thisWeekTotal > prevWeekTotal) {
        const upPct = Math.round(((thisWeekTotal - prevWeekTotal) / prevWeekTotal) * 100);
        insight = `עלייה של ${upPct}% לעומת השבוע שעבר — קצב מצוין!`;
      } else if (streak >= 2) {
        insight = `רצף התמדה של ${streak} ימים רצופים • ${thisWeekTotal} נק׳ השבוע.`;
      } else if (thisWeekTotal > 0) {
        insight = `נצבר ${thisWeekTotal} נק׳ ב-7 הימים האחרונים — עוד ${Math.max(0, goalXp - xp)} נק׳ ליעד.`;
      } else {
        insight = 'עדיין לא נרשמו השלמות השבוע — משימה אחת היום תתחיל רצף חדש!';
      }

      return { buckets: days, maxVal, insight };
    }

    // Month (last 4 weeks)
    const weeks: Array<{ label: string; iso: string; xp: number; isToday: boolean }> = [];
    for (let w = 3; w >= 0; w--) {
      const endIso = shiftDateIso(todayIso, -w * 7);
      const startIso = shiftDateIso(todayIso, -w * 7 - 6);
      const wTaskXp = activeEvents
        .filter((e) => e.date >= startIso && e.date <= endIso)
        .reduce((sum, e) => sum + getEventEarnedXp(e), 0);
      const wExtraXp = xpHistoryEntries
        .filter((h) => h.date >= startIso && h.date <= endIso)
        .reduce((sum, h) => sum + (h.delta || 0), 0);
      weeks.push({
        label: w === 0 ? 'השבוע' : `לפני ${w} ש׳`,
        iso: endIso,
        xp: wTaskXp + wExtraXp,
        isToday: w === 0,
      });
    }
    const maxVal = Math.max(30, ...weeks.map((b) => b.xp));
    const totalMonth = weeks.reduce((s, b) => s + b.xp, 0);
    const insight =
      totalMonth > 0
        ? `סה״כ ${totalMonth} נק׳ ב-4 השבועות האחרונים (${progress.completedCount || 0} משימות שהושלמו).`
        : 'נתוני החודש יתמלאו אוטומטית עם כל משימה שמאושרת.';
    return { buckets: weeks, maxVal, insight };
  }, [activeEvents, xpHistoryEntries, rangeMode, todayIso, streak, goalXp, xp, progress.completedCount]);

  // Card 3: Filtered History Feed
  const filteredFeed = useMemo(() => {
    return activeEvents
      .filter((e) => {
        const isDone = Boolean(e.completed && e.kidsCompletionStatus !== 'pending_parent') || e.kidsCompletionStatus === 'approved';
        const isPending = e.kidsCompletionStatus === 'pending_parent';
        const isMissed = !isDone && !isPending && e.date < todayIso;
        if (feedFilter === 'completed') return isDone;
        if (feedFilter === 'pending') return isPending;
        if (feedFilter === 'missed') return isMissed;
        return e.date <= todayIso || isDone || isPending;
      })
      .slice(0, 25);
  }, [activeEvents, feedFilter, todayIso]);

  if (typeof document === 'undefined') return null;

  // SVG Ring math
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (pct / 100) * circumference;

  return createPortal(
    <div
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000020,
        background: 'rgba(15, 23, 42, 0.5)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '540px',
          height: '92dvh',
          maxHeight: '92dvh',
          background: '#F2F2F7',
          borderTopLeftRadius: '24px',
          borderTopRightRadius: '24px',
          boxShadow: '0 -12px 44px rgba(15, 23, 42, 0.28)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* iOS Grabber Handle */}
        <div style={{ background: '#ffffff', display: 'flex', justifyContent: 'center', paddingTop: '8px' }}>
          <div style={{ width: '36px', height: '4px', borderRadius: '999px', background: '#D1D1D6' }} />
        </div>

        {/* Sticky Apple Navigation Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.55rem 1rem 0.78rem',
            background: '#ffffff',
            borderBottom: '0.5px solid #E5E5EA',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '11px',
                background: '#F2F2F7',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.2rem',
              }}
            >
              {avatar}
            </span>
            <div>
              {editingName && isParent && onRenameKid ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    autoFocus
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter' && nameDraft.trim()) {
                        await onRenameKid(nameDraft.trim());
                        setEditingName(false);
                      }
                    }}
                    style={{
                      width: '125px',
                      padding: '0.22rem 0.45rem',
                      borderRadius: '8px',
                      border: '1.5px solid #007AFF',
                      fontSize: '0.84rem',
                      fontWeight: 800,
                    }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (nameDraft.trim()) {
                        await onRenameKid(nameDraft.trim());
                      }
                      setEditingName(false);
                    }}
                    style={{ border: 'none', background: '#007AFF', color: '#ffffff', borderRadius: '8px', padding: '0.24rem 0.55rem', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    שמור
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.96rem', fontWeight: 900, color: '#1c1c1e' }}>
                  <span>{kidName} • פרופיל והתקדמות</span>
                  {isParent && onRenameKid && (
                    <button
                      type="button"
                      onClick={() => {
                        setNameDraft(kidName);
                        setEditingName(true);
                      }}
                      title="שנה שם הילד בשכבה"
                      style={{ border: 'none', background: '#F2F2F7', color: '#007AFF', borderRadius: '6px', padding: '1px 5px', fontSize: '0.7rem', cursor: 'pointer' }}
                    >
                      ✏️
                    </button>
                  )}
                </div>
              )}
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#8e8e93' }}>
                {layer.icon} {layer.title}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: '#E5E5EA',
              color: '#1c1c1e',
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              fontSize: '0.85rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* Parent-Only iOS Segmented Tab Switcher: Overview | Parent Report */}
        {isParent && (
          <div
            style={{
              background: '#ffffff',
              padding: '0 1rem 0.65rem',
              borderBottom: '0.5px solid #E5E5EA',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                background: '#E5E5EA',
                padding: '2px',
                borderRadius: '10px',
                gap: '2px',
              }}
            >
              {([
                { id: 'overview', label: '🎯 סקירה ויעדים' },
                { id: 'parent_report', label: '📊 דוח להורה' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  style={{
                    border: 'none',
                    background: activeTab === tab.id ? '#ffffff' : 'transparent',
                    color: activeTab === tab.id ? '#1c1c1e' : '#64748b',
                    borderRadius: '8px',
                    padding: '0.38rem 0.5rem',
                    fontSize: '0.78rem',
                    fontWeight: activeTab === tab.id ? 900 : 700,
                    cursor: 'pointer',
                    boxShadow: activeTab === tab.id ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Body Container */}
        <div
          style={{
            padding: '0.9rem 1rem max(1.4rem, env(safe-area-inset-bottom))',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem',
          }}
        >
          {isParent && activeTab === 'parent_report' ? (
            <CalendarKidParentReportTab
              kidUserId={kidUserId}
              kidName={kidName}
              progress={progress}
              onOpenCurriculum={onOpenCurriculum}
            />
          ) : (
            <>
          {/* CARD 1: HERO CARD ("היום / היעד הבא") */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '18px',
              padding: '1rem',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.9rem' }}>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#8e8e93' }}>
                  היעד הנוכחי לפרס
                </span>
                <div style={{ fontSize: '1rem', fontWeight: 900, color: '#1c1c1e', lineHeight: 1.25 }}>
                  {rewardTitle}
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 800, color: reached ? '#16a34a' : '#007AFF' }}>
                  <span dir="ltr" style={{ display: 'inline-block', unicodeBidi: 'isolate' }}>{xp} / {goalXp}</span> נקודות ({pct}%)
                </div>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
                  {(progress.challengesWon || 0) > 0 && (
                    <span style={{ fontSize: '0.71rem', fontWeight: 900, color: '#854d0e', background: '#fef08a', padding: '2px 8px', borderRadius: '999px' }}>
                      🏆 {progress.challengesWon} פרסים הושגו!
                    </span>
                  )}
                  <span style={{ fontSize: '0.71rem', fontWeight: 800, color: '#3c3c43', background: '#F2F2F7', padding: '2px 8px', borderRadius: '999px' }}>
                    היום: {todayStats.done} מתוך {todayStats.total}
                  </span>
                  <span style={{ fontSize: '0.71rem', fontWeight: 800, color: '#ea580c', background: '#fff7ed', padding: '2px 8px', borderRadius: '999px' }}>
                    🔥 {streak} ימים
                  </span>
                  <span style={{ fontSize: '0.71rem', fontWeight: 800, color: '#b45309', background: '#fefce8', padding: '2px 8px', borderRadius: '999px' }}>
                    🔑 {Math.min(3, goldenKeys)}/3
                  </span>
                  {(progress.studyTotalAnswered || 0) > 0 && (
                    <span style={{ fontSize: '0.71rem', fontWeight: 800, color: '#4338ca', background: '#eef2ff', padding: '2px 8px', borderRadius: '999px' }}>
                      🧠 דיוק {Math.round(((progress.studyTotalCorrect || 0) / Math.max(1, progress.studyTotalAnswered || 1)) * 100)}% • רמה {Math.max(1, Math.min(5, Number(progress.studySkillLevel || 2)))}/5
                    </span>
                  )}
                </div>
              </div>

              {/* Apple Fitness SVG Progress Ring */}
              <div style={{ position: 'relative', width: '92px', height: '92px', flexShrink: 0 }}>
                <svg width="92" height="92" viewBox="0 0 92 92" style={{ transform: 'rotate(-90deg)' }}>
                  <circle cx="46" cy="46" r={radius} fill="none" stroke="#E5E5EA" strokeWidth="9" />
                  <circle
                    cx="46"
                    cy="46"
                    r={radius}
                    fill="none"
                    stroke={reached ? '#34C759' : '#007AFF'}
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                  />
                </svg>
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    lineHeight: 1.1,
                  }}
                >
                  <span style={{ fontSize: '1.05rem', fontWeight: 900, color: '#1c1c1e' }}>{pct}%</span>
                  <span style={{ fontSize: '0.62rem', fontWeight: 700, color: '#8e8e93' }}>מהיעד</span>
                </div>
              </div>
            </div>

            {isParent && reached && onResetRound && (
              <button
                type="button"
                onClick={onResetRound}
                style={{
                  width: '100%',
                  padding: '0.58rem',
                  borderRadius: '12px',
                  border: 'none',
                  background: '#34C759',
                  color: '#ffffff',
                  fontSize: '0.82rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                ✓ הפרס מומש — התחל סבב אתגר חדש
              </button>
            )}
          </div>

          {/* CARD 2: HISTORICAL TREND (Apple Screen Time Style Bar Chart — Week | Month) */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '18px',
              padding: '1rem',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.86rem', fontWeight: 900, color: '#1c1c1e' }}>מגמת התקדמות</span>
              <div
                style={{
                  display: 'inline-grid',
                  gridTemplateColumns: '1fr 1fr',
                  background: '#E5E5EA',
                  padding: '2px',
                  borderRadius: '9px',
                  gap: '2px',
                }}
              >
                {(['week', 'month'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setRangeMode(m)}
                    style={{
                      border: 'none',
                      background: rangeMode === m ? '#ffffff' : 'transparent',
                      color: rangeMode === m ? '#1c1c1e' : '#64748b',
                      borderRadius: '7px',
                      padding: '0.24rem 0.7rem',
                      fontSize: '0.72rem',
                      fontWeight: rangeMode === m ? 900 : 700,
                      cursor: 'pointer',
                      boxShadow: rangeMode === m ? '0 1px 2px rgba(0,0,0,0.12)' : 'none',
                    }}
                  >
                    {m === 'week' ? 'שבוע' : 'חודש'}
                  </button>
                ))}
              </div>
            </div>

            {/* One Crisp Human Insight Sentence */}
            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#3c3c43', lineHeight: 1.35 }}>
              {trendData.insight}
            </div>

            {/* Vertical Bar Chart */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${trendData.buckets.length}, 1fr)`,
                gap: '0.4rem',
                alignItems: 'end',
                height: '112px',
                paddingTop: '14px',
              }}
            >
              {trendData.buckets.map((b) => {
                const barPct = Math.max(b.xp > 0 ? 12 : 4, Math.round((b.xp / trendData.maxVal) * 100));
                return (
                  <div
                    key={b.iso}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '4px',
                      height: '100%',
                      justifyContent: 'flex-end',
                    }}
                  >
                    {b.xp > 0 && (
                      <span style={{ fontSize: '0.62rem', fontWeight: 800, color: b.isToday ? '#007AFF' : '#8e8e93' }}>
                        {b.xp}
                      </span>
                    )}
                    <div
                      style={{
                        width: '100%',
                        maxWidth: '28px',
                        height: `${barPct}%`,
                        borderRadius: '6px 6px 3px 3px',
                        background: b.xp > 0 ? (b.isToday ? '#007AFF' : '#60a5fa') : '#E5E5EA',
                        transition: 'height 0.35s ease',
                      }}
                    />
                    <span style={{ fontSize: '0.67rem', fontWeight: b.isToday ? 900 : 700, color: b.isToday ? '#007AFF' : '#8e8e93' }}>
                      {b.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* CARD 3: FILTERED HISTORY FEED (Shows the "Why" behind the numbers) */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '18px',
              padding: '1rem',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.86rem', fontWeight: 900, color: '#1c1c1e' }}>היסטוריית משימות</span>
              <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                {([
                  { id: 'all', label: 'הכל' },
                  { id: 'completed', label: 'הושלמו' },
                  { id: 'pending', label: 'ממתינים' },
                  { id: 'missed', label: 'פוספסו' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFeedFilter(tab.id)}
                    style={{
                      border: 'none',
                      background: feedFilter === tab.id ? '#007AFF' : '#F2F2F7',
                      color: feedFilter === tab.id ? '#ffffff' : '#3c3c43',
                      borderRadius: '999px',
                      padding: '0.24rem 0.6rem',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredFeed.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '1rem 0.5rem', fontSize: '0.78rem', color: '#8e8e93', fontWeight: 700 }}>
                אין פריטים להצגה בסינון זה.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {(feedFilter === 'all' || feedFilter === 'completed') &&
                  xpHistoryEntries.slice(0, 12).map((h) => (
                    <div
                      key={h.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        padding: '0.55rem 0',
                        borderBottom: '0.5px solid #E5E5EA',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#1c1c1e', lineHeight: 1.3 }}>
                          {h.label}
                        </div>
                        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#8e8e93' }}>
                          {formatShortDate(h.date)}
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 900,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          background: '#ede9fe',
                          color: '#5b21b6',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        ✓ +{h.delta} ⭐
                      </span>
                    </div>
                  ))}
                {filteredFeed.map((ev, idx) => {
                  const isDone = Boolean(ev.completed && ev.kidsCompletionStatus !== 'pending_parent') || ev.kidsCompletionStatus === 'approved';
                  const isPending = ev.kidsCompletionStatus === 'pending_parent';
                  const pts =
                    typeof ev.kidsXpAwarded === 'number' && ev.kidsXpAwarded > 0
                      ? ev.kidsXpAwarded
                      : computeEventKidsXp(ev);

                  return (
                    <div
                      key={ev.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        padding: '0.58rem 0',
                        borderTop: idx > 0 ? '0.5px solid #E5E5EA' : 'none',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#1c1c1e', lineHeight: 1.3 }}>
                          {ev.title}
                        </div>
                        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#8e8e93' }}>
                          {formatShortDate(ev.date)}{ev.time ? ` • ${ev.time}` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                        {isPending && isParent && onApproveEvent ? (
                          <button
                            type="button"
                            onClick={() => onApproveEvent(ev, computeEventKidsXp(ev))}
                            style={{
                              border: 'none',
                              background: '#34C759',
                              color: '#ffffff',
                              borderRadius: '999px',
                              padding: '0.26rem 0.65rem',
                              fontSize: '0.7rem',
                              fontWeight: 900,
                              cursor: 'pointer',
                            }}
                          >
                            ✓ אשר (+{computeEventKidsXp(ev)} ⭐)
                          </button>
                        ) : (
                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              padding: '2px 8px',
                              borderRadius: '999px',
                              background: isDone ? '#dcfce7' : isPending ? '#fef3c7' : '#F2F2F7',
                              color: isDone ? '#15803d' : isPending ? '#b45309' : '#8e8e93',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {isDone
                              ? `✓ +${pts} ⭐${ev.kidsUsedDoubleXp ? ' 2x' : ''}`
                              : isPending
                                ? `⏳ ממתין (+${pts})`
                                : 'לא בוצע'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
