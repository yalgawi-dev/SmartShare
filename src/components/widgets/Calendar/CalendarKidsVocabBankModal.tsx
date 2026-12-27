'use client';

import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  evaluateExamMilestones,
  ExamMilestoneState,
  formatHebrewExamDate,
  KidsCustomVocabItem,
  partitionVocabByExamDate,
} from '@/utils/kidsExamPriorityEngine';
import { playVictoryFanfareSound } from '@/utils/kidsSoundEngine';
import {
  contributeWordsToCommunityBank,
  deduplicateVocabPairs,
} from '@/services/kidsCommunityVocabService';
import { KidsGradeBand } from '@/utils/kidsStudyEngine';
import { speakEnglish } from './StudyPromptDisplay';
import { authedFetch } from '@/utils/authedFetch';

interface CalendarKidsVocabBankModalProps {
  kidName?: string;
  gradeBand?: KidsGradeBand;
  contributorUserId?: string;
  customVocab: KidsCustomVocabItem[];
  masteredWords?: string[];
  weakWords?: string[];
  /** Already claimed exam milestone chest keys (e.g. '2026-12-28::50') */
  claimedExamMilestones?: string[];
  /** Called when the child taps an unlocked 50%/80%/100% Exam Milestone Chest */
  onClaimMilestoneChest?: (milestone: ExamMilestoneState, examTitle: string) => Promise<boolean>;
  /** Optional default exam date/title when opened from a specific exam calendar event */
  defaultExamDate?: string;
  defaultExamTitle?: string;
  defaultExamEventId?: string;
  onSaveVocab: (next: KidsCustomVocabItem[]) => Promise<void>;
  onLaunchWordMatch?: () => void;
  onLaunchSpelling?: () => void;
  onClose: () => void;
}

const GRADE_LABELS: Record<KidsGradeBand, string> = {
  g1_2: 'כיתות א׳–ב׳',
  g3_4: 'כיתות ג׳–ד׳',
  g5_6: 'כיתות ה׳–ו׳',
  g7_9: 'חטיבה ז׳–ט׳',
  g10_12: 'תיכון י׳–י״ב',
};

