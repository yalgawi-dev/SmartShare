'use client';

import React, { useMemo, useState } from 'react';
import type { CalendarEventItem } from '@/types/calendar';
import {
  computeEventKidsXp,
  type KidsLayerProgress,
  type StandaloneCalendarLayer,
} from '@/services/calendarLayerService';
import { HEBREW_MONTHS, parseYMD } from '@/utils/calendarCustodyEngine';
import { lookupEnglishWordHe } from '@/utils/kidsEnglishGlossary';
import { CalendarKidParentReportTab } from '../CalendarKidParentReportTab';
import { ParentLearningCurveCard } from './ParentLearningCurveCard';

/**
 * Distinguishes real child reward/study tasks from general family/medical calendar events
 * (doctor appointments, Bat Mitzvah, parents' day) so non-task events never show as "פוספסו".
 */
function isTrackableKidsTask(ev: CalendarEventItem): boolean {
  if (Number(ev.kidsXpValue || 0) > 10) return true;
  const title = String(ev.title || '');
  const isNonTaskEvent =
    /תור|רופא|אף אוזן|שיניים|קופת חולים|בדיקה רפואית|בת מצווה|בר מצווה|יום הולדת|יום הורים|אסיפת הורים|חתונה|חופשה|טיול משפחתי/i.test(
      title
    );
  if (isNonTaskEvent) return false;
  return (
    ev.category === 'task' ||
    ev.category === 'school' ||
    /מבחן|הכתבה|שיעור|משימה|מטלה|שיעורי בית|תרגול|חוג|למידה|לימוד|למד/i.test(title)
  );
}

export interface ParentHubKidEntry {
  layer: StandaloneCalendarLayer;
  uid: string;
  name: string;
  progress: KidsLayerProgress;
  goalXp: number;
  rewardTitle: string;
  xp: number;
  pct: number;
  pendingCount: number;
  weakWords: string[];
  masteredWords: string[];
}

interface ParentHubOverviewTabProps {
  kidEntries: ParentHubKidEntry[];
  selectedKidKey: string | null;
  onSelectKidKey: (key: string | null) => void;
  eventsByLayerId: Record<string, CalendarEventItem[]>;
  todayIso: string;
  onApproveEvent: (layer: StandaloneCalendarLayer, ev: CalendarEventItem, xpVal: number) => Promise<void>;
  onResetRound: (
    layer: StandaloneCalendarLayer,
    kidUid: string,
    kidName: string,
    nextReward?: { rewardTitle?: string; goalXp?: number }
  ) => Promise<void>;
  onRenameKid: (layer: StandaloneCalendarLayer, kidUid: string, newName: string) => Promise<void>;
  onBuildWeakWordsExam: (layer: StandaloneCalendarLayer, words: Array<{ en: string; he: string }>) => void;
  onOpenSettingsTab: () => void;
}

const HEBREW_SHORT_DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

