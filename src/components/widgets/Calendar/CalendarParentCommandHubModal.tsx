'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CalendarEventItem } from '@/types/calendar';
import type { StandaloneCalendarLayer } from '@/services/calendarLayerService';
import { computeEventKidsXp } from '@/services/calendarLayerService';
import { GRADE_BAND_META, type KidsGradeBand } from '@/utils/kidsStudyEngine';
import {
  formatHebrewExamDate,
  partitionVocabByExamDate,
  type KidsCustomVocabItem,
} from '@/utils/kidsExamPriorityEngine';
import {
  deduplicateVocabPairs,
  fetchCommunityVocabForGrade,
} from '@/services/kidsCommunityVocabService';
import {
  calculateParentGoalForecast,
  KIDS_REWARD_MENU_ROWS,
} from '@/utils/kidsEconomyEngine';
import { APP_VERSION } from '@/constants/version';

interface CalendarParentCommandHubModalProps {
  layer: StandaloneCalendarLayer;
  events: CalendarEventItem[];
  onApproveEvent: (ev: CalendarEventItem, xpVal: number) => Promise<void>;
  onRejectEvent: (ev: CalendarEventItem) => Promise<void>;
  onCreateExamWithWords: (params: {
    examDate: string;
    examTitle: string;
    words: Array<{ en: string; he: string }>;
  }) => Promise<void>;
  onUpdateGoalXp: (nextGoalXp: number) => Promise<void>;
  onOpenVocabBank: () => void;
  onOpenKidProfile: (kidUid: string, kidName: string) => void;
  onOpenLayerSettings: () => void;
  onOpenCurriculum: () => void;
  onClose: () => void;
}

const GRADE_OPTIONS: KidsGradeBand[] = ['g1_2', 'g3_4', 'g5_6', 'g7_9', 'g10_12'];

