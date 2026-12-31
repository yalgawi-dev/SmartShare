'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useKidsFullscreenGameMode } from '@/hooks/useKidsFullscreenGameMode';
import {
  formatHebrewExamDate,
  KidsCustomVocabItem,
  partitionVocabByExamDate,
} from '@/utils/kidsExamPriorityEngine';
import { ENGLISH_VOCAB_TOPICS } from '@/utils/kidsEnglishThemedVocab';
import {
  playDragonFireMatchSound,
  playMatchWrongSound,
  playUiTapSound,
  playVictoryFanfareSound,
  unlockKidsAudio,
} from '@/utils/kidsSoundEngine';
import { speakEnglish } from './StudyPromptDisplay';
import { SmartRuleHintBox } from './SmartRuleHintBox';
import { getArenaHeroById } from '@/utils/kidsArenaCatalog';
import { grantArenaPowerupCharge } from '@/services/kidsDuelService';

interface MatchWordPair {
  id: string;
  en: string;
  he: string;
  isExamWord?: boolean;
}

interface CalendarKidsWordMatchModalProps {
  kidName?: string;
  heroId?: string;
  customVocab?: KidsCustomVocabItem[];
  masteredWords?: string[];
  weakWords?: string[];
  onFinishSession: (result: {
    matchedCount: number;
    wrongCount: number;
    maxCombo: number;
    score: number;
    xpEarned: number;
    correctWords: string[];
    wrongWords: string[];
  }) => Promise<void>;
  onClose: () => void;
}

const ROUND_SECONDS = 60;
const RELAXED_GOAL_PAIRS = 10;
const VISIBLE_SLOTS = 4;
const BEST_SCORE_STORAGE_KEY = 'smartshare_kids_word_match_best_v1';

