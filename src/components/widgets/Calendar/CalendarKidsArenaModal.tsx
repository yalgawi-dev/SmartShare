'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useKidsFullscreenGameMode } from '@/hooks/useKidsFullscreenGameMode';
import type {
  KidsArenaBattleResult,
  KidsLayerProgress,
  StandaloneCalendarLayer,
  StudyAttemptRecord,
} from '@/services/calendarLayerService';
import {
  completeKidsArenaBattle,
  consumeKidsArenaPowerUp,
  purchaseKidsArenaPowerUp,
  purchaseOrEquipKidsHero,
} from '@/services/calendarLayerService';
import {
  ARENA_BOSSES,
  ARENA_HEROES,
  ARENA_POWERUPS,
  ARENA_RARITY_STYLES,
  getArenaHeroById,
  type ArenaPowerUpId,
} from '@/utils/kidsArenaCatalog';
import {
  extractEnglishVocabWord,
  generateAdaptiveQuestionBatch,
  type KidsStudyQuestion,
} from '@/utils/kidsStudyEngine';
import { fetchCommunityVocabForGrade } from '@/services/kidsCommunityVocabService';
import { consumeArenaPowerupCharge } from '@/services/kidsDuelService';
import {
  isKidsSoundMuted,
  playBattleDefeatSound,
  playBattleStartSound,
  playBossHitSound,
  playBossKoExplosionSound,
  playHeroAttackSound,
  playTimerTickSound,
  playUiTapSound,
  playVictoryFanfareSound,
  playXpCoinSound,
  setKidsSoundMuted,
  unlockKidsAudio,
} from '@/utils/kidsSoundEngine';
import { StudyPromptDisplay } from './StudyPromptDisplay';
import { SmartRuleHintBox } from './SmartRuleHintBox';
import { useHardwareBack } from '@/hooks/useHardwareBack';

interface CalendarKidsArenaModalProps {
  layer: StandaloneCalendarLayer;
  userId: string;
  progress: KidsLayerProgress;
  initialTab?: 'battle' | 'shop';
  onBattleFinished?: (res: KidsArenaBattleResult) => void;
  onClose: () => void;
}

const BATTLE_DURATION_SEC = 60;
const MAX_HEARTS = 3;
const BASE_DAMAGE = 25;