export const CalendarParentCommandHubModal: React.FC<CalendarParentCommandHubModalProps> = ({
  layer,
  events,
  onApproveEvent,
  onRejectEvent,
  onCreateExamWithWords,
  onUpdateGoalXp,
  onOpenVocabBank,
  onOpenKidProfile,
  onOpenLayerSettings,
  onOpenCurriculum,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'vocab_builder' | 'goals' | 'approvals'>('overview');
  const [vocabSubTab, setVocabSubTab] = useState<'kid_exams' | 'community'>('community');

  // Non-owner children in this layer
  const kidEntries = useMemo(() => {
    const progMap = layer.kidsProgressByUser || {};
    const members = layer.members || [];
    const ids = new Set<string>();
    members.forEach((m) => {
      if (m.id && m.id !== layer.ownerId && m.role !== 'owner') ids.add(m.id);
    });
    Object.keys(progMap).forEach((uid) => {
      if (uid !== layer.ownerId) ids.add(uid);
    });
    return Array.from(ids).map((uid) => {
      const m = members.find((x) => x.id === uid);
      return {
        uid,
        name: m?.name || layer.title || 'הילד',
        progress: progMap[uid] || { xp: 0, streakDays: 0, completedCount: 0, masteredWords: [], weakWords: [] },
      };
    });
  }, [layer]);

  const [selectedKidUid, setSelectedKidUid] = useState<string>(() => kidEntries[0]?.uid || '');
  const activeKid = kidEntries.find((k) => k.uid === selectedKidUid) || kidEntries[0];

  // Pending parent-approval events for this kids layer
  const pendingApprovalEvents = useMemo(
    () =>
      events.filter(
        (ev) =>
          ev.spaceId === `layer:${layer.id}` &&
          ev.kidsCompletionStatus === 'pending_parent'
      ),
    [events, layer.id]
  );

  // Community Word Bank state (Checkbox Exam Builder!)
  const [communityGrade, setCommunityGrade] = useState<KidsGradeBand>(layer.kidsStudyGrade || 'g5_6');
  const [communityWords, setCommunityWords] = useState<Array<{ en: string; he: string }>>([]);
  const [loadingCommunity, setLoadingCommunity] = useState(false);
  const [communitySearch, setCommunitySearch] = useState('');
  const [selectedWordKeys, setSelectedWordKeys] = useState<Set<string>>(new Set());
  const [newExamDate, setNewExamDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [newExamTitle, setNewExamTitle] = useState<string>('מבחן הכתבה באנגלית');
  const [creatingExam, setCreatingExam] = useState(false);
  const [builderToast, setBuilderToast] = useState<string>('');

  useEffect(() => {
    if (activeTab !== 'vocab_builder' || vocabSubTab !== 'community') return;
    let alive = true;
    setLoadingCommunity(true);
    fetchCommunityVocabForGrade(communityGrade)
      .then((list) => {
        if (!alive) return;
        // Merge community words with this layer's own custom words so parents always have rich choices!
        const ownPairs = (layer.kidsCustomVocab || []).map((w) => ({ en: w.en, he: w.he }));
        const { merged } = deduplicateVocabPairs(
          ownPairs as KidsCustomVocabItem[],
          list as KidsCustomVocabItem[]
        );
        setCommunityWords(merged.map((w) => ({ en: w.en, he: w.he })));
      })
      .finally(() => {
        if (alive) setLoadingCommunity(false);
      });
    return () => {
      alive = false;
    };
  }, [activeTab, vocabSubTab, communityGrade, layer.kidsCustomVocab]);

  const filteredCommunityWords = useMemo(() => {
    const q = communitySearch.trim().toLowerCase();
    if (!q) return communityWords;
    return communityWords.filter(
      (w) => w.en.toLowerCase().includes(q) || w.he.toLowerCase().includes(q)
    );
  }, [communityWords, communitySearch]);

  const examPartition = useMemo(
    () =>
      partitionVocabByExamDate(
        layer.kidsCustomVocab || [],
        activeKid?.progress?.masteredWords || [],
        activeKid?.progress?.weakWords || []
      ),
    [layer.kidsCustomVocab, activeKid]
  );

  const goalXp = Number(layer.kidsRewardGoalXp || 200);
  const currentXp = Number(activeKid?.progress?.xp || 0);
  const forecast = useMemo(() => {
    const log = Array.isArray((activeKid?.progress as any)?.studyAttemptLog)
      ? (activeKid?.progress as any).studyAttemptLog
      : [];
    const byDay = new Map<string, number>();
    for (const entry of log) {
      const k = String(entry?.at || '').slice(0, 10);
      if (!k) continue;
      byDay.set(k, (byDay.get(k) || 0) + Number(entry?.xpEarned || 0));
    }
    return calculateParentGoalForecast({
      goalXp,
      currentXp,
      deadlineYmd: layer.kidsRewardDeadline || undefined,
      recentDailyXpSamples: Array.from(byDay.values()).slice(-14),
      streakDays: Number(activeKid?.progress?.streakDays || 0),
    });
  }, [goalXp, currentXp, layer.kidsRewardDeadline, activeKid]);

  const toggleWordSelection = (en: string) => {
    const key = en.trim().toLowerCase();
    setSelectedWordKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleBuildExamFromCommunity = async () => {
    if (selectedWordKeys.size === 0 || !newExamDate || creatingExam) return;
    const chosen = communityWords.filter((w) => selectedWordKeys.has(w.en.trim().toLowerCase()));
    if (chosen.length === 0) return;
    setCreatingExam(true);
    setBuilderToast('');
    try {
      await onCreateExamWithWords({
        examDate: newExamDate,
        examTitle: newExamTitle.trim() || 'מבחן הכתבה באנגלית',
        words: chosen,
      });
      setSelectedWordKeys(new Set());
      setBuilderToast(`✅ נוצרה הכתבה עם ${chosen.length} מילים לתאריך ${formatHebrewExamDate(newExamDate)} ונשמרה ביומן!`);
      setVocabSubTab('kid_exams');
    } finally {
      setCreatingExam(false);
    }
  };

  if (typeof document === 'undefined') return null;

  const progressPct = Math.min(100, Math.round((currentXp / Math.max(1, goalXp)) * 100));

  return createPortal(
    <div
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000002,
        background: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '560px',
          height: '92dvh',
          background: '#F2F2F7',
          borderTopLeftRadius: '26px',
          borderTopRightRadius: '26px',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 -12px 40px rgba(15,23,42,0.28)',
        }}
      >
        {/* Apple-Style Top Header */}
        <div
          style={{
            background: '#ffffff',
            padding: '0.65rem 1rem 0.7rem',
            borderBottom: '1px solid #e2e8f0',
            flexShrink: 0,
          }}
        >
          <div style={{ width: '38px', height: '4px', borderRadius: '999px', background: '#cbd5e1', margin: '0 auto 0.5rem' }} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span>🧭 מרכז ההורה</span>
                <span style={{ fontSize: '0.66rem', fontWeight: 800, color: '#64748b', background: '#f1f5f9', padding: '1px 7px', borderRadius: '999px' }}>
                  {layer.title} • {APP_VERSION}
                </span>
              </div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>
                שליטה מלאה: ניתוח למידה, בונה הכתבות, יעדים ואישורים במקום אחד
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                border: 'none',
                background: '#E5E5EA',
                color: '#1c1c1e',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>

          {/* Child Switcher (when multiple kids share the layer) */}
          {kidEntries.length > 1 && (
            <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.5rem', overflowX: 'auto' }}>
              {kidEntries.map((k) => (
                <button
                  key={k.uid}
                  type="button"
                  onClick={() => setSelectedKidUid(k.uid)}
                  style={{
                    border: selectedKidUid === k.uid ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                    background: selectedKidUid === k.uid ? '#eef2ff' : '#ffffff',
                    color: selectedKidUid === k.uid ? '#3730a3' : '#475569',
                    borderRadius: '999px',
                    padding: '4px 12px',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  👦 {k.name}
                </button>
              ))}
            </div>
          )}

          {/* 4 Clean Segmented Tabs */}
          <div
            style={{
              marginTop: '0.6rem',
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: '3px',
              background: '#E5E5EA',
              padding: '3px',
              borderRadius: '12px',
            }}
          >
            {[
              { id: 'overview' as const, label: '👦 ניתוח' },
              { id: 'vocab_builder' as const, label: '📚 הכתבות' },
              { id: 'goals' as const, label: '🎯 יעד' },
              {
                id: 'approvals' as const,
                label: pendingApprovalEvents.length > 0 ? `✅ אישורים (${pendingApprovalEvents.length})` : '✅ אישורים',
              },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                style={{
                  border: 'none',
                  borderRadius: '9px',
                  padding: '0.42rem 0.2rem',
                  fontSize: '0.72rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  background: activeTab === t.id ? '#ffffff' : 'transparent',
                  color: activeTab === t.id ? '#007AFF' : '#3c3c43',
                  boxShadow: activeTab === t.id ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '0.85rem 0.9rem max(1.6rem, env(safe-area-inset-bottom))',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          {/* TAB 1: CHILD OVERVIEW & ANALYTICS */}
          {activeTab === 'overview' && (
            <>
              <div style={{ background: '#ffffff', borderRadius: '18px', padding: '0.9rem', boxShadow: '0 1px 3px rgba(15,23,42,0.06)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
                      🏆 {activeKid?.name || layer.title} — {layer.kidsRewardTitle || 'פרס מיוחד'}
                    </div>
                    <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b' }}>
                      {currentXp.toLocaleString('he-IL')} / {goalXp.toLocaleString('he-IL')} ⭐ ({progressPct}%) • 🔥 רצף {activeKid?.progress?.streakDays || 0} ימים
                    </div>
                  </div>
                  <span style={{ fontSize: '0.7rem', fontWeight: 900, padding: '3px 9px', borderRadius: '999px', background: forecast.realismBg, color: forecast.realismColor }}>
                    {forecast.realismLabel}
                  </span>
                </div>
                <div style={{ height: '10px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
                  <div style={{ width: `${progressPct}%`, height: '100%', background: 'linear-gradient(90deg, #4f46e5, #10b981)', borderRadius: '999px' }} />
                </div>
                {activeKid && (
                  <button
                    type="button"
                    onClick={() => onOpenKidProfile(activeKid.uid, activeKid.name)}
                    style={{
                      marginTop: '0.65rem',
                      width: '100%',
                      padding: '0.55rem',
                      borderRadius: '12px',
                      border: '1px solid #c7d2fe',
                      background: '#eef2ff',
                      color: '#3730a3',
                      fontWeight: 900,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    📊 פתח דוח מפורט (זמן שהייה, שאלות שנענו וגרף יומי)
                  </button>
                )}
              </div>

              {/* Mastered vs Weak Words */}
              <div style={{ background: '#ffffff', borderRadius: '18px', padding: '0.9rem', boxShadow: '0 1px 3px rgba(15,23,42,0.06)', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>
                  🧠 שליטה במילים (מה למד vs מה דורש חיזוק)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                  <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '13px', padding: '0.65rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 900, color: '#166534' }}>✅ מילים בשליטה</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#15803d' }}>
                      {(activeKid?.progress?.masteredWords || []).length}
                    </div>
                  </div>
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '13px', padding: '0.65rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 900, color: '#991b1b' }}>🔴 דורשות חיזוק</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#dc2626' }}>
                      {(activeKid?.progress?.weakWords || []).length}
                    </div>
                  </div>
                </div>
                {(activeKid?.progress?.weakWords || []).length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                    {(activeKid?.progress?.weakWords || []).slice(0, 12).map((w) => (
                      <span key={w} style={{ fontSize: '0.72rem', fontWeight: 800, background: '#fee2e2', color: '#991b1b', padding: '2px 8px', borderRadius: '999px' }}>
                        {w}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* TAB 2: VOCAB BANK & COMMUNITY EXAM BUILDER */}
          {activeTab === 'vocab_builder' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', background: '#E5E5EA', padding: '3px', borderRadius: '12px' }}>
                <button
                  type="button"
                  onClick={() => setVocabSubTab('community')}
                  style={{
                    border: 'none',
                    borderRadius: '9px',
                    padding: '0.42rem',
                    fontSize: '0.74rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    background: vocabSubTab === 'community' ? '#ffffff' : 'transparent',
                    color: vocabSubTab === 'community' ? '#4f46e5' : '#475569',
                  }}
                >
                  🌐 בנה הכתבה ממאגר מילים
                </button>
                <button
                  type="button"
                  onClick={() => setVocabSubTab('kid_exams')}
                  style={{
                    border: 'none',
                    borderRadius: '9px',
                    padding: '0.42rem',
                    fontSize: '0.74rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    background: vocabSubTab === 'kid_exams' ? '#ffffff' : 'transparent',
                    color: vocabSubTab === 'kid_exams' ? '#4f46e5' : '#475569',
                  }}
                >
                  📝 ההכתבות של {activeKid?.name || 'הילד'} ({(layer.kidsCustomVocab || []).length})
                </button>
              </div>

              {builderToast && (
                <div style={{ background: '#dcfce7', border: '1px solid #86efac', color: '#166534', borderRadius: '12px', padding: '0.6rem 0.75rem', fontSize: '0.78rem', fontWeight: 900 }}>
                  {builderToast}
                </div>
              )}

              {vocabSubTab === 'community' ? (
                <div style={{ background: '#ffffff', borderRadius: '18px', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.6rem', boxShadow: '0 1px 3px rgba(15,23,42,0.06)' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a' }}>
                    ☑️ סמן מילים מהמאגר לבניית הכתבה חדשה + שיוך לתאריך
                  </div>
                  {/* Grade Band Filter */}
                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    {GRADE_OPTIONS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setCommunityGrade(g)}
                        style={{
                          padding: '4px 9px',
                          borderRadius: '999px',
                          border: communityGrade === g ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                          background: communityGrade === g ? '#eef2ff' : '#f8fafc',
                          color: communityGrade === g ? '#3730a3' : '#475569',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {GRADE_BAND_META[g].label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={communitySearch}
                    onChange={(e) => setCommunitySearch(e.target.value)}
                    placeholder="🔍 חפש מילה באנגלית או בעברית..."
                    style={{ padding: '0.5rem 0.7rem', borderRadius: '11px', border: '1px solid #cbd5e1', fontSize: '0.8rem', background: '#f8fafc' }}
                  />
                  {/* Word Checkboxes */}
                  <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {loadingCommunity ? (
                      <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.78rem', color: '#64748b' }}>⏳ טוען מילים...</div>
                    ) : filteredCommunityWords.length === 0 ? (
                      <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.78rem', color: '#64748b' }}>אין עדיין מילים בשכבה זו. סרוק דף מילים כדי להוסיף!</div>
                    ) : (
                      filteredCommunityWords.map((w) => {
                        const checked = selectedWordKeys.has(w.en.trim().toLowerCase());
                        return (
                          <label
                            key={w.en}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.5rem',
                              padding: '0.45rem 0.6rem',
                              borderRadius: '10px',
                              border: checked ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                              background: checked ? '#eef2ff' : '#ffffff',
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleWordSelection(w.en)}
                                style={{ width: '17px', height: '17px', accentColor: '#4f46e5' }}
                              />
                              <span style={{ fontWeight: 900, fontSize: '0.82rem', color: '#0f172a', direction: 'ltr' }}>{w.en}</span>
                            </div>
                            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#475569' }}>{w.he}</span>
                          </label>
                        );
                      })
                    )}
                  </div>

                  {/* Exam Date & Create Button */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', paddingTop: '0.3rem', borderTop: '1px solid #f1f5f9' }}>
                    <input
                      type="text"
                      value={newExamTitle}
                      onChange={(e) => setNewExamTitle(e.target.value)}
                      placeholder="שם ההכתבה"
                      style={{ padding: '0.45rem 0.6rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.76rem', fontWeight: 700 }}
                    />
                    <input
                      type="date"
                      value={newExamDate}
                      onChange={(e) => setNewExamDate(e.target.value)}
                      style={{ padding: '0.45rem 0.6rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.76rem', fontWeight: 700 }}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={selectedWordKeys.size === 0 || creatingExam}
                    onClick={() => void handleBuildExamFromCommunity()}
                    style={{
                      width: '100%',
                      padding: '0.68rem',
                      borderRadius: '13px',
                      border: 'none',
                      background: selectedWordKeys.size > 0 ? 'linear-gradient(135deg, #4f46e5, #2563eb)' : '#cbd5e1',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.84rem',
                      cursor: selectedWordKeys.size > 0 ? 'pointer' : 'not-allowed',
                    }}
                  >
                    {creatingExam ? '⏳ יוצר הכתבה...' : `➕ בנה הכתבה ליומן (${selectedWordKeys.size} מילים נבחרו)`}
                  </button>
                </div>
              ) : (
                <div style={{ background: '#ffffff', borderRadius: '18px', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  {[examPartition.nearestExam, ...examPartition.upcomingExams, ...examPartition.pastArchive]
                    .filter(Boolean)
                    .map((g) => (
                      <div key={g!.key} style={{ border: '1px solid #e2e8f0', borderRadius: '13px', padding: '0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a' }}>{g!.examTitle}</div>
                          <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b' }}>
                            {g!.examDate ? formatHebrewExamDate(g!.examDate) : 'ללא תאריך'} • {g!.words.length} מילים • שליטה {g!.masteryPercent}%
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={onOpenVocabBank}
                          style={{ border: '1px solid #86efac', background: '#ecfdf5', color: '#065f46', borderRadius: '9px', padding: '4px 10px', fontSize: '0.72rem', fontWeight: 900, cursor: 'pointer' }}
                        >
                          ערוך
                        </button>
                      </div>
                    ))}
                  <button
                    type="button"
                    onClick={onOpenVocabBank}
                    style={{ width: '100%', padding: '0.6rem', borderRadius: '12px', border: '1px solid #c7d2fe', background: '#eef2ff', color: '#3730a3', fontWeight: 900, fontSize: '0.8rem', cursor: 'pointer' }}
                  >
                    📷 סרוק דף מילים חדש (AI) / ערוך מאגר מלא
                  </button>
                </div>
              )}
            </>
          )}

          {/* TAB 3: GOALS, FORECAST & SETTINGS */}
          {activeTab === 'goals' && (
            <div style={{ background: '#ffffff', borderRadius: '18px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>🎯 תחזית יעד ותפריט שווי</span>
                <span style={{ fontSize: '0.7rem', fontWeight: 900, padding: '2px 8px', borderRadius: '999px', background: forecast.realismBg, color: forecast.realismColor }}>
                  {forecast.realismLabel}
                </span>
              </div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>
                יעד נוכחי: <strong>{goalXp.toLocaleString('he-IL')} ⭐</strong> • קצב משוער: <strong>~{forecast.avgDailyXp} ⭐/יום</strong> • צפי הגעה: <strong>~{forecast.projectedDays} ימים</strong>
              </div>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {[
                  { label: `רגוע (${forecast.recommendedRelaxed.toLocaleString('he-IL')}⭐)`, val: forecast.recommendedRelaxed },
                  { label: `מאוזן 🎯 (${forecast.recommendedBalanced.toLocaleString('he-IL')}⭐)`, val: forecast.recommendedBalanced },
                  { label: `מאתגר (${forecast.recommendedChallenge.toLocaleString('he-IL')}⭐)`, val: forecast.recommendedChallenge },
                ].map((r) => (
                  <button
                    key={r.label}
                    type="button"
                    onClick={() => void onUpdateGoalXp(r.val)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '10px',
                      border: goalXp === r.val ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                      background: goalXp === r.val ? '#eef2ff' : '#ffffff',
                      color: '#312e81',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', borderTop: '1px solid #f1f5f9', paddingTop: '0.5rem' }}>
                {KIDS_REWARD_MENU_ROWS.map((row) => (
                  <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', padding: '4px 6px', background: '#f8fafc', borderRadius: '8px' }}>
                    <span style={{ fontWeight: 700, color: '#1e293b' }}>{row.icon} {row.label}</span>
                    <span style={{ fontWeight: 900, color: '#5b21b6' }}>{row.xpText}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                <button type="button" onClick={onOpenCurriculum} style={{ padding: '0.58rem', borderRadius: '12px', border: '1px solid #c7d2fe', background: '#eef2ff', color: '#3730a3', fontWeight: 900, fontSize: '0.76rem', cursor: 'pointer' }}>
                  📚 מסלול למידה וחיזוק
                </button>
                <button type="button" onClick={onOpenLayerSettings} style={{ padding: '0.58rem', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontWeight: 900, fontSize: '0.76rem', cursor: 'pointer' }}>
                  ⚙️ הגדרות פרס ושכבה
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: PENDING PARENT APPROVALS */}
          {activeTab === 'approvals' && (
            <div style={{ background: '#ffffff', borderRadius: '18px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>
                ✅ משימות שממתינות לאישור שלך ({pendingApprovalEvents.length})
              </div>
              {pendingApprovalEvents.length === 0 ? (
                <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.78rem', color: '#64748b' }}>
                  אין כרגע משימות הממתינות לאישור 🎉
                </div>
              ) : (
                pendingApprovalEvents.map((ev) => {
                  const xpVal = computeEventKidsXp(ev, layer);
                  return (
                    <div key={ev.id} style={{ border: '1px solid #fde68a', background: '#fffbeb', borderRadius: '13px', padding: '0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <div>
                        <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a' }}>{ev.title}</div>
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#92400e' }}>
                          {ev.date} • +{xpVal} ⭐
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          type="button"
                          onClick={() => void onApproveEvent(ev, xpVal)}
                          style={{ border: 'none', borderRadius: '9px', padding: '5px 10px', background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.74rem', cursor: 'pointer' }}
                        >
                          ✓ אשר
                        </button>
                        <button
                          type="button"
                          onClick={() => void onRejectEvent(ev)}
                          style={{ border: '1px solid #fca5a5', borderRadius: '9px', padding: '5px 8px', background: '#ffffff', color: '#dc2626', fontWeight: 900, fontSize: '0.74rem', cursor: 'pointer' }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
