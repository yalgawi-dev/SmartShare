'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ADVENTURE_RARITY_META } from '@/utils/kidsAdventureEngine';
import { getArenaHeroById } from '@/utils/kidsArenaCatalog';
import { buildCute3DPetMesh, getHero3DVisualSpec } from '@/utils/kidsAdventure3dMeshes';
import {
  getCompanionPetById,
  KIDS_PET_EGGS,
  rollPetFromEgg,
  type KidsCompanionPetDef,
  type KidsPetEggDef,
} from '@/utils/kidsPetEggsEngine';
import {
  attach3DAdultCrown,
  attach3DMutationVisuals,
  computePet3DScale,
  computePetGrowthStage,
  getPetMutationById,
  loadKidsFriends,
  loadLocalPetEvolutionState,
  PET_GROWTH_META,
  rollCentralMutation,
  saveLocalPetEvolutionState,
  type LocalPetEvolutionState,
  type PetMutationDef,
  type PetMutationRecord,
} from '@/utils/kidsPetEvolutionEngine';
import {
  loadGlbHeroInstance,
  pickGlbIdleClip,
  pickGlbRunClip,
  type LoadedGlbHeroInstance,
} from '@/utils/kidsGlbHeroLoader';
import { playDragonFireMatchSound, playUiTapSound, playVictoryFanfareSound } from '@/utils/kidsSoundEngine';
import { speakEnglish } from './StudyPromptDisplay';
import { CalendarKidsPetTradeModal } from './CalendarKidsPetTradeModal';
import { auth } from '@/lib/firebase';
import {
  cloudSlotMapToNumeric,
  fetchLiveNeighborBases,
  loadOrMigrateKidsCloudBase,
  numericSlotMapToCloud,
  saveKidsCloudBasePatch,
  type KidsCloudBaseDoc,
} from '@/services/kidsBaseCloudService';

interface RobloxPetBase3DSceneProps {
  activeHeroId: string;
  coins?: number;
  ownedPetIds: string[];
  equippedPetId: string | null;
  rescuedPetCounts?: Record<string, number>;
  defaultBaseName?: string;
  closeLabel?: string;
  onHatchComplete?: (params: {
    nextCoins: number;
    nextOwnedPetIds: string[];
    nextEquippedPetId: string;
    petName: string;
  }) => void;
  onEquipPet: (petId: string | null) => void;
  onOpenEggsAlbum?: () => void;
  onClose: () => void;
}

interface BaseStationDef {
  index: number;
  floor: 1 | 2 | 3;
  x: number;
  y: number;
  z: number;
}

const FLOOR3_UNLOCK_COST = 25000;
const FLOOR3_STORAGE_KEY = 'smartshare_pet_base_floor3_v1';
const BASE_LOCKED_STORAGE_KEY = 'smartshare_pet_base_locked_v1';

// Up to 18 Glowing Pedestal Stations (Hard Cap!): 6 Floor 1 + 6 Floor 2 + 6 Unlockable Floor 3 VIP Penthouse!
const BASE_STATIONS: BaseStationDef[] = [
  // Floor 1 — Left Row
  { index: 0, floor: 1, x: -5.2, y: 0, z: -4.2 },
  { index: 1, floor: 1, x: -5.2, y: 0, z: 0.0 },
  { index: 2, floor: 1, x: -5.2, y: 0, z: 4.2 },
  // Floor 1 — Right Row
  { index: 3, floor: 1, x: 5.2, y: 0, z: -4.2 },
  { index: 4, floor: 1, x: 5.2, y: 0, z: 0.0 },
  { index: 5, floor: 1, x: 5.2, y: 0, z: 4.2 },
  // Floor 2 (Upper VIP Deck) — Left Row
  { index: 6, floor: 2, x: -5.2, y: 4.6, z: -4.2 },
  { index: 7, floor: 2, x: -5.2, y: 4.6, z: 0.0 },
  { index: 8, floor: 2, x: -5.2, y: 4.6, z: 4.2 },
  // Floor 2 (Upper VIP Deck) — Right Row
  { index: 9, floor: 2, x: 5.2, y: 4.6, z: -4.2 },
  { index: 10, floor: 2, x: 5.2, y: 4.6, z: 0.0 },
  { index: 11, floor: 2, x: 5.2, y: 4.6, z: 4.2 },
  // Floor 3 (Golden VIP Penthouse — Unlockable Cap = 18!) — Left Row
  { index: 12, floor: 3, x: -5.2, y: 9.2, z: -4.2 },
  { index: 13, floor: 3, x: -5.2, y: 9.2, z: 0.0 },
  { index: 14, floor: 3, x: -5.2, y: 9.2, z: 4.2 },
  // Floor 3 (Golden VIP Penthouse) — Right Row
  { index: 15, floor: 3, x: 5.2, y: 9.2, z: -4.2 },
  { index: 16, floor: 3, x: 5.2, y: 9.2, z: 0.0 },
  { index: 17, floor: 3, x: 5.2, y: 9.2, z: 4.2 },
];

const BASE_LAYOUT_STORAGE_KEY = 'smartshare_pet_base_slots_v1';
const BASE_NAME_STORAGE_KEY = 'smartshare_pet_base_name_v1';

// Dedicated Mystical Egg Pavilion sitting proudly along the North-West side of the Long Central Street!
const EGG_PAVILION_CENTER = { x: -16.5, z: 0.0 };
const EGG_DOCK_POSITIONS: Array<{ eggId: KidsPetEggDef['id']; x: number; z: number }> = [
  { eggId: 'egg_forest', x: -20.1, z: -2.4 },
  { eggId: 'egg_gold', x: -17.8, z: -4.2 },
  { eggId: 'egg_galaxy', x: -15.2, z: -4.2 },
  { eggId: 'egg_omega', x: -12.9, z: -2.4 },
];

function finalizeCrispCanvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  // Disable mipmap blurring so Hebrew/English signs stay RAZOR-SHARP at every distance!
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createProceduralSurfaceTexture(kind: 'grass' | 'tiles' | 'asphalt'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    if (kind === 'grass') {
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = i % 3 === 0 ? '#16a34a' : i % 3 === 1 ? '#4ade80' : '#15803d';
        const gx = (i * 53) % 256;
        const gy = (i * 97) % 256;
        ctx.fillRect(gx, gy, 4 + (i % 5), 10 + (i % 8));
      }
    } else if (kind === 'tiles') {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 3;
      for (let g = 0; g <= 256; g += 64) {
        ctx.beginPath();
        ctx.moveTo(g, 0);
        ctx.lineTo(g, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, g);
        ctx.lineTo(256, g);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillRect(128, 128, 64, 64);
    } else {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 500; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.18)';
        ctx.fillRect((i * 71) % 256, (i * 113) % 256, 3, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === 'grass' ? 22 : kind === 'asphalt' ? 18 : 6, kind === 'grass' ? 22 : kind === 'asphalt' ? 3 : 6);
  tex.anisotropy = 8;
  return tex;
}

function createBaseNameBannerTexture(name: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 224;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, c.width, c.height);
    const grad = ctx.createLinearGradient(0, 0, c.width, c.height);
    grad.addColorStop(0, '#090d1f');
    grad.addColorStop(0.5, '#1e1b4b');
    grad.addColorStop(1, '#090d1f');
    ctx.fillStyle = grad;
    ctx.shadowColor = '#00f5ff';
    ctx.shadowBlur = 22;
    ctx.strokeStyle = '#00f5ff';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.roundRect(18, 18, 988, 188, 38);
    ctx.fill();
    ctx.stroke();

    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 76px "Heebo", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`🏛️ ${name}`, 512, 114);
  }
  return finalizeCrispCanvasTexture(c);
}

function createEggPodSignSprite(egg: KidsPetEggDef): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = 'rgba(9, 13, 31, 0.96)';
    ctx.shadowColor = egg.borderColor;
    ctx.shadowBlur = 20;
    ctx.strokeStyle = egg.borderColor;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.roundRect(16, 16, 608, 224, 34);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 10;
    ctx.fillStyle = '#fde047';
    ctx.font = '900 34px "Heebo", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('❓ ביצת הפתעה מסתורית', 320, 62);

    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 46px "Heebo", system-ui, sans-serif';
    ctx.fillText(egg.name, 320, 128);

    ctx.shadowColor = '#00f5ff';
    ctx.fillStyle = '#38bdf8';
    ctx.font = '900 42px "Heebo", system-ui, sans-serif';
    ctx.fillText(`🪙 ${egg.costCoins.toLocaleString('he-IL')}`, 320, 194);
  }
  const tex = finalizeCrispCanvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(2.65, 1.06, 1);
  return sp;
}

function loadSavedSlotLayout(ownedPetIds: string[]): Record<number, string> {
  const result: Record<number, string> = {};
  const ownedSet = new Set(ownedPetIds);
  const placed = new Set<string>();
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(BASE_LAYOUT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        for (const [k, petId] of Object.entries(parsed)) {
          const idx = Number(k);
          if (idx >= 0 && idx < BASE_STATIONS.length && ownedSet.has(petId) && !placed.has(petId)) {
            result[idx] = petId;
            placed.add(petId);
          }
        }
      }
    } catch {}
  }
  // Place any newly hatched/owned pets onto the first open pedestal stations
  for (const pid of ownedPetIds) {
    if (placed.has(pid)) continue;
    const freeIdx = BASE_STATIONS.findIndex((s) => !result[s.index]);
    if (freeIdx >= 0) {
      result[freeIdx] = pid;
      placed.add(pid);
    }
  }
  return result;
}

function saveSlotLayout(slots: Record<number, string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BASE_LAYOUT_STORAGE_KEY, JSON.stringify(slots));
  } catch {}
}

// Outdoor 3D Central Mutation Factory placed RIGHT IN THE MIDDLE OF THE LONG CENTRAL STREET!
const MUTATION_CHAMBER_POS = { x: 0.0, z: 16.0 };
const CONVEYOR_INPUT_SLOTS = [
  { x: -2.2, z: 16.0 },
  { x: -3.3, z: 16.0 },
  { x: -4.4, z: 16.0 },
];
const CONVEYOR_OUTPUT_PAD = { x: 3.6, z: 16.0 };

function createPetSignSprite(
  pet: KidsCompanionPetDef,
  rescueCount: number,
  treatsFed = 0,
  mutationRec?: PetMutationRecord | null
): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 540;
  c.height = 276;
  const ctx = c.getContext('2d');
  if (ctx) {
    const rMeta = ADVENTURE_RARITY_META[pet.rarity];
    const gStage = computePetGrowthStage(treatsFed);
    const gMeta = PET_GROWTH_META[gStage];
    const mutDef = mutationRec ? getPetMutationById(mutationRec.mutationId) : null;
    const totalStudyVal = Math.round(pet.studyValueCoins * gMeta.powerMult * (mutDef ? mutDef.valueMultiplier : 1));

    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
    ctx.strokeStyle = mutDef ? mutDef.colorHex : pet.auraColor;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.roundRect(10, 10, 520, 256, 28);
    ctx.fill();
    ctx.stroke();

    // Line 1: Rarity + Growth Stage + Rescue Count
    ctx.fillStyle = rMeta.color;
    ctx.font = '900 25px "Heebo", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const growthTxt = gMeta.nextTreats
      ? `${gMeta.emoji} ${gMeta.label} (${treatsFed}/${gMeta.nextTreats}🍖)`
      : `${gMeta.emoji} ${gMeta.label}`;
    const topLine = rescueCount > 0 ? `${rMeta.label} • ${growthTxt} • ×${rescueCount}` : `${rMeta.label} • ${growthTxt}`;
    ctx.fillText(topLine, 270, 42);

    // Line 2: Pet Name + English Name
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 35px "Heebo", system-ui, sans-serif';
    ctx.fillText(`${pet.name} • ${pet.englishName}`, 270, 92);

    // Line 3: Study Value
    ctx.fillStyle = '#fde047';
    ctx.font = '900 26px "Heebo", system-ui, sans-serif';
    ctx.fillText(`📚 שווי לימודי: ${totalStudyVal.toLocaleString('he-IL')} 🪙`, 270, 140);

    // Line 4: Superpower
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '900 24px "Heebo", system-ui, sans-serif';
    ctx.fillText(pet.superpowerName, 270, 186);

    // Line 5: Mutation Badge + Dynamic Rarity % (if mutated!)
    if (mutDef && mutationRec) {
      ctx.fillStyle = mutDef.colorHex;
      ctx.font = '900 24px "Heebo", system-ui, sans-serif';
      ctx.fillText(`${mutDef.name} (${mutationRec.stampedRarityPercent}%)`, 270, 232);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '800 21px "Heebo", system-ui, sans-serif';
      ctx.fillText(gStage === 'adult' ? '🧪 מוכן למכונת המוטציות!' : '🍖 האכל חטיפי לימוד לגדילה', 270, 232);
    }
  }
  const tex = finalizeCrispCanvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(2.85, 1.46, 1);
  return sp;
}

/**
 * Interactive 2-Story 3D Pet Sanctuary Base (Roblox "Steal a Brainrot" style Base! — Rules 6, 8, 13).
 * - Walk freely inside a glass-and-steel 2-story sanctuary base with 12 glowing pedestal stations.
 * - Climb the central 3D ramp/stairs to Floor 2!
 * - Pick up ANY pet into your Hero's hands, carry it upstairs/downstairs, place it on any station,
 *   or take it outside as your active mission partner!
 */
