'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { createPortal } from 'react-dom';
import { useKidsFullscreenGameMode } from '@/hooks/useKidsFullscreenGameMode';
import { CalendarKidsAdventurePauseMenu } from './CalendarKidsAdventurePauseMenu';
import { AdventureWorld3DMinimap, type AdventureBuiltWall } from './AdventureWorld3DMinimap';
import type { AdventureActiveTnt, AdventureFortressWall } from './AdventureWorld3DRenderer';
import { getPetMutationById, grantStudyFoodTreats, loadLocalPetEvolutionState } from '@/utils/kidsPetEvolutionEngine';
import { recordVerifiedStudyOutcome } from '@/utils/kidsExamPriorityEngine';

function createFortressWallsForStage(_stageNum: number, _cx: number, _cy: number): AdventureFortressWall[] {
  // Kept clean & open across all stages for smooth, frustration-free gameplay for kids!
  // (Fortress wall & TNT engine stays preserved in the codebase for a future optional Challenge Mode.)
  return [];
}

function isPointBlockedBySolidWall(
  nx: number,
  ny: number,
  radius: number,
  fortressWalls: AdventureFortressWall[],
  _builtWalls: AdventureBuiltWall[],
  landmarks: AdventureLandmark[]
): boolean {
  for (const fw of fortressWalls) {
    if (fw.destroyed) continue;
    if (
      Math.abs(nx - fw.x) < fw.width / 2 + radius &&
      Math.abs(ny - fw.y) < fw.height / 2 + radius
    ) {
      return true;
    }
  }
  // Player passes freely through their OWN blue energy walls (like Brawl Stars/Overwatch ally shields) so they can NEVER trap themselves!
  for (const lm of landmarks) {
    if (lm.kind === 'house' || lm.kind === 'garage') {
      if (Math.abs(nx - lm.x) < 28 + radius && Math.abs(ny - lm.y) < 24 + radius) return true;
    } else if (lm.kind === 'castle') {
      if (Math.abs(nx - lm.x) < 36 + radius && Math.abs(ny - lm.y) < 34 + radius) return true;
    } else if (lm.kind === 'rock') {
      if (Math.hypot(nx - lm.x, ny - lm.y) < 20 + radius) return true;
    }
  }
  return false;
}

const AdventureWorld3DRenderer = dynamic(() => import('./AdventureWorld3DRenderer'), {
  ssr: false,
  loading: () => (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', color: '#fde047', fontSize: '0.95rem', fontWeight: 900 }}>
      🌍 טוען עולם 3D...
    </div>
  ),
});
import {
  ADVENTURE_EMOTES,
  ADVENTURE_RARITY_META,
  ADVENTURE_STAGES,
  ADVENTURE_UPGRADES,
  ADVENTURE_VEHICLES,
  ADVENTURE_WEAPONS,
  createAdventureWorldForStage,
  getRescueCountryMeta,
  getStageDef,
  getZoneNameAt,
  isBlockedByRiver,
  loadLastAdventureSession,
  saveLastAdventureSession,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type AdventureChest,
  type AdventureEmoteId,
  type AdventureEnemy,
  type AdventureFloatingText,
  type AdventureLandmark,
  type AdventureProjectile,
  type AdventureRescuePet,
  type AdventureAiPartner,
  type AdventureUpgradeId,
  type AdventureVehicleId,
  type AdventureWeaponId,
} from '@/utils/kidsAdventureEngine';
import {
  bake25dStaticWorldCanvas,
  drawInteractive25dBushes,
  drawSuperShockwave,
  resolve25dObstacleCollision,
  type SuperShockwave,
} from '@/utils/kidsAdventure25dRenderer';
import {
  computeLearningHypercharge,
  getHeroPowerProfile,
} from '@/utils/kidsHeroPowersEngine';
import { ARENA_HEROES, getArenaHeroById } from '@/utils/kidsArenaCatalog';
import {
  extractEnglishVocabWord,
  generateAdaptiveQuestionBatch,
  type KidsGradeBand,
  type KidsStudyQuestion,
  type KidsStudySubject,
} from '@/utils/kidsStudyEngine';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';
import type { KidsLayerProgress } from '@/services/calendarLayerService';
import {
  playBossKoExplosionSound,
  playDragonFireMatchSound,
  playHeroAttackSound,
  playMatchWrongSound,
  playTimerTickSound,
  playUfoAbductionSound,
  playUiTapSound,
  playVictoryFanfareSound,
  playXpCoinSound,
  unlockKidsAudio,
} from '@/utils/kidsSoundEngine';
import { speakEnglish, StudyPromptDisplay } from './StudyPromptDisplay';
import { SmartRuleHintBox } from './SmartRuleHintBox';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { CalendarKidsLiveLobbyModal } from './CalendarKidsLiveLobbyModal';
import { CalendarKidsPetEggsModal } from './CalendarKidsPetEggsModal';
import { CalendarKidsDailyQuestsModal } from './CalendarKidsDailyQuestsModal';
import { getCompanionPetById, pickCountryRescuePet } from '@/utils/kidsPetEggsEngine';
import {
  countClaimableDailyQuests,
  getItemUpgradeCost,
  getVehicleSpeedAtLevel,
  getWeaponDamageAtLevel,
  MAX_ITEM_LEVEL,
  normalizeDailyQuestsState,
  type KidsDailyQuestsState,
} from '@/utils/kidsDailyQuestsEngine';
import {
  healLivePvpPlayer,
  joinLiveAdventureRoom,
  leaveLiveAdventureRoom,
  LIVE_PVP_MAX_HP,
  resetLivePvpRematch,
  SAFE_QUICK_CHAT_PRESETS,
  sendLiveFreezeBubble,
  sendLivePvpHit,
  sendLiveQuickChat,
  subscribeLiveAdventureRoom,
  syncLivePlayerTransform,
  syncLiveRescuedPet,
  type LiveAdventureMode,
  type LiveAdventurePlayerState,
  type LiveAdventureRoom,
} from '@/services/kidsAdventureMultiplayerService';

interface CalendarKidsAdventureModalProps {
  myUid?: string;
  initialRoomCode?: string;
  initialStage?: number;
  initialEmoteId?: AdventureEmoteId;
  initialAiPartnerEnabled?: boolean;
  kidName?: string;
  initialHeroId?: string;
  ownedHeroIds?: string[];
  initialCoins?: number;
  initialAdventureProgress?: KidsLayerProgress['adventureProgress'];
  grade?: KidsGradeBand;
  subject?: KidsStudySubject;
  skillLevel?: number;
  focusUnitIds?: string[];
  customVocab?: KidsCustomVocabItem[];
  masteredWords?: string[];
  weakWords?: string[];
  /** Parent-configured target XP per completed stage (default 100) so HUD & Firestore save match 100%! */
  targetStageXp?: number;
  /** Active Supercharge boost multiplier (e.g. 2.5 when 15-min boost is active, else 1) */
  activeBoostMultiplier?: number;
  /** Learning-Curve Hypercharge inputs (Single Source of Truth from learningCurveEngine) */
  learningGrowthMult?: number;
  learningMasteryPct?: number;
  /** Called IMMEDIATELY on every Garage purchase / equip / stage unlock so items are NEVER lost! */
  onInstantSavePurchase?: (
    exactCoins: number,
    adventureProgress: NonNullable<KidsLayerProgress['adventureProgress']>
  ) => Promise<void>;
  onFinishAdventure: (result: {
    coinsEarned: number;
    exactCoinsAfterSession: number;
    xpEarned: number;
    chestsOpened: number;
    enemiesDefeated: number;
    bossDefeated: boolean;
    stageCompleted: number;
    correctWords: string[];
    wrongWords: string[];
    adventureProgress: NonNullable<KidsLayerProgress['adventureProgress']>;
  }) => Promise<void>;
  onBackToLobby?: () => void;
  onClose: () => void;
}

const MAX_AMMO = 6;
const MAX_FUEL = 100;

