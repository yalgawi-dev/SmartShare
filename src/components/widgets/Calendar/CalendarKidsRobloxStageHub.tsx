'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ADVENTURE_EMOTES,
  ADVENTURE_VEHICLES,
  ADVENTURE_WEAPONS,
  getRescueCountryMeta,
  getStageDef,
  type AdventureEmoteId,
  type AdventureVehicleId,
  type AdventureWeaponId,
} from '@/utils/kidsAdventureEngine';
import { ARENA_HEROES, getArenaHeroById } from '@/utils/kidsArenaCatalog';
import { preloadHeroGlbModels } from '@/utils/kidsGlbHeroLoader';
import {
  computeLearningHypercharge,
  getHeroPowerProfile,
} from '@/utils/kidsHeroPowersEngine';
import type { LiveAdventureRoom } from '@/services/kidsAdventureMultiplayerService';
import {
  formatSuperchargeRemaining,
  getActiveKidsSupercharge,
  type KidsSuperchargeState,
} from '@/utils/kidsEconomyEngine';
import {
  loadKidsFriends,
  saveKidsFriends,
  type KidsFriendEntry,
} from '@/utils/kidsPetEvolutionEngine';
import {
  isKidsBgmMuted,
  playDragonFireMatchSound,
  playEmoteRiffSound,
  playHeroSignatureSound,
  playUiTapSound,
  playVictoryFanfareSound,
  setKidsBgmMuted,
  startKidsLobbyMusic,
  stopKidsLobbyMusic,
  unlockKidsAudio,
} from '@/utils/kidsSoundEngine';
import { useKidsFullscreenGameMode } from '@/hooks/useKidsFullscreenGameMode';
import { CalendarKidsPetEggsModal } from './CalendarKidsPetEggsModal';
import { CalendarKidsPetTradeModal } from './CalendarKidsPetTradeModal';
import { hasGlbModelForHero } from '@/utils/kidsGlbHeroLoader';

