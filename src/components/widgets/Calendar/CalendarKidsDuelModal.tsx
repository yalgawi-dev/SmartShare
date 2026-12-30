'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useKidsFullscreenGameMode } from '@/hooks/useKidsFullscreenGameMode';
import {
  createKidsDuelChallenge,
  fetchKidsDuelByIdOrCode,
  submitOpponentDuelResult,
  type FrozenDuelQuestion,
  type KidsDuelChallenge,
} from '@/services/kidsDuelService';
import {
  generateAdaptiveQuestionBatch,
  type KidsGradeBand,
  type KidsStudySubject,
} from '@/utils/kidsStudyEngine';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';
import { getArenaHeroById } from '@/utils/kidsArenaCatalog';
import {
  playHeroAttackSound,
  playMatchWrongSound,
  playUiTapSound,
  playVictoryFanfareSound,
  unlockKidsAudio,
} from '@/utils/kidsSoundEngine';
import { StudyPromptDisplay } from './StudyPromptDisplay';
import { SmartRuleHintBox } from './SmartRuleHintBox';
import { MAIN_APP_ORIGIN } from '@/constants/version';

interface CalendarKidsDuelModalProps {
  currentUserId: string;
  currentUserName: string;
  currentHeroId: string;
  layerId: string;
  /** Parent UID to notify when kid challenges parent */
  parentUid?: string | null;
  parentName?: string;
  grade?: KidsGradeBand;
  subject?: KidsStudySubject;
  skillLevel?: number;
  focusUnitIds?: string[];
  customVocab?: KidsCustomVocabItem[];
  masteredWords?: string[];
  weakWords?: string[];
  /** If opened from an incoming duel banner or `?duel=...` link */
  initialDuel?: KidsDuelChallenge | null;
  onOpenLeaderboard?: () => void;
  onRewardEarned?: (xp: number, coins: number, won: boolean) => Promise<void>;
  onClose: () => void;
}

type DuelStage = 'lobby' | 'playing' | 'sent' | 'result';