export const CalendarKidsAdventureModal: React.FC<CalendarKidsAdventureModalProps> = ({
  myUid,
  initialRoomCode,
  initialStage,
  initialEmoteId,
  initialAiPartnerEnabled,
  kidName = 'אלוף',
  initialHeroId = 'cyber_ninja',
  ownedHeroIds = ['cyber_ninja'],
  initialCoins = 25,
  initialAdventureProgress,
  grade = 'g5_6',
  subject = 'mix',
  skillLevel = 2,
  focusUnitIds,
  customVocab = [],
  masteredWords = [],
  weakWords = [],
  targetStageXp = 100,
  activeBoostMultiplier = 1,
  learningGrowthMult = 1.0,
  learningMasteryPct = 0,
  onInstantSavePurchase,
  onFinishAdventure,
  onBackToLobby,
  onClose,
}) => {
  const [activeHeroId, setActiveHeroId] = useState(initialHeroId);
  const heroDef = useMemo(() => getArenaHeroById(activeHeroId), [activeHeroId]);

  const [currentStage, setCurrentStage] = useState<number>(() =>
    Math.max(1, initialStage || initialAdventureProgress?.stage || 1)
  );
  const [maxUnlockedStage, setMaxUnlockedStage] = useState<number>(() =>
    Math.max(1, initialAdventureProgress?.stage || 1)
  );
  const stageDef = useMemo(() => getStageDef(currentStage), [currentStage]);
  const [activeEmoteId, setActiveEmoteId] = useState<AdventureEmoteId>(initialEmoteId || 'victory_dance');
  const danceUntilRef = useRef<number>(0);
  const [challengeTimeLeft, setChallengeTimeLeft] = useState<number | null>(() =>
    stageDef.timeLimitSeconds ?? null
  );
  const [challengeFailedReason, setChallengeFailedReason] = useState<string | null>(null);

  const [coins, setCoins] = useState(() => Math.max(0, Number(initialCoins ?? 25)));
  const [purchaseToast, setPurchaseToast] = useState<string>('');
  const [sessionCoinsEarned, setSessionCoinsEarned] = useState(0);
  const [sessionXpEarned, setSessionXpEarned] = useState(0);
  const [ammo, setAmmo] = useState(MAX_AMMO);
  const [fuel, setFuel] = useState(MAX_FUEL);
  const [hp, setHp] = useState(5);

  const [unlockedVehicles, setUnlockedVehicles] = useState<AdventureVehicleId[]>(() => {
    const saved = initialAdventureProgress?.unlockedVehicles as AdventureVehicleId[] | undefined;
    return saved && saved.length > 0 ? Array.from(new Set(['walk', ...saved])) : ['walk'];
  });
  const [activeVehicle, setActiveVehicle] = useState<AdventureVehicleId>(() =>
    (initialAdventureProgress?.activeVehicle as AdventureVehicleId) || 'walk'
  );
  const [unlockedWeapons, setUnlockedWeapons] = useState<AdventureWeaponId[]>(() => {
    const saved = initialAdventureProgress?.unlockedWeapons as AdventureWeaponId[] | undefined;
    return saved && saved.length > 0 ? Array.from(new Set(['bolt_blade', ...saved])) : ['bolt_blade'];
  });
  const [activeWeapon, setActiveWeapon] = useState<AdventureWeaponId>(() =>
    (initialAdventureProgress?.activeWeapon as AdventureWeaponId) || 'bolt_blade'
  );
  const [unlockedUpgrades, setUnlockedUpgrades] = useState<AdventureUpgradeId[]>(() =>
    (initialAdventureProgress?.unlockedUpgrades as AdventureUpgradeId[] | undefined) || []
  );
  const [ownedPetIds, setOwnedPetIds] = useState<string[]>(() =>
    Array.isArray(initialAdventureProgress?.ownedPetIds) ? initialAdventureProgress.ownedPetIds : []
  );
  const [equippedPetId, setEquippedPetId] = useState<string | null>(() =>
    initialAdventureProgress?.equippedPetId || null
  );
  const [rescuedPetCounts, setRescuedPetCounts] = useState<Record<string, number>>(() => ({
    ...(initialAdventureProgress?.rescuedPetCounts || {}),
  }));
  const [showPetEggs, setShowPetEggs] = useState(false);
  const petShieldReadyAtRef = useRef<number>(0);
  const petHealReadyAtRef = useRef<number>(0);
  const petTurboUntilRef = useRef<number>(0);
  const [petPowerReadyAt, setPetPowerReadyAt] = useState<number>(0);
  const [petPowerTick, setPetPowerTick] = useState<number>(0);
  const activePetDef = useMemo(() => getCompanionPetById(equippedPetId), [equippedPetId]);
  const [itemLevels, setItemLevels] = useState<Record<string, number>>(() =>
    initialAdventureProgress?.itemLevels ? { ...initialAdventureProgress.itemLevels } : {}
  );
  const [dailyQuests, setDailyQuests] = useState<KidsDailyQuestsState>(() =>
    normalizeDailyQuestsState(initialAdventureProgress?.dailyQuests)
  );
  const [showDailyQuests, setShowDailyQuests] = useState(false);
  const [showPauseMenu, setShowPauseMenu] = useState(false);
  const [use3dWorld, setUse3dWorld] = useState(true);
  const use3dWorldRef = useRef(true);
  use3dWorldRef.current = use3dWorld;
  const joyMoveRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const lastFacingRef = useRef<number>(Math.PI / 2);
  const aimStateRef = useRef<{ active: boolean; angle: number }>({ active: false, angle: 0 });
  const aimDragOriginRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const moveDragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const [moveKnob, setMoveKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [aimKnob, setAimKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const builtWallsRef = useRef<AdventureBuiltWall[]>([]);
  const fortressWallsRef = useRef<AdventureFortressWall[]>(
    createFortressWallsForStage(
      Math.max(1, initialStage || initialAdventureProgress?.stage || 1),
      getStageDef(initialStage || initialAdventureProgress?.stage || 1).portalX,
      getStageDef(initialStage || initialAdventureProgress?.stage || 1).portalY
    )
  );
  const activeTntRef = useRef<AdventureActiveTnt[]>([]);
  const enemyProjectilesRef = useRef<AdventureProjectile[]>([]);
  const respawnBeamUntilRef = useRef<number>(0);
  const jumpTriggerRef = useRef<number>(0);
  const ziplineProgressRef = useRef<number | null>(null);
  const ziplineStartMsRef = useRef<number>(0);
  const [ufoAbductionActive, setUfoAbductionActive] = useState<boolean>(false);
  const parkedVehiclesRef = useRef<{ jeep: { x: number; y: number }; heli: { x: number; y: number } }>({
    jeep: { x: 380, y: 510 },
    heli: { x: 640, y: 620 },
  });
  const [nearbyVehiclePrompt, setNearbyVehiclePrompt] = useState<'jeep' | 'heli' | null>(null);
  const lastLockedPetToastRef = useRef<number>(0);
  const [tntCount, setTntCount] = useState<number>(2);
  const [lives, setLives] = useState<number>(3);
  const livesRef = useRef<number>(3);
  livesRef.current = lives;
  const [isLandscapeView, setIsLandscapeView] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth > window.innerHeight
  );
  const [cameraZoomMode, setCameraZoomMode] = useState<'normal' | 'wide' | 'close'>('normal');
  const [bossHudState, setBossHudState] = useState<{ name: string; hp: number; maxHp: number } | null>(null);
  const [dropInPhase, setDropInPhase] = useState<'choosing' | 'gliding' | 'landed'>('choosing');
  const dropInRef = useRef<{ phase: 'choosing' | 'gliding' | 'landed'; progress: number }>({
    phase: 'choosing',
    progress: 0,
  });
  const [worldFlightBanner, setWorldFlightBanner] = useState<{ emoji: string; country: string; stage: number } | null>(null);
  const countryMeta = useMemo(() => getRescueCountryMeta(currentStage), [currentStage]);

  const startParachuteDrop = (targetWx: number, targetWy: number) => {
    if (dropInRef.current.phase !== 'choosing') return;
    unlockKidsAudio();
    playDragonFireMatchSound(3);
    // Avoid landing directly inside the river (x=775..845)
    const safeX = targetWx >= 760 && targetWx <= 860 ? 690 : Math.max(80, Math.min(WORLD_WIDTH - 80, targetWx));
    const safeY = Math.max(80, Math.min(WORLD_HEIGHT - 80, targetWy));
    playerRef.current.x = safeX;
    playerRef.current.y = safeY;
    playerRef.current.targetX = null;
    playerRef.current.targetY = null;
    playerRef.current.invulnUntil = Date.now() + 3200;
    dropInRef.current = { phase: 'gliding', progress: 0 };
    setDropInPhase('gliding');

    const startedAt = performance.now();
    const durationMs = 6400;
    let chutePopped = false;
    showHudFeedback('✈️ קפצת ממטוס החילוץ! כוון עם הג׳ויסטיק לאן לנחות!');
    const stepGlide = (now: number) => {
      const p = Math.min(1, (now - startedAt) / durationMs);
      dropInRef.current.progress = p;
      if (p >= 0.42 && !chutePopped) {
        chutePopped = true;
        playDragonFireMatchSound(4);
        showHudFeedback('🪂 המצנח נפתח! המשך לכוון אל נקודת הנחיתה!');
      }
      if (p < 1) {
        requestAnimationFrame(stepGlide);
      } else {
        dropInRef.current = { phase: 'landed', progress: 1 };
        setDropInPhase('landed');
        playVictoryFanfareSound();
        const meta = getRescueCountryMeta(stateRef.current.stageDef.stage);
        showHudFeedback(`🪂 נחתת ב-${meta.country}! ${meta.mission}`);
      }
    };
    requestAnimationFrame(stepGlide);
  };
  const [damageFlash, setDamageFlash] = useState<boolean>(false);
  const [coinFlyBurst, setCoinFlyBurst] = useState<number>(0);
  useKidsFullscreenGameMode(true);

  useEffect(() => {
    const onResizeOrient = () => {
      if (typeof window !== 'undefined') {
        setIsLandscapeView(window.innerWidth > window.innerHeight);
      }
    };
    window.addEventListener('resize', onResizeOrient);
    return () => window.removeEventListener('resize', onResizeOrient);
  }, []);

  const handleToggleOrientation = async () => {
    playUiTapSound();
    try {
      const ori = screen.orientation as ScreenOrientation & { lock?: (m: string) => Promise<void>; unlock?: () => void };
      if (isLandscapeView) {
        ori?.unlock?.();
        if (document.fullscreenElement) {
          await document.exitFullscreen?.();
        }
        try {
          await ori?.lock?.('portrait');
        } catch {}
        setIsLandscapeView(false);
        showHudFeedback('📱 חזרת לתצוגה אנכית (לאורך)');
      } else {
        await handleRequestLandscapeFullscreen();
        setIsLandscapeView(true);
        showHudFeedback('🖥️ עברת למסך מלא לרוחב');
      }
    } catch {
      showHudFeedback('📱 סובב את הטלפון למצב הרצוי');
    }
  };

  // Unlock orientation & exit fullscreen cleanly when leaving Adventure World
  useEffect(() => {
    return () => {
      try {
        (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
        if (document.fullscreenElement) {
          void document.exitFullscreen?.();
        }
      } catch {}
    };
  }, []);
  const claimableDailyQuestsCount = useMemo(() => countClaimableDailyQuests(dailyQuests), [dailyQuests]);

  const bumpDailyQuest = (questId: 'q_chests' | 'q_enemies' | 'q_pets', delta = 1) => {
    setDailyQuests((prev) => {
      const base = normalizeDailyQuestsState(prev);
      return {
        ...base,
        progress: {
          ...base.progress,
          [questId]: Number(base.progress[questId] || 0) + delta,
        },
      };
    });
  };

  const hasNitro = unlockedUpgrades.includes('nitro');
  const hasPlasmaBumper = unlockedUpgrades.includes('plasma_bumper');
  const hasDiamondShield = unlockedUpgrades.includes('diamond_shield');
  const hasFireShield = unlockedUpgrades.includes('fire_shield');
  const hasGalaxyShield = unlockedUpgrades.includes('galaxy_shield');
  const hasAutoTurret = unlockedUpgrades.includes('auto_turret');
  const hasMagnet = unlockedUpgrades.includes('magnet');
  const hasTripleShot = unlockedUpgrades.includes('triple_shot');
  const hasFloatingCrown = unlockedUpgrades.includes('floating_crown');
  const activeTrailType: 'lightning' | 'fire' | 'rainbow' | null = unlockedUpgrades.includes('trail_lightning')
    ? 'lightning'
    : unlockedUpgrades.includes('trail_fire')
      ? 'fire'
      : unlockedUpgrades.includes('trail_rainbow')
        ? 'rainbow'
        : null;

  const heroPower = useMemo(() => getHeroPowerProfile(activeHeroId), [activeHeroId]);
  const brainHypercharge = useMemo(
    () => computeLearningHypercharge(learningGrowthMult, learningMasteryPct),
    [learningGrowthMult, learningMasteryPct]
  );

  const maxShieldHits =
    (hasGalaxyShield
      ? 8
      : hasFireShield
        ? 6
        : hasDiamondShield
          ? 5
          : hasPlasmaBumper
            ? 3
            : 0) + heroPower.bonusShieldHits;

  const [shieldHitsLeft, setShieldHitsLeft] = useState(() => maxShieldHits);
  const [countdownVal, setCountdownVal] = useState<number | null>(null);
  const trailPointsRef = useRef<Array<{ x: number; y: number; hue: number }>>([]);
  const [keysCollected, setKeysCollected] = useState(0);
  const [rescuedPetIds, setRescuedPetIds] = useState<string[]>([]);
  const [aiPartnerEnabled, setAiPartnerEnabled] = useState<boolean>(false);
  const [quizStreak, setQuizStreak] = useState<number>(0);
  const [superModeUntil, setSuperModeUntil] = useState<number>(0);
  const [superCharge, setSuperCharge] = useState<number>(40); // Brawl Stars Ult meter (0..100)
  const [isStealthedInBush, setIsStealthedInBush] = useState<boolean>(false);
  const isStealthedRef = useRef<boolean>(false);
  const superShockwaveRef = useRef<SuperShockwave | null>(null);
  const enemiesFrozenUntilRef = useRef<number>(0);
  const [stageBossDefeated, setStageBossDefeated] = useState(false);
  const [stageClearBanner, setStageClearBanner] = useState<boolean>(false);
  const stageClearedRef = useRef<boolean>(false);

  const [zoneBanner, setZoneBanner] = useState<{ name: string; color: string }>({
    name: stageDef.title,
    color: '#4ade80',
  });
  const [chestsOpened, setChestsOpened] = useState(0);
  const [enemiesDefeated, setEnemiesDefeated] = useState(0);

  const [showGarage, setShowGarage] = useState(false);
  const [garageTab, setGarageTab] = useState<'vehicles' | 'upgrades' | 'weapons'>('upgrades');
  const [showSkins, setShowSkins] = useState(false);
  const [showLiveLobby, setShowLiveLobby] = useState(false);
  const [showQuickChat, setShowQuickChat] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [landscapeTipDismissed, setLandscapeTipDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const checkOrient = () => {
      setIsPortraitMobile(window.innerHeight > window.innerWidth && window.innerWidth < 768);
    };
    checkOrient();
    window.addEventListener('resize', checkOrient);
    window.addEventListener('orientationchange', checkOrient);
    return () => {
      window.removeEventListener('resize', checkOrient);
      window.removeEventListener('orientationchange', checkOrient);
    };
  }, []);

  const handleRequestLandscapeFullscreen = async () => {
    try {
      const el = document.documentElement as unknown as { requestFullscreen?: () => Promise<void> };
      // Android Chrome (including installed PWA) REQUIRES requestFullscreen() before screen.orientation.lock('landscape') works!
      if (el?.requestFullscreen && !document.fullscreenElement) {
        await el.requestFullscreen();
      }
      const scrOrient = (screen as unknown as { orientation?: { lock?: (m: string) => Promise<void> } })?.orientation;
      if (scrOrient?.lock) {
        await scrOrient.lock('landscape');
        setIsLandscapeView(true);
      }
    } catch {
      // iOS Safari requires physical rotation — user can still rotate freely
    }
  };
  const [liveRoomId, setLiveRoomId] = useState<string | null>(null);
  const [liveRoom, setLiveRoom] = useState<LiveAdventureRoom | null>(null);
  const [freezeCooldownUntil, setFreezeCooldownUntil] = useState<number>(0);
  const resolvedUidRef = useRef<string>(myUid || `kid_${Math.random().toString(36).slice(2, 9)}`);
  const liveRoomRef = useRef<LiveAdventureRoom | null>(null);
  liveRoomRef.current = liveRoom;
  const remoteSmoothPosRef = useRef<Record<string, { x: number; y: number }>>({});
  const myFrozenUntilRef = useRef<number>(0);
  const [activeQuizModal, setActiveQuizModal] = useState<{
    reason: 'recharge' | 'chest' | 'revive';
    chestId?: string;
    question: KidsStudyQuestion;
    coinBypassCost: number;
  } | null>(null);
  const [quizSelectedOpt, setQuizSelectedOpt] = useState<number | null>(null);
  const [showQuizHint, setShowQuizHint] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef(createAdventureWorldForStage(currentStage));
  const playerRef = useRef({
    x: worldRef.current.stageDef.spawnX,
    y: worldRef.current.stageDef.spawnY,
    targetX: null as number | null,
    targetY: null as number | null,
    invulnUntil: 0,
  });
  const aiPartnerRef = useRef<AdventureAiPartner>({
    enabled: true,
    name: 'CyberFox',
    heroId: 'dragon_knight',
    imageUrl: '/kids-arena/hero-dragon.jpg',
    x: worldRef.current.stageDef.spawnX - 55,
    y: worldRef.current.stageDef.spawnY + 30,
    bossDamage: 0,
    enemiesHit: 0,
  });
  const playerBossDamageRef = useRef<number>(0);
  const lastPvpHitSentRef = useRef<number>(0);
  const pvpRewardedRoundRef = useRef<number>(0);
  const projectilesRef = useRef<AdventureProjectile[]>([]);
  const floatsRef = useRef<AdventureFloatingText[]>([]);
  const keysRef = useRef<Set<string>>(new Set());
  const imagesRef = useRef<Record<string, HTMLImageElement>>({});
  const circleSpriteCacheRef = useRef<Record<string, HTMLCanvasElement>>({});

  /**
   * 60FPS Mobile Performance Engine:
   * Lazily fetches an image only when needed (instead of 16MB upfront!) and caches
   * a pre-clipped 72x72 circular offscreen canvas so 60fps drawImage NEVER runs
   * heavy ctx.clip() or 1024->52 downscaling on mobile CPU/GPU!
   */
  const getCircularSprite = (src?: string): HTMLCanvasElement | null => {
    if (!src) return null;
    const cached = circleSpriteCacheRef.current[src];
    if (cached) return cached;
    let img = imagesRef.current[src];
    if (!img) {
      img = new Image();
      img.decoding = 'async';
      img.src = src;
      imagesRef.current[src] = img;
      return null;
    }
    if (!img.complete || img.naturalWidth === 0) return null;
    const size = 72;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    if (!octx) return null;
    octx.beginPath();
    octx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    octx.clip();
    octx.drawImage(img, 0, 0, size, size);
    circleSpriteCacheRef.current[src] = off;
    return off;
  };

  // Reactive snapshot for 60fps Canvas loop
  const stateRef = useRef({
    ammo,
    fuel,
    coins,
    activeVehicle,
    activeWeapon,
    activeHeroId,
    hasNitro,
    hasPlasmaBumper,
    hasFireShield,
    hasGalaxyShield,
    hasAutoTurret,
    hasMagnet,
    hasTripleShot,
    hasFloatingCrown,
    activeTrailType,
    shieldHitsLeft,
    keysCollected,
    rescuedPetCount: rescuedPetIds.length,
    aiPartnerEnabled,
    superModeUntil,
    stageBossDefeated,
    stageDef,
    activePetDef,
    activeVehicleLevel: Math.max(1, Number(itemLevels[activeVehicle] || 1)),
    activeWeaponLevel: Math.max(1, Number(itemLevels[activeWeapon] || 1)),
    cameraZoomMode,
    paused: false,
  });
  stateRef.current = {
    ammo,
    fuel,
    coins,
    activeVehicle,
    activeWeapon,
    activeHeroId,
    hasNitro,
    hasPlasmaBumper,
    hasFireShield,
    hasGalaxyShield,
    hasAutoTurret,
    hasMagnet,
    hasTripleShot,
    hasFloatingCrown,
    activeTrailType,
    shieldHitsLeft,
    keysCollected,
    rescuedPetCount: rescuedPetIds.length,
    aiPartnerEnabled,
    superModeUntil,
    stageBossDefeated,
    stageDef,
    activePetDef,
    activeVehicleLevel: Math.max(1, Number(itemLevels[activeVehicle] || 1)),
    activeWeaponLevel: Math.max(1, Number(itemLevels[activeWeapon] || 1)),
    cameraZoomMode,
    paused: Boolean(
      activeQuizModal ||
        showGarage ||
        showSkins ||
        showPetEggs ||
        showDailyQuests ||
        showLiveLobby ||
        showPauseMenu ||
        stageClearBanner ||
        challengeFailedReason ||
        dropInPhase === 'choosing' ||
        Boolean(worldFlightBanner) ||
        countdownVal !== null
    ),
  };

  const startMissionCountdown = () => {
    setCountdownVal(3);
    playUiTapSound();
    window.setTimeout(() => {
      setCountdownVal(2);
      playUiTapSound();
    }, 520);
    window.setTimeout(() => {
      setCountdownVal(1);
      playUiTapSound();
    }, 1040);
    window.setTimeout(() => {
      setCountdownVal(null);
      playDragonFireMatchSound(3);
    }, 1560);
  };

  // Challenge Stage (Stage 5, 10, 15...) live countdown timer!
  useEffect(() => {
    if (!stageDef.timeLimitSeconds || stateRef.current.paused) return;
    const timer = window.setInterval(() => {
      if (stateRef.current.paused) return;
      setChallengeTimeLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          playMatchWrongSound();
          setChallengeTimeLeft(180);
          triggerUfoBeamRespawn('⏱️ נגמר הזמן! ענה על מילה מהמבחן וקבל עוד 3 דקות להציל את החיות!');
          return 180;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stageDef.timeLimitSeconds, stageClearBanner, challengeFailedReason, activeQuizModal, showGarage, showSkins, showLiveLobby]);

  // Auto-save live position & multiplayer room every 2.5s + on unmount so kids can ALWAYS resume where they left off!
  const lastSavedSession = useMemo(() => loadLastAdventureSession(), []);
  useEffect(() => {
    const persistNow = () => {
      const p = playerRef.current;
      saveLastAdventureSession({
        stage: currentStage,
        x: Math.round(p.x),
        y: Math.round(p.y),
        roomId: liveRoomId || null,
        roomMode: liveRoom?.mode || null,
      });
    };
    const timer = window.setInterval(persistNow, 2500);
    return () => {
      window.clearInterval(timer);
      persistNow();
    };
  }, [currentStage, liveRoomId, liveRoom?.mode]);

  // Auto-join Live Room when opened from a Roblox WhatsApp Invite Link (?adventureRoom=4821)!
  useEffect(() => {
    if (!initialRoomCode) return;
    let active = true;
    void joinLiveAdventureRoom({
      roomId: initialRoomCode,
      uid: resolvedUidRef.current,
      name: kidName,
      heroId: activeHeroId,
      spawnX: playerRef.current.x + 40,
      spawnY: playerRef.current.y + 20,
    }).then((res) => {
      if (!active) return;
      if (res.ok) {
        setLiveRoomId(res.room.roomId);
        if (res.room.stage !== currentStage) {
          loadStageWorld(res.room.stage);
        }
        setPurchaseToast(`🟢 הצטרפת לחדר חי #${res.room.roomId}!`);
        window.setTimeout(() => setPurchaseToast(''), 2600);
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoomCode]);

  // Award Live 1v1 PvP Victory / Participation bonus once per round!
  useEffect(() => {
    if (liveRoom?.mode !== 'pvp' || !liveRoom.pvpWinnerUid) return;
    const roundNum = liveRoom.pvpRound || 1;
    if (pvpRewardedRoundRef.current === roundNum) return;
    pvpRewardedRoundRef.current = roundNum;
    const iWon = liveRoom.pvpWinnerUid === resolvedUidRef.current;
    playVictoryFanfareSound();
    const rewardCoins = iWon ? 250 : 60;
    const rewardXp = iWon ? 35 : 10;
    setCoins((c) => c + rewardCoins);
    setSessionCoinsEarned((s) => s + rewardCoins);
    setSessionXpEarned((x) => x + rewardXp);
  }, [liveRoom?.mode, liveRoom?.pvpWinnerUid, liveRoom?.pvpRound]);

  // Subscribe to Firebase RTDB Live Room updates (players positions, rescued pets, freeze bubble)
  useEffect(() => {
    if (!liveRoomId) {
      liveRoomRef.current = null;
      setLiveRoom(null);
      return;
    }
    let lastUiSig = '';
    const unsub = subscribeLiveAdventureRoom(liveRoomId, (room) => {
      // Always update ref at 0ms cost for 60fps Canvas interpolation!
      liveRoomRef.current = room;
      if (!room) {
        if (lastUiSig !== 'null') {
          lastUiSig = 'null';
          setLiveRoom(null);
        }
        return;
      }
      // Only trigger React re-render when UI-visible room fields change (NOT on every 180ms x/y move!)
      const playersSig = room.players
        ? Object.values(room.players)
            .map((pl) => `${pl.uid}:${pl.pvpHp ?? ''}:${pl.rescuesCount}:${pl.name}`)
            .sort()
            .join('|')
        : '';
      const uiSig = `${room.roomId}|${room.mode}|${room.stage}|${room.pvpWinnerUid || ''}|${room.pvpRound || 1}|${playersSig}`;
      if (uiSig !== lastUiSig) {
        lastUiSig = uiSig;
        setLiveRoom(room);
      }
      const me = room.players?.[resolvedUidRef.current];
      if (me && me.frozenUntil && me.frozenUntil > myFrozenUntilRef.current) {
        myFrozenUntilRef.current = me.frozenUntil;
        addFloat(playerRef.current.x, playerRef.current.y - 40, '❄️ היריב הקפיא אותך ל־2 שניות!', '#38bdf8');
      }
      if (room.rescuedPetIds) {
        const remotePetIds = Object.keys(room.rescuedPetIds);
        let anyNew = false;
        for (const pet of worldRef.current.rescuePets) {
          if (remotePetIds.includes(pet.id) && !pet.rescued) {
            pet.rescued = true;
            pet.followX = pet.x;
            pet.followY = pet.y;
            anyNew = true;
          }
        }
        if (anyNew) {
          setRescuedPetIds((prev) => Array.from(new Set([...prev, ...remotePetIds])));
        }
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveRoomId]);

  // Throttled position sync (every 180ms -> ultra-low bandwidth, 60fps interpolated on receiver!)
  useEffect(() => {
    if (!liveRoomId) return;
    const timer = window.setInterval(() => {
      const p = playerRef.current;
      const st = stateRef.current;
      void syncLivePlayerTransform({
        roomId: liveRoomId,
        uid: resolvedUidRef.current,
        x: p.x,
        y: p.y,
        vehicle: st.activeVehicle,
        heroId: st.activeHeroId,
        rescuesCount: st.rescuedPetCount,
        bossDamage: playerBossDamageRef.current,
      });
    }, 180);
    return () => window.clearInterval(timer);
  }, [liveRoomId]);

  const correctWordsRef = useRef<Set<string>>(new Set());
  const wrongWordsRef = useRef<Set<string>>(new Set());
  const savedExitRef = useRef(false);

  const weaponDef = useMemo(
    () => ADVENTURE_WEAPONS.find((w) => w.id === activeWeapon) || ADVENTURE_WEAPONS[0],
    [activeWeapon]
  );

  const stagePets: AdventureRescuePet[] = worldRef.current.rescuePets;
  const mapPetsNeeded = stagePets.filter((pt) => pt.unlockMode === 'keys').length;
  const mapPetsRescued = stagePets.filter((pt) => pt.unlockMode === 'keys' && rescuedPetIds.includes(pt.id)).length;
  const portalUnlocked = keysCollected >= stageDef.keysRequired && stageBossDefeated && mapPetsRescued >= mapPetsNeeded;

  // Reset world cleanly when advancing to or picking a Stage
  const loadStageWorld = (nextStageNum: number, openStageHub = true) => {
    const nextWorld = createAdventureWorldForStage(nextStageNum);
    worldRef.current = nextWorld;
    fortressWallsRef.current = createFortressWallsForStage(
      nextStageNum,
      nextWorld.stageDef.portalX,
      nextWorld.stageDef.portalY
    );
    activeTntRef.current = [];
    builtWallsRef.current = [];
    parkedVehiclesRef.current = { jeep: { x: 380, y: 510 }, heli: { x: 640, y: 620 } };
    setNearbyVehiclePrompt(null);
    setTntCount((t) => Math.max(2, t));
    playerRef.current = {
      x: nextWorld.stageDef.spawnX,
      y: nextWorld.stageDef.spawnY,
      targetX: null,
      targetY: null,
      invulnUntil: 0,
    };
    aiPartnerRef.current = {
      ...aiPartnerRef.current,
      x: nextWorld.stageDef.spawnX - 55,
      y: nextWorld.stageDef.spawnY + 30,
      bossDamage: 0,
      enemiesHit: 0,
    };
    playerBossDamageRef.current = 0;
    projectilesRef.current = [];
    floatsRef.current = [];
    setCurrentStage(nextStageNum);
    setMaxUnlockedStage((prev) => Math.max(prev, nextStageNum));
    setKeysCollected(0);
    setRescuedPetIds([]);
    setStageBossDefeated(false);
    setStageClearBanner(false);
    stageClearedRef.current = false;
    setChallengeFailedReason(null);
    setChallengeTimeLeft(nextWorld.stageDef.timeLimitSeconds ?? null);
    setAmmo(MAX_AMMO);
    setFuel(MAX_FUEL);
    setHp(5);
    setLives(3);
    livesRef.current = 3;
    setShieldHitsLeft(maxShieldHits);
    dropInRef.current = { phase: 'choosing', progress: 0 };
    setDropInPhase('choosing');
    setZoneBanner({
      name: nextWorld.stageDef.title,
      color: nextWorld.stageDef.isChallengeStage ? '#f43f5e' : '#4ade80',
    });
  };

  // Preload ONLY the active hero + active stage bosses + AI partner (~4 images instead of 22!)
  useEffect(() => {
    const activeHeroUrl = getArenaHeroById(activeHeroId).imageUrl;
    const urls = [
      activeHeroUrl,
      '/kids-arena/hero-dragon.jpg',
      '/kids-adventure/vehicle-jeep.jpg',
      stageDef.bossImageUrl,
      '/kids-arena/boss-shadow.jpg',
    ];
    urls.forEach((src) => {
      if (!src || imagesRef.current[src]) return;
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      imagesRef.current[src] = img;
    });
  }, [activeHeroId, stageDef.bossImageUrl]);

  const toastTimerRef = useRef<number | null>(null);
  const showHudFeedback = (msg: string) => {
    setPurchaseToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setPurchaseToast(''), 2300);
  };

  const addFloat = (x: number, y: number, text: string, color = '#fde047') => {
    floatsRef.current.push({ id: Date.now() + Math.random(), x, y, text, color, life: 54 });
    // In 3D mode, mirror key loot/quest/explosion feedback onto the live HUD banner + trigger flying Gold Coin Trail!
    if (use3dWorldRef.current && /[🪙🗝️💣💥🧱👑🐾🏆🎁❤️🚙🚁]/.test(text)) {
      showHudFeedback(text);
    }
    if (text.includes('🪙') && text.includes('+')) {
      setCoinFlyBurst((n) => n + 1);
      playXpCoinSound(false);
    }
  };

  const triggerUfoBeamRespawn = (reasonText: string) => {
    const nowPerf = performance.now();
    if (respawnBeamUntilRef.current > nowPerf) return;
    respawnBeamUntilRef.current = nowPerf + 2100;
    const p = playerRef.current;
    p.invulnUntil = Date.now() + 4500;
    p.targetX = null;
    p.targetY = null;
    setUfoAbductionActive(true);
    playUfoAbductionSound();
    showHudFeedback(reasonText);
    window.setTimeout(() => {
      // After dramatic 2.1s Fortnite UFO Mothership abduction, open Study-to-Revive quiz!
      setUfoAbductionActive(false);
      const s = stateRef.current.stageDef;
      playerRef.current.x = s.spawnX;
      playerRef.current.y = s.spawnY;
      setQuizSelectedOpt(null);
      setShowQuizHint(false);
      setActiveQuizModal({
        reason: 'revive',
        question: pickFreshExamQuestion(),
        coinBypassCost: 25,
      });
    }, 2050);
  };

  const questionQueueRef = useRef<KidsStudyQuestion[]>([]);
  const askedPromptsRef = useRef<Set<string>>(new Set());

  const pickFreshExamQuestion = (): KidsStudyQuestion => {
    // Pull from rotating non-repeating queue prioritizing the child's upcoming dictation/exam words!
    const nextFromQueue = () => {
      while (questionQueueRef.current.length > 0) {
        const cand = questionQueueRef.current.shift()!;
        if (!askedPromptsRef.current.has(cand.prompt)) {
          askedPromptsRef.current.add(cand.prompt);
          return cand;
        }
      }
      return null;
    };

    const hit = nextFromQueue();
    if (hit) return hit;

    // ALWAYS strictly respect the parent's selected subject ('math' | 'english' | 'hebrew' | 'mix')!
    // Never silently override Math or Hebrew to English just because customVocab exists!
    const effectiveSubj: KidsStudySubject = subject;
    const batch = generateAdaptiveQuestionBatch(
      grade,
      effectiveSubj,
      skillLevel,
      12,
      focusUnitIds,
      weakWords,
      customVocab,
      undefined,
      masteredWords
    );
    // Filter out already-asked prompts; if we cycled through the entire exam list, reset cleanly for a fresh pass
    let unseen = batch.filter((q) => !askedPromptsRef.current.has(q.prompt));
    if (unseen.length === 0) {
      askedPromptsRef.current.clear();
      unseen = batch;
    }
    questionQueueRef.current = unseen.slice(1);
    const chosen = unseen[0] || batch[0];
    if (chosen) askedPromptsRef.current.add(chosen.prompt);
    return chosen;
  };

  const openRechargeModal = () => {
    if (stateRef.current.paused || activeQuizModal) return;
    unlockKidsAudio();
    playUiTapSound();
    setQuizSelectedOpt(null);
    setShowQuizHint(false);
    setActiveQuizModal({
      reason: 'recharge',
      question: pickFreshExamQuestion(),
      coinBypassCost: 15,
    });
  };

  const grantChestRewards = (chest: AdventureChest, multiplier = 1) => {
    if (chest.opened) return;
    chest.opened = true;
    const magnetMult = stateRef.current.hasMagnet ? 1.5 : 1;
    const petCoinMult = 1 + (stateRef.current.activePetDef?.coinBonus || 0);
    const cGain = Math.round(chest.rewardCoins * multiplier * magnetMult * petCoinMult);
    const aGain = Math.min(MAX_AMMO, chest.rewardAmmo);
    const fGain = chest.rewardFuel;

    playDragonFireMatchSound(3);
    setCoins((c) => c + cGain);
    setSessionCoinsEarned((s) => s + cGain);
    setSessionXpEarned((x) => x + (multiplier > 1 ? 15 : 10));
    setAmmo((a) => Math.min(MAX_AMMO, a + aGain));
    setFuel((f) => Math.min(MAX_FUEL, f + fGain));
    setChestsOpened((n) => n + 1);
    bumpDailyQuest('q_chests', 1);
    if (chest.hasStageKey) {
      setKeysCollected((k) => k + 1);
      addFloat(chest.x, chest.y - 34, `🗝️ מפתח זהב! +${cGain} 🪙`, '#fde047');
    } else {
      addFloat(chest.x, chest.y - 24, `+${cGain} 🪙  +${aGain} ⚡`, '#fde047');
    }
  };

  const fireProjectileVolley = (isAutoTurret = false, manualAngle?: number) => {
    const p = playerRef.current;
    const st = stateRef.current;
    const wDef = ADVENTURE_WEAPONS.find((w) => w.id === st.activeWeapon) || ADVENTURE_WEAPONS[0];
    const enemies = worldRef.current.enemies.filter((e) => !e.defeated);
    let targetX: number | null = null;
    let targetY: number | null = null;
    let bestDist = isAutoTurret ? 250 : wDef.range + 130;

    if (manualAngle === undefined) {
      // In Live 1v1 PvP mode, prioritize aiming at the live opponent!
      const activeLr = liveRoomRef.current;
      if (activeLr?.mode === 'pvp' && !activeLr.pvpWinnerUid && activeLr.players) {
        const opp = Object.values(activeLr.players).find((pl) => pl.uid !== resolvedUidRef.current);
        if (opp) {
          const oppPos = remoteSmoothPosRef.current[opp.uid] || { x: opp.x, y: opp.y };
          const dOpp = Math.hypot(oppPos.x - p.x, oppPos.y - p.y);
          if (dOpp < bestDist + 80) {
            bestDist = dOpp;
            targetX = oppPos.x;
            targetY = oppPos.y;
          }
        }
      }

      if (targetX === null) {
        for (const e of enemies) {
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < bestDist) {
            bestDist = d;
            targetX = e.x;
            targetY = e.y;
          }
        }
      }
    }
    if (isAutoTurret && targetX === null) return;

    const isSuperActive = Date.now() < st.superModeUntil;
    const baseAngle =
      manualAngle !== undefined
        ? manualAngle
        : targetX !== null && targetY !== null
          ? Math.atan2(targetY - p.y, targetX - p.x)
          : lastFacingRef.current;
    if (!isAutoTurret) {
      lastFacingRef.current = baseAngle;
    }
    const petPowerBonus = st.rescuedPetCount || 0;
    const hasPetTripleLaser = petPowerBonus >= 2;
    const angles = !isAutoTurret && (st.hasTripleShot || hasPetTripleLaser)
      ? [baseAngle - 0.24, baseAngle, baseAngle + 0.24]
      : !isAutoTurret && isSuperActive
        ? [baseAngle - 0.14, baseAngle + 0.14]
        : [baseAngle];
    const speed = isAutoTurret ? 12 : isSuperActive ? 13 : 11;

    const leveledDamage = getWeaponDamageAtLevel(wDef.damage, st.activeWeaponLevel);
    const boostedShotDamage = Math.max(
      1,
      Math.round((leveledDamage + heroPower.damageBonus + petPowerBonus + (isSuperActive ? 1 : 0)) * brainHypercharge.damageMult)
    );
    angles.forEach((ang, idx) => {
      projectilesRef.current.push({
        id: `pr_${Date.now()}_${idx}_${Math.random()}`,
        x: p.x,
        y: p.y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        color: isAutoTurret
          ? '#facc15'
          : brainHypercharge.active
            ? '#e879f9'
            : st.activeWeaponLevel >= MAX_ITEM_LEVEL
              ? '#f472b6'
              : isSuperActive
                ? '#fb923c'
                : wDef.color,
        damage: isAutoTurret ? Math.max(1, Math.floor(boostedShotDamage * 0.6)) : boostedShotDamage,
        life: 40,
      });
    });

    if (!isAutoTurret) {
      playHeroAttackSound(wDef.damage);
      setAmmo((a) => Math.max(0, a - 1));
    }
  };

  const handleFireWeapon = (manualAngle?: number) => {
    unlockKidsAudio();
    if (stateRef.current.paused) return;
    if (ammo <= 0) {
      openRechargeModal();
      return;
    }
    fireProjectileVolley(false, manualAngle);
  };

  // Fortnite / Roblox Grid-Aligned 4-Wall Square Fortress Builder (North -> East -> South -> West around Hero!)
  const handleBuildDefensiveWall = () => {
    unlockKidsAudio();
    if (stateRef.current.paused) return;
    const WALL_COST = 10;
    if (coins < WALL_COST) {
      playMatchWrongSound();
      showHudFeedback('🪙 צריך 10 מטבעות לבניית קיר מגן!');
      return;
    }
    const p = playerRef.current;
    // Exact axis-aligned square room around the player (radius 64px)
    const sides = [
      { dx: 0, dy: -64, angle: 0 }, // North wall (horizontal)
      { dx: 64, dy: 0, angle: Math.PI / 2 }, // East wall (vertical)
      { dx: 0, dy: 64, angle: 0 }, // South wall (horizontal)
      { dx: -64, dy: 0, angle: Math.PI / 2 }, // West wall (vertical)
    ];
    let chosen = sides[0];
    let wx = p.x;
    let wy = p.y - 64;
    for (const s of sides) {
      const cx = Math.max(40, Math.min(WORLD_WIDTH - 40, p.x + s.dx));
      const cy = Math.max(40, Math.min(WORLD_HEIGHT - 40, p.y + s.dy));
      const occupied = builtWallsRef.current.some((w) => Math.hypot(w.x - cx, w.y - cy) < 42);
      if (!occupied) {
        chosen = s;
        wx = cx;
        wy = cy;
        break;
      }
    }
    const nextWall: AdventureBuiltWall = {
      id: `wall_${Date.now()}_${Math.random()}`,
      x: wx,
      y: wy,
      angle: chosen.angle,
      hp: 8,
      expiresAt: Date.now() + 45000,
    };
    builtWallsRef.current = [...builtWallsRef.current.slice(-11), nextWall];
    setCoins((c) => Math.max(0, c - WALL_COST));
    playUiTapSound();
    showHudFeedback('🧱 קיר מבצר נבנה! (חוסם אויבים — אתה עובר חופשי)');
  };

  // Roblox Heist TNT Breaching Charge: blasts open Fortress Walls & damages guards!
  const handlePlantTnt = () => {
    unlockKidsAudio();
    if (stateRef.current.paused) return;
    if (tntCount <= 0) {
      playMatchWrongSound();
      showHudFeedback('💣 אין TNT! פתח תיבה או הבס שומר לקבל עוד!');
      return;
    }
    const p = playerRef.current;
    const ang = lastFacingRef.current;
    const tx = Math.max(40, Math.min(WORLD_WIDTH - 40, p.x + Math.cos(ang) * 58));
    const ty = Math.max(40, Math.min(WORLD_HEIGHT - 40, p.y + Math.sin(ang) * 58));
    const tntId = `tnt_${Date.now()}_${Math.random()}`;
    setTntCount((c) => Math.max(0, c - 1));
    activeTntRef.current = [...activeTntRef.current, { id: tntId, x: tx, y: ty, detonateAt: Date.now() + 1800 }];
    playTimerTickSound(true);
    showHudFeedback('💣 TNT הונח! תתרחק — פיצוץ בעוד 2 שניות!');

    window.setTimeout(() => {
      activeTntRef.current = activeTntRef.current.filter((item) => item.id !== tntId);
      playBossKoExplosionSound();
      // 1. Massive AoE Blast against ALL nearby enemies & bosses (-7 HP + knockback + rewards!)
      let hitEnemies = 0;
      for (const en of worldRef.current.enemies) {
        if (!en.defeated && Math.hypot(en.x - tx, en.y - ty) < 210) {
          en.hp = Math.max(0, en.hp - 7);
          en.hitFlashUntil = Date.now() + 260;
          hitEnemies += 1;
          if (en.hp <= 0) {
            en.defeated = true;
            setEnemiesDefeated((n) => n + 1);
            setCoins((c) => c + en.rewardCoins);
            setSessionCoinsEarned((s) => s + en.rewardCoins);
            setSessionXpEarned((x) => x + en.rewardXp);
            bumpDailyQuest('q_enemies', 1);
            if (en.isStageBoss) setStageBossDefeated(true);
          }
        }
      }
      // 2. Blast open nearby Treasure Chests automatically for instant loot!
      let blastedChests = 0;
      for (const ch of worldRef.current.chests) {
        if (!ch.opened && Math.hypot(ch.x - tx, ch.y - ty) < 185) {
          grantChestRewards(ch, 1);
          blastedChests += 1;
        }
      }
      // 3. Shatter nearby Rocks out of your path!
      const beforeRocks = worldRef.current.landmarks.length;
      worldRef.current.landmarks = worldRef.current.landmarks.filter(
        (lm) => !(lm.kind === 'rock' && Math.hypot(lm.x - tx, lm.y - ty) < 175)
      );
      const brokenRocks = beforeRocks - worldRef.current.landmarks.length;

      if (hitEnemies > 0 && blastedChests > 0) {
        showHudFeedback(`💥 בום TNT! פגעת ב-${hitEnemies} אויבים ופתחת ${blastedChests} תיבות!`);
      } else if (hitEnemies > 0) {
        showHudFeedback(`💥 בום TNT אדיר! פגעת ב-${hitEnemies} אויבים (-7 ❤️)!`);
      } else if (blastedChests > 0) {
        showHudFeedback(`💥 בום TNT! פוצצת ופתחת ${blastedChests} תיבות אוצר!`);
      } else if (brokenRocks > 0) {
        showHudFeedback(`💥 בום TNT! ריסקת ${brokenRocks} סלעים!`);
      } else {
        showHudFeedback('💥 בום TNT! הטל ליד מפלצות, בוסים או תיבות לפיצוץ ענק!');
      }
    }, 1800);
  };

  // ⚡ Brawl Stars SUPER Power-Up: scales with equipped Hero Power + Learning-Curve Hypercharge!
  const handleTriggerSuperPower = () => {
    unlockKidsAudio();
    if (stateRef.current.paused || superCharge < 100) return;
    const p = playerRef.current;
    const effDamage = Math.round(heroPower.superDamage * brainHypercharge.damageMult);
    const effRadius = heroPower.superRadius;
    const effFreezeMs = heroPower.superFreezeMs;

    setSuperCharge(0);
    setSuperModeUntil(Date.now() + 5000);
    p.invulnUntil = Math.max(p.invulnUntil, Date.now() + 3500);
    enemiesFrozenUntilRef.current = Date.now() + effFreezeMs;
    superShockwaveRef.current = { x: p.x, y: p.y, radius: 18, maxRadius: effRadius, alpha: 1 };
    playDragonFireMatchSound(4);
    addFloat(
      p.x,
      p.y - 46,
      `${heroPower.passiveIcon} ${heroPower.passiveTitle}! SUPER (-${effDamage})`,
      brainHypercharge.active ? '#e879f9' : '#fde047'
    );

    let hitCount = 0;
    for (const e of worldRef.current.enemies) {
      if (e.defeated) continue;
      if (Math.hypot(e.x - p.x, e.y - p.y) <= effRadius) {
        hitCount += 1;
        e.hp -= effDamage;
        if (e.isStageBoss) playerBossDamageRef.current += effDamage;
        e.hitFlashUntil = Date.now() + 350;
        addFloat(e.x, e.y - 26, `-${effDamage} ⚡❄️`, '#38bdf8');
        if (e.hp <= 0) {
          e.defeated = true;
          playVictoryFanfareSound();
          const cGain = Math.round(e.rewardCoins * heroPower.coinBonusMult * (stateRef.current.hasMagnet ? 1.5 : 1));
          setCoins((c) => c + cGain);
          setSessionCoinsEarned((s) => s + cGain);
          setSessionXpEarned((x) => x + e.rewardXp);
          setEnemiesDefeated((n) => n + 1);
          bumpDailyQuest('q_enemies', 1);
          if (e.isStageBoss) {
            setStageBossDefeated(true);
            addFloat(e.x, e.y - 42, `👑 הבסת את ${e.name}! שער הניצחון נפתח!`, '#fde047');
          }
        }
      }
    }
    if (hitCount === 0) {
      addFloat(p.x, p.y - 26, '⚡ טורבו + חסינות ל-5 שניות!', '#38bdf8');
    }
  };

  const handleInteractNearestChest = () => {
    if (stateRef.current.paused || activeQuizModal) return;
    unlockKidsAudio();
    const p = playerRef.current;
    const reach = hasMagnet ? 120 : 85;
    const openableChests = worldRef.current.chests.filter((ch) => !ch.opened);
    if (openableChests.length === 0) {
      showHudFeedback('✅ פתחת כבר את כל התיבות בשלב הזה!');
      return;
    }
    const nearby = openableChests.find((ch) => Math.hypot(ch.x - p.x, ch.y - p.y) < reach);
    if (!nearby) {
      // Smart Auto-Guide: steer Hero directly toward the closest unopened chest so the button ALWAYS works!
      let closest = openableChests[0];
      let bestDist = Math.hypot(closest.x - p.x, closest.y - p.y);
      for (let i = 1; i < openableChests.length; i++) {
        const d = Math.hypot(openableChests[i].x - p.x, openableChests[i].y - p.y);
        if (d < bestDist) {
          bestDist = d;
          closest = openableChests[i];
        }
      }
      p.targetX = closest.x;
      p.targetY = closest.y;
      playUiTapSound();
      showHudFeedback('🧭 מנווט אוטומטית לתיבה הקרובה! התקרב כדי לפתוח');
      return;
    }
    if (!nearby.requiresQuizKey) {
      grantChestRewards(nearby, 1);
      return;
    }
    setQuizSelectedOpt(null);
    setShowQuizHint(false);
    setActiveQuizModal({
      reason: 'chest',
      chestId: nearby.id,
      question: pickFreshExamQuestion(),
      coinBypassCost: Math.max(10, nearby.coinCostToOpen),
    });
  };

  // Keyboard support
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      keysRef.current.add(e.key.toLowerCase());
      if (e.key === ' ') {
        e.preventDefault();
        handleFireWeapon();
      }
    };
    const onUp = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ammo, activeWeapon, hasTripleShot]);

  // Crisp responsive canvas sizing (matches real mobile portrait/landscape viewport with zero 2.3x cover-zoom blur!)
  useEffect(() => {
    const syncCanvasSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const nextW = Math.max(320, Math.round(rect.width));
      const nextH = Math.max(320, Math.round(rect.height));
      if (canvas.width !== nextW) canvas.width = nextW;
      if (canvas.height !== nextH) canvas.height = nextH;
    };
    syncCanvasSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCanvasSize) : null;
    if (ro && canvasRef.current) ro.observe(canvasRef.current);
    window.addEventListener('resize', syncCanvasSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncCanvasSize);
    };
  }, []);

  // 60FPS 2.5D/3D Adventure Game Loop (True Delta-Time scaled for zero lag on 30Hz/60Hz/120Hz phones!)
  useEffect(() => {
    let rafId = 0;
    let tick = 0;
    let lastLoopNow = performance.now();

    const loop = (nowTs: number = performance.now()) => {
      tick++;
      const dtMs = Math.max(4, Math.min(50, nowTs - lastLoopNow));
      lastLoopNow = nowTs;
      const dtScale = dtMs / 16.67;
      const canvas = canvasRef.current;
      const ctx = !use3dWorldRef.current ? canvas?.getContext('2d') : null;
      if (use3dWorldRef.current || (canvas && ctx)) {
        const vw = canvas ? canvas.width : 640;
        const vh = canvas ? canvas.height : 440;
        const p = playerRef.current;
        const st = stateRef.current;
        const sDef = st.stageDef;
        const vDef = ADVENTURE_VEHICLES.find((v) => v.id === st.activeVehicle) || ADVENTURE_VEHICLES[0];
        const allMapPets = worldRef.current.rescuePets.filter((pt) => pt.unlockMode === 'keys');
        const allMapPetsRescued = allMapPets.every((pt) => pt.rescued);
        const isPortalOpen = st.keysCollected >= sDef.keysRequired && st.stageBossDefeated && allMapPetsRescued;

        if (!st.paused) {
          // 1. Movement (Keys or Tap-Target)
          let dx = 0;
          let dy = 0;
          const keys = keysRef.current;
          if (keys.has('arrowleft') || keys.has('a')) dx -= 1;
          if (keys.has('arrowright') || keys.has('d')) dx += 1;
          if (keys.has('arrowup') || keys.has('w')) dy -= 1;
          if (keys.has('arrowdown') || keys.has('s')) dy += 1;

          // Left-Thumb Brawl Stars Movement Joystick (overrides tap-to-walk cleanly when touched!)
          if (joyMoveRef.current.dx !== 0 || joyMoveRef.current.dy !== 0) {
            dx = joyMoveRef.current.dx;
            dy = joyMoveRef.current.dy;
            p.targetX = null;
            p.targetY = null;
          }

          if (dx === 0 && dy === 0 && p.targetX !== null && p.targetY !== null) {
            const tx = p.targetX - p.x;
            const ty = p.targetY - p.y;
            const dist = Math.hypot(tx, ty);
            if (dist > 8) {
              dx = tx / dist;
              dy = ty / dist;
            } else {
              p.targetX = null;
              p.targetY = null;
            }
          }

          if (dx !== 0 || dy !== 0) {
            lastFacingRef.current = Math.atan2(dy, dx);
            const len = Math.hypot(dx, dy) || 1;
            const usingFuelVehicle = st.activeVehicle !== 'walk' && st.fuel > 0;
            const nitroMult = st.hasNitro && usingFuelVehicle ? 1.35 : 1;
            const petTurboBonus = Date.now() < petTurboUntilRef.current ? 0.65 : 0;
            const activeMutSpeed = st.activePetDef
              ? getPetMutationById(loadLocalPetEvolutionState().mutationsByPetId[st.activePetDef.id]?.mutationId)?.extraSpeedBonus || 0
              : 0;
            const petSpeedMult = 1 + (st.activePetDef?.speedBonus || 0) + activeMutSpeed + petTurboBonus;
            const freezeMult = Date.now() < myFrozenUntilRef.current ? 0.35 : 1;
            const leveledVehicleSpeed = getVehicleSpeedAtLevel(vDef.speedMultiplier, st.activeVehicleLevel);
            const speed =
              5.1 *
              dtScale *
              (usingFuelVehicle ? leveledVehicleSpeed : 1) *
              heroPower.speedMult *
              nitroMult *
              petSpeedMult *
              freezeMult;
            const nextX = Math.max(40, Math.min(WORLD_WIDTH - 40, p.x + (dx / len) * speed));
            const nextY = Math.max(40, Math.min(WORLD_HEIGHT - 40, p.y + (dy / len) * speed));

            const canFly =
              (vDef.canFlyOverWater && st.fuel > 0) ||
              (st.activeVehicle === 'jeep' && getRescueCountryMeta(st.stageDef.stage).isWaterWorld);
            if (!isBlockedByRiver(nextX, nextY, canFly)) {
              const slid = resolve25dObstacleCollision(nextX, nextY, 18, worldRef.current.landmarks);
              const clampedX = Math.max(40, Math.min(WORLD_WIDTH - 40, slid.x));
              const clampedY = Math.max(40, Math.min(WORLD_HEIGHT - 40, slid.y));
              // Real Solid 3D Collision against Houses, Castles, Rocks, Player-Built Walls & Fortress Walls!
              const blockedSolid = isPointBlockedBySolidWall(
                clampedX,
                clampedY,
                16,
                fortressWallsRef.current,
                builtWallsRef.current,
                worldRef.current.landmarks
              );
              if (!blockedSolid) {
                p.x = clampedX;
                p.y = clampedY;
              } else {
                // Smooth wall-sliding: try sliding along X-only or Y-only so player never gets stuck!
                if (
                  !isPointBlockedBySolidWall(
                    clampedX,
                    p.y,
                    16,
                    fortressWallsRef.current,
                    builtWallsRef.current,
                    worldRef.current.landmarks
                  )
                ) {
                  p.x = clampedX;
                } else if (
                  !isPointBlockedBySolidWall(
                    p.x,
                    clampedY,
                    16,
                    fortressWallsRef.current,
                    builtWallsRef.current,
                    worldRef.current.landmarks
                  )
                ) {
                  p.y = clampedY;
                }
              }
              if (st.activeTrailType && tick % 3 === 0) {
                trailPointsRef.current.push({ x: p.x, y: p.y + 8, hue: (tick * 7) % 360 });
                if (trailPointsRef.current.length > 22) trailPointsRef.current.shift();
              }
            }
            if (usingFuelVehicle && tick % 180 === 0) {
              setFuel((f) => Math.max(0, f - 6));
            }
            if (tick % 20 === 0) {
              const z = getZoneNameAt(p.x, p.y);
              setZoneBanner((prev) => (prev.name === z.name ? prev : z));
              // Update Dramatic Top-of-Screen Boss Health Bar whenever fighting or approaching Stage Boss!
              const activeBoss = worldRef.current.enemies.find((e) => e.isStageBoss && !e.defeated);
              if (activeBoss && (activeBoss.hp < activeBoss.maxHp || Math.hypot(activeBoss.x - p.x, activeBoss.y - p.y) < 420)) {
                setBossHudState((prev) =>
                  prev && prev.hp === activeBoss.hp && prev.maxHp === activeBoss.maxHp && prev.name === activeBoss.name
                    ? prev
                    : { name: activeBoss.name, hp: activeBoss.hp, maxHp: activeBoss.maxHp }
                );
              } else {
                setBossHudState((prev) => (prev === null ? prev : null));
              }
            }
            // Fortnite-style Vehicle Proximity Prompt (Enter Jeep / Helicopter via dedicated button — never forced!)
            if (tick % 8 === 0) {
              if (st.activeVehicle === 'walk') {
                const dJeep = Math.hypot(p.x - parkedVehiclesRef.current.jeep.x, p.y - parkedVehiclesRef.current.jeep.y);
                const dHeli = Math.hypot(p.x - parkedVehiclesRef.current.heli.x, p.y - parkedVehiclesRef.current.heli.y);
                const nextPrompt: 'jeep' | 'heli' | null =
                  dJeep < 78 ? 'jeep' : dHeli < 78 ? 'heli' : null;
                setNearbyVehiclePrompt((prev) => (prev === nextPrompt ? prev : nextPrompt));
              } else {
                setNearbyVehiclePrompt((prev) => (prev === null ? prev : null));
              }
            }

            // Floor 1 Neon Sky-Slide: super-fun fast glide back down to the ground!
            if (p.x >= 278 && p.x <= 442 && Math.abs(p.y - 250) < 34) {
              p.x = Math.min(458, p.x + 4.8);
              if (p.x >= 450 && Date.now() > p.invulnUntil) {
                p.invulnUntil = Date.now() + 1200;
                playUiTapSound();
                showHudFeedback('🛝 וואו! גלישה אדירה! טפס לקומה 3 כדי לעבור לעולם חדש!');
              }
            }
            // Floor 3 Cloud Summit (x=96, y=430): Grab the Sky Zipline (אומגה!) across the sky into a New World with new animals to rescue!
            if (ziplineProgressRef.current !== null) {
              const elapsed = Date.now() - ziplineStartMsRef.current;
              const prog = Math.min(1, elapsed / 1650);
              ziplineProgressRef.current = prog;
              if (prog >= 1) {
                ziplineProgressRef.current = null;
                const nextBiomeStage = (st.stageDef.stage % 5) + 1;
                const nextMeta = getRescueCountryMeta(nextBiomeStage);
                playVictoryFanfareSound();
                setCoins((c) => c + 75);
                setSessionCoinsEarned((s) => s + 75);
                setCoinFlyBurst((n) => n + 1);
                setTntCount((t) => Math.min(5, t + 1));
                setWorldFlightBanner({ emoji: nextMeta.emoji, country: nextMeta.country, stage: nextBiomeStage });
                window.setTimeout(() => {
                  setWorldFlightBanner(null);
                  loadStageWorld(nextBiomeStage, false);
                }, 1150);
              }
            } else if (Math.hypot(p.x - 96, p.y - 94) < 46 && Date.now() > p.invulnUntil) {
              p.invulnUntil = Date.now() + 3000;
              p.targetX = null;
              p.targetY = null;
              ziplineStartMsRef.current = Date.now();
              ziplineProgressRef.current = 0;
              playDragonFireMatchSound(4);
              showHudFeedback('🪝 וואו!! גולש באומגה בשמיים אל שער העולם החדש!');
            }
          }

          // 2. Auto-Turret Vehicle Upgrade: fires automatically at nearby enemies while driving/flying!
          if (st.hasAutoTurret && st.activeVehicle !== 'walk' && st.fuel > 0 && tick % 75 === 0) {
            fireProjectileVolley(true);
          }

          // 2b. Equipped Companion Pet Auto-Attack Bolt!
          if (st.activePetDef && st.activePetDef.autoAttackDamage > 0 && tick % 88 === 0) {
            let nearest: AdventureEnemy | null = null;
            let bestDist = 360;
            for (const en of worldRef.current.enemies) {
              if (en.defeated) continue;
              const d = Math.hypot(en.x - p.x, en.y - p.y);
              if (d < bestDist) {
                bestDist = d;
                nearest = en;
              }
            }
            if (nearest) {
              const ang = Math.atan2(nearest.y - p.y, nearest.x - p.x);
              projectilesRef.current.push({
                id: `pet_bolt_${Date.now()}_${Math.random()}`,
                x: p.x + 28,
                y: p.y - 18,
                vx: Math.cos(ang) * 9.2,
                vy: Math.sin(ang) * 9.2,
                color: st.activePetDef.auraColor,
                damage: st.activePetDef.autoAttackDamage,
                life: 44,
              });
            }
          }

          // 2c. Companion Pet Passive Heal Aura (heal_aura / cosmic_nova) regenerates +1 HP every 22s!
          if (
            st.activePetDef &&
            (st.activePetDef.superpowerType === 'heal_aura' || st.activePetDef.superpowerType === 'cosmic_nova') &&
            Date.now() >= petHealReadyAtRef.current
          ) {
            petHealReadyAtRef.current = Date.now() + 22000;
            setHp((curHp) => {
              if (curHp >= 5) return curHp;
              addFloat(p.x, p.y - 38, `💚 ${st.activePetDef?.name} ריפא אותך! +1 ❤️`, '#4ade80');
              return Math.min(5, curHp + 1);
            });
          }

          // 3. Auto-open ALL chests (common AND quiz chests!) as soon as Hero walks onto them!
          const petHasMagnet =
            st.activePetDef?.superpowerType === 'coin_magnet' ||
            st.activePetDef?.superpowerType === 'treasure_radar' ||
            st.activePetDef?.superpowerType === 'cosmic_nova';
          const autoChestRadius = st.hasMagnet || petHasMagnet ? 114 : 54;
          for (const ch of worldRef.current.chests) {
            if (!ch.opened && Math.hypot(ch.x - p.x, ch.y - p.y) < autoChestRadius) {
              if (!ch.requiresQuizKey) {
                grantChestRewards(ch, 1);
              } else if (Date.now() - lastLockedPetToastRef.current > 2600) {
                lastLockedPetToastRef.current = Date.now();
                setQuizSelectedOpt(null);
                setShowQuizHint(false);
                setActiveQuizModal({
                  reason: 'chest',
                  chestId: ch.id,
                  question: pickFreshExamQuestion(),
                  coinBypassCost: Math.max(10, ch.coinCostToOpen),
                });
                break;
              }
            }
          }

          // 3b. Multi-Rescue Pet Cages (Keys + Boss Pet + Clear Feedback when still locked!)
          for (const pet of worldRef.current.rescuePets) {
            if (pet.rescued) continue;
            const distPet = Math.hypot(pet.x - p.x, pet.y - p.y);
            if (distPet >= 66) continue;

            const canUnlock =
              pet.unlockMode === 'keys'
                ? st.keysCollected >= pet.keysNeeded
                : st.stageBossDefeated;

            if (canUnlock) {
              pet.rescued = true;
              pet.followX = pet.x;
              pet.followY = pet.y;
              playDragonFireMatchSound(4);
              setCoins((c) => c + 25);
              setSessionCoinsEarned((s) => s + 25);
              setSessionXpEarned((x) => x + 16);
              const rescuedSlotIdx = worldRef.current.rescuePets.filter((rp) => rp.rescued).length - 1;
              const albumPet = pickCountryRescuePet(st.stageDef.stage, rescuedSlotIdx);
              setRescuedPetCounts((prev) => ({
                ...prev,
                [albumPet.id]: (prev[albumPet.id] || 0) + 1,
              }));
              speakEnglish(albumPet.englishName);
              setRescuedPetIds((prev) => (prev.includes(pet.id) ? prev : [...prev, pet.id]));
              bumpDailyQuest('q_pets', 1);
              if (liveRoomRef.current?.roomId) {
                void syncLiveRescuedPet(liveRoomRef.current.roomId, pet.id, resolvedUidRef.current);
              }
              addFloat(
                pet.x,
                pet.y - 34,
                `🎉 ${albumPet.emoji} ${albumPet.name} (${albumPet.englishName}) שוגר לאלבום!`,
                '#4ade80'
              );
              showHudFeedback(`🌍 הצלת את ${albumPet.name} (${albumPet.englishName})! נוסף לאלבום העולמי`);
            } else if (Date.now() - lastLockedPetToastRef.current > 2400) {
              lastLockedPetToastRef.current = Date.now();
              if (pet.unlockMode === 'keys') {
                showHudFeedback(
                  `🗝️ צריך ${pet.keysNeeded} מפתחות מתיבות זהב כדי לשחרר את ${pet.name} (יש לך ${st.keysCollected})`
                );
              } else {
                showHudFeedback(`👑 הבס את ${st.stageDef.bossName} כדי לשחרר את ${pet.name}!`);
              }
            }
          }

          // 3c. Roblox Pet Follow Train! Every rescued pet zooms cleanly behind the hero's facing direction (even in Jeep/Heli!)
          const rescuedList = worldRef.current.rescuePets.filter((pt) => pt.rescued);
          const backCos = -Math.cos(lastFacingRef.current);
          const backSin = -Math.sin(lastFacingRef.current);
          rescuedList.forEach((pet, idx) => {
            const spacing = 56 + idx * 36;
            const targetFx = p.x + backCos * spacing;
            const targetFy = p.y + backSin * spacing;
            pet.followX += (targetFx - pet.followX) * 0.2;
            pet.followY += (targetFy - pet.followY) * 0.2;
          });

          // 3d. Smart AI Partner (CyberFox): flies alongside hero & shoots nearby enemies!
          if (st.aiPartnerEnabled) {
            const ai = aiPartnerRef.current;
            const desiredAiX = p.x + 56;
            const desiredAiY = p.y - 38 + Math.sin(tick * 0.08) * 10;
            ai.x += (desiredAiX - ai.x) * 0.09;
            ai.y += (desiredAiY - ai.y) * 0.09;
            if (tick % 88 === 0) {
              const targetEnemy = worldRef.current.enemies.find(
                (en) => !en.defeated && Math.hypot(en.x - ai.x, en.y - ai.y) < 290
              );
              if (targetEnemy) {
                const ang = Math.atan2(targetEnemy.y - ai.y, targetEnemy.x - ai.x);
                projectilesRef.current.push({
                  id: `ai_pr_${Date.now()}_${Math.random()}`,
                  x: ai.x,
                  y: ai.y,
                  vx: Math.cos(ang) * 11,
                  vy: Math.sin(ang) * 11,
                  color: '#c084fc',
                  damage: 1,
                  life: 36,
                });
                ai.enemiesHit += 1;
                if (targetEnemy.isStageBoss) ai.bossDamage += 1;
              }
            }
          }

          // 4. Victory Portal check (Guarded by stageClearedRef so it can NEVER double-trigger and inflate XP!)
          if (!stageClearedRef.current && isPortalOpen && Math.hypot(sDef.portalX - p.x, sDef.portalY - p.y) < 48) {
            stageClearedRef.current = true;
            const bossPet = worldRef.current.rescuePets.find((pt) => pt.unlockMode === 'boss');
            if (bossPet && !bossPet.rescued) {
              bossPet.rescued = true;
              setRescuedPetIds((prev) => (prev.includes(bossPet.id) ? prev : [...prev, bossPet.id]));
            }
            playVictoryFanfareSound();
            const stageBonusCoins = Math.max(180, sDef.rewardCoins * 2);
            setCoins((c) => c + stageBonusCoins);
            setSessionCoinsEarned((s) => s + stageBonusCoins);
            setSessionXpEarned((x) => x + Math.max(35, sDef.rewardXp * 2));
            setStageClearBanner(true);
          }

          // 5. Projectiles & Enemy Damage
          const nextProjs: AdventureProjectile[] = [];
          for (const pr of projectilesRef.current) {
            pr.x += pr.vx;
            pr.y += pr.vy;
            pr.life -= 1;
            let hit = false;

            // Live 1v1 PvP hit detection against connected opponent!
            const lrNow = liveRoomRef.current;
            if (lrNow?.mode === 'pvp' && !lrNow.pvpWinnerUid && lrNow.players && !pr.id.startsWith('ai_pr_')) {
              const opp = Object.values(lrNow.players).find((pl) => pl.uid !== resolvedUidRef.current);
              if (opp) {
                const oppPos = remoteSmoothPosRef.current[opp.uid] || { x: opp.x, y: opp.y };
                if (Math.hypot(oppPos.x - pr.x, oppPos.y - pr.y) < 34) {
                  hit = true;
                  const nowMs = Date.now();
                  if (nowMs - lastPvpHitSentRef.current >= 360) {
                    lastPvpHitSentRef.current = nowMs;
                    const pvpDmg = Math.max(1, Math.min(2, Math.round(pr.damage >= 4 ? 2 : 1)));
                    const curOppHp = typeof opp.pvpHp === 'number' ? opp.pvpHp : LIVE_PVP_MAX_HP;
                    playHeroAttackSound(pvpDmg);
                    addFloat(oppPos.x, oppPos.y - 28, `-${pvpDmg} ⚡ פגיעה!`, '#f43f5e');
                    void sendLivePvpHit({
                      roomId: lrNow.roomId,
                      targetUid: opp.uid,
                      attackerUid: resolvedUidRef.current,
                      currentTargetHp: curOppHp,
                      damage: pvpDmg,
                    });
                  }
                }
              }
            }

            if (!hit) {
            for (const e of worldRef.current.enemies) {
              if (e.defeated) continue;
              if (Math.hypot(e.x - pr.x, e.y - pr.y) < e.radius + 11) {
                hit = true;
                e.hp -= pr.damage;
                if (e.isStageBoss && !pr.id.startsWith('ai_pr_')) {
                  playerBossDamageRef.current += pr.damage;
                }
                e.hitFlashUntil = Date.now() + 180;
                addFloat(e.x, e.y - 22, `-${pr.damage} 💥`, '#fb923c');
                if (!pr.id.startsWith('ai_pr_')) {
                  const chargeDelta = Math.round(18 * heroPower.superChargeMult * brainHypercharge.superChargeMult);
                  setSuperCharge((sc) => Math.min(100, sc + chargeDelta));
                }
                if (e.hp <= 0) {
                  e.defeated = true;
                  const killCharge = Math.round(25 * heroPower.superChargeMult * brainHypercharge.superChargeMult);
                  setSuperCharge((sc) => Math.min(100, sc + killCharge));
                  playVictoryFanfareSound();
                  const cGain = Math.round(e.rewardCoins * (st.hasMagnet ? 1.5 : 1));
                  setCoins((c) => c + cGain);
                  setSessionCoinsEarned((s) => s + cGain);
                  setSessionXpEarned((x) => x + e.rewardXp);
                  setEnemiesDefeated((n) => n + 1);
                  setTntCount((t) => Math.min(5, t + 1));
                  bumpDailyQuest('q_enemies', 1);
                  if (e.isStageBoss) {
                    setStageBossDefeated(true);
                    addFloat(e.x, e.y - 40, `👑 הבסת את ${e.name}! שער הניצחון נפתח!`, '#fde047');
                  } else {
                    addFloat(e.x, e.y - 34, `🏆 +${cGain} 🪙 +${e.rewardXp} ⭐`, '#4ade80');
                  }
                }
                break;
              }
            }
            }
            if (!hit && pr.life > 0) nextProjs.push(pr);
          }
          projectilesRef.current = nextProjs;

          // 6. Enemy patrol / chase + Stealth Bush hiding + Super Freeze + Player-Built 3D Walls Collision!
          const nowWallMs = Date.now();
          if (builtWallsRef.current.length > 0) {
            builtWallsRef.current = builtWallsRef.current.filter((w) => w.expiresAt > nowWallMs && w.hp > 0);
          }
          const enemiesFrozen = nowWallMs < enemiesFrozenUntilRef.current || dropInRef.current.phase !== 'landed';
          for (const e of worldRef.current.enemies) {
            if (e.defeated || enemiesFrozen) continue;
            const dToPlayer = Math.hypot(p.x - e.x, p.y - e.y);
            const canSeePlayer = !isStealthedRef.current || dToPlayer < 58;
            const petFrostSlow =
              st.activePetDef &&
              (st.activePetDef.superpowerType === 'frost_slow' || st.activePetDef.superpowerType === 'cosmic_nova') &&
              dToPlayer < 220
                ? 0.65
                : 1;
            if (canSeePlayer && dToPlayer < 240 && dToPlayer > e.radius + 16) {
              const stepX = e.x + ((p.x - e.x) / dToPlayer) * e.speed * petFrostSlow;
              const stepY = e.y + ((p.y - e.y) / dToPlayer) * e.speed * petFrostSlow;
              const blockingWall = builtWallsRef.current.find(
                (w) => Math.hypot(w.x - stepX, w.y - stepY) < e.radius + 36
              );
              if (blockingWall) {
                if (tick % 25 === 0) blockingWall.hp -= 1;
              } else {
                const slidE = resolve25dObstacleCollision(stepX, stepY, e.radius * 0.7, worldRef.current.landmarks);
                e.x = slidE.x;
                e.y = slidE.y;
              }
            } else if (dToPlayer <= e.radius + 22 && Date.now() > p.invulnUntil) {
              p.invulnUntil = Date.now() + 1250;
              // Real Physical Knockback away from attacking monster!
              const kbAng = Math.atan2(p.y - e.y, p.x - e.x);
              const kbX = Math.max(40, Math.min(WORLD_WIDTH - 40, p.x + Math.cos(kbAng) * 44));
              const kbY = Math.max(40, Math.min(WORLD_HEIGHT - 40, p.y + Math.sin(kbAng) * 44));
              if (!isBlockedByRiver(kbX, kbY, false)) {
                p.x = kbX;
                p.y = kbY;
              }
              const petHasAutoShield =
                st.activePetDef &&
                (st.activePetDef.superpowerType === 'shield_guard' || st.activePetDef.superpowerType === 'cosmic_nova') &&
                Date.now() >= petShieldReadyAtRef.current;
              if (petHasAutoShield) {
                petShieldReadyAtRef.current = Date.now() + 18000;
                playUiTapSound();
                addFloat(p.x, p.y - 34, `🛡️ ${st.activePetDef?.name} חסם את המכה!`, '#38bdf8');
              } else if (st.shieldHitsLeft > 0) {
                setShieldHitsLeft((s) => Math.max(0, s - 1));
                playUiTapSound();
                if (st.hasFireShield) {
                  e.hp = Math.max(1, e.hp - 2);
                  e.hitFlashUntil = Date.now() + 200;
                  addFloat(p.x, p.y - 32, '🔥🛡️ מגן האש שרף אותו (-2)!', '#fb923c');
                } else {
                  addFloat(p.x, p.y - 32, '🛡️ המגן הגן עליך!', '#38bdf8');
                }
              } else {
                playMatchWrongSound();
                setDamageFlash(true);
                window.setTimeout(() => setDamageFlash(false), 260);
                const dmg = sDef.enemyDamageMultiplier || 1;
                setHp((h) => {
                  const nextHp = Math.max(0, h - dmg);
                  if (nextHp <= 0) {
                    if (livesRef.current > 1) {
                      const nextLives = livesRef.current - 1;
                      livesRef.current = nextLives;
                      setLives(nextLives);
                      showHudFeedback(`💔 איבדת לב! נשארו ${nextLives} לבבות — פס הכוח התמלא!`);
                      return 5;
                    }
                    livesRef.current = 0;
                    setLives(0);
                    triggerUfoBeamRespawn('🛸 נגמרו 3 הלבבות! ענה על מילה מהמבחן וחזור להציל את החיות!');
                    return 0;
                  }
                  return nextHp;
                });
                addFloat(p.x, p.y - 30, `💥 ${e.name} פגע בך! -${dmg} ❤️`, '#f87171');
              }
            } else {
              const dHome = Math.hypot(e.homeX - e.x, e.homeY - e.y);
              if (dHome > 12) {
                e.x += ((e.homeX - e.x) / dHome) * 0.6;
                e.y += ((e.homeY - e.y) / dHome) * 0.6;
              }
            }

            // Boss & Guards shoot glowing red 3D Fireballs when player is within ranged sight!
            const shootInterval = e.isStageBoss ? 95 : 165;
            if (canSeePlayer && dToPlayer > 75 && dToPlayer < 290 && (tick + Math.round(e.homeX)) % shootInterval === 0) {
              const fAng = Math.atan2(p.y - e.y, p.x - e.x);
              const fSpd = e.isStageBoss ? 6.2 : 4.8;
              enemyProjectilesRef.current.push({
                id: `efb_${Date.now()}_${Math.random()}`,
                x: e.x,
                y: e.y,
                vx: Math.cos(fAng) * fSpd,
                vy: Math.sin(fAng) * fSpd,
                color: '#ff3b30',
                damage: e.isStageBoss ? 2 : 1,
                life: 62,
              });
            }
          }

          // Update Enemy Fireballs (blocked by player-built 3D walls & fortress walls, hurt player on hit!)
          if (enemyProjectilesRef.current.length > 0) {
            const nextEProjs: AdventureProjectile[] = [];
            for (const ep of enemyProjectilesRef.current) {
              ep.x += ep.vx;
              ep.y += ep.vy;
              ep.life -= 1;
              let stopped = ep.life <= 0;
              if (!stopped) {
                const hitWall = builtWallsRef.current.find((w) => Math.hypot(w.x - ep.x, w.y - ep.y) < 34);
                if (hitWall) {
                  hitWall.hp -= 1;
                  stopped = true;
                }
              }
              if (!stopped && Math.hypot(p.x - ep.x, p.y - ep.y) < 24 && Date.now() > p.invulnUntil) {
                stopped = true;
                p.invulnUntil = Date.now() + 900;
                const petHasAutoShield =
                st.activePetDef &&
                (st.activePetDef.superpowerType === 'shield_guard' || st.activePetDef.superpowerType === 'cosmic_nova') &&
                Date.now() >= petShieldReadyAtRef.current;
              if (petHasAutoShield) {
                petShieldReadyAtRef.current = Date.now() + 18000;
                playUiTapSound();
                addFloat(p.x, p.y - 34, `🛡️ ${st.activePetDef?.name} חסם את המכה!`, '#38bdf8');
              } else if (st.shieldHitsLeft > 0) {
                  setShieldHitsLeft((s) => Math.max(0, s - 1));
                  playUiTapSound();
                  showHudFeedback('🛡️ המגן עצר כדור אש!');
                } else {
                  playMatchWrongSound();
                  setDamageFlash(true);
                  window.setTimeout(() => setDamageFlash(false), 240);
                  setHp((h) => {
                    const nextHp = Math.max(0, h - ep.damage);
                    if (nextHp <= 0) {
                      if (livesRef.current > 1) {
                        const nextLives = livesRef.current - 1;
                        livesRef.current = nextLives;
                        setLives(nextLives);
                        showHudFeedback(`🔥 איבדת לב מכדור אש! נשארו ${nextLives} לבבות!`);
                        return 5;
                      }
                      livesRef.current = 0;
                      setLives(0);
                      triggerUfoBeamRespawn('🛸 נגמרו 3 הלבבות! ענה על מילה מהמבחן וחזור להציל את החיות!');
                      return 0;
                    }
                    return nextHp;
                  });
                }
              }
              if (!stopped) nextEProjs.push(ep);
            }
            enemyProjectilesRef.current = nextEProjs;
          }
        }

        // Skip expensive Canvas redraw when a modal (Garage/Skins/Eggs/Quiz/Lobby) is covering the screen!
        if (st.paused && tick > 2) {
          rafId = window.requestAnimationFrame(loop);
          return;
        }

        // When 3D WebGL Renderer is active, skip 2D canvas drawing completely (zero double-render CPU overhead!)
        if (use3dWorldRef.current || !ctx) {
          rafId = window.requestAnimationFrame(loop);
          return;
        }

        // 7. Camera & World Rendering (60FPS Offscreen Static World Cache — eliminates 60Hz Android Skia emoji rasterization!)
        const camX = Math.max(0, Math.min(WORLD_WIDTH - vw, p.x - vw / 2));
        const camY = Math.max(0, Math.min(WORLD_HEIGHT - vh, p.y - vh / 2));
        const isOnScreen = (wx: number, wy: number, pad = 75) =>
          wx >= camX - pad && wx <= camX + vw + pad && wy >= camY - pad && wy <= camY + vh + pad;

        ctx.save();
        ctx.clearRect(0, 0, vw, vh);
        ctx.translate(-camX, -camY);

        // Lazily bake rich 2.5D biomes + shadows + 3D trees/rocks/buildings ONCE per stage onto an offscreen canvas
        const wRefAny = worldRef.current as any;
        let staticMapCanvas: HTMLCanvasElement | null = wRefAny.__staticMapCanvas || null;
        if (!staticMapCanvas) {
          staticMapCanvas = bake25dStaticWorldCanvas(WORLD_WIDTH, WORLD_HEIGHT, worldRef.current.landmarks);
          wRefAny.__staticMapCanvas = staticMapCanvas;
        }
        if (staticMapCanvas) {
          ctx.drawImage(staticMapCanvas, camX, camY, vw, vh, camX, camY, vw, vh);
        }

        // Draw Rescue Cage / Victory Portal!
        const portalPulse = Math.sin(tick * 0.14) * 5;
        ctx.beginPath();
        ctx.arc(sDef.portalX, sDef.portalY, 34 + portalPulse * 0.4, 0, Math.PI * 2);
        ctx.fillStyle = isPortalOpen ? 'rgba(52, 211, 153, 0.35)' : 'rgba(148, 163, 184, 0.25)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = isPortalOpen ? '#34d399' : '#94a3b8';
        ctx.stroke();
        ctx.font = '32px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isPortalOpen ? '🌀' : sDef.rescueEmoji, sDef.portalX, sDef.portalY);
        ctx.font = 'bold 11px system-ui';
        ctx.fillStyle = isPortalOpen ? '#6ee7b7' : '#fde68a';
        ctx.fillText(
          isPortalOpen ? `🌀 כנס להציל את ${sDef.rescueTargetName}!` : `🔒 ${sDef.rescueTargetName}`,
          sDef.portalX,
          sDef.portalY - 40
        );

        // Draw Multi-Rescue Pet Cages on the Map!
        for (const pet of worldRef.current.rescuePets) {
          if (pet.rescued || pet.unlockMode !== 'keys') continue;
          const canUnlockNow = st.keysCollected >= pet.keysNeeded;
          const cagePulse = Math.sin(tick * 0.14) * 3;
          ctx.beginPath();
          ctx.arc(pet.x, pet.y, 28 + cagePulse * 0.4, 0, Math.PI * 2);
          ctx.fillStyle = canUnlockNow ? 'rgba(52, 211, 153, 0.34)' : 'rgba(148, 163, 184, 0.24)';
          ctx.fill();
          ctx.lineWidth = canUnlockNow ? 3 : 2;
          ctx.strokeStyle = canUnlockNow ? '#34d399' : '#94a3b8';
          ctx.stroke();

          ctx.save();
          if (!canUnlockNow) ctx.globalAlpha = 0.55;
          ctx.font = '26px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pet.emoji, pet.x, pet.y + cagePulse * 0.2);
          ctx.restore();

          if (!canUnlockNow) {
            ctx.font = '14px system-ui';
            ctx.fillText('🔒', pet.x + 15, pet.y + 12);
          }
          ctx.font = 'bold 10px system-ui';
          ctx.fillStyle = canUnlockNow ? '#6ee7b7' : '#cbd5e1';
          ctx.fillText(
            canUnlockNow ? `✨ התקרב להציל ${pet.name}!` : `🔒 צריך ${pet.keysNeeded} 🗝️`,
            pet.x,
            pet.y - 34
          );
        }

        // Chests (Viewport-culled)
        for (const ch of worldRef.current.chests) {
          if (ch.opened || !isOnScreen(ch.x, ch.y, 70)) continue;
          const pulse = Math.sin(tick * 0.1) * 3;
          ctx.beginPath();
          ctx.arc(ch.x, ch.y, 24 + pulse * 0.4, 0, Math.PI * 2);
          ctx.fillStyle = ch.hasStageKey
            ? 'rgba(250, 204, 21, 0.35)'
            : ch.rarity === 'rare'
              ? 'rgba(168, 85, 247, 0.28)'
              : 'rgba(56, 189, 248, 0.22)';
          ctx.fill();
          ctx.font = '28px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ch.requiresQuizKey ? '🎁' : '🧰', ch.x, ch.y + pulse * 0.3);
          ctx.font = 'bold 10px system-ui';
          ctx.fillStyle = '#fde047';
          ctx.fillText(ch.hasStageKey ? '🗝️ מפתח!' : ch.requiresQuizKey ? '×2 Loot' : '🪙', ch.x, ch.y - 26);
        }

        // Enemies (Pre-clipped 72px Circular Sprite Cache + Viewport Culling!)
        for (const e of worldRef.current.enemies) {
          if (e.defeated || !isOnScreen(e.x, e.y, 80)) continue;
          const isFlashing = Date.now() < e.hitFlashUntil;
          ctx.beginPath();
          ctx.ellipse(e.x, e.y + e.radius - 2, e.radius * 0.8, 8, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.fill();

          const eSprite = getCircularSprite(e.imageUrl);
          if (eSprite) {
            ctx.drawImage(eSprite, e.x - e.radius, e.y - e.radius, e.radius * 2, e.radius * 2);
          } else {
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
            ctx.fillStyle = '#dc2626';
            ctx.fill();
          }
          if (isFlashing) {
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,0.65)';
            ctx.fill();
          }

          ctx.beginPath();
          ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
          ctx.lineWidth = e.isStageBoss ? 4 : 2.5;
          ctx.strokeStyle = e.isStageBoss ? '#facc15' : '#f87171';
          ctx.stroke();

          const bw = e.radius * 2;
          const pct = Math.max(0, e.hp / e.maxHp);
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          ctx.fillRect(e.x - bw / 2, e.y - e.radius - 14, bw, 7);
          ctx.fillStyle = e.isStageBoss ? '#f59e0b' : '#ef4444';
          ctx.fillRect(e.x - bw / 2, e.y - e.radius - 14, bw * pct, 7);
          ctx.font = 'bold 11px system-ui';
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.fillText(e.name, e.x, e.y - e.radius - 22);
        }

        // Projectiles
        for (const pr of projectilesRef.current) {
          ctx.beginPath();
          ctx.arc(pr.x, pr.y, 7, 0, Math.PI * 2);
          ctx.fillStyle = pr.color;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }

        // Player (3D Portrait + Trails + Nitro + Shields + Super Vehicles + Floating Crown!)
        const isFlyingVehicle =
          (st.activeVehicle === 'heli' || st.activeVehicle === 'ufo' || st.activeVehicle === 'dragon_mount') &&
          st.fuel > 0;
        const danceBounce = Date.now() < danceUntilRef.current ? Math.sin(tick * 0.65) * 11 : 0;
        const hoverY = (isFlyingVehicle ? -14 + Math.sin(tick * 0.25) * 4 : 0) + danceBounce;

        // Draw Roblox Trail (Rainbow / Dragon Fire / Purple Lightning) behind hero!
        if (st.activeTrailType && trailPointsRef.current.length > 1) {
          trailPointsRef.current.forEach((pt, idx) => {
            const alpha = ((idx + 1) / trailPointsRef.current.length) * 0.72;
            const r = 4 + (idx / trailPointsRef.current.length) * 10;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
            ctx.fillStyle =
              st.activeTrailType === 'rainbow'
                ? `hsla(${pt.hue}, 95%, 60%, ${alpha})`
                : st.activeTrailType === 'fire'
                  ? `rgba(249, 115, 22, ${alpha})`
                  : `rgba(192, 132, 252, ${alpha})`;
            ctx.fill();
          });
        }
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 24, 22, 8, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fill();

        // SUPER Mode golden fire aura (3 correct study answers in a row!)
        if (Date.now() < st.superModeUntil) {
          ctx.beginPath();
          ctx.arc(p.x, p.y + hoverY, 39 + Math.sin(tick * 0.45) * 4, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(251, 146, 60, 0.34)';
          ctx.fill();
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 3;
          ctx.stroke();
        }

        // Nitro blue flame aura when driving/flying with Nitro upgrade
        if (st.hasNitro && st.activeVehicle !== 'walk' && st.fuel > 0) {
          ctx.beginPath();
          ctx.arc(p.x, p.y + hoverY, 33 + Math.sin(tick * 0.4) * 3, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
          ctx.fill();
        }

        // Plasma Bumper Shield ring
        if (st.shieldHitsLeft > 0) {
          ctx.beginPath();
          ctx.arc(p.x, p.y + hoverY, 35, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        const currentHero = getArenaHeroById(st.activeHeroId);
        const avatarImgSrc =
          st.activeVehicle === 'jeep' && st.fuel > 0
            ? '/kids-adventure/vehicle-jeep.jpg'
            : currentHero.imageUrl;
        const pSprite = getCircularSprite(avatarImgSrc);
        const pRadius = 26;

        if (pSprite) {
          ctx.drawImage(pSprite, p.x - pRadius, p.y + hoverY - pRadius, pRadius * 2, pRadius * 2);
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y + hoverY, pRadius, 0, Math.PI * 2);
          ctx.fillStyle = '#3b82f6';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y + hoverY, pRadius, 0, Math.PI * 2);
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = st.activeVehicle === 'heli' ? '#facc15' : '#38bdf8';
        ctx.stroke();

        if (st.activeVehicle === 'heli' && st.fuel > 0) {
          ctx.save();
          ctx.translate(p.x, p.y + hoverY - pRadius - 4);
          ctx.rotate(tick * 0.45);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(-26, 0);
          ctx.lineTo(26, 0);
          ctx.stroke();
          ctx.restore();
        } else if (
          (st.activeVehicle === 'convertible' ||
            st.activeVehicle === 'ufo' ||
            st.activeVehicle === 'dragon_mount' ||
            st.activeVehicle === 'quantum_jet') &&
          st.fuel > 0
        ) {
          ctx.font = '24px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const vEmoji =
            st.activeVehicle === 'convertible'
              ? '🏎️'
              : st.activeVehicle === 'ufo'
                ? '🛸'
                : st.activeVehicle === 'quantum_jet'
                  ? '⚡'
                  : '🐉';
          ctx.fillText(vEmoji, p.x, p.y + hoverY + pRadius - 2);
        }

        // Mythic Floating Gold Crown above Hero!
        if (st.hasFloatingCrown) {
          ctx.font = '20px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('👑', p.x, p.y + hoverY - pRadius - 14 + Math.sin(tick * 0.18) * 3);
        }

        // Lv.10 MAX Rainbow Prestige Aura!
        if (st.activeVehicleLevel >= MAX_ITEM_LEVEL || st.activeWeaponLevel >= MAX_ITEM_LEVEL) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(p.x, p.y + hoverY, pRadius + 10 + Math.sin(tick * 0.15) * 2.5, 0, Math.PI * 2);
          ctx.strokeStyle = `hsl(${(tick * 6) % 360}, 95%, 62%)`;
          ctx.lineWidth = 3.5;
          ctx.stroke();
          ctx.restore();
        }

        // Equipped Hatched Companion Pet orbiting beside Hero!
        if (st.activePetDef) {
          const orbitX = p.x + Math.cos(tick * 0.08) * (pRadius + 24);
          const orbitY = p.y - 14 + Math.sin(tick * 0.14) * 8;
          ctx.save();
          ctx.beginPath();
          ctx.arc(orbitX, orbitY, 16, 0, Math.PI * 2);
          ctx.fillStyle = `${st.activePetDef.auraColor}44`;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = st.activePetDef.auraColor;
          ctx.stroke();
          ctx.font = '20px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(st.activePetDef.emoji, orbitX, orbitY + 1);
          ctx.restore();
        }

        // Draw Rescued Pets following the hero (Roblox Pet Follow Train!)
        worldRef.current.rescuePets
          .filter((pt) => pt.rescued)
          .forEach((pet, idx) => {
            const bob = Math.sin(tick * 0.22 + idx * 1.3) * 4;
            ctx.beginPath();
            ctx.arc(pet.followX, pet.followY + bob, 16, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(250, 204, 21, 0.26)';
            ctx.fill();
            ctx.font = '20px system-ui';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(pet.emoji, pet.followX, pet.followY + bob);
          });

        // Draw Smart AI Partner (CyberFox) on map when enabled!
        if (st.aiPartnerEnabled) {
          const ai = aiPartnerRef.current;
          const aiSprite = getCircularSprite(ai.imageUrl);
          if (aiSprite) {
            ctx.drawImage(aiSprite, ai.x - 20, ai.y - 20, 40, 40);
          } else {
            ctx.beginPath();
            ctx.arc(ai.x, ai.y, 20, 0, Math.PI * 2);
            ctx.fillStyle = '#a855f7';
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(ai.x, ai.y, 20, 0, Math.PI * 2);
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#c084fc';
          ctx.stroke();
          ctx.font = 'bold 10px system-ui';
          ctx.fillStyle = '#e9d5ff';
          ctx.textAlign = 'center';
          ctx.fillText(`🤖 ${ai.name}`, ai.x, ai.y - 26);
        }

        // Draw Frozen Bubble Aura on local player if hit by Freeze Bubble in Speed Race!
        if (Date.now() < myFrozenUntilRef.current) {
          ctx.beginPath();
          ctx.arc(p.x, p.y + hoverY, 34, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.fill();
          ctx.strokeStyle = '#7dd3fc';
          ctx.lineWidth = 3;
          ctx.stroke();
        }

        // Draw Live Multiplayer Players from Firebase RTDB (60fps interpolated!)
        const activeLiveRoom = liveRoomRef.current;
        if (activeLiveRoom?.players) {
          const others: LiveAdventurePlayerState[] = Object.values(activeLiveRoom.players).filter(
            (pl) => pl.uid !== resolvedUidRef.current
          );
          for (const rp of others) {
            const smooth = remoteSmoothPosRef.current[rp.uid] || { x: rp.x, y: rp.y };
            smooth.x += (rp.x - smooth.x) * 0.22;
            smooth.y += (rp.y - smooth.y) * 0.22;
            remoteSmoothPosRef.current[rp.uid] = smooth;

            const rHoverY = rp.vehicle === 'heli' ? -10 + Math.sin(tick * 0.25) * 4 : 0;
            const rHero = getArenaHeroById(rp.heroId);
            const rImgSrc = rp.vehicle === 'jeep' ? '/kids-adventure/vehicle-jeep.jpg' : rHero.imageUrl;
            const rSprite = getCircularSprite(rImgSrc);

            if (rSprite) {
              ctx.drawImage(rSprite, smooth.x - 24, smooth.y + rHoverY - 24, 48, 48);
            } else {
              ctx.beginPath();
              ctx.arc(smooth.x, smooth.y + rHoverY, 24, 0, Math.PI * 2);
              ctx.fillStyle = '#22c55e';
              ctx.fill();
            }

            ctx.beginPath();
            ctx.arc(smooth.x, smooth.y + rHoverY, 24, 0, Math.PI * 2);
            ctx.lineWidth = 3;
            ctx.strokeStyle =
              activeLiveRoom.mode === 'pvp'
                ? '#f43f5e'
                : activeLiveRoom.mode === 'race'
                  ? '#facc15'
                  : '#4ade80';
            ctx.stroke();

            // Live 1v1 PvP HP Bar above opponent!
            if (activeLiveRoom.mode === 'pvp') {
              const rHp = typeof rp.pvpHp === 'number' ? rp.pvpHp : LIVE_PVP_MAX_HP;
              const rMax = rp.pvpMaxHp || LIVE_PVP_MAX_HP;
              const bw = 48;
              ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
              ctx.fillRect(smooth.x - bw / 2, smooth.y + rHoverY - 46, bw, 6);
              ctx.fillStyle = rHp > rMax * 0.4 ? '#f43f5e' : '#ef4444';
              ctx.fillRect(smooth.x - bw / 2, smooth.y + rHoverY - 46, bw * Math.max(0, Math.min(1, rHp / rMax)), 6);
            }

            if (rp.frozenUntil && Date.now() < rp.frozenUntil) {
              ctx.beginPath();
              ctx.arc(smooth.x, smooth.y + rHoverY, 31, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
              ctx.fill();
            }

            ctx.font = 'bold 11px system-ui';
            ctx.fillStyle =
              activeLiveRoom.mode === 'pvp'
                ? '#fda4af'
                : activeLiveRoom.mode === 'race'
                  ? '#fef08a'
                  : '#86efac';
            ctx.textAlign = 'center';
            ctx.fillText(
              `${activeLiveRoom.mode === 'pvp' ? '⚔️' : activeLiveRoom.mode === 'race' ? '🏁' : '🟢'} ${rp.name}`,
              smooth.x,
              smooth.y + rHoverY - 31
            );

            // Render Kid-Safe Quick-Chat speech bubble above remote player for 3.5 seconds!
            if (rp.quickChatText && rp.quickChatAt && Date.now() - rp.quickChatAt < 3500) {
              const bubbleY = smooth.y + rHoverY - 52;
              ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
              ctx.strokeStyle = '#38bdf8';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.roundRect(smooth.x - 56, bubbleY - 13, 112, 24, 10);
              ctx.fill();
              ctx.stroke();
              ctx.font = 'bold 11px system-ui';
              ctx.fillStyle = '#ffffff';
              ctx.fillText(rp.quickChatText, smooth.x, bubbleY);
            }
          }
        }

        // 🧭 Roblox Objective Compass Arrow around Hero (guides to ready pet -> key -> boss -> portal!)
        let navTarget: { x: number; y: number } | null = null;
        let navColor = '#facc15';
        const readyCagePets = worldRef.current.rescuePets.filter(
          (pt) => !pt.rescued && pt.unlockMode === 'keys' && st.keysCollected >= pt.keysNeeded
        );
        const pickNearest = <T extends { x: number; y: number }>(items: T[]): T | null => {
          let best: T | null = null;
          let bestDist = Infinity;
          for (const it of items) {
            const d = Math.hypot(it.x - p.x, it.y - p.y);
            if (d < bestDist) {
              bestDist = d;
              best = it;
            }
          }
          return best;
        };
        if (isPortalOpen) {
          navTarget = { x: sDef.portalX, y: sDef.portalY };
          navColor = '#34d399';
        } else if (readyCagePets.length > 0) {
          const nearestPet = pickNearest(readyCagePets);
          if (nearestPet) {
            navTarget = { x: nearestPet.x, y: nearestPet.y };
            navColor = '#34d399';
          }
        } else if (st.keysCollected < sDef.keysRequired) {
          const keyChests = worldRef.current.chests.filter((ch) => !ch.opened && ch.hasStageKey);
          const fallbackChests = keyChests.length > 0 ? keyChests : worldRef.current.chests.filter((ch) => !ch.opened);
          const nearestKeyChest = pickNearest(fallbackChests);
          if (nearestKeyChest) navTarget = { x: nearestKeyChest.x, y: nearestKeyChest.y };
        } else {
          const boss = worldRef.current.enemies.find((e) => e.isStageBoss && !e.defeated);
          if (boss) {
            navTarget = { x: boss.x, y: boss.y };
            navColor = '#f87171';
          }
        }
        if (navTarget) {
          const distToTarget = Math.hypot(navTarget.x - p.x, navTarget.y - p.y);
          // Pulsing target beacon ring directly around the objective
          const pulseR = 30 + Math.sin(tick * 0.14) * 6;
          ctx.save();
          ctx.beginPath();
          ctx.arc(navTarget.x, navTarget.y, pulseR, 0, Math.PI * 2);
          ctx.strokeStyle = navColor;
          ctx.lineWidth = 3.5;
          ctx.globalAlpha = 0.82;
          ctx.stroke();
          ctx.restore();

          if (distToTarget > 62) {
            const ang = Math.atan2(navTarget.y - p.y, navTarget.x - p.x);

            // 🌟 High-Visibility Animated Glowing Chevron Trail (>>>) from Hero straight to NEAREST objective!
            const stepSpacing = 32;
            const phase = (tick * 2.6) % stepSpacing;
            const maxTrailDist = Math.min(distToTarget - 34, 420);
            ctx.save();
            // Soft continuous guide beam under the chevrons
            ctx.beginPath();
            ctx.moveTo(p.x + Math.cos(ang) * 34, p.y + Math.sin(ang) * 34);
            ctx.lineTo(p.x + Math.cos(ang) * maxTrailDist, p.y + Math.sin(ang) * maxTrailDist);
            ctx.strokeStyle = navColor;
            ctx.lineWidth = 8;
            ctx.lineCap = 'round';
            ctx.globalAlpha = 0.22;
            ctx.stroke();

            for (let d = 42 + phase; d < maxTrailDist; d += stepSpacing) {
              const gx = p.x + Math.cos(ang) * d;
              const gy = p.y + Math.sin(ang) * d;
              const fade = Math.max(0.38, 1 - d / 460);
              ctx.save();
              ctx.translate(gx, gy);
              ctx.rotate(ang);
              ctx.globalAlpha = fade;
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 5;
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.beginPath();
              ctx.moveTo(-6, -8);
              ctx.lineTo(5, 0);
              ctx.lineTo(-6, 8);
              ctx.stroke();
              ctx.strokeStyle = navColor;
              ctx.lineWidth = 3;
              ctx.stroke();
              ctx.restore();
            }
            ctx.restore();

            const ax = p.x + Math.cos(ang) * 44;
            const ay = p.y + hoverY + Math.sin(ang) * 44;
            ctx.save();
            ctx.translate(ax, ay);
            ctx.rotate(ang);
            ctx.fillStyle = navColor;
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(12, 0);
            ctx.lineTo(-7, -7);
            ctx.lineTo(-3, 0);
            ctx.lineTo(-7, 7);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }

        // 🌿 Interactive 2.5D Brawl Stars Stealth Bushes (drawn over entities so hero hides inside!)
        const insideBushNow = drawInteractive25dBushes(
          ctx,
          worldRef.current.landmarks,
          p.x,
          p.y,
          camX,
          camY,
          vw,
          vh,
          tick
        );
        if (insideBushNow !== isStealthedRef.current) {
          isStealthedRef.current = insideBushNow;
          setIsStealthedInBush(insideBushNow);
        }

        // ⚡ Expanding 2.5D Super Nova Shockwave Ring
        if (superShockwaveRef.current) {
          const w = superShockwaveRef.current;
          w.radius += 14;
          w.alpha = Math.max(0, 1 - w.radius / w.maxRadius);
          drawSuperShockwave(ctx, w);
          if (w.radius >= w.maxRadius) {
            superShockwaveRef.current = null;
          }
        }

        // Floating Texts
        const nextFloats: AdventureFloatingText[] = [];
        for (const fl of floatsRef.current) {
          fl.y -= 0.7;
          fl.life -= 1;
          ctx.font = 'bold 14px system-ui';
          ctx.fillStyle = fl.color;
          ctx.textAlign = 'center';
          ctx.fillText(fl.text, fl.x, fl.y);
          if (fl.life > 0) nextFloats.push(fl);
        }
        floatsRef.current = nextFloats;

        ctx.restore();
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    unlockKidsAudio();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const sx = (e.clientX - rect.left) * scaleX;
    const sy = (e.clientY - rect.top) * scaleY;

    const p = playerRef.current;
    const camX = Math.max(0, Math.min(WORLD_WIDTH - canvas.width, p.x - canvas.width / 2));
    const camY = Math.max(0, Math.min(WORLD_HEIGHT - canvas.height, p.y - canvas.height / 2));
    p.targetX = sx + camX;
    p.targetY = sy + camY;

    const tappedChest = worldRef.current.chests.find(
      (ch) => !ch.opened && Math.hypot(ch.x - (sx + camX), ch.y - (sy + camY)) < 50
    );
    if (tappedChest && Math.hypot(tappedChest.x - p.x, tappedChest.y - p.y) < (hasMagnet ? 140 : 110)) {
      handleInteractNearestChest();
    }
  };

  // Immediately freeze all touch joysticks & ground drag when any quiz modal opens (prevents accidental double triggers!)
  useEffect(() => {
    if (!activeQuizModal) return;
    joyMoveRef.current = { dx: 0, dy: 0 };
    moveDragOriginRef.current = null;
    aimDragOriginRef.current = null;
    aimStateRef.current.active = false;
    playerRef.current.targetX = null;
    playerRef.current.targetY = null;
    setMoveKnob({ x: 0, y: 0 });
    setAimKnob({ x: 0, y: 0 });
  }, [activeQuizModal]);

  const handleTapWorld3D = (wx: number, wy: number, isDragMove = false) => {
    if (dropInRef.current.phase === 'choosing') {
      if (!isDragMove) startParachuteDrop(wx, wy);
      return;
    }
    if (stateRef.current.paused || activeQuizModal) return;
    unlockKidsAudio();
    const p = playerRef.current;
    p.targetX = wx;
    p.targetY = wy;
    // Never auto-open a chest quiz while continuously dragging a finger to steer!
    if (isDragMove) return;
    const tappedChest = worldRef.current.chests.find(
      (ch) => !ch.opened && Math.hypot(ch.x - wx, ch.y - wy) < 60
    );
    if (tappedChest && Math.hypot(tappedChest.x - p.x, tappedChest.y - p.y) < (hasMagnet ? 150 : 120)) {
      handleInteractNearestChest();
    }
  };

  const handleQuizAnswer = (optIdx: number) => {
    if (!activeQuizModal || quizSelectedOpt !== null) return;
    unlockKidsAudio();
    setQuizSelectedOpt(optIdx);
    const q = activeQuizModal.question;
    const isCorrect = optIdx === q.correctIndex;
    const vocabWord = extractEnglishVocabWord(q.prompt, q.options[q.correctIndex]);
    // Feed the Anti-Guessing Spaced-Repetition Readiness Engine on EVERY answer!
    recordVerifiedStudyOutcome(vocabWord || q.prompt, isCorrect);
    if (isCorrect) {
      playDragonFireMatchSound(2);
      grantStudyFoodTreats(1);
      addFloat(playerRef.current.x, playerRef.current.y - 26, '+1 🍖 חטיף לגור!', '#86efac');
      setSuperCharge((sc) => Math.min(100, sc + 45));
      if (vocabWord) {
        correctWordsRef.current.add(vocabWord);
        // Auto-pronounce the mastered English word before returning to gameplay!
        speakEnglish(vocabWord);
      }
      setQuizStreak((prev) => {
        const next = prev + 1;
        if (next >= 3) {
          setSuperModeUntil(Date.now() + 15000);
          addFloat(playerRef.current.x, playerRef.current.y - 48, '🔥 מצב SUPER! ירי כפול 15 שניות!', '#fb923c');
          return 0;
        }
        return next;
      });
    } else {
      playMatchWrongSound();
      setQuizStreak(0);
      if (vocabWord) wrongWordsRef.current.add(vocabWord);
    }

    window.setTimeout(() => {
      if (isCorrect) {
        if (activeQuizModal.reason === 'revive') {
          livesRef.current = 3;
          setLives(3);
          setHp(5);
          setShieldHitsLeft((s) => Math.max(s, 2));
          setAmmo(MAX_AMMO);
          setCoins((c) => c + 15);
          setSessionCoinsEarned((s) => s + 15);
          setSessionXpEarned((x) => x + 6);
          addFloat(playerRef.current.x, playerRef.current.y - 30, '❤️❤️❤️ 3 לבבות + 100 HP מלא! חזרת לקרב!', '#4ade80');
        } else if (activeQuizModal.reason === 'recharge') {
          setAmmo(MAX_AMMO);
          setFuel(MAX_FUEL);
          setCoins((c) => c + 15);
          setSessionCoinsEarned((s) => s + 15);
          setSessionXpEarned((x) => x + 4);
          if (liveRoomRef.current?.mode === 'pvp' && liveRoomId) {
            const myCurHp =
              typeof liveRoomRef.current.players?.[resolvedUidRef.current]?.pvpHp === 'number'
                ? liveRoomRef.current.players[resolvedUidRef.current].pvpHp!
                : LIVE_PVP_MAX_HP;
            void healLivePvpPlayer(liveRoomId, resolvedUidRef.current, myCurHp, 2);
            addFloat(playerRef.current.x, playerRef.current.y - 30, '⚡ נשק מלא + ❤️ +2 אנרגיה!', '#4ade80');
          } else {
            addFloat(playerRef.current.x, playerRef.current.y - 30, '⚡ נשק + דלק מלא! +15 🪙', '#4ade80');
          }
        } else if (activeQuizModal.chestId) {
          const ch = worldRef.current.chests.find((x) => x.id === activeQuizModal.chestId);
          if (ch) grantChestRewards(ch, 2);
        }
        setActiveQuizModal(null);
      } else {
        setQuizSelectedOpt(null);
        setShowQuizHint(true);
      }
    }, isCorrect && vocabWord ? 1050 : 700);
  };

  const handleCoinBypass = () => {
    if (!activeQuizModal || coins < activeQuizModal.coinBypassCost) return;
    unlockKidsAudio();
    playUiTapSound();
    setCoins((c) => c - activeQuizModal.coinBypassCost);
    if (activeQuizModal.reason === 'revive') {
      setHp(5);
      setAmmo(MAX_AMMO);
      addFloat(playerRef.current.x, playerRef.current.y - 30, '❤️ 100 HP מלא! חזרת לקרב!', '#fde047');
    } else if (activeQuizModal.reason === 'recharge') {
      setAmmo(MAX_AMMO);
      setFuel(MAX_FUEL);
      addFloat(playerRef.current.x, playerRef.current.y - 30, '⚡ נטען במטבעות!', '#fde047');
    } else if (activeQuizModal.chestId) {
      const ch = worldRef.current.chests.find((x) => x.id === activeQuizModal.chestId);
      if (ch) grantChestRewards(ch, 1);
    }
    setActiveQuizModal(null);
  };

  const buildProgressSnapshot = (overrideStage?: number): NonNullable<KidsLayerProgress['adventureProgress']> => ({
    stage: overrideStage ?? currentStage,
    unlockedVehicles,
    activeVehicle,
    unlockedWeapons,
    activeWeapon,
    unlockedUpgrades,
    ownedPetIds,
    ...(equippedPetId ? { equippedPetId } : {}),
    rescuedPetCounts,
    itemLevels,
    dailyQuests,
  });

  const rawScaledSessionXp = Math.round(sessionXpEarned * (targetStageXp / 60));
  const computedBaseSessionXp = stageBossDefeated
    ? Math.min(targetStageXp * 3, Math.max(targetStageXp, rawScaledSessionXp))
    : Math.min(targetStageXp * 2, rawScaledSessionXp);
  const displayedFinalXp = Math.round(computedBaseSessionXp * Math.max(1, activeBoostMultiplier));

  const handleExitAndSave = async () => {
    if (liveRoomId) {
      const playerCount = liveRoom?.players ? Object.keys(liveRoom.players).length : 1;
      await leaveLiveAdventureRoom(liveRoomId, resolvedUidRef.current, playerCount <= 1);
      setLiveRoomId(null);
    }
    if (!savedExitRef.current) {
      savedExitRef.current = true;
      await onFinishAdventure({
        coinsEarned: sessionCoinsEarned,
        exactCoinsAfterSession: coins,
        xpEarned: computedBaseSessionXp,
        chestsOpened,
        enemiesDefeated,
        bossDefeated: stageBossDefeated,
        stageCompleted: currentStage,
        correctWords: Array.from(correctWordsRef.current),
        wrongWords: Array.from(wrongWordsRef.current),
        adventureProgress: buildProgressSnapshot(),
      });
    }
    onClose();
  };

  // Intercept Android/iOS hardware Back so exiting via phone Back button ALWAYS saves XP & purchases!
  useHardwareBack(true, () => {
    void handleExitAndSave();
  }, 'kids_adventure_world');

  const persistPurchaseImmediately = (
    nextCoins: number,
    nextProg: NonNullable<KidsLayerProgress['adventureProgress']>,
    label: string
  ) => {
    setPurchaseToast(`✅ ${label} נשמר לצמיתות בחשבון שלך!`);
    window.setTimeout(() => setPurchaseToast(''), 2400);
    if (onInstantSavePurchase) {
      void onInstantSavePurchase(nextCoins, nextProg).catch((err) => {
        console.warn('[Adventure] Instant cloud save warning:', err);
      });
    }
  };

  const missionPromptText = portalUnlocked
    ? `🌀 כנס לשער!`
    : keysCollected < stageDef.keysRequired
      ? `🗝️ ${keysCollected}/${stageDef.keysRequired} • ${stageDef.rescueEmoji} הצל את ${stageDef.rescueTargetName}`
      : `⚔️ הבס ${stageDef.bossName} • ${stageDef.rescueEmoji} ${stageDef.rescueTargetName}`;

  const modalNode = (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999999,
        background: '#020617',
        display: 'flex',
        flexDirection: 'column',
        color: '#ffffff',
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    >
      <style>{`
        @keyframes coinArcFlyHud {
          0% { transform: translate(0, 0) scale(0.7); opacity: 1; }
          60% { opacity: 1; }
          100% { transform: translate(34vw, -42vh) scale(1.15); opacity: 0; }
        }
      `}</style>
            {/* 100% Full-Bleed 60fps 3D WebGL Game World (with automatic 2D fallback) */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden', background: '#0f172a' }}>
        {use3dWorld ? (
          <AdventureWorld3DRenderer
            stageNumber={currentStage}
            playerRef={playerRef}
            worldRef={worldRef}
            projectilesRef={projectilesRef}
            aiPartnerRef={aiPartnerRef}
            liveRoomRef={liveRoomRef}
            myUid={resolvedUidRef.current}
            stateRef={stateRef}
            aimStateRef={aimStateRef}
            builtWallsRef={builtWallsRef}
            fortressWallsRef={fortressWallsRef}
            activeTntRef={activeTntRef}
            enemyProjectilesRef={enemyProjectilesRef}
            respawnBeamUntilRef={respawnBeamUntilRef}
            parkedVehiclesRef={parkedVehiclesRef}
            jumpTriggerRef={jumpTriggerRef}
            ziplineProgressRef={ziplineProgressRef}
            dropInRef={dropInRef}
            onTapWorld={handleTapWorld3D}
            onSwipeUpJump={() => {
              unlockKidsAudio();
              jumpTriggerRef.current += 1;
              playUiTapSound();
            }}
            onWebGlFallback={() => setUse3dWorld(false)}
          />
        ) : (
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointer}
            style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }}
          />
        )}

        {/* Roblox / Fortnite Live Corner Radar Minimap */}
        <AdventureWorld3DMinimap
          playerRef={playerRef}
          worldRef={worldRef}
          builtWallsRef={builtWallsRef}
          liveRoomRef={liveRoomRef}
          myUid={resolvedUidRef.current}
          portalX={stageDef.portalX}
          portalY={stageDef.portalY}
          portalUnlocked={portalUnlocked}
        />

        {/* Dramatic Fortnite-style Elimination UFO Mothership Abduction Full-Screen Overlay! */}
        {ufoAbductionActive && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 29,
              pointerEvents: 'none',
              background:
                'radial-gradient(circle at center, rgba(34,211,238,0.08) 18%, rgba(15,23,42,0.72) 72%, rgba(88,28,135,0.82) 100%)',
              boxShadow: 'inset 0 0 90px 28px rgba(56, 189, 248, 0.65)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'flex-start',
              paddingTop: 'max(68px, 12vh)',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(135deg, rgba(15,23,42,0.95), rgba(88,28,135,0.94))',
                border: '2.5px solid #38bdf8',
                borderRadius: '18px',
                padding: '10px 22px',
                boxShadow: '0 0 38px rgba(56,189,248,0.8), 0 12px 28px rgba(0,0,0,0.65)',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#fde047', textShadow: '0 0 14px rgba(250,204,21,0.7)' }}>
                🛸 נפסלת! חללית ההצלה שואבת אותך...
              </div>
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#bae6fd', marginTop: '2px' }}>
                התכונן לשאלת לימוד כדי לחזור לקרב!
              </div>
            </div>
          </div>
        )}

        {/* Red Damage Vignette Flash when hit by an Enemy or Fireball! */}
        {damageFlash && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 28,
              pointerEvents: 'none',
              boxShadow: 'inset 0 0 70px 22px rgba(239, 68, 68, 0.78)',
              background: 'rgba(239, 68, 68, 0.14)',
            }}
          />
        )}

        {/* Roblox / Brawl Stars Flying Gold Coin Trail arcing straight into the Coin Counter! */}
        {coinFlyBurst > 0 && (
          <div
            key={coinFlyBurst}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 29,
              pointerEvents: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
              <span
                key={idx}
                style={{
                  position: 'absolute',
                  fontSize: '1.35rem',
                  marginLeft: `${(idx - 3) * 14}px`,
                  marginTop: `${Math.abs(idx - 3) * 8}px`,
                  animation: `coinArcFlyHud 0.75s cubic-bezier(0.22, 1, 0.36, 1) ${idx * 65}ms forwards`,
                }}
              >
                🪙
              </span>
            ))}
          </div>
        )}

        {/* ZERO-CLIPPING Responsive Top HUD Bar (fits 100% cleanly on narrow Portrait phones AND Landscape!) */}
        <div
          style={{
            position: 'absolute',
            top: 'max(8px, env(safe-area-inset-top))',
            left: '8px',
            right: '8px',
            zIndex: 20,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            rowGap: '6px',
            columnGap: '4px',
            pointerEvents: 'none',
          }}
        >
          {/* Right cluster: Visual Roblox/Fortnite Health Bar + Coins + Optional Timer */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', pointerEvents: 'auto', flexShrink: 0 }}>
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.82)',
                backdropFilter: 'blur(6px)',
                border: hp <= 1 ? '1.5px solid #ef4444' : '1px solid rgba(255,255,255,0.28)',
                borderRadius: '999px',
                padding: '3px 7px',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <span style={{ fontSize: '0.68rem', lineHeight: 1, letterSpacing: '0.5px', whiteSpace: 'nowrap' }}>
                {[1, 2, 3].map((n) => (n <= lives ? '❤️' : '🖤')).join('')}
              </span>
              <div style={{ width: isPortraitMobile ? '34px' : '54px', height: '8px', borderRadius: '999px', background: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${Math.max(0, Math.min(100, (hp / 5) * 100))}%`,
                    height: '100%',
                    borderRadius: '999px',
                    background: hp >= 4 ? '#22c55e' : hp >= 2 ? '#facc15' : '#ef4444',
                    transition: 'width 0.25s ease',
                  }}
                />
              </div>
              <span dir="ltr" style={{ fontSize: '0.65rem', fontWeight: 900, color: '#ffffff', whiteSpace: 'nowrap' }}>
                {hp * 20}
                {shieldHitsLeft > 0 ? `🛡️${shieldHitsLeft}` : ''}
              </span>
            </div>
            <span
              dir="ltr"
              style={{
                background: 'rgba(15, 23, 42, 0.82)',
                backdropFilter: 'blur(6px)',
                border: '1px solid rgba(250, 204, 21, 0.55)',
                borderRadius: '999px',
                padding: '3px 7px',
                fontSize: '0.72rem',
                fontWeight: 900,
                color: '#fde047',
                whiteSpace: 'nowrap',
              }}
            >
              🪙 {coins}
            </span>
            {challengeTimeLeft !== null && (
              <span
                dir="ltr"
                style={{
                  background: challengeTimeLeft <= 30 ? 'rgba(225,29,72,0.85)' : 'rgba(15,23,42,0.78)',
                  border: '1px solid #fb7185',
                  borderRadius: '999px',
                  padding: '3px 7px',
                  fontSize: '0.7rem',
                  fontWeight: 900,
                  color: '#ffe4e6',
                  whiteSpace: 'nowrap',
                }}
              >
                ⏱️ {Math.floor(challengeTimeLeft / 60)}:{String(challengeTimeLeft % 60).padStart(2, '0')}
              </span>
            )}
          </div>

          {/* Center Objective Pill (on Portrait mobile wraps neatly into its own centered line so Left buttons NEVER clip!) */}
          {!isPortraitMobile && (
            <div
              style={{
                background: portalUnlocked
                  ? 'rgba(5, 150, 105, 0.92)'
                  : isStealthedInBush
                    ? 'rgba(21, 128, 61, 0.9)'
                    : 'rgba(15, 23, 42, 0.82)',
                backdropFilter: 'blur(6px)',
                border: portalUnlocked ? '1.5px solid #6ee7b7' : '1.5px solid rgba(250, 204, 21, 0.75)',
                borderRadius: '999px',
                padding: '4px 11px',
                fontSize: '0.74rem',
                fontWeight: 900,
                color: '#ffffff',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: '40vw',
                boxShadow: '0 4px 14px rgba(0,0,0,0.35)',
              }}
            >
              {(() => {
                if (isStealthedInBush) return '🌿 מוסתר בשיח';
                const readyPet = stagePets.find(
                  (pt) => !rescuedPetIds.includes(pt.id) && pt.unlockMode === 'keys' && keysCollected >= pt.keysNeeded
                );
                if (portalUnlocked) return '🌀 כנס לשער!';
                if (readyPet) return `🐾 שחרר ${readyPet.emoji}`;
                if (keysCollected < stageDef.keysRequired) return `🗝️ ${keysCollected}/${stageDef.keysRequired} מפתחות`;
                return `👑 הבס הבוס!`;
              })()}
            </div>
          )}

          {/* Left: 3-Mode Camera Zoom + 1-Tap Portrait/Landscape Orientation Toggle + Pause Menu */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', pointerEvents: 'auto', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => {
                unlockKidsAudio();
                playUiTapSound();
                setCameraZoomMode((prev) => {
                  const next = prev === 'normal' ? 'wide' : prev === 'wide' ? 'close' : 'normal';
                  showHudFeedback(
                    next === 'wide'
                      ? '🔭 מצלמה רחבה — מבט על רחב על המפה!'
                      : next === 'close'
                        ? '🔍 מצלמה קרובה — אקשן מקרוב!'
                        : '🎥 מצלמה רגילה'
                  );
                  return next;
                });
              }}
              title="החלף זום מצלמה (רגיל / רחב / קרוב)"
              style={{
                height: '36px',
                padding: '0 7px',
                borderRadius: '11px',
                border:
                  cameraZoomMode !== 'normal'
                    ? '1.5px solid #fde047'
                    : '1.5px solid rgba(125,211,252,0.45)',
                background: 'rgba(15, 23, 42, 0.82)',
                backdropFilter: 'blur(6px)',
                color: cameraZoomMode !== 'normal' ? '#fde047' : '#e0f2fe',
                fontSize: '0.68rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '2px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
                whiteSpace: 'nowrap',
              }}
            >
              <span>{cameraZoomMode === 'wide' ? '🔭' : cameraZoomMode === 'close' ? '🔍' : '🎥'}</span>
              {!isPortraitMobile && (
                <span>{cameraZoomMode === 'wide' ? 'רחב' : cameraZoomMode === 'close' ? 'קרוב' : 'זום'}</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                setShowPetEggs(true);
              }}
              title="כניסה ישירה לבייס החיות ה-3D (2 קומות), ביצים ואלבום"
              style={{
                height: '36px',
                padding: '0 8px',
                borderRadius: '11px',
                border: '1.5px solid #facc15',
                background: 'linear-gradient(135deg, rgba(180,83,9,0.88), rgba(217,119,6,0.88))',
                color: '#fef08a',
                fontSize: '0.7rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '3px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
                whiteSpace: 'nowrap',
              }}
            >
              <span>🏛️</span>
              {!isPortraitMobile && <span>הבייס</span>}
            </button>

            <button
              type="button"
              onClick={() => void handleToggleOrientation()}
              title={isLandscapeView ? 'עבור לתצוגה אנכית (לאורך)' : 'עבור למסך מלא לרוחב'}
              style={{
                height: '36px',
                padding: '0 7px',
                borderRadius: '11px',
                border: '1.5px solid rgba(125,211,252,0.45)',
                background: 'rgba(15, 23, 42, 0.82)',
                backdropFilter: 'blur(6px)',
                color: '#e0f2fe',
                fontSize: '0.68rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '2px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
                whiteSpace: 'nowrap',
              }}
            >
              <span>{isLandscapeView ? '📱' : '🖥️'}</span>
              {!isPortraitMobile && <span>{isLandscapeView ? 'לאורך' : 'לרוחב'}</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                setShowPauseMenu(true);
              }}
              aria-label="תפריט והשהיה"
              style={{
                position: 'relative',
                width: '38px',
                height: '38px',
                borderRadius: '12px',
                border: '1.5px solid rgba(255,255,255,0.28)',
                background: 'rgba(15, 23, 42, 0.82)',
                backdropFilter: 'blur(6px)',
                color: '#ffffff',
                fontSize: '1rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
              }}
            >
              ⏸️
              {claimableDailyQuestsCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: '-4px',
                    right: '-4px',
                    width: '16px',
                    height: '16px',
                    borderRadius: '50%',
                    background: '#ef4444',
                    color: '#ffffff',
                    fontSize: '0.62rem',
                    fontWeight: 900,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {claimableDailyQuestsCount}
                </span>
              )}
            </button>
          </div>

          {/* Portrait Mobile Row 2: Slim Centered Objective Pill (so Row 1 NEVER clips on narrow screens!) */}
          {isPortraitMobile && (
            <div style={{ width: '100%', display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
              <div
                style={{
                  background: portalUnlocked
                    ? 'rgba(5, 150, 105, 0.92)'
                    : isStealthedInBush
                      ? 'rgba(21, 128, 61, 0.9)'
                      : 'rgba(15, 23, 42, 0.82)',
                  backdropFilter: 'blur(6px)',
                  border: portalUnlocked ? '1.5px solid #6ee7b7' : '1.5px solid rgba(250, 204, 21, 0.75)',
                  borderRadius: '999px',
                  padding: '3px 12px',
                  fontSize: '0.72rem',
                  fontWeight: 900,
                  color: '#ffffff',
                  whiteSpace: 'nowrap',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
                }}
              >
                {(() => {
                  if (isStealthedInBush) return '🌿 מוסתר בשיח';
                  const readyPet = stagePets.find(
                    (pt) => !rescuedPetIds.includes(pt.id) && pt.unlockMode === 'keys' && keysCollected >= pt.keysNeeded
                  );
                  if (portalUnlocked) return '🌀 כנס לשער!';
                  if (readyPet) return `🐾 שחרר ${readyPet.emoji}`;
                  if (keysCollected < stageDef.keysRequired) return `🗝️ ${keysCollected}/${stageDef.keysRequired} מפתחות`;
                  return `👑 הבס הבוס!`;
                })()}
              </div>
            </div>
          )}
        </div>

        {/* Live 1v1 PvP Strip (Only shown during active Live PvP matches) */}
        {liveRoom?.mode === 'pvp' && liveRoom.players && (() => {
          const myPl = liveRoom.players[resolvedUidRef.current];
          const oppPl = Object.values(liveRoom.players).find((pl) => pl.uid !== resolvedUidRef.current);
          const myHpVal = typeof myPl?.pvpHp === 'number' ? myPl.pvpHp : LIVE_PVP_MAX_HP;
          const oppHpVal = typeof oppPl?.pvpHp === 'number' ? oppPl.pvpHp : LIVE_PVP_MAX_HP;
          return (
            <div
              style={{
                position: 'absolute',
                top: '54px',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 19,
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <span
                style={{
                  background: 'rgba(15,23,42,0.88)',
                  border: '1.5px solid #f43f5e',
                  borderRadius: '999px',
                  padding: '3px 10px',
                  fontSize: '0.72rem',
                  fontWeight: 900,
                  color: '#fda4af',
                  whiteSpace: 'nowrap',
                }}
              >
                ⚔️ אתה ❤️{myHpVal} vs {oppPl ? `${oppPl.name} ❤️${oppHpVal}` : 'ממתין...'}
              </span>
              {myHpVal < LIVE_PVP_MAX_HP && !liveRoom.pvpWinnerUid && (
                <button
                  type="button"
                  onClick={() => openRechargeModal()}
                  style={{
                    border: '1px solid #4ade80',
                    background: 'rgba(22,163,74,0.9)',
                    color: '#ffffff',
                    borderRadius: '999px',
                    padding: '3px 9px',
                    fontSize: '0.7rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  ❤️ רפא (+2)
                </button>
              )}
            </div>
          );
        })()}

        {/* Cinematic Global Flight Transition when traveling via Zipline/Portal to a New Country! */}
        {worldFlightBanner && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 35,
              background: 'radial-gradient(circle at center, rgba(30,27,75,0.92), rgba(2,6,23,0.98))',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.6rem',
              textAlign: 'center',
              padding: '1.2rem',
            }}
          >
            <div style={{ fontSize: '3.6rem' }}>✈️ {worldFlightBanner.emoji}</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#fde047' }}>
              טס אל {worldFlightBanner.country}!
            </div>
            <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#bae6fd' }}>
              התכונן לצניחה והצלת חיות חדשות! (שלב {worldFlightBanner.stage})
            </div>
          </div>
        )}

        {/* Clean Minimal Fortnite Drop-In HUD (Zero giant box blocking Planet Earth!) */}
        {dropInPhase === 'choosing' && !worldFlightBanner && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 27,
              pointerEvents: 'none',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0 12px max(18px, env(safe-area-inset-bottom))',
            }}
          >
            <div
              style={{
                fontSize: '0.96rem',
                fontWeight: 900,
                color: '#fef08a',
                textShadow: '0 2px 10px rgba(0,0,0,0.92), 0 0 18px rgba(15,23,42,0.9)',
                textAlign: 'center',
              }}
            >
              {countryMeta.flag} {countryMeta.country}
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.45rem',
                pointerEvents: 'auto',
                width: '100%',
                maxWidth: '340px',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  void handleRequestLandscapeFullscreen();
                  startParachuteDrop(stageDef.spawnX, stageDef.spawnY);
                }}
                style={{
                  width: '100%',
                  border: 'none',
                  borderBottom: '4px solid #047857',
                  borderRadius: '16px',
                  padding: '0.82rem',
                  background: 'linear-gradient(135deg, #22c55e, #059669)',
                  color: '#ffffff',
                  fontSize: '1rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: '0 10px 26px rgba(16,185,129,0.55)',
                }}
              >
                ✈️🪂 קפוץ ממטוס החילוץ!
              </button>
              {lastSavedSession && (lastSavedSession.roomId || lastSavedSession.stage === currentStage) && (
                <button
                  type="button"
                  onClick={() => {
                    unlockKidsAudio();
                    playUiTapSound();
                    if (lastSavedSession.roomId && lastSavedSession.roomId !== liveRoomId) {
                      void joinLiveAdventureRoom({
                        roomId: lastSavedSession.roomId,
                        uid: resolvedUidRef.current,
                        name: kidName,
                        heroId: activeHeroId,
                        spawnX: lastSavedSession.x,
                        spawnY: lastSavedSession.y,
                      }).then((res) => {
                        if (res.ok) {
                          setLiveRoomId(res.room.roomId);
                          showHudFeedback(`🟢 חזרת לחדר #${res.room.roomId} ולמקום שהיית!`);
                        }
                      });
                    }
                    playerRef.current.x = lastSavedSession.x;
                    playerRef.current.y = lastSavedSession.y;
                    playerRef.current.targetX = null;
                    playerRef.current.targetY = null;
                    dropInRef.current = { phase: 'landed', progress: 1 };
                    setDropInPhase('landed');
                    showHudFeedback('📍 חזרת בדיוק למקום שהיית בו!');
                  }}
                  style={{
                    width: '100%',
                    border: '1.5px solid #38bdf8',
                    borderRadius: '14px',
                    padding: '0.62rem 0.75rem',
                    background: 'rgba(14,165,233,0.22)',
                    color: '#e0f2fe',
                    fontSize: '0.82rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  {lastSavedSession.roomId
                    ? `🔄 חזור לחדר #${lastSavedSession.roomId} ולמקום שהיית`
                    : '📍 חזור בדיוק למקום שהיית (דלג על צניחה)'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Dramatic Fortnite / Brawl Stars Stage Boss Health Bar at Top of Screen! */}
        {bossHudState && bossHudState.hp > 0 && (
          <div
            style={{
              position: 'absolute',
              top: isPortraitMobile ? '84px' : '54px',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 21,
              width: 'min(290px, 76vw)',
              background: 'rgba(15, 23, 42, 0.88)',
              backdropFilter: 'blur(6px)',
              border: '1.5px solid #f43f5e',
              borderRadius: '14px',
              padding: '5px 10px',
              boxShadow: '0 6px 20px rgba(244,63,94,0.4)',
              pointerEvents: 'none',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 900, marginBottom: '3px' }}>
              <span style={{ color: '#fde047' }}>👑 {bossHudState.name}</span>
              <span dir="ltr" style={{ color: '#fda4af' }}>
                {bossHudState.hp} / {bossHudState.maxHp} ❤️
              </span>
            </div>
            <div style={{ height: '8px', borderRadius: '999px', background: 'rgba(255,255,255,0.16)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${Math.max(2, Math.min(100, (bossHudState.hp / Math.max(1, bossHudState.maxHp)) * 100))}%`,
                  height: '100%',
                  borderRadius: '999px',
                  background: 'linear-gradient(90deg, #ef4444, #f97316, #facc15)',
                  transition: 'width 0.2s ease',
                }}
              />
            </div>
          </div>
        )}

        {/* Transient Purchase / Event Toast */}
        {purchaseToast && (
          <div
            style={{
              position: 'absolute',
              top: '56px',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 21,
              background: 'rgba(5, 150, 105, 0.94)',
              border: '1px solid #6ee7b7',
              borderRadius: '999px',
              padding: '4px 14px',
              fontSize: '0.74rem',
              fontWeight: 900,
              color: '#ffffff',
              whiteSpace: 'nowrap',
              boxShadow: '0 6px 18px rgba(0,0,0,0.4)',
            }}
          >
            {purchaseToast}
          </div>
        )}

        {/* Dramatic Roblox 3-2-1 Mission Start Countdown! */}
        {countdownVal !== null && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 30,
              background: 'rgba(2, 6, 23, 0.72)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              pointerEvents: 'none',
            }}
          >
            <div style={{ fontSize: '4.5rem', fontWeight: 900, color: '#fde047', textShadow: '0 0 30px rgba(250,204,21,0.8)', lineHeight: 1 }}>
              {countdownVal}
            </div>
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#ffffff', background: 'rgba(30,27,75,0.92)', padding: '6px 16px', borderRadius: '999px', border: '1.5px solid #38bdf8' }}>
              🎯 עקוב אחרי החיצים הזוהרים והצל {stagePets.length} חיות!
            </div>
          </div>
        )}

        {/* Brawl Stars Dual-Stick Controls: Hidden during Pre-Drop Orbit ('choosing') so ZERO buttons ever overlap! */}
        {dropInPhase !== 'choosing' && (
        <div
          style={{
            position: 'absolute',
            bottom: 'max(14px, env(safe-area-inset-bottom))',
            left: '14px',
            right: '14px',
            zIndex: 20,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            pointerEvents: 'none',
          }}
        >
          {/* Right thumb (in RTL): Only shown once landed so Sky-Dive stays clean (left joystick steers parachute!) */}
          <div
            style={{
              display: dropInPhase === 'landed' ? 'flex' : 'none',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: '0.5rem',
              pointerEvents: 'auto',
            }}
          >
            {/* Active 1-Tap Companion Pet Superpower Trigger Button! */}
            {activePetDef && (() => {
              const remainMs = Math.max(0, petPowerReadyAt - Date.now());
              const isReady = remainMs <= 0;
              const remainSec = Math.ceil(remainMs / 1000);
              return (
                <button
                  type="button"
                  disabled={!isReady}
                  onClick={() => {
                    if (!isReady || stateRef.current.paused) return;
                    unlockKidsAudio();
                    playDragonFireMatchSound(4);
                    const nowMs = Date.now();
                    setPetPowerReadyAt(nowMs + 14000);
                    const iv = window.setInterval(() => {
                      setPetPowerTick((n) => n + 1);
                      if (Date.now() >= nowMs + 14200) window.clearInterval(iv);
                    }, 1000);
                    const p = playerRef.current;
                    const sp = activePetDef.superpowerType;
                    if (sp === 'shield_guard') {
                      setShieldHitsLeft((s) => Math.max(s, 2));
                      for (const en of worldRef.current.enemies) {
                        if (!en.defeated && Math.hypot(en.x - p.x, en.y - p.y) < 220) {
                          const ang = Math.atan2(en.y - p.y, en.x - p.x);
                          en.x = Math.max(40, Math.min(WORLD_WIDTH - 40, en.x + Math.cos(ang) * 90));
                          en.y = Math.max(40, Math.min(WORLD_HEIGHT - 40, en.y + Math.sin(ang) * 90));
                        }
                      }
                      showHudFeedback(`🛡️ ${activePetDef.name}: מגן + גל הדף העיף מפלצות!`);
                    } else if (sp === 'frost_slow') {
                      enemiesFrozenUntilRef.current = nowMs + 4200;
                      showHudFeedback(`❄️ ${activePetDef.name}: גל הקפאה! כל האויבים קפואים ל-4 שניות!`);
                    } else if (sp === 'speed_dash') {
                      petTurboUntilRef.current = nowMs + 5000;
                      p.invulnUntil = Math.max(p.invulnUntil, nowMs + 2200);
                      showHudFeedback(`💨 ${activePetDef.name}: טורבו ריצה +55% ל-5 שניות!`);
                    } else if (sp === 'coin_magnet' || sp === 'treasure_radar') {
                      let pulled = 0;
                      for (const ch of worldRef.current.chests) {
                        if (!ch.opened && !ch.requiresQuizKey && Math.hypot(ch.x - p.x, ch.y - p.y) < 340) {
                          grantChestRewards(ch, 1);
                          pulled += 1;
                        }
                      }
                      setCoins((c) => c + 25);
                      setSessionCoinsEarned((s) => s + 25);
                      setCoinFlyBurst((n) => n + 1);
                      showHudFeedback(
                        pulled > 0
                          ? `🧲 ${activePetDef.name}: שאב ${pulled} תיבות אוצר + 25 🪙!`
                          : `🧲 ${activePetDef.name}: גל מגנט אסף +25 🪙!`
                      );
                    } else if (sp === 'heal_aura') {
                      setHp((h) => Math.min(5, h + 2));
                      setShieldHitsLeft((s) => Math.max(s, 1));
                      showHudFeedback(`💚 ${activePetDef.name}: הילת ריפוי +2 ❤️ ומגן!`);
                    } else if (sp === 'fire_bolt' || sp === 'cosmic_nova') {
                      if (sp === 'cosmic_nova') {
                        enemiesFrozenUntilRef.current = nowMs + 3500;
                        setShieldHitsLeft((s) => Math.max(s, 2));
                      }
                      const targets = worldRef.current.enemies
                        .filter((en) => !en.defeated)
                        .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))
                        .slice(0, 3);
                      targets.forEach((en) => {
                        const ang = Math.atan2(en.y - p.y, en.x - p.x);
                        projectilesRef.current.push({
                          id: `pet_burst_${Date.now()}_${Math.random()}`,
                          x: p.x,
                          y: p.y,
                          vx: Math.cos(ang) * 11,
                          vy: Math.sin(ang) * 11,
                          color: activePetDef.auraColor,
                          damage: Math.max(3, activePetDef.autoAttackDamage + 1),
                          life: 48,
                        });
                      });
                      showHudFeedback(
                        sp === 'cosmic_nova'
                          ? `🌈 ${activePetDef.name}: כוח אומגה! הקפאה + מגן + 3 כדורי אש!`
                          : `🔥 ${activePetDef.name}: מטח אש עוצמתי על האויבים!`
                      );
                    }
                  }}
                  title={`${activePetDef.name} — ${activePetDef.superpowerName}`}
                  style={{
                    border: `2px solid ${isReady ? activePetDef.auraColor : 'rgba(148,163,184,0.4)'}`,
                    borderRadius: '999px',
                    padding: '6px 11px',
                    background: isReady
                      ? `linear-gradient(135deg, rgba(15,23,42,0.92), ${activePetDef.auraColor}66)`
                      : 'rgba(15, 23, 42, 0.72)',
                    color: isReady ? '#ffffff' : '#94a3b8',
                    fontSize: '0.82rem',
                    fontWeight: 900,
                    cursor: isReady ? 'pointer' : 'default',
                    boxShadow: isReady ? `0 0 20px ${activePetDef.auraColor}99` : 'none',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <span>{activePetDef.emoji}</span>
                  <span>
                    {isReady
                      ? activePetDef.superpowerName.split(' ')[0]
                      : `${remainSec}`}
                  </span>
                </button>
              );
            })()}

            {/* Fortnite-style Enter / Exit Vehicle Button! */}
            {(activeVehicle !== 'walk' || nearbyVehiclePrompt) && (
              <button
                type="button"
                onClick={() => {
                  unlockKidsAudio();
                  if (activeVehicle !== 'walk') {
                    // Park vehicle right next to player so they can hop back in anytime!
                    const parkX = Math.max(60, Math.min(WORLD_WIDTH - 60, playerRef.current.x + 44));
                    const parkY = Math.max(60, Math.min(WORLD_HEIGHT - 60, playerRef.current.y));
                    if (activeVehicle === 'jeep') {
                      parkedVehiclesRef.current.jeep = { x: parkX, y: parkY };
                    } else if (activeVehicle === 'heli') {
                      parkedVehiclesRef.current.heli = { x: parkX, y: parkY };
                    }
                    setActiveVehicle('walk');
                    playUiTapSound();
                    showHudFeedback('🚶 יצאת מהרכב! אפשר לחזור אליו בכל רגע');
                  } else if (nearbyVehiclePrompt === 'jeep') {
                    setActiveVehicle('jeep');
                    setFuel(100);
                    setNearbyVehiclePrompt(null);
                    playVictoryFanfareSound();
                    showHudFeedback('🚙 עלית על ג׳יפ הספורט! לחץ "צא מהרכב" כדי לרדת');
                  } else if (nearbyVehiclePrompt === 'heli') {
                    setActiveVehicle('heli');
                    setFuel(100);
                    setNearbyVehiclePrompt(null);
                    playVictoryFanfareSound();
                    showHudFeedback('🚁 המראת במסוק 3D! אפשר לטוס מעל הנהר!');
                  }
                }}
                style={{
                  height: '42px',
                  padding: '0 14px',
                  borderRadius: '999px',
                  border: activeVehicle !== 'walk' ? '2px solid #fdba74' : '2px solid #86efac',
                  background:
                    activeVehicle !== 'walk'
                      ? 'linear-gradient(135deg, rgba(234,88,12,0.95), rgba(194,65,12,0.96))'
                      : 'linear-gradient(135deg, rgba(22,163,74,0.96), rgba(5,150,105,0.96))',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.32rem',
                  boxShadow:
                    activeVehicle !== 'walk'
                      ? '0 6px 18px rgba(234,88,12,0.55)'
                      : '0 6px 22px rgba(34,197,94,0.65)',
                }}
              >
                <span>
                  {activeVehicle !== 'walk'
                    ? '🚪'
                    : nearbyVehiclePrompt === 'heli'
                      ? '🚁'
                      : getRescueCountryMeta(currentStage).isWaterWorld
                        ? '🚤'
                        : '🚙'}
                </span>
                <span>
                  {activeVehicle !== 'walk'
                    ? 'צא מהרכב'
                    : nearbyVehiclePrompt === 'heli'
                      ? 'עלה למסוק'
                      : getRescueCountryMeta(currentStage).isWaterWorld
                        ? 'עלה לסירה'
                        : 'עלה לג׳יפ'}
                </span>
              </button>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <button
                type="button"
                onClick={() => {
                  unlockKidsAudio();
                  jumpTriggerRef.current += 1;
                  playUiTapSound();
                }}
                style={{
                  height: '40px',
                  padding: '0 11px',
                  borderRadius: '999px',
                  border: '2px solid #86efac',
                  background: 'linear-gradient(135deg, rgba(22,163,74,0.94), rgba(5,150,105,0.95))',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.22rem',
                  boxShadow: '0 6px 16px rgba(0,0,0,0.4)',
                }}
              >
                <span>⬆️</span>
                <span>קפוץ</span>
              </button>

              <button
                type="button"
                onClick={handleInteractNearestChest}
                style={{
                  height: '40px',
                  padding: '0 12px',
                  borderRadius: '999px',
                  border: '2px solid #fde047',
                  background: 'linear-gradient(135deg, rgba(245,158,11,0.92), rgba(217,119,6,0.94))',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.76rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                  boxShadow: '0 6px 16px rgba(0,0,0,0.4)',
                }}
              >
                <span>🎁</span>
                <span>תיבה</span>
              </button>

              <button
                type="button"
                onClick={handleBuildDefensiveWall}
                style={{
                  height: '40px',
                  padding: '0 10px',
                  borderRadius: '999px',
                  border: '2px solid #7dd3fc',
                  background: 'linear-gradient(135deg, rgba(2,132,199,0.92), rgba(3,105,161,0.94))',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.73rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.22rem',
                  boxShadow: '0 6px 16px rgba(0,0,0,0.4)',
                }}
              >
                <span>🧱</span>
                <span>בנה</span>
              </button>

              <button
                type="button"
                onClick={handlePlantTnt}
                style={{
                  height: '40px',
                  padding: '0 10px',
                  borderRadius: '999px',
                  border: tntCount > 0 ? '2px solid #fca5a5' : '1.5px solid rgba(255,255,255,0.25)',
                  background:
                    tntCount > 0
                      ? 'linear-gradient(135deg, rgba(220,38,38,0.94), rgba(153,27,27,0.95))'
                      : 'rgba(15, 23, 42, 0.7)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.73rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.22rem',
                  boxShadow: '0 6px 16px rgba(0,0,0,0.4)',
                }}
              >
                <span>💣</span>
                <span>TNT ({tntCount})</span>
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              {/* Brawl Stars Drag-to-Aim Fire Joystick (Tap = Auto-Aim, Drag = 360° 3D Laser Sight!) */}
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  unlockKidsAudio();
                  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                  aimDragOriginRef.current = { x: e.clientX, y: e.clientY, dragged: false };
                }}
                onPointerMove={(e) => {
                  const orig = aimDragOriginRef.current;
                  if (!orig) return;
                  const dx = e.clientX - orig.x;
                  const dy = e.clientY - orig.y;
                  const dist = Math.hypot(dx, dy);
                  const maxR = 34;
                  if (dist > 10) {
                    orig.dragged = true;
                    const ang = Math.atan2(dy, dx);
                    aimStateRef.current = { active: true, angle: ang };
                    const clamped = Math.min(maxR, dist);
                    setAimKnob({ x: Math.cos(ang) * clamped, y: Math.sin(ang) * clamped });
                  } else {
                    aimStateRef.current.active = false;
                    setAimKnob({ x: 0, y: 0 });
                  }
                }}
                onPointerUp={() => {
                  const orig = aimDragOriginRef.current;
                  aimDragOriginRef.current = null;
                  const wasDragged = Boolean(orig?.dragged && aimStateRef.current.active);
                  const chosenAngle = aimStateRef.current.angle;
                  aimStateRef.current.active = false;
                  setAimKnob({ x: 0, y: 0 });
                  handleFireWeapon(wasDragged ? chosenAngle : undefined);
                }}
                onPointerCancel={() => {
                  aimDragOriginRef.current = null;
                  aimStateRef.current.active = false;
                  setAimKnob({ x: 0, y: 0 });
                }}
                style={{
                  position: 'relative',
                  width: '84px',
                  height: '84px',
                  borderRadius: '50%',
                  border: aimStateRef.current.active
                    ? '3px solid #fde047'
                    : '2.5px solid rgba(125,211,252,0.75)',
                  background: 'rgba(15, 23, 42, 0.45)',
                  backdropFilter: 'blur(4px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  touchAction: 'none',
                  userSelect: 'none',
                  cursor: 'pointer',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
                }}
              >
                <div
                  style={{
                    transform: `translate(${aimKnob.x}px, ${aimKnob.y}px)`,
                    width: '62px',
                    height: '62px',
                    borderRadius: '50%',
                    border: '2.5px solid rgba(255,255,255,0.9)',
                    background:
                      ammo > 0
                        ? 'linear-gradient(135deg, rgba(14,165,233,0.95), rgba(37,99,235,0.95))'
                        : 'linear-gradient(135deg, rgba(220,38,38,0.95), rgba(153,27,27,0.95))',
                    color: '#ffffff',
                    fontWeight: 900,
                    fontSize: '0.7rem',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  <span style={{ fontSize: '1.15rem', lineHeight: 1 }}>{ammo > 0 ? weaponDef.emoji : '⚡'}</span>
                  <span>{ammo > 0 ? `ירה (${ammo})` : 'טען!'}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleTriggerSuperPower}
                disabled={superCharge < 100}
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '50%',
                  border: superCharge >= 100 ? '3px solid #fde047' : '2px solid rgba(255,255,255,0.28)',
                  background:
                    superCharge >= 100
                      ? 'linear-gradient(135deg, #facc15, #f97316)'
                      : 'rgba(15, 23, 42, 0.72)',
                  color: superCharge >= 100 ? '#0f172a' : '#cbd5e1',
                  fontWeight: 900,
                  fontSize: '0.66rem',
                  cursor: superCharge >= 100 ? 'pointer' : 'not-allowed',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: superCharge >= 100 ? '0 0 22px rgba(250,204,21,0.85)' : '0 4px 12px rgba(0,0,0,0.35)',
                }}
              >
                <span style={{ fontSize: '1rem', lineHeight: 1 }}>⚡</span>
                <span>{superCharge >= 100 ? 'SUPER' : `${superCharge}%`}</span>
              </button>
            </div>
          </div>

          {/* Left thumb (in RTL): Authentic Brawl Stars 360° Movement Joystick (+ Optional Race Freeze above) */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.45rem', pointerEvents: 'auto' }}>
            {liveRoom?.mode === 'race' &&
              liveRoom.players &&
              Object.values(liveRoom.players).some((pl) => pl.uid !== resolvedUidRef.current) && (
                <button
                  type="button"
                  disabled={Date.now() < freezeCooldownUntil}
                  onClick={() => {
                    const opp = Object.values(liveRoom.players || {}).find(
                      (pl) => pl.uid !== resolvedUidRef.current
                    );
                    if (!opp || !liveRoomId) return;
                    playUiTapSound();
                    setFreezeCooldownUntil(Date.now() + 8000);
                    void sendLiveFreezeBubble(liveRoomId, opp.uid);
                    addFloat(playerRef.current.x, playerRef.current.y - 36, `❄️ הקפאת את ${opp.name}!`, '#38bdf8');
                  }}
                  style={{
                    height: '40px',
                    padding: '0 12px',
                    borderRadius: '999px',
                    border: '2px solid #7dd3fc',
                    background: Date.now() < freezeCooldownUntil ? 'rgba(15,23,42,0.6)' : 'rgba(14,165,233,0.9)',
                    color: '#ffffff',
                    fontSize: '0.72rem',
                    fontWeight: 900,
                    cursor: Date.now() < freezeCooldownUntil ? 'not-allowed' : 'pointer',
                  }}
                >
                  ❄️ הקפא
                </button>
              )}

            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                unlockKidsAudio();
                (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                moveDragOriginRef.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerMove={(e) => {
                const orig = moveDragOriginRef.current;
                if (!orig) return;
                const dx = e.clientX - orig.x;
                const dy = e.clientY - orig.y;
                const dist = Math.hypot(dx, dy);
                const maxR = 34;
                if (dist > 2) {
                  const ang = Math.atan2(dy, dx);
                  const clamped = Math.min(maxR, dist);
                  joyMoveRef.current = { dx: Math.cos(ang), dy: Math.sin(ang) };
                  setMoveKnob({ x: Math.cos(ang) * clamped, y: Math.sin(ang) * clamped });
                } else {
                  joyMoveRef.current = { dx: 0, dy: 0 };
                  setMoveKnob({ x: 0, y: 0 });
                }
              }}
              onPointerUp={() => {
                moveDragOriginRef.current = null;
                joyMoveRef.current = { dx: 0, dy: 0 };
                setMoveKnob({ x: 0, y: 0 });
              }}
              onPointerCancel={() => {
                moveDragOriginRef.current = null;
                joyMoveRef.current = { dx: 0, dy: 0 };
                setMoveKnob({ x: 0, y: 0 });
              }}
              style={{
                width: '92px',
                height: '92px',
                borderRadius: '50%',
                border: '2.5px solid rgba(255,255,255,0.35)',
                background: 'rgba(15, 23, 42, 0.42)',
                backdropFilter: 'blur(4px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                touchAction: 'none',
                userSelect: 'none',
                boxShadow: '0 8px 22px rgba(0,0,0,0.35)',
              }}
            >
              <div
                style={{
                  transform: `translate(${moveKnob.x}px, ${moveKnob.y}px)`,
                  width: '44px',
                  height: '44px',
                  borderRadius: '50%',
                  background: 'radial-gradient(circle, rgba(255,255,255,0.92), rgba(148,163,184,0.85))',
                  border: '2px solid #ffffff',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
                  pointerEvents: 'none',
                }}
              />
            </div>
          </div>
        </div>
        )}
      </div>

      {/* Clean Pause & Secondary Actions Drawer */}
      {showPauseMenu && (
        <CalendarKidsAdventurePauseMenu
          stageNumber={currentStage}
          stageTitle={`הצל את ${stageDef.rescueTargetName}`}
          coins={coins}
          xpEarned={displayedFinalXp}
          aiPartnerEnabled={aiPartnerEnabled}
          liveRoomId={liveRoomId}
          claimableDailyQuestsCount={claimableDailyQuestsCount}
          hasBackToLobby={Boolean(onBackToLobby)}
          onResume={() => setShowPauseMenu(false)}
          onOpenLobby={() => {
            setShowPauseMenu(false);
            if (onBackToLobby) {
              void handleExitAndSave().then(() => onBackToLobby());
            } else {
              void handleExitAndSave();
            }
          }}
          onOpenGarage={() => setShowGarage(true)}
          onOpenSkins={() => setShowSkins(true)}
          onOpenPetEggs={() => setShowPetEggs(true)}
          onOpenDailyQuests={() => setShowDailyQuests(true)}
          onOpenLiveLobby={() => setShowLiveLobby(true)}
          onToggleAiPartner={() => setAiPartnerEnabled((v) => !v)}
          onRequestLandscape={() => void handleRequestLandscapeFullscreen()}
          onExitAndSave={() => {
            setShowPauseMenu(false);
            void handleExitAndSave();
          }}
        />
      )}

      {/* Stage Hub has been promoted to the ONE Central Lobby in SmartCalendarWidget (zero duplication!) */}

      {/* CHALLENGE STAGE FAILED / RETRY OVERLAY (Real Stakes in Nightmare Stage!) */}
      {challengeFailedReason && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1000004, background: 'rgba(2,6,23,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
        >
          <div
            style={{ width: '100%', maxWidth: '390px', borderRadius: '24px', background: 'linear-gradient(180deg, #4c0519, #0f172a)', border: '2px solid #f43f5e', padding: '1.25rem', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}
          >
            <div style={{ fontSize: '3rem' }}>💀🔥</div>
            <div style={{ fontSize: '1.16rem', fontWeight: 900, color: '#fda4af' }}>
              פרק האתגר קשה במיוחד!
            </div>
            <div style={{ fontSize: '0.84rem', color: '#e2e8f0', fontWeight: 800 }}>
              {challengeFailedReason}
            </div>
            <button
              type="button"
              onClick={() => loadStageWorld(currentStage, false)}
              style={{
                border: 'none',
                borderBottom: '4px solid #9f1239',
                borderRadius: '15px',
                padding: '0.8rem',
                background: 'linear-gradient(135deg, #f43f5e, #e11d48)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.96rem',
                cursor: 'pointer',
              }}
            >
              🔄 נסה שוב את שלב {currentStage}!
            </button>
            <button
              type="button"
              onClick={() => {
                setChallengeFailedReason(null);
                if (onBackToLobby) {
                  void handleExitAndSave().then(() => onBackToLobby());
                } else {
                  void handleExitAndSave();
                }
              }}
              style={{
                border: '1px solid rgba(255,255,255,0.22)',
                borderRadius: '13px',
                padding: '0.62rem',
                background: 'rgba(255,255,255,0.08)',
                color: '#e2e8f0',
                fontWeight: 800,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              🎭 חזור לבמה (לשדרג או להזמין חבר)
            </button>
          </div>
        </div>
      )}

      {/* STAGE CLEAR / RESCUE CELEBRATION OVERLAY */}
      {stageClearBanner && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1000002, background: 'rgba(2,6,23,0.88)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
        >
          <div
            style={{ width: '100%', maxWidth: '410px', borderRadius: '24px', background: 'linear-gradient(180deg, #1e1b4b, #0f172a)', border: '2px solid #facc15', padding: '1.25rem', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.35rem', fontSize: '2.1rem' }}>
              {stagePets.map((pt) => (
                <span key={pt.id}>{pt.emoji}</span>
              ))}
            </div>
            <div style={{ fontSize: '1.18rem', fontWeight: 900, color: '#fde047' }}>
              כל הכבוד {kidName}! הצלת {stagePets.length}/{stagePets.length} חיות! 🏆
            </div>
            <div
              style={{
                background: 'rgba(255,255,255,0.07)',
                border: '1px solid rgba(250,204,21,0.35)',
                borderRadius: '14px',
                padding: '0.6rem 0.75rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.3rem',
                fontSize: '0.78rem',
                fontWeight: 800,
              }}
            >
              <div style={{ color: '#fde047', fontWeight: 900 }}>
                👑 MVP של המשימה: {playerBossDamageRef.current >= aiPartnerRef.current.bossDamage ? kidName : aiPartnerRef.current.name}!
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-around', color: '#cbd5e1', fontSize: '0.72rem' }}>
                <span>🐲 הוצלו: {stagePets.length}</span>
                <span>⚔️ נזק לבוס: {playerBossDamageRef.current}</span>
                <span>⚡ מילים נכונות: {correctWordsRef.current.size}</span>
              </div>
            </div>
            <div style={{ fontSize: '0.95rem', color: '#a7f3d0', fontWeight: 900 }}>
              +{Math.max(180, sessionCoinsEarned)} 🪙 מטבעות • +{displayedFinalXp} ⭐ XP נצברו!
            </div>
            <button
              type="button"
              onClick={() => {
                const nextStage = currentStage + 1;
                persistPurchaseImmediately(coins, buildProgressSnapshot(nextStage), `שלב ${nextStage}`);
                loadStageWorld(nextStage);
              }}
              style={{
                border: 'none',
                borderBottom: '4px solid #047857',
                borderRadius: '15px',
                padding: '0.8rem',
                background: 'linear-gradient(135deg, #10b981, #059669)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.96rem',
                cursor: 'pointer',
              }}
            >
              🚀 עבור לשלב {currentStage + 1} ({getStageDef(currentStage + 1).difficultyLabel})!
            </button>
            <button
              type="button"
              onClick={handleExitAndSave}
              style={{
                border: '1px solid rgba(255,255,255,0.22)',
                borderRadius: '13px',
                padding: '0.58rem',
                background: 'rgba(255,255,255,0.08)',
                color: '#cbd5e1',
                fontWeight: 800,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              שמור פרסים וחזור ליומן
            </button>
          </div>
        </div>
      )}

      {/* GARAGE: 5 CAR UPGRADES + VEHICLES + WEAPONS */}
      {showGarage && (
        <div
          onClick={() => setShowGarage(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 1000000, background: 'rgba(2,6,23,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: '430px', maxHeight: '85dvh', overflowY: 'auto', borderRadius: '22px', background: '#0f172a', border: '2px solid #8b5cf6', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 900, fontSize: '0.98rem' }}>🔧 מוסך ושדרוגי Roblox (🪙 {coins})</div>
              <button type="button" onClick={() => setShowGarage(false)} style={{ border: 'none', background: 'rgba(255,255,255,0.12)', color: '#fff', borderRadius: '50%', width: '28px', height: '28px', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.35rem', background: 'rgba(255,255,255,0.06)', padding: '0.2rem', borderRadius: '12px' }}>
              {[
                { id: 'upgrades', label: `🚀 תוספות (${ADVENTURE_UPGRADES.length})` },
                { id: 'vehicles', label: `🏎️🛸 רכבים (${ADVENTURE_VEHICLES.length})` },
                { id: 'weapons', label: `⚡🌌 נשקים (${ADVENTURE_WEAPONS.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setGarageTab(t.id as any)}
                  style={{
                    border: 'none',
                    borderRadius: '9px',
                    padding: '0.4rem 0.25rem',
                    fontSize: '0.74rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    background: garageTab === t.id ? '#7c3aed' : 'transparent',
                    color: garageTab === t.id ? '#ffffff' : '#94a3b8',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {garageTab === 'upgrades' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {ADVENTURE_UPGRADES.map((u) => {
                  const owned = unlockedUpgrades.includes(u.id);
                  const rMeta = ADVENTURE_RARITY_META[u.rarity];
                  return (
                    <button
                      key={u.id}
                      type="button"
                      disabled={owned || coins < u.costCoins}
                      onClick={() => {
                        if (owned || coins < u.costCoins) return;
                        const nextCoins = coins - u.costCoins;
                        const nextUpgrades = [...unlockedUpgrades, u.id];
                        setCoins(nextCoins);
                        setUnlockedUpgrades(nextUpgrades);
                        if (u.id === 'galaxy_shield') setShieldHitsLeft(8);
                        else if (u.id === 'fire_shield') setShieldHitsLeft((s) => Math.max(s, 6));
                        else if (u.id === 'diamond_shield') setShieldHitsLeft((s) => Math.max(s, 5));
                        else if (u.id === 'plasma_bumper') setShieldHitsLeft((s) => Math.max(s, 3));
                        playVictoryFanfareSound();
                        persistPurchaseImmediately(
                          nextCoins,
                          { ...buildProgressSnapshot(), unlockedUpgrades: nextUpgrades },
                          u.name
                        );
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        padding: '0.62rem 0.75rem',
                        borderRadius: '14px',
                        border: owned ? '1.5px solid #4ade80' : `1.5px solid ${rMeta.border}`,
                        background: owned ? 'rgba(16,185,129,0.18)' : rMeta.bg,
                        color: '#ffffff',
                        cursor: owned || coins < u.costCoins ? 'default' : 'pointer',
                        textAlign: 'right',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 900, fontSize: '0.84rem' }}>{u.name}</span>
                          <span style={{ fontSize: '0.6rem', fontWeight: 900, padding: '1px 6px', borderRadius: '999px', border: `1px solid ${rMeta.border}`, color: rMeta.color }}>
                            {rMeta.label}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#cbd5e1', marginTop: '2px' }}>{u.description}</div>
                      </div>
                      <span style={{ fontWeight: 900, fontSize: '0.78rem', color: owned ? '#4ade80' : '#fde047', whiteSpace: 'nowrap' }}>
                        {owned ? '✅ פעיל' : `🪙 ${u.costCoins}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {garageTab === 'vehicles' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {ADVENTURE_VEHICLES.map((v) => {
                  const owned = unlockedVehicles.includes(v.id);
                  const equipped = activeVehicle === v.id;
                  const rMeta = ADVENTURE_RARITY_META[v.rarity];
                  const lv = Math.max(1, Number(itemLevels[v.id] || 1));
                  const isMaxLv = lv >= MAX_ITEM_LEVEL;
                  const upgCost = getItemUpgradeCost(v.unlockCostCoins, lv);
                  const effSpeed = getVehicleSpeedAtLevel(v.speedMultiplier, lv);
                  return (
                    <div
                      key={v.id}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.35rem',
                        padding: '0.6rem 0.75rem',
                        borderRadius: '14px',
                        border: equipped ? '2px solid #facc15' : `1.5px solid ${rMeta.border}`,
                        background: equipped ? 'rgba(250,204,21,0.18)' : rMeta.bg,
                        color: '#ffffff',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (owned) {
                            setActiveVehicle(v.id);
                            persistPurchaseImmediately(
                              coins,
                              { ...buildProgressSnapshot(), activeVehicle: v.id },
                              v.name
                            );
                            setShowGarage(false);
                          } else if (coins >= v.unlockCostCoins) {
                            const nextCoins = coins - v.unlockCostCoins;
                            const nextVehicles = [...unlockedVehicles, v.id];
                            setCoins(nextCoins);
                            setUnlockedVehicles(nextVehicles);
                            setActiveVehicle(v.id);
                            playVictoryFanfareSound();
                            persistPurchaseImmediately(
                              nextCoins,
                              { ...buildProgressSnapshot(), unlockedVehicles: nextVehicles, activeVehicle: v.id },
                              v.name
                            );
                            setShowGarage(false);
                          }
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          color: '#ffffff',
                          cursor: 'pointer',
                          width: '100%',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontSize: '1.4rem' }}>{v.emoji}</span>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 900, fontSize: '0.86rem' }}>{v.name}</span>
                              <span style={{ fontSize: '0.6rem', fontWeight: 900, padding: '1px 6px', borderRadius: '999px', border: `1px solid ${rMeta.border}`, color: rMeta.color }}>
                                {rMeta.label}
                              </span>
                              {owned && v.id !== 'walk' && (
                                <span style={{ fontSize: '0.6rem', fontWeight: 900, padding: '1px 6px', borderRadius: '999px', background: isMaxLv ? 'linear-gradient(90deg,#ec4899,#facc15)' : 'rgba(56,189,248,0.22)', color: isMaxLv ? '#0f172a' : '#7dd3fc' }}>
                                  {isMaxLv ? 'Lv.10 MAX 🌈' : `Lv.${lv}`}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.68rem', color: '#cbd5e1' }}>
                              מהירות ×{effSpeed} {v.canFlyOverWater ? '• עף מעל נהרות! ✈️' : ''}
                            </div>
                          </div>
                        </div>
                        <span style={{ fontWeight: 900, fontSize: '0.78rem', color: owned ? '#4ade80' : '#fde047', whiteSpace: 'nowrap' }}>
                          {equipped ? '✅ מצויד' : owned ? 'בחר' : `🪙 ${v.unlockCostCoins.toLocaleString('he-IL')}`}
                        </span>
                      </button>
                      {owned && v.id !== 'walk' && !isMaxLv && (
                        <button
                          type="button"
                          disabled={coins < upgCost}
                          onClick={() => {
                            if (coins < upgCost) return;
                            const nextCoins = coins - upgCost;
                            const nextLevels = { ...itemLevels, [v.id]: lv + 1 };
                            setCoins(nextCoins);
                            setItemLevels(nextLevels);
                            playVictoryFanfareSound();
                            persistPurchaseImmediately(
                              nextCoins,
                              { ...buildProgressSnapshot(), itemLevels: nextLevels },
                              `${v.name} Lv.${lv + 1}`
                            );
                          }}
                          style={{
                            border: 'none',
                            borderRadius: '9px',
                            padding: '0.32rem 0.6rem',
                            background: coins >= upgCost ? 'rgba(56,189,248,0.28)' : 'rgba(15,23,42,0.45)',
                            color: coins >= upgCost ? '#bae6fd' : '#64748b',
                            fontSize: '0.7rem',
                            fontWeight: 900,
                            cursor: coins >= upgCost ? 'pointer' : 'not-allowed',
                            alignSelf: 'flex-end',
                          }}
                        >
                          ⬆️ שדרג ל-Lv.{lv + 1} (🪙 {upgCost.toLocaleString('he-IL')})
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {garageTab === 'weapons' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {ADVENTURE_WEAPONS.map((w) => {
                  const owned = unlockedWeapons.includes(w.id);
                  const equipped = activeWeapon === w.id;
                  const rMeta = ADVENTURE_RARITY_META[w.rarity];
                  const lv = Math.max(1, Number(itemLevels[w.id] || 1));
                  const isMaxLv = lv >= MAX_ITEM_LEVEL;
                  const upgCost = getItemUpgradeCost(w.unlockCostCoins, lv);
                  const effDmg = getWeaponDamageAtLevel(w.damage, lv);
                  return (
                    <div
                      key={w.id}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.35rem',
                        padding: '0.6rem 0.75rem',
                        borderRadius: '14px',
                        border: equipped ? '2px solid #facc15' : `1.5px solid ${rMeta.border}`,
                        background: equipped ? 'rgba(250,204,21,0.18)' : rMeta.bg,
                        color: '#ffffff',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (owned) {
                            setActiveWeapon(w.id);
                            persistPurchaseImmediately(
                              coins,
                              { ...buildProgressSnapshot(), activeWeapon: w.id },
                              w.name
                            );
                            setShowGarage(false);
                          } else if (coins >= w.unlockCostCoins) {
                            const nextCoins = coins - w.unlockCostCoins;
                            const nextWeapons = [...unlockedWeapons, w.id];
                            setCoins(nextCoins);
                            setUnlockedWeapons(nextWeapons);
                            setActiveWeapon(w.id);
                            playVictoryFanfareSound();
                            persistPurchaseImmediately(
                              nextCoins,
                              { ...buildProgressSnapshot(), unlockedWeapons: nextWeapons, activeWeapon: w.id },
                              w.name
                            );
                            setShowGarage(false);
                          }
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          color: '#ffffff',
                          cursor: 'pointer',
                          width: '100%',
                        }}
                      >
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 900, fontSize: '0.86rem' }}>{w.name}</span>
                            <span style={{ fontSize: '0.6rem', fontWeight: 900, padding: '1px 6px', borderRadius: '999px', border: `1px solid ${rMeta.border}`, color: rMeta.color }}>
                              {rMeta.label}
                            </span>
                            {owned && (
                              <span style={{ fontSize: '0.6rem', fontWeight: 900, padding: '1px 6px', borderRadius: '999px', background: isMaxLv ? 'linear-gradient(90deg,#ec4899,#facc15)' : 'rgba(56,189,248,0.22)', color: isMaxLv ? '#0f172a' : '#7dd3fc' }}>
                                {isMaxLv ? 'Lv.10 MAX 🌈' : `Lv.${lv}`}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.68rem', color: '#cbd5e1' }}>עוצמה: {effDmg} 💥 • טווח: {w.range}</div>
                        </div>
                        <span style={{ fontWeight: 900, fontSize: '0.78rem', color: owned ? '#4ade80' : '#fde047', whiteSpace: 'nowrap' }}>
                          {equipped ? '✅ מצויד' : owned ? 'בחר' : `🪙 ${w.unlockCostCoins.toLocaleString('he-IL')}`}
                        </span>
                      </button>
                      {owned && !isMaxLv && (
                        <button
                          type="button"
                          disabled={coins < upgCost}
                          onClick={() => {
                            if (coins < upgCost) return;
                            const nextCoins = coins - upgCost;
                            const nextLevels = { ...itemLevels, [w.id]: lv + 1 };
                            setCoins(nextCoins);
                            setItemLevels(nextLevels);
                            playVictoryFanfareSound();
                            persistPurchaseImmediately(
                              nextCoins,
                              { ...buildProgressSnapshot(), itemLevels: nextLevels },
                              `${w.name} Lv.${lv + 1}`
                            );
                          }}
                          style={{
                            border: 'none',
                            borderRadius: '9px',
                            padding: '0.32rem 0.6rem',
                            background: coins >= upgCost ? 'rgba(56,189,248,0.28)' : 'rgba(15,23,42,0.45)',
                            color: coins >= upgCost ? '#bae6fd' : '#64748b',
                            fontSize: '0.7rem',
                            fontWeight: 900,
                            cursor: coins >= upgCost ? 'pointer' : 'not-allowed',
                            alignSelf: 'flex-end',
                          }}
                        >
                          ⬆️ שדרג ל-Lv.{lv + 1} (🪙 {upgCost.toLocaleString('he-IL')})
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3D SKINS PICKER */}
      {showSkins && (
        <div
          onClick={() => setShowSkins(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 1000000, background: 'rgba(2,6,23,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: '420px', maxHeight: '80dvh', overflowY: 'auto', borderRadius: '22px', background: '#0f172a', border: '2px solid #10b981', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 900, fontSize: '1rem' }}>👕 סקינים 3D של הגיבור שלך</div>
              <button type="button" onClick={() => setShowSkins(false)} style={{ border: 'none', background: 'rgba(255,255,255,0.12)', color: '#fff', borderRadius: '50%', width: '28px', height: '28px', cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
              {ARENA_HEROES.map((h) => {
                const owned = ownedHeroIds.includes(h.id) || h.costCoins === 0;
                const active = activeHeroId === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    disabled={!owned}
                    onClick={() => {
                      setActiveHeroId(h.id);
                      setShowSkins(false);
                    }}
                    style={{
                      padding: '0.45rem',
                      borderRadius: '14px',
                      border: active ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.15)',
                      background: active ? 'rgba(250,204,21,0.2)' : 'rgba(255,255,255,0.05)',
                      opacity: owned ? 1 : 0.45,
                      color: '#ffffff',
                      cursor: owned ? 'pointer' : 'not-allowed',
                      textAlign: 'center',
                    }}
                  >
                    <img src={h.imageUrl} alt={h.name} style={{ width: '58px', height: '58px', borderRadius: '12px', objectFit: 'cover', margin: '0 auto 0.25rem', display: 'block' }} />
                    <div style={{ fontSize: '0.7rem', fontWeight: 900 }}>{h.name}</div>
                    <div style={{ fontSize: '0.62rem', color: owned ? '#4ade80' : '#94a3b8' }}>
                      {active ? '✅ פעיל' : owned ? 'בחר' : '🔒 בחנות'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* RECHARGE / LEGENDARY CHEST QUIZ (Zero-Clipping Compact Responsive Layout for 360px Landscape!) */}
      {activeQuizModal && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1000001, background: 'rgba(2,6,23,0.88)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0.45rem' }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '520px',
              maxHeight: '92dvh',
              overflowY: 'auto',
              borderRadius: '20px',
              background: 'linear-gradient(180deg, #0f172a, #1e1b4b)',
              border: '2px solid #facc15',
              padding: '0.65rem 0.85rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.45rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 900, fontSize: '0.84rem', color: '#fde047' }}>
                {activeQuizModal.reason === 'revive'
                  ? '🛸 נגמרו החיים! ענה על שאלת לימוד לחזרה עם ❤️ 100 HP!'
                  : activeQuizModal.reason === 'recharge'
                    ? '⚡ טעינת נשק ודלק!'
                    : '🎁 תיבה אגדית נעולת קסם! (×2 Loot)'}
              </div>
              {activeQuizModal.reason !== 'revive' && (
                <button
                  type="button"
                  onClick={() => {
                    const closedReason = activeQuizModal.reason;
                    setActiveQuizModal(null);
                    if (closedReason === 'chest') {
                      showHudFeedback('🔒 התיבה נשארה נעולה! ענה על השאלה כדי לפתוח אותה');
                    } else if (closedReason === 'recharge') {
                      showHudFeedback('⚡ אין תחמושת! ענה על השאלה כדי לטעון את הנשק');
                    }
                  }}
                  style={{ border: 'none', background: 'rgba(255,255,255,0.14)', color: '#fff', borderRadius: '50%', width: '26px', height: '26px', cursor: 'pointer', flexShrink: 0 }}
                >
                  ✕
                </button>
              )}
            </div>

            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '14px', padding: '0.52rem 0.7rem', textAlign: 'center' }}>
              <StudyPromptDisplay prompt={activeQuizModal.question.prompt} autoSpeak />
            </div>

            {activeQuizModal.question.hint && (
              <SmartRuleHintBox
                hint={activeQuizModal.question.hint}
                isOpen={showQuizHint}
                onToggle={() => setShowQuizHint((v) => !v)}
                theme="dark"
              />
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
              {activeQuizModal.question.options.map((opt, idx) => {
                const picked = quizSelectedOpt === idx;
                const isCorrect = idx === activeQuizModal.question.correctIndex;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleQuizAnswer(idx)}
                    style={{
                      border: '1px solid rgba(255,255,255,0.2)',
                      borderBottom: '3px solid #334155',
                      borderRadius: '12px',
                      padding: '0.52rem 0.45rem',
                      background:
                        quizSelectedOpt !== null && isCorrect
                          ? '#16a34a'
                          : quizSelectedOpt !== null && picked
                            ? '#dc2626'
                            : 'rgba(30,41,59,0.95)',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                    }}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {activeQuizModal.reason !== 'revive' && (
              <button
                type="button"
                disabled={coins < activeQuizModal.coinBypassCost}
                onClick={handleCoinBypass}
                style={{
                  border: '1px solid rgba(250,204,21,0.55)',
                  borderRadius: '10px',
                  padding: '0.42rem',
                  background: coins >= activeQuizModal.coinBypassCost ? 'rgba(250,204,21,0.2)' : 'rgba(255,255,255,0.05)',
                  color: coins >= activeQuizModal.coinBypassCost ? '#fde047' : '#64748b',
                  fontWeight: 900,
                  fontSize: '0.74rem',
                  cursor: coins >= activeQuizModal.coinBypassCost ? 'pointer' : 'not-allowed',
                }}
              >
                🪙 או שלם {activeQuizModal.coinBypassCost} מטבעות (יש לך {coins} 🪙)
              </button>
            )}
          </div>
        </div>
      )}

      {/* LIVE 1v1 PVP VICTORY / REMATCH OVERLAY */}
      {liveRoom?.mode === 'pvp' && liveRoom.pvpWinnerUid && (() => {
        const iWon = liveRoom.pvpWinnerUid === resolvedUidRef.current;
        const winnerName = liveRoom.players?.[liveRoom.pvpWinnerUid]?.name || 'האלוף';
        const allUids = Object.keys(liveRoom.players || {});
        return (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1000095,
              background: 'rgba(2, 6, 23, 0.86)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <div
              style={{
                width: '100%',
                maxWidth: '390px',
                borderRadius: '26px',
                background: iWon
                  ? 'linear-gradient(155deg, #422006, #1e1b4b)'
                  : 'linear-gradient(155deg, #1e1b4b, #0f172a)',
                border: iWon ? '2px solid #facc15' : '2px solid #f43f5e',
                padding: '1.3rem',
                textAlign: 'center',
                color: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.7rem',
                boxShadow: '0 24px 60px rgba(0,0,0,0.75)',
              }}
            >
              <div style={{ fontSize: '3.2rem' }}>{iWon ? '🏆👑' : '⚔️🔥'}</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 900, color: iWon ? '#fef08a' : '#fda4af' }}>
                {iWon ? 'ניצחת את הקרב החי 1v1!' : `${winnerName} ניצח הפעם!`}
              </div>
              <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#cbd5e1' }}>
                {iWon
                  ? 'קיבלת בונוס אלוף: +35 ⭐ וגם +250 🪙!'
                  : 'קיבלת בונוס השתתפות: +10 ⭐ וגם +60 🪙 — בוא לקרב גומלין!'}
              </div>
              <button
                type="button"
                onClick={() => {
                  playUiTapSound();
                  setAmmo(MAX_AMMO);
                  setFuel(MAX_FUEL);
                  void resetLivePvpRematch(liveRoom.roomId, allUids, (liveRoom.pvpRound || 1) + 1);
                }}
                style={{
                  border: 'none',
                  borderBottom: '4px solid #b45309',
                  borderRadius: '14px',
                  padding: '0.78rem',
                  background: 'linear-gradient(135deg, #facc15, #f59e0b)',
                  color: '#0f172a',
                  fontWeight: 900,
                  fontSize: '0.96rem',
                  cursor: 'pointer',
                }}
              >
                🔁 קרב חוזר בלייב!
              </button>
              <button
                type="button"
                onClick={() => setShowLiveLobby(true)}
                style={{
                  border: '1px solid rgba(255,255,255,0.22)',
                  borderRadius: '12px',
                  padding: '0.55rem',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#e2e8f0',
                  fontWeight: 800,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                חזור ללובי / צא מהחדר
              </button>
            </div>
          </div>
        );
      })()}

      {/* ROBLOX DAILY QUESTS MODAL */}
      {showDailyQuests && (
        <CalendarKidsDailyQuestsModal
          questsState={dailyQuests}
          onClaimQuest={(q) => {
            const nextQuests: KidsDailyQuestsState = {
              ...normalizeDailyQuestsState(dailyQuests),
              claimedIds: Array.from(new Set([...dailyQuests.claimedIds, q.id])),
            };
            const nextCoins = coins + q.rewardCoins;
            setDailyQuests(nextQuests);
            setCoins(nextCoins);
            setSessionCoinsEarned((s) => s + q.rewardCoins);
            setSessionXpEarned((x) => x + q.rewardXp);
            persistPurchaseImmediately(
              nextCoins,
              { ...buildProgressSnapshot(), dailyQuests: nextQuests },
              `🎁 ${q.title} (+${q.rewardCoins.toLocaleString('he-IL')}🪙)`
            );
          }}
          onClose={() => setShowDailyQuests(false)}
        />
      )}

      {/* ROBLOX PET EGGS HATCHERY & COMPANION PETS MODAL */}
      {showPetEggs && (
        <CalendarKidsPetEggsModal
          coins={coins}
          activeHeroId={activeHeroId}
          kidName={kidName}
          ownedPetIds={ownedPetIds}
          equippedPetId={equippedPetId}
          rescuedPetCounts={rescuedPetCounts}
          initialOpen3dBase={true}
          closeLabel="▶️ המשך משחק"
          onHatchComplete={({ nextCoins, nextOwnedPetIds, nextEquippedPetId, petName }) => {
            setCoins(nextCoins);
            setOwnedPetIds(nextOwnedPetIds);
            setEquippedPetId(nextEquippedPetId);
            persistPurchaseImmediately(
              nextCoins,
              {
                ...buildProgressSnapshot(),
                ownedPetIds: nextOwnedPetIds,
                equippedPetId: nextEquippedPetId,
              },
              `🥚 ${petName}`
            );
          }}
          onEquipPet={(nextId) => {
            setEquippedPetId(nextId);
            const snap = buildProgressSnapshot();
            if (nextId) {
              snap.equippedPetId = nextId;
            } else {
              delete snap.equippedPetId;
            }
            persistPurchaseImmediately(coins, snap, nextId ? 'חיה מלווה צוידה' : 'חיה מלווה הוסרה');
          }}
          onClose={() => setShowPetEggs(false)}
        />
      )}

      {/* ROBLOX-STYLE LIVE MULTIPLAYER PARTY / INVITE LOBBY */}
      {showLiveLobby && (
        <CalendarKidsLiveLobbyModal
          myUid={resolvedUidRef.current}
          myName={kidName}
          myHeroId={activeHeroId}
          currentStage={currentStage}
          spawnX={playerRef.current.x}
          spawnY={playerRef.current.y}
          activeRoom={liveRoom}
          onEnterRoom={(roomId, _mode: LiveAdventureMode, stage) => {
            setLiveRoomId(roomId);
            if (stage !== currentStage) {
              loadStageWorld(stage);
            }
          }}
          onLeaveRoom={async () => {
            if (liveRoomId) {
              const count = liveRoom?.players ? Object.keys(liveRoom.players).length : 1;
              await leaveLiveAdventureRoom(liveRoomId, resolvedUidRef.current, count <= 1);
            }
            setLiveRoomId(null);
            setLiveRoom(null);
            setShowLiveLobby(false);
          }}
          onClose={() => setShowLiveLobby(false)}
        />
      )}
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalNode, document.body);
};
