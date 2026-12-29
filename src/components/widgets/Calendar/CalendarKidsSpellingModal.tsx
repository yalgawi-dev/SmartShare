'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

interface SpellingWordItem {
  en: string;
  he: string;
  /** Cleaned spellable phrase (letters + single spaces between words, no parenthetical notes like "(n)") */
  spellTarget: string;
}

interface TileItem {
  uid: string;
  char: string;
  isDistractor?: boolean;
}

interface CalendarKidsSpellingModalProps {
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
  }) => Promise<void>;
  onClose: () => void;
}

const DISTRACTOR_LETTERS = ['e', 'a', 'r', 's', 't', 'n', 'i', 'o', 'l', 'd', 'c', 'm'];

function cleanSpellTarget(rawEn: string): string {
  // Strip grammar tags like "(n)", "(v)", "(something)" -> keep clean spellable English letters & spaces
  return rawEn
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^A-Za-z\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function shuffleArr<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildTilesForTarget(target: string): TileItem[] {
  const lettersOnly = target.replace(/\s+/g, '').split('');
  const tiles: TileItem[] = lettersOnly.map((ch, idx) => ({
    uid: `t_${idx}_${ch}`,
    char: ch,
  }));

  // Add 2 smart distractor letters only for short/medium single words (keeps multi-word phrases crisp & fun!)
  if (lettersOnly.length <= 7 && !target.includes(' ')) {
    const present = new Set(lettersOnly);
    const extras = shuffleArr(DISTRACTOR_LETTERS.filter((c) => !present.has(c))).slice(0, 2);
    extras.forEach((ch, idx) => {
      tiles.push({ uid: `d_${idx}_${ch}`, char: ch, isDistractor: true });
    });
  }

  return shuffleArr(tiles);
}

export const CalendarKidsSpellingModal: React.FC<CalendarKidsSpellingModalProps> = ({
  kidName = 'אלוף',
  customVocab = [],
  masteredWords = [],
  weakWords = [],
  onFinishSession,
  onClose,
}) => {
  const { wordList, examBanner } = useMemo(() => {
    const part = partitionVocabByExamDate(customVocab, masteredWords, weakWords);
    const out: SpellingWordItem[] = [];
    const seen = new Set<string>();

    const tryPush = (en: string, he: string) => {
      const target = cleanSpellTarget(en);
      if (!target || target.length < 2 || target.length > 18) return;
      if (seen.has(target)) return;
      seen.add(target);
      out.push({ en, he, spellTarget: target });
    };

    for (const w of part.priorityPool) {
      tryPush(w.en, w.he);
      if (out.length >= 8) break;
    }

    if (out.length < 6) {
      const fallbackPool = shuffleArr(ENGLISH_VOCAB_TOPICS.flatMap((t) => t.words));
      for (const w of fallbackPool) {
        tryPush(w.en, w.he);
        if (out.length >= 8) break;
      }
    }

    const banner = part.nearestExam
      ? part.nearestExam.examDate
        ? `✍️ הכתבה למבחן: ${formatHebrewExamDate(part.nearestExam.examDate)}`
        : `✍️ הכתבה ממילות ההורה (${part.nearestExam.words.length} מילים)`
      : '✍️ אימון הכתבה באנגלית';

    return { wordList: out, examBanner: banner };
  }, [customVocab, masteredWords, weakWords]);

  const [wordIdx, setWordIdx] = useState(0);
  const [tiles, setTiles] = useState<TileItem[]>([]);
  const [placedTileUids, setPlacedTileUids] = useState<string[]>([]);
  const [feedbackState, setFeedbackState] = useState<'idle' | 'dragon_correct' | 'wrong_shake'>('idle');
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [hintsUsedOnCurrent, setHintsUsedOnCurrent] = useState(0);
  const [totalHintsUsed, setTotalHintsUsed] = useState(0);
  const [earnedXpSummary, setEarnedXpSummary] = useState(0);
  const [wrongAttemptsOnCurrent, setWrongAttemptsOnCurrent] = useState(0);
  const [hintOpen, setHintOpen] = useState(false);
  const [hintMessage, setHintMessage] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [stage, setStage] = useState<'playing' | 'summary'>('playing');

  const correctWordsRef = useRef<Set<string>>(new Set());
  const wrongWordsRef = useRef<Set<string>>(new Set());
  const finishedRef = useRef(false);

  const currentWord = wordList[wordIdx];
  const targetLetters = useMemo(
    () => (currentWord ? currentWord.spellTarget.replace(/\s+/g, '').split('') : []),
    [currentWord]
  );

  // Adaptive Scaffolding Hints (Rule 8):
  // - New / unmastered word: up to 4 free learning hints (leaving at least 1 letter for the child to place)
  // - Already mastered word: gradually tightens to 2 hints so the child builds full independence!
  const masteredLowerSet = useMemo(
    () => new Set((masteredWords || []).map((w) => w.trim().toLowerCase())),
    [masteredWords]
  );
  const isCurrentWordMastered = Boolean(
    currentWord && masteredLowerSet.has(currentWord.en.trim().toLowerCase())
  );
  const maxFreeHintsForWord = useMemo(() => {
    const len = targetLetters.length;
    if (len <= 2) return 1;
    return isCurrentWordMastered
      ? Math.min(2, Math.max(1, len - 2))
      : Math.min(4, Math.max(1, len - 1));
  }, [targetLetters.length, isCurrentWordMastered]);
  const remainingFreeHints = Math.max(0, maxFreeHintsForWord - hintsUsedOnCurrent);

  useEffect(() => {
    if (!currentWord || stage !== 'playing') return;
    setTiles(buildTilesForTarget(currentWord.spellTarget));
    setPlacedTileUids([]);
    setFeedbackState('idle');
    setWrongAttemptsOnCurrent(0);
    setHintsUsedOnCurrent(0);
    setHintOpen(false);
    setHintMessage('');
  }, [currentWord, stage]);

  const handleRestart = () => {
    setWordIdx(0);
    setCombo(0);
    setMaxCombo(0);
    setCorrectCount(0);
    setHintsUsedOnCurrent(0);
    setTotalHintsUsed(0);
    setEarnedXpSummary(0);
    correctWordsRef.current = new Set();
    wrongWordsRef.current = new Set();
    finishedRef.current = false;
    setStage('playing');
  };

  const triggerSpeakCurrent = () => {
    if (!currentWord) return;
    unlockKidsAudio();
    setIsSpeaking(true);
    speakEnglish(currentWord.spellTarget, () => setIsSpeaking(false));
  };

  const advanceToNext = (nextCorrectCount: number, nextMaxCombo: number) => {
    if (wordIdx + 1 >= wordList.length) {
      if (finishedRef.current) return;
      finishedRef.current = true;
      playVictoryFanfareSound();
      // Fair Anti-Cheat XP: words solved purely by spamming hints do NOT count as independent mastery!
      const rawXp = nextCorrectCount > 0
        ? Math.min(120, Math.max(20, nextCorrectCount * 14 + (nextMaxCombo >= 4 ? 15 : 0)))
        : 0;
      setEarnedXpSummary(rawXp);
      setStage('summary');
      void onFinishSession({
        correctCount: nextCorrectCount,
        totalCount: wordList.length,
        maxCombo: nextMaxCombo,
        xpEarned: rawXp,
        correctWords: Array.from(correctWordsRef.current),
        wrongWords: Array.from(wrongWordsRef.current),
      });
    } else {
      setWordIdx((i) => i + 1);
    }
  };

  const checkAnswer = (nextPlacedUids: string[]) => {
    if (!currentWord) return;
    const tileMap = new Map(tiles.map((t) => [t.uid, t.char]));
    const built = nextPlacedUids.map((uid) => tileMap.get(uid) || '').join('');
    const expected = targetLetters.join('');

    if (built === expected) {
      // 🔥🐉 DRAGON FIRE SPELLING VICTORY!!
      // Adaptive Scaffolding: new words allow up to 4 learning hints (gradually drops to 2 on mastered words).
      const solvedIndependently = wrongAttemptsOnCurrent === 0 && hintsUsedOnCurrent <= maxFreeHintsForWord;
      const nextCombo = solvedIndependently ? combo + 1 : 0;
      const nextMax = Math.max(maxCombo, nextCombo);
      const nextCorrect = solvedIndependently ? correctCount + 1 : correctCount;

      playDragonFireMatchSound(Math.max(1, nextCombo));
      setCombo(nextCombo);
      setMaxCombo(nextMax);
      setCorrectCount(nextCorrect);
      if (solvedIndependently) {
        correctWordsRef.current.add(currentWord.en);
      } else {
        wrongWordsRef.current.add(currentWord.en);
      }
      setFeedbackState('dragon_correct');
      // Speak word clearly as positive auditory reinforcement!
      speakEnglish(currentWord.spellTarget);

      window.setTimeout(() => {
        advanceToNext(nextCorrect, nextMax);
      }, 880);
    } else {
      playMatchWrongSound();
      setCombo(0);
      setWrongAttemptsOnCurrent((n) => n + 1);
      wrongWordsRef.current.add(currentWord.en);
      setFeedbackState('wrong_shake');
      window.setTimeout(() => {
        setFeedbackState('idle');
      }, 650);
    }
  };

  const handleTapAvailableTile = (tile: TileItem) => {
    unlockKidsAudio();
    if (feedbackState === 'dragon_correct') return;
    if (placedTileUids.includes(tile.uid)) return;
    if (placedTileUids.length >= targetLetters.length) return;
    playUiTapSound();
    const next = [...placedTileUids, tile.uid];
    setPlacedTileUids(next);
    if (next.length === targetLetters.length) {
      checkAnswer(next);
    }
  };

  const handleRemovePlacedIndex = (idxToRemove: number) => {
    if (feedbackState === 'dragon_correct') return;
    playUiTapSound();
    setPlacedTileUids((prev) => prev.filter((_, i) => i !== idxToRemove));
  };

  const handleRevealSmartHint = () => {
    if (!currentWord || feedbackState === 'dragon_correct') return;
    unlockKidsAudio();
    triggerSpeakCurrent();
    const nextHintCount = hintsUsedOnCurrent + 1;
    setHintsUsedOnCurrent(nextHintCount);
    setTotalHintsUsed((t) => t + 1);

    // Find the first slot that is either empty or has the wrong letter!
    const tileMap = new Map(tiles.map((t) => [t.uid, t.char]));
    let mismatchIdx = placedTileUids.findIndex((uid, i) => tileMap.get(uid) !== targetLetters[i]);
    if (mismatchIdx === -1) mismatchIdx = placedTileUids.length;

    const neededChar = targetLetters[mismatchIdx];
    if (neededChar) {
      const cleanPrefix = placedTileUids.slice(0, mismatchIdx);
      const usedSet = new Set(cleanPrefix);
      const matchingTile = tiles.find((t) => !usedSet.has(t.uid) && t.char === neededChar);
      if (matchingTile) {
        const nextPlaced = [...cleanPrefix, matchingTile.uid];
        setPlacedTileUids(nextPlaced);
        setHintMessage(
          nextHintCount > maxFreeHintsForWord
            ? `💡 השתמשת ביותר מ-${maxFreeHintsForWord} רמזים במילה זו — נלמד אותה יחד והיא תחזור לתרגול נוסף לניקוד מלא! האות הבאה: [[${neededChar.toUpperCase()}]]`
            : `האות הבאה במקום #${mismatchIdx + 1} היא [[${neededChar.toUpperCase()}]]! נותרו לך עוד ${Math.max(0, maxFreeHintsForWord - nextHintCount)} רמזים חינם במילה זו.`
        );
        setHintOpen(true);
        if (nextPlaced.length === targetLetters.length) {
          checkAnswer(nextPlaced);
        }
        return;
      }
    }

    setHintMessage(
      `המילה מתחילה באות [[${targetLetters[0]?.toUpperCase() || ''}]] ומסתיימת באות [[${
        targetLetters[targetLetters.length - 1]?.toUpperCase() || ''
      }]]!`
    );
    setHintOpen(true);
  };

  const isDragonAura = combo >= 3;
  const tileMap = useMemo(() => new Map(tiles.map((t) => [t.uid, t.char])), [tiles]);

  // Split spellTarget into words so multi-word phrases like "all sorts of" render with clean spaces!
  const wordChunks = useMemo(() => {
    if (!currentWord) return [];
    const words = currentWord.spellTarget.split(' ');
    let runningOffset = 0;
    return words.map((w) => {
      const start = runningOffset;
      runningOffset += w.length;
      return { word: w, start };
    });
  }, [currentWord]);

  const modalNode = (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000062,
        background: isDragonAura
          ? 'radial-gradient(circle at 50% 18%, #7c2d12 0%, #1e1b4b 55%, #090d1a 100%)'
          : 'radial-gradient(circle at 50% 18%, #1e1b4b 0%, #0f172a 65%, #020617 100%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.65rem',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Heebo", sans-serif',
      }}
    >
      <style>{`
        @keyframes spellDragonPop {
          0% { transform: scale(1); box-shadow: 0 0 0 rgba(249,115,22,0); }
          40% { transform: scale(1.1); box-shadow: 0 0 28px #f97316, 0 0 46px #facc15; }
          100% { transform: scale(1); box-shadow: 0 0 14px #22c55e; }
        }
        @keyframes spellWrongShake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-7px); }
          50% { transform: translateX(7px); }
          75% { transform: translateX(-5px); }
        }
      `}</style>

      <div
        style={{
          width: '100%',
          maxWidth: '520px',
          maxHeight: '95dvh',
          background: 'rgba(15, 23, 42, 0.94)',
          borderRadius: '26px',
          border: isDragonAura ? '2.5px solid #f97316' : '1.5px solid rgba(148, 163, 184, 0.28)',
          boxShadow: isDragonAura
            ? '0 0 38px rgba(249, 115, 22, 0.5), 0 20px 50px rgba(0,0,0,0.6)'
            : '0 20px 50px rgba(0,0,0,0.55)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Top Bar */}
        <div
          style={{
            padding: '0.8rem 1rem 0.7rem',
            background: isDragonAura
              ? 'linear-gradient(135deg, rgba(234,88,12,0.4), rgba(124,58,237,0.35))'
              : 'rgba(30, 41, 59, 0.9)',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span style={{ fontSize: '1.3rem' }}>{isDragonAura ? '🐉🔥' : '🔤'}</span>
              <div>
                <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#ffffff' }}>
                  {isDragonAura ? `אש דרקון בהכתבה! ×${combo}` : 'הרכב את המילה — מוכן להכתבה!'}
                </div>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#cbd5e1' }}>
                  {examBanner} • מילה {Math.min(wordIdx + 1, wordList.length)} מתוך {wordList.length}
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

          <div style={{ height: '6px', borderRadius: '999px', background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${Math.round(((stage === 'summary' ? wordList.length : wordIdx) / Math.max(1, wordList.length)) * 100)}%`,
                height: '100%',
                borderRadius: '999px',
                background: 'linear-gradient(90deg, #f97316, #facc15, #22c55e)',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </div>

        {stage === 'playing' && currentWord ? (
          <div
            style={{
              padding: '1rem',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            {/* Target Meaning + Giant Audio Button */}
            <div
              style={{
                background: 'rgba(30, 41, 59, 0.85)',
                border: '1px solid rgba(148, 163, 184, 0.25)',
                borderRadius: '18px',
                padding: '0.9rem',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.6rem',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8' }}>
                איך כותבים באנגלית את המילה:
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#ffffff' }}>
                {currentWord.he}
              </div>
              <button
                type="button"
                onClick={triggerSpeakCurrent}
                style={{
                  border: '1.5px solid rgba(96, 165, 250, 0.6)',
                  background: isSpeaking
                    ? 'linear-gradient(135deg, #2563eb, #4f46e5)'
                    : 'rgba(59, 130, 246, 0.2)',
                  color: '#ffffff',
                  borderRadius: '999px',
                  padding: '0.45rem 1.05rem',
                  fontSize: '0.84rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <span>{isSpeaking ? '🔊' : '🔈'}</span>
                <span>{isSpeaking ? 'משמיע...' : 'השמע הגייה באנגלית'}</span>
              </button>
            </div>

            {/* Answer Letter Slots (Wordle-style with clean space breaks for multi-word phrases!) */}
            <div
              dir="ltr"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: '0.65rem',
                padding: '0.35rem 0',
                animation:
                  feedbackState === 'wrong_shake'
                    ? 'spellWrongShake 0.45s ease'
                    : feedbackState === 'dragon_correct'
                      ? 'spellDragonPop 0.55s ease'
                      : undefined,
              }}
            >
              {wordChunks.map((chunk, chunkIdx) => (
                <div
                  key={`${chunk.word}_${chunkIdx}`}
                  style={{ display: 'inline-flex', gap: '0.32rem', flexWrap: 'wrap', justifyContent: 'center' }}
                >
                  {chunk.word.split('').map((expectedChar, localIdx) => {
                    const globalIdx = chunk.start + localIdx;
                    const placedUid = placedTileUids[globalIdx];
                    const placedChar = placedUid ? tileMap.get(placedUid) || '' : '';
                    const isFilled = Boolean(placedChar);
                    const isRightLetter =
                      feedbackState === 'wrong_shake' && isFilled && placedChar === expectedChar;
                    const isWrongLetter =
                      feedbackState === 'wrong_shake' && isFilled && placedChar !== expectedChar;

                    return (
                      <button
                        key={globalIdx}
                        type="button"
                        onClick={() => isFilled && handleRemovePlacedIndex(globalIdx)}
                        style={{
                          width: targetLetters.length > 10 ? '32px' : '40px',
                          height: targetLetters.length > 10 ? '38px' : '46px',
                          borderRadius: '11px',
                          border:
                            feedbackState === 'dragon_correct'
                              ? '2px solid #fde047'
                              : isRightLetter
                                ? '2px solid #22c55e'
                                : isWrongLetter
                                  ? '2px solid #ef4444'
                                  : isFilled
                                    ? '2px solid #60a5fa'
                                    : '2px dashed rgba(148, 163, 184, 0.45)',
                          background:
                            feedbackState === 'dragon_correct'
                              ? 'linear-gradient(135deg, #facc15, #f97316, #dc2626)'
                              : isRightLetter
                                ? 'rgba(34, 197, 94, 0.35)'
                                : isWrongLetter
                                  ? 'rgba(239, 68, 68, 0.38)'
                                  : isFilled
                                    ? 'linear-gradient(135deg, #2563eb, #4f46e5)'
                                    : 'rgba(30, 41, 59, 0.7)',
                          color: '#ffffff',
                          fontSize: targetLetters.length > 10 ? '0.96rem' : '1.15rem',
                          fontWeight: 900,
                          textTransform: 'uppercase',
                          cursor: isFilled ? 'pointer' : 'default',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {placedChar}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            {feedbackState === 'dragon_correct' && (
              <div
                style={{
                  textAlign: 'center',
                  fontSize: '0.92rem',
                  fontWeight: 900,
                  color: '#fde047',
                }}
              >
                🐉🔥 בול פגיעה! &quot;{currentWord.spellTarget}&quot; — איות מושלם!
              </div>
            )}

            {/* Hint + Clear Controls */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={handleRevealSmartHint}
                style={{
                  border: '1px solid rgba(250, 204, 21, 0.55)',
                  background: 'rgba(250, 204, 21, 0.16)',
                  color: '#fde047',
                  borderRadius: '999px',
                  padding: '0.32rem 0.8rem',
                  fontSize: '0.76rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                💡 גלה אות ({remainingFreeHints > 0 ? `נותרו ${remainingFreeHints}` : 'למידה'}) + 🔊
              </button>
              <button
                type="button"
                disabled={placedTileUids.length === 0 || feedbackState === 'dragon_correct'}
                onClick={() => {
                  playUiTapSound();
                  setPlacedTileUids((prev) => prev.slice(0, -1));
                }}
                style={{
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  background: 'rgba(255,255,255,0.08)',
                  color: placedTileUids.length > 0 ? '#e2e8f0' : '#475569',
                  borderRadius: '999px',
                  padding: '0.32rem 0.78rem',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: placedTileUids.length > 0 ? 'pointer' : 'not-allowed',
                }}
              >
                ⌫ מחק אות
              </button>
            </div>

            {hintOpen && hintMessage && (
              <SmartRuleHintBox
                hint={hintMessage}
                isOpen={hintOpen}
                onToggle={() => setHintOpen(false)}
                theme="dark"
                buttonLabelOpen="הסתר רמז"
              />
            )}

            {/* Scrambled 3D Roblox-Style Letter Tile Tray */}
            <div
              dir="ltr"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: '0.45rem',
                padding: '0.7rem',
                borderRadius: '18px',
                background: 'rgba(2, 6, 23, 0.55)',
                border: '1px solid rgba(148, 163, 184, 0.2)',
              }}
            >
              {tiles.map((tile) => {
                const isUsed = placedTileUids.includes(tile.uid);
                return (
                  <button
                    key={tile.uid}
                    type="button"
                    disabled={isUsed || feedbackState === 'dragon_correct'}
                    onClick={() => handleTapAvailableTile(tile)}
                    style={{
                      width: '44px',
                      height: '48px',
                      borderRadius: '13px',
                      border: isUsed ? '1px solid rgba(148,163,184,0.12)' : '1.5px solid #94a3b8',
                      borderBottom: isUsed ? '1px solid rgba(148,163,184,0.12)' : '4px solid #334155',
                      background: isUsed
                        ? 'rgba(30, 41, 59, 0.28)'
                        : 'linear-gradient(180deg, #334155, #1e293b)',
                      color: isUsed ? 'transparent' : '#ffffff',
                      fontSize: '1.15rem',
                      fontWeight: 900,
                      textTransform: 'uppercase',
                      cursor: isUsed ? 'default' : 'pointer',
                      transform: isUsed ? 'scale(0.92)' : 'scale(1)',
                      transition: 'all 0.14s ease',
                    }}
                  >
                    {tile.char}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* SUMMARY SCREEN */
          <div
            style={{
              padding: '1.5rem 1.2rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.85rem',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '2.7rem' }}>
              {correctCount >= Math.ceil(wordList.length * 0.85) ? '🏆🐉🔥' : '⭐📝'}
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#ffffff' }}>
              אלוף ההכתבות, {kidName}!
            </div>
            <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#cbd5e1' }}>
              איות עצמאי (ללא ריבוי רמזים):{' '}
              <strong style={{ color: '#4ade80' }}>
                {correctCount}/{wordList.length}
              </strong>{' '}
              • רצף שיא <strong style={{ color: '#fb923c' }}>×{maxCombo}</strong>
            </div>

            {/* Crystal-Clear Reward & Boost Card so the child ALWAYS sees what they earned and WHY! */}
            <div
              style={{
                width: '100%',
                borderRadius: '16px',
                padding: '0.75rem 0.9rem',
                background: earnedXpSummary > 0
                  ? 'linear-gradient(135deg, rgba(22,163,74,0.28), rgba(245,158,11,0.26))'
                  : 'rgba(245,158,11,0.16)',
                border: `1.5px solid ${earnedXpSummary > 0 ? '#4ade80' : '#fbbf24'}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.28rem',
              }}
            >
              {earnedXpSummary > 0 ? (
                <>
                  <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#fde047' }}>
                    +{earnedXpSummary} ⭐ נקודות נוספו ליעד!
                  </div>
                  <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#bbf7d0' }}>
                    ⚡ בוסט ×2.5 הופעל ל-15 דקות במשחקים!
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#fde047' }}>
                    💡 פתרת את המילים בעזרת רמזים ({totalHintsUsed} רמזים)
                  </div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#fde68a' }}>
                    אחלה אימון! נסה עכשיו שוב לבד (בלי רמזים) ותרוויח עד +120 ⭐ + בוסט ×2.5 ל-15 דקות!
                  </div>
                </>
              )}
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', width: '100%', marginTop: '0.4rem' }}>
              <button
                type="button"
                onClick={handleRestart}
                style={{
                  flex: 1,
                  border: 'none',
                  borderRadius: '14px',
                  padding: '0.8rem',
                  background: 'linear-gradient(135deg, #4f46e5, #007AFF)',
                  color: '#ffffff',
                  fontSize: '0.9rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                🔤 תרגל הכתבה שוב!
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
