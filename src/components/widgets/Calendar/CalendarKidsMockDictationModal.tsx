'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useKidsFullscreenGameMode } from '@/hooks/useKidsFullscreenGameMode';
import {
  formatHebrewExamDate,
  partitionVocabByExamDate,
  type KidsCustomVocabItem,
} from '@/utils/kidsExamPriorityEngine';
import {
  playDragonFireMatchSound,
  playMatchWrongSound,
  playUiTapSound,
  playVictoryFanfareSound,
  unlockKidsAudio,
} from '@/utils/kidsSoundEngine';
import { speakEnglish } from './StudyPromptDisplay';
import type { StudyAttemptRecord } from '@/services/calendarLayerService';

interface MockWordItem {
  en: string;
  he: string;
  cleanTarget: string;
}

interface CalendarKidsMockDictationModalProps {
  kidName?: string;
  customVocab?: KidsCustomVocabItem[];
  masteredWords?: string[];
  weakWords?: string[];
  onFinishSession: (result: {
    correctCount: number;
    totalCount: number;
    maxCombo: number;
    xpEarned: number;
    correctWords: string[];
    wrongWords: string[];
    attempts: StudyAttemptRecord[];
  }) => Promise<void>;
  onClose: () => void;
}

function normalizeAnswer(raw: string): string {
  return String(raw || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^A-Za-z\s'-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeHebrew(raw: string): string {
  return String(raw || '')
    .replace(/[\u0591-\u05C7]/g, '') // strip niqqud
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\u0590-\u05FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Fair Hebrew translation checker: accepts ANY valid comma/slash-separated meaning (e.g. "בזמן, כאשר" -> "בזמן" is correct!) */
function matchesHebrewTranslation(userRaw: string, expectedHeRaw: string): boolean {
  const userNorm = normalizeHebrew(userRaw);
  if (!userNorm || userNorm.length < 2) return false;
  const fullNorm = normalizeHebrew(expectedHeRaw);
  if (userNorm === fullNorm) return true;
  const synonyms = expectedHeRaw
    .split(/[,/;•|]+/)
    .map((s) => normalizeHebrew(s))
    .filter((s) => s.length >= 2);
  return synonyms.some(
    (syn) => syn === userNorm || (userNorm.length >= 3 && (syn.includes(userNorm) || userNorm.includes(syn)))
  );
}

function speakWordWithRate(text: string, slow: boolean) {
  if (typeof window === 'undefined') return;
  const clean = text.replace(/\([^)]*\)/g, '').trim();
  if (!clean) return;
  if (slow && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = 'en-US';
      u.rate = 0.62;
      window.speechSynthesis.speak(u);
      return;
    } catch {
      // fall through to standard helper
    }
  }
  speakEnglish(clean);
}

