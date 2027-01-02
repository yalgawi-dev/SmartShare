'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useKidsFullscreenGameMode } from '@/hooks/useKidsFullscreenGameMode';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import {
  generateDailyStudySession,
  generateWeeklyBossSession,
  GRADE_BAND_META,
  KidsGradeBand,
  KidsStudySubject,
  STUDY_SUBJECT_META,
} from '@/utils/kidsStudyEngine';
import type { StudyAttemptRecord, StudySessionResult } from '@/services/calendarLayerService';
import { fetchCommunityVocabForGrade } from '@/services/kidsCommunityVocabService';
import { playVictoryFanfareSound, playXpCoinSound } from '@/utils/kidsSoundEngine';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';
import { speakEnglish, StudyPromptDisplay } from './StudyPromptDisplay';
import { SmartRuleHintBox } from './SmartRuleHintBox';
import { extractSentenceTutorVocab } from '@/utils/kidsEnglishGlossary';

interface CalendarKidsStudyModalProps {
  grade: KidsGradeBand;
  subject: KidsStudySubject;
  skillLevel: number;
  questionCount: 3 | 5;
  mode?: 'daily' | 'weekly_boss' | 'preview';
  recentPrompts?: string[];
  focusUnitIds?: string[];
  weakWords?: string[];
  masteredWords?: string[];
  customVocab?: KidsCustomVocabItem[];
  isPracticeMode: boolean;
  onComplete?: (
    correctCount: number,
    totalCount: number,
    promptsSeen: string[],
    attempts: StudyAttemptRecord[]
  ) => Promise<StudySessionResult>;
  onClose: () => void;
}

/**
 * Duolingo × Roblox Interactive Daily Brain Quest & Weekly Review Modal (Rule 6, 8, 13, 22).
 * Supports 3 modes: 'daily' (3/5 questions), 'weekly_boss' (5-question Spaced Repetition review),
 * and 'preview' (Parent sample-question tester with zero DB writes & instant refresh!).
 */
