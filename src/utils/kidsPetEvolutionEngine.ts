'use client';

import * as THREE from 'three';
import type { AdventureItemRarity } from './kidsAdventureEngine';

export type PetGrowthStage = 'baby' | 'teen' | 'adult';

export type PetMutationId =
  | 'mut_inferno_crown'
  | 'mut_sky_hover'
  | 'mut_bolt_arrow'
  | 'mut_diamond_titan'
  | 'mut_twin_hydra'
  | 'mut_prism_god';

export interface PetGrowthRecord {
  treatsFed: number;
  stage: PetGrowthStage;
}

export interface PetMutationRecord {
  mutationId: PetMutationId;
  /** Exact rarity % stamped by the Central Mutation Machine at creation time */
  stampedRarityPercent: number;
  createdAtMs: number;
}

export interface PetMutationDef {
  id: PetMutationId;
  /** Fixed canonical name shared by every identical mutation (enables fair trading!) */
  name: string;
  rarity: AdventureItemRarity;
  baseWeightPercent: number;
  colorHex: string;
  colorInt: number;
  extraPowerBadge: string;
  extraPowerDesc: string;
  extraSpeedBonus: number;
  extraCoinBonus: number;
  extraAutoAttackDamage: number;
  grantsHover: boolean;
  grantsShield: boolean;
  grantsMagnet: boolean;
  valueMultiplier: number;
}

export const PET_GROWTH_THRESHOLDS = {
  teen: 5,
  adult: 12,
} as const;

export const PET_GROWTH_META: Record<
  PetGrowthStage,
  { label: string; emoji: string; scale3d: number; powerMult: number; nextTreats: number | null }
> = {
  baby: { label: 'גור', emoji: '🐣', scale3d: 0.76, powerMult: 1.0, nextTreats: PET_GROWTH_THRESHOLDS.teen },
  teen: { label: 'צעיר', emoji: '🌟', scale3d: 1.0, powerMult: 1.15, nextTreats: PET_GROWTH_THRESHOLDS.adult },
  adult: { label: 'בוגר', emoji: '👑', scale3d: 1.26, powerMult: 1.3, nextTreats: null },
};

export function computePetGrowthStage(treatsFed: number): PetGrowthStage {
  if (treatsFed >= PET_GROWTH_THRESHOLDS.adult) return 'adult';
  if (treatsFed >= PET_GROWTH_THRESHOLDS.teen) return 'teen';
  return 'baby';
}

/**
 * Progressive continuous 3D scale so EVERY SINGLE FEED visibly grows the pet right before the kid's eyes!
 * (0 treats = 0.72 cute baby -> 5 treats = 1.00 Teen -> 12 treats = 1.38 Big Royal Adult + Golden Crown!)
 */
export function computePet3DScale(treatsFed: number): number {
  const clamped = Math.max(0, Math.min(PET_GROWTH_THRESHOLDS.adult, treatsFed));
  return Number((0.72 + clamped * 0.055).toFixed(3));
}