const RobloxAvatar3DStage = dynamic(() => import('./RobloxAvatar3DStage'), {
  ssr: false,
  loading: () => (
    <div style={{ height: '154px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: '0.75rem', fontWeight: 800 }}>
      ✨ טוען במה 3D...
    </div>
  ),
});

const RobloxCountryPortals3DHub = dynamic(
  () => import('./RobloxCountryPortals3DHub').then((m) => m.RobloxCountryPortals3DHub),
  {
    ssr: false,
    loading: () => (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7dd3fc', fontSize: '0.82rem', fontWeight: 900 }}>
        🚪 טוען אולם שערי מדינות 3D...
      </div>
    ),
  }
);

export type KidsLobbyGameMode = 'adventure' | 'arena' | 'word_match' | 'spelling' | 'mock_dictation' | 'duel';

export interface KidsUpcomingExamQuest {
  examTitle: string;
  examDateHebrew: string;
  daysUntil?: number;
  masteredCount: number;
  totalWords: number;
  readinessPct: number;
}

interface CalendarKidsRobloxStageHubProps {
  layerId?: string;
  kidName: string;
  coins: number;
  maxUnlockedStage: number;
  selectedStage: number;
  onSelectStage: (stageNum: number) => void;
  activeHeroId: string;
  ownedHeroIds: string[];
  onSelectHero: (heroId: string) => void;
  /** Optional 1-tap buy & equip skin right from the Stage Hub (persists to Firestore!) */
  onPurchaseHero?: (heroId: string, costCoins: number) => Promise<{ ok: boolean; reason?: string; nextCoins?: number }>;
  activeEmoteId: AdventureEmoteId;
  onSelectEmote: (emoteId: AdventureEmoteId) => void;
  activeVehicle: AdventureVehicleId;
  activeWeapon: AdventureWeaponId;
  aiPartnerEnabled: boolean;
  onToggleAiPartner: () => void;
  liveRoom?: LiveAdventureRoom | null;
  myUid: string;
  onOpenLiveLobby?: () => void;
  onOpenGarage?: () => void;
  /** Launches the chosen game mode straight from the Central Stage Lobby */
  onLaunchGameMode: (mode: KidsLobbyGameMode, stageNum: number) => void;
  /** Learning-Curve Hypercharge inputs (Single Source of Truth from learningCurveEngine) */
  learningGrowthMult?: number;
  learningMasteryPct?: number;
  /** Calm, confidence-building upcoming exam mission + Mock Dictation launcher */
  upcomingExamQuest?: KidsUpcomingExamQuest | null;
  onOpenLeaderboard?: () => void;
  onOpenCurriculum?: () => void;
  onOpenStudy?: (mode: 'daily' | 'weekly_boss') => void;
  /** World Rescue Album, Glowing Pet Base & Eggs directly accessible from the Lobby! */
  ownedPetIds?: string[];
  equippedPetId?: string | null;
  rescuedPetCounts?: Record<string, number>;
  onSavePetsState?: (nextCoins: number, nextOwnedPetIds: string[], nextEquippedPetId: string | null) => Promise<void>;
  /** Temporary Admin-only testing button (Rule 12) to grant +50,000 coins for QA */
  onAdminGrantTestCoins?: () => Promise<void>;
  onExit: () => void;
}

const GAME_MODES: Array<{
  id: KidsLobbyGameMode;
  emoji: string;
  title: string;
  subtitle: string;
  badge?: string;
  accent: string;
}> = [
  {
    id: 'adventure',
    emoji: '🌍',
    title: 'עולם ההרפתקאות 3D',
    subtitle: 'מפה חיה, חילוץ חיות, בוסים ושאלות מבחן בתוך המשחק',
    badge: 'פופולרי 🔥',
    accent: '#10b981',
  },
  {
    id: 'word_match',
    emoji: '🐉',
    title: 'חיבור מילים — אש דרקון',
    subtitle: 'תרגול מהיר של מילות ההכתבה + +80–120⭐',
    badge: '⚡ מדליק ×2.5',
    accent: '#f97316',
  },
  {
    id: 'spelling',
    emoji: '🔤',
    title: 'הכתבה — הרכב מילה',
    subtitle: 'כתיב אנגלית מלא למבחן הקרוב + +90–140⭐',
    badge: '⚡ מדליק ×2.5',
    accent: '#8b5cf6',
  },
  {
    id: 'arena',
    emoji: '⚡',
    title: 'אימון מילים מהיר',
    subtitle: 'תרגול מהיר של מילות המבחן מול טיימר (+35–60⭐)',
    accent: '#ef4444',
  },
  {
    id: 'duel',
    emoji: '🆚',
    title: 'דו-קרב 1v1 מול חבר',
    subtitle: 'הזמן חבר בוואטסאפ ותתחרו מי פותר מהר יותר!',
    accent: '#0ea5e9',
  },
];

export const CalendarKidsRobloxStageHub: React.FC<CalendarKidsRobloxStageHubProps> = ({
  layerId,
  kidName,
  coins,
  maxUnlockedStage,
  selectedStage,
  onSelectStage,
  activeHeroId,
  ownedHeroIds,
  onSelectHero,
  onPurchaseHero,
  activeEmoteId,
  onSelectEmote,
  activeVehicle,
  activeWeapon,
  aiPartnerEnabled,
  onToggleAiPartner,
  liveRoom = null,
  myUid,
  onOpenLiveLobby,
  onOpenGarage,
  onLaunchGameMode,
  learningGrowthMult = 1.0,
  learningMasteryPct = 0,
  upcomingExamQuest = null,
  onOpenLeaderboard,
  onOpenCurriculum,
  onOpenStudy,
  ownedPetIds = [],
  equippedPetId = null,
  rescuedPetCounts = {},
  onSavePetsState,
  onAdminGrantTestCoins,
  onExit,
}) => {
  useKidsFullscreenGameMode(true);
  // Fortnite-Style Lobby: starts on a GIANT open 3D Stage (hubTab = null), and any tab opens a sleek floating drawer!
  const [hubTab, setHubTab] = useState<'games' | 'skins' | 'emotes' | 'party' | null>(null);
  const [friendsList, setFriendsList] = useState<KidsFriendEntry[]>(() => loadKidsFriends());
  const [newFriendName, setNewFriendName] = useState('');
  const [showLobbyTradeModal, setShowLobbyTradeModal] = useState(false);
  const myFriendCode = useMemo(() => {
    const clean = (kidName || 'KID').replace(/[^a-zA-Z0-9\u0590-\u05FF]/g, '').slice(0, 6) || 'HERO';
    return `${clean}#${(100 + (ownedPetIds.length * 37 + coins) % 899)}`;
  }, [kidName, ownedPetIds.length, coins]);
  const [showLobbyPetsAlbum, setShowLobbyPetsAlbum] = useState(false);
  const [showPortalsPlaza, setShowPortalsPlaza] = useState(false);

  // Automatically restore Portrait orientation & exit Fullscreen whenever returning from Landscape Game to Lobby Stage!
  useEffect(() => {
    if (showPortalsPlaza) return;
    try {
      const ori = screen.orientation as ScreenOrientation & { lock?: (m: string) => Promise<void>; unlock?: () => void };
      ori?.unlock?.();
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch?.(() => {});
      }
      void ori?.lock?.('portrait')?.catch?.(() => {});
    } catch {}
  }, [showPortalsPlaza]);
  const [selectedMode, setSelectedMode] = useState<KidsLobbyGameMode>('adventure');
  const [previewHeroId, setPreviewHeroId] = useState<string | null>(null);
  const [emoteBurstTick, setEmoteBurstTick] = useState(0);
  const [shopNotice, setShopNotice] = useState<string>('');
  const [buyingHeroId, setBuyingHeroId] = useState<string | null>(null);
  const [bgmMuted, setBgmMuted] = useState<boolean>(() => isKidsBgmMuted());
  const [supercharge, setSupercharge] = useState<KidsSuperchargeState>(() =>
    getActiveKidsSupercharge(layerId, myUid)
  );

  // Play the hero's unique signature sound + start calm Focus-Flow Lobby Background Music!
  useEffect(() => {
    unlockKidsAudio();
    const timer = window.setTimeout(() => {
      playHeroSignatureSound(activeHeroId);
      startKidsLobbyMusic();
    }, 120);
    return () => {
      window.clearTimeout(timer);
      stopKidsLobbyMusic();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tick live Supercharged countdown every second
  useEffect(() => {
    const refresh = () => setSupercharge(getActiveKidsSupercharge(layerId, myUid));
    refresh();
    const t = window.setInterval(refresh, 1000);
    return () => window.clearInterval(t);
  }, [layerId, myUid]);

  // Play the equipped hero's signature emote sound right as the 3D Stage Lobby opens!
  useEffect(() => {
    unlockKidsAudio();
    const t = window.setTimeout(() => {
      playEmoteRiffSound(activeEmoteId);
    }, 180);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Quietly preload Next & Previous skins into persistent CacheStorage so `<` / `>` skin arrows load INSTANTLY!
  useEffect(() => {
    const curId = previewHeroId || activeHeroId;
    const idx = ARENA_HEROES.findIndex((h) => h.id === curId);
    if (idx < 0) return;
    const prevHero = ARENA_HEROES[(idx - 1 + ARENA_HEROES.length) % ARENA_HEROES.length];
    const nextHero = ARENA_HEROES[(idx + 1) % ARENA_HEROES.length];
    const timer = window.setTimeout(() => {
      preloadHeroGlbModels([nextHero.id, prevHero.id]);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [previewHeroId, activeHeroId]);

  // Daily rotating Item Shop (deterministic per calendar day, Fortnite style!)
  const dailyShopHeroes = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    let seed = 0;
    for (let i = 0; i < todayKey.length; i++) seed = (seed * 31 + todayKey.charCodeAt(i)) % 9973;
    const paidHeroes = ARENA_HEROES.filter((h) => h.costCoins > 0);
    if (paidHeroes.length <= 3) return paidHeroes;
    const picked: typeof paidHeroes = [];
    for (let i = 0; i < 3; i++) {
      picked.push(paidHeroes[(seed + i * 2) % paidHeroes.length]);
    }
    return picked;
  }, []);

  const displayedHeroId = previewHeroId || activeHeroId;
  const heroDef = getArenaHeroById(displayedHeroId);
  const isPreviewingLocked = Boolean(
    previewHeroId && !ownedHeroIds.includes(previewHeroId) && heroDef.costCoins > 0
  );
  const emoteDef = ADVENTURE_EMOTES.find((e) => e.id === activeEmoteId) || ADVENTURE_EMOTES[0];
  const vehicleDef = ADVENTURE_VEHICLES.find((v) => v.id === activeVehicle) || ADVENTURE_VEHICLES[0];
  const weaponDef = ADVENTURE_WEAPONS.find((w) => w.id === activeWeapon) || ADVENTURE_WEAPONS[0];
  const stageDef = getStageDef(selectedStage);

  const remotePlayers = liveRoom?.players
    ? Object.values(liveRoom.players).filter((p) => p.uid !== myUid)
    : [];

  const stageChoices = Array.from(
    { length: Math.max(10, maxUnlockedStage + 2) },
    (_, i) => i + 1
  );

  const avatarAnimName =
    emoteDef.cssAnimation === 'spin'
      ? 'robloxEmoteSpin 1.1s ease-in-out infinite'
      : emoteDef.cssAnimation === 'shake'
        ? 'robloxEmoteRock 0.65s ease-in-out infinite'
        : emoteDef.cssAnimation === 'pulse'
          ? 'robloxEmotePulse 0.9s ease-in-out infinite'
          : emoteDef.cssAnimation === 'float'
            ? 'robloxEmoteFloat 1.6s ease-in-out infinite'
            : 'robloxEmoteBounce 0.8s ease-in-out infinite';

  const handleBuyHero = async (heroId: string, costCoins: number) => {
    if (!onPurchaseHero || buyingHeroId) return;
    unlockKidsAudio();
    setBuyingHeroId(heroId);
    setShopNotice('');
    try {
      const res = await onPurchaseHero(heroId, costCoins);
      if (res.ok) {
        playVictoryFanfareSound();
        // NOTE: Do NOT call onSelectHero(heroId) right after onPurchaseHero!
        // onPurchaseHero already equips heroId + deducts coins atomically in Firestore;
        // calling onSelectHero immediately overwrote arenaCoins with the stale pre-purchase balance!
        setPreviewHeroId(null);
        setShopNotice(`🎉 תתחדש! ${getArenaHeroById(heroId).name} עכשיו על הבמה שלך!`);
      } else {
        setShopNotice(`🪙 חסרים עוד ${Math.max(0, costCoins - coins)} מטבעות — שחק עוד שלב ותקנה!`);
      }
    } finally {
      setBuyingHeroId(null);
    }
  };

  const launchCta = (() => {
    if (selectedMode === 'adventure') {
      return {
        label: stageDef.isChallengeStage
          ? `💀 שחק פרק האתגר (שלב ${selectedStage})!`
          : `🚀 שחק עולם ההרפתקאות — שלב ${selectedStage}!`,
        bg: stageDef.isChallengeStage
          ? 'linear-gradient(135deg, #f43f5e, #e11d48)'
          : 'linear-gradient(135deg, #10b981, #059669)',
        borderBottom: stageDef.isChallengeStage ? '4px solid #9f1239' : '4px solid #047857',
      };
    }
    if (selectedMode === 'word_match') {
      return {
        label: '🐉 שחק חיבור מילים (⚡ מדליק ×2.5 למשחקים!)',
        bg: 'linear-gradient(135deg, #f97316, #ea580c)',
        borderBottom: '4px solid #9a3412',
      };
    }
    if (selectedMode === 'spelling') {
      return {
        label: '🔤 שחק הכתבה באנגלית (⚡ מדליק ×2.5 למשחקים!)',
        bg: 'linear-gradient(135deg, #8b5cf6, #6d28d9)',
        borderBottom: '4px solid #4c1d95',
      };
    }
    if (selectedMode === 'arena') {
      return {
        label: '⚔️ כנס לזירת הבוסים!',
        bg: 'linear-gradient(135deg, #ef4444, #dc2626)',
        borderBottom: '4px solid #991b1b',
      };
    }
    return {
      label: '🆚 כנס לדו-קרב 1v1 מול חבר!',
      bg: 'linear-gradient(135deg, #0ea5e9, #2563eb)',
      borderBottom: '4px solid #1e40af',
    };
  })();

  return (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000003,
        background: 'radial-gradient(circle at 50% 15%, #312e81 0%, #0f172a 55%, #020617 100%)',
        display: 'flex',
        flexDirection: 'column',
        color: '#ffffff',
        overflow: 'hidden',
      }}
    >
      <style>{`
        @keyframes robloxEmoteBounce { 0%, 100% { transform: translateY(0) scale(1); } 50% { transform: translateY(-12px) scale(1.05); } }
        @keyframes robloxEmoteSpin { 0% { transform: rotate(0deg) scale(1); } 50% { transform: rotate(180deg) scale(1.06); } 100% { transform: rotate(360deg) scale(1); } }
        @keyframes robloxEmoteRock { 0%, 100% { transform: rotate(-7deg); } 50% { transform: rotate(7deg) scale(1.04); } }
        @keyframes robloxEmotePulse { 0%, 100% { transform: scale(1); filter: brightness(1); } 50% { transform: scale(1.1); filter: brightness(1.25); } }
        @keyframes robloxEmoteFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
      `}</style>

      {/* Top Bar */}
      <div
        style={{
          padding: '0.58rem 0.85rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.4rem',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
          background: 'rgba(15,23,42,0.82)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '0.94rem', fontWeight: 900, color: '#fde047', display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
            <span>🎭 הבמה של {kidName}</span>
            {supercharge.active && (
              <span
                style={{
                  fontSize: '0.66rem',
                  fontWeight: 900,
                  background: 'linear-gradient(135deg, #f59e0b, #ef4444)',
                  color: '#ffffff',
                  padding: '2px 8px',
                  borderRadius: '999px',
                  boxShadow: '0 0 12px rgba(245,158,11,0.55)',
                }}
              >
                ⚡ ×{supercharge.multiplier} • {formatSuperchargeRemaining(supercharge.remainingMs)}
              </span>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
          {onAdminGrantTestCoins && (
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                void onAdminGrantTestCoins();
              }}
              title="כפתור בדיקה זמני לאדמין (חוק 12)"
              style={{
                border: '1px solid #4ade80',
                background: 'rgba(22,163,74,0.28)',
                color: '#86efac',
                borderRadius: '999px',
                padding: '3px 8px',
                fontSize: '0.68rem',
                fontWeight: 900,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              🧪 +50K 🪙
            </button>
          )}
          <span style={{ background: 'rgba(250,204,21,0.2)', border: '1px solid #facc15', borderRadius: '999px', padding: '3px 9px', fontSize: '0.75rem', fontWeight: 900, color: '#fde047' }}>
            🪙 {coins.toLocaleString('he-IL')}
          </span>
          <button
            type="button"
            onClick={() => {
              unlockKidsAudio();
              const nextMuted = !bgmMuted;
              setBgmMuted(nextMuted);
              setKidsBgmMuted(nextMuted);
              playUiTapSound();
            }}
            title={bgmMuted ? 'הפעל מוסיקת רקע' : 'השתק מוסיקת רקע'}
            style={{
              border: '1px solid rgba(255,255,255,0.24)',
              background: bgmMuted ? 'rgba(255,255,255,0.06)' : 'rgba(56,189,248,0.22)',
              color: bgmMuted ? '#94a3b8' : '#7dd3fc',
              borderRadius: '10px',
              padding: '4px 8px',
              fontSize: '0.78rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            {bgmMuted ? '🔇' : '🎵'}
          </button>
          <button
            type="button"
            onClick={onExit}
            style={{
              border: '1px solid rgba(255,255,255,0.24)',
              background: 'rgba(255,255,255,0.1)',
              color: '#ffffff',
              borderRadius: '10px',
              padding: '4px 10px',
              fontSize: '0.74rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            צא ✕
          </button>
        </div>
      </div>

      {/* FORTNITE / BRAWL STARS NEVER-SHRINKING GIANT 3D SQUAD STAGE! */}
      <div
        style={{
          position: 'relative',
          flex: 1,
          minHeight: 0,
          padding: '0.2rem 0.75rem 0.35rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'radial-gradient(ellipse at center, rgba(56,189,248,0.26) 0%, rgba(15,23,42,0) 72%)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '460px',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* Brawl Stars Left/Right Quick-Cycle Hero Arrows right on the Giant Stage! */}
          <button
            type="button"
            aria-label="סקין קודם"
            onClick={() => {
              unlockKidsAudio();
              startKidsLobbyMusic();
              const curIdx = ARENA_HEROES.findIndex((h) => h.id === displayedHeroId);
              const nextHero = ARENA_HEROES[(curIdx - 1 + ARENA_HEROES.length) % ARENA_HEROES.length];
              playHeroSignatureSound(nextHero.id);
              const owned = ownedHeroIds.includes(nextHero.id) || nextHero.costCoins === 0;
              if (owned) {
                setPreviewHeroId(null);
                onSelectHero(nextHero.id);
              } else {
                setPreviewHeroId(nextHero.id);
              }
            }}
            style={{
              position: 'absolute',
              right: '2px',
              top: '50%',
              transform: 'translateY(-50%)',
              zIndex: 5,
              width: '34px',
              height: '34px',
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.22)',
              background: 'rgba(15,23,42,0.62)',
              backdropFilter: 'blur(4px)',
              color: '#ffffff',
              fontSize: '1.15rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ›
          </button>

          <RobloxAvatar3DStage
            hero={heroDef}
            activeEmoteId={activeEmoteId}
            emoteBurstTick={emoteBurstTick}
            squadHeroIds={remotePlayers.slice(0, 2).map((pl) => pl.heroId || 'hero-ninja')}
            height={hubTab === 'skins' ? 230 : hubTab === 'emotes' ? 255 : 285}
          />

          <button
            type="button"
            aria-label="סקין הבא"
            onClick={() => {
              unlockKidsAudio();
              startKidsLobbyMusic();
              const curIdx = ARENA_HEROES.findIndex((h) => h.id === displayedHeroId);
              const nextHero = ARENA_HEROES[(curIdx + 1) % ARENA_HEROES.length];
              playHeroSignatureSound(nextHero.id);
              const owned = ownedHeroIds.includes(nextHero.id) || nextHero.costCoins === 0;
              if (owned) {
                setPreviewHeroId(null);
                onSelectHero(nextHero.id);
              } else {
                setPreviewHeroId(nextHero.id);
              }
            }}
            style={{
              position: 'absolute',
              left: '2px',
              top: '50%',
              transform: 'translateY(-50%)',
              zIndex: 5,
              width: '34px',
              height: '34px',
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.22)',
              background: 'rgba(15,23,42,0.62)',
              backdropFilter: 'blur(4px)',
              color: '#ffffff',
              fontSize: '1.15rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ‹
          </button>
          {remotePlayers.length > 0 && (
            <div
              style={{
                position: 'absolute',
                bottom: '4px',
                right: '4px',
                fontSize: '0.66rem',
                fontWeight: 900,
                color: '#86efac',
                background: 'rgba(6,78,59,0.88)',
                border: '1px solid #34d399',
                borderRadius: '999px',
                padding: '3px 9px',
              }}
            >
              🟢 צוות של {remotePlayers.length + 1} על הבמה!
            </div>
          )}
        </div>

        {/* Live Try-On Buy CTA OR Equipped Loadout Pills */}
        {isPreviewingLocked && onPurchaseHero ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.45rem' }}>
            <button
              type="button"
              disabled={buyingHeroId === heroDef.id}
              onClick={() => void handleBuyHero(heroDef.id, heroDef.costCoins)}
              style={{
                border: 'none',
                borderBottom: '3px solid #b45309',
                borderRadius: '999px',
                padding: '5px 14px',
                background: 'linear-gradient(135deg, #facc15, #f59e0b)',
                color: '#0f172a',
                fontSize: '0.75rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              {buyingHeroId === heroDef.id ? '⏳ קונה...' : `🪙 קנה ולבש ב-${heroDef.costCoins.toLocaleString('he-IL')} מטבעות`}
            </button>
            <button
              type="button"
              onClick={() => setPreviewHeroId(null)}
              style={{
                border: '1px solid rgba(255,255,255,0.25)',
                borderRadius: '999px',
                padding: '4px 10px',
                background: 'rgba(255,255,255,0.08)',
                color: '#e2e8f0',
                fontSize: '0.7rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              בטל
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.4rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <span style={{ fontSize: '0.68rem', fontWeight: 900, background: 'rgba(255,255,255,0.1)', padding: '2px 9px', borderRadius: '999px' }}>
              {heroDef.name}
            </span>
            {onOpenGarage && (
              <button
                type="button"
                onClick={onOpenGarage}
                style={{
                  border: '1px solid rgba(167,139,250,0.5)',
                  background: 'rgba(139,92,246,0.2)',
                  color: '#e9d5ff',
                  fontSize: '0.68rem',
                  fontWeight: 900,
                  padding: '2px 9px',
                  borderRadius: '999px',
                  cursor: 'pointer',
                }}
              >
                {vehicleDef.emoji} {vehicleDef.name} • {weaponDef.emoji} {weaponDef.name}
              </button>
            )}
          </div>
        )}

        {/* 🌟 Brawl Stars Clear Hebrew Hero Power Card (exact Damage, Shield, Speed & SUPER ability!) */}
        {(() => {
          const inspectedHeroId = previewHeroId || activeHeroId;
          const pwr = getHeroPowerProfile(inspectedHeroId);
          const hyper = computeLearningHypercharge(learningGrowthMult, learningMasteryPct);
          const speedPct = Math.round((pwr.speedMult - 1) * 100);
          return (
            <div
              style={{
                width: '100%',
                maxWidth: '420px',
                marginTop: '0.32rem',
                background: 'rgba(15, 23, 42, 0.78)',
                border: previewHeroId ? '1.5px solid #38bdf8' : '1px solid rgba(255,255,255,0.16)',
                borderRadius: '14px',
                padding: '0.45rem 0.65rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.28rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.74rem', fontWeight: 900, color: '#fde047' }}>
                  {pwr.passiveIcon} כוח מיוחד: {pwr.passiveTitle}
                </span>
                {hyper.active && (
                  <span style={{ fontSize: '0.68rem', color: '#e879f9', fontWeight: 900 }}>
                    🔥 בוסט ×{learningGrowthMult.toFixed(1)}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', fontSize: '0.66rem', fontWeight: 900 }}>
                <span style={{ background: 'rgba(249,115,22,0.2)', border: '1px solid rgba(251,146,60,0.45)', color: '#fdba74', padding: '2px 7px', borderRadius: '999px' }}>
                  💥 נזק ירי +{pwr.damageBonus}
                </span>
                <span style={{ background: 'rgba(56,189,248,0.2)', border: '1px solid rgba(125,211,252,0.45)', color: '#bae6fd', padding: '2px 7px', borderRadius: '999px' }}>
                  🛡️ מגן פתיחה +{pwr.bonusShieldHits}
                </span>
                <span style={{ background: 'rgba(34,197,94,0.2)', border: '1px solid rgba(74,222,128,0.45)', color: '#bbf7d0', padding: '2px 7px', borderRadius: '999px' }}>
                  ⚡ מהירות {speedPct > 0 ? `+${speedPct}%` : 'רגילה'}
                </span>
                <span style={{ background: 'rgba(168,85,247,0.22)', border: '1px solid rgba(192,132,252,0.45)', color: '#e9d5ff', padding: '2px 7px', borderRadius: '999px' }}>
                  🌟 נזק SUPER: {pwr.superDamage}
                </span>
              </div>
            </div>
          );
        })()}

        {shopNotice && (
          <div style={{ marginTop: '0.35rem', fontSize: '0.72rem', fontWeight: 900, color: '#fde047', textAlign: 'center' }}>
            {shopNotice}
          </div>
        )}
      </div>

      {/* COMPACT FLOATING STRIP FOR SKINS (1-Row Horizontal Carousel!) OR EMOTES (1-Row Emote Bar!) — NEVER SHRINKS STAGE! */}
      {hubTab === 'skins' && (
        <div
          style={{
            padding: '0.35rem 0.65rem 0.25rem',
            background: 'rgba(2, 6, 23, 0.72)',
            backdropFilter: 'blur(8px)',
            borderTop: '1px solid rgba(255,255,255,0.12)',
            display: 'flex',
            gap: '0.45rem',
            overflowX: 'auto',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {ARENA_HEROES.map((h) => {
            const owned = ownedHeroIds.includes(h.id) || h.costCoins === 0;
            const active = activeHeroId === h.id && !previewHeroId;
            const previewing = previewHeroId === h.id;
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  unlockKidsAudio();
                  startKidsLobbyMusic();
                  playHeroSignatureSound(h.id);
                  if (owned) {
                    setPreviewHeroId(null);
                    onSelectHero(h.id);
                  } else {
                    setPreviewHeroId(h.id);
                  }
                }}
                style={{
                  flex: '0 0 82px',
                  padding: '0.35rem 0.3rem',
                  borderRadius: '13px',
                  border: active
                    ? '2px solid #facc15'
                    : previewing
                      ? '2px dashed #38bdf8'
                      : '1px solid rgba(255,255,255,0.14)',
                  background: active
                    ? 'rgba(250,204,21,0.22)'
                    : previewing
                      ? 'rgba(56,189,248,0.2)'
                      : 'rgba(15,23,42,0.75)',
                  color: '#ffffff',
                  cursor: 'pointer',
                  textAlign: 'center',
                }}
              >
                <img
                  src={h.imageUrl}
                  alt={h.name}
                  style={{
                    width: '46px',
                    height: '46px',
                    borderRadius: '10px',
                    objectFit: 'cover',
                    margin: '0 auto 0.18rem',
                    display: 'block',
                    opacity: owned ? 1 : 0.82,
                  }}
                />
                <div style={{ fontSize: '0.62rem', fontWeight: 900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {h.name}
                </div>
                <div style={{ fontSize: '0.58rem', color: owned ? '#4ade80' : '#fde047', fontWeight: 800 }}>
                  {active ? '✅ פעיל' : owned ? 'לבש' : `🪙 ${h.costCoins >= 1000 ? `${Math.round(h.costCoins / 1000)}K` : h.costCoins}`}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {hubTab === 'emotes' && (
        <div
          style={{
            padding: '0.4rem 0.65rem 0.3rem',
            background: 'rgba(2, 6, 23, 0.72)',
            backdropFilter: 'blur(8px)',
            borderTop: '1px solid rgba(255,255,255,0.12)',
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 1fr)',
            gap: '0.32rem',
          }}
        >
          {ADVENTURE_EMOTES.map((em) => {
            const active = em.id === activeEmoteId;
            return (
              <button
                key={em.id}
                type="button"
                onClick={() => {
                  unlockKidsAudio();
                  playEmoteRiffSound(em.id);
                  onSelectEmote(em.id);
                  setEmoteBurstTick((t) => t + 1);
                }}
                style={{
                  borderRadius: '12px',
                  padding: '0.38rem 0.15rem',
                  border: active ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.16)',
                  background: active ? 'rgba(250,204,21,0.22)' : 'rgba(15,23,42,0.75)',
                  color: '#ffffff',
                  cursor: 'pointer',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '1.35rem', lineHeight: 1.1 }}>{em.emoji}</div>
                <div style={{ fontSize: '0.6rem', fontWeight: 900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: '2px' }}>
                  {em.name}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 5 FORTNITE-STYLE FLOATING DRAWER TABS (Includes 1-Tap Direct Access to World Album, Base & Eggs!) */}
      <div style={{ padding: '0.3rem 0.55rem 0.3rem', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '0.24rem', background: 'rgba(2,6,23,0.82)' }}>
        {[
          { id: 'games' as const, label: '🎮 משחק' },
          { id: 'album' as const, label: '🏛️ הבייס' },
          { id: 'skins' as const, label: '👕 סקין' },
          { id: 'emotes' as const, label: '🕺 ריקוד' },
          { id: 'party' as const, label: liveRoom ? '🟢 חדר' : '👥 חבר' },
        ].map((t) => {
          const isOpen = t.id === 'album' ? showLobbyPetsAlbum : hubTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                playUiTapSound();
                if (t.id === 'album') {
                  setHubTab(null);
                  setShowLobbyPetsAlbum(true);
                } else {
                  setHubTab((prev) => (prev === t.id ? null : t.id));
                }
              }}
              style={{
                border: isOpen
                  ? '1.5px solid #facc15'
                  : t.id === 'album'
                    ? '1.5px solid rgba(250,204,21,0.55)'
                    : '1px solid rgba(255,255,255,0.14)',
                borderRadius: '12px',
                padding: '0.46rem 0.1rem',
                background: isOpen
                  ? 'rgba(56,189,248,0.28)'
                  : t.id === 'album'
                    ? 'rgba(217,119,6,0.25)'
                    : 'rgba(15,23,42,0.75)',
                color: isOpen || t.id === 'album' ? '#fef08a' : '#cbd5e1',
                fontWeight: 900,
                fontSize: '0.68rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* FLOATING GLASS OVERLAY SHEET ONLY FOR GAMES & PARTY (NEVER SHRINKS THE 3D STAGE BEHIND IT!) */}
      {(hubTab === 'games' || hubTab === 'party') && (
      <div
        style={{
          position: 'absolute',
          left: '10px',
          right: '10px',
          bottom: '124px',
          maxHeight: '62vh',
          overflowY: 'auto',
          zIndex: 25,
          padding: '0.65rem 0.75rem',
          borderRadius: '20px',
          background: 'rgba(15, 23, 42, 0.94)',
          backdropFilter: 'blur(12px)',
          border: '1.5px solid rgba(125,211,252,0.4)',
          boxShadow: '0 20px 50px rgba(0,0,0,0.75)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
          <span style={{ fontSize: '0.84rem', fontWeight: 900, color: '#fde047' }}>
            {hubTab === 'games' ? '🎮 בחר משחק ושלב' : '👥 חברים וחדר חי'}
          </span>
          <button
            type="button"
            onClick={() => {
              playUiTapSound();
              setHubTab(null);
            }}
            style={{
              border: '1px solid rgba(255,255,255,0.22)',
              background: 'rgba(255,255,255,0.1)',
              color: '#ffffff',
              borderRadius: '999px',
              padding: '2px 10px',
              fontSize: '0.72rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            סגור ✕
          </button>
        </div>
        {hubTab === 'games' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {/* CALM, CONFIDENCE-BUILDING EXAM QUEST + AUDIO MOCK DICTATION ("חזרה גנרלית") */}
            {upcomingExamQuest && upcomingExamQuest.totalWords > 0 && (() => {
              const readyForMock = upcomingExamQuest.readinessPct >= 60;
              const daysText =
                typeof upcomingExamQuest.daysUntil === 'number' && upcomingExamQuest.daysUntil >= 0
                  ? upcomingExamQuest.daysUntil === 0
                    ? 'היום!'
                    : upcomingExamQuest.daysUntil === 1
                    ? 'מחר!'
                    : `בעוד ${upcomingExamQuest.daysUntil} ימים`
                  : '';
              return (
                <div
                  style={{
                    borderRadius: '14px',
                    padding: '0.62rem 0.78rem',
                    background: readyForMock
                      ? 'linear-gradient(135deg, rgba(16,185,129,0.24), rgba(59,130,246,0.26))'
                      : 'linear-gradient(135deg, rgba(59,130,246,0.22), rgba(99,102,241,0.24))',
                    border: readyForMock ? '1.5px solid #34d399' : '1.5px solid #60a5fa',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.42rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                    <div style={{ fontSize: '0.79rem', fontWeight: 900, color: '#ffffff' }}>
                      🎯 משימת הכתבה ({upcomingExamQuest.examDateHebrew}{daysText ? ` • ${daysText}` : ''})
                    </div>
                    <span
                      dir="ltr"
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 900,
                        color: readyForMock ? '#6ee7b7' : '#93c5fd',
                        background: 'rgba(15,23,42,0.55)',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        flexShrink: 0,
                      }}
                    >
                      {upcomingExamQuest.masteredCount}/{upcomingExamQuest.totalWords} ({upcomingExamQuest.readinessPct}%)
                    </span>
                  </div>
                  <div style={{ height: '6px', borderRadius: '999px', background: 'rgba(15,23,42,0.45)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.max(5, upcomingExamQuest.readinessPct)}%`,
                        height: '100%',
                        borderRadius: '999px',
                        background: readyForMock
                          ? 'linear-gradient(90deg, #34d399, #38bdf8)'
                          : 'linear-gradient(90deg, #60a5fa, #818cf8)',
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => {
                        playUiTapSound();
                        onLaunchGameMode(readyForMock ? 'mock_dictation' : 'spelling', selectedStage);
                      }}
                      style={{
                        flex: 1,
                        padding: '0.46rem 0.7rem',
                        borderRadius: '10px',
                        border: 'none',
                        background: readyForMock
                          ? 'linear-gradient(135deg, #10b981, #059669)'
                          : 'linear-gradient(135deg, #3b82f6, #6366f1)',
                        color: '#ffffff',
                        fontSize: '0.78rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      {readyForMock
                        ? '🎧 מוכן! התחל חזרה גנרלית (מבחן דוגמא)'
                        : '🔤 תרגל מילים להכתבה (פתח חזרה גנרלית ב-60%)'}
                    </button>
                    {!readyForMock && (
                      <button
                        type="button"
                        onClick={() => {
                          playUiTapSound();
                          onLaunchGameMode('mock_dictation', selectedStage);
                        }}
                        style={{
                          padding: '0.46rem 0.65rem',
                          borderRadius: '10px',
                          border: '1px solid rgba(255,255,255,0.28)',
                          background: 'rgba(15,23,42,0.45)',
                          color: '#e2e8f0',
                          fontSize: '0.73rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        🎧 מבחן דוגמא
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* SUPERCHARGED 15-MIN BOOST CALLOUT (So the child ALWAYS knows how to multiply XP!) */}
            {supercharge.active ? (
              <div
                style={{
                  borderRadius: '14px',
                  padding: '0.58rem 0.75rem',
                  background: 'linear-gradient(135deg, rgba(245,158,11,0.28), rgba(234,88,12,0.34))',
                  border: '1.5px solid #fbbf24',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 900, color: '#fef08a' }}>
                    🔥 בוסט ×{supercharge.multiplier} פעיל עכשיו!
                  </div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#fde68a' }}>
                    שחק עכשיו ותרוויח פי {supercharge.multiplier} נקודות בכל שלב!
                  </div>
                </div>
                <span
                  dir="ltr"
                  style={{
                    background: '#f59e0b',
                    color: '#1e1b4b',
                    padding: '0.26rem 0.6rem',
                    borderRadius: '999px',
                    fontSize: '0.82rem',
                    fontWeight: 900,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  ⏱️ {formatSuperchargeRemaining(supercharge.remainingMs)}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playUiTapSound();
                  onLaunchGameMode('word_match', selectedStage);
                }}
                style={{
                  width: '100%',
                  textAlign: 'right',
                  borderRadius: '14px',
                  padding: '0.6rem 0.75rem',
                  background: 'linear-gradient(135deg, rgba(99,102,241,0.3), rgba(168,85,247,0.32))',
                  border: '1.5px solid #a78bfa',
                  color: '#ffffff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 900, color: '#fde047' }}>
                    ⚡ רוצה לקבל פי 2.5 נקודות במשחק?
                  </div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#e0e7ff', marginTop: '0.1rem' }}>
                    עשה תרגול מילים קצר וקבל 15 דקות בוסט ×2.5 עם שעון עצר!
                  </div>
                </div>
                <span
                  style={{
                    background: '#facc15',
                    color: '#1e1b4b',
                    padding: '0.3rem 0.6rem',
                    borderRadius: '10px',
                    fontSize: '0.72rem',
                    fontWeight: 900,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  הפעל בוסט ›
                </span>
              </button>
            )}
            {GAME_MODES.map((gm) => {
              const active = selectedMode === gm.id;
              return (
                <div key={gm.id} style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <button
                    type="button"
                    onClick={() => {
                      playUiTapSound();
                      setSelectedMode(gm.id);
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'right',
                      borderRadius: '14px',
                      padding: '0.6rem 0.72rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      cursor: 'pointer',
                      border: active ? `2px solid ${gm.accent}` : '1px solid rgba(255,255,255,0.12)',
                      background: active ? 'rgba(56,189,248,0.18)' : 'rgba(255,255,255,0.05)',
                      color: '#ffffff',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                      <span style={{ fontSize: '1.5rem' }}>{gm.emoji}</span>
                      <div>
                        <div style={{ fontSize: '0.84rem', fontWeight: 900, display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <span>{gm.title}</span>
                          {gm.badge && (
                            <span style={{ fontSize: '0.62rem', padding: '1px 6px', borderRadius: '999px', background: 'rgba(250,204,21,0.2)', color: '#fde047', fontWeight: 900 }}>
                              {gm.badge}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#cbd5e1', fontWeight: 700 }}>
                          {gm.subtitle}
                        </div>
                      </div>
                    </div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 900, color: active ? '#4ade80' : '#94a3b8', flexShrink: 0 }}>
                      {active ? '✅ נבחר' : 'בחר'}
                    </span>
                  </button>

                  {/* Inline Infinite Stage Picker directly under Adventure Mode */}
                  {gm.id === 'adventure' && active && (
                    <div
                      style={{
                        display: 'flex',
                        gap: '0.3rem',
                        overflowX: 'auto',
                        paddingRight: '0.2rem',
                        paddingBottom: '4px',
                        WebkitOverflowScrolling: 'touch',
                      }}
                    >
                      {stageChoices.map((stNum) => {
                        const s = getStageDef(stNum);
                        const cm = getRescueCountryMeta(stNum);
                        const isUnlocked = stNum <= maxUnlockedStage || stNum === 5 || stNum === 6;
                        const isPicked = stNum === selectedStage;
                        return (
                          <button
                            key={stNum}
                            type="button"
                            disabled={!isUnlocked}
                            onClick={() => {
                              playUiTapSound();
                              onSelectStage(stNum);
                            }}
                            style={{
                              borderRadius: '10px',
                              padding: '5px 10px',
                              border: isPicked ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.16)',
                              background: cm.isWaterWorld
                                ? isPicked
                                  ? 'rgba(6,182,212,0.45)'
                                  : 'rgba(14,165,233,0.24)'
                                : s.isChallengeStage
                                  ? 'rgba(225,29,72,0.38)'
                                  : isPicked
                                    ? 'rgba(16,185,129,0.32)'
                                    : 'rgba(255,255,255,0.06)',
                              color: '#ffffff',
                              fontSize: '0.7rem',
                              fontWeight: 900,
                              cursor: isUnlocked ? 'pointer' : 'not-allowed',
                              opacity: isUnlocked ? 1 : 0.45,
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                            }}
                          >
                            {cm.flag} {stNum}. {cm.shortName}
                            {!isUnlocked ? ' 🔒' : ''}
                          </button>
                        );
                      })}
                      <span
                        style={{
                          borderRadius: '10px',
                          padding: '4px 9px',
                          border: '1px dashed rgba(167,139,250,0.45)',
                          background: 'rgba(99,102,241,0.14)',
                          color: '#c4b5fd',
                          fontSize: '0.68rem',
                          fontWeight: 900,
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        ♾️ אינסוף עולמות
                      </span>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Compact Hub Extras Row (Leaderboard / Curriculum / Weekly Challenge) */}
            {(onOpenLeaderboard || onOpenCurriculum || onOpenStudy) && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem', marginTop: '0.2rem' }}>
                {onOpenLeaderboard && (
                  <button
                    type="button"
                    onClick={() => {
                      playUiTapSound();
                      onOpenLeaderboard();
                    }}
                    style={{
                      padding: '0.52rem 0.4rem',
                      borderRadius: '12px',
                      border: '1px solid rgba(250,204,21,0.35)',
                      background: 'rgba(250,204,21,0.12)',
                      color: '#fef08a',
                      fontSize: '0.72rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    🏆 טופ 10 ארצי
                  </button>
                )}
                {onOpenCurriculum && (
                  <button
                    type="button"
                    onClick={() => {
                      playUiTapSound();
                      onOpenCurriculum();
                    }}
                    style={{
                      padding: '0.52rem 0.4rem',
                      borderRadius: '12px',
                      border: '1px solid rgba(167,139,250,0.35)',
                      background: 'rgba(139,92,246,0.16)',
                      color: '#e9d5ff',
                      fontSize: '0.72rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    📚 מסלול למידה
                  </button>
                )}
                {onOpenStudy && (
                  <button
                    type="button"
                    onClick={() => {
                      playUiTapSound();
                      onOpenStudy('weekly_boss');
                    }}
                    style={{
                      padding: '0.52rem 0.4rem',
                      borderRadius: '12px',
                      border: '1px solid rgba(244,114,182,0.35)',
                      background: 'rgba(236,72,153,0.16)',
                      color: '#fbcfe8',
                      fontSize: '0.72rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    🎯 אתגר השבוע
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {hubTab === 'party' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            {/* Personal Friend Code & Add Friend (Zero window.prompt!) */}
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(56,189,248,0.35)',
                borderRadius: '14px',
                padding: '0.6rem 0.7rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', fontWeight: 900, color: '#7dd3fc' }}>
                <span>🪪 הקוד שלך לחברים: {myFriendCode}</span>
                <span style={{ color: '#fde047' }}>👥 {friendsList.length} חברים</span>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="text"
                  value={newFriendName}
                  onChange={(e) => setNewFriendName(e.target.value)}
                  placeholder="שם חבר או קוד חברות..."
                  maxLength={24}
                  style={{
                    flex: 1,
                    borderRadius: '10px',
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: 'rgba(2,6,23,0.75)',
                    color: '#ffffff',
                    padding: '6px 10px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = newFriendName.trim();
                    if (!clean) return;
                    playUiTapSound();
                    const entry: KidsFriendEntry = {
                      id: `fr_${Date.now()}`,
                      name: clean,
                      code: clean.includes('#') ? clean : `${clean}#${Math.floor(100 + Math.random() * 899)}`,
                      status: 'friend',
                      allowBaseVisit: true,
                      addedAtMs: Date.now(),
                    };
                    const next = [entry, ...friendsList];
                    setFriendsList(next);
                    saveKidsFriends(next);
                    setNewFriendName('');
                  }}
                  style={{
                    border: 'none',
                    borderRadius: '10px',
                    padding: '6px 12px',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: '#ffffff',
                    fontSize: '0.74rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  ➕ הוסף חבר
                </button>
              </div>

              {/* Friends List with Base Access Approval & Unfriend */}
              {friendsList.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', maxHeight: '130px', overflowY: 'auto' }}>
                  {friendsList.map((fr) => (
                    <div
                      key={fr.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px',
                        padding: '6px 8px',
                        borderRadius: '10px',
                        background: 'rgba(255,255,255,0.06)',
                      }}
                    >
                      <span style={{ fontSize: '0.75rem', fontWeight: 900, color: '#ffffff' }}>
                        👤 {fr.name}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <button
                          type="button"
                          title="אשר או חסום כניסה לבייס ה-3D שלך"
                          onClick={() => {
                            playUiTapSound();
                            const next = friendsList.map((x) =>
                              x.id === fr.id ? { ...x, allowBaseVisit: !x.allowBaseVisit } : x
                            );
                            setFriendsList(next);
                            saveKidsFriends(next);
                          }}
                          style={{
                            border: 'none',
                            borderRadius: '8px',
                            padding: '4px 7px',
                            background: fr.allowBaseVisit ? 'rgba(16,185,129,0.28)' : 'rgba(239,68,68,0.25)',
                            color: fr.allowBaseVisit ? '#86efac' : '#fca5a5',
                            fontSize: '0.66rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                          }}
                        >
                          {fr.allowBaseVisit ? '🏛️ מאושר לבייס' : '🔒 חסום מהבייס'}
                        </button>
                        {onOpenLiveLobby && (
                          <button
                            type="button"
                            onClick={() => {
                              playUiTapSound();
                              onOpenLiveLobby();
                            }}
                            style={{
                              border: 'none',
                              borderRadius: '8px',
                              padding: '4px 7px',
                              background: 'rgba(56,189,248,0.28)',
                              color: '#bae6fd',
                              fontSize: '0.66rem',
                              fontWeight: 900,
                              cursor: 'pointer',
                            }}
                          >
                            🎮 הזמן
                          </button>
                        )}
                        <button
                          type="button"
                          title="בטל חברות"
                          onClick={() => {
                            playUiTapSound();
                            const next = friendsList.filter((x) => x.id !== fr.id);
                            setFriendsList(next);
                            saveKidsFriends(next);
                          }}
                          style={{
                            border: 'none',
                            borderRadius: '8px',
                            padding: '4px 6px',
                            background: 'rgba(255,255,255,0.1)',
                            color: '#cbd5e1',
                            fontSize: '0.66rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {onOpenLiveLobby && (
              <button
                type="button"
                onClick={() => {
                  playUiTapSound();
                  onOpenLiveLobby();
                }}
                style={{
                  border: 'none',
                  borderBottom: '4px solid #0284c7',
                  borderRadius: '16px',
                  padding: '0.82rem',
                  background: 'linear-gradient(135deg, #38bdf8, #2563eb)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                }}
              >
                {liveRoom ? `🟢 נהל חדר חי #${liveRoom.roomId} והזמן בוואטסאפ` : '👥 פתח חדר חי והזמן חבר למשחק / לבייס בוואטסאפ!'}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                setShowLobbyTradeModal(true);
              }}
              style={{
                border: '1.5px solid #e879f9',
                borderRadius: '14px',
                padding: '0.72rem',
                background: 'linear-gradient(135deg, rgba(147,51,234,0.88), rgba(192,38,211,0.88))',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              🤝 החלפת חיות ומוטציות 1-על-1 עם חבר (טרייד)
            </button>

            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                onToggleAiPartner();
              }}
              style={{
                border: aiPartnerEnabled ? '1.5px solid #c084fc' : '1px solid rgba(255,255,255,0.2)',
                borderRadius: '14px',
                padding: '0.72rem',
                background: aiPartnerEnabled ? 'rgba(168,85,247,0.22)' : 'rgba(255,255,255,0.06)',
                color: aiPartnerEnabled ? '#e9d5ff' : '#cbd5e1',
                fontWeight: 900,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              {aiPartnerEnabled ? '🤖 שותף AI (CyberFox) מצטרף אליך לקרב! ✅' : '🤖 לחץ לצרף שותף AI שילחם לצידך'}
            </button>
          </div>
        )}
      </div>
      )}

      {/* BIG FORTNITE / ROBLOX LAUNCH BAR: Play Adventure + Direct 1-Tap Entry to Open-Air 3D Pet Base! */}
      <div
        style={{
          padding: '0.55rem 0.75rem 0.85rem',
          background: 'rgba(2,6,23,0.9)',
          borderTop: '1px solid rgba(255,255,255,0.12)',
          display: 'flex',
          gap: '0.5rem',
        }}
      >
        <button
          type="button"
          onClick={() => {
            unlockKidsAudio();
            playUiTapSound();
            setHubTab(null);
            setShowLobbyPetsAlbum(true);
          }}
          style={{
            border: 'none',
            borderBottom: '4px solid #b45309',
            borderRadius: '16px',
            padding: '0.88rem 0.95rem',
            background: 'linear-gradient(135deg, #f59e0b, #d97706)',
            color: '#ffffff',
            fontWeight: 900,
            fontSize: '0.9rem',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            boxShadow: '0 10px 22px rgba(245,158,11,0.35)',
          }}
        >
          🏛️ הבייס שלי
        </button>
        <button
          type="button"
          onClick={() => {
            unlockKidsAudio();
            playUiTapSound();
            if (selectedMode === 'adventure') {
              // Zero extra buttons! Pressing "Play Adventure" walks straight into the Full-Screen 360° Roblox Country Portal Plaza!
              if (typeof window !== 'undefined' && !/iPad|iPhone|iPod/.test(navigator.userAgent || '')) {
                try {
                  const ori = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
                  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
                  const req = !document.fullscreenElement
                    ? el.requestFullscreen
                      ? el.requestFullscreen()
                      : el.webkitRequestFullscreen?.()
                    : Promise.resolve();
                  Promise.resolve(req)
                    .then(() => ori?.lock?.('landscape'))
                    .catch(() => {});
                } catch {}
              }
              setHubTab(null);
              setShowPortalsPlaza(true);
              return;
            }
            onLaunchGameMode(selectedMode, selectedStage);
          }}
          style={{
            width: '100%',
            border: 'none',
            borderBottom: launchCta.borderBottom,
            borderRadius: '16px',
            padding: '0.88rem',
            background: launchCta.bg,
            color: '#ffffff',
            fontWeight: 900,
            fontSize: '1.0rem',
            cursor: 'pointer',
            boxShadow: '0 10px 26px rgba(16,185,129,0.35)',
          }}
        >
          {launchCta.label}
        </button>
      </div>

      {/* Full-Screen Walkable 360° Roblox Country Portal Plaza (opens straight from "Play Adventure"!) */}
      {showPortalsPlaza && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000010, background: '#1d4ed8' }}>
          <RobloxCountryPortals3DHub
            activeHeroId={displayedHeroId}
            selectedStage={selectedStage}
            onBackToStage={() => setShowPortalsPlaza(false)}
            onEnterCountryGate={(stNum) => {
              setShowPortalsPlaza(false);
              onSelectStage(stNum);
              onLaunchGameMode('adventure', stNum);
            }}
          />
        </div>
      )}

      {/* Direct 1-Tap World Rescue Album, Glowing Pet Base & Egg Hatchery right inside Lobby! */}
      {showLobbyPetsAlbum && (
        <CalendarKidsPetEggsModal
          coins={coins}
          activeHeroId={displayedHeroId}
          kidName={kidName}
          ownedPetIds={ownedPetIds}
          equippedPetId={equippedPetId}
          rescuedPetCounts={rescuedPetCounts}
          initialOpen3dBase={true}
          closeLabel="▶️ חזור ללובי"
          onHatchComplete={({ nextCoins, nextOwnedPetIds, nextEquippedPetId }) => {
            void onSavePetsState?.(nextCoins, nextOwnedPetIds, nextEquippedPetId);
          }}
          onEquipPet={(nextId) => {
            void onSavePetsState?.(coins, ownedPetIds, nextId);
          }}
          onClose={() => setShowLobbyPetsAlbum(false)}
        />
      )}

      {/* 1-on-1 Live Pet & Mutation Trading Modal from Lobby Friends Tab! */}
      {showLobbyTradeModal && (
        <CalendarKidsPetTradeModal
          myUid={`lobby_${myFriendCode}`}
          myName={kidName || 'שחקן'}
          ownedPetIds={ownedPetIds}
          onTradeCompleted={({ gavePetId, receivedPetId }) => {
            const nextOwned = Array.from(
              new Set([...ownedPetIds.filter((id) => id !== gavePetId), receivedPetId])
            );
            const nextEquip = equippedPetId === gavePetId ? receivedPetId : equippedPetId;
            void onSavePetsState?.(coins, nextOwned, nextEquip);
          }}
          onClose={() => setShowLobbyTradeModal(false)}
        />
      )}
    </div>
  );
};
