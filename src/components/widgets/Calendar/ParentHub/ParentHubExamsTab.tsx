'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { StandaloneCalendarLayer } from '@/services/calendarLayerService';
import { GRADE_BAND_META, type KidsGradeBand } from '@/utils/kidsStudyEngine';
import {
  formatHebrewExamDate,
  partitionVocabByExamDate,
  type KidsCustomVocabItem,
} from '@/utils/kidsExamPriorityEngine';
import {
  deduplicateVocabPairs,
  fetchCommunityExamTemplates,
  fetchCommunityVocabForGrade,
  publishCommunityExamTemplate,
  type CommunityExamTemplate,
} from '@/services/kidsCommunityVocabService';
import { speakEnglish } from '../StudyPromptDisplay';
import { ParentHubMonthlyPlanner } from './ParentHubMonthlyPlanner';

export type ExamsSubView =
  | { kind: 'list' }
  | { kind: 'detail'; layerId: string; examDate: string; examTitle: string }
  | { kind: 'builder'; preloadedWords?: Array<{ en: string; he: string }>; preloadedTitle?: string }
  | { kind: 'monthly' }
  | { kind: 'community_exams' };

interface ParentHubExamsTabProps {
  ownedKidsLayers: StandaloneCalendarLayer[];
  subView: ExamsSubView;
  onChangeSubView: (next: ExamsSubView) => void;
  onCreateExamForLayers: (params: {
    targetLayerIds: string[];
    examDate: string;
    examTitle: string;
    words: Array<{ en: string; he: string }>;
  }) => Promise<void>;
  onSaveLayerVocab: (layerId: string, nextVocab: KidsCustomVocabItem[]) => Promise<void>;
  onScanVocabPhoto: (layer: StandaloneCalendarLayer) => void;
}

const GRADE_OPTIONS: KidsGradeBand[] = ['g1_2', 'g3_4', 'g5_6', 'g7_9', 'g10_12'];