export const PET_MUTATION_CATALOG: PetMutationDef[] = [
  {
    id: 'mut_inferno_crown',
    name: '🔥 מוטציית להבת־האש',
    rarity: 'rare',
    baseWeightPercent: 28,
    colorHex: '#fb923c',
    colorInt: 0xfb923c,
    extraPowerBadge: '🔥 יורה אש אוטומטי',
    extraPowerDesc: 'כתר להבות 3D + ירי כדורי אש אוטומטיים על מפלצות',
    extraSpeedBonus: 0.05,
    extraCoinBonus: 0.1,
    extraAutoAttackDamage: 2,
    grantsHover: false,
    grantsShield: false,
    grantsMagnet: false,
    valueMultiplier: 2.0,
  },
  {
    id: 'mut_sky_hover',
    name: '🛸 מוטציית ריחוף קוסמי',
    rarity: 'epic',
    baseWeightPercent: 24,
    colorHex: '#22d3ee',
    colorInt: 0x22d3ee,
    extraPowerBadge: '🛸 מרחף + מגנט אוצרות',
    extraPowerDesc: 'מרחף באוויר על טבעת אנטי־כבידה ושואב תיבות מרחוק',
    extraSpeedBonus: 0.12,
    extraCoinBonus: 0.15,
    extraAutoAttackDamage: 1,
    grantsHover: true,
    grantsShield: false,
    grantsMagnet: true,
    valueMultiplier: 2.6,
  },
  {
    id: 'mut_bolt_arrow',
    name: '⚡ מוטציית מהירות־חץ',
    rarity: 'epic',
    baseWeightPercent: 22,
    colorHex: '#facc15',
    colorInt: 0xfacc15,
    extraPowerBadge: '⚡ מהירות־חץ +25%',
    extraPowerDesc: 'ניצוצות ברק 3D + תוספת 25% מהירות ריצה קבועה',
    extraSpeedBonus: 0.25,
    extraCoinBonus: 0.12,
    extraAutoAttackDamage: 1,
    grantsHover: false,
    grantsShield: false,
    grantsMagnet: false,
    valueMultiplier: 2.8,
  },
  {
    id: 'mut_diamond_titan',
    name: '💎 מוטציית טיטאן היהלום',
    rarity: 'legendary',
    baseWeightPercent: 14,
    colorHex: '#60a5fa',
    colorInt: 0x60a5fa,
    extraPowerBadge: '💎 שריון יהלום + מגן',
    extraPowerDesc: 'מעטפת יהלום זוהרת + שכבת מגן אוטומטית נוספת',
    extraSpeedBonus: 0.1,
    extraCoinBonus: 0.22,
    extraAutoAttackDamage: 2,
    grantsHover: false,
    grantsShield: true,
    grantsMagnet: false,
    valueMultiplier: 3.8,
  },
  {
    id: 'mut_twin_hydra',
    name: '🐉🐉 מוטציית דו־ראשית מיתית',
    rarity: 'mythic',
    baseWeightPercent: 8.5,
    colorHex: '#e879f9',
    colorInt: 0xe879f9,
    extraPowerBadge: '🐉🐉 שני ראשים • מתקפה כפולה',
    extraPowerDesc: 'ראש אנרגיה תאום מרחף לצד החיה ומכפיל נזק לבוסים!',
    extraSpeedBonus: 0.18,
    extraCoinBonus: 0.3,
    extraAutoAttackDamage: 4,
    grantsHover: true,
    grantsShield: false,
    grantsMagnet: false,
    valueMultiplier: 5.5,
  },
  {
    id: 'mut_prism_god',
    name: '🌈 מוטציית קשת האינסוף',
    rarity: 'secret',
    baseWeightPercent: 3.5,
    colorHex: '#f472b6',
    colorInt: 0xf472b6,
    extraPowerBadge: '🌈 קשת סודית • הכל משולב!',
    extraPowerDesc: 'הילת קשת הולוגרמה + ריחוף + מגן + מגנט +40% מטבעות!',
    extraSpeedBonus: 0.28,
    extraCoinBonus: 0.4,
    extraAutoAttackDamage: 5,
    grantsHover: true,
    grantsShield: true,
    grantsMagnet: true,
    valueMultiplier: 9.0,
  },
];

export function getPetMutationById(id: PetMutationId | null | undefined): PetMutationDef | null {
  if (!id) return null;
  return PET_MUTATION_CATALOG.find((m) => m.id === id) || null;
}

/**
 * Central Mutation Machine Dynamic Odds Calculator:
 * Scales scarcity transparently based on active player population AND how many pets (1-3)
 * are combined in the chamber, ensuring Secret/Mythic mutations stay genuinely rare!
 */
export function computeDynamicMutationOdds(
  activePlayerCount: number,
  combinedPetsCount: number
): Array<{ mutation: PetMutationDef; percent: number }> {
  const safePlayers = Math.max(10, activePlayerCount);
  // Larger player populations tighten ultra-rare scarcity slightly so rarities stay prestigious
  const scarcityFactor = Math.max(0.55, Math.min(1.15, 1.05 - Math.log10(safePlayers) * 0.12));
  // Feeding 2 or 3 pets into the chamber boosts chances for Legendary / Mythic / Secret!
  const fusionBoost = combinedPetsCount >= 3 ? 1.85 : combinedPetsCount === 2 ? 1.35 : 1.0;

  const rawWeights = PET_MUTATION_CATALOG.map((m) => {
    const isHighTier = m.rarity === 'legendary' || m.rarity === 'mythic' || m.rarity === 'secret';
    const w = isHighTier ? m.baseWeightPercent * scarcityFactor * fusionBoost : m.baseWeightPercent;
    return { mutation: m, weight: Math.max(0.5, w) };
  });
  const total = rawWeights.reduce((acc, x) => acc + x.weight, 0);
  return rawWeights.map((x) => ({
    mutation: x.mutation,
    percent: Number(((x.weight / total) * 100).toFixed(1)),
  }));
}

export function rollCentralMutation(
  activePlayerCount: number,
  combinedPetsCount: number
): { mutation: PetMutationDef; stampedRarityPercent: number } {
  const odds = computeDynamicMutationOdds(activePlayerCount, combinedPetsCount);
  const roll = Math.random() * 100;
  let acc = 0;
  for (const entry of odds) {
    acc += entry.percent;
    if (roll <= acc) {
      return { mutation: entry.mutation, stampedRarityPercent: entry.percent };
    }
  }
  const fallback = odds[0];
  return { mutation: fallback.mutation, stampedRarityPercent: fallback.percent };
}

export function attach3DAdultCrown(petGroup: THREE.Group): void {
  const crownGroup = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.85,
  });
  const baseBand = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.14, 14), goldMat);
  crownGroup.add(baseBand);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 5), goldMat);
    tip.position.set(Math.cos(a) * 0.24, 0.17, Math.sin(a) * 0.24);
    crownGroup.add(tip);
  }
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.09, 0),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  gem.position.set(0, 0.04, 0.31);
  crownGroup.add(gem);
  crownGroup.position.set(0, 1.52, 0);
  petGroup.add(crownGroup);
}

