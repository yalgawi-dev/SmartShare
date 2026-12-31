'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarVisitLog,
  fetchUserCalendarVisitLogs,
} from '@/services/calendarAnalyticsService';
import type { KidsLayerProgress, StudyAttemptRecord } from '@/services/calendarLayerService';
import { HEBREW_MONTHS, parseYMD } from '@/utils/calendarCustodyEngine';
import { speakEnglish, StudyPromptDisplay } from './StudyPromptDisplay';
import { isCleanEnglishVocabWord } from '@/utils/kidsStudyEngine';
import { lookupEnglishWordHe } from '@/utils/kidsEnglishGlossary';

interface CalendarKidParentReportTabProps {
  kidUserId: string;
  kidName: string;
  progress: KidsLayerProgress;
  onOpenCurriculum?: () => void;
}

const SUBJECT_META: Record<
  StudyAttemptRecord['subject'],
  { label: string; icon: string; color: string; bg: string }
> = {
  math: { label: 'מתמטיקה', icon: '🔢', color: '#1d4ed8', bg: '#eff6ff' },
  english: { label: 'אנגלית ודקדוק', icon: '🇬🇧', color: '#6d28d9', bg: '#f5f3ff' },
  hebrew: { label: 'עברית ולשון', icon: '📖', color: '#047857', bg: '#ecfdf5' },
  general: { label: 'ידע כללי', icon: '🌍', color: '#b45309', bg: '#fffbeb' },
};