function shiftDateIso(baseIso: string, deltaDays: number): string {
  const dt = parseYMD(baseIso);
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatShortDate(ymd: string): string {
  try {
    const dt = parseYMD(ymd);
    return `${dt.getDate()} ב${HEBREW_MONTHS[dt.getMonth()]}`;
  } catch {
    return ymd;
  }
}

export const ParentHubOverviewTab: React.FC<ParentHubOverviewTabProps> = ({
  kidEntries,
  selectedKidKey,
  onSelectKidKey,
  eventsByLayerId,
  todayIso,
  onApproveEvent,
  onResetRound,
  onRenameKid,
  onBuildWeakWordsExam,
  onOpenSettingsTab,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [detailSubTab, setDetailSubTab] = useState<'summary' | 'report'>('summary');
  const [analyticsChartTab, setAnalyticsChartTab] = useState<'accuracy' | 'xp'>('accuracy');
  const [rangeMode, setRangeMode] = useState<'week' | 'month'>('week');
  const [feedFilter, setFeedFilter] = useState<'all' | 'completed' | 'pending' | 'missed'>('all');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [showNextRoundSetup, setShowNextRoundSetup] = useState(false);
  const [nextRewardTitleDraft, setNextRewardTitleDraft] = useState('');
  const [nextGoalXpDraft, setNextGoalXpDraft] = useState('');
  const [submittingNextRound, setSubmittingNextRound] = useState(false);

  // Auto-select single child so 1-child families see instant data without an extra tap
  const effectiveKidKey =
    selectedKidKey || (kidEntries.length === 1 ? `${kidEntries[0].layer.id}:${kidEntries[0].uid}` : null);

  const activeKid = useMemo(
    () => kidEntries.find((k) => `${k.layer.id}:${k.uid}` === effectiveKidKey) || null,
    [kidEntries, effectiveKidKey]
  );

  // Filtered multi-child / classroom list
  const filteredKids = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return kidEntries;
    return kidEntries.filter(
      (k) =>
        k.name.toLowerCase().includes(q) ||
        (k.layer.title || '').toLowerCase().includes(q)
    );
  }, [kidEntries, searchQuery]);

  // Empty state: no kids joined yet
  if (kidEntries.length === 0) {
    return (
      <div
        style={{
          background: '#ffffff',
          borderRadius: '18px',
          padding: '1.5rem 1.1rem',
          textAlign: 'center',
          color: '#64748b',
          fontSize: '0.86rem',
          fontWeight: 700,
          boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
        }}
      >
        עדיין לא הצטרפו ילדים או תלמידים ליומן. ניתן להזמין אותם דרך לשונית ההגדרות.
      </div>
    );
  }

  // MULTI-CHILD / CLASSROOM OVERVIEW (2..30+ kids/students!)
  if (!activeKid) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
        {kidEntries.length >= 4 && (
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`🔍 חיפוש מתוך ${kidEntries.length} ילדים / תלמידים...`}
            style={{
              width: '100%',
              padding: '0.58rem 0.85rem',
              borderRadius: '12px',
              border: '1px solid #d1d5db',
              background: '#ffffff',
              fontSize: '0.84rem',
              fontWeight: 600,
              outline: 'none',
            }}
          />
        )}

        <div
          style={{
            background: '#ffffff',
            borderRadius: '18px',
            overflow: 'hidden',
            boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
          }}
        >
          {filteredKids.map((kid, idx) => {
            const key = `${kid.layer.id}:${kid.uid}`;
            const av = kid.progress.avatarEmoji || '🥷';
            const streak = Number(kid.progress.streakDays || 0);
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setDetailSubTab('summary');
                  onSelectKidKey(key);
                }}
                style={{
                  width: '100%',
                  textAlign: 'right',
                  padding: '0.78rem 0.9rem',
                  background: '#ffffff',
                  border: 'none',
                  borderBottom: idx < filteredKids.length - 1 ? '1px solid #f1f5f9' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.65rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '12px',
                      background: '#f1f5f9',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.25rem',
                      flexShrink: 0,
                    }}
                  >
                    {av}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>{kid.name}</span>
                      <span
                        style={{
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          color: '#6366f1',
                          background: '#eef2ff',
                          padding: '0.1rem 0.42rem',
                          borderRadius: '999px',
                        }}
                      >
                        {kid.layer.title}
                      </span>
                      {kid.pendingCount > 0 && (
                        <span
                          style={{
                            fontSize: '0.66rem',
                            fontWeight: 900,
                            color: '#ffffff',
                            background: '#ef4444',
                            padding: '0.08rem 0.4rem',
                            borderRadius: '999px',
                          }}
                        >
                          {kid.pendingCount} לאישור
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
                      <div
                        style={{
                          flex: 1,
                          maxWidth: '130px',
                          height: '6px',
                          borderRadius: '999px',
                          background: '#e2e8f0',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${Math.min(100, kid.pct)}%`,
                            height: '100%',
                            background: kid.pct >= 100 ? '#16a34a' : '#2563eb',
                            borderRadius: '999px',
                          }}
                        />
                      </div>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569' }}>
                        {kid.pct}%
                      </span>
                      {streak > 0 && (
                        <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#ea580c' }}>
                          🔥 {streak}
                        </span>
                      )}
                      {kid.weakWords.length > 0 && (
                        <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#dc2626' }}>
                          • {kid.weakWords.length} לחיזוק
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span style={{ color: '#94a3b8', fontSize: '1.1rem', fontWeight: 700, flexShrink: 0 }}>‹</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // SINGLE KID / STUDENT DRILL-DOWN VIEW
  const layerEvents = useMemo(
    () =>
      (eventsByLayerId[activeKid.layer.id] || [])
        .filter((e) => e && !e.deletedAt && computeEventKidsXp(e, activeKid.layer) > 0)
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [eventsByLayerId, activeKid.layer]
  );

  const todayTasks = useMemo(() => layerEvents.filter((e) => e.date === todayIso), [layerEvents, todayIso]);
  const todayDoneCount = todayTasks.filter(
    (e) => e.kidsCompletionStatus === 'approved' || e.completed
  ).length;

  // Weekly / Monthly Bar Chart aggregated from permanent dailyXpTotals + xpHistory + approved calendar tasks
  const dailyMap = useMemo(() => {
    const historySum: Record<string, number> = {};
    (activeKid.progress.xpHistory || []).forEach((entry) => {
      if (entry?.date && typeof entry.delta === 'number' && entry.delta > 0) {
        historySum[entry.date] = (historySum[entry.date] || 0) + entry.delta;
      }
    });
    const map: Record<string, number> = {};
    const permanentTotals = activeKid.progress.dailyXpTotals || {};
    const allDates = new Set<string>([...Object.keys(historySum), ...Object.keys(permanentTotals)]);
    allDates.forEach((iso) => {
      map[iso] = Math.max(Number(permanentTotals[iso] || 0), Number(historySum[iso] || 0));
    });
    layerEvents.forEach((ev) => {
      if (ev.date && (ev.kidsCompletionStatus === 'approved' || ev.completed)) {
        map[ev.date] = (map[ev.date] || 0) + computeEventKidsXp(ev, activeKid.layer);
      }
    });
    return map;
  }, [activeKid.progress.xpHistory, activeKid.progress.dailyXpTotals, activeKid.layer, layerEvents]);
  const chartDays = useMemo(() => {
    const count = rangeMode === 'week' ? 7 : 30;
    const arr: Array<{ iso: string; label: string; xp: number }> = [];
    for (let i = count - 1; i >= 0; i--) {
      const iso = shiftDateIso(todayIso, -i);
      const dt = parseYMD(iso);
      const label = rangeMode === 'week' ? HEBREW_SHORT_DAYS[dt.getDay()] : String(dt.getDate());
      arr.push({ iso, label, xp: Math.max(0, Number(dailyMap[iso] || 0)) });
    }
    return arr;
  }, [dailyMap, rangeMode, todayIso]);

  const maxChartXp = Math.max(10, ...chartDays.map((d) => d.xp));

  // Apple-grade human trend headline (NEVER shows absurd 18137%!)
  const trendInsight = useMemo(() => {
    let thisWeek = 0;
    let prevWeek = 0;
    for (let i = 0; i < 7; i++) {
      thisWeek += Math.max(0, Number(dailyMap[shiftDateIso(todayIso, -i)] || 0));
      prevWeek += Math.max(0, Number(dailyMap[shiftDateIso(todayIso, -(i + 7))] || 0));
    }
    if (thisWeek === 0 && prevWeek === 0) {
      return activeKid.progress.streakDays
        ? `רצף פעיל של ${activeKid.progress.streakDays} ימים`
        : 'עדיין לא נצברו נקודות השבוע';
    }
    if (prevWeek < 50) {
      return `שיא שבועי חדש — ${thisWeek.toLocaleString('he-IL')} נק׳ השבוע!`;
    }
    const diffPct = Math.round(((thisWeek - prevWeek) / prevWeek) * 100);
    if (diffPct > 200) {
      const mult = Math.max(2, Math.round(thisWeek / prevWeek));
      return `זינוק מרשים — פי ${mult} מהשבוע שעבר (${thisWeek.toLocaleString('he-IL')} נק׳)`;
    }
    if (diffPct > 0) return `עלייה של ${diffPct}% לעומת השבוע שעבר — קצב מצוין!`;
    if (diffPct < -15) return `ירידה של ${Math.abs(diffPct)}% מהשבוע שעבר — שווה לעודד היום`;
    return `קצב יציב — ${thisWeek.toLocaleString('he-IL')} נק׳ השבוע`;
  }, [dailyMap, todayIso, activeKid.progress.streakDays]);

  // Enrich weak words with Hebrew translations (strictly deduplicated!)
  const weakWordPairs = useMemo(() => {
    const customVocab = activeKid.layer.kidsCustomVocab || [];
    const seenWeak = new Set<string>();
    const pairs: Array<{ en: string; he: string }> = [];
    for (const enWord of activeKid.weakWords || []) {
      const cleanEn = String(enWord || '').trim();
      const low = cleanEn.toLowerCase();
      if (!cleanEn || seenWeak.has(low)) continue;
      seenWeak.add(low);
      const fromCustom = customVocab.find((w) => w.en.trim().toLowerCase() === low);
      const he = fromCustom?.he || lookupEnglishWordHe(cleanEn) || '';
      pairs.push({ en: cleanEn, he });
    }
    return pairs;
  }, [activeKid.weakWords, activeKid.layer.kidsCustomVocab]);

  // Filtered task history feed (excludes regular family/medical events from "פוספסו"!)
  const feedItems = useMemo(() => {
    return layerEvents
      .filter((ev) => {
        const isApproved = ev.kidsCompletionStatus === 'approved' || Boolean(ev.completed);
        const isPending = ev.kidsCompletionStatus === 'pending_parent';
        const isMissed =
          !isApproved &&
          !isPending &&
          Boolean(ev.date && ev.date < todayIso) &&
          isTrackableKidsTask(ev);
        if (feedFilter === 'completed') return isApproved;
        if (feedFilter === 'pending') return isPending;
        if (feedFilter === 'missed') return isMissed;
        return true;
      })
      .slice(0, 15);
  }, [layerEvents, feedFilter, todayIso]);

  const reached = activeKid.xp >= activeKid.goalXp;
  const ringR = 36;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc * (1 - Math.min(1, activeKid.pct / 100));
  const goldenKeys = Number(activeKid.progress.goldenKeys || 0);
  const streak = Number(activeKid.progress.streakDays || 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {/* Sub-view switcher: Summary & Chart | Stay & Study Report (ZERO nested modal!) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '4px',
          background: '#e5e7eb',
          padding: '3px',
          borderRadius: '11px',
        }}
      >
        <button
          type="button"
          onClick={() => setDetailSubTab('summary')}
          style={{
            border: 'none',
            borderRadius: '8px',
            padding: '0.42rem',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
            background: detailSubTab === 'summary' ? '#ffffff' : 'transparent',
            color: detailSubTab === 'summary' ? '#0f172a' : '#64748b',
            boxShadow: detailSubTab === 'summary' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
          }}
        >
          סקירה וגרף
        </button>
        <button
          type="button"
          onClick={() => setDetailSubTab('report')}
          style={{
            border: 'none',
            borderRadius: '8px',
            padding: '0.42rem',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
            background: detailSubTab === 'report' ? '#ffffff' : 'transparent',
            color: detailSubTab === 'report' ? '#0f172a' : '#64748b',
            boxShadow: detailSubTab === 'report' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
          }}
        >
          דוח שהייה ולמידה
        </button>
      </div>

      {detailSubTab === 'report' ? (
        <CalendarKidParentReportTab
          kidUserId={activeKid.uid}
          kidName={activeKid.name}
          progress={activeKid.progress}
          onOpenCurriculum={onOpenSettingsTab}
        />
      ) : (
        <>
          {/* CARD 1: Apple Fitness Hero Goal Card (Always FIRST at the top!) */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '18px',
              padding: '0.95rem 1rem',
              boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
            }}
          >
            {/* Kid identity + inline rename */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              {editingName ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flex: 1 }}>
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    autoFocus
                    style={{
                      flex: 1,
                      padding: '0.35rem 0.6rem',
                      borderRadius: '9px',
                      border: '1.5px solid #2563eb',
                      fontSize: '0.86rem',
                      fontWeight: 800,
                    }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const trimmed = nameDraft.trim();
                      if (trimmed && trimmed !== activeKid.name) {
                        await onRenameKid(activeKid.layer, activeKid.uid, trimmed);
                      }
                      setEditingName(false);
                    }}
                    style={{
                      padding: '0.35rem 0.65rem',
                      borderRadius: '9px',
                      border: 'none',
                      background: '#2563eb',
                      color: '#ffffff',
                      fontSize: '0.76rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    שמור
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                  <span style={{ fontSize: '1.25rem' }}>{activeKid.progress.avatarEmoji || '🥷'}</span>
                  <span style={{ fontSize: '0.96rem', fontWeight: 900, color: '#0f172a' }}>
                    {activeKid.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(activeKid.name);
                      setEditingName(true);
                    }}
                    title="ערוך שם"
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: '#94a3b8',
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      padding: '0.15rem',
                    }}
                  >
                    ✏️
                  </button>
                </div>
              )}
              {streak > 0 && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    color: '#ea580c',
                    background: '#fff7ed',
                    padding: '0.2rem 0.55rem',
                    borderRadius: '999px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  🔥 רצף {streak} ימים
                </span>
              )}
            </div>

            {/* Ring + Goal Details */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.85rem' }}>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b' }}>היעד הנוכחי לפרס</div>
                <div
                  style={{
                    fontSize: '1rem',
                    fontWeight: 900,
                    color: '#0f172a',
                    lineHeight: 1.25,
                    wordBreak: 'break-word',
                  }}
                >
                  {activeKid.rewardTitle}
                </div>
                <div style={{ fontSize: '0.84rem', fontWeight: 900, color: reached ? '#16a34a' : '#007AFF' }}>
                  {activeKid.xp.toLocaleString('he-IL')} מתוך {activeKid.goalXp.toLocaleString('he-IL')} ⭐ ({activeKid.pct}%)
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.15rem' }}>
                  {todayTasks.length > 0 && (
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        color: '#334155',
                        background: '#f1f5f9',
                        padding: '0.16rem 0.5rem',
                        borderRadius: '999px',
                      }}
                    >
                      היום: {todayDoneCount} מתוך {todayTasks.length}
                    </span>
                  )}
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      color: '#b45309',
                      background: '#fef3c7',
                      padding: '0.16rem 0.5rem',
                      borderRadius: '999px',
                    }}
                  >
                    🔑 {goldenKeys}/3
                  </span>
                </div>
              </div>

              <div style={{ position: 'relative', width: '84px', height: '84px', flexShrink: 0 }}>
                <svg width="84" height="84" viewBox="0 0 84 84">
                  <circle cx="42" cy="42" r={ringR} fill="none" stroke="#e5e7eb" strokeWidth="8" />
                  <circle
                    cx="42"
                    cy="42"
                    r={ringR}
                    fill="none"
                    stroke={reached ? '#16a34a' : '#007AFF'}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringOffset}
                    transform="rotate(-90 42 42)"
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
                  }}
                >
                  <span style={{ fontSize: '0.96rem', fontWeight: 900, color: '#0f172a' }}>{activeKid.pct}%</span>
                  <span style={{ fontSize: '0.6rem', fontWeight: 700, color: '#64748b' }}>מהיעד</span>
                </div>
              </div>
            </div>

            {reached && !showNextRoundSetup && (
              <button
                type="button"
                onClick={() => {
                  setNextRewardTitleDraft(activeKid.rewardTitle || '');
                  setNextGoalXpDraft(String(activeKid.goalXp || 500));
                  setShowNextRoundSetup(true);
                }}
                style={{
                  width: '100%',
                  padding: '0.65rem',
                  borderRadius: '12px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #facc15, #f59e0b)',
                  color: '#0f172a',
                  fontSize: '0.84rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: '0 6px 16px rgba(245,158,11,0.32)',
                }}
              >
                🏆 הפרס הושג! ממש פרס והגדר סבב חדש
              </button>
            )}

            {reached && showNextRoundSetup && (
              <div
                style={{
                  background: '#f8fafc',
                  border: '1.5px solid #f59e0b',
                  borderRadius: '14px',
                  padding: '0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a' }}>
                  🎁 הגדרת פרס ויעד לסבב החדש (אופציונלי)
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
                  <label style={{ fontSize: '0.7rem', fontWeight: 800, color: '#475569' }}>שם הפרס לסבב הבא</label>
                  <input
                    type="text"
                    value={nextRewardTitleDraft}
                    onChange={(e) => setNextRewardTitleDraft(e.target.value)}
                    placeholder="לדוגמה: Fortnite / V-Bucks או שעת משחק"
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '0.48rem 0.68rem',
                      borderRadius: '10px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      background: '#ffffff',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
                  <label style={{ fontSize: '0.7rem', fontWeight: 800, color: '#475569' }}>יעד נקודות לסבב הבא (⭐)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={nextGoalXpDraft}
                    onChange={(e) => setNextGoalXpDraft(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="לדוגמה: 5000"
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '0.48rem 0.68rem',
                      borderRadius: '10px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.84rem',
                      fontWeight: 900,
                      background: '#ffffff',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.15rem' }}>
                  <button
                    type="button"
                    disabled={submittingNextRound}
                    onClick={async () => {
                      setSubmittingNextRound(true);
                      try {
                        const parsedGoal = Number(nextGoalXpDraft);
                        await onResetRound(activeKid.layer, activeKid.uid, activeKid.name, {
                          rewardTitle: nextRewardTitleDraft.trim() || undefined,
                          goalXp: Number.isFinite(parsedGoal) && parsedGoal >= 20 ? parsedGoal : undefined,
                        });
                        setShowNextRoundSetup(false);
                      } finally {
                        setSubmittingNextRound(false);
                      }
                    }}
                    style={{
                      flex: 1,
                      padding: '0.58rem',
                      borderRadius: '11px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #16a34a, #059669)',
                      color: '#ffffff',
                      fontSize: '0.82rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    {submittingNextRound ? '⏳ פותח סבב...' : '🚀 אשר ופתח סבב חדש!'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNextRoundSetup(false)}
                    style={{
                      padding: '0.58rem 0.85rem',
                      borderRadius: '11px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#475569',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    ביטול
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* CARD 2: ONE Unified Apple Analytics Card (Accuracy Curve + Daily XP in a single segmented card! ZERO duplicate word cards!) */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '18px',
              padding: '0.9rem 0.95rem',
              boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
              border: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            {/* Unified Chart Mode Segmented Switcher */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '4px',
                background: '#f1f5f9',
                padding: '3px',
                borderRadius: '11px',
              }}
            >
              <button
                type="button"
                onClick={() => setAnalyticsChartTab('accuracy')}
                style={{
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.42rem',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: analyticsChartTab === 'accuracy' ? '#ffffff' : 'transparent',
                  color: analyticsChartTab === 'accuracy' ? '#0f172a' : '#64748b',
                  boxShadow: analyticsChartTab === 'accuracy' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                📈 דיוק ולמידה
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsChartTab('xp')}
                style={{
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.42rem',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: analyticsChartTab === 'xp' ? '#ffffff' : 'transparent',
                  color: analyticsChartTab === 'xp' ? '#0f172a' : '#64748b',
                  boxShadow: analyticsChartTab === 'xp' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                ⭐ ניקוד יומי
              </button>
            </div>

            {analyticsChartTab === 'accuracy' ? (
              <ParentLearningCurveCard
                embedded
                progress={activeKid.progress}
                customVocab={activeKid.layer.kidsCustomVocab || []}
                todayIso={todayIso}
                gradeBand={activeKid.layer.kidsStudyGrade || 'g5_6'}
                onTriggerLevelBoost={
                  weakWordPairs.length > 0
                    ? () => onBuildWeakWordsExam(activeKid.layer, weakWordPairs)
                    : onOpenSettingsTab
                }
              />
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f172a' }}>מגמת נקודות</span>
                  <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: '9px', padding: '2px' }}>
                    {(['week', 'month'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setRangeMode(m)}
                        style={{
                          border: 'none',
                          borderRadius: '7px',
                          padding: '0.24rem 0.6rem',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          background: rangeMode === m ? '#ffffff' : 'transparent',
                          color: rangeMode === m ? '#0f172a' : '#64748b',
                        }}
                      >
                        {m === 'week' ? 'שבוע' : 'חודש'}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>{trendInsight}</div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-end',
                    justifyContent: 'space-between',
                    gap: rangeMode === 'week' ? '0.45rem' : '2px',
                    height: '115px',
                    paddingTop: '1.2rem',
                  }}
                >
                  {chartDays.map((d, idx) => {
                    const hPct = Math.max(4, Math.round((d.xp / maxChartXp) * 100));
                    const isToday = d.iso === todayIso;
                    return (
                      <div
                        key={d.iso}
                        style={{
                          flex: 1,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          height: '100%',
                          justifyContent: 'flex-end',
                          gap: '0.22rem',
                        }}
                      >
                        {rangeMode === 'week' && d.xp > 0 && (
                          <span style={{ fontSize: '0.62rem', fontWeight: 800, color: isToday ? '#007AFF' : '#64748b' }}>
                            {d.xp}
                          </span>
                        )}
                        <div
                          style={{
                            width: rangeMode === 'week' ? '72%' : '100%',
                            height: `${hPct}%`,
                            borderRadius: '6px',
                            background: isToday ? '#007AFF' : d.xp > 0 ? '#60a5fa' : '#e2e8f0',
                            minHeight: '4px',
                          }}
                        />
                        {(rangeMode === 'week' || idx % 5 === 0 || idx === chartDays.length - 1) && (
                          <span style={{ fontSize: '0.64rem', fontWeight: 700, color: isToday ? '#007AFF' : '#64748b' }}>
                            {d.label}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* CARD 4: Filtered Task History */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '18px',
              padding: '0.95rem 1rem',
              boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
              <span style={{ fontSize: '0.9rem', fontWeight: 900, color: '#0f172a' }}>היסטוריית משימות</span>
              <div style={{ display: 'flex', gap: '0.25rem' }}>
                {([
                  { id: 'all', label: 'הכל' },
                  { id: 'completed', label: 'הושלמו' },
                  { id: 'pending', label: 'ממתינים' },
                  { id: 'missed', label: 'פוספסו' },
                ] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFeedFilter(f.id)}
                    style={{
                      border: 'none',
                      borderRadius: '999px',
                      padding: '0.22rem 0.58rem',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      background: feedFilter === f.id ? '#007AFF' : '#f1f5f9',
                      color: feedFilter === f.id ? '#ffffff' : '#475569',
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {feedItems.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '0.9rem', fontSize: '0.78rem', color: '#94a3b8', fontWeight: 700 }}>
                אין משימות בקטגוריה זו
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
                {feedItems.map((ev) => {
                  const xpVal = computeEventKidsXp(ev, activeKid.layer);
                  const isApproved = ev.kidsCompletionStatus === 'approved' || Boolean(ev.completed);
                  const isPending = ev.kidsCompletionStatus === 'pending_parent';
                  return (
                    <div
                      key={ev.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        padding: '0.52rem 0.65rem',
                        borderRadius: '11px',
                        background: '#f8fafc',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>{ev.title}</div>
                        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b' }}>
                          {formatShortDate(ev.date)} • +{xpVal} ⭐
                        </div>
                      </div>
                      {isPending || (!isApproved && ev.date < todayIso && isTrackableKidsTask(ev)) ? (
                        <button
                          type="button"
                          onClick={() => void onApproveEvent(activeKid.layer, ev, xpVal)}
                          style={{
                            border: 'none',
                            borderRadius: '9px',
                            padding: '0.32rem 0.65rem',
                            background: isPending ? '#16a34a' : '#eff6ff',
                            color: isPending ? '#ffffff' : '#1d4ed8',
                            fontSize: '0.72rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {isPending ? '✓ אשר' : '✓ אשר בדיעבד'}
                        </button>
                      ) : (
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            color: isApproved ? '#16a34a' : '#94a3b8',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {isApproved ? '✓ אושר' : ev.date < todayIso ? 'אירוע עבר' : 'מתוכנן'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