export const CalendarKidsMockDictationModal: React.FC<CalendarKidsMockDictationModalProps> = ({
  kidName = 'אלוף',
  customVocab = [],
  masteredWords = [],
  weakWords = [],
  onFinishSession,
  onClose,
}) => {
  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const examInfo = useMemo(() => {
    const part = partitionVocabByExamDate(customVocab, masteredWords, weakWords, todayIso);
    const targetGroup = part.nearestExam || part.upcomingExams[0] || null;
    const rawWords = targetGroup?.words?.length ? targetGroup.words : customVocab.slice(0, 14);
    const items: MockWordItem[] = rawWords
      .map((w) => ({
        en: w.en.trim(),
        he: (w.he || '').trim(),
        cleanTarget: normalizeAnswer(w.en),
      }))
      .filter((w) => w.cleanTarget.length >= 2);
    return {
      examTitle: targetGroup?.examTitle || 'חזרה גנרלית להכתבה באנגלית',
      examDateHebrew: targetGroup?.examDate ? formatHebrewExamDate(targetGroup.examDate) : 'המבחן הקרוב',
      daysUntil: targetGroup?.daysUntil,
      items,
    };
  }, [customVocab, masteredWords, weakWords, todayIso]);

  // Exam type: 'en_spelling' (type English spelling) | 'he_translation' (type Hebrew translation — no English writing required!)
  const [examMode, setExamMode] = useState<'en_spelling' | 'he_translation'>('en_spelling');
  // Phase: 'mock' (full real dictation) | 'drill' (focused weak-words drill) | 'summary'
  const [phase, setPhase] = useState<'mock' | 'drill' | 'summary'>('mock');
  const [activeList, setActiveList] = useState<MockWordItem[]>(() => examInfo.items);
  const [idx, setIdx] = useState(0);
  useKidsFullscreenGameMode(true);
  const [typed, setTyped] = useState('');
  const [showHeClue, setShowHeClue] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; expected: string; typed: string } | null>(null);
  const [results, setResults] = useState<
    Array<{ item: MockWordItem; ok: boolean; typed: string }>
  >([]);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const currentItem = activeList[idx] || null;

  // Auto-speak word whenever a new word appears (real dictation feel!)
  useEffect(() => {
    if (phase === 'summary' || !currentItem || feedback) return;
    const t = setTimeout(() => {
      speakWordWithRate(currentItem.en, false);
      inputRef.current?.focus();
    }, 260);
    return () => clearTimeout(t);
  }, [idx, phase, currentItem, feedback]);

  const handleSubmitWord = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentItem || feedback) return;
    unlockKidsAudio();
    if (!typed.trim()) return;

    let ok = false;
    let expectedDisplay = currentItem.en;
    if (examMode === 'he_translation') {
      ok = matchesHebrewTranslation(typed, currentItem.he);
      expectedDisplay = currentItem.he || currentItem.en;
    } else {
      const userNorm = normalizeAnswer(typed);
      if (!userNorm) return;
      ok = userNorm === currentItem.cleanTarget;
      expectedDisplay = currentItem.en;
    }

    if (ok) {
      playDragonFireMatchSound();
      const nextCombo = combo + 1;
      setCombo(nextCombo);
      setMaxCombo((prev) => Math.max(prev, nextCombo));
    } else {
      playMatchWrongSound();
      setCombo(0);
    }

    setFeedback({ ok, expected: expectedDisplay, typed: typed.trim() });
    setResults((prev) => [...prev, { item: currentItem, ok, typed: typed.trim() }]);
  };

  const handleNext = async () => {
    playUiTapSound();
    if (idx + 1 < activeList.length) {
      setIdx((i) => i + 1);
      setTyped('');
      setFeedback(null);
      return;
    }

    // Finished round -> show summary & persist real results to Firestore
    setPhase('summary');
    setFeedback(null);

    if (!savedOnce && results.length > 0) {
      setSaving(true);
      setSavedOnce(true);
      const correctItems = results.filter((r) => r.ok);
      const wrongItems = results.filter((r) => !r.ok);
      const correctCount = correctItems.length;
      const totalCount = results.length;
      const isPerfect = correctCount === totalCount && totalCount > 0;
      const xpEarned =
        phase === 'mock'
          ? Math.min(180, correctCount * 10 + (isPerfect ? 60 : 15))
          : Math.min(90, correctCount * 8 + 10);

      const nowIso = new Date().toISOString();
      const attempts: StudyAttemptRecord[] = results.map((r, i) => ({
        id: `mock_${Date.now()}_${i}`,
        date: todayIso,
        timestamp: nowIso,
        subject: 'english',
        mode: 'spelling',
        topicLabel:
          phase === 'mock'
            ? `חזרה גנרלית — ${examInfo.examDateHebrew}`
            : `חיזוק ממוקד מחזרה גנרלית`,
        prompt:
          examMode === 'he_translation'
            ? `מה הפירוש של "${r.item.en}"?`
            : r.item.he
            ? `הכתבה מוקראת: "${r.item.he}"`
            : `הכתבה מוקראת: "${r.item.en}"`,
        chosenOption: r.typed,
        correctOption: r.item.en,
        isCorrect: r.ok,
        hintsUsed: 0,
      }));

      if (isPerfect) playVictoryFanfareSound();
      try {
        await onFinishSession({
          correctCount,
          totalCount,
          maxCombo,
          xpEarned,
          correctWords: correctItems.map((r) => r.item.en),
          wrongWords: wrongItems.map((r) => r.item.en),
          attempts,
        });
      } catch {
        // non-fatal
      } finally {
        setSaving(false);
      }
    }
  };

  const startWeakDrill = () => {
    const missed = results.filter((r) => !r.ok).map((r) => r.item);
    if (missed.length === 0) return;
    playUiTapSound();
    setActiveList(missed);
    setIdx(0);
    setTyped('');
    setFeedback(null);
    setResults([]);
    setCombo(0);
    setSavedOnce(false);
    setPhase('drill');
  };

  const restartFullMockTest = () => {
    playUiTapSound();
    setActiveList(examInfo.items);
    setIdx(0);
    setTyped('');
    setFeedback(null);
    setResults([]);
    setCombo(0);
    setMaxCombo(0);
    setSavedOnce(false);
    setPhase('mock');
  };

  if (typeof document === 'undefined') return null;

  const correctCount = results.filter((r) => r.ok).length;
  const wrongResults = results.filter((r) => !r.ok);
  const scorePct = results.length > 0 ? Math.round((correctCount / results.length) * 100) : 0;

  return createPortal(
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2147483644,
        background: 'linear-gradient(160deg, #0f172a 0%, #1e1b4b 55%, #0f172a 100%)',
        color: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        overflowY: 'auto',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '460px',
          background: 'rgba(15, 23, 42, 0.92)',
          border: '1.5px solid rgba(129, 140, 248, 0.38)',
          borderRadius: '24px',
          padding: '1.15rem',
          boxShadow: '0 22px 50px rgba(0,0,0,0.55)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        {/* Top Bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <div>
            <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#ffffff' }}>
              {phase === 'drill' ? '⚡ חיזוק ממוקד למילים שנפלו' : '🎧 חזרה גנרלית — מבחן דוגמא'}
            </div>
            <div style={{ fontSize: '0.73rem', color: '#a5b4fc', fontWeight: 700 }}>
              📅 {examInfo.examDateHebrew}
              {typeof examInfo.daysUntil === 'number' && examInfo.daysUntil >= 0
                ? ` • ${examInfo.daysUntil === 0 ? 'המבחן היום!' : `בעוד ${examInfo.daysUntil} ימים`}`
                : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '999px',
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.08)',
              color: '#ffffff',
              fontSize: '0.95rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* Exam Format Switcher: English Spelling vs Hebrew Translation Only! */}
        {phase !== 'summary' && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '4px',
              background: 'rgba(255,255,255,0.08)',
              padding: '3px',
              borderRadius: '12px',
            }}
          >
            <button
              type="button"
              onClick={() => {
                if (examMode === 'en_spelling') return;
                playUiTapSound();
                setExamMode('en_spelling');
                setTyped('');
                setFeedback(null);
              }}
              style={{
                border: 'none',
                borderRadius: '9px',
                padding: '0.42rem 0.4rem',
                fontSize: '0.75rem',
                fontWeight: 900,
                cursor: 'pointer',
                background: examMode === 'en_spelling' ? '#3b82f6' : 'transparent',
                color: examMode === 'en_spelling' ? '#ffffff' : '#cbd5e1',
              }}
            >
              ✍️ הכתבה באנגלית
            </button>
            <button
              type="button"
              onClick={() => {
                if (examMode === 'he_translation') return;
                playUiTapSound();
                setExamMode('he_translation');
                setTyped('');
                setFeedback(null);
              }}
              style={{
                border: 'none',
                borderRadius: '9px',
                padding: '0.42rem 0.4rem',
                fontSize: '0.75rem',
                fontWeight: 900,
                cursor: 'pointer',
                background: examMode === 'he_translation' ? '#10b981' : 'transparent',
                color: examMode === 'he_translation' ? '#ffffff' : '#cbd5e1',
              }}
            >
              🇮🇱 תרגום לעברית בלבד
            </button>
          </div>
        )}

        {activeList.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '1.5rem 0.5rem', color: '#cbd5e1', fontSize: '0.88rem' }}>
            אין עדיין מילים מוגדרות למבחן הקרוב. ההורה יכול להוסיף מילים בטאב ״הכתבות״.
          </div>
        ) : phase === 'summary' ? (
          /* SUMMARY & CLOSED MASTERY LOOP */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', alignItems: 'center', textAlign: 'center' }}>
            <div
              style={{
                width: '104px',
                height: '104px',
                borderRadius: '999px',
                background:
                  scorePct === 100
                    ? 'linear-gradient(135deg, #10b981, #059669)'
                    : scorePct >= 75
                    ? 'linear-gradient(135deg, #3b82f6, #6366f1)'
                    : 'linear-gradient(135deg, #f59e0b, #ea580c)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 10px 28px rgba(0,0,0,0.35)',
              }}
            >
              <div dir="ltr" style={{ fontSize: '1.65rem', fontWeight: 900, color: '#ffffff', lineHeight: 1 }}>
                {scorePct}%
              </div>
              <div dir="ltr" style={{ fontSize: '0.78rem', fontWeight: 800, color: 'rgba(255,255,255,0.9)' }}>
                {correctCount}/{results.length}
              </div>
            </div>

            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#ffffff' }}>
              {scorePct === 100
                ? `🏆 אלוף ${kidName}! סגרת את המבחן ב-100%!`
                : scorePct >= 75
                ? `🌟 כל הכבוד ${kidName}! אתה ממש קרוב ל-100%!`
                : `💪 התחלה מצוינת ${kidName}! בוא נסגור את המילים שנפלו`}
            </div>

            {wrongResults.length > 0 ? (
              <div
                style={{
                  width: '100%',
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(251,191,36,0.35)',
                  borderRadius: '14px',
                  padding: '0.72rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                  textAlign: 'right',
                }}
              >
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#fde68a' }}>
                  🎯 {wrongResults.length} מילים שנחזק עכשיו כדי לסגור 100%:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                  {wrongResults.map((w, i) => (
                    <span
                      key={`${w.item.en}_${i}`}
                      style={{
                        background: 'rgba(15,23,42,0.85)',
                        border: '1px solid rgba(251,191,36,0.4)',
                        borderRadius: '999px',
                        padding: '3px 10px',
                        fontSize: '0.76rem',
                        fontWeight: 800,
                        color: '#ffffff',
                      }}
                    >
                      <bdi dir="ltr" style={{ color: '#93c5fd' }}>{w.item.en}</bdi>
                      {w.item.he ? ` — ${w.item.he}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div
                style={{
                  width: '100%',
                  background: 'rgba(16,185,129,0.16)',
                  border: '1px solid rgba(52,211,153,0.45)',
                  borderRadius: '14px',
                  padding: '0.7rem',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  color: '#a7f3d0',
                }}
              >
                ✅ כל {results.length} המילים נכתבו נכון ללא רמזים — מוכן לגמרי להכתבה בכיתה!
              </div>
            )}

            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {wrongResults.length > 0 && (
                <button
                  type="button"
                  onClick={startWeakDrill}
                  disabled={saving}
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    borderRadius: '14px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #f59e0b, #ea580c)',
                    color: '#ffffff',
                    fontSize: '0.9rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  ⚡ חזק עכשיו רק את {wrongResults.length} המילים האלו
                </button>
              )}

              <button
                type="button"
                onClick={restartFullMockTest}
                disabled={saving}
                style={{
                  width: '100%',
                  padding: '0.72rem',
                  borderRadius: '14px',
                  border: '1px solid rgba(129,140,248,0.5)',
                  background:
                    wrongResults.length === 0
                      ? 'linear-gradient(135deg, #10b981, #059669)'
                      : 'rgba(99,102,241,0.22)',
                  color: '#ffffff',
                  fontSize: '0.86rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                🎧 {wrongResults.length === 0 ? 'עשה עוד חזרה גנרלית לחיזוק הביטחון' : 'נסה שוב חזרה גנרלית מלאה'}
              </button>

              <button
                type="button"
                onClick={onClose}
                style={{
                  width: '100%',
                  padding: '0.6rem',
                  borderRadius: '12px',
                  border: 'none',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#cbd5e1',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                חזרה ללובי
              </button>
            </div>
          </div>
        ) : (
          /* ACTIVE AUDIO DICTATION QUESTION */
          <>
            {/* Progress bar */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', fontWeight: 800, color: '#cbd5e1' }}>
                <span>
                  מילה {idx + 1} מתוך {activeList.length}
                </span>
                <span>{combo >= 2 ? `🔥 רצף ${combo}` : '🎧 בלי רמזים — כמו בכיתה'}</span>
              </div>
              <div style={{ height: '7px', borderRadius: '999px', background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${Math.round(((idx + (feedback ? 1 : 0)) / Math.max(1, activeList.length)) * 100)}%`,
                    height: '100%',
                    borderRadius: '999px',
                    background: 'linear-gradient(90deg, #38bdf8, #818cf8)',
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>
            </div>

            {/* Big Audio Speaker Box */}
            {currentItem && (
              <div
                style={{
                  background: 'rgba(30, 41, 59, 0.85)',
                  border: '1px solid rgba(148, 163, 184, 0.25)',
                  borderRadius: '18px',
                  padding: '1rem 0.85rem',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.6rem',
                }}
              >
                <div style={{ display: 'flex', gap: '0.55rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => {
                      unlockKidsAudio();
                      speakWordWithRate(currentItem.en, false);
                    }}
                    style={{
                      padding: '0.65rem 1.15rem',
                      borderRadius: '999px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #3b82f6, #6366f1)',
                      color: '#ffffff',
                      fontSize: '0.92rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      boxShadow: '0 6px 18px rgba(59,130,246,0.35)',
                    }}
                  >
                    🔊 השמע מילה
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      unlockKidsAudio();
                      speakWordWithRate(currentItem.en, true);
                    }}
                    title="הקראה איטית"
                    style={{
                      padding: '0.65rem 0.85rem',
                      borderRadius: '999px',
                      border: '1px solid rgba(148,163,184,0.35)',
                      background: 'rgba(255,255,255,0.08)',
                      color: '#e2e8f0',
                      fontSize: '0.82rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    🐢 לאט
                  </button>
                </div>

                {/* Prompt Display: English word shown big in Hebrew-Translation Mode, OR Hebrew clue in English-Spelling Mode */}
                {examMode === 'he_translation' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem' }}>
                    <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700 }}>
                      כתוב את הפירוש בעברית של המילה:
                    </span>
                    <div
                      dir="ltr"
                      style={{
                        fontSize: '1.45rem',
                        fontWeight: 900,
                        color: '#fde68a',
                        letterSpacing: '0.03em',
                      }}
                    >
                      {currentItem.en}
                    </div>
                  </div>
                ) : currentItem.he ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    {showHeClue ? (
                      <span style={{ fontSize: '1.05rem', fontWeight: 900, color: '#fde68a' }}>
                        {currentItem.he}
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.8rem', color: '#94a3b8', fontWeight: 700 }}>
                        מצב שמיעה בלבד (כמו בכיתה)
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowHeClue((v) => !v)}
                      style={{
                        border: 'none',
                        background: 'rgba(255,255,255,0.1)',
                        color: '#cbd5e1',
                        borderRadius: '999px',
                        padding: '2px 8px',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {showHeClue ? '🙈 הסתר עברית' : '👁️ הראה עברית'}
                    </button>
                  </div>
                ) : null}

                {/* In Focused Weak-Words Drill Mode, show letter count badge for extra confidence */}
                {phase === 'drill' && !feedback && examMode === 'en_spelling' && (
                  <div style={{ fontSize: '0.73rem', color: '#93c5fd', fontWeight: 800 }}>
                    💡 אורך המילה: {currentItem.cleanTarget.replace(/\s+/g, '').length} אותיות • מתחילה ב-
                    <span dir="ltr" style={{ color: '#fde68a' }}>
                      {currentItem.cleanTarget.charAt(0).toUpperCase()}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Typing Form */}
            <form onSubmit={handleSubmitWord} style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <input
                ref={inputRef}
                type="text"
                dir={examMode === 'he_translation' ? 'rtl' : 'ltr'}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                disabled={Boolean(feedback)}
                placeholder={
                  examMode === 'he_translation'
                    ? 'כתוב כאן את התרגום בעברית...'
                    : 'Type the English word here...'
                }
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                style={{
                  width: '100%',
                  padding: '0.82rem 1rem',
                  borderRadius: '14px',
                  border: feedback
                    ? feedback.ok
                      ? '2px solid #10b981'
                      : '2px solid #f59e0b'
                    : '2px solid rgba(129, 140, 248, 0.55)',
                  background: '#0f172a',
                  color: '#ffffff',
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  textAlign: 'center',
                  letterSpacing: '0.04em',
                  outline: 'none',
                }}
              />

              {feedback ? (
                <div
                  style={{
                    background: feedback.ok ? 'rgba(16,185,129,0.18)' : 'rgba(245,158,11,0.16)',
                    border: feedback.ok ? '1px solid #34d399' : '1px solid #fbbf24',
                    borderRadius: '14px',
                    padding: '0.7rem 0.85rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '0.9rem', fontWeight: 900, color: feedback.ok ? '#6ee7b7' : '#fde68a' }}>
                    {feedback.ok
                      ? examMode === 'he_translation'
                        ? '✅ בול! תרגום מדויק!'
                        : '✅ בול! כתיב מושלם!'
                      : examMode === 'he_translation'
                      ? '💡 כמעט! הנה התרגום הנכון:'
                      : '💡 כמעט! הנה הכתיב הנכון:'}
                  </div>
                  {!feedback.ok && (
                    <div
                      dir={examMode === 'he_translation' ? 'rtl' : 'ltr'}
                      style={{ fontSize: '1.15rem', fontWeight: 900, color: '#ffffff', letterSpacing: '0.03em' }}
                    >
                      {feedback.expected}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleNext()}
                    style={{
                      marginTop: '0.2rem',
                      width: '100%',
                      padding: '0.72rem',
                      borderRadius: '12px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #2563eb, #4f46e5)',
                      color: '#ffffff',
                      fontSize: '0.9rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    {idx + 1 < activeList.length ? 'למילה הבאה ←' : 'סיים ובדוק ציון 🏆'}
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={!typed.trim()}
                  style={{
                    width: '100%',
                    padding: '0.78rem',
                    borderRadius: '14px',
                    border: 'none',
                    background: typed.trim()
                      ? 'linear-gradient(135deg, #10b981, #059669)'
                      : 'rgba(148,163,184,0.22)',
                    color: typed.trim() ? '#ffffff' : '#64748b',
                    fontSize: '0.92rem',
                    fontWeight: 900,
                    cursor: typed.trim() ? 'pointer' : 'not-allowed',
                  }}
                >
                  בדוק תשובה ✓
                </button>
              )}
            </form>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};