function formatDuration(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  if (sec < 60) return `${sec} שנ׳`;
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (mins < 60) return remSec >= 15 ? `${mins} דק׳ ו-${remSec} שנ׳` : `${mins} דק׳`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs} שע׳ ו-${remMins} דק׳` : `${hrs} שע׳`;
}

function formatShortDate(ymd: string): string {
  try {
    const dt = parseYMD(ymd);
    return `${dt.getDate()} ב${HEBREW_MONTHS[dt.getMonth()]}`;
  } catch {
    return ymd;
  }
}

function formatLastSeen(iso?: string): string {
  if (!iso) return 'טרם נרשמה כניסה';
  try {
    const dt = new Date(iso);
    const dd = dt.getDate();
    const mm = HEBREW_MONTHS[dt.getMonth()];
    const hh = String(dt.getHours()).padStart(2, '0');
    const mi = String(dt.getMinutes()).padStart(2, '0');
    return `${dd} ב${mm} בשעה ${hh}:${mi}`;
  } catch {
    return iso;
  }
}

/**
 * Parent-Only Kid Engagement & Learning Report Tab (Rule 6, 8, 9, 13, 22).
 * Combines real active calendar dwell/visit telemetry with detailed study Q&A breakdown.
 */
export const CalendarKidParentReportTab: React.FC<CalendarKidParentReportTabProps> = ({
  kidUserId,
  kidName,
  progress,
  onOpenCurriculum,
}) => {
  const [daysBack, setDaysBack] = useState<7 | 30>(7);
  const [visitLogs, setVisitLogs] = useState<CalendarVisitLog[]>([]);
  const [loadingVisits, setLoadingVisits] = useState(true);
  const [attemptFilter, setAttemptFilter] = useState<'all' | 'wrong' | 'correct'>('all');

  useEffect(() => {
    let alive = true;
    setLoadingVisits(true);
    fetchUserCalendarVisitLogs(kidUserId, daysBack)
      .then((rows) => {
        if (alive) setVisitLogs(rows);
      })
      .finally(() => {
        if (alive) setLoadingVisits(false);
      });
    return () => {
      alive = false;
    };
  }, [kidUserId, daysBack]);

  // 1. Engagement metrics from visitLogs
  const engagement = useMemo(() => {
    const visits = visitLogs.length;
    const uniqueDays = new Set(visitLogs.map((v) => v.dateYmd)).size;
    const totalDwellSec = visitLogs.reduce((sum, v) => sum + Math.max(0, Number(v.dwellSeconds || 0)), 0);
    const avgDwellSec = visits > 0 ? Math.round(totalDwellSec / visits) : 0;
    const pwaCount = visitLogs.filter((v) => v.isPwa).length;
    const pwaPct = visits > 0 ? Math.round((pwaCount / visits) * 100) : 0;

    let morning = 0; // 06..11
    let afternoon = 0; // 12..16
    let evening = 0; // 17..05
    visitLogs.forEach((v) => {
      const h = Number(v.hour ?? 12);
      if (h >= 6 && h < 12) morning += 1;
      else if (h >= 12 && h < 17) afternoon += 1;
      else evening += 1;
    });

    const peakPeriod =
      visits === 0
        ? null
        : morning >= afternoon && morning >= evening
          ? 'בוקר'
          : afternoon >= evening
            ? 'צהריים'
            : 'ערב';

    return {
      visits,
      uniqueDays,
      totalDwellSec,
      avgDwellSec,
      pwaPct,
      morning,
      afternoon,
      evening,
      peakPeriod,
      lastVisit: visitLogs[0] || null,
    };
  }, [visitLogs]);

  // 2. Learning metrics from progress + studyAttemptLog
  const attempts = useMemo(() => {
    const raw = Array.isArray(progress.studyAttemptLog) ? progress.studyAttemptLog : [];
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - daysBack);
    const cutoffIso = cutoff.toISOString();
    return raw.filter((a) => (a.timestamp || '') >= cutoffIso);
  }, [progress.studyAttemptLog, daysBack]);

  const subjectStats = useMemo(() => {
    const map: Record<StudyAttemptRecord['subject'], { total: number; correct: number; skipped: number }> = {
      math: { total: 0, correct: 0, skipped: 0 },
      english: { total: 0, correct: 0, skipped: 0 },
      hebrew: { total: 0, correct: 0, skipped: 0 },
      general: { total: 0, correct: 0, skipped: 0 },
    };
    attempts.forEach((a) => {
      const key = map[a.subject] ? a.subject : 'general';
      map[key].total += 1;
      if (a.isCorrect) map[key].correct += 1;
      if (a.skipped) map[key].skipped += 1;
    });
    return (Object.keys(map) as StudyAttemptRecord['subject'][])
      .map((subject) => {
        const s = map[subject];
        const pct = s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0;
        return { subject, ...s, pct };
      })
      .filter((row) => row.total > 0)
      .sort((a, b) => b.total - a.total);
  }, [attempts]);

  const weakestSubject = useMemo(() => {
    const candidates = subjectStats.filter((s) => s.total >= 2 && s.pct < 75);
    if (candidates.length === 0) return null;
    return [...candidates].sort((a, b) => a.pct - b.pct)[0];
  }, [subjectStats]);

  const filteredAttempts = useMemo(() => {
    if (attemptFilter === 'wrong') return attempts.filter((a) => !a.isCorrect);
    if (attemptFilter === 'correct') return attempts.filter((a) => a.isCorrect);
    return attempts;
  }, [attempts, attemptFilter]);

  const totalAnsweredAllTime = Math.max(0, Number(progress.studyTotalAnswered || 0));
  const totalCorrectAllTime = Math.max(0, Number(progress.studyTotalCorrect || 0));
  // Compute headline accuracy directly from the real logged study questions in the active period
  // so it ALWAYS matches the subject breakdown below with 100% mathematical consistency!
  const periodCorrectCount = attempts.filter((a) => a.isCorrect).length;
  const overallAccuracy =
    attempts.length > 0
      ? Math.round((periodCorrectCount / attempts.length) * 100)
      : totalAnsweredAllTime > 0
        ? Math.round((totalCorrectAllTime / totalAnsweredAllTime) * 100)
        : null;
  const displayedQuestionCount = attempts.length > 0 ? attempts.length : totalAnsweredAllTime;
  const skillLevel = Math.max(1, Math.min(5, Number(progress.studySkillLevel || 2)));
  const masteredUnits = Array.isArray(progress.completedCurriculumUnits)
    ? progress.completedCurriculumUnits.length
    : 0;

  // 3. Human Value Summary Insight
  const heroInsight = useMemo(() => {
    const periodLabel = daysBack === 7 ? 'השבוע' : 'ב-30 הימים האחרונים';
    if (engagement.visits === 0 && attempts.length === 0) {
      return `עדיין לא נרשמו כניסות או תשובות מ-${kidName} ${periodLabel}. ברגע שיפתח את היומן ויתרגל, הנתונים יופיעו כאן בזמן אמת.`;
    }
    const parts: string[] = [];
    if (engagement.visits > 0) {
      const dwellPart =
        engagement.totalDwellSec >= 30 ? ` (זמן שהייה פעיל: ${formatDuration(engagement.totalDwellSec)})` : '';
      parts.push(`${kidName} נכנס/ה ${engagement.visits} פעמים ${periodLabel}${dwellPart}`);
    }
    if (attempts.length > 0) {
      const periodCorrect = attempts.filter((a) => a.isCorrect).length;
      const periodAcc = Math.round((periodCorrect / attempts.length) * 100);
      parts.push(`ענה/תה על ${attempts.length} שאלות בדיוק של ${periodAcc}% (רמה ${skillLevel}/5)`);
    } else if (overallAccuracy !== null) {
      parts.push(`רמת לימוד נוכחית ${skillLevel}/5 (${overallAccuracy}% דיוק כללי)`);
    }
    if (weakestSubject) {
      parts.push(`מומלץ לחזק את תחום ${SUBJECT_META[weakestSubject.subject].label} (${weakestSubject.pct}%)`);
    } else if (attempts.length >= 3 && attempts.filter((a) => a.isCorrect).length / attempts.length >= 0.8) {
      parts.push('שיתוף פעולה והתקדמות מצוינים — המשיכו לעודד!');
    }
    return parts.join(' • ') + '.';
  }, [daysBack, engagement, attempts, kidName, skillLevel, overallAccuracy, weakestSubject]);

  const cleanMasteredWords = useMemo(() => {
    const raw = Array.isArray(progress.masteredWords) ? progress.masteredWords : [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const w of raw) {
      if (!isCleanEnglishVocabWord(w)) continue;
      const key = w.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(w.trim());
    }
    return out;
  }, [progress.masteredWords]);

  const cleanWeakWords = useMemo(() => {
    const raw = Array.isArray(progress.weakWords) ? progress.weakWords : [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const w of raw) {
      if (!isCleanEnglishVocabWord(w)) continue;
      const key = w.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(w.trim());
    }
    return out;
  }, [progress.weakWords]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', paddingTop: '0.45rem', paddingBottom: '4.5rem' }}>
      {/* Range Selector */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#64748b' }}>
          🔒 דוח פרטי להורה בלבד
        </span>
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
          {([7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDaysBack(d)}
              style={{
                border: 'none',
                background: daysBack === d ? '#ffffff' : 'transparent',
                color: daysBack === d ? '#1c1c1e' : '#64748b',
                borderRadius: '7px',
                padding: '0.24rem 0.65rem',
                fontSize: '0.72rem',
                fontWeight: daysBack === d ? 900 : 700,
                cursor: 'pointer',
                boxShadow: daysBack === d ? '0 1px 2px rgba(0,0,0,0.12)' : 'none',
              }}
            >
              {d === 7 ? '7 ימים' : '30 ימים'}
            </button>
          ))}
        </div>
      </div>

      {/* CARD 1: HERO VALUE INSIGHT */}
      <div
        style={{
          background: 'linear-gradient(135deg, #eff6ff 0%, #ffffff 65%)',
          border: '1px solid #dbeafe',
          borderRadius: '18px',
          padding: '0.95rem 1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.6rem',
        }}
      >
        <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#1d4ed8' }}>
          💡 סיכום ערך ושיתוף פעולה
        </div>
        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', lineHeight: 1.45 }}>
          {heroInsight}
        </div>
      </div>

      {/* CARD 1B: CLEAN ENGLISH VOCABULARY MASTERY & SPACED REPETITION (Zero sentence/Hebrew pollution!) */}
      {(cleanMasteredWords.length > 0 || cleanWeakWords.length > 0) && (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '18px',
            padding: '0.95rem 1rem',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.84rem', fontWeight: 900, color: '#1c1c1e' }}>
              🇬🇧 אוצר מילים באנגלית
            </span>
            <span
              style={{
                background: '#dcfce7',
                color: '#15803d',
                borderRadius: '999px',
                padding: '3px 10px',
                fontSize: '0.72rem',
                fontWeight: 900,
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              ✅ {cleanMasteredWords.length} מילים תורגלו בהצלחה
            </span>
          </div>

          {cleanWeakWords.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#b45309' }}>
                🔁 מילים לחיזוק (חוזרות אוטומטית במשחקים ובאתגר):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {cleanWeakWords.slice(0, 14).map((w) => {
                  const he = lookupEnglishWordHe(w);
                  return (
                    <button
                      key={w}
                      type="button"
                      onClick={() => speakEnglish(w)}
                      style={{
                        background: '#fef3c7',
                        border: '1px solid #fde68a',
                        color: '#92400e',
                        borderRadius: '999px',
                        padding: '3px 10px',
                        fontSize: '0.73rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      <span>🔊</span>
                      <span dir="ltr" style={{ fontWeight: 900 }}>{w}</span>
                      {he && <span>— {he}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {cleanMasteredWords.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#15803d' }}>
                🌟 מילים אחרונות שתורגלו בהצלחה (לחץ לשמוע):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {cleanMasteredWords.slice(-12).reverse().map((w) => {
                  const he = lookupEnglishWordHe(w);
                  return (
                    <button
                      key={w}
                      type="button"
                      onClick={() => speakEnglish(w)}
                      style={{
                        background: '#f0fdf4',
                        border: '1px solid #bbf7d0',
                        color: '#166534',
                        borderRadius: '999px',
                        padding: '3px 10px',
                        fontSize: '0.73rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      <span>🔊</span>
                      <span dir="ltr" style={{ fontWeight: 900 }}>{w}</span>
                      {he && <span>— {he}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CARD 2: CALENDAR ENGAGEMENT & REAL DWELL TIME */}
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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: '0.86rem', fontWeight: 900, color: '#1c1c1e' }}>
            ⏱️ מעורבות וזמן שהייה ביומן
          </span>
          {loadingVisits && (
            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#8e8e93' }}>טוען...</span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>
          <div style={{ background: '#F2F2F7', borderRadius: '12px', padding: '0.6rem 0.5rem', textAlign: 'center' }}>
            <div style={{ fontSize: '1.08rem', fontWeight: 900, color: '#007AFF' }}>{engagement.visits}</div>
            <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#64748b' }}>
              כניסות ({engagement.uniqueDays} ימים)
            </div>
          </div>
          <div style={{ background: '#F2F2F7', borderRadius: '12px', padding: '0.6rem 0.5rem', textAlign: 'center' }}>
            <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#16a34a' }}>
              {engagement.totalDwellSec > 0 ? formatDuration(engagement.totalDwellSec) : '—'}
            </div>
            <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#64748b' }}>זמן שהייה פעיל</div>
          </div>
          <div style={{ background: '#F2F2F7', borderRadius: '12px', padding: '0.6rem 0.5rem', textAlign: 'center' }}>
            <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#7c3aed' }}>
              {engagement.avgDwellSec > 0 ? formatDuration(engagement.avgDwellSec) : '—'}
            </div>
            <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#64748b' }}>ממוצע לביקור</div>
          </div>
        </div>

        {/* Time-of-day breakdown */}
        {engagement.visits > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569' }}>
              מתי נכנס ליומן? {engagement.peakPeriod ? `(שיא פעילות: ${engagement.peakPeriod})` : ''}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
              {[
                { label: '🌅 בוקר', count: engagement.morning, color: '#f59e0b' },
                { label: '☀️ צהריים', count: engagement.afternoon, color: '#0ea5e9' },
                { label: '🌙 ערב', count: engagement.evening, color: '#6366f1' },
              ].map((slot) => {
                const pct = Math.round((slot.count / Math.max(1, engagement.visits)) * 100);
                return (
                  <div
                    key={slot.label}
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '0.42rem 0.5rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', fontWeight: 800, color: '#334155' }}>
                      <span>{slot.label}</span>
                      <span>{pct}%</span>
                    </div>
                    <div style={{ height: '5px', background: '#e2e8f0', borderRadius: '999px', marginTop: '4px', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: slot.color, borderRadius: '999px' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.7rem', fontWeight: 700, color: '#64748b' }}>
          <span>
            {engagement.lastVisit?.timestamp
              ? `כניסה אחרונה: ${formatLastSeen(engagement.lastVisit.timestamp)}`
              : progress.lastActiveDate
                ? `פעילות מתועדת אחרונה: ${formatShortDate(progress.lastActiveDate)} (ספירת זמן שהייה פעילה מעכשיו)`
                : 'כניסה אחרונה: טרם נרשמה כניסה'}
          </span>
          {engagement.visits > 0 && (
            <span style={{ background: '#f1f5f9', padding: '2px 8px', borderRadius: '999px', fontWeight: 800 }}>
              {engagement.pwaPct >= 50 ? `📱 אייקון אפליקציה (${engagement.pwaPct}%)` : `🌐 דפדפן (${100 - engagement.pwaPct}%)`}
            </span>
          )}
        </div>
      </div>

      {/* CARD 3: LEARNING & SUBJECT ACCURACY */}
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
          <span style={{ fontSize: '0.86rem', fontWeight: 900, color: '#1c1c1e' }}>
            🧠 התקדמות לימודית ורמות
          </span>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 900,
              background: '#eef2ff',
              color: '#4338ca',
              padding: '2px 8px',
              borderRadius: '999px',
            }}
          >
            רמה {skillLevel}/5
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 800, background: '#F2F2F7', color: '#1c1c1e', padding: '3px 9px', borderRadius: '999px' }}>
            📝 {displayedQuestionCount} שאלות {attempts.length > 0 ? `ב-${daysBack} ימים` : 'סה״כ'}
          </span>
          {overallAccuracy !== null && (
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 800,
                background: overallAccuracy >= 75 ? '#dcfce7' : overallAccuracy >= 55 ? '#fef3c7' : '#fee2e2',
                color: overallAccuracy >= 75 ? '#15803d' : overallAccuracy >= 55 ? '#b45309' : '#b91c1c',
                padding: '3px 9px',
                borderRadius: '999px',
              }}
            >
              🎯 דיוק {attempts.length > 0 ? `ב-${daysBack} ימים` : 'כללי'} {overallAccuracy}%
            </span>
          )}
          <span style={{ fontSize: '0.72rem', fontWeight: 800, background: '#fefce8', color: '#a16207', padding: '3px 9px', borderRadius: '999px' }}>
            🏅 {masteredUnits} יחידות הושלמו
          </span>
        </div>

        {subjectStats.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b' }}>
              פילוח לפי מקצוע ({attempts.length} שאלות מתועדות ב-{daysBack} הימים האחרונים):
            </div>
            {subjectStats.map((s) => {
              const meta = SUBJECT_META[s.subject];
              return (
                <div key={s.subject} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', fontWeight: 800, color: '#1e293b' }}>
                    <span>
                      {meta.icon} {meta.label} ({s.correct}/{s.total})
                    </span>
                    <span style={{ color: s.pct >= 75 ? '#16a34a' : s.pct >= 50 ? '#d97706' : '#dc2626' }}>
                      {s.pct}%
                    </span>
                  </div>
                  <div style={{ height: '7px', borderRadius: '999px', background: '#E5E5EA', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.max(4, s.pct)}%`,
                        height: '100%',
                        borderRadius: '999px',
                        background: s.pct >= 75 ? '#34C759' : s.pct >= 50 ? '#f59e0b' : '#ef4444',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#8e8e93' }}>
            פילוח מדויק לפי מקצוע יוצג כאן ברגע ש-{kidName} יענה על השאלות הבאות.
          </div>
        )}

        {onOpenCurriculum && (
          <button
            type="button"
            onClick={onOpenCurriculum}
            style={{
              border: '1px solid #bfdbfe',
              background: '#eff6ff',
              color: '#1d4ed8',
              borderRadius: '11px',
              padding: '0.52rem 0.75rem',
              fontSize: '0.76rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            🎯 בחר יחידת לימוד או אוצר מילים מומלץ לחיזוק
          </button>
        )}
      </div>

      {/* CARD 4: ACTUAL Q&A ATTEMPT LOG ("מה הוא ענה בפועל") */}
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
          <span style={{ fontSize: '0.86rem', fontWeight: 900, color: '#1c1c1e' }}>
            🔍 מה {kidName} ענה בפועל ({attempts.length})
          </span>
          <div style={{ display: 'flex', gap: '0.25rem' }}>
            {([
              { id: 'all', label: 'הכל' },
              { id: 'wrong', label: 'טעויות' },
              { id: 'correct', label: 'נכונות' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAttemptFilter(tab.id)}
                style={{
                  border: 'none',
                  background: attemptFilter === tab.id ? '#007AFF' : '#F2F2F7',
                  color: attemptFilter === tab.id ? '#ffffff' : '#3c3c43',
                  borderRadius: '999px',
                  padding: '0.22rem 0.58rem',
                  fontSize: '0.69rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredAttempts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '0.85rem 0.5rem', fontSize: '0.76rem', color: '#8e8e93', fontWeight: 700 }}>
            {attempts.length === 0
              ? 'תיעוד השאלות והתשובות מתחיל להיאסף מהאתגר הלימודי הבא של הילד.'
              : 'אין שאלות בסינון זה.'}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            {filteredAttempts.slice(0, 30).map((att) => {
              const meta = SUBJECT_META[att.subject] || SUBJECT_META.general;
              return (
                <div
                  key={att.id}
                  style={{
                    background: '#f8fafc',
                    border: `1px solid ${att.isCorrect ? '#dcfce7' : att.skipped ? '#e2e8f0' : '#fecaca'}`,
                    borderRadius: '12px',
                    padding: '0.62rem 0.72rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.32rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                    <span
                      style={{
                        fontSize: '0.66rem',
                        fontWeight: 800,
                        background: meta.bg,
                        color: meta.color,
                        padding: '1px 7px',
                        borderRadius: '999px',
                      }}
                    >
                      {meta.icon} {att.topicLabel || meta.label}
                    </span>
                    <span style={{ fontSize: '0.66rem', fontWeight: 700, color: '#8e8e93' }}>
                      {formatShortDate(att.date)}
                    </span>
                  </div>

                  <div style={{ fontSize: '0.79rem', fontWeight: 800, color: '#1c1c1e' }}>
                    <StudyPromptDisplay prompt={att.prompt} />
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center', fontSize: '0.72rem', fontWeight: 800 }}>
                    {att.isCorrect ? (
                      <span style={{ color: '#15803d', background: '#dcfce7', padding: '2px 8px', borderRadius: '8px' }}>
                        ✅ ענה נכון: {att.chosenOption}
                      </span>
                    ) : att.skipped ? (
                      <>
                        <span style={{ color: '#64748b', background: '#e2e8f0', padding: '2px 8px', borderRadius: '8px' }}>
                          ⏭️ דילג
                        </span>
                        <span style={{ color: '#15803d', background: '#f0fdf4', padding: '2px 8px', borderRadius: '8px' }}>
                          תשובה נכונה: {att.correctOption}
                        </span>
                      </>
                    ) : (
                      <>
                        <span style={{ color: '#b91c1c', background: '#fee2e2', padding: '2px 8px', borderRadius: '8px' }}>
                          ❌ בחר: {att.chosenOption}
                        </span>
                        <span style={{ color: '#15803d', background: '#dcfce7', padding: '2px 8px', borderRadius: '8px' }}>
                          ✓ הנכון: {att.correctOption}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