export const RobloxPetBase3DScene: React.FC<RobloxPetBase3DSceneProps> = ({
  activeHeroId,
  coins = 0,
  ownedPetIds,
  equippedPetId,
  rescuedPetCounts = {},
  defaultBaseName = 'הבייס שלי',
  closeLabel = '▶️ חזור',
  onHatchComplete,
  onEquipPet,
  onOpenEggsAlbum,
  onClose,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [slotPets, setSlotPets] = useState<Record<number, string>>(() => loadSavedSlotLayout(ownedPetIds));
  const [carriedPetId, setCarriedPetId] = useState<string | null>(null);
  const [nearbyStationIdx, setNearbyStationIdx] = useState<number | null>(null);
  const [nearbyEggId, setNearbyEggId] = useState<KidsPetEggDef['id'] | null>(null);
  const [activeFloor, setActiveFloor] = useState<1 | 2 | 3>(1);
  const [floor3Unlocked, setFloor3Unlocked] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem(FLOOR3_STORAGE_KEY) === '1';
    }
    return false;
  });
  const [isBaseLocked, setIsBaseLocked] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(BASE_LOCKED_STORAGE_KEY);
      if (saved !== null) return saved === '1';
    }
    return true;
  });
  const [showTradeModal, setShowTradeModal] = useState(false);
  const [baseToast, setBaseToast] = useState<string>('');
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [baseName, setBaseName] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(BASE_NAME_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    }
    return defaultBaseName;
  });
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftBaseName, setDraftBaseName] = useState('');
  const [hatchingEgg, setHatchingEgg] = useState<KidsPetEggDef | null>(null);
  const [hatchTaps, setHatchTaps] = useState(0);
  const [hatchedReveal, setHatchedReveal] = useState<{
    pet: KidsCompanionPetDef;
    isDuplicate: boolean;
    duplicateRefundCoins: number;
  } | null>(null);
  const [evolutionState, setEvolutionState] = useState<LocalPetEvolutionState>(() => loadLocalPetEvolutionState());
  const [nearConveyorZone, setNearConveyorZone] = useState<'input' | 'output' | null>(null);
  const [conveyorInputPets, setConveyorInputPets] = useState<string[]>([]);
  const [conveyorOutputPetId, setConveyorOutputPetId] = useState<string | null>(null);
  const [conveyorPhase, setConveyorPhase] = useState<'idle' | 'entering' | 'reacting' | 'exiting'>('idle');
  const [inElevatorPad, setInElevatorPad] = useState<boolean>(false);
  const feedBounceUntilRef = useRef<Record<string, number>>({});
  const pendingHeartBurstRef = useRef<string[]>([]);

  const slotPetsRef = useRef(slotPets);
  slotPetsRef.current = slotPets;
  const carriedPetRef = useRef(carriedPetId);
  carriedPetRef.current = carriedPetId;
  const evolutionRef = useRef(evolutionState);
  evolutionRef.current = evolutionState;
  const conveyorInputRef = useRef(conveyorInputPets);
  conveyorInputRef.current = conveyorInputPets;
  const conveyorOutputRef = useRef(conveyorOutputPetId);
  conveyorOutputRef.current = conveyorOutputPetId;
  const conveyorPhaseRef = useRef(conveyorPhase);
  conveyorPhaseRef.current = conveyorPhase;
  const conveyorPhaseStartRef = useRef<number>(0);
  const baseNameRef = useRef(baseName);
  const [cameraMode, setCameraMode] = useState<'roblox' | 'fpv' | 'wide'>('roblox');
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const cameraModeRef = useRef<'roblox' | 'fpv' | 'wide'>('roblox');
  cameraModeRef.current = cameraMode;
  baseNameRef.current = baseName;
  const teleportFloorRef = useRef<1 | 2 | 3 | 'eggs' | 'machine' | null>(null);
  const lockedFloorRef = useRef<1 | 2 | 3>(1);
  const floor3UnlockedRef = useRef(floor3Unlocked);
  floor3UnlockedRef.current = floor3Unlocked;
  const isBaseLockedRef = useRef(isBaseLocked);
  isBaseLockedRef.current = isBaseLocked;
  const rescuedCountsRef = useRef(rescuedPetCounts);
  rescuedCountsRef.current = rescuedPetCounts;
  const joyVecRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);
  const cloudHydratedRef = useRef<boolean>(false);
  const cloudSyncTimerRef = useRef<number | null>(null);
  const [liveCloudNeighbors, setLiveCloudNeighbors] = useState<KidsCloudBaseDoc[]>([]);
  const liveCloudNeighborsRef = useRef<KidsCloudBaseDoc[]>(liveCloudNeighbors);
  liveCloudNeighborsRef.current = liveCloudNeighbors;

  // Phase 1 Cloud Infrastructure: Load or migrate this player's Base, Pets, Growth & Mutations to Firestore (`kids_bases/{uid}`)
  // + fetch live real neighbors for the Neighborhood Street!
  useEffect(() => {
    const uid = auth.currentUser?.uid || '';
    if (!uid) return;
    let cancelled = false;

    void loadOrMigrateKidsCloudBase(uid, {
      displayName: auth.currentUser?.displayName || defaultBaseName,
      baseName: baseNameRef.current,
      isLocked: isBaseLockedRef.current,
      floor3Unlocked: floor3UnlockedRef.current,
      slotPets: numericSlotMapToCloud(slotPetsRef.current),
      ownedPetIds,
      equippedPetId: equippedPetId || '',
      activeHeroId,
      evolution: evolutionRef.current,
      friendUids: loadKidsFriends().map((f) => f.id),
    }).then((cloudDoc) => {
      if (cancelled) return;
      if (cloudDoc) {
        if (cloudDoc.baseName && cloudDoc.baseName.trim()) {
          setBaseName(cloudDoc.baseName);
          if (typeof window !== 'undefined') window.localStorage.setItem(BASE_NAME_STORAGE_KEY, cloudDoc.baseName);
        }
        if (typeof cloudDoc.isLocked === 'boolean') {
          setIsBaseLocked(cloudDoc.isLocked);
          if (typeof window !== 'undefined') window.localStorage.setItem(BASE_LOCKED_STORAGE_KEY, cloudDoc.isLocked ? '1' : '0');
        }
        if (cloudDoc.floor3Unlocked) {
          setFloor3Unlocked(true);
          if (typeof window !== 'undefined') window.localStorage.setItem(FLOOR3_STORAGE_KEY, '1');
        }
        const cloudSlots = cloudSlotMapToNumeric(cloudDoc.slotPets);
        if (Object.keys(cloudSlots).length > 0) {
          setSlotPets((prev) => {
            const merged = { ...prev, ...cloudSlots };
            saveSlotLayout(merged);
            return merged;
          });
        }
        if (cloudDoc.evolution) {
          setEvolutionState((prev) => {
            const mergedGrowth = { ...prev.growthByPetId, ...(cloudDoc.evolution.growthByPetId || {}) };
            // Keep highest treatsFed per pet so zero progress is ever lost between devices
            Object.keys(prev.growthByPetId).forEach((pid) => {
              const localRec = prev.growthByPetId[pid];
              const cloudRec = cloudDoc.evolution.growthByPetId?.[pid];
              if (localRec && (!cloudRec || localRec.treatsFed > cloudRec.treatsFed)) {
                mergedGrowth[pid] = localRec;
              }
            });
            const mergedEvo: LocalPetEvolutionState = {
              petFoodTreats: Math.max(prev.petFoodTreats, cloudDoc.evolution.petFoodTreats ?? 0),
              growthByPetId: mergedGrowth,
              mutationsByPetId: { ...prev.mutationsByPetId, ...(cloudDoc.evolution.mutationsByPetId || {}) },
            };
            saveLocalPetEvolutionState(mergedEvo);
            return mergedEvo;
          });
        }
      }
      cloudHydratedRef.current = true;
    });

    void fetchLiveNeighborBases(uid, 5).then((list) => {
      if (!cancelled && list.length > 0) {
        setLiveCloudNeighbors(list);
      }
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced Cloud Sync on every real Base / Evolution / Pet Placement update (zero per-frame writes!)
  useEffect(() => {
    const uid = auth.currentUser?.uid || '';
    if (!uid || !cloudHydratedRef.current) return;
    if (cloudSyncTimerRef.current !== null) {
      window.clearTimeout(cloudSyncTimerRef.current);
    }
    cloudSyncTimerRef.current = window.setTimeout(() => {
      void saveKidsCloudBasePatch(uid, {
        displayName: auth.currentUser?.displayName || baseName,
        baseName,
        isLocked: isBaseLocked,
        floor3Unlocked,
        slotPets: numericSlotMapToCloud(slotPets),
        ownedPetIds,
        equippedPetId: equippedPetId || '',
        activeHeroId,
        evolution: evolutionState,
        friendUids: loadKidsFriends().map((f) => f.id),
      });
    }, 650);
    return () => {
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
      }
    };
  }, [baseName, isBaseLocked, floor3Unlocked, slotPets, evolutionState, ownedPetIds, equippedPetId, activeHeroId]);

  const nearbyEggDef = useMemo(
    () => (nearbyEggId ? KIDS_PET_EGGS.find((e) => e.id === nearbyEggId) || null : null),
    [nearbyEggId]
  );

  const handleFeedPet = (petId: string) => {
    if (evolutionState.petFoodTreats <= 0) {
      showToast('📚 ענה על שאלה במבחן/משחק כדי לקבל חטיפי לימוד 🍖!');
      return;
    }
    const curRec = evolutionState.growthByPetId[petId] || { treatsFed: 0, stage: 'baby' as const };
    if (curRec.stage === 'adult') {
      showToast('👑 החיה כבר בוגרת ומקסימלית! אפשר להכניס אותה למכונת המוטציות 🧪');
      return;
    }
    playDragonFireMatchSound(3);
    feedBounceUntilRef.current[petId] = performance.now();
    pendingHeartBurstRef.current.push(petId);
    const nextTreats = curRec.treatsFed + 1;
    const nextStage = computePetGrowthStage(nextTreats);
    const nextEvo: LocalPetEvolutionState = {
      ...evolutionState,
      petFoodTreats: Math.max(0, evolutionState.petFoodTreats - 1),
      growthByPetId: {
        ...evolutionState.growthByPetId,
        [petId]: { treatsFed: nextTreats, stage: nextStage },
      },
    };
    setEvolutionState(nextEvo);
    saveLocalPetEvolutionState(nextEvo);
    const pDef = getCompanionPetById(petId);
    if (nextStage !== curRec.stage) {
      playVictoryFanfareSound();
      const sMeta = PET_GROWTH_META[nextStage];
      showToast(`💖 ${pDef?.name || 'החיה'} גדלה באהבה לשלב ${sMeta.emoji} ${sMeta.label}!`);
    } else {
      const sweetLines = [
        `❤️ ${pDef?.name || 'החיה'} מתפנק ומכשכש בשמחה! (${nextTreats})`,
        `🥰 ${pDef?.name || 'החיה'} אהב את החטיף וגדל עוד קצת! (${nextTreats})`,
        `💖 ${pDef?.name || 'החיה'} מרגיש אהוב ומודה לך! (${nextTreats})`,
      ];
      showToast(sweetLines[nextTreats % sweetLines.length]);
    }
  };

  const handlePlaceCarriedOnConveyor = () => {
    if (!carriedPetId || conveyorPhase !== 'idle' || conveyorInputPets.length >= 3) return;
    playUiTapSound();
    const pDef = getCompanionPetById(carriedPetId);
    setConveyorInputPets((prev) => [...prev, carriedPetId]);
    setCarriedPetId(null);
    showToast(`📥 ${pDef?.name || 'החיה'} עלתה לתור על מסוע הכניסה! (${conveyorInputPets.length + 1}/3)`);
  };

  const handleReturnLastFromConveyor = () => {
    if (conveyorPhase !== 'idle' || conveyorInputPets.length === 0 || carriedPetId) return;
    playUiTapSound();
    const lastId = conveyorInputPets[conveyorInputPets.length - 1];
    setConveyorInputPets((prev) => prev.slice(0, -1));
    setCarriedPetId(lastId);
    const pDef = getCompanionPetById(lastId);
    showToast(`↩️ החזרת את ${pDef?.name || 'החיה'} לידיים שלך`);
  };

  const handleStartConveyorMachine = () => {
    if (conveyorPhase !== 'idle' || conveyorInputPets.length === 0 || conveyorOutputPetId) return;
    const queued = [...conveyorInputPets];
    const mainPetId = queued[0];
    const mainPet = getCompanionPetById(mainPetId);
    if (!mainPet) return;
    playDragonFireMatchSound(4);
    conveyorPhaseStartRef.current = performance.now();
    setConveyorPhase('entering');
    showToast('🚪 החיות נכנסות על המסוע אל תוך מכונת המוטציות!');

    // Phase 1 (0 -> 1.4s): Pets physically ride along the Input Conveyor INTO the chamber!
    window.setTimeout(() => {
      conveyorPhaseStartRef.current = performance.now();
      setConveyorPhase('reacting');
      playDragonFireMatchSound(3);
      showToast('⚡ מוטציה בעיצומה! מחשב נדירות ויוצר כוח־על חדש...');
    }, 1400);

    // Phase 2 (1.4s -> 3.0s): Reactor spins & flashes -> compute dynamic mutation -> Exit onto Output Conveyor!
    window.setTimeout(() => {
      const rolled = rollCentralMutation(120, queued.length);
      const nextEvo: LocalPetEvolutionState = {
        ...evolutionRef.current,
        mutationsByPetId: {
          ...evolutionRef.current.mutationsByPetId,
          [mainPetId]: {
            mutationId: rolled.mutation.id,
            stampedRarityPercent: rolled.stampedRarityPercent,
            createdAtMs: Date.now(),
          },
        },
      };
      setEvolutionState(nextEvo);
      saveLocalPetEvolutionState(nextEvo);
      setConveyorInputPets([]);
      setConveyorOutputPetId(mainPetId);
      conveyorPhaseStartRef.current = performance.now();
      setConveyorPhase('exiting');
      playVictoryFanfareSound();
      speakEnglish(mainPet.englishName);
      showToast(`✨ יצאה מוטציה על המסוע! ${rolled.mutation.name} (${rolled.stampedRarityPercent}%)`);
    }, 3000);

    // Phase 3 (3.0s -> 4.4s): Mutated pet arrives at the Golden Output Pick-Up Pad!
    window.setTimeout(() => {
      setConveyorPhase('idle');
    }, 4400);
  };

  const handlePickUpMutatedFromOutput = () => {
    if (!conveyorOutputPetId || carriedPetId || conveyorPhase !== 'idle') return;
    playUiTapSound();
    const pid = conveyorOutputPetId;
    setConveyorOutputPetId(null);
    setCarriedPetId(pid);
    const pDef = getCompanionPetById(pid);
    showToast(`🙌 הרמת את ${pDef?.name || 'המוטציה'} מהמסוע! קח אותה לתחנה בבייס!`);
  };

  const handleSaveBaseName = () => {
    const cleaned = draftBaseName.trim().slice(0, 24);
    if (!cleaned) return;
    playUiTapSound();
    setBaseName(cleaned);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(BASE_NAME_STORAGE_KEY, cleaned);
      } catch {}
    }
    setIsEditingName(false);
    showToast(`✨ שם הבייס עודכן ל־"${cleaned}"!`);
  };

  const handleTap3DEggHatch = () => {
    if (!hatchingEgg) return;
    const nextTap = hatchTaps + 1;
    if (nextTap < 4) {
      setHatchTaps(nextTap);
      playDragonFireMatchSound(Math.min(3, nextTap));
      return;
    }
    const rolled = rollPetFromEgg(hatchingEgg, ownedPetIds);
    const nextCoins = Math.max(0, coins - hatchingEgg.costCoins + rolled.duplicateRefundCoins);
    const nextOwned = rolled.isDuplicate ? ownedPetIds : [...ownedPetIds, rolled.pet.id];
    if (rolled.pet.rarity === 'secret' || rolled.pet.rarity === 'mythic' || rolled.pet.rarity === 'legendary') {
      playVictoryFanfareSound();
    } else {
      playDragonFireMatchSound(3);
    }
    speakEnglish(rolled.pet.englishName);
    setHatchingEgg(null);
    setHatchTaps(0);
    setHatchedReveal(rolled);
    onHatchComplete?.({
      nextCoins,
      nextOwnedPetIds: nextOwned,
      nextEquippedPetId: rolled.pet.id,
      petName: rolled.pet.name,
    });
  };

  const showToast = (msg: string) => {
    setBaseToast(msg);
    window.setTimeout(() => setBaseToast((cur) => (cur === msg ? '' : cur)), 2200);
  };

  // Single Source of Truth for Elevator floor navigation (used by both Top Bar & Inside Elevator Panel)
  const handleSelectFloor = (fl: 1 | 2 | 3) => {
    playUiTapSound();
    if (fl === 3 && !floor3Unlocked) {
      if (coins >= FLOOR3_UNLOCK_COST) {
        setFloor3Unlocked(true);
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(FLOOR3_STORAGE_KEY, '1');
        }
        onHatchComplete?.({
          nextCoins: coins - FLOOR3_UNLOCK_COST,
          nextOwnedPetIds: ownedPetIds,
          nextEquippedPetId: equippedPetId || ownedPetIds[0] || '',
          petName: 'קומה 3 VIP',
        });
        playVictoryFanfareSound();
        teleportFloorRef.current = 3;
        showToast('👑 פתחת את קומה 3 VIP (18 תחנות בבייס!)');
      } else {
        showToast(`🔒 קומה 3 VIP עולה ${FLOOR3_UNLOCK_COST.toLocaleString('he-IL')} 🪙 (חסר עוד ${(FLOOR3_UNLOCK_COST - coins).toLocaleString('he-IL')})`);
      }
      return;
    }
    teleportFloorRef.current = fl;
    showToast(`🛗 המעלית עולה לקומה ${fl}!`);
  };

  // Keep layout synced if new pets are added
  useEffect(() => {
    setSlotPets((prev) => {
      const next = { ...prev };
      const placed = new Set(Object.values(next));
      let changed = false;
      for (const pid of ownedPetIds) {
        if (!placed.has(pid)) {
          const free = BASE_STATIONS.find((s) => !next[s.index]);
          if (free) {
            next[free.index] = pid;
            placed.add(pid);
            changed = true;
          }
        }
      }
      if (changed) saveSlotLayout(next);
      return changed ? next : prev;
    });
  }, [ownedPetIds]);

  const carriedPetDef = useMemo(() => getCompanionPetById(carriedPetId), [carriedPetId]);
  const nearbyStationPetId = nearbyStationIdx !== null ? slotPets[nearbyStationIdx] || null : null;
  const nearbyStationPetDef = useMemo(() => getCompanionPetById(nearbyStationPetId), [nearbyStationPetId]);

  const handlePickUpOrPlace = () => {
    if (nearbyStationIdx === null) return;
    playUiTapSound();
    if (!carriedPetId) {
      // Pick up pet from this station!
      const pid = slotPets[nearbyStationIdx];
      if (!pid) return;
      const pDef = getCompanionPetById(pid);
      const next = { ...slotPets };
      delete next[nearbyStationIdx];
      setSlotPets(next);
      saveSlotLayout(next);
      setCarriedPetId(pid);
      if (pDef) {
        speakEnglish(pDef.englishName);
        showToast(`🙌 הרמת את ${pDef.name}! לך לכל תחנה (גם בקומה 2!) כדי להניח`);
      }
    } else {
      // Place carried pet onto this station (swaps smoothly if occupied!)
      const existingPid = slotPets[nearbyStationIdx] || null;
      const next = { ...slotPets, [nearbyStationIdx]: carriedPetId };
      setSlotPets(next);
      saveSlotLayout(next);
      setCarriedPetId(existingPid);
      playDragonFireMatchSound(3);
      showToast(
        existingPid
          ? '🔄 החלפת מקום בין שתי החיות!'
          : `📍 הנחת את ${carriedPetDef?.name || 'החיה'} בתחנה #${nearbyStationIdx + 1}!`
      );
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(280, container.clientWidth || 360);
    const height = Math.max(260, container.clientHeight || 380);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x38bdf8); // Bright sunlit open-air Roblox sky!
    scene.fog = new THREE.Fog(0x7dd3fc, 52, 130);

    const camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 160);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Bright Sunlit Outdoor Park Lighting!
    scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x16a34a, 1.45));
    const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.55);
    dirLight.position.set(18, 32, 16);
    scene.add(dirLight);
    const neonPoint = new THREE.PointLight(0x38bdf8, 1.2, 32);
    neonPoint.position.set(0, 7.5, 0);
    scene.add(neonPoint);

    // Wide Open-Air Textured Lush Green Grass Neighborhood Lawn (Steal-a-Brainrot Plaza!)
    const grassTex = createProceduralSurfaceTexture('grass');
    const asphaltTex = createProceduralSurfaceTexture('asphalt');
    const tilesTex = createProceduralSurfaceTexture('tiles');
    const parkLawn = new THREE.Mesh(
      new THREE.PlaneGeometry(130, 130),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.85, metalness: 0.02 })
    );
    parkLawn.rotation.x = -Math.PI / 2;
    parkLawn.position.y = -0.18;
    scene.add(parkLawn);

    // Long Central Roblox Neighborhood Street running end-to-end (Bases on North side & Bases on South side, Mutation Factory in the middle!)
    const boulevard = new THREE.Mesh(
      new THREE.PlaneGeometry(116, 10.8),
      new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.72 })
    );
    boulevard.rotation.x = -Math.PI / 2;
    boulevard.position.set(0, -0.12, 16.0);
    scene.add(boulevard);
    // Vibrant Glowing Neon Sidewalk Curbs + Overhead Roblox Neon Street Arches!
    const curbNeonCyan = new THREE.MeshBasicMaterial({ color: 0x00f5ff });
    const curbNeonMagenta = new THREE.MeshBasicMaterial({ color: 0xff2ad4 });
    const curbN = new THREE.Mesh(new THREE.BoxGeometry(116, 0.28, 0.45), curbNeonCyan);
    curbN.position.set(0, 0.02, 10.5);
    scene.add(curbN);
    const curbS = new THREE.Mesh(new THREE.BoxGeometry(116, 0.28, 0.45), curbNeonMagenta);
    curbS.position.set(0, 0.02, 21.5);
    scene.add(curbS);
    // Glowing Neon Arches framing the Long Central Street!
    [-26, -11, 11, 26].forEach((ax, idx) => {
      const archMat = new THREE.MeshBasicMaterial({ color: idx % 2 === 0 ? 0x00f5ff : 0xfacc15 });
      const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 6.2, 8), archMat);
      pL.position.set(ax, 3.1, 10.5);
      const pR = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 6.2, 8), archMat);
      pR.position.set(ax, 3.1, 21.5);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 11.3), archMat);
      topBar.position.set(ax, 6.2, 16.0);
      scene.add(pL, pR, topBar);
    });
    // Dashed Yellow Street Centerline Stripes running end-to-end
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    for (let sx = -50; sx <= 50; sx += 5.5) {
      if (Math.abs(sx) < 6.5) continue; // Keep Mutation Machine center pad clean!
      const stMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.26), stripeMat);
      stMesh.rotation.x = -Math.PI / 2;
      stMesh.position.set(sx, -0.09, 16.0);
      scene.add(stMesh);
    }

    // Fluffy White 3D Clouds drifting across the sunny blue sky!
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    [
      [-24, 24, -18],
      [18, 27, -22],
      [-6, 29, 26],
      [28, 25, 14],
    ].forEach(([cx, cy, cz]) => {
      const cg = new THREE.Group();
      const c1 = new THREE.Mesh(new THREE.SphereGeometry(2.8, 10, 8), cloudMat);
      const c2 = new THREE.Mesh(new THREE.SphereGeometry(2.1, 10, 8), cloudMat);
      c2.position.set(2.4, -0.4, 0.3);
      const c3 = new THREE.Mesh(new THREE.SphereGeometry(2.0, 10, 8), cloudMat);
      c3.position.set(-2.3, -0.3, -0.2);
      cg.add(c1, c2, c3);
      cg.position.set(cx, cy, cz);
      scene.add(cg);
    });

    // Stylized Green Park Trees framing the Neighborhood!
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
    [
      [13, -7],
      [15, 5],
      [-26, -7],
      [-26, 7],
      [26, 22],
      [-28, 24],
    ].forEach(([tx, tz]) => {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.4, 8), trunkMat);
      tr.position.set(tx, 1.0, tz);
      scene.add(tr);
      const lf = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85, 0), leafMat);
      lf.position.set(tx, 3.1, tz);
      scene.add(lf);
    });

    // 5 Neighboring Friends'/Community 3D Bases lining BOTH sides of the Long Central Street (Everyone sees everyone!)
    const savedFriends = loadKidsFriends();
    const neighborSpecs = [
      // South Side of the Street (facing North toward the street)
      { x: -20, z: 30, rotY: Math.PI, name: savedFriends[0]?.name ? `הבייס של ${savedFriends[0].name}` : 'הבייס של נועם', accent: 0x38bdf8, petId: 'pet_dragon' },
      { x: 0, z: 30, rotY: Math.PI, name: savedFriends[1]?.name ? `הבייס של ${savedFriends[1].name}` : 'הבייס של מאיה', accent: 0xf472b6, petId: 'pet_unicorn' },
      { x: 20, z: 30, rotY: Math.PI, name: savedFriends[2]?.name ? `הבייס של ${savedFriends[2].name}` : 'הבייס של עידו', accent: 0xfacc15, petId: 'pet_lion' },
      // North Side of the Street (right beside your Base, facing South toward the street!)
      { x: 20, z: 0, rotY: 0, name: savedFriends[3]?.name ? `הבייס של ${savedFriends[3].name}` : 'הבייס של תמר', accent: 0x34d399, petId: 'pet_phoenix' },
      { x: 38, z: 0, rotY: 0, name: savedFriends[4]?.name ? `הבייס של ${savedFriends[4].name}` : 'הבייס של אורי', accent: 0xa855f7, petId: 'pet_shark' },
    ];
    const neighborRenderRefs: Array<{
      signMat: THREE.MeshBasicMaterial;
      petAnchor: THREE.Group;
      renderedSig: string;
    }> = [];
    neighborSpecs.forEach((nb) => {
      const ng = new THREE.Group();
      ng.position.set(nb.x, 0, nb.z);
      ng.rotation.y = nb.rotY;
      const nbFloor = new THREE.Mesh(
        new THREE.BoxGeometry(13, 0.4, 12),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 })
      );
      nbFloor.position.y = -0.15;
      ng.add(nbFloor);
      const nbGlass = new THREE.Mesh(
        new THREE.BoxGeometry(12.6, 5.2, 11.6),
        new THREE.MeshStandardMaterial({ color: nb.accent, transparent: true, opacity: 0.14, side: THREE.DoubleSide })
      );
      nbGlass.position.y = 2.6;
      ng.add(nbGlass);
      const nbSignMat = new THREE.MeshBasicMaterial({ map: createBaseNameBannerTexture(nb.name), transparent: true });
      const nbSign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.35), nbSignMat);
      nbSign.position.set(0, 6.2, 5.9);
      ng.add(nbSign);
      const petAnchor = new THREE.Group();
      petAnchor.position.set(0, 0.4, 0);
      ng.add(petAnchor);
      const nbPetDef = getCompanionPetById(nb.petId);
      if (nbPetDef) {
        const nbPet = buildCute3DPetMesh(nbPetDef.id, nbPetDef.name);
        nbPet.scale.setScalar(1.35);
        petAnchor.add(nbPet);
      }
      scene.add(ng);
      neighborRenderRefs.push({ signMat: nbSignMat, petAnchor, renderedSig: `demo_${nb.name}_${nb.petId}` });
    });

    // Dedicated Mystical Mystery Egg Pavilion (Left of your Base — own crystal-violet atmosphere, ZERO stairs!)
    const eggPavFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(6.8, 7.2, 0.45, 24),
      new THREE.MeshStandardMaterial({ color: 0x312e81, emissive: 0x1e1b4b, emissiveIntensity: 0.4, roughness: 0.3, metalness: 0.4 })
    );
    eggPavFloor.position.set(EGG_PAVILION_CENTER.x, -0.18, EGG_PAVILION_CENTER.z);
    scene.add(eggPavFloor);
    const eggPavRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.85, 0.14, 10, 36),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    eggPavRing.rotation.x = Math.PI / 2;
    eggPavRing.position.set(EGG_PAVILION_CENTER.x, 0.08, EGG_PAVILION_CENTER.z);
    scene.add(eggPavRing);
    // Golden Walkway connecting your Base directly to the Mystical Egg Pavilion!
    const eggWalkway = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.14, 3.2),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.25, roughness: 0.4 })
    );
    eggWalkway.position.set(-9.6, 0.02, 0);
    scene.add(eggWalkway);
    // Overhead Sign for the Mystical Egg Pavilion
    const eggPavSign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 1.42),
      new THREE.MeshBasicMaterial({ map: createBaseNameBannerTexture('🥚 קומת הביצים המסתוריות'), transparent: true })
    );
    eggPavSign.position.set(EGG_PAVILION_CENTER.x, 5.2, -5.6);
    scene.add(eggPavSign);

    // Floor 1 Hall (16 x 16) with Modern Neon-Tiled Marble Floor sitting cleanly on the Sunny Green Lawn
    const floor1 = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.42, 16),
      new THREE.MeshStandardMaterial({ map: tilesTex, roughness: 0.35, metalness: 0.25 })
    );
    floor1.position.y = -0.18;
    scene.add(floor1);

    // Glowing Center Carpet on Floor 1
    const carpet = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 14.5),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.25, roughness: 0.5 })
    );
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.y = 0.02;
    scene.add(carpet);

    // Full 3-Story Glass & Steel Sanctuary Enclosure (14.2m tall covering Floor 1, 2 & 3 completely — zero unenclosed floors!)
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      roughness: 0.08,
      metalness: 0.45,
      side: THREE.DoubleSide,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.28 });

    // Back, Left, Right + Front Left/Right Glass Walls (14.2m tall!) + Glass Skylight Roof
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 14.2, 0.25), glassMat);
    backWall.position.set(0, 7.1, -8);
    scene.add(backWall);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 14.2, 16), glassMat);
    leftWall.position.set(-8, 7.1, 0);
    scene.add(leftWall);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 14.2, 16), glassMat);
    rightWall.position.set(8, 7.1, 0);
    scene.add(rightWall);
    // Front Left & Front Right Glass Panels framing the Center Security Gate + Upper Front Glass (Floor 2 & 3)
    const frontLeftWall = new THREE.Mesh(new THREE.BoxGeometry(5.6, 14.2, 0.25), glassMat);
    frontLeftWall.position.set(-5.2, 7.1, 8);
    scene.add(frontLeftWall);
    const frontRightWall = new THREE.Mesh(new THREE.BoxGeometry(5.6, 14.2, 0.25), glassMat);
    frontRightWall.position.set(5.2, 7.1, 8);
    scene.add(frontRightWall);
    const frontUpperGlass = new THREE.Mesh(new THREE.BoxGeometry(4.8, 9.8, 0.25), glassMat);
    frontUpperGlass.position.set(0, 9.3, 8);
    scene.add(frontUpperGlass);
    const roofGlass = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.2, 16.2), glassMat);
    roofGlass.position.set(0, 14.2, 0);
    scene.add(roofGlass);

    // 4 Full-Height Corner Steel Pillars (14.4m) + Doorframe Pillars
    [
      [-7.9, -7.9],
      [7.9, -7.9],
      [-7.9, 7.9],
      [7.9, 7.9],
    ].forEach(([px, pz]) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 14.4, 0.65), steelMat);
      col.position.set(px, 7.2, pz);
      scene.add(col);
    });
    [-2.4, 2.4].forEach((dx) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.4, 0.32), steelMat);
      frame.position.set(dx, 2.2, 7.95);
      scene.add(frame);
    });

    // Real Interactive Front Security Laser Door (Red/Amber shield when Locked to strangers; completely open/invisible when Unlocked!)
    const securityDoorMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    });
    const securityDoorMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.2), securityDoorMat);
    securityDoorMesh.position.set(0, 2.1, 7.95);
    securityDoorMesh.visible = isBaseLockedRef.current;
    scene.add(securityDoorMesh);

    // REAL Solid 3D Glass-and-Chrome Inside Elevator Shaft & Cabin (Back-Center x=0, z=-6.3 — ZERO wireframe lines!)
    const elevChromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.18 });
    const elevGlassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      roughness: 0.08,
      metalness: 0.4,
      side: THREE.DoubleSide,
    });
    // 4 Vertical Chrome Elevator Guide Rails
    [
      [-1.32, -7.42],
      [1.32, -7.42],
      [-1.32, -5.18],
      [1.32, -5.18],
    ].forEach(([rx, rz]) => {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 13.9, 10), elevChromeMat);
      rail.position.set(rx, 6.95, rz);
      scene.add(rail);
    });
    // Solid Translucent Glass Back & Side Shaft Walls
    const elevBackGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 13.8), elevGlassMat);
    elevBackGlass.position.set(0, 6.9, -7.42);
    scene.add(elevBackGlass);
    const elevLeftGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 13.8), elevGlassMat);
    elevLeftGlass.rotation.y = Math.PI / 2;
    elevLeftGlass.position.set(-1.32, 6.9, -6.3);
    scene.add(elevLeftGlass);
    const elevRightGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 13.8), elevGlassMat);
    elevRightGlass.rotation.y = Math.PI / 2;
    elevRightGlass.position.set(1.32, 6.9, -6.3);
    scene.add(elevRightGlass);
    // Glowing Moving Elevator Cabin Group (Floor + Lit Roof + Neon Trim!)
    const elevCabin = new THREE.Group();
    const elevFloorPad = new THREE.Mesh(
      new THREE.BoxGeometry(2.45, 0.24, 2.15),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x0284c7, emissiveIntensity: 0.45, metalness: 0.6, roughness: 0.25 })
    );
    elevCabin.add(elevFloorPad);
    const elevTrimRing = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 0.1, 2.2),
      new THREE.MeshBasicMaterial({ color: 0x00f5ff })
    );
    elevTrimRing.position.y = 0.14;
    elevCabin.add(elevTrimRing);
    const elevRoof = new THREE.Mesh(
      new THREE.BoxGeometry(2.45, 0.18, 2.15),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x38bdf8, emissiveIntensity: 0.55, metalness: 0.7 })
    );
    elevRoof.position.y = 2.95;
    elevCabin.add(elevRoof);
    // Crisp Glowing 3D "🛗 מעלית" Sign mounted right on the Elevator Cabin Header so it's unmistakable!
    const elevSignCanvas = document.createElement('canvas');
    elevSignCanvas.width = 384;
    elevSignCanvas.height = 112;
    const eCtx = elevSignCanvas.getContext('2d');
    if (eCtx) {
      eCtx.fillStyle = '#090d1f';
      eCtx.strokeStyle = '#00f5ff';
      eCtx.lineWidth = 8;
      eCtx.beginPath();
      eCtx.roundRect(8, 8, 368, 96, 22);
      eCtx.fill();
      eCtx.stroke();
      eCtx.fillStyle = '#ffffff';
      eCtx.font = '900 44px "Heebo", system-ui, sans-serif';
      eCtx.textAlign = 'center';
      eCtx.textBaseline = 'middle';
      eCtx.fillText('🛗 מעלית • 1-3', 192, 58);
    }
    const elevSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 0.68),
      new THREE.MeshBasicMaterial({ map: finalizeCrispCanvasTexture(elevSignCanvas), transparent: true, side: THREE.DoubleSide })
    );
    elevSignMesh.position.set(0, 3.45, 1.1);
    elevCabin.add(elevSignMesh);
    elevCabin.position.set(0, 0.12, -6.3);
    scene.add(elevCabin);

    // Floor 2 Upper VIP Mezzanine Deck (Left & Right Balconies + Back Bridge at y=4.6!)
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.35 });
    const leftDeck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, 15.6), deckMat);
    leftDeck.position.set(-5.1, 4.42, 0);
    scene.add(leftDeck);
    const rightDeck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, 15.6), deckMat);
    rightDeck.position.set(5.1, 4.42, 0);
    scene.add(rightDeck);
    const backBridge = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.35, 3.6), deckMat);
    backBridge.position.set(0, 4.42, -6.0);
    scene.add(backBridge);

    // Floor 3 Golden VIP Penthouse Deck (y=9.2 — with full 4-sided Golden Safety Railings!)
    const floor3Group = new THREE.Group();
    const vipDeckMat = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.25, metalness: 0.55 });
    const f3Left = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.36, 15.6), vipDeckMat);
    f3Left.position.set(-5.1, 9.02, 0);
    floor3Group.add(f3Left);
    const f3Right = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.36, 15.6), vipDeckMat);
    f3Right.position.set(5.1, 9.02, 0);
    floor3Group.add(f3Right);
    const f3Center = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.36, 15.6), vipDeckMat);
    f3Center.position.set(0, 9.02, 0);
    floor3Group.add(f3Center);
    const goldTrimMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    const goldGlassRailMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.22, side: THREE.DoubleSide });
    [-7.8, 7.8].forEach((gx) => {
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 15.6), goldTrimMat);
      topRail.position.set(gx, 10.35, 0);
      floor3Group.add(topRail);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 15.6), goldGlassRailMat);
      panel.position.set(gx, 9.75, 0);
      floor3Group.add(panel);
    });
    [-7.8, 7.8].forEach((gz) => {
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.16, 0.16), goldTrimMat);
      topRail.position.set(0, 10.35, gz);
      floor3Group.add(topRail);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(15.6, 1.15, 0.1), goldGlassRailMat);
      panel.position.set(0, 9.75, gz);
      floor3Group.add(panel);
    });
    floor3Group.visible = floor3UnlockedRef.current;
    scene.add(floor3Group);

    // Neon Trim along Floor 2 Balconies (NO center stairs blocking Floor 1! Clean Floor Elevator Navigation!)
    const neonTrimMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    [-2.3, 2.3].forEach((bx) => {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 12.2), neonTrimMat);
      trim.position.set(bx, 4.6, 1.8);
      scene.add(trim);
    });

    // Giant Glowing 3D Neon Base Name Sign mounted proudly on the FRONT ARCH facing the Long Central Street!
    let renderedBaseName = baseNameRef.current;
    const baseSignMat = new THREE.MeshBasicMaterial({
      map: createBaseNameBannerTexture(renderedBaseName),
      transparent: true,
      side: THREE.DoubleSide,
    });
    const baseSignMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.05), baseSignMat);
    baseSignMesh.position.set(0, 5.45, 7.95);
    scene.add(baseSignMesh);

    // 4 Dedicated 3D Mystery Egg Incubation Pods along the Back Hatchery Wing (Floor 1)!
    const eggDockMeshes: Array<{ eggId: KidsPetEggDef['id']; x: number; z: number; eggMesh: THREE.Mesh; ring: THREE.Mesh; sign: THREE.Sprite }> = [];
    const eggHexMap: Record<KidsPetEggDef['id'], number> = {
      egg_forest: 0x10b981,
      egg_gold: 0xfacc15,
      egg_galaxy: 0xa855f7,
      egg_omega: 0xf43f5e,
    };
    EGG_DOCK_POSITIONS.forEach((dock) => {
      const eggDef = KIDS_PET_EGGS.find((e) => e.id === dock.eggId);
      if (!eggDef) return;
      const eColor = eggHexMap[dock.eggId] || 0x38bdf8;
      // Glowing Incubation Pedestal Base
      const podBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 1.12, 0.42, 20),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.7 })
      );
      podBase.position.set(dock.x, 0.21, dock.z);
      scene.add(podBase);

      const podRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.02, 0.08, 8, 24),
        new THREE.MeshBasicMaterial({ color: eColor })
      );
      podRing.rotation.x = Math.PI / 2;
      podRing.position.set(dock.x, 0.44, dock.z);
      scene.add(podRing);

      // Transparent Glass Incubation Capsule
      const glassTube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.86, 0.86, 2.05, 18, 1, true),
        new THREE.MeshStandardMaterial({
          color: eColor,
          transparent: true,
          opacity: 0.16,
          roughness: 0.1,
          metalness: 0.4,
          side: THREE.DoubleSide,
        })
      );
      glassTube.position.set(dock.x, 1.45, dock.z);
      scene.add(glassTube);

      // 3D Glossy Floating Mystery Egg inside the Pod!
      const eggMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 22, 18),
        new THREE.MeshStandardMaterial({
          color: eColor,
          emissive: eColor,
          emissiveIntensity: 0.35,
          roughness: 0.18,
          metalness: 0.42,
        })
      );
      eggMesh.scale.set(0.78, 1.08, 0.78);
      eggMesh.position.set(dock.x, 1.35, dock.z);
      scene.add(eggMesh);

      const podSign = createEggPodSignSprite(eggDef);
      podSign.position.set(dock.x, 3.05, dock.z);
      scene.add(podSign);

      eggDockMeshes.push({ eggId: dock.eggId, x: dock.x, z: dock.z, eggMesh, ring: podRing, sign: podSign });
    });

    // Build all 18 Glowing Pedestal Stations!
    const stationRings: THREE.Mesh[] = [];
    const stationPetGroups = new Map<number, { petId: string; sig: string; group: THREE.Group; sign: THREE.Sprite }>();

    // Outdoor 3D Central Mutation Factory with Physical Input & Output Conveyor Belts!
    const mutChamberGroup = new THREE.Group();
    mutChamberGroup.position.set(MUTATION_CHAMBER_POS.x, 0, MUTATION_CHAMBER_POS.z);
    const chBase = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.45, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, metalness: 0.7, roughness: 0.25 })
    );
    chBase.position.y = 0.22;
    mutChamberGroup.add(chBase);
    const chGlassMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x7e22ce,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.32,
      roughness: 0.1,
    });
    const chGlass = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.8, 1.9), chGlassMat);
    chGlass.position.y = 1.75;
    mutChamberGroup.add(chGlass);
    // Green Entry Arch (left) & Gold Exit Arch (right)
    const entryDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 2.4, 1.5),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.7 })
    );
    entryDoor.position.set(-1.32, 1.55, 0);
    mutChamberGroup.add(entryDoor);
    const exitDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 2.4, 1.5),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.7 })
    );
    exitDoor.position.set(1.32, 1.55, 0);
    mutChamberGroup.add(exitDoor);
    const mutReactorRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.09, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xe879f9 })
    );
    mutReactorRing.position.set(0, 1.65, 0);
    mutChamberGroup.add(mutReactorRing);

    // Physical Input Conveyor Belt (Left side: x = -4.9 .. -1.35) & Output Conveyor Belt (Right side: x = +1.35 .. +4.6)
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.35 });
    const inBelt = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.32, 1.5), beltMat);
    inBelt.position.set(-3.2, 0.16, 0);
    mutChamberGroup.add(inBelt);
    const outBelt = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.32, 1.5), beltMat);
    outBelt.position.set(3.1, 0.16, 0);
    mutChamberGroup.add(outBelt);

    // Animated Glowing Belt Rollers / Chevrons showing physical conveyor direction -> -> ->
    const inBeltBars: THREE.Mesh[] = [];
    const outBeltBars: THREE.Mesh[] = [];
    const greenBarMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const goldBarMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    for (let bi = 0; bi < 5; bi++) {
      const ib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 1.25), greenBarMat);
      ib.position.set(-4.8 + bi * 0.78, 0.34, 0);
      mutChamberGroup.add(ib);
      inBeltBars.push(ib);

      const ob = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 1.25), goldBarMat);
      ob.position.set(1.5 + bi * 0.72, 0.34, 0);
      mutChamberGroup.add(ob);
      outBeltBars.push(ob);
    }
    // Glowing Golden Output Pick-Up Pad at the end of the Output Conveyor!
    const outputPadRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.09, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    outputPadRing.rotation.x = Math.PI / 2;
    outputPadRing.position.set(CONVEYOR_OUTPUT_PAD.x - MUTATION_CHAMBER_POS.x, 0.38, 0);
    mutChamberGroup.add(outputPadRing);

    // Physical 3D Pet Groups standing on Input Conveyor & Output Conveyor!
    const conveyorInputGroup = new THREE.Group();
    scene.add(conveyorInputGroup);
    let builtConveyorInSig = '';
    const conveyorOutputGroup = new THREE.Group();
    scene.add(conveyorOutputGroup);
    let builtConveyorOutSig = '';
    // Floating 3D Sign above the Central Mutation Chamber
    const mutSignCanvas = document.createElement('canvas');
    mutSignCanvas.width = 480;
    mutSignCanvas.height = 140;
    const mCtx = mutSignCanvas.getContext('2d');
    if (mCtx) {
      mCtx.fillStyle = 'rgba(30, 27, 75, 0.94)';
      mCtx.strokeStyle = '#e879f9';
      mCtx.lineWidth = 8;
      mCtx.beginPath();
      mCtx.roundRect(8, 8, 464, 124, 24);
      mCtx.fill();
      mCtx.stroke();
      mCtx.fillStyle = '#f0abfc';
      mCtx.font = '900 32px "Heebo", system-ui, sans-serif';
      mCtx.textAlign = 'center';
      mCtx.textBaseline = 'middle';
      mCtx.fillText('🧪 מכונת המוטציות המרכזית', 240, 48);
      mCtx.fillStyle = '#fde047';
      mCtx.font = '900 24px "Heebo", system-ui, sans-serif';
      mCtx.fillText('🚪 כניסה  ←  ⚡ תהליך  ←  ✨ יציאה', 240, 96);
    }
    const mutSignTex = finalizeCrispCanvasTexture(mutSignCanvas);
    const mutSignSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: mutSignTex, transparent: true, depthTest: true }));
    mutSignSprite.scale.set(3.2, 0.94, 1);
    mutSignSprite.position.set(0, 3.25, 0);
    mutChamberGroup.add(mutSignSprite);
    scene.add(mutChamberGroup);
    BASE_STATIONS.forEach((st) => {
      const targetParent = st.floor === 3 ? floor3Group : scene;
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.32, 0.36, 20),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.65 })
      );
      base.position.set(st.x, st.y + 0.18, st.z);
      targetParent.add(base);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.22, 0.08, 8, 28),
        new THREE.MeshBasicMaterial({ color: st.floor === 3 ? 0xfde047 : st.floor === 2 ? 0xfacc15 : 0x38bdf8 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(st.x, st.y + 0.38, st.z);
      targetParent.add(ring);
      stationRings.push(ring);
    });

    // Player 3D Hero + Carried Pet Anchor above Hero's Hands!
    const heroDef = getArenaHeroById(activeHeroId);
    const heroSpec = getHero3DVisualSpec(heroDef.id, heroDef.accentColor);
    const heroRoot = new THREE.Group();
    heroRoot.position.set(0, 0, 5.6);
    scene.add(heroRoot);

    const carriedAnchor = new THREE.Group();
    carriedAnchor.position.set(0, 2.25, 0.55);
    heroRoot.add(carriedAnchor);
    let builtCarriedId: string | null = null;

    const holoBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.5, 2.0, 12),
      new THREE.MeshBasicMaterial({ color: heroSpec.accent, transparent: true, opacity: 0.4 })
    );
    holoBeam.position.y = 1.0;
    heroRoot.add(holoBeam);

    let glbInst: LoadedGlbHeroInstance | null = null;
    let idleAct: THREE.AnimationAction | null = null;
    let runAct: THREE.AnimationAction | null = null;
    let isRunning = false;
    let disposed = false;

    void loadGlbHeroInstance(heroDef.id, 1.95).then((inst) => {
      if (!inst || disposed) return;
      glbInst = inst;
      holoBeam.visible = false;
      heroRoot.add(inst.group);
      const ic = pickGlbIdleClip(inst.clips);
      const rc = pickGlbRunClip(inst.clips);
      if (ic) {
        idleAct = inst.mixer.clipAction(ic);
        idleAct.play();
      }
      if (rc) {
        runAct = inst.mixer.clipAction(rc);
      }
    });

    // Authentic Roblox 2-Axis Camera (Horizontal 360° Yaw + Free Vertical Pitch Up/Down) + Tap-to-Walk!
    let cameraYaw = 0;
    let cameraPitch = 0.24;
    let dragPointerId: number | null = null;
    let downX = 0;
    let downY = 0;
    let lastDragX = 0;
    let lastDragY = 0;
    let dragTotalPx = 0;
    let tapWalkTarget: { x: number; z: number } | null = null;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const walkPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const tapMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.52, 20),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    tapMarker.rotation.x = -Math.PI / 2;
    tapMarker.visible = false;
    scene.add(tapMarker);

    const onDown = (e: PointerEvent) => {
      dragPointerId = e.pointerId;
      downX = e.clientX;
      downY = e.clientY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      dragTotalPx = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return;
      const totalDist = Math.hypot(e.clientX - downX, e.clientY - downY);
      const dx = e.clientX - lastDragX;
      const dy = e.clientY - lastDragY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      if (totalDist > 12) {
        dragTotalPx = Math.max(dragTotalPx, totalDist);
        cameraYaw -= dx * 0.0095;
        const minPitch = cameraModeRef.current === 'fpv' ? -0.55 : -0.12;
        const maxPitch = cameraModeRef.current === 'fpv' ? 0.65 : 1.18;
        cameraPitch = Math.max(minPitch, Math.min(maxPitch, cameraPitch + dy * 0.0072));
      }
    };
    const onUp = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return;
      dragPointerId = null;
      const totalDist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dragTotalPx < 22 && totalDist < 22) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const floorY = lockedFloorRef.current === 3 ? 9.2 : lockedFloorRef.current === 2 ? 4.6 : 0;
        walkPlane.constant = -floorY;
        const hitPt = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(walkPlane, hitPt)) {
          const minX = lockedFloorRef.current === 1 ? -32.0 : -7.1;
          const maxX = lockedFloorRef.current === 1 ? 36.0 : 7.1;
          const maxZ = lockedFloorRef.current === 1 ? 23.0 : 7.1;
          tapWalkTarget = {
            x: Math.max(minX, Math.min(maxX, hitPt.x)),
            z: Math.max(-7.1, Math.min(maxZ, hitPt.z)),
          };
          tapMarker.position.set(tapWalkTarget.x, floorY + 0.08, tapWalkTarget.z);
          tapMarker.visible = true;
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointercancel', onUp);

    const syncSize = () => {
      if (!container) return;
      const w = Math.max(280, container.clientWidth || 360);
      const h = Math.max(260, container.clientHeight || 380);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
    ro?.observe(container);

    // Soft Glowing 3D Floating Hearts Pool for Warm Emotional Pet Feeding (❤️ 💖 ✨)
    const heartSymbols = ['❤️', '💖', '✨', '🥰'];
    const heartTextures = heartSymbols.map((sym) => {
      const hc = document.createElement('canvas');
      hc.width = 128;
      hc.height = 128;
      const hCtx = hc.getContext('2d');
      if (hCtx) {
        hCtx.font = '88px system-ui, sans-serif';
        hCtx.textAlign = 'center';
        hCtx.textBaseline = 'middle';
        hCtx.shadowColor = 'rgba(244, 114, 182, 0.85)';
        hCtx.shadowBlur = 16;
        hCtx.fillText(sym, 64, 68);
      }
      return finalizeCrispCanvasTexture(hc);
    });
    const floatingHearts: Array<{
      sprite: THREE.Sprite;
      baseX: number;
      baseZ: number;
      vy: number;
      born: number;
      life: number;
      swayPhase: number;
      swayAmp: number;
    }> = [];

    let lastNearbyReported: number | null = null;
    let lastNearbyEggReported: KidsPetEggDef['id'] | null = null;
    let lastNearConveyorReported: 'input' | 'output' | null = null;
    let lastInElevReported = false;
    let rafId = 0;
    let prevNow = performance.now();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, (now - prevNow) / 1000);
      prevNow = now;
      const t = now * 0.001;

      // Spawn warm floating hearts whenever a pet is fed!
      while (pendingHeartBurstRef.current.length > 0) {
        const fedPid = pendingHeartBurstRef.current.shift();
        if (!fedPid) continue;
        const stIdxStr = Object.keys(slotPetsRef.current).find((k) => slotPetsRef.current[Number(k)] === fedPid);
        const stMatch = stIdxStr !== undefined ? BASE_STATIONS.find((s) => s.index === Number(stIdxStr)) : null;
        if (stMatch) {
          for (let hi = 0; hi < 6; hi++) {
            const mat = new THREE.SpriteMaterial({
              map: heartTextures[hi % heartTextures.length],
              transparent: true,
              opacity: 1,
              depthTest: false,
            });
            const sp = new THREE.Sprite(mat);
            const ox = (Math.random() - 0.5) * 1.1;
            const oz = (Math.random() - 0.5) * 1.1;
            sp.position.set(stMatch.x + ox, stMatch.y + 1.45 + hi * 0.14, stMatch.z + oz);
            sp.scale.set(0.55, 0.55, 1);
            scene.add(sp);
            floatingHearts.push({
              sprite: sp,
              baseX: stMatch.x + ox,
              baseZ: stMatch.z + oz,
              vy: 0.72 + Math.random() * 0.45,
              born: now + hi * 110,
              life: 2100 + Math.random() * 450,
              swayPhase: Math.random() * Math.PI * 2,
              swayAmp: 0.18 + Math.random() * 0.18,
            });
          }
        }
      }
      // Animate floating hearts rising softly & fading out warmly
      for (let hi = floatingHearts.length - 1; hi >= 0; hi--) {
        const fh = floatingHearts[hi];
        const age = now - fh.born;
        if (age < 0) {
          fh.sprite.visible = false;
          continue;
        }
        fh.sprite.visible = true;
        const frac = age / fh.life;
        if (frac >= 1) {
          scene.remove(fh.sprite);
          (fh.sprite.material as THREE.SpriteMaterial).dispose();
          floatingHearts.splice(hi, 1);
          continue;
        }
        fh.sprite.position.y += fh.vy * dt;
        fh.sprite.position.x = fh.baseX + Math.sin(age * 0.0045 + fh.swayPhase) * fh.swayAmp;
        const popScale = frac < 0.18 ? 0.35 + (frac / 0.18) * 0.42 : 0.77 + frac * 0.15;
        fh.sprite.scale.set(popScale, popScale, 1);
        (fh.sprite.material as THREE.SpriteMaterial).opacity = frac > 0.65 ? Math.max(0, 1 - (frac - 0.65) / 0.35) : 0.96;
      }

      // Sync 3D Pet Models on all 18 Stations dynamically (with continuous per-feed Growth Scale + 3D Mutation FX!)
      const slotsNow = slotPetsRef.current;
      const evoNow = evolutionRef.current;
      for (const st of BASE_STATIONS) {
        const desiredPid = slotsNow[st.index] || null;
        const cur = stationPetGroups.get(st.index);
        const gRec = desiredPid ? evoNow.growthByPetId[desiredPid] : null;
        const mRec = desiredPid ? evoNow.mutationsByPetId[desiredPid] : null;
        const treatsCnt = gRec?.treatsFed || 0;
        const sig = desiredPid ? `${desiredPid}_${treatsCnt}_${mRec?.mutationId || 'none'}` : '';
        if (desiredPid && cur?.sig !== sig) {
          if (cur) scene.remove(cur.group);
          const pDef = getCompanionPetById(desiredPid);
          if (pDef) {
            const pg = new THREE.Group();
            const gStage = computePetGrowthStage(treatsCnt);
            const gScale = computePet3DScale(treatsCnt);
            const petMesh = buildCute3DPetMesh(pDef.id, pDef.name);
            petMesh.scale.setScalar(1.15 * gScale);
            pg.add(petMesh);
            if (gStage === 'adult') {
              attach3DAdultCrown(pg);
            }
            if (mRec?.mutationId) {
              attach3DMutationVisuals(pg, mRec.mutationId);
            }
            const sign = createPetSignSprite(pDef, rescuedCountsRef.current[pDef.id] || 0, treatsCnt, mRec);
            sign.position.set(0, 2.45, 0);
            pg.add(sign);
            pg.position.set(st.x, st.y + 0.42, st.z);
            scene.add(pg);
            stationPetGroups.set(st.index, { petId: desiredPid, sig, group: pg, sign });
          }
        } else if (!desiredPid && cur) {
          scene.remove(cur.group);
          stationPetGroups.delete(st.index);
        }
        const liveEntry = stationPetGroups.get(st.index);
        if (liveEntry) {
          const distToPet = Math.hypot(heroRoot.position.x - st.x, heroRoot.position.z - st.z);
          liveEntry.sign.visible = st.floor === lockedFloorRef.current && distToPet < 13.5;
          const mutDef = mRec ? getPetMutationById(mRec.mutationId) : null;
          const feedStart = feedBounceUntilRef.current[liveEntry.petId] || 0;
          const feedElapsed = feedStart > 0 ? now - feedStart : 99999;
          const feedDur = 2200;
          const isCelebratingFeed = feedElapsed >= 0 && feedElapsed < feedDur;
          const hoverLift = mutDef?.grantsHover
            ? 0.55 + Math.sin(t * 4.5 + st.index) * 0.22
            : Math.abs(Math.sin(t * 2.4 + st.index)) * 0.08;

          if (isCelebratingFeed) {
            // Warm, Soft, Loving Pixar/Adopt-Me Style Cuddle Animation (zero dizzy spinning!)
            const p = feedElapsed / feedDur; // 0..1
            const easeOut = 1 - p * p;
            // 2 gentle, joyful little puppy hops
            const hop = Math.abs(Math.sin(p * Math.PI * 2)) * 0.34 * easeOut;
            // Warm breathing hug-swell + soft elastic squash & stretch
            const warmSwell = 1 + Math.sin(p * Math.PI) * 0.09;
            const stretchY = warmSwell * (1 + hop * 0.52);
            const squashXZ = warmSwell * (1 - hop * 0.16);
            liveEntry.group.scale.set(squashXZ, stretchY, squashXZ);
            // Turns warmly to look straight at you while wiggling affectionately!
            const faceHeroYaw = Math.atan2(heroRoot.position.x - st.x, heroRoot.position.z - st.z);
            liveEntry.group.rotation.y = faceHeroYaw + Math.sin(p * Math.PI * 4) * 0.22 * easeOut;
            liveEntry.group.rotation.z = Math.sin(p * Math.PI * 5) * 0.15 * easeOut;
            liveEntry.group.rotation.x = -Math.sin(p * Math.PI * 3) * 0.09 * easeOut;
            liveEntry.group.position.y = st.y + 0.42 + hoverLift + hop;
          } else {
            liveEntry.group.scale.set(1, 1, 1);
            liveEntry.group.rotation.z = 0;
            liveEntry.group.rotation.x = 0;
            liveEntry.group.rotation.y = Math.sin(t * 1.1 + st.index) * 0.38 + (st.x < 0 ? Math.PI / 2 : -Math.PI / 2);
            liveEntry.group.position.y = st.y + 0.42 + hoverLift;
          }
        }
      }

      // Animate Outdoor Mutation Conveyor Belts, Physical Queued Pets Entering, Reactor Flash & Mutated Pet Exiting!
      const phaseNow = conveyorPhaseRef.current;
      const beltSpeed = phaseNow === 'entering' || phaseNow === 'exiting' ? 3.2 : 0.75;
      inBeltBars.forEach((b, idx) => {
        b.position.x = -4.9 + (((idx * 0.78 + t * beltSpeed) % 3.6 + 3.6) % 3.6);
      });
      outBeltBars.forEach((b, idx) => {
        b.position.x = 1.45 + (((idx * 0.72 + t * beltSpeed) % 3.4 + 3.4) % 3.4);
      });
      mutReactorRing.rotation.y = t * (phaseNow === 'reacting' ? 14.0 : 2.6);
      mutReactorRing.rotation.x = Math.sin(t * (phaseNow === 'reacting' ? 12.0 : 1.8)) * 0.55;
      chGlassMat.emissiveIntensity = phaseNow === 'reacting' ? 0.65 + Math.sin(t * 24) * 0.35 : 0.32;

      // Sync Physical 3D Pets standing in line on the Input Conveyor Belt!
      const inIds = conveyorInputRef.current;
      const inSig = inIds.join(',');
      if (inSig !== builtConveyorInSig) {
        while (conveyorInputGroup.children.length > 0) conveyorInputGroup.remove(conveyorInputGroup.children[0]);
        inIds.forEach((pid, idx) => {
          const pDef = getCompanionPetById(pid);
          if (!pDef) return;
          const m = buildCute3DPetMesh(pDef.id, pDef.name);
          m.scale.setScalar(1.05);
          const slot = CONVEYOR_INPUT_SLOTS[idx] || CONVEYOR_INPUT_SLOTS[0];
          m.position.set(slot.x, 0.36, slot.z);
          m.rotation.y = Math.PI / 2;
          conveyorInputGroup.add(m);
        });
        builtConveyorInSig = inSig;
      }
      if (phaseNow === 'entering') {
        const frac = Math.min(1, (now - conveyorPhaseStartRef.current) / 1400);
        conveyorInputGroup.children.forEach((child, idx) => {
          const slot = CONVEYOR_INPUT_SLOTS[idx] || CONVEYOR_INPUT_SLOTS[0];
          child.position.x = slot.x + (MUTATION_CHAMBER_POS.x - slot.x) * frac;
          child.position.y = 0.36 + Math.abs(Math.sin(t * 10 + idx)) * 0.12;
        });
      } else {
        conveyorInputGroup.children.forEach((child, idx) => {
          const slot = CONVEYOR_INPUT_SLOTS[idx] || CONVEYOR_INPUT_SLOTS[0];
          child.position.x = slot.x;
          child.position.y = 0.36 + Math.abs(Math.sin(t * 4 + idx)) * 0.08;
        });
      }

      // Sync Physical 3D Mutated Pet riding OUT onto the Golden Output Conveyor Pad!
      const outId = conveyorOutputRef.current;
      const outMut = outId ? evoNow.mutationsByPetId[outId] : null;
      const outSig = outId ? `${outId}_${outMut?.mutationId || 'none'}` : '';
      if (outSig !== builtConveyorOutSig) {
        while (conveyorOutputGroup.children.length > 0) conveyorOutputGroup.remove(conveyorOutputGroup.children[0]);
        if (outId) {
          const pDef = getCompanionPetById(outId);
          if (pDef) {
            const og = new THREE.Group();
            const pm = buildCute3DPetMesh(pDef.id, pDef.name);
            pm.scale.setScalar(1.22);
            og.add(pm);
            if (outMut?.mutationId) attach3DMutationVisuals(og, outMut.mutationId);
            const sign = createPetSignSprite(pDef, rescuedCountsRef.current[pDef.id] || 0, evoNow.growthByPetId[pDef.id]?.treatsFed || 0, outMut);
            sign.position.set(0, 2.75, 0);
            og.add(sign);
            og.position.set(MUTATION_CHAMBER_POS.x, 0.38, CONVEYOR_OUTPUT_PAD.z);
            conveyorOutputGroup.add(og);
          }
        }
        builtConveyorOutSig = outSig;
      }
      if (conveyorOutputGroup.children.length > 0) {
        const og = conveyorOutputGroup.children[0];
        if (phaseNow === 'exiting') {
          const frac = Math.min(1, (now - conveyorPhaseStartRef.current) / 1400);
          og.position.x = MUTATION_CHAMBER_POS.x + (CONVEYOR_OUTPUT_PAD.x - MUTATION_CHAMBER_POS.x) * frac;
        } else {
          og.position.x = CONVEYOR_OUTPUT_PAD.x;
        }
        og.position.y = 0.4 + Math.abs(Math.sin(t * 4.2)) * 0.16;
        og.rotation.y = Math.sin(t * 1.4) * 0.4;
      }

      // Detect proximity to Input Conveyor vs Output Conveyor on the Long Central Street!
      let convZone: 'input' | 'output' | null = null;
      if (heroRoot.position.y < 1.8) {
        const dIn = Math.hypot(heroRoot.position.x - -3.2, heroRoot.position.z - MUTATION_CHAMBER_POS.z);
        const dOut = Math.hypot(heroRoot.position.x - CONVEYOR_OUTPUT_PAD.x, heroRoot.position.z - CONVEYOR_OUTPUT_PAD.z);
        if (dOut < 3.2) convZone = 'output';
        else if (dIn < 3.6) convZone = 'input';
      }
      if (convZone !== lastNearConveyorReported) {
        lastNearConveyorReported = convZone;
        setNearConveyorZone(convZone);
      }

      // Sync Carried Pet in Hero's Hands!
      const carriedNow = carriedPetRef.current;
      if (carriedNow !== builtCarriedId) {
        while (carriedAnchor.children.length > 0) carriedAnchor.remove(carriedAnchor.children[0]);
        if (carriedNow) {
          const cDef = getCompanionPetById(carriedNow);
          if (cDef) {
            const cm = buildCute3DPetMesh(cDef.id, cDef.name);
            cm.scale.setScalar(0.95);
            carriedAnchor.add(cm);
          }
        }
        builtCarriedId = carriedNow;
      }
      if (carriedNow) {
        carriedAnchor.rotation.y = Math.sin(t * 4) * 0.2;
      }

      // Move Hero smoothly via Joystick OR Tap-to-Walk (Strict per-floor bounds — NEVER accidentally jumps upstairs!)
      const j = joyVecRef.current;
      const mag = Math.hypot(j.dx, j.dy);
      let movingNow = false;
      const minXWalk = lockedFloorRef.current === 1 ? -32.0 : -7.1;
      const maxXWalk = lockedFloorRef.current === 1 ? 36.0 : 7.1;
      const maxZWalk = lockedFloorRef.current === 1 ? 23.0 : 7.1;
      if (mag > 0.08) {
        tapWalkTarget = null;
        tapMarker.visible = false;
        movingNow = true;
        const fwdX = -Math.sin(cameraYaw);
        const fwdZ = -Math.cos(cameraYaw);
        const rightX = Math.cos(cameraYaw);
        const rightZ = -Math.sin(cameraYaw);
        const moveX = rightX * j.dx + fwdX * (-j.dy);
        const moveZ = rightZ * j.dx + fwdZ * (-j.dy);
        const speed = 9.6 * dt;
        heroRoot.position.x = Math.max(minXWalk, Math.min(maxXWalk, heroRoot.position.x + moveX * speed));
        heroRoot.position.z = Math.max(-7.1, Math.min(maxZWalk, heroRoot.position.z + moveZ * speed));
        heroRoot.rotation.y = Math.atan2(moveX, moveZ);
      } else if (tapWalkTarget) {
        const dxT = tapWalkTarget.x - heroRoot.position.x;
        const dzT = tapWalkTarget.z - heroRoot.position.z;
        const distT = Math.hypot(dxT, dzT);
        if (distT > 0.25) {
          movingNow = true;
          const speed = Math.min(distT, 9.6 * dt);
          heroRoot.position.x = Math.max(minXWalk, Math.min(maxXWalk, heroRoot.position.x + (dxT / distT) * speed));
          heroRoot.position.z = Math.max(-7.1, Math.min(maxZWalk, heroRoot.position.z + (dzT / distT) * speed));
          heroRoot.rotation.y = Math.atan2(dxT, dzT);
        } else {
          tapWalkTarget = null;
          tapMarker.visible = false;
        }
      }

      // Sync Floor 3 Golden VIP Penthouse, Front Security Laser Door & Inside Glass Elevator Cabin!
      floor3Group.visible = floor3UnlockedRef.current;
      securityDoorMesh.visible = isBaseLockedRef.current;
      if (isBaseLockedRef.current) {
        securityDoorMat.opacity = 0.24 + Math.sin(t * 5.0) * 0.08;
      }

      // Clean 1-Tap Elevator Teleport between Floor 1, Floor 2, Floor 3 VIP & Mystical Egg Pavilion!
      if (teleportFloorRef.current !== null) {
        const destFloor = teleportFloorRef.current;
        teleportFloorRef.current = null;
        tapWalkTarget = null;
        tapMarker.visible = false;
        if (destFloor === 'eggs') {
          lockedFloorRef.current = 1;
          heroRoot.position.set(EGG_PAVILION_CENTER.x, 0, 2.2);
          cameraYaw = 0;
          cameraPitch = 0.34;
          setActiveFloor(1);
        } else if (destFloor === 'machine') {
          lockedFloorRef.current = 1;
          heroRoot.position.set(-3.2, 0, 12.6);
          cameraYaw = 0;
          cameraPitch = 0.34;
          setActiveFloor(1);
        } else if (destFloor === 3 && floor3UnlockedRef.current) {
          lockedFloorRef.current = 3;
          heroRoot.position.set(0, 9.2, -5.4);
          heroRoot.rotation.y = 0;
          cameraYaw = Math.PI;
          cameraPitch = 0.22;
          setActiveFloor(3);
        } else if (destFloor === 2) {
          lockedFloorRef.current = 2;
          heroRoot.position.set(0, 4.6, -5.4);
          heroRoot.rotation.y = 0;
          cameraYaw = Math.PI;
          cameraPitch = 0.22;
          setActiveFloor(2);
        } else {
          lockedFloorRef.current = 1;
          heroRoot.position.set(0, 0, -5.4);
          heroRoot.rotation.y = 0;
          cameraYaw = Math.PI;
          cameraPitch = 0.22;
          setActiveFloor(1);
        }
      }

      // Strict, Zero-Bug Floor Height Lock + Smooth Inside Glass Elevator Cabin glide!
      const hx = heroRoot.position.x;
      const hz = heroRoot.position.z;
      const targetY = lockedFloorRef.current === 3 ? 9.2 : lockedFloorRef.current === 2 ? 4.6 : 0;
      heroRoot.position.y += (targetY - heroRoot.position.y) * 0.28;
      elevCabin.position.y += (targetY + 0.12 - elevCabin.position.y) * 0.22;

      // Detect when Hero steps into the Inside Glass Elevator Cabin so the interactive Floor Control Panel pops up!
      const onElevNow = Math.abs(hx) < 2.3 && hz < -4.3 && hz > -7.7;
      if (onElevNow !== lastInElevReported) {
        lastInElevReported = onElevNow;
        setInElevatorPad(onElevNow);
      }

      // Update 3D Base Name Banner if user renamed their base!
      if (baseNameRef.current !== renderedBaseName) {
        renderedBaseName = baseNameRef.current;
        baseSignMat.map?.dispose();
        baseSignMat.map = createBaseNameBannerTexture(renderedBaseName);
        baseSignMat.needsUpdate = true;
      }

      // Sync Live Real Cloud Neighbors onto the Neighborhood Street (real friends' Bases & top Pets from Firestore!)
      const cloudNeighborsNow = liveCloudNeighborsRef.current;
      for (let ni = 0; ni < neighborRenderRefs.length; ni++) {
        const cnb = cloudNeighborsNow[ni];
        if (!cnb) continue;
        const nRef = neighborRenderRefs[ni];
        const firstPlacedPid =
          cnb.equippedPetId ||
          Object.values(cnb.slotPets || {})[0] ||
          cnb.ownedPetIds?.[0] ||
          'pet_puppy';
        const cGrowth = cnb.evolution?.growthByPetId?.[firstPlacedPid]?.treatsFed || 0;
        const cMut = cnb.evolution?.mutationsByPetId?.[firstPlacedPid]?.mutationId || 'none';
        const nextSig = `cloud_${cnb.uid}_${cnb.baseName}_${firstPlacedPid}_${cGrowth}_${cMut}`;
        if (nRef.renderedSig !== nextSig) {
          nRef.renderedSig = nextSig;
          nRef.signMat.map?.dispose();
          nRef.signMat.map = createBaseNameBannerTexture(cnb.baseName || cnb.displayName || 'בייס שחקן');
          nRef.signMat.needsUpdate = true;
          while (nRef.petAnchor.children.length > 0) {
            nRef.petAnchor.remove(nRef.petAnchor.children[0]);
          }
          const cPetDef = getCompanionPetById(firstPlacedPid);
          if (cPetDef) {
            const pm = buildCute3DPetMesh(cPetDef.id, cPetDef.name);
            pm.scale.setScalar(1.25 * computePet3DScale(cGrowth));
            nRef.petAnchor.add(pm);
            if (computePetGrowthStage(cGrowth) === 'adult') {
              attach3DAdultCrown(nRef.petAnchor);
            }
            if (cMut !== 'none') {
              attach3DMutationVisuals(nRef.petAnchor, cMut as any);
            }
          }
        }
      }

      // Animate 4 3D Mystery Egg Docking Pods + smart proximity sign visibility (NEVER bleeds into the Base!)
      mutSignSprite.visible = lockedFloorRef.current === 1 && hz > 4.5;
      let closestEgg: KidsPetEggDef['id'] | null = null;
      let closestEggDist = 2.6;
      for (let ei = 0; ei < eggDockMeshes.length; ei++) {
        const em = eggDockMeshes[ei];
        em.eggMesh.rotation.y = t * 1.4 + ei;
        em.eggMesh.position.y = 1.35 + Math.sin(t * 3.2 + ei) * 0.14;
        const de = Math.hypot(hx - em.x, hz - em.z);
        em.sign.visible = lockedFloorRef.current === 1 && hx < -6.0 && de < 15.0;
        if (heroRoot.position.y < 1.8) {
          if (de < closestEggDist) {
            closestEggDist = de;
            closestEgg = em.eggId;
          }
        }
        em.ring.scale.setScalar(closestEgg === em.eggId ? 1.15 + Math.sin(t * 9) * 0.06 : 1.0);
      }
      if (closestEgg !== lastNearbyEggReported) {
        lastNearbyEggReported = closestEgg;
        setNearbyEggId(closestEgg);
      }

      // Detect nearest Pedestal Station for 1-Tap Pick Up / Place button!
      let closestIdx: number | null = null;
      let closestDist = 2.65;
      for (const st of BASE_STATIONS) {
        if (Math.abs(heroRoot.position.y - st.y) > 1.8) continue;
        const d = Math.hypot(hx - st.x, hz - st.z);
        if (d < closestDist) {
          closestDist = d;
          closestIdx = st.index;
        }
      }
      if (closestIdx !== lastNearbyReported) {
        lastNearbyReported = closestIdx;
        setNearbyStationIdx(closestIdx);
      }

      stationRings.forEach((ring, idx) => {
        const isNear = idx === closestIdx;
        ring.scale.setScalar(isNear ? 1.12 + Math.sin(t * 9) * 0.06 : 1.0);
      });

      if (glbInst) {
        glbInst.mixer.update(dt);
        if (movingNow !== isRunning) {
          isRunning = movingNow;
          if (movingNow && runAct) {
            runAct.reset().fadeIn(0.12).play();
            idleAct?.fadeOut(0.12);
          } else if (!movingNow && idleAct) {
            idleAct.reset().fadeIn(0.12).play();
            runAct?.fadeOut(0.12);
          }
        }
      }

      // Authentic Roblox "Steal a Brainrot" Camera System:
      // 1) 'roblox' (Default): Close Over-the-Shoulder INSIDE the floor with PopperCam wall/ceiling clamp (never blocked by upper slabs!)
      // 2) 'fpv' (First-Person): Camera right at Hero's eyes looking freely 360° + up/down
      // 3) 'wide': Wide overview of the entire 3-story sanctuary & neighborhood
      const camMode = cameraModeRef.current;
      const isPortraitNow = camera.aspect < 1;
      const desiredFov = camMode === 'fpv' ? (isPortraitNow ? 76 : 66) : isPortraitNow ? 70 : 56;
      if (Math.abs(camera.fov - desiredFov) > 0.5) {
        camera.fov = desiredFov;
        camera.updateProjectionMatrix();
      }

      const isInsideBase = Math.abs(hx) <= 8.2 && hz <= 8.2 && hz >= -8.2;
      const inEggPavilion = hx < -9.5 && hz < 9.5;
      const onLongStreet = hz >= 8.5;
      const nearMachineNow = Math.hypot(hx - MUTATION_CHAMBER_POS.x, hz - MUTATION_CHAMBER_POS.z) < 6.5;
      const watchingMutation = phaseNow !== 'idle';

      if (camMode === 'fpv' && !watchingMutation) {
        heroRoot.visible = false;
        const eyeX = hx;
        const eyeY = heroRoot.position.y + 1.82;
        const eyeZ = hz;
        camera.position.x += (eyeX - camera.position.x) * 0.35;
        camera.position.y += (eyeY - camera.position.y) * 0.35;
        camera.position.z += (eyeZ - camera.position.z) * 0.35;
        const lookDist = 10;
        const lookX = eyeX - Math.sin(cameraYaw) * Math.cos(cameraPitch) * lookDist;
        const lookY = eyeY - Math.sin(cameraPitch) * lookDist;
        const lookZ = eyeZ - Math.cos(cameraYaw) * Math.cos(cameraPitch) * lookDist;
        camera.lookAt(lookX, lookY, lookZ);
      } else {
        heroRoot.visible = true;
        let targetCamDist = isInsideBase
          ? isPortraitNow ? 6.9 : 5.8
          : isPortraitNow ? 15.5 : 11.5;
        let focusX = hx;
        let focusZ = hz;

        if (watchingMutation) {
          targetCamDist = isPortraitNow ? 16.5 : 12.2;
          focusX = MUTATION_CHAMBER_POS.x;
          focusZ = MUTATION_CHAMBER_POS.z;
        } else if (camMode === 'wide') {
          targetCamDist = isPortraitNow ? 22.0 : 16.5;
        } else if (inEggPavilion) {
          targetCamDist = isPortraitNow ? 12.5 : 9.8;
        } else if (nearMachineNow) {
          targetCamDist = isPortraitNow ? 13.0 : 10.2;
        } else if (onLongStreet) {
          targetCamDist = isPortraitNow ? 18.5 : 13.5;
        }

        const horizDist = targetCamDist * Math.cos(cameraPitch);
        let desiredCamX = focusX + Math.sin(cameraYaw) * horizDist;
        let desiredCamY = (watchingMutation ? 1.8 : heroRoot.position.y + 1.55) + targetCamDist * Math.sin(cameraPitch);
        let desiredCamZ = focusZ + Math.cos(cameraYaw) * horizDist;

        // Roblox PopperCam Guard: when inside the Base in 'roblox' mode, keep camera INSIDE the walls & BELOW the ceiling of the current floor!
        if (camMode === 'roblox' && isInsideBase && !watchingMutation) {
          desiredCamX = Math.max(-7.55, Math.min(7.55, desiredCamX));
          desiredCamZ = Math.max(-7.55, Math.min(7.55, desiredCamZ));
          const floorCeilMaxY = lockedFloorRef.current === 3 ? 13.4 : targetY + 3.95;
          desiredCamY = Math.max(targetY + 0.75, Math.min(floorCeilMaxY, desiredCamY));
        } else {
          desiredCamY = Math.max(0.85, desiredCamY);
        }

        camera.position.x += (desiredCamX - camera.position.x) * 0.16;
        camera.position.y += (desiredCamY - camera.position.y) * 0.16;
        camera.position.z += (desiredCamZ - camera.position.z) * 0.16;
        camera.lookAt(focusX, watchingMutation ? 1.5 : heroRoot.position.y + 1.48, focusZ);
      }

      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onUp);
      renderer.dispose();
    };
  }, [activeHeroId]);

  return (
    <div
      dir="rtl"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000100,
        background: '#0f172a',
        touchAction: 'none',
        userSelect: 'none',
      }}
    >
      <div ref={mountRef} style={{ width: '100%', height: '100%', touchAction: 'none' }} />

      {/* Ultra-Clean 1-Row Roblox Top HUD (92%+ Pure 3D Screen — Zero Clutter!) */}
      <div
        style={{
          position: 'absolute',
          top: 'max(8px, env(safe-area-inset-top))',
          left: '8px',
          right: '8px',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
          pointerEvents: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px', width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', pointerEvents: 'auto', minWidth: 0, flex: '1 1 auto' }}>
            <div
              style={{
                background: 'linear-gradient(135deg, rgba(180,83,9,0.96), rgba(217,119,6,0.96))',
                border: '1.5px solid #fde047',
                borderRadius: '999px',
                padding: '4px 7px',
                color: '#ffffff',
                fontSize: '0.66rem',
                fontWeight: 900,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                minWidth: 0,
                boxShadow: '0 4px 12px rgba(250,204,21,0.4)',
              }}
            >
              🪙 {coins.toLocaleString('he-IL')} • 🍖 {evolutionState.petFoodTreats}
            </div>
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                const nextMode: 'roblox' | 'fpv' | 'wide' =
                  cameraMode === 'roblox' ? 'fpv' : cameraMode === 'fpv' ? 'wide' : 'roblox';
                setCameraMode(nextMode);
                showToast(
                  nextMode === 'fpv'
                    ? '👁️ מצלמת גוף ראשון (מתוך ראש הדמות!)'
                    : nextMode === 'wide'
                      ? '🗺️ מצלמת מבט רחב על כל השכונה'
                      : '🎥 מצלמת רובלוקס (צמודה בתוך הקומה!)'
                );
              }}
              style={{
                border: '1.5px solid #38bdf8',
                borderRadius: '999px',
                padding: '4px 7px',
                background: cameraMode === 'fpv' ? 'linear-gradient(135deg,#7c3aed,#2563eb)' : 'rgba(15,23,42,0.92)',
                color: '#ffffff',
                fontSize: '0.64rem',
                fontWeight: 900,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {cameraMode === 'fpv' ? '👁️ גוף1' : cameraMode === 'wide' ? '🗺️ רחב' : '🎥 צמוד'}
            </button>
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                setShowQuickMenu((v) => !v);
              }}
              style={{
                border: showQuickMenu ? '1.5px solid #fde047' : '1.5px solid #a855f7',
                borderRadius: '999px',
                padding: '4px 7px',
                background: showQuickMenu ? 'rgba(126,34,206,0.96)' : 'rgba(15,23,42,0.92)',
                color: '#ffffff',
                fontSize: '0.64rem',
                fontWeight: 900,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {showQuickMenu ? '✕' : '⚡ תפריט'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              playUiTapSound();
              onClose();
            }}
            style={{
              border: '1.5px solid #4ade80',
              borderRadius: '999px',
              padding: '4px 9px',
              background: 'linear-gradient(135deg, rgba(5,150,105,0.96), rgba(16,185,129,0.96))',
              color: '#ffffff',
              fontSize: '0.66rem',
              fontWeight: 900,
              cursor: 'pointer',
              pointerEvents: 'auto',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              boxShadow: '0 4px 12px rgba(16,185,129,0.45)',
            }}
          >
            {closeLabel}
          </button>
        </div>

        {/* Clean Collapsible Quick-Actions Popover (Only opens when user taps ⚡ תפריט — keeps 3D view 100% open!) */}
        {showQuickMenu && (
          <div
            style={{
              alignSelf: 'flex-start',
              maxWidth: '290px',
              background: 'rgba(15, 23, 42, 0.96)',
              border: '1.5px solid #38bdf8',
              borderRadius: '18px',
              padding: '10px',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px',
              pointerEvents: 'auto',
              boxShadow: '0 12px 28px rgba(0,0,0,0.55)',
            }}
          >
            {([1, 2, 3] as const).map((fl) => {
              const isLockedF3 = fl === 3 && !floor3Unlocked;
              const isCurrent = activeFloor === fl;
              return (
                <button
                  key={fl}
                  type="button"
                  onClick={() => {
                    handleSelectFloor(fl);
                    setShowQuickMenu(false);
                  }}
                  style={{
                    border: isCurrent ? '2px solid #fde047' : '1.5px solid #38bdf8',
                    borderRadius: '999px',
                    padding: '5px 9px',
                    background: isCurrent
                      ? 'linear-gradient(135deg, #0284c7, #2563eb)'
                      : isLockedF3
                        ? 'rgba(51, 65, 85, 0.95)'
                        : 'rgba(30, 41, 59, 0.95)',
                    color: '#ffffff',
                    fontSize: '0.72rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  {fl === 3 ? (isLockedF3 ? '🔒 קומה 3' : '👑 קומה 3') : `🛗 קומה ${fl}`}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                setDraftBaseName(baseName);
                setIsEditingName(true);
                setShowQuickMenu(false);
              }}
              style={{
                border: '1.5px solid #00f5ff',
                borderRadius: '999px',
                padding: '5px 9px',
                background: 'rgba(15, 23, 42, 0.95)',
                color: '#e0f2fe',
                fontSize: '0.72rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              🏛️ שם הבייס ✏️
            </button>
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                const nextLocked = !isBaseLocked;
                setIsBaseLocked(nextLocked);
                if (typeof window !== 'undefined') {
                  window.localStorage.setItem(BASE_LOCKED_STORAGE_KEY, nextLocked ? '1' : '0');
                }
                showToast(nextLocked ? '🔒 שער הבייס ננעל לזרים (רק חברים מאושרים נכנסים!)' : '🔓 שער הבייס פתוח לביקורים!');
                setShowQuickMenu(false);
              }}
              style={{
                border: `1.5px solid ${isBaseLocked ? '#f43f5e' : '#4ade80'}`,
                borderRadius: '999px',
                padding: '5px 9px',
                background: isBaseLocked ? 'rgba(190,18,60,0.92)' : 'rgba(21,128,61,0.92)',
                color: '#ffffff',
                fontSize: '0.72rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              {isBaseLocked ? '🔒 שער נעול' : '🔓 שער פתוח'}
            </button>
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                teleportFloorRef.current = 'eggs';
                setShowQuickMenu(false);
              }}
              style={{
                border: '1.5px solid #facc15',
                borderRadius: '999px',
                padding: '5px 9px',
                background: 'rgba(126,34,206,0.92)',
                color: '#fef08a',
                fontSize: '0.72rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              🥚 ביצים
            </button>
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                teleportFloorRef.current = 'machine';
                setShowQuickMenu(false);
              }}
              style={{
                border: '1.5px solid #e879f9',
                borderRadius: '999px',
                padding: '5px 9px',
                background: 'rgba(147,51,234,0.92)',
                color: '#f5d0fe',
                fontSize: '0.72rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              🧪 מכונה
            </button>
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                setShowTradeModal(true);
                setShowQuickMenu(false);
              }}
              style={{
                border: '1.5px solid #c084fc',
                borderRadius: '999px',
                padding: '5px 9px',
                background: 'rgba(88,28,135,0.92)',
                color: '#f5d0fe',
                fontSize: '0.72rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              🤝 טרייד
            </button>
            {onOpenEggsAlbum && (
              <button
                type="button"
                onClick={() => {
                  playUiTapSound();
                  setShowQuickMenu(false);
                  onOpenEggsAlbum();
                }}
                style={{
                  border: '1.5px solid #facc15',
                  borderRadius: '999px',
                  padding: '5px 9px',
                  background: 'rgba(180,83,9,0.92)',
                  color: '#fef08a',
                  fontSize: '0.72rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                🌍 אלבום
              </button>
            )}
          </div>
        )}
      </div>

      {/* Interactive Inside Glass Elevator Floor Control Panel (Pops up automatically when Hero steps into the Elevator!) */}
      {inElevatorPad && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 'max(108px, calc(env(safe-area-inset-bottom) + 96px))',
            transform: 'translateX(-50%)',
            background: 'linear-gradient(145deg, rgba(15,23,42,0.96), rgba(30,41,59,0.96))',
            border: '2px solid #00f5ff',
            borderRadius: '20px',
            padding: '10px 14px',
            boxShadow: '0 12px 32px rgba(0,245,255,0.38)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '8px',
            zIndex: 1000120,
            pointerEvents: 'auto',
          }}
        >
          <div style={{ color: '#e0f2fe', fontSize: '0.78rem', fontWeight: 900, whiteSpace: 'nowrap' }}>
            🛗 מעלית הבייס — לאיזו קומה לנסוע?
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {([1, 2, 3] as const).map((fl) => {
              const isLockedF3 = fl === 3 && !floor3Unlocked;
              const isCurrent = activeFloor === fl;
              return (
                <button
                  key={fl}
                  type="button"
                  onClick={() => handleSelectFloor(fl)}
                  style={{
                    border: isCurrent ? '2px solid #fde047' : '1.5px solid #38bdf8',
                    borderRadius: '14px',
                    padding: '8px 14px',
                    background: isCurrent
                      ? 'linear-gradient(135deg, #0284c7, #2563eb)'
                      : isLockedF3
                        ? 'rgba(51,65,85,0.95)'
                        : 'rgba(15,23,42,0.95)',
                    color: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {fl === 3 ? (isLockedF3 ? '🔒 קומה 3' : '👑 קומה 3') : `קומה ${fl}`}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Carried Pet Status / Toast */}
      {(baseToast || carriedPetDef) && (
        <div
          style={{
            position: 'absolute',
            top: '96px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: carriedPetDef ? 'rgba(217,119,6,0.92)' : 'rgba(16,185,129,0.92)',
            border: '1.5px solid #fde047',
            borderRadius: '999px',
            padding: '5px 14px',
            color: '#ffffff',
            fontSize: '0.76rem',
            fontWeight: 900,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {baseToast || `🙌 אתה מחזיק את ${carriedPetDef?.name} (${carriedPetDef?.englishName}) — לך לתחנה להניח!`}
        </div>
      )}

      {/* Action Buttons (Right Bottom): Pick Up / Place / Take Outside as Mission Partner! */}
      <div
        style={{
          position: 'absolute',
          bottom: 'max(20px, env(safe-area-inset-bottom))',
          right: '16px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: '0.45rem',
        }}
      >
        {/* Physical Outdoor Conveyor Belt Actions (Zero list-picking — carry pets onto the Input Belt & pick up the Mutation from the Output Belt!) */}
        {nearConveyorZone === 'input' && conveyorPhase === 'idle' && (
          <>
            {carriedPetId && conveyorInputPets.length < 3 && (
              <button
                type="button"
                onClick={handlePlaceCarriedOnConveyor}
                style={{
                  border: '2px solid #4ade80',
                  borderRadius: '999px',
                  padding: '11px 18px',
                  background: 'linear-gradient(135deg, #16a34a, #059669)',
                  color: '#ffffff',
                  fontSize: '0.84rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: '0 8px 22px rgba(22,163,74,0.55)',
                }}
              >
                📥 שים על מסוע הכניסה ({conveyorInputPets.length}/3)
              </button>
            )}
            {conveyorInputPets.length > 0 && !conveyorOutputPetId && (
              <button
                type="button"
                onClick={handleStartConveyorMachine}
                style={{
                  border: '2px solid #fde047',
                  borderRadius: '999px',
                  padding: '12px 20px',
                  background: 'linear-gradient(135deg, #c026d3, #7c3aed)',
                  color: '#ffffff',
                  fontSize: '0.88rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: '0 8px 26px rgba(192,38,211,0.65)',
                }}
              >
                ⚡ הפעל מכונת מוטציות! ({conveyorInputPets.length} בתור)
              </button>
            )}
            {conveyorInputPets.length > 0 && !carriedPetId && (
              <button
                type="button"
                onClick={handleReturnLastFromConveyor}
                style={{
                  border: '1.5px solid #cbd5e1',
                  borderRadius: '999px',
                  padding: '8px 14px',
                  background: 'rgba(15, 23, 42, 0.88)',
                  color: '#e2e8f0',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ↩️ הורד מהמסוע
              </button>
            )}
          </>
        )}

        {nearConveyorZone === 'output' && conveyorOutputPetId && conveyorPhase === 'idle' && !carriedPetId && (
          <button
            type="button"
            onClick={handlePickUpMutatedFromOutput}
            style={{
              border: '2px solid #fde047',
              borderRadius: '999px',
              padding: '12px 20px',
              background: 'linear-gradient(135deg, #f59e0b, #d97706)',
              color: '#ffffff',
              fontSize: '0.88rem',
              fontWeight: 900,
              cursor: 'pointer',
              boxShadow: '0 8px 26px rgba(245,158,11,0.65)',
            }}
          >
            🙌 הרם את המוטציה ממסוע היציאה!
          </button>
        )}

        {(carriedPetDef || nearbyStationPetDef) && (() => {
          const feedTargetId = carriedPetId || nearbyStationPetId;
          if (!feedTargetId) return null;
          const gRec = evolutionState.growthByPetId[feedTargetId] || { treatsFed: 0, stage: 'baby' as const };
          const gMeta = PET_GROWTH_META[gRec.stage];
          if (gRec.stage === 'adult') return null;
          return (
            <button
              type="button"
              onClick={() => handleFeedPet(feedTargetId)}
              style={{
                border: '2px solid #4ade80',
                borderRadius: '999px',
                padding: '9px 15px',
                background: 'linear-gradient(135deg, #16a34a, #059669)',
                color: '#ffffff',
                fontSize: '0.78rem',
                fontWeight: 900,
                cursor: 'pointer',
                boxShadow: '0 6px 18px rgba(16,185,129,0.45)',
              }}
            >
              🍖 האכל ({gRec.treatsFed}/{gMeta.nextTreats}) • נשארו {evolutionState.petFoodTreats}
            </button>
          );
        })()}

        {(carriedPetDef || nearbyStationPetDef) && (
          <button
            type="button"
            onClick={() => {
              const targetId = carriedPetId || nearbyStationPetId;
              if (!targetId) return;
              playUiTapSound();
              const isAlreadyEquipped = equippedPetId === targetId;
              onEquipPet(isAlreadyEquipped ? null : targetId);
              const def = getCompanionPetById(targetId);
              showToast(
                isAlreadyEquipped
                  ? 'החיה נשארת בבייס'
                  : `⭐ ${def?.name || 'החיה'} תצא איתך עכשיו למשימות!`
              );
            }}
            style={{
              border: '2px solid #38bdf8',
              borderRadius: '999px',
              padding: '9px 15px',
              background: 'rgba(2,132,199,0.92)',
              color: '#ffffff',
              fontSize: '0.78rem',
              fontWeight: 900,
              cursor: 'pointer',
              boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
            }}
          >
            {equippedPetId === (carriedPetId || nearbyStationPetId)
              ? '✅ כבר שותף שלך בחוץ'
              : '⭐ הוצא איתי למשימה'}
          </button>
        )}

        {nearbyEggDef && !hatchingEgg && !hatchedReveal && (
          <button
            type="button"
            disabled={coins < nearbyEggDef.costCoins}
            onClick={() => {
              if (coins < nearbyEggDef.costCoins) return;
              playUiTapSound();
              setHatchTaps(0);
              setHatchingEgg(nearbyEggDef);
            }}
            style={{
              border: `2px solid ${nearbyEggDef.borderColor}`,
              borderRadius: '999px',
              padding: '11px 18px',
              background:
                coins >= nearbyEggDef.costCoins
                  ? nearbyEggDef.gradient
                  : 'rgba(51, 65, 85, 0.9)',
              color: '#ffffff',
              fontSize: '0.84rem',
              fontWeight: 900,
              cursor: coins >= nearbyEggDef.costCoins ? 'pointer' : 'not-allowed',
              boxShadow: '0 8px 24px rgba(0,0,0,0.55)',
            }}
          >
            {coins >= nearbyEggDef.costCoins
              ? `✅ בקע ${nearbyEggDef.name} (🪙 ${nearbyEggDef.costCoins.toLocaleString('he-IL')})`
              : `🔒 חסר עוד 🪙 ${(nearbyEggDef.costCoins - coins).toLocaleString('he-IL')} (יש לך ${coins.toLocaleString('he-IL')})`}
          </button>
        )}

        {nearbyStationIdx !== null && (carriedPetId || nearbyStationPetId) && (
          <button
            type="button"
            onClick={handlePickUpOrPlace}
            style={{
              border: '2px solid #fde047',
              borderRadius: '999px',
              padding: '11px 18px',
              background: carriedPetId
                ? 'linear-gradient(135deg, #10b981, #059669)'
                : 'linear-gradient(135deg, #f59e0b, #d97706)',
              color: '#ffffff',
              fontSize: '0.86rem',
              fontWeight: 900,
              cursor: 'pointer',
              boxShadow: '0 8px 22px rgba(0,0,0,0.5)',
            }}
          >
            {carriedPetId
              ? `📍 הנח בתחנה #${nearbyStationIdx + 1}`
              : `🙌 הרם את ${nearbyStationPetDef?.name || 'החיה'}`}
          </button>
        )}
      </div>

      {/* Left Movement Joystick (Walk Floor 1, Climb Central Stairs to Floor 2, Roam Freely!) */}
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          joyOriginRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          const orig = joyOriginRef.current;
          if (!orig) return;
          const dx = e.clientX - orig.x;
          const dy = e.clientY - orig.y;
          const dist = Math.hypot(dx, dy);
          const maxR = 34;
          if (dist > 3) {
            const ang = Math.atan2(dy, dx);
            const clamped = Math.min(maxR, dist);
            joyVecRef.current = { dx: Math.cos(ang), dy: Math.sin(ang) };
            setJoyKnob({ x: Math.cos(ang) * clamped, y: Math.sin(ang) * clamped });
          } else {
            joyVecRef.current = { dx: 0, dy: 0 };
            setJoyKnob({ x: 0, y: 0 });
          }
        }}
        onPointerUp={() => {
          joyOriginRef.current = null;
          joyVecRef.current = { dx: 0, dy: 0 };
          setJoyKnob({ x: 0, y: 0 });
        }}
        onPointerCancel={() => {
          joyOriginRef.current = null;
          joyVecRef.current = { dx: 0, dy: 0 };
          setJoyKnob({ x: 0, y: 0 });
        }}
        style={{
          position: 'absolute',
          bottom: 'max(18px, env(safe-area-inset-bottom))',
          left: '18px',
          width: '94px',
          height: '94px',
          borderRadius: '50%',
          border: '2.5px solid rgba(255,255,255,0.5)',
          background: 'rgba(15, 23, 42, 0.5)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        <div
          style={{
            transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
            width: '44px',
            height: '44px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, #ffffff, #cbd5e1)',
            border: '2px solid #facc15',
            boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
            pointerEvents: 'none',
          }}
        />
      </div>
      {/* Inline Apple-Clean Base Rename Modal (Zero window.prompt!) */}
      {isEditingName && (
        <div
          onClick={() => setIsEditingName(false)}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 50,
            background: 'rgba(2, 6, 23, 0.78)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '340px',
              borderRadius: '22px',
              background: 'linear-gradient(155deg, #0f172a, #1e293b)',
              border: '2px solid #facc15',
              padding: '18px',
              color: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
            }}
          >
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#fef08a' }}>✏️ בחר שם לבייס שלך</div>
            <input
              type="text"
              autoFocus
              maxLength={24}
              value={draftBaseName}
              onChange={(e) => setDraftBaseName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveBaseName();
              }}
              placeholder="לדוגמה: הבייס של איתי"
              style={{
                width: '100%',
                borderRadius: '12px',
                border: '1.5px solid #38bdf8',
                background: 'rgba(15, 23, 42, 0.9)',
                color: '#ffffff',
                padding: '10px 12px',
                fontSize: '0.95rem',
                fontWeight: 800,
                outline: 'none',
              }}
            />
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setIsEditingName(false)}
                style={{
                  border: '1px solid rgba(255,255,255,0.25)',
                  borderRadius: '12px',
                  padding: '8px 14px',
                  background: 'transparent',
                  color: '#cbd5e1',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ביטול
              </button>
              <button
                type="button"
                onClick={handleSaveBaseName}
                style={{
                  border: 'none',
                  borderRadius: '12px',
                  padding: '8px 16px',
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  color: '#ffffff',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                ✅ שמור שם
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4-Tap Dramatic Mystery Egg Cracking Ceremony directly inside the 3D Base! */}
      {hatchingEgg && (
        <div
          onClick={handleTap3DEggHatch}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 55,
            background: 'radial-gradient(circle, rgba(30,27,75,0.92), rgba(2,6,23,0.96))',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '12px',
            cursor: 'pointer',
            padding: '20px',
          }}
        >
          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#fde047' }}>
            ❓ ביצת הפתעה! הקש עוד {4 - hatchTaps} פעמים כדי לפתוח!
          </div>
          <div
            style={{
              fontSize: '5.5rem',
              transform: `scale(${1 + hatchTaps * 0.14}) rotate(${hatchTaps % 2 === 0 ? -8 : 8}deg)`,
              transition: 'transform 0.16s ease',
              filter: `drop-shadow(0 0 28px ${hatchingEgg.borderColor})`,
            }}
          >
            {hatchingEgg.emoji}
          </div>
          <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#ffffff' }}>{hatchingEgg.name}</div>
          <div style={{ display: 'flex', gap: '8px' }}>
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                style={{
                  width: '14px',
                  height: '14px',
                  borderRadius: '50%',
                  background: idx < hatchTaps ? '#facc15' : 'rgba(255,255,255,0.22)',
                  border: '1.5px solid #fde047',
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Hatched Mystery Pet Reveal -> Transfer directly into Hero's Hands inside the 3D Base! */}
      {hatchedReveal && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 55,
            background: 'rgba(2, 6, 23, 0.88)',
            backdropFilter: 'blur(10px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '370px',
              borderRadius: '26px',
              background: 'linear-gradient(155deg, #0f172a, #1e1b4b)',
              border: `2.5px solid ${hatchedReveal.pet.auraColor}`,
              boxShadow: `0 0 40px ${hatchedReveal.pet.auraColor}66`,
              padding: '20px',
              color: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: '8px',
            }}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 900, color: ADVENTURE_RARITY_META[hatchedReveal.pet.rarity].color }}>
              🎉 בקע מהביצה! • {ADVENTURE_RARITY_META[hatchedReveal.pet.rarity].label}
            </div>
            <div style={{ fontSize: '3.6rem', lineHeight: 1 }}>{hatchedReveal.pet.emoji}</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 900 }}>
              {hatchedReveal.pet.name} • {hatchedReveal.pet.englishName}
            </div>
            <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#7dd3fc' }}>
              {hatchedReveal.pet.superpowerName} — {hatchedReveal.pet.superpowerDesc}
            </div>
            <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#fde047' }}>
              📚 שווי לימודי: {hatchedReveal.pet.studyValueCoins.toLocaleString('he-IL')} 🪙
              {hatchedReveal.isDuplicate && ` • החזר כפילות +${hatchedReveal.duplicateRefundCoins} 🪙`}
            </div>
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px', width: '100%' }}>
              <button
                type="button"
                onClick={() => {
                  playUiTapSound();
                  setCarriedPetId(hatchedReveal.pet.id);
                  setHatchedReveal(null);
                  showToast(`🙌 הרמת את ${hatchedReveal.pet.name}! לך לתחנה בבייס (קומה 1 או 2) כדי להניח!`);
                }}
                style={{
                  flex: 1,
                  border: 'none',
                  borderRadius: '14px',
                  padding: '10px 12px',
                  background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                🙌 הרם לבייס שלי!
              </button>
              <button
                type="button"
                onClick={() => {
                  playUiTapSound();
                  onEquipPet(hatchedReveal.pet.id);
                  setHatchedReveal(null);
                  showToast(`⭐ ${hatchedReveal.pet.name} יוצא איתך עכשיו למשימות בחוץ!`);
                }}
                style={{
                  flex: 1,
                  border: 'none',
                  borderRadius: '14px',
                  padding: '10px 12px',
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                ⭐ הוצא למשימה
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 1-on-1 Live Pet & Mutation Trading Modal right inside the 3D Base! */}
      {showTradeModal && (
        <CalendarKidsPetTradeModal
          myUid={`base_${baseName}_${ownedPetIds.length}`}
          myName={baseName}
          ownedPetIds={ownedPetIds}
          onTradeCompleted={({ gavePetId, receivedPetId }) => {
            const nextOwned = Array.from(
              new Set([...ownedPetIds.filter((id) => id !== gavePetId), receivedPetId])
            );
            onHatchComplete?.({
              nextCoins: coins,
              nextOwnedPetIds: nextOwned,
              nextEquippedPetId: equippedPetId === gavePetId ? receivedPetId : equippedPetId || receivedPetId,
              petName: getCompanionPetById(receivedPetId)?.name || 'חיה חדשה',
            });
            setEvolutionState(loadLocalPetEvolutionState());
          }}
          onClose={() => setShowTradeModal(false)}
        />
      )}
    </div>
  );
};