function shuffleArr<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function loadPersonalBest(): number {
  if (typeof window === 'undefined') return 0;
  try {
    return Number(window.localStorage.getItem(BEST_SCORE_STORAGE_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}

function savePersonalBest(score: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(score));
  } catch {
    // ignore
  }
}

export const CalendarKidsWordMatchModal: React.FC<CalendarKidsWordMatchModalProps> = ({
  kidName = 'אלוף',
  heroId,
  customVocab = [],
  masteredWords = [],
  weakWords = [],
  onFinishSession,
  onClose,
}) => {
  const hero = useMemo(() => getArenaHeroById(heroId), [heroId]);
  const [arenaCharged, setArenaCharged] = useState(false);
  useKidsFullscreenGameMode(true);
  // Build exam-priority deck: nearest exam words FIRST (with auto-spillover!), padded cleanly from rich themed bank if < 12
  const { deck, examBannerLabel } = useMemo(() => {
    const part = partitionVocabByExamDate(customVocab, masteredWords, weakWords);
    const out: MatchWordPair[] = [];
    const seen = new Set<string>();

    for (const item of part.priorityPool) {
      const k = item.en.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ id: `exam_${k}`, en: item.en, he: item.he, isExamWord: true });
    }

    if (out.length < 15) {
      const allThemed = shuffleArr(
        ENGLISH_VOCAB_TOPICS.flatMap((t) => t.words)
      );
      for (const w of allThemed) {
        const k = w.en.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ id: `bank_${k}`, en: w.en, he: w.he, isExamWord: false });
        if (out.length >= 20) break;
      }
    }

    const banner = part.nearestExam
      ? part.nearestExam.examDate
        ? `🎯 מיקוד מבחן: ${formatHebrewExamDate(part.nearestExam.examDate)} (${part.nearestExam.words.length} מילים)`
        : `🎯 מיקוד מילות ההורה (${part.nearestExam.words.length} מילים)`
      : '⚡ אוצר מילים באנגלית';

    return { deck: out, examBannerLabel: banner };
  }, [customVocab, masteredWords, weakWords]);

  const [stage, setStage] = useState<'playing' | 'summary'>('playing');
  // Anti-intimidation UX (Rule 8): start in relaxed no-timer mode by default, with 1-tap toggle to 60s Blitz!
  const [gameMode, setGameMode] = useState<'relaxed' | 'blitz'>('relaxed');
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [matchedCount, setMatchedCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [consecutiveWrongs, setConsecutiveWrongs] = useState(0);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [personalBest, setPersonalBest] = useState<number>(() => loadPersonalBest());
  const [isNewRecord, setIsNewRecord] = useState(false);

  // Active 5-pair board (left = English order, right = independently shuffled Hebrew order)
  const queueCursorRef = useRef(0);
  const [enSlots, setEnSlots] = useState<MatchWordPair[]>([]);
  const [heSlots, setHeSlots] = useState<MatchWordPair[]>([]);

  const [selectedEnId, setSelectedEnId] = useState<string | null>(null);
  const [selectedHeId, setSelectedHeId] = useState<string | null>(null);
  const [burningIds, setBurningIds] = useState<Set<string>>(new Set());
  const [wrongFlashIds, setWrongFlashIds] = useState<Set<string>>(new Set());
  const [floatingFlame, setFloatingFlame] = useState<{ id: number; text: string; isDragon: boolean } | null>(null);
  const [hintText, setHintText] = useState<string>('');
  const [hintTargetId, setHintTargetId] = useState<string | null>(null);

  const correctWordsRef = useRef<Set<string>>(new Set());
  const wrongWordsRef = useRef<Set<string>>(new Set());
  const finishedRef = useRef(false);

  const pickNextWords = (count: number, excludeIds: Set<string>): MatchWordPair[] => {
    const picked: MatchWordPair[] = [];
    if (deck.length === 0) return picked;
    let guard = 0;
    while (picked.length < count && guard < deck.length * 3) {
      const candidate = deck[queueCursorRef.current % deck.length];
      queueCursorRef.current += 1;
      guard++;
      if (excludeIds.has(candidate.id) && deck.length > VISIBLE_SLOTS) continue;
      excludeIds.add(candidate.id);
      picked.push(candidate);
    }
    return picked;
  };

  const initBoard = () => {
    queueCursorRef.current = 0;
    const initial = pickNextWords(Math.min(VISIBLE_SLOTS, deck.length), new Set());
    setEnSlots(shuffleArr(initial));
    setHeSlots(shuffleArr(initial));
    setSelectedEnId(null);
    setSelectedHeId(null);
    setBurningIds(new Set());
    setWrongFlashIds(new Set());
    setHintText('');
    setHintTargetId(null);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setMatchedCount(0);
    setWrongCount(0);
    setConsecutiveWrongs(0);
    setSpeakingId(null);
    setTimeLeft(ROUND_SECONDS);
    setIsNewRecord(false);
    correctWordsRef.current = new Set();
    wrongWordsRef.current = new Set();
    finishedRef.current = false;
    setStage('playing');
  };

  useEffect(() => {
    initBoard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, gameMode]);

  // Countdown timer (ONLY ticks in 60s Blitz mode — zero timer stress in Relaxed mode!)
  useEffect(() => {
    if (stage !== 'playing' || gameMode !== 'blitz') return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage, gameMode]);

  const finishRoundNow = (finalMatched: number, finalScore: number, finalMaxCombo: number) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    playVictoryFanfareSound();
    const blitzBonus = gameMode === 'blitz' ? 1.35 : 1;
    const xpEarned = Math.min(120, Math.max(25, Math.round((finalMatched * 5.5 + (finalMaxCombo >= 5 ? 20 : 0)) * blitzBonus)));
    if (finalScore > personalBest) {
      savePersonalBest(finalScore);
      setPersonalBest(finalScore);
      setIsNewRecord(true);
    }
    setStage('summary');
    void onFinishSession({
      matchedCount: finalMatched,
      wrongCount,
      maxCombo: finalMaxCombo,
      score: finalScore,
      xpEarned,
      correctWords: Array.from(correctWordsRef.current),
      wrongWords: Array.from(wrongWordsRef.current),
    });
  };

  // Trigger finish when timer hits 0 in Blitz mode
  useEffect(() => {
    if (stage !== 'playing' || gameMode !== 'blitz' || timeLeft > 0 || finishedRef.current) return;
    finishRoundNow(matchedCount, score, maxCombo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, stage, gameMode]);

  const speakWordWithVisual = (pair: MatchWordPair) => {
    unlockKidsAudio();
    setSpeakingId(pair.id);
    speakEnglish(pair.en, () => {
      setSpeakingId((curr) => (curr === pair.id ? null : curr));
    });
  };

  const evaluateMatch = (enId: string, heId: string) => {
    const enItem = enSlots.find((w) => w.id === enId);
    const heItem = heSlots.find((w) => w.id === heId);
    if (!enItem || !heItem) return;

    if (enItem.id === heItem.id) {
      // 🔥🐉 ROBLOX DRAGON FIRE MATCH!!
      const nextCombo = combo + 1;
      const nextMaxCombo = Math.max(maxCombo, nextCombo);
      const isDragonMode = nextCombo >= 3;
      const pts = (isDragonMode ? 20 : nextCombo === 2 ? 15 : 10) * (gameMode === 'blitz' ? 2 : 1);
      const nextScore = score + pts;
      const nextMatched = matchedCount + 1;

      playDragonFireMatchSound(nextCombo);
      setCombo(nextCombo);
      setMaxCombo(nextMaxCombo);
      setScore(nextScore);
      setMatchedCount(nextMatched);
      setConsecutiveWrongs(0);
      if (nextMatched === 5 && !arenaCharged) {
        setArenaCharged(true);
        grantArenaPowerupCharge();
      }
      correctWordsRef.current.add(enItem.en);
      setSelectedEnId(null);
      setSelectedHeId(null);
      setHintText('');
      setHintTargetId(null);

      // Ignite dragon flame animation on BOTH matched tiles!
      setBurningIds((prev) => new Set(prev).add(enItem.id));
      setFloatingFlame({
        id: Date.now(),
        text: isDragonMode ? `🐉🔥 אש דרקון! ×${nextCombo} (+${pts})` : `🔥 +${pts} ניקוד!`,
        isDragon: isDragonMode,
      });

      window.setTimeout(() => {
        setBurningIds((prev) => {
          const next = new Set(prev);
          next.delete(enItem.id);
          return next;
        });

        // In Relaxed mode, celebrate & finish cleanly once the kid completes 10 pairs!
        if (gameMode === 'relaxed' && nextMatched >= RELAXED_GOAL_PAIRS) {
          finishRoundNow(nextMatched, nextScore, nextMaxCombo);
          return;
        }

        // Refill the burned pair with a fresh word from the exam priority deck!
        setEnSlots((prevEn) => {
          const activeIds = new Set(prevEn.map((x) => x.id));
          activeIds.delete(enItem.id);
          const [replacement] = pickNextWords(1, activeIds);
          if (!replacement) return prevEn;
          const nextEn = prevEn.map((x) => (x.id === enItem.id ? replacement : x));
          setHeSlots((prevHe) => {
            const replacedHe = prevHe.map((x) => (x.id === enItem.id ? replacement : x));
            return shuffleArr(replacedHe);
          });
          return nextEn;
        });
      }, 480);
    } else {
      // Mismatch shake + gentle auto-hint after 2 consecutive misses (Zero Frustration UX!)
      playMatchWrongSound();
      setCombo(0);
      setWrongCount((w) => w + 1);
      const nextConsec = consecutiveWrongs + 1;
      setConsecutiveWrongs(nextConsec);
      wrongWordsRef.current.add(enItem.en);
      const errSet = new Set([enId, heId]);
      setWrongFlashIds(errSet);
      setSelectedEnId(null);
      setSelectedHeId(null);
      window.setTimeout(() => {
        setWrongFlashIds(new Set());
        if (nextConsec >= 2) {
          setHintTargetId(enItem.id);
          setSelectedEnId(enItem.id);
          speakWordWithVisual(enItem);
          setHintText(
            `בוא נעזור לך! המילה [[${enItem.en}]] היא [[${enItem.he}]] — לחץ עליה עכשיו כדי לצבור ניקוד! ✨`
          );
        }
      }, 420);
    }
  };

  const handleTapEn = (pair: MatchWordPair) => {
    unlockKidsAudio();
    if (burningIds.has(pair.id)) return;
    // Always pronounce the English word on tap so the child hears & learns it naturally!
    speakWordWithVisual(pair);
    if (selectedEnId === pair.id) {
      return;
    }
    setSelectedEnId(pair.id);
    if (selectedHeId) {
      evaluateMatch(pair.id, selectedHeId);
    }
  };

  const handleTapHe = (pair: MatchWordPair) => {
    unlockKidsAudio();
    if (burningIds.has(pair.id)) return;
    playUiTapSound();
    if (selectedHeId === pair.id) {
      setSelectedHeId(null);
      return;
    }
    setSelectedHeId(pair.id);
    if (selectedEnId) {
      evaluateMatch(selectedEnId, pair.id);
    }
  };

  const handleTriggerHint = () => {
    unlockKidsAudio();
    const target =
      (selectedEnId ? enSlots.find((w) => w.id === selectedEnId && !burningIds.has(w.id)) : null) ||
      enSlots.find((w) => !burningIds.has(w.id));
    if (!target) return;
    setSelectedEnId(target.id);
    setHintTargetId(target.id);
    speakEnglish(target.en);
    const firstHe = target.he.charAt(0);
    setHintText(
      `האזן להגייה של [[${target.en}]] 🔊 • הפירוש הנכון בצד שמאל מתחיל באות [[${firstHe}]] (${target.he.length} תווים)!`
    );
  };

  const isDragonAura = combo >= 3;
  const accuracy = matchedCount + wrongCount > 0 ? Math.round((matchedCount / (matchedCount + wrongCount)) * 100) : 100;
  const stars = matchedCount >= 16 ? 3 : matchedCount >= 9 ? 2 : matchedCount >= 4 ? 1 : 0;

  const modalNode = (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000060,
        background: isDragonAura
          ? 'radial-gradient(circle at 50% 18%, #7c2d12 0%, #1e1b4b 55%, #090d1a 100%)'
          : 'radial-gradient(circle at 50% 15%, #1e293b 0%, #0f172a 65%, #020617 100%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.65rem',
        transition: 'background 0.35s ease',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Heebo", sans-serif',
      }}
    >
      {/* Keyframes for Roblox Dragon Fire Ignition + Wrong Shake */}
      <style>{`
        @keyframes dragonTileBurn {
          0% { transform: scale(1); box-shadow: 0 0 0 rgba(249,115,22,0); }
          35% { transform: scale(1.08) rotate(-1.5deg); box-shadow: 0 0 28px #f97316, 0 0 46px #facc15; }
          70% { transform: scale(1.03) rotate(1.5deg); opacity: 0.9; box-shadow: 0 0 36px #dc2626, 0 0 54px #fb923c; }
          100% { transform: scale(0.75) translateY(-14px); opacity: 0; }
        }
        @keyframes flameRise {
          0% { transform: translate(-50%, 10px) scale(0.8); opacity: 0; }
          25% { transform: translate(-50%, -8px) scale(1.1); opacity: 1; }
          100% { transform: translate(-50%, -36px) scale(1); opacity: 0; }
        }
        @keyframes matchShake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-6px); }
          50% { transform: translateX(6px); }
          75% { transform: translateX(-4px); }
        }
      `}</style>

      <div
        style={{
          width: '100%',
          maxWidth: '520px',
          maxHeight: '95dvh',
          background: 'rgba(15, 23, 42, 0.92)',
          borderRadius: '26px',
          border: isDragonAura ? '2.5px solid #f97316' : '1.5px solid rgba(148, 163, 184, 0.28)',
          boxShadow: isDragonAura
            ? '0 0 38px rgba(249, 115, 22, 0.55), 0 20px 50px rgba(0,0,0,0.6)'
            : '0 20px 50px rgba(0,0,0,0.55)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          transition: 'border-color 0.25s ease, box-shadow 0.25s ease',
        }}
      >
        {/* Top HUD Bar */}
        <div
          style={{
            padding: '0.8rem 1rem 0.65rem',
            background: isDragonAura
              ? 'linear-gradient(135deg, rgba(234,88,12,0.4), rgba(220,38,38,0.35))'
              : 'rgba(30, 41, 59, 0.9)',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <img
                src={hero.imageUrl}
                alt={hero.name}
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  objectFit: 'cover',
                  border: isDragonAura ? '2px solid #facc15' : '2px solid rgba(147, 197, 253, 0.7)',
                  boxShadow: isDragonAura ? '0 0 14px rgba(250,204,21,0.7)' : 'none',
                  flexShrink: 0,
                }}
              />
              <div>
                <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#ffffff' }}>
                  {isDragonAura ? `מצב אש דרקון! COMBO ×${combo}` : 'חיבור מילים — Roblox Loot'}
                </div>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#cbd5e1' }}>
                  {examBannerLabel}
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

          {stage === 'playing' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {/* Mode Toggle: Relaxed No-Timer (Default — Zero Stress!) vs 60s Blitz Challenge */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '0.35rem',
                  background: 'rgba(15, 23, 42, 0.55)',
                  padding: '0.2rem',
                  borderRadius: '11px',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setGameMode('relaxed')}
                  style={{
                    border: 'none',
                    borderRadius: '9px',
                    padding: '0.32rem 0.4rem',
                    fontSize: '0.72rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    background: gameMode === 'relaxed' ? 'linear-gradient(135deg, #10b981, #059669)' : 'transparent',
                    color: gameMode === 'relaxed' ? '#ffffff' : '#94a3b8',
                  }}
                >
                  🧘 אימון רגוע (בלי שעון)
                </button>
                <button
                  type="button"
                  onClick={() => setGameMode('blitz')}
                  style={{
                    border: 'none',
                    borderRadius: '9px',
                    padding: '0.32rem 0.4rem',
                    fontSize: '0.72rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    background: gameMode === 'blitz' ? 'linear-gradient(135deg, #f97316, #dc2626)' : 'transparent',
                    color: gameMode === 'blitz' ? '#ffffff' : '#94a3b8',
                  }}
                >
                  ⚡ אתגר 60 שנ׳ (×2 ניקוד)
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.45rem' }}>
                <div
                  style={{
                    background:
                      gameMode === 'blitz' && timeLeft <= 10
                        ? 'rgba(220, 38, 38, 0.35)'
                        : 'rgba(255,255,255,0.08)',
                    border:
                      gameMode === 'blitz' && timeLeft <= 10
                        ? '1px solid #f87171'
                        : '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '11px',
                    padding: '0.32rem 0.5rem',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '0.64rem', color: '#cbd5e1', fontWeight: 700 }}>
                    {gameMode === 'relaxed' ? '🎯 התקדמות' : '⏱️ זמן'}
                  </div>
                  <div
                    style={{
                      fontSize: '0.95rem',
                      fontWeight: 900,
                      color: gameMode === 'blitz' && timeLeft <= 10 ? '#fca5a5' : '#ffffff',
                    }}
                  >
                    {gameMode === 'relaxed' ? `${matchedCount}/${RELAXED_GOAL_PAIRS}` : `${timeLeft}s`}
                  </div>
                </div>
                <div
                  style={{
                    background: 'rgba(250, 204, 21, 0.14)',
                    border: '1px solid rgba(250, 204, 21, 0.35)',
                    borderRadius: '11px',
                    padding: '0.32rem 0.5rem',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '0.64rem', color: '#fde68a', fontWeight: 700 }}>⭐ ניקוד</div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#fde047' }}>{score}</div>
                </div>
                <div
                  style={{
                    background: isDragonAura ? 'rgba(249, 115, 22, 0.32)' : 'rgba(255,255,255,0.08)',
                    border: isDragonAura ? '1px solid #fb923c' : '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '11px',
                    padding: '0.32rem 0.5rem',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '0.64rem', color: '#fed7aa', fontWeight: 700 }}>🔥 רצף</div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 900, color: isDragonAura ? '#fb923c' : '#ffffff' }}>
                    ×{combo}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Floating Dragon Fire Celebration Popup */}
        {floatingFlame && (
          <div
            key={floatingFlame.id}
            style={{
              position: 'absolute',
              top: '44%',
              left: '50%',
              zIndex: 20,
              pointerEvents: 'none',
              padding: '0.45rem 1rem',
              borderRadius: '999px',
              background: floatingFlame.isDragon
                ? 'linear-gradient(135deg, #facc15, #f97316, #dc2626)'
                : 'linear-gradient(135deg, #fb923c, #ea580c)',
              color: '#ffffff',
              fontSize: '0.92rem',
              fontWeight: 900,
              whiteSpace: 'nowrap',
              boxShadow: '0 8px 28px rgba(249, 115, 22, 0.65)',
              animation: 'flameRise 0.65s ease-out forwards',
            }}
          >
            {floatingFlame.text}
          </div>
        )}

        {/* PLAYING BOARD */}
        {stage === 'playing' ? (
          <div
            style={{
              padding: '0.8rem 0.85rem 1rem',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
            }}
          >
            {/* Roblox Arena Charge Power-Up Bar (5 matches = Free Super + Shield in next Battle!) */}
            <div
              style={{
                background: arenaCharged
                  ? 'linear-gradient(90deg, rgba(16,185,129,0.28), rgba(250,204,21,0.28))'
                  : 'rgba(15, 23, 42, 0.55)',
                border: arenaCharged ? '1.5px solid #4ade80' : '1px solid rgba(148,163,184,0.25)',
                borderRadius: '12px',
                padding: '0.4rem 0.65rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
              }}
            >
              <span style={{ fontSize: '0.72rem', fontWeight: 900, color: arenaCharged ? '#86efac' : '#e2e8f0' }}>
                {arenaCharged
                  ? '⚡🛡️ חימוש נטען! מכת-על + מגן חינם מחכים לך בקרב הבא!'
                  : `⚡ חימוש לזירת הקרב (${Math.min(5, matchedCount)}/5 זוגות למכת-על + מגן!)`}
              </span>
              <div style={{ display: 'flex', gap: '3px', flexShrink: 0 }}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <span
                    key={i}
                    style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '3px',
                      background: matchedCount > i ? '#facc15' : 'rgba(255,255,255,0.16)',
                      boxShadow: matchedCount > i ? '0 0 6px #facc15' : 'none',
                    }}
                  />
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#94a3b8' }}>
                בחר מילה באנגלית וחבר לתרגום הנכון!
              </span>
              <button
                type="button"
                onClick={handleTriggerHint}
                style={{
                  border: '1px solid rgba(250, 204, 21, 0.5)',
                  background: 'rgba(250, 204, 21, 0.16)',
                  color: '#fde047',
                  borderRadius: '999px',
                  padding: '0.28rem 0.72rem',
                  fontSize: '0.74rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                💡 רמז + 🔊
              </button>
            </div>

            {hintText && (
              <SmartRuleHintBox
                hint={hintText}
                isOpen={true}
                onToggle={() => setHintText('')}
                theme="dark"
                buttonLabelOpen="הסתר רמז"
              />
            )}

            {/* Two-Column Match Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              {/* English Column */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 900, color: '#60a5fa', textAlign: 'center' }}>
                  🇬🇧 אנגלית (לחץ 🔊 לשמיעה)
                </div>
                {enSlots.map((pair) => {
                  const isSelected = selectedEnId === pair.id;
                  const isBurning = burningIds.has(pair.id);
                  const isWrong = wrongFlashIds.has(pair.id);
                  const isHinted = hintTargetId === pair.id;

                  return (
                    <div
                      key={`en_${pair.id}`}
                      onClick={() => handleTapEn(pair)}
                      style={{
                        position: 'relative',
                        minHeight: '54px',
                        borderRadius: '14px',
                        padding: '0.45rem 0.55rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.35rem',
                        background: isBurning
                          ? 'linear-gradient(135deg, #fde047, #f97316, #dc2626)'
                          : isWrong
                            ? 'rgba(220, 38, 38, 0.35)'
                            : isSelected
                              ? 'linear-gradient(135deg, #2563eb, #4f46e5)'
                              : isHinted
                                ? 'rgba(250, 204, 21, 0.2)'
                                : 'rgba(30, 41, 59, 0.95)',
                        border: isBurning
                          ? '2px solid #fef08a'
                          : isWrong
                            ? '2px solid #ef4444'
                            : isSelected
                              ? '2px solid #93c5fd'
                              : isHinted
                                ? '2px solid #facc15'
                                : '1.5px solid rgba(148, 163, 184, 0.3)',
                        borderBottom: isBurning
                          ? '4px solid #ea580c'
                          : isWrong
                            ? '4px solid #b91c1c'
                            : isSelected
                              ? '4px solid #1d4ed8'
                              : '4px solid #0f172a',
                        boxShadow: isSelected ? '0 0 18px rgba(59, 130, 246, 0.45)' : '0 4px 10px rgba(0,0,0,0.28)',
                        animation: isBurning
                          ? 'dragonTileBurn 0.48s ease-out forwards'
                          : isWrong
                            ? 'matchShake 0.38s ease'
                            : undefined,
                        transition: 'background 0.15s ease, border-color 0.15s ease',
                      }}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakWordWithVisual(pair);
                        }}
                        title="הקרא מילה באנגלית"
                        aria-label={`הקרא ${pair.en}`}
                        style={{
                          width: '34px',
                          height: '34px',
                          borderRadius: '10px',
                          border: speakingId === pair.id ? '1.5px solid #fde047' : '1px solid rgba(255,255,255,0.22)',
                          background:
                            speakingId === pair.id
                              ? 'rgba(250, 204, 21, 0.32)'
                              : 'rgba(255,255,255,0.18)',
                          color: '#ffffff',
                          fontSize: '0.92rem',
                          cursor: 'pointer',
                          flexShrink: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        {speakingId === pair.id ? '🗣️' : '🔊'}
                      </button>
                      <span
                        dir="ltr"
                        style={{
                          flex: 1,
                          textAlign: 'center',
                          fontSize: '0.88rem',
                          fontWeight: 900,
                          color: '#ffffff',
                          lineHeight: 1.2,
                          wordBreak: 'break-word',
                        }}
                      >
                        {isBurning ? `🔥 ${pair.en}` : pair.isExamWord ? `💎 ${pair.en}` : pair.en}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Hebrew Column */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 900, color: '#34d399', textAlign: 'center' }}>
                  🇮🇱 תרגום בעברית
                </div>
                {heSlots.map((pair) => {
                  const isSelected = selectedHeId === pair.id;
                  const isBurning = burningIds.has(pair.id);
                  const isWrong = wrongFlashIds.has(pair.id);
                  const isHinted = hintTargetId === pair.id;

                  return (
                    <button
                      type="button"
                      key={`he_${pair.id}`}
                      onClick={() => handleTapHe(pair)}
                      style={{
                        minHeight: '58px',
                        borderRadius: '14px',
                        padding: '0.45rem 0.6rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                        fontSize: '0.88rem',
                        fontWeight: 800,
                        color: '#ffffff',
                        lineHeight: 1.25,
                        background: isBurning
                          ? 'linear-gradient(135deg, #fde047, #f97316, #dc2626)'
                          : isWrong
                            ? 'rgba(220, 38, 38, 0.35)'
                            : isSelected
                              ? 'linear-gradient(135deg, #059669, #10b981)'
                              : isHinted
                                ? 'rgba(250, 204, 21, 0.22)'
                                : 'rgba(30, 41, 59, 0.95)',
                        border: isBurning
                          ? '2px solid #fef08a'
                          : isWrong
                            ? '2px solid #ef4444'
                            : isSelected
                              ? '2px solid #6ee7b7'
                              : isHinted
                                ? '2px solid #facc15'
                                : '1.5px solid rgba(148, 163, 184, 0.3)',
                        borderBottom: isBurning
                          ? '4px solid #ea580c'
                          : isWrong
                            ? '4px solid #b91c1c'
                            : isSelected
                              ? '4px solid #047857'
                              : '4px solid #0f172a',
                        boxShadow: isSelected
                          ? '0 0 18px rgba(16, 185, 129, 0.45)'
                          : isHinted
                            ? '0 0 18px rgba(250, 204, 21, 0.55)'
                            : 'none',
                        animation: isBurning
                          ? 'dragonTileBurn 0.48s ease-out forwards'
                          : isWrong
                            ? 'matchShake 0.38s ease'
                            : undefined,
                        transition: 'background 0.15s ease, border-color 0.15s ease',
                      }}
                    >
                      {isBurning ? `🐉🔥 ${pair.he}` : pair.he}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* SUMMARY / VICTORY SCREEN */
          <div
            style={{
              padding: '1.5rem 1.25rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.85rem',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '2.6rem', letterSpacing: '4px' }}>
              {stars === 3 ? '⭐⭐⭐' : stars === 2 ? '⭐⭐☆' : stars === 1 ? '⭐☆☆' : '🔥'}
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#ffffff' }}>
              {isNewRecord ? `🏆 שיא חדש, ${kidName}!` : `כל הכבוד, ${kidName}! 🐉`}
            </div>
            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#cbd5e1' }}>
              חיברת <strong style={{ color: '#fde047' }}>{matchedCount} זוגות</strong> • רצף שיא{' '}
              <strong style={{ color: '#fb923c' }}>×{maxCombo}</strong> • דיוק{' '}
              <strong style={{ color: '#34d399' }}>{accuracy}%</strong>
            </div>

            <div
              style={{
                width: '100%',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.6rem',
                marginTop: '0.25rem',
              }}
            >
              <div
                style={{
                  background: 'rgba(250, 204, 21, 0.14)',
                  border: '1px solid rgba(250, 204, 21, 0.4)',
                  borderRadius: '14px',
                  padding: '0.7rem',
                }}
              >
                <div style={{ fontSize: '0.72rem', color: '#fde68a', fontWeight: 700 }}>ניקוד בסיבוב</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#fde047' }}>{score}</div>
              </div>
              <div
                style={{
                  background: 'rgba(59, 130, 246, 0.16)',
                  border: '1px solid rgba(96, 165, 250, 0.4)',
                  borderRadius: '14px',
                  padding: '0.7rem',
                }}
              >
                <div style={{ fontSize: '0.72rem', color: '#bfdbfe', fontWeight: 700 }}>שיא אישי</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 900, color: '#60a5fa' }}>{personalBest}</div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', width: '100%', marginTop: '0.35rem' }}>
              <button
                type="button"
                onClick={initBoard}
                style={{
                  flex: 1,
                  border: 'none',
                  borderRadius: '14px',
                  padding: '0.8rem',
                  background: 'linear-gradient(135deg, #f97316, #dc2626)',
                  color: '#ffffff',
                  fontSize: '0.9rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: '0 6px 20px rgba(234, 88, 12, 0.4)',
                }}
              >
                🐉🔥 שחק שוב לשבור שיא!
              </button>
              <button
                type="button"
                onClick={onClose}
                style={{
                  border: '1px solid rgba(255,255,255,0.2)',
                  borderRadius: '14px',
                  padding: '0.8rem 1rem',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#e2e8f0',
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                סיום
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalNode, document.body);
};
