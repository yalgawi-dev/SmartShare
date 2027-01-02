'use client';

import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import {
  buildCustomVocabUnit,
  CURRICULUM_CATEGORY_META,
  CURRICULUM_UNITS,
  CurriculumCategory,
  CurriculumUnit,
  CustomVocabPair,
} from '@/utils/kidsStudyCurriculum';
import type { CurriculumUnitCompletionResult, StudyAttemptRecord } from '@/services/calendarLayerService';
import {
  contributeWordsToCommunityBank,
  deduplicateVocabPairs,
} from '@/services/kidsCommunityVocabService';
import { GRADE_BAND_META, type KidsGradeBand, type KidsStudySubject } from '@/utils/kidsStudyEngine';
import { playChestRevealSound, playXpCoinSound } from '@/utils/kidsSoundEngine';
import {
  CUSTOM_PARENT_VOCAB_UNIT_ID,
  normalizeFocusUnitIds,
} from '@/utils/kidsExamPriorityEngine';
import { StudyPromptDisplay } from './StudyPromptDisplay';
import { renderHighlightedHintText } from './SmartRuleHintBox';
import { authedFetch } from '@/utils/authedFetch';

interface CalendarKidsCurriculumModalProps {
  isParent: boolean;
  focusUnitId?: string;
  focusUnitIds?: string[];
  completedUnitIds: string[];
  gradeBand?: KidsGradeBand;
  /** Reflects the kid's active subject from Parent Hub so this library NEVER looks contradictory! */
  activeSubject?: KidsStudySubject;
  contributorUserId?: string;
  customVocab?: CustomVocabPair[];
  onSaveCustomVocab?: (pairs: CustomVocabPair[]) => Promise<void>;
  onOpenVocabBank?: () => void;
  onSetFocusUnit?: (unitId: string) => Promise<void>;
  onSetFocusUnits?: (unitIds: string[]) => Promise<void>;
  onCompleteUnit?: (
    unit: CurriculumUnit,
    correctCount: number,
    totalCount: number,
    attempts: StudyAttemptRecord[]
  ) => Promise<CurriculumUnitCompletionResult>;
  onClose: () => void;
}

/**
 * Apple Swift Playgrounds × Duolingo Learning Path Modal (Rule 6, 8, 13, 22).
 * Flow:
 * 1. Unit Path Directory (with Parent Focus Pin + 4 Subject Filters including General Knowledge!)
 * 2. Skippable 30-second Visual Mini-Lesson Card (rules + examples)
 * 3. 5-Question Focused Quiz with live "💡 טיפ" button (teaches rule without spoiling answer!)
 * 4. 90%+ Treasure Chest Unlock (+15 ⭐ + 🔑 Golden Key + 🏅 Mastery Badge)
 */