/**
 * Shared 3D Mutation Visual Attachment (DRY Single Source of Truth — used inside BOTH the 3D Pet Base
 * AND the 3D Adventure Battlefield so mutations look identical & unforgettable everywhere!).
 */
export function attach3DMutationVisuals(petGroup: THREE.Group, mutationId: PetMutationId | null | undefined): void {
  const mut = getPetMutationById(mutationId);
  if (!mut) return;

  // 1. Radiant Outer Aura Ring
  const auraRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.075, 8, 24),
    new THREE.MeshBasicMaterial({ color: mut.colorInt, transparent: true, opacity: 0.85 })
  );
  auraRing.rotation.x = Math.PI / 2;
  auraRing.position.y = 0.14;
  petGroup.add(auraRing);

  if (mut.id === 'mut_inferno_crown') {
    // 3D Floating Flame Crown above head
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.44, 6),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xf97316 : 0xfacc15 })
      );
      flame.position.set(Math.cos(a) * 0.42, 1.65, Math.sin(a) * 0.42);
      petGroup.add(flame);
    }
  } else if (mut.id === 'mut_sky_hover') {
    // Anti-gravity Glowing Saucer Disc beneath the pet
    const saucer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.95, 0.16, 20),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.72 })
    );
    saucer.position.y = -0.18;
    petGroup.add(saucer);
  } else if (mut.id === 'mut_bolt_arrow') {
    // Twin Golden Electric Spikes on sides
    [-0.78, 0.78].forEach((sx) => {
      const bolt = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      bolt.scale.set(0.7, 1.7, 0.7);
      bolt.position.set(sx, 0.95, 0);
      petGroup.add(bolt);
    });
  } else if (mut.id === 'mut_diamond_titan') {
    // Translucent Diamond Crystal Prism Shell
    const prism = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.18, 0),
      new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.28, wireframe: true })
    );
    prism.position.y = 0.85;
    petGroup.add(prism);
  } else if (mut.id === 'mut_twin_hydra') {
    // Imaginative Second Glowing Cosmic Energy Head floating beside the pet!
    const twinHead = new THREE.Group();
    const hCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 16, 14),
      new THREE.MeshStandardMaterial({
        color: 0xe879f9,
        emissive: 0xc026d3,
        emissiveIntensity: 0.65,
        roughness: 0.2,
      })
    );
    twinHead.add(hCore);
    [-0.14, 0.14].forEach((ex) => {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      eye.position.set(ex, 0.08, 0.31);
      twinHead.add(eye);
    });
    twinHead.position.set(0.72, 1.25, 0.22);
    petGroup.add(twinHead);
  } else if (mut.id === 'mut_prism_god') {
    // Rainbow Double Cosmic Halo + Floating Prism Crystals
    const halo1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.08, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xf472b6 })
    );
    halo1.rotation.x = Math.PI / 2;
    halo1.position.y = 1.75;
    petGroup.add(halo1);
    const halo2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.06, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    halo2.rotation.x = Math.PI / 3;
    halo2.position.y = 1.05;
    petGroup.add(halo2);
  }
}

// Local Instant Persistence Layer for Treats, Pet Growth, Mutations & Friends
const EVOLUTION_STORAGE_KEY = 'smartshare_pet_evolution_v1';
const FRIENDS_STORAGE_KEY = 'smartshare_kids_friends_v1';

export interface LocalPetEvolutionState {
  petFoodTreats: number;
  growthByPetId: Record<string, PetGrowthRecord>;
  mutationsByPetId: Record<string, PetMutationRecord>;
}

export function loadLocalPetEvolutionState(): LocalPetEvolutionState {
  const fallback: LocalPetEvolutionState = {
    petFoodTreats: 6, // Friendly starter pack of 6 Study Treats so kids can feed right away!
    growthByPetId: {},
    mutationsByPetId: {},
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(EVOLUTION_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LocalPetEvolutionState>;
    return {
      petFoodTreats: typeof parsed.petFoodTreats === 'number' ? Math.max(0, parsed.petFoodTreats) : 6,
      growthByPetId: parsed.growthByPetId || {},
      mutationsByPetId: parsed.mutationsByPetId || {},
    };
  } catch {
    return fallback;
  }
}

export function saveLocalPetEvolutionState(state: LocalPetEvolutionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EVOLUTION_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

export function grantStudyFoodTreats(amount: number): number {
  const cur = loadLocalPetEvolutionState();
  const nextTreats = cur.petFoodTreats + Math.max(1, Math.round(amount));
  saveLocalPetEvolutionState({ ...cur, petFoodTreats: nextTreats });
  return nextTreats;
}

export interface KidsFriendEntry {
  id: string;
  name: string;
  code: string;
  status: 'friend' | 'pending_incoming';
  allowBaseVisit: boolean;
  addedAtMs: number;
}

export function loadKidsFriends(): KidsFriendEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FRIENDS_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as KidsFriendEntry[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveKidsFriends(list: KidsFriendEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FRIENDS_STORAGE_KEY, JSON.stringify(list));
  } catch {}
}