export const CalendarKidsDuelModal: React.FC<CalendarKidsDuelModalProps> = ({
  currentUserId,
  currentUserName,
  currentHeroId,
  layerId,
  parentUid,
  parentName = 'ההורה',
  grade = 'g5_6',
  subject = 'mix',
  skillLevel = 2,
  focusUnitIds,
  customVocab = [],
  masteredWords = [],
  weakWords = [],
  initialDuel = null,
  onOpenLeaderboard,
  onRewardEarned,
  onClose,
}) => {
  const isIncomingToPlay = Boolean(
    initialDuel &&
      initialDuel.status === 'waiting_opponent' &&
      initialDuel.challengerUid !== currentUserId
  );
  const isAlreadyCompleted = Boolean(initialDuel && initialDuel.status === 'completed');

  const [stage, setStage] = useState<DuelStage>(() => {
    if (isAlreadyCompleted) return 'result';
    if (isIncomingToPlay) return 'playing';
    if (initialDuel && initialDuel.challengerUid === currentUserId) return 'sent';
    return 'lobby';
  });

  const [targetType, setTargetType] = useState<'parent' | 'friend'>('parent');
  const [activeDuel, setActiveDuel] = useState<KidsDuelChallenge | null>(initialDuel);
  const [questions, setQuestions] = useState<FrozenDuelQuestion[]>(() =>
    initialDuel?.questions ? initialDuel.questions : []
  );
  const [qIdx, setQIdx] = useState(0);
  useKidsFullscreenGameMode(true);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  // Synchronous refs eliminate stale closures & rapid double-tap score bugs!
  const scoreRef = useRef(0);
  const answeringLockRef = useRef(false);
  const [showHint, setShowHint] = useState(false);
  const [saving, setSaving] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinError, setJoinError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const startedAtRef = useRef<number>(Date.now());
  const [elapsedSec, setElapsedSec] = useState(0);

  const myHero = useMemo(() => getArenaHeroById(currentHeroId), [currentHeroId]);

  useEffect(() => {
    if (stage !== 'playing') return;
    startedAtRef.current = Date.now();
    setElapsedSec(0);
    const t = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 500);
    return () => window.clearInterval(t);
  }, [stage]);

  const startNewChallenge = (mode: 'parent' | 'friend') => {
    unlockKidsAudio();
    playUiTapSound();
    setTargetType(mode);
    const fresh = generateAdaptiveQuestionBatch(
      grade,
      subject,
      skillLevel,
      5,
      focusUnitIds,
      weakWords,
      customVocab,
      undefined,
      masteredWords
    );
    const frozen: FrozenDuelQuestion[] = fresh.slice(0, 5).map((q, i) => ({
      id: q.id || `dq_${i}`,
      subject: q.subject,
      prompt: q.prompt,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      hint: q.hint,
    }));
    setActiveDuel(null);
    setQuestions(frozen);
    setQIdx(0);
    setScore(0);
    scoreRef.current = 0;
    answeringLockRef.current = false;
    setSelectedOpt(null);
    setShowHint(false);
    setStage('playing');
  };

  const handleJoinByCode = async () => {
    setJoinError('');
    const code = joinCodeInput.trim();
    if (code.length < 5) {
      setJoinError('הזן קוד קרב בן 6 תווים.');
      return;
    }
    const found = await fetchKidsDuelByIdOrCode(code);
    if (!found) {
      setJoinError('לא נמצא קרב עם הקוד הזה. בדוק שכתבת נכון.');
      return;
    }
    setActiveDuel(found);
    setQuestions(found.questions || []);
    setQIdx(0);
    setScore(0);
    scoreRef.current = 0;
    answeringLockRef.current = false;
    setSelectedOpt(null);
    setShowHint(false);
    if (found.status === 'completed') {
      setStage('result');
    } else if (found.challengerUid === currentUserId) {
      setStage('sent');
    } else {
      setStage('playing');
    }
  };

  const handlePickOption = (optIdx: number) => {
    if (answeringLockRef.current || selectedOpt !== null) return;
    answeringLockRef.current = true;
    unlockKidsAudio();
    const q = questions[qIdx];
    if (!q) {
      answeringLockRef.current = false;
      return;
    }
    setSelectedOpt(optIdx);
    const isCorrect = Number(optIdx) === Number(q.correctIndex);
    if (isCorrect) {
      scoreRef.current += 1;
      playHeroAttackSound(scoreRef.current);
      setScore(scoreRef.current);
    } else {
      playMatchWrongSound();
    }
    const finalScoreSoFar = scoreRef.current;

    window.setTimeout(async () => {
      if (qIdx + 1 < questions.length) {
        setQIdx((i) => i + 1);
        setSelectedOpt(null);
        setShowHint(false);
        answeringLockRef.current = false;
        return;
      }

      // Finished all 5 questions!
      const totalSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      setSaving(true);
      try {
        if (activeDuel && activeDuel.status === 'waiting_opponent' && activeDuel.challengerUid !== currentUserId) {
          // Opponent (Parent or Friend) submitting their run!
          const updated = await submitOpponentDuelResult(activeDuel, {
            uid: currentUserId,
            name: currentUserName,
            heroId: currentHeroId,
            score: finalScoreSoFar,
            timeSec: totalSec,
          });
          setActiveDuel(updated);
          playVictoryFanfareSound();
          setStage('result');
          if (onRewardEarned) {
            const won = updated.winnerUid === currentUserId;
            await onRewardEarned(won ? 25 : 12, won ? 25 : 10, won);
          }
        } else {
          // Challenger creating the duel challenge!
          const created = await createKidsDuelChallenge({
            layerId,
            targetType,
            targetUid: targetType === 'parent' ? parentUid : null,
            challengerUid: currentUserId,
            challengerName: currentUserName,
            challengerHeroId: currentHeroId,
            challengerScore: finalScoreSoFar,
            challengerTimeSec: totalSec,
            questions: questions as any,
          });
          setActiveDuel(created);
          playVictoryFanfareSound();
          setStage('sent');
          if (onRewardEarned) {
            await onRewardEarned(Math.max(10, finalScoreSoFar * 4), Math.max(10, finalScoreSoFar * 5), finalScoreSoFar >= 3);
          }
        }
      } catch (err) {
        console.error('[CalendarKidsDuelModal] save error:', err);
      } finally {
        setSaving(false);
        answeringLockRef.current = false;
      }
    }, 850);
  };

  const duelLink = activeDuel ? `${MAIN_APP_ORIGIN}/calendar?duel=${encodeURIComponent(activeDuel.id)}` : '';

  const handleShareWhatsApp = () => {
    if (!activeDuel) return;
    const text = `⚔️ ${activeDuel.challengerName} מזמין אותך לקרב 1v1 ב-MySpace!\nהוא ענה על ${activeDuel.challengerScore}/${activeDuel.totalQuestions} ב-${activeDuel.challengerTimeSec} שנ׳ 🔥\nקוד קרב: ${activeDuel.shortCode}\nלחץ להצטרף לקרב:\n${duelLink}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const q = questions[qIdx];

  const modalNode = (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999999,
        background: 'rgba(2, 6, 23, 0.86)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '460px',
          maxHeight: '92dvh',
          overflowY: 'auto',
          borderRadius: '26px',
          background: 'linear-gradient(180deg, #0f172a 0%, #1e1b4b 55%, #0f172a 100%)',
          border: '2px solid rgba(168, 85, 247, 0.55)',
          boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
          color: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Top Header */}
        <div
          style={{
            padding: '0.9rem 1rem',
            background: 'linear-gradient(135deg, rgba(124, 58, 237, 0.45), rgba(37, 99, 235, 0.4))',
            borderBottom: '1px solid rgba(255,255,255,0.12)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <img
              src={myHero.imageUrl}
              alt={myHero.name}
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '12px',
                objectFit: 'cover',
                border: '2px solid #facc15',
              }}
            />
            <div>
              <div style={{ fontSize: '0.98rem', fontWeight: 900 }}>⚔️ קרב 1v1 ראש-בראש</div>
              <div style={{ fontSize: '0.7rem', color: '#cbd5e1', fontWeight: 700 }}>
                אתגר את ההורה או חבר על אותן 5 שאלות!
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.1)',
              color: '#ffffff',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* STAGE 1: LOBBY */}
        {stage === 'lobby' && (
          <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            {parentUid && parentUid !== currentUserId && (
              <button
                type="button"
                onClick={() => startNewChallenge('parent')}
                style={{
                  border: 'none',
                  borderBottom: '4px solid #b45309',
                  borderRadius: '18px',
                  padding: '0.95rem 1rem',
                  background: 'linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)',
                  color: '#ffffff',
                  cursor: 'pointer',
                  textAlign: 'right',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  boxShadow: '0 10px 24px rgba(234, 88, 12, 0.35)',
                }}
              >
                <div>
                  <div style={{ fontSize: '1rem', fontWeight: 900 }}>
                    👨‍👩‍👧 אתגר את {parentName} לקרב!
                  </div>
                  <div style={{ fontSize: '0.75rem', opacity: 0.94, fontWeight: 700, marginTop: '0.15rem' }}>
                    ענה על 5 שאלות ← נשלח להורה התראת Push לטלפון! 🏆
                  </div>
                </div>
                <span style={{ fontSize: '1.8rem' }}>⚔️</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => startNewChallenge('friend')}
              style={{
                border: 'none',
                borderBottom: '4px solid #15803d',
                borderRadius: '18px',
                padding: '0.95rem 1rem',
                background: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)',
                color: '#ffffff',
                cursor: 'pointer',
                textAlign: 'right',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                boxShadow: '0 10px 24px rgba(22, 163, 74, 0.32)',
              }}
            >
              <div>
                <div style={{ fontSize: '1rem', fontWeight: 900 }}>📲 אתגר חבר בוואטסאפ!</div>
                <div style={{ fontSize: '0.75rem', opacity: 0.94, fontWeight: 700, marginTop: '0.15rem' }}>
                  קבע שיא על 5 שאלות ← שלח קוד/קישור לחבר שיתחרה בך!
                </div>
              </div>
              <span style={{ fontSize: '1.8rem' }}>🔥</span>
            </button>

            <div
              style={{
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.14)',
                borderRadius: '16px',
                padding: '0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#e2e8f0' }}>
                🔑 קיבלת קוד קרב מחבר?
              </div>
              <div style={{ display: 'flex', gap: '0.45rem' }}>
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="למשל: A7K9P2"
                  maxLength={10}
                  dir="ltr"
                  style={{
                    flex: 1,
                    borderRadius: '11px',
                    border: '1px solid rgba(255,255,255,0.22)',
                    background: 'rgba(15,23,42,0.7)',
                    color: '#ffffff',
                    padding: '0.5rem 0.7rem',
                    fontSize: '0.92rem',
                    fontWeight: 900,
                    textAlign: 'center',
                    letterSpacing: '0.12em',
                  }}
                />
                <button
                  type="button"
                  onClick={handleJoinByCode}
                  style={{
                    border: 'none',
                    borderRadius: '11px',
                    padding: '0.5rem 0.9rem',
                    background: '#6366f1',
                    color: '#ffffff',
                    fontWeight: 900,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  הצטרף ⚔️
                </button>
              </div>
              {joinError && <div style={{ fontSize: '0.75rem', color: '#fca5a5', fontWeight: 700 }}>{joinError}</div>}
            </div>
          </div>
        )}

        {/* STAGE 2: PLAYING 5 QUESTIONS */}
        {stage === 'playing' && q && (
          <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            {activeDuel && activeDuel.challengerUid !== currentUserId && (
              <div
                style={{
                  background: 'rgba(245, 158, 11, 0.16)',
                  border: '1px solid rgba(251, 191, 36, 0.45)',
                  borderRadius: '14px',
                  padding: '0.55rem 0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                }}
              >
                <span>⚔️ נגד {activeDuel.challengerName}</span>
                <span style={{ color: '#fde047' }}>
                  יעד לניצחון: {activeDuel.challengerScore}/{activeDuel.totalQuestions} ({activeDuel.challengerTimeSec} שנ׳)
                </span>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 800 }}>
              <span style={{ color: '#93c5fd' }}>
                שאלה {qIdx + 1} מתוך {questions.length}
              </span>
              <span style={{ color: '#fde047' }}>⭐ {score} נכונות</span>
              <span style={{ color: '#cbd5e1' }}>⏱️ {elapsedSec}s</span>
            </div>

            <div
              style={{
                background: '#ffffff',
                color: '#0f172a',
                borderRadius: '18px',
                padding: '1rem 0.9rem',
                textAlign: 'center',
                boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
              }}
            >
              <StudyPromptDisplay prompt={q.prompt} autoSpeak />
            </div>

            {q.hint && (
              <SmartRuleHintBox
                hint={q.hint}
                isOpen={showHint}
                onToggle={() => setShowHint((v) => !v)}
                theme="dark"
              />
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
              {q.options.map((opt, idx) => {
                const picked = selectedOpt === idx;
                const isCorrect = idx === q.correctIndex;
                const showState = selectedOpt !== null;
                let bg = 'rgba(30, 41, 59, 0.95)';
                let borderBottom = '4px solid #334155';
                if (showState && isCorrect) {
                  bg = 'linear-gradient(135deg, #16a34a, #15803d)';
                  borderBottom = '4px solid #14532d';
                } else if (showState && picked && !isCorrect) {
                  bg = 'linear-gradient(135deg, #dc2626, #b91c1c)';
                  borderBottom = '4px solid #7f1d1d';
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={selectedOpt !== null || saving}
                    onClick={() => handlePickOption(idx)}
                    style={{
                      border: '1.5px solid rgba(255,255,255,0.18)',
                      borderBottom,
                      borderRadius: '15px',
                      padding: '0.8rem 0.6rem',
                      background: bg,
                      color: '#ffffff',
                      fontSize: '0.92rem',
                      fontWeight: 900,
                      cursor: selectedOpt !== null ? 'default' : 'pointer',
                      minHeight: '56px',
                    }}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STAGE 3: CHALLENGE SENT (WAITING FOR PARENT / FRIEND) */}
        {stage === 'sent' && activeDuel && (
          <div style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem', textAlign: 'center' }}>
            <div style={{ fontSize: '2.6rem' }}>🔥⚔️</div>
            <div style={{ fontSize: '1.12rem', fontWeight: 900 }}>
              כל הכבוד {activeDuel.challengerName}! קבעת שיא של {activeDuel.challengerScore}/{activeDuel.totalQuestions}
            </div>
            <div style={{ fontSize: '0.82rem', color: '#cbd5e1', fontWeight: 700 }}>
              זמן: {activeDuel.challengerTimeSec} שניות • קיבלת בונוס XP ומטבעות 🪙!
            </div>

            {activeDuel.targetType === 'parent' ? (
              <div
                style={{
                  width: '100%',
                  background: 'rgba(16, 185, 129, 0.16)',
                  border: '1px solid rgba(52, 211, 153, 0.45)',
                  borderRadius: '16px',
                  padding: '0.85rem',
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  color: '#a7f3d0',
                }}
              >
                🔔 התראת Push נשלחה עכשיו לטלפון של {parentName}! ברגע שיענו על השאלות תקבל הודעה מי ניצח 🏆
              </div>
            ) : (
              <div
                style={{
                  width: '100%',
                  background: 'rgba(255,255,255,0.07)',
                  border: '1px solid rgba(255,255,255,0.16)',
                  borderRadius: '16px',
                  padding: '0.85rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                }}
              >
                <div style={{ fontSize: '0.78rem', color: '#cbd5e1', fontWeight: 700 }}>קוד הקרב לשליחה לחבר:</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 900, letterSpacing: '0.18em', color: '#fde047' }} dir="ltr">
                  {activeDuel.shortCode}
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={handleShareWhatsApp}
                    style={{
                      flex: 1,
                      border: 'none',
                      borderBottom: '3px solid #15803d',
                      borderRadius: '12px',
                      padding: '0.65rem',
                      background: '#22c55e',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                    }}
                  >
                    📲 שלח בוואטסאפ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(activeDuel.shortCode).catch(() => {});
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1800);
                    }}
                    style={{
                      border: '1px solid rgba(255,255,255,0.25)',
                      borderRadius: '12px',
                      padding: '0.65rem 0.9rem',
                      background: 'rgba(255,255,255,0.1)',
                      color: '#ffffff',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    {copiedCode ? '✅ הועתק' : '📋 העתק'}
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              style={{
                width: '100%',
                border: '1px solid rgba(255,255,255,0.22)',
                borderRadius: '14px',
                padding: '0.7rem',
                background: 'rgba(255,255,255,0.08)',
                color: '#ffffff',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              סיום וחזרה ליומן
            </button>
          </div>
        )}

        {/* STAGE 4: HEAD-TO-HEAD VS RESULT */}
        {stage === 'result' && activeDuel && (() => {
          const heroA = getArenaHeroById(activeDuel.challengerHeroId);
          const heroB = getArenaHeroById(activeDuel.opponentHeroId);
          const iWon = activeDuel.winnerUid === currentUserId;
          const isTie = activeDuel.winnerUid === 'tie';
          const winnerName =
            activeDuel.winnerUid === activeDuel.challengerUid
              ? activeDuel.challengerName
              : activeDuel.opponentName || 'המתחרה';

          return (
            <div style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.9rem', textAlign: 'center' }}>
              <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#fde047' }}>
                {isTie ? '🤝 תיקו מטורף!' : iWon ? '🏆 ניצחת בקרב!' : `🏆 ${winnerName} ניצח הפעם!`}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '0.5rem' }}>
                <div
                  style={{
                    background: activeDuel.winnerUid === activeDuel.challengerUid ? 'rgba(250, 204, 21, 0.18)' : 'rgba(255,255,255,0.06)',
                    border: activeDuel.winnerUid === activeDuel.challengerUid ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.14)',
                    borderRadius: '16px',
                    padding: '0.75rem 0.5rem',
                  }}
                >
                  <img
                    src={heroA.imageUrl}
                    alt={activeDuel.challengerName}
                    style={{ width: '64px', height: '64px', borderRadius: '16px', objectFit: 'cover', margin: '0 auto 0.4rem', display: 'block' }}
                  />
                  <div style={{ fontWeight: 900, fontSize: '0.86rem' }}>{activeDuel.challengerName}</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#fde047', marginTop: '0.2rem' }}>
                    {activeDuel.challengerScore}/{activeDuel.totalQuestions}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>⏱️ {activeDuel.challengerTimeSec} שנ׳</div>
                  {activeDuel.winnerUid === activeDuel.challengerUid && (
                    <div style={{ marginTop: '0.3rem', fontSize: '0.68rem', fontWeight: 900, color: '#fde047', background: 'rgba(250,204,21,0.2)', borderRadius: '999px', padding: '2px 6px' }}>
                      👑 אלוף הקרב! (+25⭐)
                    </div>
                  )}
                </div>

                <div style={{ fontSize: '1.2rem', fontWeight: 900, color: '#f97316' }}>VS</div>

                <div
                  style={{
                    background: activeDuel.winnerUid === activeDuel.opponentUid ? 'rgba(250, 204, 21, 0.18)' : 'rgba(255,255,255,0.06)',
                    border: activeDuel.winnerUid === activeDuel.opponentUid ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.14)',
                    borderRadius: '16px',
                    padding: '0.75rem 0.5rem',
                  }}
                >
                  <img
                    src={heroB.imageUrl}
                    alt={activeDuel.opponentName || 'מתחרה'}
                    style={{ width: '64px', height: '64px', borderRadius: '16px', objectFit: 'cover', margin: '0 auto 0.4rem', display: 'block' }}
                  />
                  <div style={{ fontWeight: 900, fontSize: '0.86rem' }}>{activeDuel.opponentName || 'מתחרה'}</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#34d399', marginTop: '0.2rem' }}>
                    {activeDuel.opponentScore ?? 0}/{activeDuel.totalQuestions}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>⏱️ {activeDuel.opponentTimeSec ?? 0} שנ׳</div>
                  {activeDuel.winnerUid === activeDuel.opponentUid && (
                    <div style={{ marginTop: '0.3rem', fontSize: '0.68rem', fontWeight: 900, color: '#fde047', background: 'rgba(250,204,21,0.2)', borderRadius: '999px', padding: '2px 6px' }}>
                      👑 אלוף הקרב! (+25⭐)
                    </div>
                  )}
                </div>
              </div>

              {onOpenLeaderboard && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLeaderboard();
                  }}
                  style={{
                    width: '100%',
                    border: '1px solid #facc15',
                    borderBottom: '3px solid #a16207',
                    borderRadius: '14px',
                    padding: '0.68rem',
                    background: 'linear-gradient(135deg, rgba(234,179,8,0.28), rgba(245,158,11,0.22))',
                    color: '#fef08a',
                    fontWeight: 900,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                  }}
                >
                  🏆 צפה במיקום שלך בטבלת המובילים הארצית (Top-10)!
                </button>
              )}

              <div style={{ display: 'flex', gap: '0.55rem' }}>
                <button
                  type="button"
                  onClick={() => setStage('lobby')}
                  style={{
                    flex: 1,
                    border: 'none',
                    borderBottom: '3px solid #b45309',
                    borderRadius: '14px',
                    padding: '0.72rem',
                    background: 'linear-gradient(135deg, #f59e0b, #ea580c)',
                    color: '#ffffff',
                    fontWeight: 900,
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                  }}
                >
                  ⚔️ קרב גומלין!
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    border: '1px solid rgba(255,255,255,0.22)',
                    borderRadius: '14px',
                    padding: '0.72rem 1rem',
                    background: 'rgba(255,255,255,0.08)',
                    color: '#ffffff',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  סגור
                </button>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalNode, document.body);
};