export const CalendarKidsCurriculumModal: React.FC<CalendarKidsCurriculumModalProps> = ({
  isParent,
  focusUnitId,
  focusUnitIds,
  completedUnitIds,
  gradeBand = 'g5_6',
  activeSubject = 'mix',
  contributorUserId,
  customVocab = [],
  onSaveCustomVocab,
  onOpenVocabBank,
  onSetFocusUnit,
  onSetFocusUnits,
  onCompleteUnit,
  onClose,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | CurriculumCategory>(() =>
    activeSubject === 'math' ||
    activeSubject === 'english' ||
    activeSubject === 'hebrew' ||
    activeSubject === 'general'
      ? activeSubject
      : 'all'
  );
  const [activeUnit, setActiveUnit] = useState<CurriculumUnit | null>(null);
  const [stage, setStage] = useState<'list' | 'lesson' | 'quiz' | 'result'>('list');
  const [showVocabEditor, setShowVocabEditor] = useState(false);
  const [vocabSearchQuery, setVocabSearchQuery] = useState('');
  const [newVocabEn, setNewVocabEn] = useState('');
  const [newVocabHe, setNewVocabHe] = useState('');
  const [savingVocab, setSavingVocab] = useState(false);
  const [scanningVocab, setScanningVocab] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [pendingExtractedWords, setPendingExtractedWords] = useState<CustomVocabPair[]>([]);
  const vocabFileInputRef = useRef<HTMLInputElement>(null);

  // Quiz state
  const [qIdx, setQIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const [unitResult, setUnitResult] = useState<CurriculumUnitCompletionResult | null>(null);
  const attemptsRef = useRef<StudyAttemptRecord[]>([]);

  const handleBack = () => {
    if (stage !== 'list') {
      setStage('list');
      setActiveUnit(null);
      setUnitResult(null);
    } else {
      onClose();
    }
  };

  useHardwareBack(true, handleBack, 'kids_curriculum_modal');

  const activeFocusIds = useMemo(() => {
    if (Array.isArray(focusUnitIds)) return normalizeFocusUnitIds(focusUnitIds);
    return focusUnitId ? normalizeFocusUnitIds([focusUnitId]) : [];
  }, [focusUnitIds, focusUnitId]);

  const orderedUnits = useMemo(() => {
    const customUnit = buildCustomVocabUnit(customVocab);
    const allUnits = customUnit ? [customUnit, ...CURRICULUM_UNITS] : CURRICULUM_UNITS;
    const filtered =
      selectedCategory === 'all'
        ? allUnits
        : allUnits.filter((u) => u.category === selectedCategory);
    if (activeFocusIds.length === 0) return filtered;
    const focusSet = new Set(activeFocusIds);
    return [...filtered].sort((a, b) => {
      const aF = focusSet.has(a.id) ? 1 : 0;
      const bF = focusSet.has(b.id) ? 1 : 0;
      return bF - aF;
    });
  }, [selectedCategory, activeFocusIds, customVocab]);

  const handleToggleFocusUnit = async (unitId: string) => {
    const isCurrentlyFocused = activeFocusIds.includes(unitId);
    const nextIds = isCurrentlyFocused
      ? activeFocusIds.filter((id) => id !== unitId)
      : [...activeFocusIds, unitId];
    if (onSetFocusUnits) {
      await onSetFocusUnits(nextIds);
    } else if (onSetFocusUnit) {
      await onSetFocusUnit(isCurrentlyFocused ? '' : unitId);
    }
  };

  const handleAddVocabPair = async () => {
    const en = newVocabEn.trim();
    const he = newVocabHe.trim();
    if (!en || !he || !onSaveCustomVocab) return;
    const { merged, added, skippedDuplicates } = deduplicateVocabPairs(customVocab, [{ en, he }]);
    if (skippedDuplicates > 0 && added.length === 0) {
      setScanNotice(`המילה "${en}" כבר קיימת ברשימה (נמנעה כפילות).`);
      return;
    }
    setSavingVocab(true);
    setScanNotice(null);
    try {
      await onSaveCustomVocab(merged);
      void contributeWordsToCommunityBank(gradeBand, added, contributorUserId);
      setNewVocabEn('');
      setNewVocabHe('');
    } finally {
      setSavingVocab(false);
    }
  };

  const handleScanVocabFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanningVocab(true);
    setScanError(null);
    setScanNotice(null);
    setPendingExtractedWords([]);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('gradeLabel', GRADE_BAND_META[gradeBand]?.label || 'כיתות ה׳–ו׳');
      const res = await authedFetch('/api/kids/extract-vocab', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setScanError(data?.error || 'שגיאה בסריקת דף המילים.');
        return;
      }
      const extracted: CustomVocabPair[] = Array.isArray(data?.words) ? data.words : [];
      if (extracted.length === 0) {
        setScanError('לא זוהו מילים באנגלית בקובץ. נסה צילום חד וברור יותר.');
        return;
      }
      const { added, skippedDuplicates } = deduplicateVocabPairs(customVocab, extracted);
      if (added.length === 0) {
        setScanNotice(`כל ${skippedDuplicates} המילים בדף כבר קיימות ברשימה — אפס כפילויות!`);
        return;
      }
      setPendingExtractedWords(added);
      if (skippedDuplicates > 0) {
        setScanNotice(`זוהו ${added.length} מילים חדשות (${skippedDuplicates} כפילויות סוננו אוטומטית).`);
      }
    } catch {
      setScanError('שגיאת תקשורת בסריקת הדף. נסה שוב.');
    } finally {
      setScanningVocab(false);
    }
  };

  const handleConfirmPendingWords = async () => {
    if (!onSaveCustomVocab || pendingExtractedWords.length === 0) return;
    setSavingVocab(true);
    setScanError(null);
    try {
      const { merged, added } = deduplicateVocabPairs(customVocab, pendingExtractedWords);
      await onSaveCustomVocab(merged);
      // Auto-pin the custom dictation unit so it appears first for the child!
      if (!activeFocusIds.includes(CUSTOM_PARENT_VOCAB_UNIT_ID)) {
        if (onSetFocusUnits) {
          await onSetFocusUnits([CUSTOM_PARENT_VOCAB_UNIT_ID, ...activeFocusIds]);
        } else if (onSetFocusUnit) {
          await onSetFocusUnit(CUSTOM_PARENT_VOCAB_UNIT_ID);
        }
      }
      // Grow the grade-classified global community vocabulary bank (zero duplicates!)
      void contributeWordsToCommunityBank(gradeBand, added, contributorUserId);
      setPendingExtractedWords([]);
      setScanNotice(`✅ נוספו ${added.length} מילים חדשות למבחן ונשמרו גם לבנק הכיתתי (${GRADE_BAND_META[gradeBand]?.short || ''})!`);
    } finally {
      setSavingVocab(false);
    }
  };

  const handleRemoveVocabPair = async (idx: number) => {
    if (!onSaveCustomVocab) return;
    setSavingVocab(true);
    try {
      const next = customVocab.filter((_, i) => i !== idx);
      await onSaveCustomVocab(next);
    } finally {
      setSavingVocab(false);
    }
  };

  if (typeof document === 'undefined') return null;

  const openUnit = (unit: CurriculumUnit) => {
    setActiveUnit(unit);
    setQIdx(0);
    setSelectedOpt(null);
    setShowHint(false);
    setCorrectCount(0);
    setSkippedCount(0);
    setUnitResult(null);
    attemptsRef.current = [];
    setStage('lesson');
  };

  const startQuiz = () => {
    setQIdx(0);
    setSelectedOpt(null);
    setShowHint(false);
    setCorrectCount(0);
    setSkippedCount(0);
    attemptsRef.current = [];
    setStage('quiz');
  };

  const currentQ = activeUnit?.questions[qIdx];
  const answered = selectedOpt !== null;
  const isCorrect = answered && currentQ && selectedOpt === currentQ.correctIndex;

  const recordUnitAttempt = (chosenIdx: number | null) => {
    if (!activeUnit || !currentQ || isParent) return;
    const now = new Date();
    const dateYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const subjectVal: StudyAttemptRecord['subject'] =
      activeUnit.category === 'math' ||
      activeUnit.category === 'english' ||
      activeUnit.category === 'hebrew'
        ? activeUnit.category
        : 'general';
    attemptsRef.current.push({
      id: `uatt_${Date.now()}_${qIdx}`,
      date: dateYmd,
      timestamp: now.toISOString(),
      subject: subjectVal,
      topicLabel: activeUnit.title,
      prompt: currentQ.prompt,
      chosenOption: chosenIdx !== null ? String(currentQ.options[chosenIdx] ?? '') : '',
      correctOption: String(currentQ.options[currentQ.correctIndex] ?? ''),
      isCorrect: chosenIdx !== null && chosenIdx === currentQ.correctIndex,
      skipped: chosenIdx === null,
      mode: 'curriculum',
    });
  };

  const handlePickOption = (idx: number) => {
    if (answered || !currentQ) return;
    setSelectedOpt(idx);
    recordUnitAttempt(idx);
    if (idx === currentQ.correctIndex) {
      setCorrectCount((c) => c + 1);
      playXpCoinSound(false);
    }
  };

  const handleNextQuestion = async () => {
    if (!activeUnit) return;
    if (!answered && currentQ) {
      recordUnitAttempt(null);
    }
    if (qIdx + 1 < activeUnit.questions.length) {
      setQIdx((i) => i + 1);
      setSelectedOpt(null);
      setShowHint(false);
      return;
    }
    if (isParent || !onCompleteUnit) {
      const pct = Math.round((correctCount / activeUnit.questions.length) * 100);
      setUnitResult({
        passed90: pct >= 90,
        unlockedChest: false,
        xpAwarded: 0,
        earnedKey: false,
        justReachedGoal: false,
        nextXp: 0,
      });
      setStage('result');
      return;
    }
    setFinishing(true);
    try {
      const res = await onCompleteUnit(
        activeUnit,
        correctCount,
        activeUnit.questions.length,
        [...attemptsRef.current]
      );
      setUnitResult(res);
      setStage('result');
      if (res.unlockedChest || res.passed90) {
        playChestRevealSound(true);
      }
    } finally {
      setFinishing(false);
    }
  };

  return createPortal(
    <div
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget && !finishing) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2147483642,
        background: 'rgba(15, 23, 42, 0.56)',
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
          boxShadow: '0 -12px 44px rgba(15, 23, 42, 0.3)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* iOS Grabber */}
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
          {stage !== 'list' ? (
            <button
              type="button"
              onClick={handleBack}
              style={{ border: 'none', background: 'transparent', color: '#007AFF', fontSize: '0.86rem', fontWeight: 800, cursor: 'pointer' }}
            >
              ‹ לנושאים
            </button>
          ) : (
            <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#1c1c1e' }}>
              📚 מסלול למידה ותיבות אוצר
            </div>
          )}

          {stage !== 'list' && activeUnit && (
            <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#1c1c1e', textAlign: 'center', flex: 1, padding: '0 0.4rem' }}>
              {activeUnit.icon} {activeUnit.title}
            </div>
          )}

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
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* STAGE 1: CURRICULUM UNIT DIRECTORY */}
        {stage === 'list' && (
          <div
            style={{
              padding: '0.85rem 1rem max(1.4rem, env(safe-area-inset-bottom))',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#3c3c43', lineHeight: 1.4 }}>
              {isParent
                ? `סמן נושא אחד או יותר לחיזוק השבוע (יופיעו ראשונים אצל הילד)${activeFocusIds.length > 0 ? ` • ⭐ ${activeFocusIds.length} מסומנים` : ''}, הזן מילים אישיות להכתבה באנגלית, או בדוק כל יחידה.`
                : 'קרא את הכלל ב-30 שניות (או דלג ישר לשאלות!) — ציון 90%+ פותח 🧰 תיבת אוצר (+15 ⭐ + 🔑)!'}
            </div>

            {/* Parent Custom English Vocabulary Builder (Turns school dictation words into an interactive game!) */}
            {isParent && onSaveCustomVocab && (
              <div style={{ flexShrink: 0, background: '#ffffff', borderRadius: '16px', overflow: 'hidden', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.06)', border: '1px solid #dbeafe' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.68rem 0.9rem', gap: '0.4rem' }}>
                  <button
                    type="button"
                    onClick={() => setShowVocabEditor((v) => !v)}
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: 0,
                      border: 'none',
                      background: 'transparent',
                      color: '#1e3a8a',
                      fontSize: '0.8rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      textAlign: 'right',
                    }}
                  >
                    <span>✍️ אוצר מילים באנגלית מההורה ({customVocab.length} מילים)</span>
                    <span style={{ fontSize: '0.72rem', color: '#64748b', marginInlineStart: '0.4rem' }}>{showVocabEditor ? '▲' : '▼'}</span>
                  </button>
                  {onOpenVocabBank && (
                    <button
                      type="button"
                      onClick={() => onOpenVocabBank()}
                      style={{
                        border: '1px solid #93c5fd',
                        background: '#eff6ff',
                        color: '#1d4ed8',
                        borderRadius: '999px',
                        padding: '3px 9px',
                        fontSize: '0.7rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      📖 מאגר מלא
                    </button>
                  )}
                </div>
                {showVocabEditor && (
                  <div style={{ borderTop: '0.5px solid #E5E5EA', padding: '0.75rem 0.9rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    <div style={{ fontSize: '0.71rem', fontWeight: 700, color: '#64748b', lineHeight: 1.4 }}>
                      צלם דף הכתבה (תמונה או PDF) — ה-AI יחלץ את כל המילים באנגלית, יתרגם אוטומטית בלי כפילויות וייצר לילד אימון בזירה ובאתגר היומי!
                    </div>

                    {/* 1-Tap AI Exam Sheet Scanner (Image / PDF — Native Binary FormData!) */}
                    <input
                      ref={vocabFileInputRef}
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      onChange={handleScanVocabFile}
                      style={{ display: 'none' }}
                    />
                    <button
                      type="button"
                      disabled={scanningVocab || savingVocab}
                      onClick={() => vocabFileInputRef.current?.click()}
                      style={{
                        width: '100%',
                        border: 'none',
                        borderRadius: '12px',
                        padding: '0.65rem 0.85rem',
                        background: scanningVocab
                          ? '#94a3b8'
                          : 'linear-gradient(135deg, #4f46e5, #007AFF)',
                        color: '#ffffff',
                        fontSize: '0.82rem',
                        fontWeight: 900,
                        cursor: scanningVocab ? 'wait' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.45rem',
                        boxShadow: '0 4px 12px rgba(79, 70, 229, 0.25)',
                      }}
                    >
                      <span>{scanningVocab ? '🤖' : '📸'}</span>
                      <span>
                        {scanningVocab
                          ? 'AI סורק מילים מהדף ומתרגם לעברית...'
                          : 'סרוק דף מילים למבחן (תמונה / PDF עם AI)'}
                      </span>
                    </button>

                    {scanError && (
                      <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '0.45rem 0.65rem' }}>
                        ⚠️ {scanError}
                      </div>
                    )}
                    {scanNotice && (
                      <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#15803d', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '0.45rem 0.65rem' }}>
                        {scanNotice}
                      </div>
                    )}

                    {/* AI Extracted Words Review Card (Tap × to remove any unwanted word, then 1-tap Save!) */}
                    {pendingExtractedWords.length > 0 && (
                      <div style={{ background: '#eff6ff', border: '1.5px solid #93c5fd', borderRadius: '12px', padding: '0.65rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#1e3a8a' }}>
                          ✨ נמצאו {pendingExtractedWords.length} מילים חדשות למבחן (לחץ ✕ להסרה לפני שמירה):
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.32rem', maxHeight: '150px', overflowY: 'auto' }}>
                          {pendingExtractedWords.map((w, idx) => (
                            <span
                              key={`${w.en}_${idx}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                background: '#ffffff',
                                border: '1px solid #bfdbfe',
                                borderRadius: '999px',
                                padding: '2px 8px',
                                fontSize: '0.73rem',
                                fontWeight: 800,
                                color: '#1e293b',
                              }}
                            >
                              <span dir="ltr" style={{ color: '#1d4ed8' }}>{w.en}</span>
                              <span>= {w.he}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingExtractedWords((prev) => prev.filter((_, i) => i !== idx))
                                }
                                style={{ border: 'none', background: 'transparent', color: '#dc2626', fontWeight: 900, cursor: 'pointer', padding: 0, fontSize: '0.74rem' }}
                              >
                                ✕
                              </button>
                            </span>
                          ))}
                        </div>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <button
                            type="button"
                            disabled={savingVocab}
                            onClick={() => void handleConfirmPendingWords()}
                            style={{
                              flex: 1,
                              border: 'none',
                              borderRadius: '10px',
                              padding: '0.5rem 0.75rem',
                              background: 'linear-gradient(135deg, #16a34a, #059669)',
                              color: '#ffffff',
                              fontSize: '0.78rem',
                              fontWeight: 900,
                              cursor: 'pointer',
                            }}
                          >
                            {savingVocab ? 'שומר...' : `✓ שמור והפעל ${pendingExtractedWords.length} מילים למבחן`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingExtractedWords([])}
                            style={{
                              border: '1px solid #cbd5e1',
                              borderRadius: '10px',
                              padding: '0.5rem 0.7rem',
                              background: '#ffffff',
                              color: '#475569',
                              fontSize: '0.76rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            ביטול
                          </button>
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="English (e.g. excited)"
                        value={newVocabEn}
                        onChange={(e) => setNewVocabEn(e.target.value)}
                        style={{ flex: 1, minWidth: 0, padding: '0.45rem 0.6rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 700 }}
                      />
                      <input
                        type="text"
                        placeholder="פירוש בעברית (נרגש)"
                        value={newVocabHe}
                        onChange={(e) => setNewVocabHe(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleAddVocabPair();
                        }}
                        style={{ flex: 1, minWidth: 0, padding: '0.45rem 0.6rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 700 }}
                      />
                      <button
                        type="button"
                        disabled={savingVocab || !newVocabEn.trim() || !newVocabHe.trim()}
                        onClick={() => void handleAddVocabPair()}
                        style={{
                          border: 'none',
                          background: newVocabEn.trim() && newVocabHe.trim() ? '#007AFF' : '#cbd5e1',
                          color: '#ffffff',
                          borderRadius: '10px',
                          padding: '0 0.75rem',
                          fontSize: '0.78rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        + הוסף
                      </button>
                    </div>
                    {customVocab.length > 0 && (() => {
                      const qNorm = vocabSearchQuery.trim().toLowerCase();
                      const indexed = customVocab
                        .map((p, idx) => ({ p, idx }))
                        .filter(({ p }) => !qNorm || p.en.toLowerCase().includes(qNorm) || p.he.toLowerCase().includes(qNorm));
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                          {customVocab.length > 6 && (
                            <input
                              type="text"
                              value={vocabSearchQuery}
                              onChange={(e) => setVocabSearchQuery(e.target.value)}
                              placeholder={`🔍 חפש מתוך ${customVocab.length} מילים...`}
                              style={{
                                width: '100%',
                                borderRadius: '10px',
                                border: '1px solid #cbd5e1',
                                background: '#f8fafc',
                                padding: '6px 10px',
                                fontSize: '0.76rem',
                                fontWeight: 700,
                                color: '#0f172a',
                                outline: 'none',
                              }}
                            />
                          )}
                          <div
                            style={{
                              maxHeight: '210px',
                              overflowY: 'auto',
                              border: '1px solid #e2e8f0',
                              borderRadius: '12px',
                              background: '#f8fafc',
                              divideY: '1px solid #e2e8f0',
                            } as React.CSSProperties}
                          >
                            {indexed.map(({ p, idx }) => (
                              <div
                                key={`${p.en}_${idx}`}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '0.5rem',
                                  padding: '6px 10px',
                                  borderBottom: '1px solid #e2e8f0',
                                  fontSize: '0.76rem',
                                }}
                              >
                                <span style={{ fontWeight: 800, color: '#0f172a' }}>{p.he}</span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                  <span dir="ltr" style={{ fontWeight: 800, color: '#1d4ed8' }}>{p.en}</span>
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoveVocabPair(idx)}
                                    title="הסר מילה"
                                    style={{ border: 'none', background: 'rgba(239,68,68,0.1)', color: '#dc2626', borderRadius: '6px', width: '22px', height: '22px', fontSize: '0.7rem', fontWeight: 900, cursor: 'pointer' }}
                                  >
                                    ✕
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}

            {/* Clear Library Display Filter Label (Never confused with active kid subject!) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#64748b' }}>
                🔍 סנן ספריית יחידות לתצוגה בלבד (מקצוע פעיל במשחקים:{' '}
                <strong style={{ color: '#0369a1' }}>
                  {activeSubject === 'math'
                    ? 'מתמטיקה'
                    : activeSubject === 'english'
                      ? 'אנגלית ודקדוק'
                      : activeSubject === 'hebrew'
                        ? 'עברית'
                        : 'מיקס חכם'}
                </strong>
                ):
              </div>
              <div style={{ display: 'flex', gap: '0.32rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                style={{
                  border: 'none',
                  background: selectedCategory === 'all' ? '#007AFF' : '#ffffff',
                  color: selectedCategory === 'all' ? '#ffffff' : '#3c3c43',
                  borderRadius: '999px',
                  padding: '0.34rem 0.72rem',
                  fontSize: '0.73rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ✨ הכל ({CURRICULUM_UNITS.length})
              </button>
              {(['english', 'hebrew', 'math', 'general'] as CurriculumCategory[]).map((cat) => {
                const meta = CURRICULUM_CATEGORY_META[cat];
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    style={{
                      border: 'none',
                      background: active ? meta.color : '#ffffff',
                      color: active ? '#ffffff' : '#3c3c43',
                      borderRadius: '999px',
                      padding: '0.34rem 0.72rem',
                      fontSize: '0.73rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {meta.icon} {meta.label}
                  </button>
                );
              })}
              </div>
            </div>

            {/* Units List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {orderedUnits.map((unit) => {
                const mastered = completedUnitIds.includes(unit.id);
                const isFocused = activeFocusIds.includes(unit.id);
                const catMeta = CURRICULUM_CATEGORY_META[unit.category];
                return (
                  <div
                    key={unit.id}
                    style={{
                      background: '#ffffff',
                      borderRadius: '16px',
                      padding: '0.82rem 0.9rem',
                      border: isFocused ? '2px solid #f59e0b' : 'none',
                      boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                        <span
                          style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '12px',
                            background: `${catMeta.color}16`,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '1.25rem',
                            flexShrink: 0,
                          }}
                        >
                          {unit.icon}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#1c1c1e' }}>
                            {unit.title}
                          </div>
                          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b' }}>
                            {unit.subtitle}
                          </div>
                        </div>
                      </div>
                      {mastered ? (
                        <span style={{ fontSize: '0.68rem', fontWeight: 900, background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: '999px', whiteSpace: 'nowrap' }}>
                          🏅 הושלם
                        </span>
                      ) : isFocused ? (
                        <span style={{ fontSize: '0.68rem', fontWeight: 900, background: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '999px', whiteSpace: 'nowrap' }}>
                          ⭐ מומלץ
                        </span>
                      ) : null}
                    </div>

                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => openUnit(unit)}
                        style={{
                          flex: 1,
                          padding: '0.48rem 0.75rem',
                          borderRadius: '11px',
                          border: 'none',
                          background: mastered ? '#F2F2F7' : '#007AFF',
                          color: mastered ? '#1c1c1e' : '#ffffff',
                          fontSize: '0.78rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        {isParent ? '👁️ בדוק חומר ושאלות' : mastered ? '🔄 תרגל שוב' : '📖 למד ופתח תיבת אוצר 🧰'}
                      </button>
                      {isParent && (onSetFocusUnits || onSetFocusUnit) && (
                        <button
                          type="button"
                          onClick={() => void handleToggleFocusUnit(unit.id)}
                          style={{
                            padding: '0.48rem 0.72rem',
                            borderRadius: '11px',
                            border: isFocused ? '1.5px solid #f59e0b' : '1px solid #d1d5db',
                            background: isFocused ? '#fffbeb' : '#ffffff',
                            color: isFocused ? '#b45309' : '#3c3c43',
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {isFocused ? '✓ מומלץ לילד' : '🎯 המלץ לילד'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* STAGE 2: SKIPPABLE 30-SECOND MINI-LESSON CARD */}
        {stage === 'lesson' && activeUnit && (
          <div
            style={{
              padding: '1rem',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 900, color: '#007AFF' }}>
                📖 הכלל ב-30 שניות
              </span>
              <button
                type="button"
                onClick={startQuiz}
                style={{
                  border: 'none',
                  background: '#E5E5EA',
                  color: '#1c1c1e',
                  borderRadius: '999px',
                  padding: '0.28rem 0.72rem',
                  fontSize: '0.73rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                דלג ישר לשאלות ←
              </button>
            </div>

            <div
              style={{
                background: '#ffffff',
                borderRadius: '18px',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.05)',
              }}
            >
              {activeUnit.summaryBullets.map((b, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', fontSize: '0.86rem', fontWeight: 700, color: '#1c1c1e', lineHeight: 1.45 }}>
                  <span style={{ color: '#007AFF', fontWeight: 900 }}>•</span>
                  <span>{b}</span>
                </div>
              ))}
            </div>

            <div
              style={{
                background: '#eff6ff',
                borderRadius: '16px',
                padding: '0.85rem 1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#1d4ed8' }}>✨ דוגמאות מהירות:</div>
              {activeUnit.examples.map((ex, i) => (
                <div key={i} style={{ fontSize: '0.84rem', fontWeight: 800, color: '#1e3a8a', lineHeight: 1.4 }}>
                  {ex}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={startQuiz}
              style={{
                marginTop: '0.25rem',
                width: '100%',
                padding: '0.85rem',
                borderRadius: '15px',
                border: 'none',
                background: 'linear-gradient(135deg, #007AFF, #4f46e5)',
                color: '#ffffff',
                fontSize: '0.94rem',
                fontWeight: 900,
                cursor: 'pointer',
                boxShadow: '0 8px 20px rgba(37, 99, 235, 0.25)',
              }}
            >
              🚀 הבנתי! התחל אתגר לתיבת האוצר 🧰
            </button>
          </div>
        )}

        {/* STAGE 3: FOCUSED 5-QUESTION QUIZ WITH LIVE "💡 טיפ" HINT BUTTON */}
        {stage === 'quiz' && activeUnit && currentQ && (
          <div style={{ padding: '1rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', fontWeight: 800, color: '#64748b' }}>
              <span>שאלה {qIdx + 1} מתוך {activeUnit.questions.length}</span>
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                style={{
                  border: '1px solid #fcd34d',
                  background: showHint ? '#fef3c7' : '#ffffff',
                  color: '#b45309',
                  borderRadius: '999px',
                  padding: '0.25rem 0.72rem',
                  fontSize: '0.74rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                💡 {showHint ? 'הסתר טיפ' : 'צריך טיפ?'}
              </button>
            </div>

            <div style={{ height: '7px', borderRadius: '999px', background: '#E5E5EA', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${Math.round(((qIdx + (answered ? 1 : 0)) / activeUnit.questions.length) * 100)}%`,
                  height: '100%',
                  borderRadius: '999px',
                  background: 'linear-gradient(90deg, #34C759, #007AFF)',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>

            {showHint && (
              <div
                style={{
                  background: 'linear-gradient(135deg, #fffbeb, #eff6ff)',
                  border: '1.5px solid #fde68a',
                  borderRadius: '13px',
                  padding: '0.62rem 0.8rem',
                  fontSize: '0.79rem',
                  fontWeight: 700,
                  color: '#1e293b',
                  lineHeight: 1.65,
                }}
              >
                <strong style={{ color: '#b45309' }}>💡 הכלל להבנה: </strong>
                {renderHighlightedHintText(currentQ.hint, 'light')}
              </div>
            )}

            <div
              style={{
                background: '#ffffff',
                borderRadius: '18px',
                padding: '1.15rem 1rem',
                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.05)',
              }}
            >
              <StudyPromptDisplay prompt={currentQ.prompt} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              {currentQ.options.map((opt, idx) => {
                const isPicked = selectedOpt === idx;
                const isRightOpt = idx === currentQ.correctIndex;
                let bg = '#ffffff';
                let border = '1.5px solid #E5E5EA';
                let color = '#1c1c1e';
                if (answered) {
                  if (isRightOpt) {
                    bg = '#dcfce7';
                    border = '2px solid #22c55e';
                    color = '#14532d';
                  } else if (isPicked && !isRightOpt) {
                    bg = '#fee2e2';
                    border = '2px solid #ef4444';
                    color = '#991b1b';
                  } else {
                    bg = '#f8fafc';
                    color = '#94a3b8';
                  }
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    dir="auto"
                    disabled={answered}
                    onClick={() => handlePickOption(idx)}
                    style={{
                      padding: '0.84rem 0.65rem',
                      borderRadius: '14px',
                      border,
                      background: bg,
                      color,
                      fontSize: '0.94rem',
                      fontWeight: 800,
                      cursor: answered ? 'default' : 'pointer',
                    }}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {!answered && (
              <button
                type="button"
                disabled={finishing}
                onClick={() => {
                  setSkippedCount((s) => s + 1);
                  void handleNextQuestion();
                }}
                style={{
                  alignSelf: 'center',
                  border: 'none',
                  background: 'transparent',
                  color: '#8e8e93',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  padding: '0.2rem 0.6rem',
                }}
              >
                {qIdx + 1 < activeUnit.questions.length ? 'דלג על שאלה זו ←' : 'דלג וסיים ←'}
              </button>
            )}

            {answered && (
              <>
                <div
                  style={{
                    background: isCorrect ? '#f0fdf4' : '#fff7ed',
                    border: `1px solid ${isCorrect ? '#86efac' : '#fed7aa'}`,
                    borderRadius: '14px',
                    padding: '0.7rem 0.85rem',
                  }}
                >
                  <div style={{ fontSize: '0.84rem', fontWeight: 900, color: isCorrect ? '#15803d' : '#c2410c' }}>
                    {isCorrect ? '✅ בול! תשובה נכונה!' : '💡 כמעט! הנה הכלל:'}
                  </div>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#334155', marginTop: '2px' }}>
                    {currentQ.explanation}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={finishing}
                  onClick={() => void handleNextQuestion()}
                  style={{
                    width: '100%',
                    padding: '0.8rem',
                    borderRadius: '14px',
                    border: 'none',
                    background: '#007AFF',
                    color: '#ffffff',
                    fontSize: '0.94rem',
                    fontWeight: 900,
                    cursor: finishing ? 'wait' : 'pointer',
                  }}
                >
                  {finishing
                    ? '⏳ בודק תיבת אוצר...'
                    : qIdx + 1 < activeUnit.questions.length
                      ? 'לשאלה הבאה ←'
                      : 'סיים ובדוק אם נפתחה תיבת האוצר 🧰'}
                </button>
              </>
            )}
          </div>
        )}

        {/* STAGE 4: HONEST APPLE-GRADE RESULT CARD (Zero Fake "Close to 90%" on 0/5!) */}
        {stage === 'result' && activeUnit && unitResult && (() => {
          const total = activeUnit.questions.length;
          const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
          const headline = unitResult.unlockedChest
            ? 'יש!! פתחת את תיבת האוצר של היחידה!'
            : unitResult.passed90
              ? `אלוף! שליטה מלאה ב-${activeUnit.title}`
              : correctCount === 0
                ? 'לא נורא — אפשר לחזור לכלל ולנסות שוב!'
                : pct >= 60
                  ? `כמעט שם! ענית נכון על ${correctCount} מתוך ${total}`
                  : `התחלה טובה! ענית נכון על ${correctCount} מתוך ${total}`;
          const subtext = unitResult.passed90
            ? `ציון ${pct}% (${correctCount} מתוך ${total})`
            : skippedCount > 0
              ? `ציון ${pct}% • דילגת על ${skippedCount} שאלות. צריך 90%+ כדי לפתוח תיבת אוצר.`
              : `ציון ${pct}% • הצצה קצרה בכלל תעזור להגיע ל-90%+ ולפתוח את תיבת האוצר!`;
          return (
            <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '20px',
                  padding: '1.4rem 1.1rem',
                  textAlign: 'center',
                  boxShadow: '0 2px 10px rgba(15, 23, 42, 0.06)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.65rem',
                }}
              >
                <div style={{ fontSize: '3.2rem', lineHeight: 1 }}>
                  {unitResult.unlockedChest ? '🧰' : unitResult.passed90 ? '🏅' : correctCount === 0 ? '📖' : '🌟'}
                </div>
                <div
                  style={{
                    fontSize: '0.76rem',
                    fontWeight: 900,
                    color: unitResult.passed90 ? '#15803d' : '#007AFF',
                    background: unitResult.passed90 ? '#dcfce7' : '#eff6ff',
                    padding: '3px 12px',
                    borderRadius: '999px',
                  }}
                >
                  {pct}% הצלחה ({correctCount}/{total})
                </div>
                <div style={{ fontSize: '1.08rem', fontWeight: 900, color: '#1c1c1e', lineHeight: 1.35 }}>
                  {headline}
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b', lineHeight: 1.4 }}>
                  {subtext}
                </div>

                {(unitResult.xpAwarded > 0 || unitResult.earnedKey || unitResult.passed90) && (
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', justifyContent: 'center', marginTop: '0.2rem' }}>
                    {unitResult.xpAwarded > 0 && (
                      <span style={{ background: '#fef08a', color: '#854d0e', padding: '5px 12px', borderRadius: '999px', fontSize: '0.82rem', fontWeight: 900 }}>
                        ⭐ +{unitResult.xpAwarded} נק׳
                      </span>
                    )}
                    {unitResult.earnedKey && (
                      <span style={{ background: '#fed7aa', color: '#9a3412', padding: '5px 12px', borderRadius: '999px', fontSize: '0.82rem', fontWeight: 900 }}>
                        🔑 +1 מפתח זהב!
                      </span>
                    )}
                    {unitResult.passed90 && (
                      <span style={{ background: '#dcfce7', color: '#15803d', padding: '5px 12px', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 900 }}>
                        🏅 מדליית שליטה בנושא
                      </span>
                    )}
                  </div>
                )}
              </div>

              {!unitResult.passed90 && (
                <button
                  type="button"
                  onClick={() => setStage('lesson')}
                  style={{
                    width: '100%',
                    padding: '0.8rem',
                    borderRadius: '14px',
                    border: '1.5px solid #007AFF',
                    background: '#ffffff',
                    color: '#007AFF',
                    fontSize: '0.9rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  📖 חזור לכלל ונסה שוב
                </button>
              )}

              <button
                type="button"
                onClick={() => setStage('list')}
                style={{
                  width: '100%',
                  padding: '0.82rem',
                  borderRadius: '14px',
                  border: 'none',
                  background: '#007AFF',
                  color: '#ffffff',
                  fontSize: '0.92rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                חזרה למסלול הנושאים 📚
              </button>
            </div>
          );
        })()}
      </div>
    </div>,
    document.body
  );
};