export const CalendarKidsVocabBankModal: React.FC<CalendarKidsVocabBankModalProps> = ({
  kidName = 'הילד',
  gradeBand = 'g5_6',
  contributorUserId,
  customVocab,
  masteredWords = [],
  weakWords = [],
  claimedExamMilestones = [],
  onClaimMilestoneChest,
  defaultExamDate = '',
  defaultExamTitle = '',
  defaultExamEventId = '',
  onSaveVocab,
  onLaunchWordMatch,
  onLaunchSpelling,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasScopedExam = Boolean(defaultExamEventId || defaultExamDate);
  const [scopeMode, setScopeMode] = useState<'this_exam' | 'all'>(() =>
    hasScopedExam ? 'this_exam' : 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [newEn, setNewEn] = useState('');
  const [newHe, setNewHe] = useState('');
  const [newExamDate, setNewExamDate] = useState(defaultExamDate || '');
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Inline word editing state (fix any AI typo in 1 tap!)
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editEn, setEditEn] = useState('');
  const [editHe, setEditHe] = useState('');
  const [editDate, setEditDate] = useState('');
  const [speakingWord, setSpeakingWord] = useState<string | null>(null);
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  const [localClaimedKeys, setLocalClaimedKeys] = useState<string[]>([]);

  const effectiveClaimedKeys = useMemo(
    () => Array.from(new Set([...(claimedExamMilestones || []), ...localClaimedKeys])),
    [claimedExamMilestones, localClaimedKeys]
  );

  const masteredSet = useMemo(
    () => new Set((masteredWords || []).map((w) => String(w || '').trim().toLowerCase())),
    [masteredWords]
  );
  const weakSet = useMemo(
    () => new Set((weakWords || []).map((w) => String(w || '').trim().toLowerCase())),
    [weakWords]
  );

  const scopedVocab = useMemo(() => {
    if (!hasScopedExam || scopeMode === 'all') return customVocab;
    return customVocab.filter(
      (w) =>
        (defaultExamEventId && w.examEventId === defaultExamEventId) ||
        (defaultExamDate && w.examDate === defaultExamDate)
    );
  }, [customVocab, hasScopedExam, scopeMode, defaultExamEventId, defaultExamDate]);

  const filteredVocab = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return scopedVocab;
    return scopedVocab.filter(
      (w) =>
        w.en.toLowerCase().includes(q) ||
        w.he.toLowerCase().includes(q) ||
        (w.examTitle || '').toLowerCase().includes(q)
    );
  }, [scopedVocab, searchQuery]);

  const fullPartition = useMemo(
    () => partitionVocabByExamDate(customVocab, masteredWords, weakWords),
    [customVocab, masteredWords, weakWords]
  );

  const examMilestones = useMemo(
    () => evaluateExamMilestones(fullPartition.nearestExam, effectiveClaimedKeys),
    [fullPartition.nearestExam, effectiveClaimedKeys]
  );

  const partition = useMemo(
    () => partitionVocabByExamDate(filteredVocab, masteredWords, weakWords),
    [filteredVocab, masteredWords, weakWords]
  );

  const allGroups = useMemo(() => {
    const list: Array<{
      id: string;
      badge: string;
      title: string;
      subtitle: string;
      accentBg: string;
      accentBorder: string;
      accentText: string;
      words: KidsCustomVocabItem[];
      masteryPercent?: number;
    }> = [];

    if (partition.nearestExam) {
      const g = partition.nearestExam;
      const daysLabel =
        typeof g.daysUntil === 'number'
          ? g.daysUntil === 0
            ? 'היום!'
            : g.daysUntil === 1
              ? 'מחר!'
              : `בעוד ${g.daysUntil} ימים`
          : 'פעיל עכשיו';
      list.push({
        id: `nearest_${g.key}`,
        badge: g.examDate ? `🔥 מבחן קרוב • ${daysLabel}` : '🔥 מילים פעילות (עדיפות עליונה)',
        title: g.examTitle,
        subtitle: `${g.words.length} מילים • שליטה: ${g.masteryPercent}% (${g.masteredCount}/${g.words.length})${
          g.masteryPercent >= 80 && partition.upcomingExams.length > 0
            ? ' • 🚀 גלישה אוטומטית למבחן הבא פעילה!'
            : ''
        }`,
        accentBg: 'linear-gradient(135deg, #fff7ed, #fef3c7)',
        accentBorder: '#fdba74',
        accentText: '#9a3412',
        words: g.words,
        masteryPercent: g.masteryPercent,
      });
    }

    for (const up of partition.upcomingExams) {
      list.push({
        id: `up_${up.key}`,
        badge: `📅 מבחן הבא • ${formatHebrewExamDate(up.examDate)}`,
        title: up.examTitle,
        subtitle: `${up.words.length} מילים • ייכנס אוטומטית לאחר שליטה במבחן הקרוב`,
        accentBg: '#eff6ff',
        accentBorder: '#bfdbfe',
        accentText: '#1e40af',
        words: up.words,
        masteryPercent: up.masteryPercent,
      });
    }

    if (partition.unscheduledWords.length > 0) {
      list.push({
        id: 'unscheduled',
        badge: '📝 מילים כלליות מההורה',
        title: 'מילים ללא תאריך מבחן מוגדר',
        subtitle: `${partition.unscheduledWords.length} מילים במאגר`,
        accentBg: '#f8fafc',
        accentBorder: '#cbd5e1',
        accentText: '#334155',
        words: partition.unscheduledWords,
      });
    }

    for (const past of partition.pastArchive) {
      list.push({
        id: `past_${past.key}`,
        badge: `📚 ארכיון מצטבר • ${formatHebrewExamDate(past.examDate)}`,
        title: past.examTitle,
        subtitle: `${past.words.length} מילים • נשמר לחזרה ושימור זיכרון לטווח ארוך`,
        accentBg: '#f8fafc',
        accentBorder: '#e2e8f0',
        accentText: '#475569',
        words: past.words,
        masteryPercent: past.masteryPercent,
      });
    }

    return list;
  }, [partition]);

  const handleAddManual = async () => {
    const en = newEn.trim();
    const he = newHe.trim();
    if (!en || !he || saving) return;
    setSaving(true);
    setStatusBanner(null);
    try {
      const incoming: KidsCustomVocabItem = {
        en: en.charAt(0).toUpperCase() + en.slice(1),
        he,
        ...(newExamDate ? { examDate: newExamDate } : {}),
        ...(defaultExamTitle && newExamDate === defaultExamDate ? { examTitle: defaultExamTitle } : {}),
        ...(defaultExamEventId && newExamDate === defaultExamDate ? { examEventId: defaultExamEventId } : {}),
        addedAt: new Date().toISOString(),
      };
      const { merged, added, skippedDuplicates } = deduplicateVocabPairs(customVocab, [incoming]);
      await onSaveVocab(merged);
      if (added.length > 0) {
        void contributeWordsToCommunityBank(gradeBand, added, contributorUserId);
      }
      setNewEn('');
      setNewHe('');
      setStatusBanner({
        ok: true,
        text:
          skippedDuplicates > 0
            ? `ℹ️ המילה "${incoming.en}" כבר קיימת במאגר (עודכנה ללא כפילות).`
            : `✅ נוספה המילה "${incoming.en}" — ${incoming.he}!`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleScanSheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || scanning) return;
    setScanning(true);
    setStatusBanner(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('gradeLabel', GRADE_LABELS[gradeBand] || 'כיתות ה׳–ו׳');
      const res = await authedFetch('/api/kids/extract-vocab', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data?.words) || data.words.length === 0) {
        setStatusBanner({
          ok: false,
          text: data?.error || 'לא זוהו מילים באנגלית בדף. נסה צילום ברור יותר.',
        });
        return;
      }
      const tagged: KidsCustomVocabItem[] = data.words.map((w: { en: string; he: string }) => ({
        en: w.en,
        he: w.he,
        ...(newExamDate ? { examDate: newExamDate } : {}),
        ...(defaultExamTitle && newExamDate === defaultExamDate ? { examTitle: defaultExamTitle } : {}),
        addedAt: new Date().toISOString(),
      }));
      const { merged, added, skippedDuplicates } = deduplicateVocabPairs(customVocab, tagged);
      await onSaveVocab(merged);
      if (added.length > 0) {
        void contributeWordsToCommunityBank(gradeBand, added, contributorUserId);
      }
      setStatusBanner({
        ok: true,
        text:
          added.length > 0
            ? `✅ חולצו ונוספו ${added.length} מילים חדשות!${skippedDuplicates > 0 ? ` (${skippedDuplicates} כפילויות סוננו)` : ''}`
            : `ℹ️ כל ${skippedDuplicates} המילים מהדף כבר קיימות במאגר (ללא כפילויות).`,
      });
    } catch {
      setStatusBanner({ ok: false, text: 'שגיאת תקשורת בעת פענוח הדף.' });
    } finally {
      setScanning(false);
    }
  };

  const handleDeleteWord = async (enToRemove: string) => {
    if (saving) return;
    setSaving(true);
    try {
      const target = enToRemove.trim().toLowerCase();
      const next = customVocab.filter((w) => w.en.trim().toLowerCase() !== target);
      await onSaveVocab(next);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (originalEn: string) => {
    const cleanEn = editEn.trim();
    const cleanHe = editHe.trim();
    if (!cleanEn || !cleanHe || saving) return;
    setSaving(true);
    try {
      const target = originalEn.trim().toLowerCase();
      const next = customVocab.map((w) => {
        if (w.en.trim().toLowerCase() !== target) return w;
        const updated: KidsCustomVocabItem = {
          ...w,
          en: cleanEn,
          he: cleanHe,
        };
        if (editDate.trim()) {
          updated.examDate = editDate.trim();
        } else {
          delete updated.examDate;
        }
        return updated;
      });
      await onSaveVocab(next);
      setEditingKey(null);
      setStatusBanner({ ok: true, text: `✅ המילה "${cleanEn}" עודכנה בהצלחה!` });
    } finally {
      setSaving(false);
    }
  };

  const content = (
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2147483642,
        background: 'rgba(15, 23, 42, 0.56)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '560px',
          height: '92dvh',
          background: '#F2F2F7',
          borderRadius: '26px 26px 0 0',
          boxShadow: '0 -12px 44px rgba(15, 23, 42, 0.3)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Heebo", sans-serif',
        }}
      >
        {/* Apple Sheet Header */}
        <div
          style={{
            background: 'rgba(255,255,255,0.95)',
            borderBottom: '0.5px solid #D1D1D6',
            padding: '0.7rem 1rem 0.75rem',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: '36px',
              height: '4.5px',
              borderRadius: '999px',
              background: '#CBD5E1',
              margin: '0 auto 0.55rem',
            }}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a' }}>
                📖 מאגר מילות ההכתבה של {kidName}
              </div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b' }}>
                {hasScopedExam && scopeMode === 'this_exam'
                  ? `מציג מילים למבחן ${defaultExamDate ? formatHebrewExamDate(defaultExamDate) : defaultExamTitle} (${scopedVocab.length} מילים)`
                  : `סה״כ ${customVocab.length} מילים מצטברות • ממוין לפי תאריך המבחן הקרוב`}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="סגור"
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                border: 'none',
                background: '#E5E5EA',
                color: '#1c1c1e',
                fontSize: '0.95rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              ✕
            </button>
          </div>
          {hasScopedExam && (
            <div
              style={{
                marginTop: '0.55rem',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '3px',
                background: '#E5E5EA',
                padding: '3px',
                borderRadius: '11px',
              }}
            >
              <button
                type="button"
                onClick={() => setScopeMode('this_exam')}
                style={{
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.36rem 0.4rem',
                  fontSize: '0.74rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  background: scopeMode === 'this_exam' ? '#ffffff' : 'transparent',
                  color: scopeMode === 'this_exam' ? '#1d4ed8' : '#475569',
                  boxShadow: scopeMode === 'this_exam' ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                }}
              >
                🎯 מבחן {defaultExamDate ? formatHebrewExamDate(defaultExamDate) : 'זה'} ({customVocab.filter((w) => (defaultExamEventId && w.examEventId === defaultExamEventId) || (defaultExamDate && w.examDate === defaultExamDate)).length})
              </button>
              <button
                type="button"
                onClick={() => setScopeMode('all')}
                style={{
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.36rem 0.4rem',
                  fontSize: '0.74rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  background: scopeMode === 'all' ? '#ffffff' : 'transparent',
                  color: scopeMode === 'all' ? '#1d4ed8' : '#475569',
                  boxShadow: scopeMode === 'all' ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                }}
              >
                📚 כל המאגר ({customVocab.length})
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Body */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '0.85rem 1rem max(1.6rem, env(safe-area-inset-bottom))',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.8rem',
          }}
        >
          {/* Roblox-Grade Tiered Exam Milestone Chests (50% / 80% / 100%) */}
          {examMilestones && (
            <div
              style={{
                flexShrink: 0,
                background: 'linear-gradient(145deg, #1e1b4b, #312e81)',
                borderRadius: '20px',
                padding: '0.85rem',
                color: '#ffffff',
                border: examMilestones.claimableCount > 0 ? '2px solid #facc15' : '1px solid rgba(129, 140, 248, 0.35)',
                boxShadow: examMilestones.claimableCount > 0
                  ? '0 8px 24px rgba(250, 204, 21, 0.28)'
                  : '0 6px 18px rgba(15, 23, 42, 0.16)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#fef08a' }}>
                    🎁 תיבות אוצר למבחן הקרוב
                  </div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#cbd5e1' }}>
                    שליטה נוכחית: {examMilestones.masteredCount}/{examMilestones.totalWords} מילים ({examMilestones.masteryPercent}%)
                  </div>
                </div>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 900,
                    padding: '3px 9px',
                    borderRadius: '999px',
                    background: examMilestones.claimableCount > 0 ? '#facc15' : 'rgba(255,255,255,0.12)',
                    color: examMilestones.claimableCount > 0 ? '#0f172a' : '#e2e8f0',
                  }}
                >
                  {examMilestones.claimableCount > 0
                    ? `✨ ${examMilestones.claimableCount} תיבות לפתיחה!`
                    : examMilestones.nextLockedTier
                      ? `היעד הבא: ${examMilestones.nextLockedTier.percent}%`
                      : '🏆 הושלם 100%!'}
                </span>
              </div>

              {/* Animated Mastery Progress Bar */}
              <div
                style={{
                  position: 'relative',
                  height: '10px',
                  borderRadius: '999px',
                  background: 'rgba(255,255,255,0.14)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${Math.min(100, Math.max(4, examMilestones.masteryPercent))}%`,
                    borderRadius: '999px',
                    background:
                      examMilestones.masteryPercent >= 100
                        ? 'linear-gradient(90deg, #facc15, #4ade80)'
                        : 'linear-gradient(90deg, #38bdf8, #a855f7, #facc15)',
                    transition: 'width 0.4s ease',
                  }}
                />
              </div>

              {/* 3 Tiered Milestone Chests: 50% Bronze / 80% Silver / 100% Gold */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>
                {examMilestones.tiers.map((ms) => {
                  const isClaimable = ms.status === 'claimable';
                  const isClaimed = ms.status === 'claimed';
                  const isBusy = claimingKey === ms.milestoneKey;
                  return (
                    <button
                      key={ms.milestoneKey}
                      type="button"
                      disabled={!isClaimable || isBusy || !onClaimMilestoneChest}
                      onClick={async () => {
                        if (!isClaimable || !onClaimMilestoneChest || isBusy) return;
                        setClaimingKey(ms.milestoneKey);
                        try {
                          const ok = await onClaimMilestoneChest(ms, examMilestones.examTitle);
                          if (ok) {
                            playVictoryFanfareSound();
                            setLocalClaimedKeys((prev) => [...prev, ms.milestoneKey]);
                            setStatusBanner({
                              ok: true,
                              text: `🎉 פתחת את ${ms.tier.title}! קיבלת +${ms.tier.xpReward} ⭐ וגם +${ms.tier.coinsReward} 🪙!`,
                            });
                          }
                        } finally {
                          setClaimingKey(null);
                        }
                      }}
                      style={{
                        borderRadius: '14px',
                        padding: '0.5rem 0.35rem',
                        border: isClaimable
                          ? '2px solid #facc15'
                          : isClaimed
                            ? '1px solid rgba(74, 222, 128, 0.5)'
                            : '1px solid rgba(255,255,255,0.14)',
                        background: isClaimable
                          ? 'linear-gradient(145deg, rgba(250, 204, 21, 0.28), rgba(245, 158, 11, 0.22))'
                          : isClaimed
                            ? 'rgba(34, 197, 94, 0.16)'
                            : 'rgba(15, 23, 42, 0.42)',
                        color: '#ffffff',
                        cursor: isClaimable && onClaimMilestoneChest ? 'pointer' : 'default',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.18rem',
                        textAlign: 'center',
                        opacity: ms.status === 'locked' ? 0.78 : 1,
                        boxShadow: isClaimable ? '0 0 14px rgba(250, 204, 21, 0.42)' : 'none',
                      }}
                    >
                      <span style={{ fontSize: '1.25rem', lineHeight: 1.1 }}>
                        {isClaimed ? '✅' : isClaimable ? '🎁' : ms.tier.emoji}
                      </span>
                      <span style={{ fontSize: '0.7rem', fontWeight: 900, color: isClaimable ? '#fef08a' : '#ffffff' }}>
                        {ms.tier.percent}%
                      </span>
                      <span style={{ fontSize: '0.62rem', fontWeight: 800, color: '#cbd5e1' }}>
                        +{ms.tier.xpReward}⭐ +{ms.tier.coinsReward}🪙
                      </span>
                      <span
                        style={{
                          fontSize: '0.6rem',
                          fontWeight: 900,
                          marginTop: '2px',
                          padding: '1px 6px',
                          borderRadius: '999px',
                          background: isClaimable ? '#facc15' : isClaimed ? 'rgba(74,222,128,0.25)' : 'rgba(255,255,255,0.1)',
                          color: isClaimable ? '#0f172a' : isClaimed ? '#86efac' : '#94a3b8',
                        }}
                      >
                        {isBusy ? 'פותח...' : isClaimable ? 'פתח תיבה!' : isClaimed ? 'נפתחה' : '🔒 נעול'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick Play Word Match Blitz + Dictation Spelling CTAs */}
          {(onLaunchWordMatch || onLaunchSpelling) && customVocab.length >= 4 && (
            <div style={{ flexShrink: 0, display: 'grid', gridTemplateColumns: onLaunchWordMatch && onLaunchSpelling ? '1fr 1fr' : '1fr', gap: '0.5rem' }}>
              {onLaunchWordMatch && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLaunchWordMatch();
                  }}
                  style={{
                    border: 'none',
                    borderRadius: '15px',
                    padding: '0.72rem 0.75rem',
                    background: 'linear-gradient(135deg, #f97316, #dc2626)',
                    color: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    boxShadow: '0 6px 16px rgba(234, 88, 12, 0.28)',
                  }}
                >
                  <span>🐉🔥</span>
                  <span>חיבור מילים</span>
                </button>
              )}
              {onLaunchSpelling && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLaunchSpelling();
                  }}
                  style={{
                    border: 'none',
                    borderRadius: '15px',
                    padding: '0.72rem 0.75rem',
                    background: 'linear-gradient(135deg, #4f46e5, #007AFF)',
                    color: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    boxShadow: '0 6px 16px rgba(79, 70, 229, 0.28)',
                  }}
                >
                  <span>🔤</span>
                  <span>הרכב להכתבה</span>
                </button>
              )}
            </div>
          )}

          {/* Add / Scan Card */}
          <div
            style={{
              flexShrink: 0,
              background: '#ffffff',
              borderRadius: '18px',
              padding: '0.85rem',
              boxShadow: '0 2px 10px rgba(15, 23, 42, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a' }}>
                ➕ הוסף מילים או סרוק דף מבחן נוסף
              </span>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.72rem', fontWeight: 800, color: '#475569' }}>
                <span>📅 יעד:</span>
                <input
                  type="date"
                  value={newExamDate}
                  onChange={(e) => setNewExamDate(e.target.value)}
                  style={{
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    padding: '2px 6px',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    background: '#f8fafc',
                    color: '#0f172a',
                  }}
                />
              </label>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf,.pdf"
              onChange={handleScanSheet}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              disabled={scanning || saving}
              onClick={() => fileInputRef.current?.click()}
              style={{
                width: '100%',
                border: 'none',
                borderRadius: '12px',
                padding: '0.62rem 0.9rem',
                background: scanning ? '#94a3b8' : 'linear-gradient(135deg, #4f46e5, #007AFF)',
                color: '#ffffff',
                fontSize: '0.82rem',
                fontWeight: 900,
                cursor: scanning ? 'wait' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.45rem',
              }}
            >
              <span>{scanning ? '⏳' : '📸'}</span>
              <span>{scanning ? 'AI מפענח מילים מהדף...' : 'סרוק דף מילים נוסף (תמונה / PDF עם AI)'}</span>
            </button>

            <div style={{ display: 'flex', gap: '0.38rem' }}>
              <input
                type="text"
                dir="ltr"
                placeholder="English word"
                value={newEn}
                onChange={(e) => setNewEn(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '0.48rem 0.65rem',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                }}
              />
              <input
                type="text"
                placeholder="תרגום לעברית"
                value={newHe}
                onChange={(e) => setNewHe(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAddManual();
                }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '0.48rem 0.65rem',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                }}
              />
              <button
                type="button"
                disabled={saving || !newEn.trim() || !newHe.trim()}
                onClick={() => void handleAddManual()}
                style={{
                  border: 'none',
                  borderRadius: '10px',
                  padding: '0 0.85rem',
                  background: newEn.trim() && newHe.trim() ? '#007AFF' : '#cbd5e1',
                  color: '#ffffff',
                  fontSize: '0.8rem',
                  fontWeight: 900,
                  cursor: newEn.trim() && newHe.trim() ? 'pointer' : 'not-allowed',
                  whiteSpace: 'nowrap',
                }}
              >
                + הוסף
              </button>
            </div>

            {statusBanner && (
              <div
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  padding: '0.48rem 0.7rem',
                  borderRadius: '10px',
                  background: statusBanner.ok ? '#ecfdf5' : '#fef2f2',
                  border: `1px solid ${statusBanner.ok ? '#86efac' : '#fecaca'}`,
                  color: statusBanner.ok ? '#065f46' : '#b91c1c',
                }}
              >
                {statusBanner.text}
              </div>
            )}
          </div>

          {/* Search bar (handy once cumulative list grows to 30-150 words!) */}
          {customVocab.length > 6 && (
            <input
              type="search"
              placeholder={`🔍 חפש מתוך ${customVocab.length} מילים (באנגלית או בעברית)...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                flexShrink: 0,
                width: '100%',
                padding: '0.58rem 0.85rem',
                borderRadius: '14px',
                border: '1px solid #d1d5db',
                background: '#ffffff',
                fontSize: '0.84rem',
                fontWeight: 700,
                boxSizing: 'border-box',
              }}
            />
          )}

          {/* Grouped Word Lists — ALL WORDS SHOWN, ZERO TRUNCATION! */}
          {allGroups.length === 0 ? (
            <div
              style={{
                background: '#ffffff',
                borderRadius: '18px',
                padding: '2rem 1rem',
                textAlign: 'center',
                color: '#64748b',
                fontSize: '0.86rem',
                fontWeight: 700,
              }}
            >
              {searchQuery.trim()
                ? 'לא נמצאו מילים התואמות לחיפוש.'
                : 'עדיין לא נוספו מילים אישיות. סרוק דף הכתבה למעלה או הוסף ידנית!'}
            </div>
          ) : (
            allGroups.map((group) => (
              <div
                key={group.id}
                style={{
                  flexShrink: 0,
                  background: '#ffffff',
                  borderRadius: '18px',
                  border: `1.5px solid ${group.accentBorder}`,
                  overflow: 'hidden',
                  boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                }}
              >
                <div
                  style={{
                    background: group.accentBg,
                    padding: '0.7rem 0.9rem',
                    borderBottom: `1px solid ${group.accentBorder}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.2rem',
                  }}
                >
                  <div style={{ fontSize: '0.72rem', fontWeight: 900, color: group.accentText }}>
                    {group.badge}
                  </div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
                    {group.title}
                  </div>
                  <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#475569' }}>
                    {group.subtitle}
                  </div>
                  {typeof group.masteryPercent === 'number' && (
                    <div
                      style={{
                        marginTop: '4px',
                        height: '6px',
                        borderRadius: '999px',
                        background: 'rgba(15, 23, 42, 0.1)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${group.masteryPercent}%`,
                          height: '100%',
                          borderRadius: '999px',
                          background: group.masteryPercent >= 80 ? '#16a34a' : '#f59e0b',
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Every single word row — numbered 1..N so parent sees 14/14 instantly! */}
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {group.words.map((word, idx) => {
                    const key = word.en.toLowerCase();
                    const isMastered = masteredSet.has(key);
                    const isWeak = weakSet.has(key);
                    const isEditing = editingKey === key;

                    return (
                      <div
                        key={`${group.id}_${key}_${idx}`}
                        style={{
                          padding: '0.62rem 0.85rem',
                          borderBottom: idx < group.words.length - 1 ? '0.5px solid #E5E5EA' : 'none',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.45rem',
                        }}
                      >
                        {isEditing ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              <input
                                type="text"
                                dir="ltr"
                                value={editEn}
                                onChange={(e) => setEditEn(e.target.value)}
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  padding: '0.42rem 0.6rem',
                                  borderRadius: '9px',
                                  border: '1.5px solid #007AFF',
                                  fontSize: '0.82rem',
                                  fontWeight: 800,
                                }}
                              />
                              <input
                                type="text"
                                value={editHe}
                                onChange={(e) => setEditHe(e.target.value)}
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  padding: '0.42rem 0.6rem',
                                  borderRadius: '9px',
                                  border: '1.5px solid #007AFF',
                                  fontSize: '0.82rem',
                                  fontWeight: 800,
                                }}
                              />
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                              <input
                                type="date"
                                value={editDate}
                                onChange={(e) => setEditDate(e.target.value)}
                                style={{
                                  border: '1px solid #cbd5e1',
                                  borderRadius: '8px',
                                  padding: '3px 6px',
                                  fontSize: '0.73rem',
                                  fontWeight: 700,
                                }}
                              />
                              <div style={{ display: 'flex', gap: '0.35rem' }}>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleSaveEdit(word.en)}
                                  style={{
                                    border: 'none',
                                    borderRadius: '9px',
                                    padding: '0.35rem 0.75rem',
                                    background: '#16a34a',
                                    color: '#ffffff',
                                    fontSize: '0.75rem',
                                    fontWeight: 900,
                                    cursor: 'pointer',
                                  }}
                                >
                                  ✓ שמור
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingKey(null)}
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '9px',
                                    padding: '0.35rem 0.65rem',
                                    background: '#ffffff',
                                    color: '#475569',
                                    fontSize: '0.75rem',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                  }}
                                >
                                  ביטול
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span
                              style={{
                                width: '22px',
                                height: '22px',
                                borderRadius: '7px',
                                background: '#f1f5f9',
                                color: '#64748b',
                                fontSize: '0.7rem',
                                fontWeight: 900,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              {idx + 1}
                            </span>

                            <button
                              type="button"
                              onClick={() => {
                                setSpeakingWord(key);
                                speakEnglish(word.en, () => setSpeakingWord(null));
                              }}
                              title="השמע הגייה באנגלית"
                              style={{
                                width: '28px',
                                height: '28px',
                                borderRadius: '8px',
                                border: '1px solid #bfdbfe',
                                background: speakingWord === key ? '#2563eb' : '#eff6ff',
                                color: speakingWord === key ? '#ffffff' : '#1d4ed8',
                                fontSize: '0.78rem',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              🔊
                            </button>

                            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '1px' }}>
                              <div
                                dir="ltr"
                                style={{
                                  fontSize: '0.88rem',
                                  fontWeight: 900,
                                  color: '#0f172a',
                                  textAlign: 'right',
                                  wordBreak: 'break-word',
                                }}
                              >
                                {word.en}
                              </div>
                              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>
                                {word.he}
                              </div>
                            </div>

                            <span
                              style={{
                                fontSize: '0.66rem',
                                fontWeight: 900,
                                padding: '2px 7px',
                                borderRadius: '999px',
                                flexShrink: 0,
                                background: isMastered ? '#dcfce7' : isWeak ? '#fee2e2' : '#f1f5f9',
                                color: isMastered ? '#15803d' : isWeak ? '#b91c1c' : '#64748b',
                              }}
                            >
                              {isMastered ? '✅ שולט' : isWeak ? '⚠️ לחיזוק' : '🆕 חדש'}
                            </span>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingKey(key);
                                setEditEn(word.en);
                                setEditHe(word.he);
                                setEditDate(word.examDate || '');
                              }}
                              title="ערוך מילה"
                              style={{
                                border: 'none',
                                background: 'transparent',
                                cursor: 'pointer',
                                fontSize: '0.82rem',
                                padding: '3px',
                              }}
                            >
                              ✏️
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleDeleteWord(word.en)}
                              title="מחק מילה"
                              style={{
                                border: 'none',
                                background: 'transparent',
                                cursor: 'pointer',
                                fontSize: '0.82rem',
                                padding: '3px',
                              }}
                            >
                              🗑️
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(content, document.body);
};
