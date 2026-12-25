'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ADVENTURE_VEHICLES,
  ADVENTURE_WEAPONS,
  createInitialAdventureWorld,
  getZoneNameAt,
  isBlockedByRiver,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type AdventureChest,
  type AdventureEnemy,
  type AdventureFloatingText,
  type AdventureProjectile,
  type AdventureVehicleId,
  type AdventureWeaponId,
} from '@/utils/kidsAdventureEngine';
import { ARENA_HEROES, getArenaHeroById } from '@/utils/kidsArenaCatalog';
import {
  generateAdaptiveQuestionBatch,
  type KidsGradeBand,
  type KidsStudyQuestion,
  type KidsStudySubject,
} from '@/utils/kidsStudyEngine';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';
import {
  playDragonFireMatchSound,
  playHeroAttackSound,
  playMatchWrongSound,
  playUiTapSound,
  playVictoryFanfareSound,
  unlockKidsAudio,
} from '@/utils/kidsSoundEngine';
import { StudyPromptDisplay } from './StudyPromptDisplay';
import { SmartRuleHintBox } from './SmartRuleHintBox';

interface CalendarKidsAdventureModalProps {
  kidName?: string;
  initialHeroId?: string;
  ownedHeroIds?: string[];
  initialCoins?: number;
  grade?: KidsGradeBand;
  subject?: KidsStudySubject;
  skillLevel?: number;
  focusUnitIds?: string[];
  customVocab?: KidsCustomVocabItem[];
  masteredWords?: string[];
  weakWords?: string[];
  onFinishAdventure: (result: {
    coinsEarned: number;
    xpEarned: number;
    chestsOpened: number;
    enemiesDefeated: number;
    bossDefeated: boolean;
    correctWords: string[];
    wrongWords: string[];
  }) => Promise<void>;
  onClose: () => void;
}

const MAX_AMMO = 6;
const MAX_FUEL = 100;