export const CalendarKidsStudyModal: React.FC<CalendarKidsStudyModalProps> = ({
  grade,
  subject,
  skillLevel,
  questionCount,
  mode = 'daily',
  recentPrompts = [],
  focusUnitIds,
  weakWords,
  masteredWords,
  customVocab,
  isPracticeMode,
  onComplete,
  onClose,
}) => {
  useHardwareBack(true, onClose, 'kids_study_quest_modal');

  const [refreshNonce, setRefreshNonce] = useState(0);
  useKidsFullscreenGameMode(true);
  const [activeSubject, setActiveSubject] = useState<KidsStudySubject>(subject);
  const [hotStreak, setHotStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);

  const effectiveSubject = isPracticeMode || mode === 'preview' ? activeSubject : subject;

  const [communityVocab, setCommunityVocab] = useState<Array<{ en: string; he: string }>>([]);
  useEffect(() => {
    void fetchCommunityVocabForGrade(grade).then(setCommunityVocab);
  }, [grade]);

  const questions = useMemo(
    () =>
      mode === 'weekly_boss'
        ? generateWeeklyBossSession(grade, effectiveSubject, skillLevel, recentPrompts, customVocab, weakWords, masteredWords)
        : generateDailyStudySession(grade, effectiveSubject, skillLevel, questionCount, focusUnitIds, weakWords, customVocab, communityVocab, masteredWords),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grade, effectiveSubject, skillLevel, questionCount, mode, refreshNonce]
  );

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);

  useEffect(() => {
    setShowHint(false);
  }, [currentIdx, refreshNonce]);
  const [finishing, setFinishing] = useState(false);
  const [result, setResult] = useState<StudySessionResult | null>(null);
  const attemptsRef = useRef<StudyAttemptRecord[]>([]);

  if (typeof document === 'undefined') return null;

  const isPreview = mode === 'preview';
  const isBoss = mode === 'weekly_boss';
  const q = questions[currentIdx];
  const answered = selectedOpt !== null;
  const isCorrect = answered && selectedOpt === q?.correctIndex;
  const progressPct = result
    ? 100
    : Math.round(((currentIdx + (answered ? 1 : 0)) / questions.length) * 100);

  const handleRefreshPreview = () => {
    setRefreshNonce((n) => n + 1);
    setCurrentIdx(0);
    setSelectedOpt(null);
    setCorrectCount(0);
    setResult(null);
    attemptsRef.current = [];
  };

  const recordAttempt = (chosenIdx: number | null) => {
    if (!q || isPreview) return;
    const now = new Date();
    const dateYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const subjectVal: StudyAttemptRecord['subject'] =
      q.subject === 'math' || q.subject === 'english' || q.subject === 'hebrew' ? q.subject : 'general';
    attemptsRef.current.push({
      id: `att_${Date.now()}_${currentIdx}`,
      date: dateYmd,
      timestamp: now.toISOString(),
      subject: subjectVal,
      topicLabel: isBoss ? 'אתגר האלופים השבועי' : isPracticeMode ? 'אימון חופשי' : 'אתגר יומי',
      prompt: q.prompt,
      chosenOption: chosenIdx !== null ? String(q.options[chosenIdx] ?? '') : '',
      correctOption: String(q.options[q.correctIndex] ?? ''),
      isCorrect: chosenIdx !== null && chosenIdx === q.correctIndex,
      skipped: chosenIdx === null,
      mode: isBoss ? 'weekly_boss' : 'daily',
    });
  };

  const handleSelectOption = (idx: number) => {
    if (answered || !q) return;
    setSelectedOpt(idx);
    recordAttempt(idx);
    if (idx === q.correctIndex) {
      setCorrectCount((c) => c + 1);
      setHotStreak((prev) => {
        const next = prev + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });
      playXpCoinSound(false);
    } else {
      setHotStreak(0);
    }
  };

  const handleNext = async () => {
    if (!answered && q) {
      recordAttempt(null);
    }
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((i) => i + 1);
      setSelectedOpt(null);
      return;
    }
    if (isPreview || !onComplete) {
      setResult({
        xpAwarded: 0,
        usedDoubleXp: false,
        earnedKey: false,
        nextSkillLevel: skillLevel,
        leveledUp: false,
        justReachedGoal: false,
        nextXp: 0,
        isPractice: true,
      });
      return;
    }
    setFinishing(true);
    try {
      const promptsSeen = questions.map((item) => item.prompt);
      const res = await Promise.race([
        onComplete(correctCount, questions.length, promptsSeen, [...attemptsRef.current]),
        new Promise<StudySessionResult>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), 6000)
        ),
      ]);
      setResult(res);
      if (correctCount === questions.length || res.justReachedGoal || (isBoss && correctCount >= 4)) {
        playVictoryFanfareSound();
      } else if (res.xpAwarded > 0) {
        playXpCoinSound(res.usedDoubleXp);
      }
    } catch (err) {
      console.warn('[CalendarKidsStudyModal] finish fallback:', err);
      setResult({
        xpAwarded: 0,
        usedDoubleXp: false,
        earnedKey: false,
        nextSkillLevel: skillLevel,
        leveledUp: false,
        justReachedGoal: false,
        nextXp: 0,
        isPractice: isPracticeMode,
      });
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
        zIndex: 1000025,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '440px',
          background: '#F2F2F7',
          borderRadius: '24px',
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.42)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Top Progress Header */}
        <div
          style={{
            background: '#ffffff',
            padding: '0.8rem 1rem',
            borderBottom: '0.5px solid #E5E5EA',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span style={{ fontSize: '1.1rem' }}>{isPreview ? '👁️' : isBoss ? '🏆' : '🧠'}</span>
              <span style={{ fontSize: '0.88rem', fontWeight: 900, color: '#1c1c1e' }}>
                {isPreview
                  ? 'תצוגה מקדימה להורה'
                  : isBoss
                    ? 'אתגר האלופים השבועי (+30 ⭐)'
                    : isPracticeMode
                      ? 'אימון חופשי'
                      : 'האתגר הלימודי היומי'}
              </span>
              <span
                style={{
                  fontSize: '0.67rem',
                  fontWeight: 800,
                  background: '#eef2ff',
                  color: '#4338ca',
                  padding: '2px 7px',
                  borderRadius: '999px',
                }}
              >
                {GRADE_BAND_META[grade].short} • רמה {Math.max(1, Math.min(5, Math.round(skillLevel)))}/5
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              style={{
                border: 'none',
                background: '#E5E5EA',
                color: '#1c1c1e',
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>
          <div style={{ height: '7px', borderRadius: '999px', background: '#E5E5EA', overflow: 'hidden' }}>
            <div
              style={{
                width: `${progressPct}%`,
                height: '100%',
                borderRadius: '999px',
                background: 'linear-gradient(90deg, #34C759, #007AFF)',
                transition: 'width 0.35s ease',
              }}
            />
          </div>
        </div>

        {/* Body */}
        {!result && q ? (
          <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            {isPreview && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.4rem',
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: '11px',
                  padding: '0.42rem 0.65rem',
                  fontSize: '0.71rem',
                  fontWeight: 800,
                  color: '#1e40af',
                }}
              >
                <span>👁️ בדיקת דוגמאות בלבד (לא משנה נקודות)</span>
                <button
                  type="button"
                  onClick={handleRefreshPreview}
                  style={{
                    border: 'none',
                    background: '#2563eb',
                    color: '#ffffff',
                    borderRadius: '8px',
                    padding: '3px 8px',
                    fontSize: '0.69rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  🔄 שאלות אחרות
                </button>
              </div>
            )}

            {/* Free Practice / Preview Subject Switcher — Crisp 2x2 Apple Grid (no orphan 4th pill!) */}
            {(isPracticeMode || isPreview) && !isBoss && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.32rem' }}>
                {(['mix', 'math', 'english', 'hebrew', 'general'] as KidsStudySubject[]).map((subId) => {
                  const active = activeSubject === subId;
                  return (
                    <button
                      key={subId}
                      type="button"
                      onClick={() => {
                        setActiveSubject(subId);
                        handleRefreshPreview();
                      }}
                      style={{
                        border: active ? '1.5px solid #007AFF' : '1px solid #d1d5db',
                        background: active ? '#eff6ff' : '#ffffff',
                        color: active ? '#1d4ed8' : '#475569',
                        borderRadius: '11px',
                        padding: '0.34rem 0.5rem',
                        fontSize: '0.73rem',
                        fontWeight: active ? 900 : 700,
                        cursor: 'pointer',
                      }}
                    >
                      {STUDY_SUBJECT_META[subId].icon} {STUDY_SUBJECT_META[subId].label}
                    </button>
                  );
                })}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.73rem', fontWeight: 800, color: '#8e8e93' }}>
              <span>
                {STUDY_SUBJECT_META[q.subject].icon} {STUDY_SUBJECT_META[q.subject].label}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                {hotStreak >= 2 && (
                  <span style={{ color: '#ea580c', background: '#fff7ed', padding: '1px 7px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 900 }}>
                    🔥 {hotStreak} ברצף!
                  </span>
                )}
                <span>
                  שאלה {currentIdx + 1} מתוך {questions.length}
                </span>
              </div>
            </div>

            {/* Question Card (BiDi-Safe Apple/Duolingo Formatter!) */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '18px',
                padding: '1.15rem 1rem',
                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.05)',
              }}
            >
              <StudyPromptDisplay
                prompt={q.prompt}
                filledAnswer={answered ? q.options[q.correctIndex] : undefined}
                autoSpeak
              />
              {q.hint && (
                <div style={{ marginTop: '0.7rem' }}>
                  <SmartRuleHintBox
                    hint={q.hint}
                    isOpen={showHint}
                    onToggle={() => setShowHint((v) => !v)}
                    theme="light"
                  />
                </div>
              )}
            </div>

            {/* 4 Options */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              {q.options.map((opt, idx) => {
                const isPicked = selectedOpt === idx;
                const isRightOpt = idx === q.correctIndex;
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
                    onClick={() => handleSelectOption(idx)}
                    style={{
                      padding: '0.82rem 0.65rem',
                      borderRadius: '14px',
                      border,
                      background: bg,
                      color,
                      fontSize: '0.94rem',
                      fontWeight: 800,
                      cursor: answered ? 'default' : 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {/* Gentle Skip Question option so the kid never feels trapped or pressured */}
            {!answered && (
              <button
                type="button"
                disabled={finishing}
                onClick={() => void handleNext()}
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
                {currentIdx + 1 < questions.length ? 'דלג על שאלה זו ←' : 'דלג וסיים ←'}
              </button>
            )}

            {/* Instant Feedback & Explanation */}
            {answered && (
              <div
                style={{
                  background: isCorrect ? '#f0fdf4' : '#fff7ed',
                  border: `1px solid ${isCorrect ? '#86efac' : '#fed7aa'}`,
                  borderRadius: '14px',
                  padding: '0.7rem 0.85rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.25rem',
                }}
              >
                <div style={{ fontSize: '0.84rem', fontWeight: 900, color: isCorrect ? '#15803d' : '#c2410c' }}>
                  {isCorrect ? '✅ תשובה נכונה! אלוף!' : '💡 כמעט! הנה ההסבר:'}
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', lineHeight: 1.45 }}>
                  {q.explanation}
                </div>
                {(() => {
                  const quoteMatch = q.prompt.match(/"([^"]+)"/);
                  if (!quoteMatch || !/[A-Za-z]/.test(quoteMatch[1])) return null;
                  const completed = quoteMatch[1].replace(/___+/g, q.options[q.correctIndex] || '');
                  const chips = extractSentenceTutorVocab(completed, q.options[q.correctIndex]);
                  if (chips.length === 0) return null;
                  return (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.32rem', marginTop: '0.45rem' }}>
                      {chips.map((ch) => (
                        <button
                          key={ch.en}
                          type="button"
                          onClick={() => speakEnglish(ch.en)}
                          style={{
                            border: ch.isAnswer ? '1.5px solid #22c55e' : '1px solid #cbd5e1',
                            background: ch.isAnswer ? '#dcfce7' : '#ffffff',
                            color: ch.isAnswer ? '#14532d' : '#1e293b',
                            borderRadius: '999px',
                            padding: '2px 9px',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <span>🔊</span>
                          <span dir="ltr" style={{ fontWeight: 900 }}>{ch.en}</span>
                          <span>=</span>
                          <span>{ch.he}</span>
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}

            {answered && (
              <button
                type="button"
                disabled={finishing}
                onClick={() => void handleNext()}
                style={{
                  width: '100%',
                  padding: '0.78rem',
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
                  ? '⏳ מחשב פרס...'
                  : currentIdx + 1 < questions.length
                    ? 'לשאלה הבאה ←'
                    : 'סיים וקבל פרס 🏆'}
              </button>
            )}
          </div>
        ) : result ? (
          /* Summary Victory Screen */
          <div style={{ padding: '1.3rem 1.1rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ fontSize: '3.2rem', lineHeight: 1 }}>
              {correctCount === questions.length ? '🏆' : correctCount >= Math.ceil(questions.length / 2) ? '🌟' : '💪'}
            </div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#1c1c1e' }}>
              {correctCount === questions.length
                ? 'מושלם! 100% הצלחה!'
                : `כל הכבוד! ענית נכון על ${correctCount} מתוך ${questions.length}`}
            </div>

            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              {result.xpAwarded > 0 && (
                <span style={{ background: '#fef08a', color: '#854d0e', padding: '4px 12px', borderRadius: '999px', fontSize: '0.84rem', fontWeight: 900 }}>
                  ⭐ +{result.xpAwarded} נק׳{result.usedDoubleXp ? ' (⚡ 2x!)' : ''}
                </span>
              )}
              {result.earnedKey && (
                <span style={{ background: '#fed7aa', color: '#9a3412', padding: '4px 12px', borderRadius: '999px', fontSize: '0.84rem', fontWeight: 900 }}>
                  🔑 +1 מפתח זהב!
                </span>
              )}
              {result.leveledUp && (
                <span style={{ background: '#dbeafe', color: '#1d4ed8', padding: '4px 12px', borderRadius: '999px', fontSize: '0.84rem', fontWeight: 900 }}>
                  ⬆️ עלית לרמת קושי {result.nextSkillLevel}/5!
                </span>
              )}
              {result.isPractice && (
                <span style={{ background: '#E5E5EA', color: '#3c3c43', padding: '4px 12px', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 800 }}>
                  אימון חופשי (ללא נקודות פרס) • הדיוק והרמה עודכנו!
                </span>
              )}
              {bestStreak >= 3 && (
                <span style={{ background: '#fff7ed', color: '#c2410c', padding: '4px 12px', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 900 }}>
                  🔥 שיא רצף: {bestStreak} תשובות נכונות ברצף!
                </span>
              )}
            </div>

            {(isPracticeMode || isPreview) && !isBoss && (
              <button
                type="button"
                onClick={handleRefreshPreview}
                style={{
                  width: '100%',
                  padding: '0.72rem',
                  borderRadius: '14px',
                  border: '1.5px solid #007AFF',
                  background: '#eff6ff',
                  color: '#1d4ed8',
                  fontSize: '0.9rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                🔄 תרגל עוד סט שאלות
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              style={{
                width: '100%',
                marginTop: '0.35rem',
                padding: '0.78rem',
                borderRadius: '14px',
                border: 'none',
                background: 'linear-gradient(135deg, #007AFF, #4f46e5)',
                color: '#ffffff',
                fontSize: '0.94rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              חזרה ליומן 🚀
            </button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
};