export const CalendarKidsArenaModal: React.FC<CalendarKidsArenaModalProps> = ({
  layer,
  userId,
  progress,
  initialTab = 'battle',
  onBattleFinished,
  onClose,
}) => {
  useHardwareBack(true, onClose, 'kids_arena_modal');

  const [tab, setTab] = useState<'battle' | 'shop'>(initialTab);
  const [bossIdx, setBossIdx] = useState<number>(() => (progress?.arenaWins || 0) % ARENA_BOSSES.length);
  const boss = ARENA_BOSSES[bossIdx] || ARENA_BOSSES[0];

  const [equippedHeroId, setEquippedHeroId] = useState<string>(progress?.equippedHeroId || 'hero-ninja');
  const [ownedHeroIds, setOwnedHeroIds] = useState<string[]>(() =>
    Array.from(new Set(['hero-ninja', ...(Array.isArray(progress?.ownedHeroIds) ? progress.ownedHeroIds : [])]))
  );
  const [coins, setCoins] = useState<number>(Math.max(0, Number(progress?.arenaCoins || 0)));
  const [powerUps, setPowerUps] = useState<{ shield: number; freeze: number; rage: number }>(() => ({
    shield: Math.max(0, Number(progress?.arenaPowerUps?.shield || 0)),
    freeze: Math.max(0, Number(progress?.arenaPowerUps?.freeze || 0)),
    rage: Math.max(0, Number(progress?.arenaPowerUps?.rage || 0)),
  }));
  const [shopNotice, setShopNotice] = useState<string | null>(null);
  const [busyHeroId, setBusyHeroId] = useState<string | null>(null);
  const [busyPowerUpId, setBusyPowerUpId] = useState<ArenaPowerUpId | null>(null);
  const [soundMuted, setSoundMuted] = useState<boolean>(() => isKidsSoundMuted());
  useKidsFullscreenGameMode(true);

  const hero = useMemo(() => getArenaHeroById(equippedHeroId), [equippedHeroId]);

  // Battle State
  const [phase, setPhase] = useState<'ready' | 'playing' | 'ended'>('ready');
  const [questions, setQuestions] = useState<KidsStudyQuestion[]>([]);
  const [qIdx, setQIdx] = useState(0);
  const [bossHp, setBossHp] = useState(boss.maxHp);
  const [hearts, setHearts] = useState(MAX_HEARTS);
  const [timeLeft, setTimeLeft] = useState(BATTLE_DURATION_SEC);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [superCharge, setSuperCharge] = useState(0);
  const [shieldActive, setShieldActive] = useState(false);
  const [rageHitsLeft, setRageHitsLeft] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [pickedOpt, setPickedOpt] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [hitEffect, setHitEffect] = useState<'hero_attack' | 'boss_hit' | null>(null);

  useEffect(() => {
    setShowHint(false);
  }, [qIdx, phase]);
  const [damagePopup, setDamagePopup] = useState<string | null>(null);
  const [battleResult, setBattleResult] = useState<KidsArenaBattleResult | null>(null);
  const [savingResult, setSavingResult] = useState(false);
  const correctWordsRef = useRef<string[]>([]);
  const wrongWordsRef = useRef<string[]>([]);
  const attemptsRef = useRef<StudyAttemptRecord[]>([]);
  const communityVocabRef = useRef<Array<{ en: string; he: string }>>([]);

  useEffect(() => {
    const grade = layer.kidsStudyGrade || 'g5_6';
    void fetchCommunityVocabForGrade(grade).then((words) => {
      communityVocabRef.current = words;
    });
  }, [layer.kidsStudyGrade]);

  const buildQuestionPool = () => {
    const grade = layer.kidsStudyGrade || 'g5_6';
    const subject = layer.kidsStudySubject || 'mix';
    const skill = progress?.studySkillLevel || 2;
    return generateAdaptiveQuestionBatch(
      grade,
      subject,
      skill,
      12,
      layer.kidsFocusUnitIds,
      progress?.weakWords,
      layer.kidsCustomVocab,
      communityVocabRef.current,
      progress?.masteredWords
    );
  };

  const startBattle = () => {
    unlockKidsAudio();
    playBattleStartSound();
    correctWordsRef.current = [];
    wrongWordsRef.current = [];
    attemptsRef.current = [];
    setQuestions(buildQuestionPool());
    setQIdx(0);
    setBossHp(boss.maxHp);
    setHearts(MAX_HEARTS);
    setTimeLeft(BATTLE_DURATION_SEC);
    setCombo(0);
    setMaxCombo(0);
    // Roblox Loop: if child charged power-up via Word Match (5 pairs), start with FREE Super + Shield!
    const hasWordMatchCharge = consumeArenaPowerupCharge();
    setSuperCharge(hasWordMatchCharge ? 100 : 0);
    setShieldActive(hasWordMatchCharge);
    setRageHitsLeft(0);
    setCorrectCount(0);
    setAnsweredCount(0);
    setPickedOpt(null);
    setHitEffect(null);
    setDamagePopup(null);
    setBattleResult(null);
    setPhase('playing');
  };

  const finishBattle = async (
    won: boolean,
    finalCorrect: number,
    finalAnswered: number,
    finalMaxCombo: number
  ) => {
    // Play immediate KO / Defeat SFX synchronously before async Firestore write (iOS Safari safe!)
    if (won) {
      playBossKoExplosionSound();
    } else {
      playBattleDefeatSound();
    }
    setPhase('ended');
    setSavingResult(true);
    try {
      const res = await completeKidsArenaBattle(layer, userId, {
        bossName: boss.name,
        won,
        correctCount: finalCorrect,
        totalAnswered: finalAnswered,
        maxCombo: finalMaxCombo,
        winCoins: boss.winCoins,
        winXp: boss.winXp,
        correctWords: correctWordsRef.current,
        wrongWords: wrongWordsRef.current,
        attempts: attemptsRef.current,
      });
      setCoins(res.nextCoins);
      setBattleResult(res);
      if (won) {
        playVictoryFanfareSound();
      } else if (res.coinsAwarded > 0) {
        playXpCoinSound(false);
      }
      onBattleFinished?.(res);
    } catch (err) {
      console.error('[KidsArena] finishBattle error:', err);
    } finally {
      setSavingResult(false);
    }
  };

  // 60-second countdown timer while playing (with tension tick in last 10s!)
  useEffect(() => {
    if (phase !== 'playing' || tab !== 'battle') return;
    if (timeLeft <= 0) {
      void finishBattle(false, correctCount, answeredCount, maxCombo);
      return;
    }
    if (timeLeft <= 10) {
      playTimerTickSound(timeLeft <= 5);
    }
    const timer = window.setTimeout(() => setTimeLeft((t) => Math.max(0, t - 1)), 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, tab, timeLeft]);

  const currentQuestion = questions[qIdx];

  const handleAnswer = (optIdx: number) => {
    if (!currentQuestion || pickedOpt !== null || phase !== 'playing') return;
    unlockKidsAudio();
    setPickedOpt(optIdx);
    const isRight = optIdx === currentQuestion.correctIndex;
    const now = new Date();
    const dateYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const subjectVal: StudyAttemptRecord['subject'] =
      currentQuestion.subject === 'math' || currentQuestion.subject === 'english' || currentQuestion.subject === 'hebrew'
        ? currentQuestion.subject
        : 'general';
    attemptsRef.current.push({
      id: `arena_att_${Date.now()}_${qIdx}`,
      date: dateYmd,
      timestamp: now.toISOString(),
      subject: subjectVal,
      topicLabel: `⚔️ זירת הקרב (${boss.name})`,
      prompt: currentQuestion.prompt,
      chosenOption: String(currentQuestion.options[optIdx] ?? ''),
      correctOption: String(currentQuestion.options[currentQuestion.correctIndex] ?? ''),
      isCorrect: isRight,
      skipped: false,
      mode: 'arena',
    });
    if (currentQuestion.subject === 'english') {
      const vocabWord = extractEnglishVocabWord(
        currentQuestion.prompt,
        currentQuestion.options[currentQuestion.correctIndex]
      );
      if (vocabWord) {
        if (isRight) correctWordsRef.current.push(vocabWord);
        else wrongWordsRef.current.push(vocabWord);
      }
    }
    const nextAnswered = answeredCount + 1;
    setAnsweredCount(nextAnswered);

    if (isRight) {
      const nextCombo = combo + 1;
      const nextMaxCombo = Math.max(maxCombo, nextCombo);
      const nextCorrect = correctCount + 1;
      const baseDmg = BASE_DAMAGE + (nextCombo >= 3 ? 10 : nextCombo === 2 ? 5 : 0);
      const isRaging = rageHitsLeft > 0;
      const dmg = isRaging ? baseDmg * 2 : baseDmg;
      const nextBossHp = Math.max(0, bossHp - dmg);

      setCombo(nextCombo);
      setMaxCombo(nextMaxCombo);
      setCorrectCount(nextCorrect);
      setSuperCharge((prev) => Math.min(100, prev + 34));
      if (isRaging) setRageHitsLeft((r) => Math.max(0, r - 1));
      setBossHp(nextBossHp);
      setHitEffect('hero_attack');
      setDamagePopup(`${hero.attackVerb}${isRaging ? ' ×2 🔥' : ''} -${dmg} HP!`);
      playHeroAttackSound(nextCombo + (isRaging ? 2 : 0));

      window.setTimeout(() => {
        setHitEffect(null);
        setDamagePopup(null);
        if (nextBossHp <= 0) {
          void finishBattle(true, nextCorrect, nextAnswered, nextMaxCombo);
        } else {
          setPickedOpt(null);
          if (qIdx + 1 >= questions.length) {
            setQuestions((prev) => [...prev, ...buildQuestionPool()]);
          }
          setQIdx((i) => i + 1);
        }
      }, 650);
    } else if (shieldActive) {
      // Iron Shield Power-Up blocks the hit without losing a heart!
      setShieldActive(false);
      setCombo(0);
      setHitEffect('hero_attack');
      setDamagePopup('🛡️ מגן ברזל חסם את הפגיעה!');
      playXpCoinSound(false);

      window.setTimeout(() => {
        setHitEffect(null);
        setDamagePopup(null);
        setPickedOpt(null);
        if (qIdx + 1 >= questions.length) {
          setQuestions((prev) => [...prev, ...buildQuestionPool()]);
        }
        setQIdx((i) => i + 1);
      }, 950);
    } else {
      const nextHearts = Math.max(0, hearts - 1);
      setCombo(0);
      setHearts(nextHearts);
      setHitEffect('boss_hit');
      setDamagePopup(`💥 ${boss.name} פגע בך!`);
      playBossHitSound();

      window.setTimeout(() => {
        setHitEffect(null);
        setDamagePopup(null);
        if (nextHearts <= 0) {
          void finishBattle(false, correctCount, nextAnswered, maxCombo);
        } else {
          setPickedOpt(null);
          if (qIdx + 1 >= questions.length) {
            setQuestions((prev) => [...prev, ...buildQuestionPool()]);
          }
          setQIdx((i) => i + 1);
        }
      }, 1150);
    }
  };

  const handleUnleashSuper = () => {
    if (phase !== 'playing' || superCharge < 100 || pickedOpt !== null) return;
    unlockKidsAudio();
    const superDmg = 65;
    const nextBossHp = Math.max(0, bossHp - superDmg);
    setSuperCharge(0);
    setBossHp(nextBossHp);
    setHitEffect('hero_attack');
    setDamagePopup(`⚡ ${hero.superVerb} -${superDmg} HP!`);
    playBossKoExplosionSound();

    window.setTimeout(() => {
      setHitEffect(null);
      setDamagePopup(null);
      if (nextBossHp <= 0) {
        void finishBattle(true, correctCount, answeredCount, maxCombo);
      }
    }, 750);
  };

  const handleUsePowerUp = async (id: ArenaPowerUpId) => {
    if (phase !== 'playing' || powerUps[id] <= 0 || busyPowerUpId) return;
    if (id === 'shield' && shieldActive) return;
    if (id === 'rage' && rageHitsLeft > 0) return;
    unlockKidsAudio();
    setBusyPowerUpId(id);
    try {
      const res = await consumeKidsArenaPowerUp(layer, userId, id);
      if (!res.ok) return;
      setPowerUps(res.nextPowerUps);
      playXpCoinSound(true);
      if (id === 'shield') {
        setShieldActive(true);
        setDamagePopup('🛡️ מגן ברזל הופעל!');
      } else if (id === 'freeze') {
        setTimeLeft((t) => t + 20);
        setDamagePopup('⏱️ +20 שניות נוספו!');
      } else if (id === 'rage') {
        setRageHitsLeft(2);
        setDamagePopup('🔥 שיקוי זעם: ×2 נזק!');
      }
      window.setTimeout(() => setDamagePopup(null), 900);
    } catch (err) {
      console.error('[KidsArena] usePowerUp error:', err);
    } finally {
      setBusyPowerUpId(null);
    }
  };

  const handleBuyPowerUp = async (id: ArenaPowerUpId, cost: number, name: string) => {
    if (busyPowerUpId) return;
    setShopNotice(null);
    setBusyPowerUpId(id);
    try {
      const res = await purchaseKidsArenaPowerUp(layer, userId, id, cost);
      if (!res.ok) {
        setShopNotice(`חסרים לך עוד ${cost - coins} 🪙 — נצח עוד קרב בוס בזירה!`);
      } else {
        setCoins(res.nextCoins);
        setPowerUps(res.nextPowerUps);
        playXpCoinSound(true);
        setShopNotice(`🎉 קנית ${name}! תוכל להפעיל אותו בתוך קרב הבוס!`);
      }
    } catch (err) {
      console.error('[KidsArena] buyPowerUp error:', err);
    } finally {
      setBusyPowerUpId(null);
    }
  };

  const handleBuyOrEquip = async (targetHeroId: string, cost: number) => {
    if (busyHeroId) return;
    setShopNotice(null);
    setBusyHeroId(targetHeroId);
    try {
      const res = await purchaseOrEquipKidsHero(layer, userId, targetHeroId, cost);
      if (!res.ok) {
        setShopNotice(`חסרים לך עוד ${cost - coins} 🪙 — נצח עוד קרב בוס בזירה!`);
      } else {
        setCoins(res.nextCoins);
        if (!ownedHeroIds.includes(targetHeroId)) {
          setOwnedHeroIds((prev) => [...prev, targetHeroId]);
          playVictoryFanfareSound();
          setShopNotice('🎉 גיבור חדש נוסף לאוסף שלך וצויד לקרב!');
        } else {
          playXpCoinSound(false);
          setShopNotice('✓ הדמות צוידה לזירה!');
        }
        setEquippedHeroId(targetHeroId);
      }
    } catch (err) {
      console.error('[KidsArena] hero shop error:', err);
    } finally {
      setBusyHeroId(null);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100060,
        background: 'rgba(15, 23, 42, 0.78)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.65rem',
      }}
    >
      <style>{`
        @keyframes arenaIdle { 0%, 100% { transform: translateY(0px) scale(1); } 50% { transform: translateY(-5px) scale(1.02); } }
        @keyframes arenaShake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-7px) rotate(-2deg); } 75% { transform: translateX(7px) rotate(2deg); } }
        @keyframes arenaLunge { 0% { transform: translateX(0) scale(1); } 45% { transform: translateX(-14px) scale(1.08); } 100% { transform: translateX(0) scale(1); } }
        @keyframes arenaPop { 0% { opacity: 0; transform: translateY(8px) scale(0.85); } 25% { opacity: 1; transform: translateY(-4px) scale(1.05); } 100% { opacity: 0; transform: translateY(-18px) scale(0.95); } }
        @keyframes superPulse { 0%, 100% { transform: scale(1); box-shadow: 0 0 14px rgba(250,204,21,0.65); } 50% { transform: scale(1.03); box-shadow: 0 0 26px rgba(250,204,21,0.95); } }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        onPointerDown={unlockKidsAudio}
        style={{
          width: '100%',
          maxWidth: '460px',
          maxHeight: '96dvh',
          overflowY: 'auto',
          borderRadius: '22px',
          background: 'linear-gradient(165deg, #0f172a 0%, #1e1b4b 55%, #312e81 100%)',
          border: '1.5px solid rgba(167, 139, 250, 0.45)',
          color: '#ffffff',
          padding: '0.72rem 0.8rem',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.52rem',
        }}
      >
        {/* Top Bar: Title + Live Coins + Close */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <span style={{ fontSize: '1.2rem' }}>⚡</span>
            <div>
              <h2 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 900 }}>אימון מילים מהיר</h2>
              <div style={{ fontSize: '0.66rem', color: '#cbd5e1', fontWeight: 700 }}>
                תרגול למבחן + חנות סקינים 3D
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <button
              type="button"
              onClick={() => {
                const next = !soundMuted;
                setSoundMuted(next);
                setKidsSoundMuted(next);
                if (!next) {
                  unlockKidsAudio();
                  playUiTapSound();
                }
              }}
              title={soundMuted ? 'הפעל אפקטי קול' : 'השתק אפקטי קול'}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '999px',
                border: soundMuted ? '1px solid rgba(248,113,113,0.5)' : '1px solid rgba(167,139,250,0.5)',
                background: soundMuted ? 'rgba(239,68,68,0.22)' : 'rgba(255,255,255,0.14)',
                color: '#ffffff',
                fontSize: '0.9rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {soundMuted ? '🔇' : '🔊'}
            </button>
            <span
              style={{
                background: 'rgba(250, 204, 21, 0.2)',
                border: '1px solid rgba(250, 204, 21, 0.55)',
                color: '#fef08a',
                padding: '3px 9px',
                borderRadius: '999px',
                fontSize: '0.78rem',
                fontWeight: 900,
              }}
            >
              🪙 {coins}
            </span>
            <button
              type="button"
              onClick={onClose}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '999px',
                border: '1px solid rgba(255,255,255,0.22)',
                background: 'rgba(255,255,255,0.12)',
                color: '#ffffff',
                fontSize: '0.95rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
              aria-label="סגור"
            >
              ✕
            </button>
          </div>
        </div>

        {/* 2-Tab Segmented Control: Boss Battle vs 3D Skin Shop */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '0.28rem',
            padding: '0.22rem',
            borderRadius: '13px',
            background: 'rgba(15, 23, 42, 0.6)',
            border: '1px solid rgba(255,255,255,0.14)',
          }}
        >
          <button
            type="button"
            onClick={() => setTab('battle')}
            style={{
              border: 'none',
              borderRadius: '10px',
              padding: '0.46rem',
              fontSize: '0.82rem',
              fontWeight: 900,
              cursor: 'pointer',
              background: tab === 'battle' ? 'linear-gradient(90deg, #4f46e5, #06b6d4)' : 'transparent',
              color: tab === 'battle' ? '#ffffff' : '#94a3b8',
            }}
          >
            ⚔️ קרב בוס
          </button>
          <button
            type="button"
            onClick={() => setTab('shop')}
            style={{
              border: 'none',
              borderRadius: '10px',
              padding: '0.46rem',
              fontSize: '0.82rem',
              fontWeight: 900,
              cursor: 'pointer',
              background: tab === 'shop' ? 'linear-gradient(90deg, #f59e0b, #ec4899)' : 'transparent',
              color: tab === 'shop' ? '#ffffff' : '#94a3b8',
            }}
          >
            🛍️ חנות סקינים ({ownedHeroIds.length}/{ARENA_HEROES.length})
          </button>
        </div>

        {/* ═══════════ TAB 1: 3D BOSS BATTLE ═══════════ */}
        {tab === 'battle' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            {/* Arena Stage: Hero vs Boss 3D Portraits */}
            <div
              style={{
                position: 'relative',
                borderRadius: '18px',
                background: 'radial-gradient(circle at 50% 30%, rgba(99,102,241,0.35), rgba(15,23,42,0.88))',
                border: '1px solid rgba(255,255,255,0.18)',
                padding: '0.55rem 0.65rem',
                display: 'grid',
                gridTemplateColumns: '1fr auto 1fr',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              {/* Kid's 3D Hero */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.22rem' }}>
                <div
                  style={{
                    width: '66px',
                    height: '66px',
                    borderRadius: '14px',
                    overflow: 'hidden',
                    border: `2.5px solid ${hero.accentColor}`,
                    boxShadow: `0 0 18px ${hero.glowColor}`,
                    animation:
                      hitEffect === 'hero_attack'
                        ? 'arenaLunge 0.45s ease-out'
                        : hitEffect === 'boss_hit'
                          ? 'arenaShake 0.4s ease-in-out'
                          : 'arenaIdle 2.8s ease-in-out infinite',
                  }}
                >
                  <img
                    src={hero.imageUrl}
                    alt={hero.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
                <div style={{ fontSize: '0.74rem', fontWeight: 900, textAlign: 'center' }}>{hero.name}</div>
                <div style={{ fontSize: '0.78rem', letterSpacing: '2px' }}>
                  {Array.from({ length: MAX_HEARTS }).map((_, i) => (i < hearts ? '❤️' : '🖤')).join('')}
                </div>
              </div>

              {/* Center VS + Timer + Combo */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.28rem' }}>
                <div
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 900,
                    padding: '3px 9px',
                    borderRadius: '999px',
                    background: timeLeft <= 15 && phase === 'playing' ? '#ef4444' : 'rgba(255,255,255,0.14)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  ⏱️ {timeLeft}s
                </div>
                <div style={{ fontSize: '0.85rem', fontWeight: 900, color: '#facc15' }}>VS</div>
                {combo >= 2 && (
                  <div
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 900,
                      padding: '2px 7px',
                      borderRadius: '999px',
                      background: 'linear-gradient(90deg, #f97316, #ef4444)',
                    }}
                  >
                    🔥 x{combo}
                  </div>
                )}
              </div>

              {/* 3D Boss */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.32rem' }}>
                <div
                  style={{
                    width: '66px',
                    height: '66px',
                    borderRadius: '14px',
                    overflow: 'hidden',
                    border: `2.5px solid ${hitEffect === 'hero_attack' ? '#ef4444' : boss.accentColor}`,
                    boxShadow:
                      hitEffect === 'hero_attack'
                        ? '0 0 24px rgba(239, 68, 68, 0.85)'
                        : '0 0 18px rgba(192, 132, 252, 0.45)',
                    animation:
                      hitEffect === 'hero_attack'
                        ? 'arenaShake 0.4s ease-in-out'
                        : 'arenaIdle 3.1s ease-in-out infinite',
                  }}
                >
                  <img
                    src={boss.imageUrl}
                    alt={boss.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
                <div style={{ fontSize: '0.72rem', fontWeight: 900, textAlign: 'center' }}>{boss.name}</div>
                <div dir="ltr" style={{ fontSize: '0.62rem', fontWeight: 800, color: '#cbd5e1', whiteSpace: 'nowrap' }}>
                  {bossHp}/{boss.maxHp} HP
                </div>
                {/* Boss HP Bar */}
                <div style={{ width: '88px', height: '8px', borderRadius: '999px', background: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${Math.max(0, Math.round((bossHp / boss.maxHp) * 100))}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #ef4444, #f97316)',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>

              {/* Floating Damage / Hit Popup */}
              {damagePopup && (
                <div
                  style={{
                    position: 'absolute',
                    top: '8px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    background: hitEffect === 'hero_attack' ? '#facc15' : '#ef4444',
                    color: hitEffect === 'hero_attack' ? '#0f172a' : '#ffffff',
                    padding: '3px 12px',
                    borderRadius: '999px',
                    fontSize: '0.78rem',
                    fontWeight: 900,
                    boxShadow: '0 6px 18px rgba(0,0,0,0.4)',
                    animation: 'arenaPop 0.65s ease-out forwards',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {damagePopup}
                </div>
              )}
            </div>

            {/* PHASE 1: READY SCREEN */}
            {phase === 'ready' && (
              <div
                style={{
                  background: 'rgba(255,255,255,0.08)',
                  border: '1px solid rgba(255,255,255,0.16)',
                  borderRadius: '16px',
                  padding: '0.9rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '0.92rem', fontWeight: 900 }}>
                  הבס את {boss.name} תוך 60 שניות!
                </div>
                <div style={{ fontSize: '0.76rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                  כל תשובה נכונה תוקפת את הבוס ומורידה לו חיים. רצף תשובות נכונות מפעיל מכת Combo חזקה!
                </div>
                <div style={{ display: 'flex', justifyContent: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.74rem', fontWeight: 900, background: 'rgba(250,204,21,0.2)', color: '#fef08a', padding: '3px 10px', borderRadius: '999px' }}>
                    🪙 +{boss.winCoins} מטבעות לניצחון
                  </span>
                  <span style={{ fontSize: '0.74rem', fontWeight: 900, background: 'rgba(16,185,129,0.24)', color: '#a7f3d0', padding: '3px 10px', borderRadius: '999px' }}>
                    ⭐ +{boss.winXp} נקודות לפרס
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '0.45rem' }}>
                  <button
                    type="button"
                    onClick={startBattle}
                    style={{
                      flex: 1,
                      border: 'none',
                      borderRadius: '14px',
                      padding: '0.78rem',
                      background: 'linear-gradient(90deg, #10b981, #06b6d4)',
                      color: '#ffffff',
                      fontSize: '0.96rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      boxShadow: '0 6px 20px rgba(16,185,129,0.35)',
                    }}
                  >
                    ⚔️ התחל קרב!
                  </button>
                  <button
                    type="button"
                    onClick={() => setBossIdx((i) => (i + 1) % ARENA_BOSSES.length)}
                    style={{
                      border: '1px solid rgba(255,255,255,0.24)',
                      borderRadius: '14px',
                      padding: '0.78rem 0.85rem',
                      background: 'rgba(255,255,255,0.1)',
                      color: '#ffffff',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    🔄 החלף בוס
                  </button>
                </div>
              </div>
            )}

            {/* PHASE 2: SUPER METER + POWER-UPS HUD + ACTIVE QUESTION COMBAT */}
            {phase === 'playing' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {/* Brawl Stars Style SUPER READY! Bar */}
                {superCharge >= 100 ? (
                  <button
                    type="button"
                    onClick={handleUnleashSuper}
                    style={{
                      width: '100%',
                      border: '2px solid #fef08a',
                      borderRadius: '14px',
                      padding: '0.58rem 0.8rem',
                      background: 'linear-gradient(90deg, #f59e0b, #facc15, #f97316)',
                      color: '#0f172a',
                      fontSize: '0.88rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      animation: 'superPulse 1.1s ease-in-out infinite',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem',
                    }}
                  >
                    <span>⚡</span>
                    <span>SUPER READY! שחרר {hero.superVerb} (-65 HP!)</span>
                  </button>
                ) : (
                  <div
                    style={{
                      background: 'rgba(15, 23, 42, 0.55)',
                      border: '1px solid rgba(255,255,255,0.14)',
                      borderRadius: '12px',
                      padding: '0.35rem 0.6rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <span style={{ fontSize: '0.68rem', fontWeight: 900, color: '#fde047', whiteSpace: 'nowrap' }}>
                      ⚡ מד־על {superCharge}%
                    </span>
                    <div style={{ flex: 1, height: '7px', borderRadius: '999px', background: 'rgba(255,255,255,0.16)', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${superCharge}%`,
                          height: '100%',
                          background: 'linear-gradient(90deg, #f59e0b, #fde047)',
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Consumable Power-Ups Battle Strip (Only shown if kid owns at least 1 or has active buff!) */}
                {(powerUps.shield > 0 || powerUps.freeze > 0 || powerUps.rage > 0 || shieldActive || rageHitsLeft > 0) && (
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                    {ARENA_POWERUPS.map((pu) => {
                      const qty = powerUps[pu.id];
                      const isActive =
                        (pu.id === 'shield' && shieldActive) || (pu.id === 'rage' && rageHitsLeft > 0);
                      if (qty <= 0 && !isActive) return null;
                      return (
                        <button
                          key={pu.id}
                          type="button"
                          disabled={isActive || qty <= 0 || busyPowerUpId !== null}
                          onClick={() => void handleUsePowerUp(pu.id)}
                          style={{
                            border: `1.5px solid ${isActive ? '#4ade80' : pu.accentColor}`,
                            background: isActive ? 'rgba(34,197,94,0.28)' : 'rgba(15,23,42,0.72)',
                            color: '#ffffff',
                            borderRadius: '999px',
                            padding: '0.26rem 0.65rem',
                            fontSize: '0.72rem',
                            fontWeight: 900,
                            cursor: isActive ? 'default' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.28rem',
                          }}
                        >
                          <span>{pu.icon}</span>
                          <span>
                            {isActive
                              ? pu.id === 'rage'
                                ? `×2 נזק (${rageHitsLeft})`
                                : pu.shortEffect
                              : `${pu.name} (×${qty})`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {phase === 'playing' && currentQuestion && (
              <div
                style={{
                  background: '#ffffff',
                  color: '#0f172a',
                  borderRadius: '18px',
                  padding: '0.85rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                }}
              >
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#6366f1' }}>
                  {currentQuestion.subject === 'math'
                    ? '🔢 מתמטיקה'
                    : currentQuestion.subject === 'english'
                      ? '🇬🇧 אנגלית'
                      : '📖 עברית'}
                </div>
                <StudyPromptDisplay prompt={currentQuestion.prompt} autoSpeak />
                {currentQuestion.hint && (
                  <SmartRuleHintBox
                    hint={currentQuestion.hint}
                    isOpen={showHint}
                    onToggle={() => setShowHint((v) => !v)}
                    theme="light"
                  />
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.48rem' }}>
                  {currentQuestion.options.map((opt, idx) => {
                    const isPicked = pickedOpt === idx;
                    const isRight = idx === currentQuestion.correctIndex;
                    const showFeedback = pickedOpt !== null;
                    let bg = '#f8fafc';
                    let border = '1.5px solid #cbd5e1';
                    let color = '#0f172a';
                    if (showFeedback && isRight) {
                      bg = '#dcfce7';
                      border = '2px solid #16a34a';
                      color = '#14532d';
                    } else if (showFeedback && isPicked && !isRight) {
                      bg = '#fee2e2';
                      border = '2px solid #dc2626';
                      color = '#991b1b';
                    }
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={pickedOpt !== null}
                        onClick={() => handleAnswer(idx)}
                        style={{
                          padding: '0.68rem 0.5rem',
                          borderRadius: '13px',
                          border,
                          background: bg,
                          color,
                          fontSize: '0.92rem',
                          fontWeight: 900,
                          cursor: pickedOpt !== null ? 'default' : 'pointer',
                          transition: 'all 0.15s',
                        }}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>

                {pickedOpt !== null && pickedOpt !== currentQuestion.correctIndex && currentQuestion.explanation && (
                  <div style={{ fontSize: '0.76rem', color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '10px', padding: '0.45rem 0.65rem', fontWeight: 700 }}>
                    💡 {currentQuestion.explanation}
                  </div>
                )}
              </div>
            )}

            {/* PHASE 3: VICTORY / END SCREEN */}
            {phase === 'ended' && (
              <div
                style={{
                  background: 'rgba(255,255,255,0.1)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  borderRadius: '18px',
                  padding: '1rem',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                }}
              >
                <div style={{ fontSize: '2.4rem', lineHeight: 1 }}>
                  {bossHp <= 0 ? '🏆' : '💪'}
                </div>
                <div style={{ fontSize: '1.1rem', fontWeight: 900 }}>
                  {bossHp <= 0 ? `ניצחת את ${boss.name}!` : 'קרב מעולה! כמעט ניצחת!'}
                </div>
                {savingResult ? (
                  <div style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>שומר פרסים ומטבעות...</div>
                ) : battleResult ? (
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ background: '#facc15', color: '#0f172a', padding: '4px 12px', borderRadius: '999px', fontSize: '0.84rem', fontWeight: 900 }}>
                      🪙 +{battleResult.coinsAwarded} מטבעות
                    </span>
                    {battleResult.xpAwarded > 0 && (
                      <span style={{ background: '#10b981', color: '#ffffff', padding: '4px 12px', borderRadius: '999px', fontSize: '0.84rem', fontWeight: 900 }}>
                        ⭐ +{battleResult.xpAwarded} נקודות
                      </span>
                    )}
                  </div>
                ) : null}
                <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.25rem' }}>
                  <button
                    type="button"
                    onClick={startBattle}
                    style={{
                      flex: 1,
                      border: 'none',
                      borderRadius: '13px',
                      padding: '0.72rem',
                      background: 'linear-gradient(90deg, #10b981, #06b6d4)',
                      color: '#ffffff',
                      fontSize: '0.88rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    ⚔️ שחק שוב
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('shop')}
                    style={{
                      flex: 1,
                      border: 'none',
                      borderRadius: '13px',
                      padding: '0.72rem',
                      background: 'linear-gradient(90deg, #f59e0b, #ec4899)',
                      color: '#ffffff',
                      fontSize: '0.88rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    🛍️ לחנות הסקינים
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══════════ TAB 2: 3D HERO SKIN SHOP ═══════════ */}
        {tab === 'shop' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div
              style={{
                background: 'rgba(250, 204, 21, 0.14)',
                border: '1px solid rgba(250, 204, 21, 0.4)',
                borderRadius: '12px',
                padding: '0.5rem 0.7rem',
                fontSize: '0.74rem',
                color: '#fef9c3',
                fontWeight: 700,
                textAlign: 'center',
              }}
            >
              🪙 קניית סקינים משתמשת רק במטבעות הזירה — <strong>ולא מורידה מה־⭐ לפרס מההורה!</strong>
            </div>

            {shopNotice && (
              <div
                style={{
                  background: 'rgba(16, 185, 129, 0.22)',
                  border: '1px solid rgba(52, 211, 153, 0.55)',
                  borderRadius: '11px',
                  padding: '0.45rem 0.65rem',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  textAlign: 'center',
                }}
              >
                {shopNotice}
              </div>
            )}

            {/* Consumable Battle Power-Ups Shelf */}
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.58)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                borderRadius: '16px',
                padding: '0.65rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#bae6fd' }}>
                ⚡ כוחות־על לקרב (Power-Ups)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.42rem' }}>
                {ARENA_POWERUPS.map((pu) => {
                  const qty = powerUps[pu.id];
                  const canAfford = coins >= pu.costCoins;
                  return (
                    <div
                      key={pu.id}
                      style={{
                        background: 'rgba(30, 41, 59, 0.85)',
                        border: `1px solid ${pu.accentColor}`,
                        borderRadius: '12px',
                        padding: '0.45rem 0.35rem',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.25rem',
                        textAlign: 'center',
                      }}
                    >
                      <div style={{ fontSize: '1.25rem', lineHeight: 1 }}>{pu.icon}</div>
                      <div style={{ fontSize: '0.72rem', fontWeight: 900 }}>{pu.name}</div>
                      <div style={{ fontSize: '0.6rem', color: '#cbd5e1', lineHeight: 1.25 }}>
                        {pu.description}
                      </div>
                      <div style={{ fontSize: '0.64rem', fontWeight: 900, color: '#fde047' }}>
                        במלאי: {qty}
                      </div>
                      <button
                        type="button"
                        disabled={busyPowerUpId === pu.id || !canAfford}
                        onClick={() => void handleBuyPowerUp(pu.id, pu.costCoins, pu.name)}
                        style={{
                          width: '100%',
                          marginTop: 'auto',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '0.32rem',
                          fontSize: '0.68rem',
                          fontWeight: 900,
                          cursor: canAfford ? 'pointer' : 'default',
                          background: canAfford
                            ? 'linear-gradient(90deg, #f59e0b, #eab308)'
                            : 'rgba(148,163,184,0.22)',
                          color: canAfford ? '#0f172a' : '#94a3b8',
                        }}
                      >
                        {pu.costCoins} 🪙
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.58rem' }}>
              {ARENA_HEROES.map((item) => {
                const isOwned = ownedHeroIds.includes(item.id);
                const isEquipped = equippedHeroId === item.id;
                const canAfford = coins >= item.costCoins;
                const rStyle = ARENA_RARITY_STYLES[item.rarity];
                return (
                  <div
                    key={item.id}
                    style={{
                      borderRadius: '16px',
                      background: 'rgba(15, 23, 42, 0.68)',
                      border: isEquipped ? `2px solid ${item.accentColor}` : `1.5px solid ${rStyle.border}`,
                      boxShadow: isEquipped ? `0 0 18px ${item.glowColor}` : 'none',
                      padding: '0.55rem',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '0.35rem',
                    }}
                  >
                    <span
                      style={{
                        alignSelf: 'flex-start',
                        fontSize: '0.64rem',
                        fontWeight: 900,
                        padding: '1px 7px',
                        borderRadius: '999px',
                        background: rStyle.bg,
                        color: rStyle.text,
                        border: `1px solid ${rStyle.border}`,
                      }}
                    >
                      {rStyle.label}
                    </span>
                    <div
                      style={{
                        width: '96px',
                        height: '96px',
                        borderRadius: '16px',
                        overflow: 'hidden',
                        border: `2px solid ${item.accentColor}`,
                      }}
                    >
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    </div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 900, textAlign: 'center' }}>{item.name}</div>
                    <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 700 }}>{item.attackVerb}</div>
                    <button
                      type="button"
                      disabled={busyHeroId === item.id || isEquipped}
                      onClick={() => handleBuyOrEquip(item.id, item.costCoins)}
                      style={{
                        width: '100%',
                        marginTop: '0.15rem',
                        border: 'none',
                        borderRadius: '10px',
                        padding: '0.44rem',
                        fontSize: '0.76rem',
                        fontWeight: 900,
                        cursor: isEquipped ? 'default' : 'pointer',
                        background: isEquipped
                          ? 'rgba(16, 185, 129, 0.28)'
                          : isOwned
                            ? '#4f46e5'
                            : canAfford
                              ? 'linear-gradient(90deg, #f59e0b, #eab308)'
                              : 'rgba(148, 163, 184, 0.25)',
                        color: isEquipped
                          ? '#a7f3d0'
                          : isOwned
                            ? '#ffffff'
                            : canAfford
                              ? '#0f172a'
                              : '#94a3b8',
                      }}
                    >
                      {isEquipped
                        ? '✓ מצויד בזירה'
                        : isOwned
                          ? 'בחר דמות'
                          : `קנה ב־${item.costCoins} 🪙`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