export const ParentHubExamsTab: React.FC<ParentHubExamsTabProps> = ({
  ownedKidsLayers,
  subView,
  onChangeSubView,
  onCreateExamForLayers,
  onSaveLayerVocab,
  onScanVocabPhoto,
}) => {
  const [showNewChoice, setShowNewChoice] = useState(false);

  // Builder state
  const primaryLayer = ownedKidsLayers[0];
  const [selectedLayerIds, setSelectedLayerIds] = useState<Set<string>>(
    () => new Set(ownedKidsLayers.map((l) => l.id))
  );
  const [communityGrade, setCommunityGrade] = useState<KidsGradeBand>(
    primaryLayer?.kidsStudyGrade || 'g5_6'
  );
  const [communityWords, setCommunityWords] = useState<Array<{ en: string; he: string }>>([]);
  const [loadingCommunity, setLoadingCommunity] = useState(false);
  const [communityTemplates, setCommunityTemplates] = useState<CommunityExamTemplate[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [communitySearch, setCommunitySearch] = useState('');
  const [selectedWordKeys, setSelectedWordKeys] = useState<Set<string>>(new Set());
  const [newExamDate, setNewExamDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [newExamTitle, setNewExamTitle] = useState<string>('מבחן הכתבה באנגלית');
  const [creatingExam, setCreatingExam] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  // Inline detail edit state
  const [newWordEn, setNewWordEn] = useState('');
  const [newWordHe, setNewWordHe] = useState('');
  const [editingWordKey, setEditingWordKey] = useState<string | null>(null);
  const [editEn, setEditEn] = useState('');
  const [editHe, setEditHe] = useState('');

  // Preload words when entering builder from "⚡ צור הכתבת חיזוק"
  useEffect(() => {
    if (subView.kind === 'builder' && subView.preloadedWords && subView.preloadedWords.length > 0) {
      const nextKeys = new Set(subView.preloadedWords.map((w) => w.en.trim().toLowerCase()));
      setSelectedWordKeys(nextKeys);
      if (subView.preloadedTitle) setNewExamTitle(subView.preloadedTitle);
    }
  }, [subView]);

  // Load community words when builder is active
  useEffect(() => {
    if (subView.kind !== 'builder') return;
    let alive = true;
    setLoadingCommunity(true);
    fetchCommunityVocabForGrade(communityGrade)
      .then((list) => {
        if (!alive) return;
        const ownPairs: KidsCustomVocabItem[] = [];
        ownedKidsLayers.forEach((l) => {
          (l.kidsCustomVocab || []).forEach((w) => ownPairs.push({ en: w.en, he: w.he }));
        });
        const preloaded = (subView.preloadedWords || []).map((w) => ({ en: w.en, he: w.he }));
        const { merged } = deduplicateVocabPairs(
          [...preloaded, ...ownPairs],
          list.map((w) => ({ en: w.en, he: w.he }))
        );
        setCommunityWords(merged.map((w) => ({ en: w.en, he: w.he })));
      })
      .finally(() => {
        if (alive) setLoadingCommunity(false);
      });
    return () => {
      alive = false;
    };
  }, [subView, communityGrade, ownedKidsLayers]);

  // Load whole shared community exam templates when browsing community library
  useEffect(() => {
    if (subView.kind !== 'community_exams') return;
    let alive = true;
    setLoadingTemplates(true);
    fetchCommunityExamTemplates(communityGrade)
      .then((list) => {
        if (alive) setCommunityTemplates(list);
      })
      .finally(() => {
        if (alive) setLoadingTemplates(false);
      });
    return () => {
      alive = false;
    };
  }, [subView, communityGrade]);

  // Build flat list of exams across all owned kids layers
  const examCards = useMemo(() => {
    const cards: Array<{
      layer: StandaloneCalendarLayer;
      examDate: string;
      examTitle: string;
      words: KidsCustomVocabItem[];
      masteredCount: number;
      isPast: boolean;
    }> = [];

    ownedKidsLayers.forEach((layer) => {
      const allVocab = Array.isArray(layer.kidsCustomVocab) ? layer.kidsCustomVocab : [];
      if (allVocab.length === 0) return;

      // Aggregate mastered words across kids in this layer
      const masteredSet = new Set<string>();
      Object.entries(layer.kidsProgressByUser || {}).forEach(([uid, prog]) => {
        if (uid === layer.ownerId) return;
        (prog?.masteredWords || []).forEach((w) => masteredSet.add(w.trim().toLowerCase()));
      });

      const part = partitionVocabByExamDate(allVocab);
      const pushExamGroup = (
        exDate: string,
        exTitle: string,
        exWords: KidsCustomVocabItem[],
        isPast: boolean
      ) => {
        if (!exWords || exWords.length === 0) return;
        const masteredCount = exWords.filter((w) => masteredSet.has(w.en.trim().toLowerCase())).length;
        cards.push({
          layer,
          examDate: exDate,
          examTitle: exTitle,
          words: exWords,
          masteredCount,
          isPast,
        });
      };

      // 1. Nearest active exam (CRITICAL — partitionVocabByExamDate places the #1 active exam in `nearestExam`!)
      if (part.nearestExam) {
        pushExamGroup(
          part.nearestExam.examDate || '',
          part.nearestExam.examTitle || (part.nearestExam.examDate ? 'הכתבה' : 'מילים אישיות פעילות'),
          part.nearestExam.words,
          false
        );
      }

      // 2. Subsequent upcoming exams
      part.upcomingExams.forEach((ex) => {
        pushExamGroup(ex.examDate || '', ex.examTitle || 'הכתבה', ex.words, false);
      });

      // 3. Unscheduled active words (only if nearestExam wasn't already the unscheduled group!)
      if (part.unscheduledWords.length > 0 && part.nearestExam?.status !== 'unscheduled') {
        pushExamGroup('', 'מילים אישיות פעילות', part.unscheduledWords, false);
      }

      // 4. Past archive exams
      part.pastArchive.slice(0, 6).forEach((ex) => {
        pushExamGroup(ex.examDate || '', ex.examTitle || 'הכתבה קודמת', ex.words, true);
      });
    });

    return cards;
  }, [ownedKidsLayers]);

  // ── SUB-VIEW: MONTHLY PLANNER (4-WEEK TEACHER / PARENT PLANNER) ───────────
  if (subView.kind === 'monthly') {
    return (
      <ParentHubMonthlyPlanner
        ownedKidsLayers={ownedKidsLayers}
        onPublishMonthlyExams={async (examsList) => {
          for (const ex of examsList) {
            await onCreateExamForLayers(ex);
            void publishCommunityExamTemplate({
              title: ex.examTitle,
              gradeBand: communityGrade,
              words: ex.words,
            });
          }
        }}
        onDone={() => onChangeSubView({ kind: 'list' })}
      />
    );
  }

  // ── SUB-VIEW: COMMUNITY WHOLE-EXAM LIBRARY (ADOPT IN 1 TAP!) ──────────────
  if (subView.kind === 'community_exams') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.85rem 0.9rem',
            boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
          }}
        >
          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>
            ספריית הכתבות מוכנות מהקהילה
          </div>
          <div style={{ fontSize: '0.74rem', fontWeight: 600, color: '#64748b' }}>
            בחר שכבת גיל כדי לצפות בהכתבות משותפות ולאמץ הכתבה שלמה ליומן בלחיצה אחת.
          </div>
          <div style={{ display: 'flex', gap: '0.3rem', overflowX: 'auto' }}>
            {GRADE_OPTIONS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setCommunityGrade(g)}
                style={{
                  border: communityGrade === g ? '1.5px solid #007AFF' : '1px solid #e2e8f0',
                  background: communityGrade === g ? '#eff6ff' : '#f8fafc',
                  color: communityGrade === g ? '#1d4ed8' : '#475569',
                  borderRadius: '999px',
                  padding: '0.26rem 0.65rem',
                  fontSize: '0.73rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {GRADE_BAND_META[g].label}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
          }}
        >
          {loadingTemplates ? (
            <div style={{ padding: '1.3rem', textAlign: 'center', fontSize: '0.8rem', color: '#64748b' }}>
              טוען הכתבות מהקהילה...
            </div>
          ) : communityTemplates.length === 0 ? (
            <div style={{ padding: '1.3rem 1rem', textAlign: 'center', fontSize: '0.8rem', color: '#64748b', fontWeight: 700 }}>
              עדיין אין הכתבות מוכנות בשכבה זו. כל הכתבה שתצור תתווסף אוטומטית (באופן אנונימי) לספרייה!
            </div>
          ) : (
            communityTemplates.map((tpl, idx) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() =>
                  onChangeSubView({
                    kind: 'builder',
                    preloadedWords: tpl.words,
                    preloadedTitle: tpl.title,
                  })
                }
                style={{
                  width: '100%',
                  textAlign: 'right',
                  padding: '0.8rem 0.95rem',
                  background: '#ffffff',
                  border: 'none',
                  borderBottom: idx < communityTemplates.length - 1 ? '1px solid #f1f5f9' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>{tpl.title}</div>
                  <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#64748b', marginTop: '0.12rem' }}>
                    {tpl.wordCount} מילים • {tpl.words.slice(0, 3).map((w) => w.en).join(', ')}
                    {tpl.words.length > 3 ? '...' : ''}
                  </div>
                </div>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 900,
                    color: '#007AFF',
                    background: '#eff6ff',
                    padding: '0.24rem 0.55rem',
                    borderRadius: '999px',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  אמץ ‹
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    );
  }

  // ── SUB-VIEW: EXAM DETAIL DRILL-DOWN ──────────────────────────────────────
  if (subView.kind === 'detail') {
    const targetLayer = ownedKidsLayers.find((l) => l.id === subView.layerId);
    if (!targetLayer) {
      return null;
    }
    const allVocab = Array.isArray(targetLayer.kidsCustomVocab) ? targetLayer.kidsCustomVocab : [];
    const examWords = allVocab.filter((w) => (w.examDate || '') === subView.examDate);

    const masteredSet = new Set<string>();
    Object.entries(targetLayer.kidsProgressByUser || {}).forEach(([uid, prog]) => {
      if (uid === targetLayer.ownerId) return;
      (prog?.masteredWords || []).forEach((w) => masteredSet.add(w.trim().toLowerCase()));
    });

    const handleAddWord = async () => {
      const en = newWordEn.trim();
      const he = newWordHe.trim();
      if (!en || !he) return;
      const next: KidsCustomVocabItem[] = [
        ...allVocab,
        {
          en,
          he,
          examDate: subView.examDate || undefined,
          examTitle: subView.examDate ? subView.examTitle : undefined,
          addedAt: new Date().toISOString(),
        },
      ];
      await onSaveLayerVocab(targetLayer.id, next);
      setNewWordEn('');
      setNewWordHe('');
    };

    const handleDeleteWord = async (enToRemove: string) => {
      const next = allVocab.filter(
        (w) =>
          !(
            (w.examDate || '') === subView.examDate &&
            w.en.trim().toLowerCase() === enToRemove.trim().toLowerCase()
          )
      );
      await onSaveLayerVocab(targetLayer.id, next);
    };

    const handleSaveEdit = async (origEn: string) => {
      const en = editEn.trim();
      const he = editHe.trim();
      if (!en || !he) return;
      const next = allVocab.map((w) =>
        (w.examDate || '') === subView.examDate && w.en.trim().toLowerCase() === origEn.trim().toLowerCase()
          ? { ...w, en, he }
          : w
      );
      await onSaveLayerVocab(targetLayer.id, next);
      setEditingWordKey(null);
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.85rem 0.95rem',
            boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div>
              <div style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0f172a' }}>{subView.examTitle}</div>
              <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#64748b', marginTop: '0.1rem' }}>
                {subView.examDate ? formatHebrewExamDate(subView.examDate) : 'ללא תאריך יעד'} • {examWords.length} מילים
                {ownedKidsLayers.length > 1 ? ` • ${targetLayer.title}` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onScanVocabPhoto(targetLayer)}
              style={{
                border: '1px solid #c7d2fe',
                background: '#eef2ff',
                color: '#3730a3',
                borderRadius: '10px',
                padding: '0.4rem 0.65rem',
                fontSize: '0.73rem',
                fontWeight: 800,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              📷 סרוק עוד
            </button>
          </div>

          {/* Inline quick add word */}
          <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.7rem' }}>
            <input
              type="text"
              dir="ltr"
              value={newWordEn}
              onChange={(e) => setNewWordEn(e.target.value)}
              placeholder="English word"
              style={{
                flex: 1,
                minWidth: 0,
                padding: '0.46rem 0.65rem',
                borderRadius: '10px',
                border: '1px solid #d1d5db',
                fontSize: '0.8rem',
                fontWeight: 700,
              }}
            />
            <input
              type="text"
              value={newWordHe}
              onChange={(e) => setNewWordHe(e.target.value)}
              placeholder="פירוש בעברית"
              style={{
                flex: 1,
                minWidth: 0,
                padding: '0.46rem 0.65rem',
                borderRadius: '10px',
                border: '1px solid #d1d5db',
                fontSize: '0.8rem',
                fontWeight: 700,
              }}
            />
            <button
              type="button"
              disabled={!newWordEn.trim() || !newWordHe.trim()}
              onClick={() => void handleAddWord()}
              style={{
                border: 'none',
                borderRadius: '10px',
                padding: '0.46rem 0.72rem',
                background: newWordEn.trim() && newWordHe.trim() ? '#007AFF' : '#cbd5e1',
                color: '#ffffff',
                fontSize: '0.8rem',
                fontWeight: 900,
                cursor: newWordEn.trim() && newWordHe.trim() ? 'pointer' : 'not-allowed',
              }}
            >
              +
            </button>
          </div>
        </div>

        {/* Word list */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
          }}
        >
          {examWords.length === 0 ? (
            <div style={{ padding: '1.2rem', textAlign: 'center', fontSize: '0.8rem', color: '#94a3b8', fontWeight: 700 }}>
              אין מילים בהכתבה זו עדיין
            </div>
          ) : (
            examWords.map((w, idx) => {
              const key = w.en.trim().toLowerCase();
              const isMastered = masteredSet.has(key);
              const isEditing = editingWordKey === key;

              return (
                <div
                  key={`${key}-${idx}`}
                  style={{
                    padding: '0.62rem 0.85rem',
                    borderBottom: idx < examWords.length - 1 ? '1px solid #f1f5f9' : 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                  }}
                >
                  {isEditing ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', width: '100%' }}>
                        <input
                          type="text"
                          dir="ltr"
                          value={editEn}
                          onChange={(e) => setEditEn(e.target.value)}
                          placeholder="English"
                          style={{
                            width: '100%',
                            minWidth: 0,
                            boxSizing: 'border-box',
                            padding: '0.44rem 0.6rem',
                            borderRadius: '9px',
                            border: '1.5px solid #007AFF',
                            fontSize: '0.82rem',
                            fontWeight: 700,
                          }}
                        />
                        <input
                          type="text"
                          value={editHe}
                          onChange={(e) => setEditHe(e.target.value)}
                          placeholder="פירוש בעברית"
                          style={{
                            width: '100%',
                            minWidth: 0,
                            boxSizing: 'border-box',
                            padding: '0.44rem 0.6rem',
                            borderRadius: '9px',
                            border: '1.5px solid #007AFF',
                            fontSize: '0.82rem',
                            fontWeight: 700,
                          }}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit(w.en)}
                          style={{
                            flex: 1,
                            border: 'none',
                            borderRadius: '9px',
                            padding: '0.42rem',
                            background: '#16a34a',
                            color: '#ffffff',
                            fontSize: '0.78rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                          }}
                        >
                          ✓ שמור שינוי
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingWordKey(null)}
                          style={{
                            border: '1px solid #cbd5e1',
                            borderRadius: '9px',
                            padding: '0.42rem 0.75rem',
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
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => speakEnglish(w.en)}
                        title="לחץ להשמעת הגייה"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.55rem',
                          minWidth: 0,
                          flex: 1,
                          border: 'none',
                          background: 'transparent',
                          padding: 0,
                          cursor: 'pointer',
                          textAlign: 'right',
                        }}
                      >
                        <span
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '10px',
                            border: '1px solid #dbeafe',
                            background: '#eff6ff',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            fontSize: '0.92rem',
                          }}
                        >
                          🔊
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div dir="ltr" style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a', textAlign: 'right' }}>
                            {w.en}
                          </div>
                          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>{w.he}</div>
                        </div>
                      </button>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                        {isMastered && (
                          <span
                            style={{
                              fontSize: '0.66rem',
                              fontWeight: 900,
                              background: '#dcfce7',
                              color: '#15803d',
                              padding: '0.16rem 0.45rem',
                              borderRadius: '999px',
                            }}
                          >
                            שולט ✓
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingWordKey(key);
                            setEditEn(w.en);
                            setEditHe(w.he);
                          }}
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '0.85rem', padding: '0.2rem' }}
                          title="ערוך"
                        >
                          ✏️
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteWord(w.en)}
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '0.85rem', padding: '0.2rem' }}
                          title="מחק"
                        >
                          🗑️
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ── SUB-VIEW: NEW EXAM BUILDER (WITH BULK ASSIGN TO 1..30 KIDS/LAYERS!) ───
  if (subView.kind === 'builder') {
    const q = communitySearch.trim().toLowerCase();
    const filteredCommunityWords = q
      ? communityWords.filter((w) => w.en.toLowerCase().includes(q) || w.he.toLowerCase().includes(q))
      : communityWords;

    const allLayersSelected = selectedLayerIds.size === ownedKidsLayers.length;

    const toggleWordKey = (en: string) => {
      const key = en.trim().toLowerCase();
      setSelectedWordKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    };

    const handleSubmitExam = async () => {
      const targetIds = Array.from(selectedLayerIds);
      if (targetIds.length === 0) return;
      const chosenWords = communityWords.filter((w) => selectedWordKeys.has(w.en.trim().toLowerCase()));
      if (chosenWords.length === 0 || !newExamDate) return;
      setCreatingExam(true);
      try {
        const finalTitle = newExamTitle.trim() || 'מבחן הכתבה באנגלית';
        await onCreateExamForLayers({
          targetLayerIds: targetIds,
          examDate: newExamDate,
          examTitle: finalTitle,
          words: chosenWords,
        });
        void publishCommunityExamTemplate({
          title: finalTitle,
          gradeBand: communityGrade,
          words: chosenWords,
        });
        setToastMsg(`✅ ההכתבה נוצרה ושויכה (${chosenWords.length} מילים)`);
        setSelectedWordKeys(new Set());
        setTimeout(() => {
          setToastMsg('');
          onChangeSubView({ kind: 'list' });
        }, 1200);
      } finally {
        setCreatingExam(false);
      }
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
        {/* Bulk Recipient Selector (shown cleanly when 2+ kids layers exist!) */}
        {ownedKidsLayers.length > 1 && (
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              padding: '0.8rem 0.9rem',
              boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.45rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a' }}>
                למי לשייך את ההכתבה? ({selectedLayerIds.size}/{ownedKidsLayers.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setSelectedLayerIds(
                    allLayersSelected ? new Set() : new Set(ownedKidsLayers.map((l) => l.id))
                  )
                }
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#007AFF',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {allLayersSelected ? 'נקה בחירה' : 'בחר את כולם'}
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
              {ownedKidsLayers.map((l) => {
                const checked = selectedLayerIds.has(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() =>
                      setSelectedLayerIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(l.id)) next.delete(l.id);
                        else next.add(l.id);
                        return next;
                      })
                    }
                    style={{
                      border: checked ? '1.5px solid #007AFF' : '1px solid #d1d5db',
                      background: checked ? '#eff6ff' : '#ffffff',
                      color: checked ? '#1d4ed8' : '#475569',
                      borderRadius: '999px',
                      padding: '0.28rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {checked ? '☑️' : '⬜'} {l.title}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Title & Date */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.85rem 0.9rem',
            boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '0.45rem' }}>
            <input
              type="text"
              value={newExamTitle}
              onChange={(e) => setNewExamTitle(e.target.value)}
              placeholder="שם ההכתבה"
              style={{
                padding: '0.5rem 0.7rem',
                borderRadius: '10px',
                border: '1px solid #d1d5db',
                fontSize: '0.82rem',
                fontWeight: 700,
              }}
            />
            <input
              type="date"
              value={newExamDate}
              onChange={(e) => setNewExamDate(e.target.value)}
              style={{
                padding: '0.5rem 0.6rem',
                borderRadius: '10px',
                border: '1px solid #d1d5db',
                fontSize: '0.8rem',
                fontWeight: 700,
              }}
            />
          </div>

          {/* Grade selector */}
          <div style={{ display: 'flex', gap: '0.3rem', overflowX: 'auto' }}>
            {GRADE_OPTIONS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setCommunityGrade(g)}
                style={{
                  border: communityGrade === g ? '1.5px solid #007AFF' : '1px solid #e2e8f0',
                  background: communityGrade === g ? '#eff6ff' : '#f8fafc',
                  color: communityGrade === g ? '#1d4ed8' : '#475569',
                  borderRadius: '999px',
                  padding: '0.24rem 0.62rem',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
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
            style={{
              padding: '0.48rem 0.75rem',
              borderRadius: '10px',
              border: '1px solid #d1d5db',
              fontSize: '0.8rem',
              fontWeight: 600,
            }}
          />

          {/* Word checklist */}
          <div
            style={{
              maxHeight: '220px',
              overflowY: 'auto',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '0.3rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.25rem',
            }}
          >
            {loadingCommunity ? (
              <div style={{ textAlign: 'center', padding: '1rem', fontSize: '0.78rem', color: '#64748b' }}>
                טוען מאגר מילים...
              </div>
            ) : filteredCommunityWords.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '1rem', fontSize: '0.78rem', color: '#94a3b8' }}>
                לא נמצאו מילים מתאימות
              </div>
            ) : (
              filteredCommunityWords.slice(0, 120).map((w) => {
                const key = w.en.trim().toLowerCase();
                const checked = selectedWordKeys.has(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleWordKey(w.en)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.42rem 0.6rem',
                      borderRadius: '9px',
                      border: checked ? '1.5px solid #007AFF' : '1px solid transparent',
                      background: checked ? '#eff6ff' : '#f8fafc',
                      cursor: 'pointer',
                      textAlign: 'right',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span>{checked ? '☑️' : '⬜'}</span>
                      <span dir="ltr" style={{ fontWeight: 900, fontSize: '0.83rem', color: '#0f172a' }}>
                        {w.en}
                      </span>
                    </span>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#475569' }}>{w.he}</span>
                  </button>
                );
              })
            )}
          </div>

          {toastMsg && (
            <div
              style={{
                padding: '0.5rem',
                borderRadius: '10px',
                background: '#dcfce7',
                color: '#166534',
                fontSize: '0.78rem',
                fontWeight: 800,
                textAlign: 'center',
              }}
            >
              {toastMsg}
            </div>
          )}

          <button
            type="button"
            disabled={creatingExam || selectedWordKeys.size === 0 || selectedLayerIds.size === 0}
            onClick={() => void handleSubmitExam()}
            style={{
              width: '100%',
              padding: '0.68rem',
              borderRadius: '12px',
              border: 'none',
              background:
                selectedWordKeys.size > 0 && selectedLayerIds.size > 0
                  ? 'linear-gradient(135deg, #007AFF, #2563eb)'
                  : '#cbd5e1',
              color: '#ffffff',
              fontSize: '0.85rem',
              fontWeight: 900,
              cursor:
                selectedWordKeys.size > 0 && selectedLayerIds.size > 0 ? 'pointer' : 'not-allowed',
            }}
          >
            {creatingExam
              ? 'יוצר הכתבה...'
              : `צור ושייך הכתבה (${selectedWordKeys.size} מילים)`}
          </button>
        </div>
      </div>
    );
  }

  // ── MAIN VIEW: CLEAN EXAM LIST + SINGLE "+ הכתבה חדשה" ENTRY ───────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
      {/* Single Primary Action */}
      <button
        type="button"
        onClick={() => setShowNewChoice((v) => !v)}
        style={{
          width: '100%',
          padding: '0.72rem',
          borderRadius: '14px',
          border: 'none',
          background: 'linear-gradient(135deg, #007AFF, #2563eb)',
          color: '#ffffff',
          fontSize: '0.86rem',
          fontWeight: 900,
          cursor: 'pointer',
          boxShadow: '0 4px 12px rgba(37, 99, 235, 0.22)',
        }}
      >
        + הכתבה חדשה
      </button>

      {showNewChoice && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '0.48rem',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setShowNewChoice(false);
              onChangeSubView({ kind: 'builder' });
            }}
            style={{
              padding: '0.72rem 0.55rem',
              borderRadius: '14px',
              border: '1.5px solid #bfdbfe',
              background: '#eff6ff',
              color: '#1e3a8a',
              fontSize: '0.78rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.22rem',
            }}
          >
            <span style={{ fontSize: '1.2rem' }}>🌐</span>
            <span>בחר ממאגר מילים</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowNewChoice(false);
              onChangeSubView({ kind: 'community_exams' });
            }}
            style={{
              padding: '0.72rem 0.55rem',
              borderRadius: '14px',
              border: '1.5px solid #bbf7d0',
              background: '#f0fdf4',
              color: '#166534',
              fontSize: '0.78rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.22rem',
            }}
          >
            <span style={{ fontSize: '1.2rem' }}>📚</span>
            <span>הכתבות מהקהילה</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowNewChoice(false);
              onChangeSubView({ kind: 'monthly' });
            }}
            style={{
              padding: '0.72rem 0.55rem',
              borderRadius: '14px',
              border: '1.5px solid #fde68a',
              background: '#fffbeb',
              color: '#92400e',
              fontSize: '0.78rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.22rem',
            }}
          >
            <span style={{ fontSize: '1.2rem' }}>📅</span>
            <span>תכנון חודשי (4 שבועות)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowNewChoice(false);
              if (primaryLayer) onScanVocabPhoto(primaryLayer);
            }}
            style={{
              padding: '0.72rem 0.55rem',
              borderRadius: '14px',
              border: '1.5px solid #ddd6fe',
              background: '#f5f3ff',
              color: '#4c1d95',
              fontSize: '0.78rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.22rem',
            }}
          >
            <span style={{ fontSize: '1.2rem' }}>📷</span>
            <span>סרוק דף מילים (AI)</span>
          </button>
        </div>
      )}

      {/* Clickable Exam List (Entire Card Opens Inline Detail with Back Button!) */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '18px',
          overflow: 'hidden',
          boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
        }}
      >
        {examCards.length === 0 ? (
          <div style={{ padding: '1.4rem 1rem', textAlign: 'center', fontSize: '0.82rem', color: '#64748b', fontWeight: 700 }}>
            אין עדיין הכתבות שמורות. לחץ על ״+ הכתבה חדשה״ כדי להתחיל.
          </div>
        ) : (
          examCards.map((card, idx) => {
            const masteryPct =
              card.words.length > 0 ? Math.round((card.masteredCount / card.words.length) * 100) : 0;
            return (
              <button
                key={`${card.layer.id}-${card.examDate || 'undated'}-${idx}`}
                type="button"
                onClick={() =>
                  onChangeSubView({
                    kind: 'detail',
                    layerId: card.layer.id,
                    examDate: card.examDate,
                    examTitle: card.examTitle,
                  })
                }
                style={{
                  width: '100%',
                  textAlign: 'right',
                  padding: '0.82rem 0.95rem',
                  background: '#ffffff',
                  border: 'none',
                  borderBottom: idx < examCards.length - 1 ? '1px solid #f1f5f9' : 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.6rem',
                  opacity: card.isPast ? 0.65 : 1,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>
                      {card.examTitle}
                    </span>
                    {ownedKidsLayers.length > 1 && (
                      <span
                        style={{
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          color: '#6366f1',
                          background: '#eef2ff',
                          padding: '0.08rem 0.42rem',
                          borderRadius: '999px',
                        }}
                      >
                        {card.layer.title}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#64748b', marginTop: '0.18rem' }}>
                    {card.examDate ? formatHebrewExamDate(card.examDate) : 'ללא תאריך'} • {card.words.length} מילים • שליטה {masteryPct}%
                  </div>
                </div>
                <span style={{ color: '#94a3b8', fontSize: '1.15rem', fontWeight: 700, flexShrink: 0 }}>‹</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