export const CalendarKidsAdventureModal: React.FC<CalendarKidsAdventureModalProps> = ({
  kidName = 'אלוף',
  initialHeroId = 'cyber_ninja',
  ownedHeroIds = ['cyber_ninja'],
  initialCoins = 25,
  grade = 'g5_6',
  subject = 'mix',
  skillLevel = 2,
  focusUnitIds,
  customVocab = [],
  masteredWords = [],
  weakWords = [],
  onFinishAdventure,
  onClose,
}) => {
  const [activeHeroId, setActiveHeroId] = useState(initialHeroId);
  const heroDef = useMemo(() => getArenaHeroById(activeHeroId), [activeHeroId]);

  const [coins, setCoins] = useState(Math.max(20, initialCoins));
  const [sessionCoinsEarned, setSessionCoinsEarned] = useState(0);
  const [sessionXpEarned, setSessionXpEarned] = useState(0);
  const [ammo, setAmmo] = useState(MAX_AMMO);
  const [fuel, setFuel] = useState(MAX_FUEL);
  const [hp, setHp] = useState(5);

  const [activeVehicle, setActiveVehicle] = useState<AdventureVehicleId>('walk');
  const [unlockedVehicles, setUnlockedVehicles] = useState<AdventureVehicleId[]>(['walk']);
  const [activeWeapon, setActiveWeapon] = useState<AdventureWeaponId>('bolt_blade');
  const [unlockedWeapons, setUnlockedWeapons] = useState<AdventureWeaponId[]>(['bolt_blade']);

  const [zoneBanner, setZoneBanner] = useState<{ name: string; color: string }>({ name: '🌲 יער הזאבים', color: '#4ade80' });
  const [chestsOpened, setChestsOpened] = useState(0);
  const [enemiesDefeated, setEnemiesDefeated] = useState(0);
  const [bossDefeated, setBossDefeated] = useState(false);

  const [showGarage, setShowGarage] = useState(false);
  const [showSkins, setShowSkins] = useState(false);
  const [activeQuizModal, setActiveQuizModal] = useState<{
    reason: 'recharge' | 'chest';
    chestId?: string;
    question: KidsStudyQuestion;
    coinBypassCost: number;
  } | null>(null);
  const [quizSelectedOpt, setQuizSelectedOpt] = useState<number | null>(null);
  const [showQuizHint, setShowQuizHint] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef(createInitialAdventureWorld());
  const playerRef = useRef({ x: 260, y: 260, vx: 0, vy: 0, targetX: null as number | null, targetY: null as number | null, invulnUntil: 0 });
  const projectilesRef = useRef<AdventureProjectile[]>([]);
  const floatsRef = useRef<AdventureFloatingText[]>([]);
  const keysRef = useRef<Set<string>>(new Set());
  const imagesRef = useRef<Record<string, HTMLImageElement>>({});

  // Sync reactive HUD refs for 60fps Canvas loop
  const stateRef = useRef({
    ammo,
    fuel,
    coins,
    activeVehicle,
    activeWeapon,
    activeHeroId,
    paused: false,
  });
  stateRef.current = {
    ammo,
    fuel,
    coins,
    activeVehicle,
    activeWeapon,
    activeHeroId,
    paused: Boolean(activeQuizModal || showGarage || showSkins),
  };

  const correctWordsRef = useRef<Set<string>>(new Set());
  const wrongWordsRef = useRef<Set<string>>(new Set());
  const savedExitRef = useRef(false);

  const weaponDef = useMemo(
    () => ADVENTURE_WEAPONS.find((w) => w.id === activeWeapon) || ADVENTURE_WEAPONS[0],
    [activeWeapon]
  );

  // Preload 3D portraits & jeep image into Canvas cache
  useEffect(() => {
    const urls = [
      ...ARENA_HEROES.map((h) => h.imageUrl),
      '/kids-adventure/vehicle-jeep.jpg',
      '/kids-arena/boss-shadow.jpg',
      '/kids-arena/boss-frost.jpg',
      '/kids-arena/boss-glitch.jpg',
      '/kids-arena/boss-lava.jpg',
    ];
    urls.forEach((src) => {
      if (imagesRef.current[src]) return;
      const img = new Image();
      img.src = src;
      imagesRef.current[src] = img;
    });
  }, []);

  const addFloat = (x: number, y: number, text: string, color = '#fde047') => {
    floatsRef.current.push({ id: Date.now() + Math.random(), x, y, text, color, life: 52 });
  };

  const pickFreshExamQuestion = (): KidsStudyQuestion => {
    const batch = generateAdaptiveQuestionBatch(
      grade,
      subject,
      skillLevel,
      3,
      focusUnitIds,
      weakWords,
      customVocab,
      undefined,
      masteredWords
    );
    return batch[0];
  };

  const openRechargeModal = () => {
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
    const cGain = Math.round(chest.rewardCoins * multiplier);
    const aGain = Math.min(MAX_AMMO, chest.rewardAmmo);
    const fGain = chest.rewardFuel;

    playDragonFireMatchSound(3);
    setCoins((c) => c + cGain);
    setSessionCoinsEarned((s) => s + cGain);
    setSessionXpEarned((x) => x + (multiplier > 1 ? 14 : 8));
    setAmmo((a) => Math.min(MAX_AMMO, a + aGain));
    setFuel((f) => Math.min(MAX_FUEL, f + fGain));
    setChestsOpened((n) => n + 1);
    addFloat(chest.x, chest.y - 24, `+${cGain} 🪙  +${aGain} ⚡`, '#fde047');
  };

  const handleFireWeapon = () => {
    unlockKidsAudio();
    if (stateRef.current.paused) return;
    if (ammo <= 0) {
      openRechargeModal();
      return;
    }

    const p = playerRef.current;
    const enemies = worldRef.current.enemies.filter((e) => !e.defeated);
    let nearest: AdventureEnemy | null = null;
    let bestDist = weaponDef.range + 120;
    for (const e of enemies) {
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = e;
      }
    }

    const angle = nearest ? Math.atan2(nearest.y - p.y, nearest.x - p.x) : 0;
    const speed = 11;
    projectilesRef.current.push({
      id: `pr_${Date.now()}_${Math.random()}`,
      x: p.x,
      y: p.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color: weaponDef.color,
      damage: weaponDef.damage,
      life: 40,
    });

    playHeroAttackSound(weaponDef.damage);
    setAmmo((a) => Math.max(0, a - 1));
  };

  const handleInteractNearestChest = () => {
    unlockKidsAudio();
    const p = playerRef.current;
    const nearby = worldRef.current.chests.find(
      (ch) => !ch.opened && Math.hypot(ch.x - p.x, ch.y - p.y) < 76
    );
    if (!nearby) return;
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

  // Keyboard support for desktop testing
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
  }, [ammo, activeWeapon]);

  // 60FPS 2.5D Adventure Game Loop
  useEffect(() => {
    let rafId = 0;
    let tick = 0;

    const loop = () => {
      tick++;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const vw = canvas.width;
        const vh = canvas.height;
        const p = playerRef.current;
        const st = stateRef.current;
        const vDef = ADVENTURE_VEHICLES.find((v) => v.id === st.activeVehicle) || ADVENTURE_VEHICLES[0];

        if (!st.paused) {
          // 1. Movement (Keys or Tap-Target)
          let dx = 0;
          let dy = 0;
          const keys = keysRef.current;
          if (keys.has('arrowleft') || keys.has('a')) dx -= 1;
          if (keys.has('arrowright') || keys.has('d')) dx += 1;
          if (keys.has('arrowup') || keys.has('w')) dy -= 1;
          if (keys.has('arrowdown') || keys.has('s')) dy += 1;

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
            const len = Math.hypot(dx, dy) || 1;
            const usingFuelVehicle = st.activeVehicle !== 'walk' && st.fuel > 0;
            const speed = 3.2 * (usingFuelVehicle ? vDef.speedMultiplier : 1);
            const nextX = Math.max(40, Math.min(WORLD_WIDTH - 40, p.x + (dx / len) * speed));
            const nextY = Math.max(40, Math.min(WORLD_HEIGHT - 40, p.y + (dy / len) * speed));

            const canFly = vDef.canFlyOverWater && st.fuel > 0;
            if (!isBlockedByRiver(nextX, nextY, canFly)) {
              p.x = nextX;
              p.y = nextY;
            }
            if (usingFuelVehicle && tick % 24 === 0) {
              setFuel((f) => Math.max(0, f - 1));
            }
            if (tick % 18 === 0) {
              const z = getZoneNameAt(p.x, p.y);
              setZoneBanner((prev) => (prev.name === z.name ? prev : z));
            }
          }

          // 2. Auto-open common chests when walking right over them!
          for (const ch of worldRef.current.chests) {
            if (!ch.opened && !ch.requiresQuizKey && Math.hypot(ch.x - p.x, ch.y - p.y) < 42) {
              grantChestRewards(ch, 1);
            }
          }

          // 3. Projectiles update + Enemy hit detection
          const nextProjs: AdventureProjectile[] = [];
          for (const pr of projectilesRef.current) {
            pr.x += pr.vx;
            pr.y += pr.vy;
            pr.life -= 1;
            let hit = false;
            for (const e of worldRef.current.enemies) {
              if (e.defeated) continue;
              if (Math.hypot(e.x - pr.x, e.y - pr.y) < e.radius + 10) {
                hit = true;
                e.hp -= pr.damage;
                e.hitFlashUntil = Date.now() + 180;
                addFloat(e.x, e.y - 22, `-${pr.damage} 💥`, '#fb923c');
                if (e.hp <= 0) {
                  e.defeated = true;
                  playVictoryFanfareSound();
                  setCoins((c) => c + e.rewardCoins);
                  setSessionCoinsEarned((s) => s + e.rewardCoins);
                  setSessionXpEarned((x) => x + e.rewardXp);
                  setEnemiesDefeated((n) => n + 1);
                  if (e.kind === 'king_boss') {
                    setBossDefeated(true);
                    addFloat(e.x, e.y - 40, `👑 הבסת את מלך הבוסים! +${e.rewardCoins} 🪙`, '#fde047');
                  } else {
                    addFloat(e.x, e.y - 34, `🏆 +${e.rewardCoins} 🪙 +${e.rewardXp} ⭐`, '#4ade80');
                  }
                }
                break;
              }
            }
            if (!hit && pr.life > 0) nextProjs.push(pr);
          }
          projectilesRef.current = nextProjs;

          // 4. Enemy patrol / chase AI
          for (const e of worldRef.current.enemies) {
            if (e.defeated) continue;
            const dToPlayer = Math.hypot(p.x - e.x, p.y - e.y);
            if (dToPlayer < 240 && dToPlayer > e.radius + 16) {
              e.x += ((p.x - e.x) / dToPlayer) * e.speed;
              e.y += ((p.y - e.y) / dToPlayer) * e.speed;
            } else if (dToPlayer <= e.radius + 18 && Date.now() > p.invulnUntil) {
              p.invulnUntil = Date.now() + 1400;
              playMatchWrongSound();
              setHp((h) => Math.max(1, h - 1));
              addFloat(p.x, p.y - 30, 'אאוץ׳! השתמש בנשק ⚡', '#f87171');
            } else {
              // Gentle return toward home patrol
              const dHome = Math.hypot(e.homeX - e.x, e.homeY - e.y);
              if (dHome > 12) {
                e.x += ((e.homeX - e.x) / dHome) * 0.6;
                e.y += ((e.homeY - e.y) / dHome) * 0.6;
              }
            }
          }
        }

        // 5. Camera centered on player
        const camX = Math.max(0, Math.min(WORLD_WIDTH - vw, p.x - vw / 2));
        const camY = Math.max(0, Math.min(WORLD_HEIGHT - vh, p.y - vh / 2));

        ctx.save();
        ctx.clearRect(0, 0, vw, vh);
        ctx.translate(-camX, -camY);

        // Draw 4 Biome Landscapes
        // Forest (top-left)
        ctx.fillStyle = '#14532d';
        ctx.fillRect(0, 0, 800, 560);
        // City (top-right)
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(800, 0, 800, 560);
        // City roads
        ctx.fillStyle = '#334155';
        ctx.fillRect(800, 260, 800, 54);
        ctx.fillRect(1140, 0, 54, 560);
        ctx.strokeStyle = '#facc15';
        ctx.setLineDash([14, 14]);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(800, 287);
        ctx.lineTo(1600, 287);
        ctx.stroke();
        ctx.setLineDash([]);

        // Desert (bottom-left)
        ctx.fillStyle = '#92400e';
        ctx.fillRect(0, 560, 800, 540);
        // Volcano Boss Zone (bottom-right)
        ctx.fillStyle = '#450a0a';
        ctx.fillRect(800, 560, 800, 540);

        // River & Wooden Bridge
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(780, 560, 60, 540);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(772, 745, 76, 80);
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 2;
        ctx.strokeRect(772, 745, 76, 80);

        // Draw Landmarks (Houses, Trees, Garage, Castle)
        for (const lm of worldRef.current.landmarks) {
          ctx.font = `${lm.size}px system-ui`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const icon =
            lm.kind === 'house'
              ? '🏠'
              : lm.kind === 'garage'
                ? '⛽'
                : lm.kind === 'castle'
                  ? '🏰'
                  : lm.kind === 'palm'
                    ? '🌴'
                    : lm.kind === 'rock'
                      ? '🪨'
                      : '🌲';
          ctx.fillText(icon, lm.x, lm.y);
          if (lm.label) {
            ctx.font = 'bold 12px system-ui';
            ctx.fillStyle = '#ffffff';
            ctx.fillText(lm.label, lm.x, lm.y + lm.size * 0.65);
          }
        }

        // Draw Chests
        for (const ch of worldRef.current.chests) {
          if (ch.opened) continue;
          const pulse = Math.sin(tick * 0.1) * 3;
          ctx.beginPath();
          ctx.arc(ch.x, ch.y, 24 + pulse * 0.4, 0, Math.PI * 2);
          ctx.fillStyle =
            ch.rarity === 'legendary'
              ? 'rgba(250, 204, 21, 0.32)'
              : ch.rarity === 'rare'
                ? 'rgba(168, 85, 247, 0.3)'
                : 'rgba(56, 189, 248, 0.22)';
          ctx.fill();
          ctx.font = '28px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ch.requiresQuizKey ? '🎁' : '🧰', ch.x, ch.y + pulse * 0.3);
          if (ch.requiresQuizKey) {
            ctx.font = 'bold 10px system-ui';
            ctx.fillStyle = '#fde047';
            ctx.fillText('🔑 ×2 Loot', ch.x, ch.y - 26);
          }
        }

        // Draw Enemies (with 3D circular portraits!)
        for (const e of worldRef.current.enemies) {
          if (e.defeated) continue;
          const isFlashing = Date.now() < e.hitFlashUntil;
          // Shadow
          ctx.beginPath();
          ctx.ellipse(e.x, e.y + e.radius - 2, e.radius * 0.8, 8, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.fill();

          const img = e.imageUrl ? imagesRef.current[e.imageUrl] : null;
          ctx.save();
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
          ctx.clip();
          if (img && img.complete && img.naturalWidth > 0) {
            ctx.drawImage(img, e.x - e.radius, e.y - e.radius, e.radius * 2, e.radius * 2);
          } else {
            ctx.fillStyle = '#dc2626';
            ctx.fill();
          }
          if (isFlashing) {
            ctx.fillStyle = 'rgba(255,255,255,0.65)';
            ctx.fill();
          }
          ctx.restore();

          ctx.beginPath();
          ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
          ctx.lineWidth = e.kind === 'king_boss' ? 4 : 2.5;
          ctx.strokeStyle = e.kind === 'king_boss' ? '#facc15' : '#f87171';
          ctx.stroke();

          // HP bar above enemy
          const bw = e.radius * 2;
          const pct = Math.max(0, e.hp / e.maxHp);
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          ctx.fillRect(e.x - bw / 2, e.y - e.radius - 14, bw, 7);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(e.x - bw / 2, e.y - e.radius - 14, bw * pct, 7);
          ctx.font = 'bold 11px system-ui';
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.fillText(e.name, e.x, e.y - e.radius - 22);
        }

        // Draw Projectiles
        for (const pr of projectilesRef.current) {
          ctx.beginPath();
          ctx.arc(pr.x, pr.y, 7, 0, Math.PI * 2);
          ctx.fillStyle = pr.color;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }

        // Draw Player (3D Hero Portrait + Vehicle 3D Jeep / Helicopter Rotor!)
        const hoverY = st.activeVehicle === 'heli' && st.fuel > 0 ? -12 + Math.sin(tick * 0.25) * 4 : 0;
        // Ground shadow
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 24, 22, 8, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fill();

        const currentHero = getArenaHeroById(st.activeHeroId);
        const avatarImgSrc =
          st.activeVehicle === 'jeep' && st.fuel > 0
            ? '/kids-adventure/vehicle-jeep.jpg'
            : currentHero.imageUrl;
        const pImg = imagesRef.current[avatarImgSrc];
        const pRadius = 26;

        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y + hoverY, pRadius, 0, Math.PI * 2);
        ctx.clip();
        if (pImg && pImg.complete && pImg.naturalWidth > 0) {
          ctx.drawImage(pImg, p.x - pRadius, p.y + hoverY - pRadius, pRadius * 2, pRadius * 2);
        } else {
          ctx.fillStyle = '#3b82f6';
          ctx.fill();
        }
        ctx.restore();

        ctx.beginPath();
        ctx.arc(p.x, p.y + hoverY, pRadius, 0, Math.PI * 2);
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = st.activeVehicle === 'heli' ? '#facc15' : '#38bdf8';
        ctx.stroke();

        // Spinning helicopter blades above hero when flying!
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
        }

        // Tap-to-move destination marker
        if (p.targetX !== null && p.targetY !== null) {
          ctx.beginPath();
          ctx.arc(p.targetX, p.targetY, 10, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Draw Floating Texts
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

    // Also check if user tapped right on a nearby chest!
    const tappedChest = worldRef.current.chests.find(
      (ch) => !ch.opened && Math.hypot(ch.x - (sx + camX), ch.y - (sy + camY)) < 48
    );
    if (tappedChest && Math.hypot(tappedChest.x - p.x, tappedChest.y - p.y) < 110) {
      handleInteractNearestChest();
    }
  };

  const handleQuizAnswer = (optIdx: number) => {
    if (!activeQuizModal || quizSelectedOpt !== null) return;
    unlockKidsAudio();
    setQuizSelectedOpt(optIdx);
    const q = activeQuizModal.question;
    const isCorrect = optIdx === q.correctIndex;
    if (isCorrect) {
      playDragonFireMatchSound(2);
      const m = q.prompt.match(/"([^"]+)"/);
      if (m?.[1]) correctWordsRef.current.add(m[1]);
    } else {
      playMatchWrongSound();
      const m = q.prompt.match(/"([^"]+)"/);
      if (m?.[1]) wrongWordsRef.current.add(m[1]);
    }

    window.setTimeout(() => {
      if (isCorrect) {
        if (activeQuizModal.reason === 'recharge') {
          setAmmo(MAX_AMMO);
          setFuel(MAX_FUEL);
          setCoins((c) => c + 15);
          setSessionCoinsEarned((s) => s + 15);
          setSessionXpEarned((x) => x + 8);
          addFloat(playerRef.current.x, playerRef.current.y - 30, '⚡ נשק + דלק מלא! +15 🪙', '#4ade80');
        } else if (activeQuizModal.chestId) {
          const ch = worldRef.current.chests.find((x) => x.id === activeQuizModal.chestId);
          if (ch) grantChestRewards(ch, 2);
        }
        setActiveQuizModal(null);
      } else {
        // Offer a fresh question on miss so kid never gets stuck!
        setQuizSelectedOpt(null);
        setShowQuizHint(true);
      }
    }, 700);
  };

  const handleCoinBypass = () => {
    if (!activeQuizModal || coins < activeQuizModal.coinBypassCost) return;
    unlockKidsAudio();
    playUiTapSound();
    setCoins((c) => c - activeQuizModal.coinBypassCost);
    if (activeQuizModal.reason === 'recharge') {
      setAmmo(MAX_AMMO);
      setFuel(MAX_FUEL);
      addFloat(playerRef.current.x, playerRef.current.y - 30, '⚡ נטען במטבעות!', '#fde047');
    } else if (activeQuizModal.chestId) {
      const ch = worldRef.current.chests.find((x) => x.id === activeQuizModal.chestId);
      if (ch) grantChestRewards(ch, 1);
    }
    setActiveQuizModal(null);
  };

  const handleExitAndSave = async () => {
    if (!savedExitRef.current && (sessionCoinsEarned > 0 || sessionXpEarned > 0 || chestsOpened > 0 || enemiesDefeated > 0)) {
      savedExitRef.current = true;
      await onFinishAdventure({
        coinsEarned: sessionCoinsEarned,
        xpEarned: Math.max(5, sessionXpEarned),
        chestsOpened,
        enemiesDefeated,
        bossDefeated,
        correctWords: Array.from(correctWordsRef.current),
        wrongWords: Array.from(wrongWordsRef.current),
      });
    }
    onClose();
  };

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
      }}
    >
      {/* Top Adventure HUD */}
      <div
        style={{
          padding: '0.55rem 0.75rem',
          background: 'linear-gradient(135deg, #0f172a, #1e1b4b)',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.4rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <img
            src={heroDef.imageUrl}
            alt={heroDef.name}
            onClick={() => setShowSkins(true)}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              objectFit: 'cover',
              border: '2px solid #facc15',
              cursor: 'pointer',
            }}
          />
          <div>
            <div style={{ fontSize: '0.84rem', fontWeight: 900, color: zoneBanner.color }}>
              {zoneBanner.name}
            </div>
            <div style={{ fontSize: '0.67rem', color: '#cbd5e1', fontWeight: 700 }}>
              {kidName} • 🎁 {chestsOpened}/7 • ⚔️ {enemiesDefeated}/4
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <span style={{ background: 'rgba(250,204,21,0.18)', border: '1px solid #facc15', borderRadius: '999px', padding: '2px 8px', fontSize: '0.74rem', fontWeight: 900, color: '#fde047' }}>
            🪙 {coins}
          </span>
          <span style={{ background: ammo <= 1 ? 'rgba(220,38,38,0.35)' : 'rgba(56,189,248,0.2)', border: '1px solid #38bdf8', borderRadius: '999px', padding: '2px 8px', fontSize: '0.74rem', fontWeight: 900 }}>
            ⚡ {ammo}/{MAX_AMMO}
          </span>
          <span style={{ background: 'rgba(251,146,60,0.2)', border: '1px solid #fb923c', borderRadius: '999px', padding: '2px 8px', fontSize: '0.74rem', fontWeight: 900 }}>
            ⛽ {fuel}%
          </span>
          <span style={{ fontSize: '0.74rem', fontWeight: 900 }}>❤️ {hp}</span>
          <button
            type="button"
            onClick={handleExitAndSave}
            style={{
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'rgba(255,255,255,0.12)',
              color: '#ffffff',
              borderRadius: '10px',
              padding: '4px 10px',
              fontSize: '0.74rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            שמור וצא ✕
          </button>
        </div>
      </div>

      {/* Live 60fps 2.5D World Canvas */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden', background: '#0f172a' }}>
        <canvas
          ref={canvasRef}
          width={640}
          height={440}
          onPointerDown={handleCanvasPointer}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            objectFit: 'cover',
            cursor: 'crosshair',
          }}
        />

        {/* Quick Tap Tip Pill */}
        <div
          style={{
            position: 'absolute',
            top: '8px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(2, 6, 23, 0.72)',
            border: '1px solid rgba(255,255,255,0.16)',
            borderRadius: '999px',
            padding: '3px 12px',
            fontSize: '0.7rem',
            fontWeight: 800,
            color: '#e2e8f0',
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          👆 לחץ בכל מקום במפה כדי לטייל • ⚡ ירה באויבים • 🎁 אסוף תיבות!
        </div>
      </div>

      {/* Bottom Action Controls (Roblox Mobile Controls) */}
      <div
        style={{
          padding: '0.6rem 0.75rem',
          background: '#0f172a',
          borderTop: '1px solid rgba(255,255,255,0.12)',
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: '0.45rem',
        }}
      >
        <button
          type="button"
          onClick={handleFireWeapon}
          style={{
            border: 'none',
            borderBottom: '4px solid #0369a1',
            borderRadius: '14px',
            padding: '0.65rem 0.35rem',
            background: ammo > 0 ? 'linear-gradient(135deg, #0ea5e9, #2563eb)' : 'linear-gradient(135deg, #dc2626, #991b1b)',
            color: '#ffffff',
            fontWeight: 900,
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          {ammo > 0 ? `${weaponDef.emoji} ירה (${ammo})` : '⚡ טען נשק!'}
        </button>

        <button
          type="button"
          onClick={handleInteractNearestChest}
          style={{
            border: 'none',
            borderBottom: '4px solid #b45309',
            borderRadius: '14px',
            padding: '0.65rem 0.35rem',
            background: 'linear-gradient(135deg, #f59e0b, #d97706)',
            color: '#ffffff',
            fontWeight: 900,
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          🎁 פתח תיבה
        </button>

        <button
          type="button"
          onClick={() => setShowGarage(true)}
          style={{
            border: 'none',
            borderBottom: '4px solid #6d28d9',
            borderRadius: '14px',
            padding: '0.65rem 0.35rem',
            background: 'linear-gradient(135deg, #8b5cf6, #7c3aed)',
            color: '#ffffff',
            fontWeight: 900,
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          🚙🚁 מוסך ונשק
        </button>

        <button
          type="button"
          onClick={() => setShowSkins(true)}
          style={{
            border: 'none',
            borderBottom: '4px solid #047857',
            borderRadius: '14px',
            padding: '0.65rem 0.35rem',
            background: 'linear-gradient(135deg, #10b981, #059669)',
            color: '#ffffff',
            fontWeight: 900,
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          👕 סקינים 3D
        </button>
      </div>

      {/* GARAGE & WEAPONS OVERLAY */}
      {showGarage && (
        <div
          onClick={() => setShowGarage(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 1000000, background: 'rgba(2,6,23,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: '420px', borderRadius: '22px', background: '#0f172a', border: '2px solid #8b5cf6', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 900, fontSize: '1rem' }}>🚙🚁 מוסך רכבים ונשקי קסם (🪙 {coins})</div>
              <button type="button" onClick={() => setShowGarage(false)} style={{ border: 'none', background: 'rgba(255,255,255,0.12)', color: '#fff', borderRadius: '50%', width: '28px', height: '28px', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#93c5fd' }}>כלי רכב ומסוקים:</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {ADVENTURE_VEHICLES.map((v) => {
                const owned = unlockedVehicles.includes(v.id);
                const equipped = activeVehicle === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      if (owned) {
                        setActiveVehicle(v.id);
                        setShowGarage(false);
                      } else if (coins >= v.unlockCostCoins) {
                        setCoins((c) => c - v.unlockCostCoins);
                        setUnlockedVehicles((prev) => [...prev, v.id]);
                        setActiveVehicle(v.id);
                        playVictoryFanfareSound();
                        setShowGarage(false);
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.6rem 0.75rem',
                      borderRadius: '14px',
                      border: equipped ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.16)',
                      background: equipped ? 'rgba(250,204,21,0.18)' : 'rgba(255,255,255,0.06)',
                      color: '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontSize: '1.4rem' }}>{v.emoji}</span>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 900, fontSize: '0.86rem' }}>{v.name}</div>
                        <div style={{ fontSize: '0.68rem', color: '#cbd5e1' }}>
                          מהירות ×{v.speedMultiplier} {v.canFlyOverWater ? '• עף מעל נהרות! ✈️' : ''}
                        </div>
                      </div>
                    </div>
                    <span style={{ fontWeight: 900, fontSize: '0.78rem', color: owned ? '#4ade80' : '#fde047' }}>
                      {equipped ? '✅ מצויד' : owned ? 'בחר' : `🪙 ${v.unlockCostCoins}`}
                    </span>
                  </button>
                );
              })}
            </div>

            <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#fb923c' }}>נשקי קסם (ללא אלימות — מביס מפלצות):</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {ADVENTURE_WEAPONS.map((w) => {
                const owned = unlockedWeapons.includes(w.id);
                const equipped = activeWeapon === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      if (owned) {
                        setActiveWeapon(w.id);
                        setShowGarage(false);
                      } else if (coins >= w.unlockCostCoins) {
                        setCoins((c) => c - w.unlockCostCoins);
                        setUnlockedWeapons((prev) => [...prev, w.id]);
                        setActiveWeapon(w.id);
                        playVictoryFanfareSound();
                        setShowGarage(false);
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.6rem 0.75rem',
                      borderRadius: '14px',
                      border: equipped ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.16)',
                      background: equipped ? 'rgba(250,204,21,0.18)' : 'rgba(255,255,255,0.06)',
                      color: '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 900, fontSize: '0.86rem' }}>{w.name}</div>
                      <div style={{ fontSize: '0.68rem', color: '#cbd5e1' }}>עוצמה: {w.damage} 💥 • טווח: {w.range}</div>
                    </div>
                    <span style={{ fontWeight: 900, fontSize: '0.78rem', color: owned ? '#4ade80' : '#fde047' }}>
                      {equipped ? '✅ מצויד' : owned ? 'בחר' : `🪙 ${w.unlockCostCoins}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3D SKINS PICKER OVERLAY */}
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

      {/* RECHARGE / LEGENDARY CHEST QUIZ OVERLAY (Choice: Free Exam Question OR Pay Coins!) */}
      {activeQuizModal && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1000001, background: 'rgba(2,6,23,0.88)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0.85rem' }}
        >
          <div
            style={{ width: '100%', maxWidth: '430px', borderRadius: '22px', background: 'linear-gradient(180deg, #0f172a, #1e1b4b)', border: '2px solid #facc15', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 900, fontSize: '0.96rem', color: '#fde047' }}>
                {activeQuizModal.reason === 'recharge'
                  ? '⚡ טעינת נשק ודלק!'
                  : '🎁 תיבה אגדית נעולת קסם! (×2 Loot)'}
              </div>
              <button type="button" onClick={() => setActiveQuizModal(null)} style={{ border: 'none', background: 'rgba(255,255,255,0.12)', color: '#fff', borderRadius: '50%', width: '28px', height: '28px', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '16px', padding: '0.85rem', textAlign: 'center' }}>
              <StudyPromptDisplay prompt={activeQuizModal.question.prompt} />
            </div>

            {activeQuizModal.question.hint && (
              <SmartRuleHintBox
                hint={activeQuizModal.question.hint}
                isOpen={showQuizHint}
                onToggle={() => setShowQuizHint((v) => !v)}
                theme="dark"
              />
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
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
                      borderBottom: '4px solid #334155',
                      borderRadius: '13px',
                      padding: '0.72rem 0.5rem',
                      background:
                        quizSelectedOpt !== null && isCorrect
                          ? '#16a34a'
                          : quizSelectedOpt !== null && picked
                            ? '#dc2626'
                            : 'rgba(30,41,59,0.95)',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.88rem',
                      cursor: 'pointer',
                    }}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {/* Roblox Alternative: Skip question by spending earned Coins! */}
            <button
              type="button"
              disabled={coins < activeQuizModal.coinBypassCost}
              onClick={handleCoinBypass}
              style={{
                border: '1px solid rgba(250,204,21,0.55)',
                borderRadius: '12px',
                padding: '0.55rem',
                background: coins >= activeQuizModal.coinBypassCost ? 'rgba(250,204,21,0.2)' : 'rgba(255,255,255,0.05)',
                color: coins >= activeQuizModal.coinBypassCost ? '#fde047' : '#64748b',
                fontWeight: 900,
                fontSize: '0.78rem',
                cursor: coins >= activeQuizModal.coinBypassCost ? 'pointer' : 'not-allowed',
              }}
            >
              🪙 או שלם {activeQuizModal.coinBypassCost} מטבעות לטעינה/פתיחה מיידית (יש לך {coins} 🪙)
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalNode, document.body);
};
