'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type AdventureAiPartner,
  type AdventureChest,
  type AdventureEnemy,
  type AdventureLandmark,
  type AdventureProjectile,
  type AdventureRescuePet,
  type AdventureStageDef,
  type AdventureVehicleId,
} from '@/utils/kidsAdventureEngine';
import { getArenaHeroById } from '@/utils/kidsArenaCatalog';
import {
  attach3DAdultCrown,
  attach3DMutationVisuals,
  computePet3DScale,
  computePetGrowthStage,
  getPetMutationById,
  loadLocalPetEvolutionState,
} from '@/utils/kidsPetEvolutionEngine';
import type { LiveAdventureRoom } from '@/services/kidsAdventureMultiplayerService';
import type { AdventureBuiltWall } from './AdventureWorld3DMinimap';
import {
  build3DMountainRange,
  build3DObbyStairsAndSlideMesh,
  build3DParachuteMesh,
  build3DParkedHeliMesh,
  build3DParkedJeepMesh,
  build3DTntCrateMesh,
  build3DUfoBeamDrone,
  buildCute3DPetMesh,
  buildMenacing3DEnemyMesh,
  buildRealistic3DChestMesh,
  getHero3DVisualSpec,
} from '@/utils/kidsAdventure3dMeshes';
import {
  loadGlbHeroInstance,
  pickGlbIdleClip,
  pickGlbRunClip,
  type LoadedGlbHeroInstance,
} from '@/utils/kidsGlbHeroLoader';

export interface AdventureFortressWall {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  destroyed: boolean;
}

export interface AdventureActiveTnt {
  id: string;
  x: number;
  y: number;
  detonateAt: number;
}

const SCALE = 20; // 1 Three.js unit = 20 world px -> 80 x 55 3D arena
const to3X = (wx: number) => (wx - WORLD_WIDTH / 2) / SCALE;
const to3Z = (wy: number) => (wy - WORLD_HEIGHT / 2) / SCALE;
const toWX = (x3: number) => Math.max(20, Math.min(WORLD_WIDTH - 20, x3 * SCALE + WORLD_WIDTH / 2));
const toWY = (z3: number) => Math.max(20, Math.min(WORLD_HEIGHT - 20, z3 * SCALE + WORLD_HEIGHT / 2));

export interface Adventure3DWorldRef {
  chests: AdventureChest[];
  enemies: AdventureEnemy[];
  landmarks: AdventureLandmark[];
  rescuePets: AdventureRescuePet[];
}

export interface Adventure3DPlayerRef {
  x: number;
  y: number;
  targetX: number | null;
  targetY: number | null;
  facing?: number;
}

export interface Adventure3DStateSnapshot {
  stageDef: AdventureStageDef;
  activeHeroId: string;
  activeVehicle: AdventureVehicleId;
  activePetDef?: { id: string; name: string; emoji: string; auraColor: string; superpowerType?: string } | null;
  shieldHitsLeft: number;
  superModeUntil: number;
  keysCollected: number;
  stageBossDefeated: boolean;
  aiPartnerEnabled: boolean;
  cameraZoomMode?: 'normal' | 'wide' | 'close';
  paused: boolean;
}

interface AdventureWorld3DRendererProps {
  stageNumber: number;
  playerRef: React.MutableRefObject<Adventure3DPlayerRef>;
  worldRef: React.MutableRefObject<Adventure3DWorldRef>;
  projectilesRef: React.MutableRefObject<AdventureProjectile[]>;
  aiPartnerRef: React.MutableRefObject<AdventureAiPartner>;
  liveRoomRef: React.MutableRefObject<LiveAdventureRoom | null>;
  myUid: string;
  stateRef: React.MutableRefObject<Adventure3DStateSnapshot>;
  aimStateRef?: React.MutableRefObject<{ active: boolean; angle: number }>;
  builtWallsRef?: React.MutableRefObject<AdventureBuiltWall[]>;
  fortressWallsRef?: React.MutableRefObject<AdventureFortressWall[]>;
  activeTntRef?: React.MutableRefObject<AdventureActiveTnt[]>;
  enemyProjectilesRef?: React.MutableRefObject<AdventureProjectile[]>;
  respawnBeamUntilRef?: React.MutableRefObject<number>;
  parkedVehiclesRef?: React.MutableRefObject<{ jeep: { x: number; y: number }; heli: { x: number; y: number } }>;
  jumpTriggerRef?: React.MutableRefObject<number>;
  ziplineProgressRef?: React.MutableRefObject<number | null>;
  dropInRef?: React.MutableRefObject<{ phase: 'choosing' | 'gliding' | 'landed'; progress: number }>;
  onTapWorld: (wx: number, wy: number, isDragMove?: boolean) => void;
  onSwipeUpJump?: () => void;
  onWebGlFallback?: () => void;
}

interface BiomeColors {
  sky: number;
  ground: number;
  grid: number;
  border: number;
  treeFoliage: number;
  rock: number;
  accent: number;
}

function getBiomeColors(stage: number): BiomeColors {
  const kind = ((Math.max(1, Math.floor(stage || 1)) - 1) % 6) + 1;
  if (kind === 2) {
    return { sky: 0xfde68a, ground: 0xd9a05b, grid: 0xc28640, border: 0x92400e, treeFoliage: 0x16a34a, rock: 0xb45309, accent: 0xf59e0b };
  }
  if (kind === 3) {
    return { sky: 0xbae6fd, ground: 0xcbe8f6, grid: 0x93c5fd, border: 0x0284c7, treeFoliage: 0x0e7490, rock: 0x64748b, accent: 0x38bdf8 };
  }
  if (kind === 4) {
    // Japan Dragon Island: Warm, High-Contrast Volcanic Stone (bright enough to clearly see Hero, Pets & Chests!)
    return { sky: 0x7c2d12, ground: 0x57534e, grid: 0x78716c, border: 0xf97316, treeFoliage: 0xdc2626, rock: 0x44403c, accent: 0xfb923c };
  }
  if (kind === 5) {
    return { sky: 0x1e1b4b, ground: 0x1e293b, grid: 0x334155, border: 0x38bdf8, treeFoliage: 0x8b5cf6, rock: 0x475569, accent: 0x22d3ee };
  }
  if (kind === 6) {
    // Stage 6+: Tropical Coral Islands & Turquoise Ocean World!
    return { sky: 0x38bdf8, ground: 0x0891b2, grid: 0x06b6d4, border: 0x0e7490, treeFoliage: 0x10b981, rock: 0xf472b6, accent: 0xfde047 };
  }
  // Stage 1: Lush Sunny Forest (Roblox / Brawl Stars flagship look!)
  return { sky: 0x38bdf8, ground: 0x2d8a4e, grid: 0x257441, border: 0x14532d, treeFoliage: 0x15803d, rock: 0x64748b, accent: 0x34d399 };
}

function hexToInt(hex: string | undefined, fallback: number): number {
  const clean = (hex || '').replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return parseInt(clean, 16);
  return fallback;
}

function buildRobloxHeroMesh(accentHex: number, bodyHex = 0x1e293b, armorHex = 0x1d4ed8) {
  const root = new THREE.Group();
  const matBody = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.45, metalness: 0.25 });
  const matArmor = new THREE.MeshStandardMaterial({ color: armorHex, roughness: 0.35, metalness: 0.45 });
  const matSkin = new THREE.MeshStandardMaterial({ color: 0xf6c9a0, roughness: 0.55 });
  const matGlow = new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.9 });

  const body = new THREE.Group();
  body.position.y = 1.05;
  root.add(body);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.85, 0.46), matArmor);
  body.add(torso);

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), matGlow);
  core.position.set(0, 0.08, 0.26);
  body.add(core);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.58), matSkin);
  head.position.y = 0.74;
  body.add(head);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.28, 0.64), matArmor);
  hood.position.y = 0.95;
  body.add(hood);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.1), matGlow);
  visor.position.set(0, 0.76, 0.28);
  body.add(visor);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.56, 0.26, 0);
  const laMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.72, 0.28), matBody);
  laMesh.position.y = -0.32;
  leftArm.add(laMesh);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.56, 0.26, 0);
  const raMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.72, 0.28), matBody);
  raMesh.position.y = -0.32;
  rightArm.add(raMesh);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.88, 0.04), matGlow);
  blade.position.set(0, -0.58, 0.52);
  blade.rotation.x = Math.PI / 2.2;
  rightArm.add(blade);
  body.add(rightArm);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.22, 0.6, 0);
  const llMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.6, 0.34), matBody);
  llMesh.position.y = -0.3;
  leftLeg.add(llMesh);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.22, 0.6, 0);
  const rlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.6, 0.34), matBody);
  rlMesh.position.y = -0.3;
  rightLeg.add(rlMesh);
  root.add(rightLeg);

  return { root, body, leftArm, rightArm, leftLeg, rightLeg };
}

function build3DLandmark(lm: AdventureLandmark, biome: BiomeColors, stageNum: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(to3X(lm.x), 0, to3Z(lm.y));
  const biomeKind = ((Math.max(1, stageNum) - 1) % 6) + 1; // 1=Amazon, 2=Egypt, 3=Iceland, 4=Japan Volcano, 5=Star City, 6=Coral Ocean Islands

  if (lm.kind === 'tree' || lm.kind === 'palm') {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.32, 1.5, 7),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 })
    );
    trunk.position.y = 0.75;
    g.add(trunk);

    const cone1 = new THREE.Mesh(
      new THREE.ConeGeometry(1.15, 1.8, 7),
      new THREE.MeshStandardMaterial({ color: biome.treeFoliage, roughness: 0.7 })
    );
    cone1.position.y = 2.05;
    g.add(cone1);

    const cone2 = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 1.4, 7),
      new THREE.MeshStandardMaterial({ color: biome.accent, roughness: 0.65 })
    );
    cone2.position.y = 3.0;
    g.add(cone2);
  } else if (lm.kind === 'bush') {
    // Brawl Stars fluffy 3D stealth bush!
    const matBush = new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      roughness: 0.75,
      transparent: true,
      opacity: 0.86,
    });
    const b1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), matBush);
    b1.position.set(0, 0.55, 0);
    g.add(b1);
    const b2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), matBush);
    b2.position.set(0.55, 0.42, 0.32);
    g.add(b2);
  } else if (lm.kind === 'rock') {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.05, 0),
      new THREE.MeshStandardMaterial({ color: biome.rock, roughness: 0.85, flatShading: true })
    );
    rock.scale.set(1.2, 0.78, 1.0);
    rock.position.y = 0.55;
    g.add(rock);
  } else if (lm.kind === 'house' || lm.kind === 'garage') {
    if (biomeKind === 2) {
      // Egypt: Golden 3D Sand Pyramid!
      const pyr = new THREE.Mesh(
        new THREE.ConeGeometry(2.35, 2.8, 4),
        new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.72, flatShading: true })
      );
      pyr.position.y = 1.4;
      pyr.rotation.y = Math.PI / 4;
      g.add(pyr);
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(0.55, 0.65, 4),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.6, metalness: 0.6 })
      );
      cap.position.y = 2.55;
      cap.rotation.y = Math.PI / 4;
      g.add(cap);
    } else if (biomeKind === 3) {
      // Iceland: White Snow Igloo with icy entrance tunnel!
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.75, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xf0f9ff, roughness: 0.55 })
      );
      g.add(dome);
      const tunnel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62, 0.68, 1.3, 10, 1, false, 0, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.45 })
      );
      tunnel.rotation.z = Math.PI / 2;
      tunnel.rotation.y = Math.PI / 2;
      tunnel.position.set(0, 0.02, 1.55);
      g.add(tunnel);
    } else if (biomeKind === 4) {
      // Japan Dragon Island: Red Multi-Tiered Pagoda!
      const baseWall = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.6, 2.2),
        new THREE.MeshStandardMaterial({ color: 0xfef2f2, roughness: 0.65 })
      );
      baseWall.position.y = 0.8;
      g.add(baseWall);
      const roof1 = new THREE.Mesh(
        new THREE.ConeGeometry(2.15, 0.85, 4),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 })
      );
      roof1.position.y = 1.95;
      roof1.rotation.y = Math.PI / 4;
      g.add(roof1);
      const topWall = new THREE.Mesh(
        new THREE.BoxGeometry(1.35, 1.0, 1.35),
        new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.55 })
      );
      topWall.position.y = 2.65;
      g.add(topWall);
      const roof2 = new THREE.Mesh(
        new THREE.ConeGeometry(1.55, 0.85, 4),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.25 })
      );
      roof2.position.y = 3.45;
      roof2.rotation.y = Math.PI / 4;
      g.add(roof2);
    } else if (biomeKind === 5) {
      // Star City: Glowing Sci-Fi Neon Cyber-Dome!
      const cyberBase = new THREE.Mesh(
        new THREE.CylinderGeometry(1.65, 1.85, 0.9, 12),
        new THREE.MeshStandardMaterial({ color: 0x1e1b4b, metalness: 0.7, roughness: 0.25 })
      );
      cyberBase.position.y = 0.45;
      g.add(cyberBase);
      const glassDome = new THREE.Mesh(
        new THREE.SphereGeometry(1.55, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.55, transparent: true, opacity: 0.82 })
      );
      glassDome.position.y = 0.85;
      g.add(glassDome);
      const neonRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.75, 0.1, 8, 24),
        new THREE.MeshStandardMaterial({ color: 0xe879f9, emissive: 0xd946ef, emissiveIntensity: 1.0 })
      );
      neonRing.rotation.x = Math.PI / 2;
      neonRing.position.y = 0.9;
      g.add(neonRing);
    } else if (biomeKind === 6) {
      // Coral Ocean Islands: Tropical Sandy Beach Hut + Pier!
      const sandIsland = new THREE.Mesh(
        new THREE.CylinderGeometry(2.4, 2.7, 0.25, 12),
        new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.85 })
      );
      sandIsland.position.y = 0.12;
      g.add(sandIsland);
      const hutWall = new THREE.Mesh(
        new THREE.CylinderGeometry(1.25, 1.35, 1.65, 10),
        new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.78 })
      );
      hutWall.position.y = 1.0;
      g.add(hutWall);
      const thatchRoof = new THREE.Mesh(
        new THREE.ConeGeometry(2.05, 1.35, 10),
        new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.85 })
      );
      thatchRoof.position.y = 2.4;
      g.add(thatchRoof);
    } else {
      // Amazon: Forest Cottage / Garage
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 1.9, 2.3),
        new THREE.MeshStandardMaterial({ color: lm.kind === 'garage' ? 0x3b82f6 : 0xf1f5f9, roughness: 0.6 })
      );
      wall.position.y = 0.95;
      g.add(wall);

      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.15, 1.35, 4),
        new THREE.MeshStandardMaterial({ color: lm.kind === 'garage' ? 0x1e3a8a : 0xdc2626, roughness: 0.5 })
      );
      roof.position.y = 2.55;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);

      const win = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.55, 0.1),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.8 })
      );
      win.position.set(0, 1.05, 1.16);
      g.add(win);
    }
  } else if (lm.kind === 'castle') {
    if (biomeKind === 2) {
      // Egypt: Great Pharaoh Pyramid!
      const greatPyr = new THREE.Mesh(
        new THREE.ConeGeometry(3.8, 4.6, 4),
        new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65, flatShading: true })
      );
      greatPyr.position.y = 2.3;
      greatPyr.rotation.y = Math.PI / 4;
      g.add(greatPyr);
      const goldTip = new THREE.Mesh(
        new THREE.ConeGeometry(0.95, 1.15, 4),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.9, metalness: 0.85 })
      );
      goldTip.position.y = 4.05;
      goldTip.rotation.y = Math.PI / 4;
      g.add(goldTip);
    } else if (biomeKind === 3) {
      // Iceland: Glowing Ice Crystal Fortress!
      const crystalMat = new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.18,
        metalness: 0.35,
      });
      const mainSpire = new THREE.Mesh(new THREE.ConeGeometry(1.5, 5.2, 6), crystalMat);
      mainSpire.position.y = 2.6;
      g.add(mainSpire);
      [-1.3, 1.3].forEach((ox) => {
        const sideSpire = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.4, 6), crystalMat);
        sideSpire.position.set(ox, 1.7, 0.35);
        g.add(sideSpire);
      });
    } else if (biomeKind === 4) {
      // Japan Dragon Island: Glowing Lava Volcano Cone!
      const volcano = new THREE.Mesh(
        new THREE.CylinderGeometry(1.25, 3.6, 4.6, 12),
        new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.9, flatShading: true })
      );
      volcano.position.y = 2.3;
      g.add(volcano);
      const lavaPool = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.1, 0.28, 12),
        new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.4 })
      );
      lavaPool.position.y = 4.55;
      g.add(lavaPool);
    } else if (biomeKind === 6) {
      // Coral Ocean Islands: Tall Red & White 3D Rescue Lighthouse!
      const rockIsland = new THREE.Mesh(
        new THREE.CylinderGeometry(2.9, 3.3, 0.45, 12),
        new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.8 })
      );
      rockIsland.position.y = 0.22;
      g.add(rockIsland);
      const lhBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 1.35, 4.4, 12),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 })
      );
      lhBase.position.y = 2.4;
      g.add(lhBase);
      const redStripe = new THREE.Mesh(
        new THREE.CylinderGeometry(1.06, 1.2, 1.3, 12),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 })
      );
      redStripe.position.y = 2.4;
      g.add(redStripe);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.72, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.6 })
      );
      beacon.position.y = 4.9;
      g.add(beacon);
    } else {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 2.8, 3.2),
        new THREE.MeshStandardMaterial({ color: biomeKind === 5 ? 0x1e1b4b : 0x475569, roughness: 0.7 })
      );
      base.position.y = 1.4;
      g.add(base);
      const tower = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.95, 4.2, 8),
        new THREE.MeshStandardMaterial({ color: biomeKind === 5 ? 0x312e81 : 0x334155, roughness: 0.65 })
      );
      tower.position.set(0, 2.1, 0);
      g.add(tower);
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(1.15, 1.7, 8),
        new THREE.MeshStandardMaterial({
          color: biomeKind === 5 ? 0x38bdf8 : 0x7c3aed,
          emissive: biomeKind === 5 ? 0x0284c7 : 0x4c1d95,
          emissiveIntensity: 0.55,
        })
      );
      spire.position.set(0, 4.9, 0);
      g.add(spire);
    }
  }
  return g;
}

/**
 * Real 60FPS WebGL Three.js 3D Adventure World Renderer (Rules 6, 8, 13).
 * Dynamically imported ONLY when playing Adventure World (0KB impact on rest of SmartShare).
 * Decoupled from game simulation so 100% of multiplayer, quizzes, saves, and AI work seamlessly in 3D!
 */
export const AdventureWorld3DRenderer: React.FC<AdventureWorld3DRendererProps> = ({
  stageNumber,
  playerRef,
  worldRef,
  projectilesRef,
  aiPartnerRef,
  liveRoomRef,
  myUid,
  stateRef,
  aimStateRef,
  builtWallsRef,
  fortressWallsRef,
  activeTntRef,
  enemyProjectilesRef,
  respawnBeamUntilRef,
  parkedVehiclesRef,
  jumpTriggerRef,
  ziplineProgressRef,
  dropInRef,
  onTapWorld,
  onSwipeUpJump,
  onWebGlFallback,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onTapRef = useRef(onTapWorld);
  onTapRef.current = onTapWorld;
  const onSwipeJumpRef = useRef(onSwipeUpJump);
  onSwipeJumpRef.current = onSwipeUpJump;
  const onFallbackRef = useRef(onWebGlFallback);
  onFallbackRef.current = onWebGlFallback;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const biome = getBiomeColors(stageNumber);
    const isWaterBiome = ((Math.max(1, Math.floor(stageNumber || 1)) - 1) % 6) === 5;
    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(320, container.clientHeight || window.innerHeight);

    const scene = new THREE.Scene();
    const biomeSkyColor = new THREE.Color(biome.sky);
    const brightSkyBlue = new THREE.Color(0x38bdf8);
    const normalFog = new THREE.Fog(biome.sky, 48, 130);
    scene.background = brightSkyBlue.clone();
    scene.fog = null;

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 240);
    const initHx = to3X(playerRef.current.x);
    const initHz = to3Z(playerRef.current.y);
    camera.position.set(initHx, 72, initHz + 26);
    camera.lookAt(0, 0, 0);

    // Vast Sparkling Blue Ocean surrounding the entire Island/Continent (visible from high in the sky like Fortnite!)
    const oceanMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.25 })
    );
    oceanMesh.rotation.x = -Math.PI / 2;
    oceanMesh.position.y = -0.35;
    scene.add(oceanMesh);

    // Glowing Ground Landing Crosshair Ring projected below Hero during Fortnite Sky-Dive!
    const landingCrosshair = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.55, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    landingCrosshair.rotation.x = -Math.PI / 2;
    landingCrosshair.position.y = 0.16;
    landingCrosshair.visible = false;
    scene.add(landingCrosshair);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      onFallbackRef.current?.();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Lighting
    const hemi = new THREE.HemisphereLight(0xffffff, biome.ground, 1.05);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfffbeb, 1.25);
    sun.position.set(18, 34, 22);
    scene.add(sun);

    // Procedural High-Craft 256x256 Ground Texture per Country Biome (zero download size, crisp 60FPS on mobile!)
    const groundTexCanvas = document.createElement('canvas');
    groundTexCanvas.width = 256;
    groundTexCanvas.height = 256;
    const gCtx = groundTexCanvas.getContext('2d');
    if (gCtx) {
      const hexBase = `#${biome.ground.toString(16).padStart(6, '0')}`;
      const hexAlt = `#${biome.grid.toString(16).padStart(6, '0')}`;
      const hexAcc = `#${biome.accent.toString(16).padStart(6, '0')}`;
      gCtx.fillStyle = hexBase;
      gCtx.fillRect(0, 0, 256, 256);
      // Subtle stylized Roblox terrain checkerboard + micro-details
      gCtx.fillStyle = hexAlt;
      gCtx.globalAlpha = 0.28;
      gCtx.fillRect(0, 0, 128, 128);
      gCtx.fillRect(128, 128, 128, 128);
      gCtx.globalAlpha = 0.35;
      for (let i = 0; i < 24; i++) {
        const px = ((i * 73) % 240) + 8;
        const py = ((i * 131) % 240) + 8;
        gCtx.fillStyle = i % 3 === 0 ? hexAcc : hexAlt;
        gCtx.beginPath();
        gCtx.arc(px, py, i % 4 === 0 ? 5 : 3, 0, Math.PI * 2);
        gCtx.fill();
      }
      gCtx.globalAlpha = 1;
    }
    const groundTex = new THREE.CanvasTexture(groundTexCanvas);
    groundTex.colorSpace = THREE.SRGBColorSpace;
    groundTex.wrapS = THREE.RepeatWrapping;
    groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.repeat.set(22, 22);

    // Ground Arena + Extended Horizon Skirt + Clean 3D Perimeter Border (zero grid-in-sky!)
    const arenaW = WORLD_WIDTH / SCALE;
    const arenaH = WORLD_HEIGHT / SCALE;
    const groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(arenaW + 90, arenaH + 90),
      new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.85, metalness: 0.05 })
    );
    groundMesh.rotation.x = -Math.PI / 2;
    scene.add(groundMesh);

    // 3D Glowing Arena Border Walls matching exact playable bounds (80 x 55)
    const borderMat = new THREE.MeshStandardMaterial({
      color: biome.border,
      emissive: biome.accent,
      emissiveIntensity: 0.18,
      roughness: 0.6,
    });
    const wallTop = new THREE.Mesh(new THREE.BoxGeometry(arenaW + 1, 1.1, 0.7), borderMat);
    wallTop.position.set(0, 0.55, -arenaH / 2);
    scene.add(wallTop);
    const wallBot = new THREE.Mesh(new THREE.BoxGeometry(arenaW + 1, 1.1, 0.7), borderMat);
    wallBot.position.set(0, 0.55, arenaH / 2);
    scene.add(wallBot);
    const wallLeft = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, arenaH + 1), borderMat);
    wallLeft.position.set(-arenaW / 2, 0.55, 0);
    scene.add(wallLeft);
    const wallRight = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, arenaH + 1), borderMat);
    wallRight.position.set(arenaW / 2, 0.55, 0);
    scene.add(wallRight);

    // Rich 3D Cross-Roads + Golden Dashed Center Lines
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
    const roadH = new THREE.Mesh(new THREE.PlaneGeometry(arenaW, 3.6), roadMat);
    roadH.rotation.x = -Math.PI / 2;
    roadH.position.y = 0.03;
    scene.add(roadH);

    const roadV = new THREE.Mesh(new THREE.PlaneGeometry(3.2, arenaH), roadMat);
    roadV.rotation.x = -Math.PI / 2;
    roadV.position.set(-10, 0.03, 0);
    scene.add(roadV);

    const dashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    for (let dx = -arenaW / 2 + 3; dx < arenaW / 2 - 2; dx += 5) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.22), dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(dx, 0.045, 0);
      scene.add(dash);
    }

    // Exact 1:1 Physics-Synced Realistic Flowing 3D River (x=775..845, y=560..1100) + Rocky Banks + Waterfall + Wooden Bridge!
    const riverX = to3X(810);
    const riverLenZ = (WORLD_HEIGHT - 560) / SCALE;
    const riverCenterZ = to3Z(560 + (WORLD_HEIGHT - 560) / 2);
    const riverStartZ = to3Z(560);
    const riverMat = new THREE.MeshStandardMaterial({
      color: stageNumber === 4 ? 0xf97316 : 0x0284c7,
      emissive: stageNumber === 4 ? 0xea580c : 0x0369a1,
      emissiveIntensity: stageNumber === 4 ? 0.65 : 0.3,
      roughness: 0.15,
    });
    const riverMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.6, riverLenZ), riverMat);
    riverMesh.rotation.x = -Math.PI / 2;
    riverMesh.position.set(riverX, 0.035, riverCenterZ);
    scene.add(riverMesh);

    // Rocky Riverbanks + Waterfall Cliff at the northern head of the river!
    const bankMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85, flatShading: true });
    for (let bz = riverStartZ + 1; bz < riverStartZ + riverLenZ - 1; bz += 3.2) {
      if (Math.abs(bz - to3Z(785)) < 2.8) continue; // leave bridge clear
      const rockL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), bankMat);
      rockL.position.set(riverX - 1.95, 0.2, bz);
      const rockR = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), bankMat);
      rockR.position.set(riverX + 1.95, 0.2, bz + 1.1);
      scene.add(rockL, rockR);
    }

    // 3D Waterfall Cliff + Cascading White Foam at river source (y=560)
    const cliff = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.2, 2.2), bankMat);
    cliff.position.set(riverX, 1.6, riverStartZ - 1.1);
    scene.add(cliff);
    const waterfallSheet = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 3.1),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.82, side: THREE.DoubleSide })
    );
    waterfallSheet.position.set(riverX, 1.55, riverStartZ + 0.05);
    scene.add(waterfallSheet);

    const splashFoam = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 1.5, 16),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    splashFoam.rotation.x = -Math.PI / 2;
    splashFoam.position.set(riverX, 0.07, riverStartZ + 0.6);
    scene.add(splashFoam);

    // Animated Flowing White Water-Ripple Bars moving downstream at 60FPS!
    const riverRipples: THREE.Mesh[] = [];
    const rippleMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.58, side: THREE.DoubleSide });
    for (let r = 0; r < 9; r++) {
      const rp = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.32), rippleMat);
      rp.rotation.x = -Math.PI / 2;
      rp.position.set(riverX + (r % 2 === 0 ? -0.45 : 0.45), 0.06, riverStartZ + 1.5 + r * (riverLenZ / 9));
      scene.add(rp);
      riverRipples.push(rp);
    }

    // Scenic Snow-Capped 3D Mountain Range framing the valley horizon!
    scene.add(build3DMountainRange(arenaW, arenaH, biome.rock));

    // Parked 3D Vehicles directly on the Map (Red Sports Jeep + 3D Helicopter on Helipad!)
    const parkedJeep = build3DParkedJeepMesh();
    parkedJeep.position.set(to3X(380), 0, to3Z(510));
    parkedJeep.rotation.y = Math.PI / 2;
    scene.add(parkedJeep);

    const parkedHeli = build3DParkedHeliMesh();
    parkedHeli.group.position.set(to3X(640), 0, to3Z(620));
    scene.add(parkedHeli.group);

    // Fortnite-style Rescue UFO Tractor Beam Drone
    const ufoDrone = build3DUfoBeamDrone();
    scene.add(ufoDrone);

    // Roblox Obby 3D Rainbow Climbing Stairs + Sky Platform + Neon Slide + Secret World Portal!
    const obbyTower = build3DObbyStairsAndSlideMesh();
    obbyTower.group.position.set(to3X(240), 0, to3Z(250));
    scene.add(obbyTower.group);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.78 });
    const bridgeZ = to3Z(785);
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.22, 4.6), woodMat);
    bridgeDeck.position.set(riverX, 0.14, bridgeZ);
    scene.add(bridgeDeck);
    const rail1 = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.55, 0.22), woodMat);
    rail1.position.set(riverX, 0.48, bridgeZ - 2.2);
    scene.add(rail1);
    const rail2 = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.55, 0.22), woodMat);
    rail2.position.set(riverX, 0.48, bridgeZ + 2.2);
    scene.add(rail2);

    // Dense Vibrant 3D Scenery (Flowers, Crates, Glowing Street Lamps, Drifting Clouds — zero empty voids!)
    const flowerColors = [0xf472b6, 0xfacc15, 0x38bdf8, 0xc084fc, 0xfb7185];
    const flowerGeo = new THREE.DodecahedronGeometry(0.22, 0);
    for (let i = 0; i < 42; i++) {
      const fx = ((i * 19.7) % (arenaW - 8)) - (arenaW / 2 - 4);
      const fz = ((i * 13.3) % (arenaH - 8)) - (arenaH / 2 - 4);
      if (Math.abs(fx - riverX) < 3.2 || Math.abs(fz) < 2.6) continue;
      const fl = new THREE.Mesh(
        flowerGeo,
        new THREE.MeshStandardMaterial({ color: flowerColors[i % flowerColors.length], roughness: 0.6 })
      );
      fl.position.set(fx, 0.18, fz);
      scene.add(fl);
    }

    const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6 });
    const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let lx = -arenaW / 2 + 8; lx < arenaW / 2 - 6; lx += 14) {
      if (Math.abs(lx - riverX) < 4) continue;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 2.6, 6), lampPoleMat);
      pole.position.set(lx, 1.3, -2.4);
      scene.add(pole);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), lampBulbMat);
      bulb.position.set(lx, 2.7, -2.4);
      scene.add(bulb);
    }

    const crateGeo = new THREE.BoxGeometry(0.95, 0.95, 0.95);
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 });
    for (let ci = 0; ci < 14; ci++) {
      const cx = ((ci * 23.1 + 7) % (arenaW - 10)) - (arenaW / 2 - 5);
      const cz = ((ci * 17.7 + 5) % (arenaH - 10)) - (arenaH / 2 - 5);
      if (Math.abs(cx - riverX) < 3.5 || Math.abs(cz) < 3) continue;
      const cr = new THREE.Mesh(crateGeo, crateMat);
      cr.position.set(cx, 0.48, cz);
      cr.rotation.y = (ci * 0.7) % Math.PI;
      scene.add(cr);
    }

    // Soft Drifting White 3D Clouds overhead + High-Altitude Sky-Dive Cloud Layer (for plunging through clouds like Fortnite!)
    const cloudMeshes: THREE.Group[] = [];
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.68 });
    for (let cl = 0; cl < 14; cl++) {
      const cg = new THREE.Group();
      const big = cl >= 6;
      const r = big ? 3.2 : 1.8;
      const c1 = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 8), cloudMat);
      const c2 = new THREE.Mesh(new THREE.SphereGeometry(r * 0.72, 8, 8), cloudMat);
      c2.position.set(r * 0.8, -0.2, 0.2);
      const c3 = new THREE.Mesh(new THREE.SphereGeometry(r * 0.68, 8, 8), cloudMat);
      c3.position.set(-r * 0.75, -0.2, -0.2);
      cg.add(c1, c2, c3);
      cg.position.set(
        -34 + (cl % 7) * 11,
        big ? 32 + (cl % 3) * 8 : 14.5,
        -22 + (cl % 4) * 14
      );
      scene.add(cg);
      cloudMeshes.push(cg);
    }

    // Build Static 3D Landmarks (Country-Specific: Pyramids in Egypt, Igloos/Crystals in Iceland, Pagodas/Volcanoes in Japan!)
    const landmarksGroup = new THREE.Group();
    for (const lm of worldRef.current.landmarks) {
      landmarksGroup.add(build3DLandmark(lm, biome, stageNumber));
    }
    scene.add(landmarksGroup);

    // Real 3D Rotating Planet Earth Globe shown from Orbit during the Choosing Drop-In Phase!
    const earthGlobe = new THREE.Group();
    earthGlobe.position.set(0, 52, 0);
    const earthOcean = new THREE.Mesh(
      new THREE.SphereGeometry(10.5, 28, 22),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.15 })
    );
    earthGlobe.add(earthOcean);
    const contMatGreen = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.7 });
    const contMatGold = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.75 });
    const contMatIce = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    [
      { pos: [4.2, 3.2, 8.6], r: 3.4, mat: contMatGreen },
      { pos: [-5.5, 2.2, 7.8], r: 3.8, mat: contMatGold },
      { pos: [1.5, -4.5, 8.4], r: 3.1, mat: contMatGreen },
      { pos: [0, 9.2, 2.5], r: 3.6, mat: contMatIce },
      { pos: [-4.0, -3.5, -8.2], r: 3.6, mat: contMatGreen },
      { pos: [5.5, 2.0, -7.8], r: 3.5, mat: contMatGold },
    ].forEach((c) => {
      const patch = new THREE.Mesh(new THREE.DodecahedronGeometry(c.r, 1), c.mat);
      patch.position.set(c.pos[0], c.pos[1], c.pos[2]);
      earthGlobe.add(patch);
    });
    const earthAtmo = new THREE.Mesh(
      new THREE.SphereGeometry(11.3, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, side: THREE.BackSide })
    );
    earthGlobe.add(earthAtmo);
    earthGlobe.visible = false;
    scene.add(earthGlobe);

    // 3D Animal Rescue Squad Airplane (Battle-Bus style Rescue Jet the Hero jumps out of!)
    const rescuePlane = new THREE.Group();
    const planeFuselage = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.72, 4.4, 12),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.45 })
    );
    planeFuselage.rotation.x = Math.PI / 2;
    rescuePlane.add(planeFuselage);
    const planeStripe = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.28, 3.2),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.4 })
    );
    rescuePlane.add(planeStripe);
    const planeWings = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.16, 1.45),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.3 })
    );
    planeWings.position.set(0, 0.12, -0.2);
    rescuePlane.add(planeWings);
    const planeTail = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 1.5, 1.1),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
    );
    planeTail.position.set(0, 0.85, -1.85);
    rescuePlane.add(planeTail);
    const planeTailWing = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.14, 0.75),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    planeTailWing.position.set(0, 0.35, -1.9);
    rescuePlane.add(planeTailWing);
    const planePropLeft = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 0.14, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
    );
    planePropLeft.position.set(-1.9, 0.1, 0.6);
    rescuePlane.add(planePropLeft);
    const planePropRight = planePropLeft.clone();
    planePropRight.position.x = 1.9;
    rescuePlane.add(planePropRight);
    rescuePlane.visible = false;
    scene.add(rescuePlane);

    // Hatched Companion Pet (e.g. Dog / Fox / Dragon from Pet Eggs!) running & bouncing alongside Hero in 3D!
    const companionPetRoot = new THREE.Group();
    companionPetRoot.visible = false;
    scene.add(companionPetRoot);
    let builtCompanionPetId: string | null = null;
    let companionPetAura: THREE.Mesh | null = null;

    // Player 3D Hero (Matches exact equipped Skin palette + loads rigged `.glb` model if available!) + 360° Shield + Vehicle
    const heroDef = getArenaHeroById(stateRef.current.activeHeroId);
    const heroSpec = getHero3DVisualSpec(heroDef.id, heroDef.accentColor);
    const heroRig = buildRobloxHeroMesh(heroSpec.accent, heroSpec.body, heroSpec.armor);
    scene.add(heroRig.root);

    // Bright Cyan-Gold Visibility Ring directly under Hero's feet so Hero ALWAYS stands out on every terrain!
    const heroFloorHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1.05, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
    );
    heroFloorHalo.rotation.x = -Math.PI / 2;
    heroFloorHalo.position.y = 0.09;
    heroRig.root.add(heroFloorHalo);

    // Real 3D Dynamic Drop-Shadow under Hero (critical for instant depth perception when jumping & climbing stairs!)
    const heroShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 20),
      new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.42, depthWrite: false })
    );
    heroShadow.rotation.x = -Math.PI / 2;
    heroShadow.position.y = 0.08;
    scene.add(heroShadow);

    let heroGlb: LoadedGlbHeroInstance | null = null;
    let heroGlbIdleAct: THREE.AnimationAction | null = null;
    let heroGlbRunAct: THREE.AnimationAction | null = null;
    let heroGlbIsRunning = false;
    let sceneDisposed = false;

    void loadGlbHeroInstance(heroDef.id, 1.95).then((inst) => {
      if (!inst || sceneDisposed) return;
      heroGlb = inst;
      heroRig.body.visible = false;
      heroRig.leftLeg.visible = false;
      heroRig.rightLeg.visible = false;
      heroRig.root.add(inst.group);
      const idleClip = pickGlbIdleClip(inst.clips);
      const runClip = pickGlbRunClip(inst.clips);
      if (idleClip) {
        heroGlbIdleAct = inst.mixer.clipAction(idleClip);
        heroGlbIdleAct.play();
      }
      if (runClip) {
        heroGlbRunAct = inst.mixer.clipAction(runClip);
      }
    });

    // 360° Glowing Energy Shield Dome!
    const shieldDome = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.55, 1),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.55,
      })
    );
    shieldDome.position.y = 1.05;
    shieldDome.visible = false;
    heroRig.root.add(shieldDome);

    // Zero-Text Visual 3D Embodiment of Equipped Pet's Superpower directly around the HERO!
    const heroPetBuffMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const heroPetBuffRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.24, 28), heroPetBuffMat);
    heroPetBuffRing.rotation.x = -Math.PI / 2;
    heroPetBuffRing.position.y = 0.09;
    heroPetBuffRing.visible = false;
    heroRig.root.add(heroPetBuffRing);

    const speedTrailMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    const speedTrailMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.2), speedTrailMat);
    speedTrailMesh.rotation.x = -Math.PI / 2;
    speedTrailMesh.position.set(0, 0.11, -1.35);
    speedTrailMesh.visible = false;
    heroRig.root.add(speedTrailMesh);

    // Fortnite-style 3D Sky Parachute Canopy mounted above Hero during Sky Drop-In!
    const parachuteMesh = build3DParachuteMesh();
    heroRig.root.add(parachuteMesh);

    // 3D Vehicle Chassis (Car / Speedboat on Coral Ocean / Hovercraft) attached under hero when vehicle !== 'walk'
    const vehicleMesh = new THREE.Group();
    const carBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 0.52, isWaterBiome ? 2.65 : 2.15),
      new THREE.MeshStandardMaterial({
        color: isWaterBiome ? 0xf8fafc : 0xf59e0b,
        roughness: 0.25,
        metalness: 0.55,
      })
    );
    carBody.position.y = 0.42;
    vehicleMesh.add(carBody);
    if (isWaterBiome) {
      // Sleek turquoise speedboat bow & racing stripe for Ocean World!
      const boatBow = new THREE.Mesh(
        new THREE.ConeGeometry(0.85, 1.35, 4),
        new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.35, roughness: 0.3 })
      );
      boatBow.rotation.x = Math.PI / 2;
      boatBow.rotation.y = Math.PI / 4;
      boatBow.position.set(0, 0.42, 1.9);
      vehicleMesh.add(boatBow);
    }
    const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 10);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });
    [
      [-0.82, 0.28, 0.68],
      [0.82, 0.28, 0.68],
      [-0.82, 0.28, -0.68],
      [0.82, 0.28, -0.68],
    ].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, wy, wz);
      vehicleMesh.add(w);
    });
    const rotorBar = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.08, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.7 })
    );
    rotorBar.position.y = 2.45;
    rotorBar.visible = false;
    vehicleMesh.add(rotorBar);
    vehicleMesh.visible = false;
    heroRig.root.add(vehicleMesh);

    // AI Partner 3D Hero (CyberFox)
    const aiRig = buildRobloxHeroMesh(0xf97316, 0x312e81, 0xc2410c);
    scene.add(aiRig.root);

    // Realistic Roblox 3D Treasure Chests Map (Arched Lid + Iron Straps + Golden Clasp!)
    const chestMap = new Map<string, { group: THREE.Group; beam: THREE.Mesh; lid: THREE.Group }>();
    for (const ch of worldRef.current.chests) {
      const builtChest = buildRealistic3DChestMesh(ch.hasStageKey);
      builtChest.group.position.set(to3X(ch.x), 0, to3Z(ch.y));
      scene.add(builtChest.group);
      chestMap.set(ch.id, { group: builtChest.group, beam: builtChest.beam, lid: builtChest.lidPivot });
    }

    // Menacing 3D Horned Monsters & Giant Armored Stage Bosses (with Red Danger Ring + Swinging Weapons!)
    const enemyMap = new Map<
      string,
      { group: THREE.Group; bodyMesh: THREE.Mesh; leftArm: THREE.Group; rightArm: THREE.Group; hpFill: THREE.Mesh }
    >();
    for (const en of worldRef.current.enemies) {
      const built = buildMenacing3DEnemyMesh(en.kind, Boolean(en.isStageBoss));
      scene.add(built.group);
      enemyMap.set(en.id, built);
    }

    // Glowing Red 3D Enemy Fireballs Pool (12 fireballs shot by Boss & Guards!)
    const enemyFireballPool: THREE.Mesh[] = [];
    const fbGeo = new THREE.SphereGeometry(0.32, 10, 10);
    const fbMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    for (let i = 0; i < 12; i++) {
      const fm = new THREE.Mesh(fbGeo, fbMat);
      fm.visible = false;
      scene.add(fm);
      enemyFireballPool.push(fm);
    }

    // Adorable Roblox 3D Rescue Pets (with ears, eyes, snout, paws, wings/horn!) + Golden Cages
    const petMap = new Map<string, { group: THREE.Group; cage: THREE.Mesh }>();
    for (const pt of worldRef.current.rescuePets) {
      const pg = new THREE.Group();
      const petModel = buildCute3DPetMesh(pt.id, pt.name);
      pg.add(petModel);

      const cage = new THREE.Mesh(
        new THREE.BoxGeometry(1.55, 1.55, 1.55),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, wireframe: true })
      );
      cage.position.y = 0.78;
      pg.add(cage);

      scene.add(pg);
      petMap.set(pt.id, { group: pg, cage });
    }

    // 3D Guarded Boss Fortress Breakable Stone Walls + Active TNT Bomb Pool!
    const fortressWallMeshes = new Map<string, THREE.Group>();
    const fortressStoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75, metalness: 0.25 });
    const fortressDangerMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    for (const fw of fortressWallsRef?.current || []) {
      const fg = new THREE.Group();
      const w3 = Math.max(0.8, fw.width / SCALE);
      const d3 = Math.max(0.8, fw.height / SCALE);
      const block = new THREE.Mesh(new THREE.BoxGeometry(w3, 2.3, d3), fortressStoneMat);
      block.position.y = 1.15;
      fg.add(block);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(w3 + 0.08, 0.22, d3 + 0.08), fortressDangerMat);
      stripe.position.y = 2.18;
      fg.add(stripe);
      fg.position.set(to3X(fw.x), 0, to3Z(fw.y));
      scene.add(fg);
      fortressWallMeshes.set(fw.id, fg);
    }

    const tntPool: THREE.Group[] = [];
    for (let i = 0; i < 4; i++) {
      const tm = build3DTntCrateMesh();
      tm.visible = false;
      scene.add(tm);
      tntPool.push(tm);
    }

    // Spectacular Roblox 3D Spinning Gold Coin Fountain Pool (flies out of chests straight into Hero!)
    interface FlyingCoin3D {
      mesh: THREE.Mesh;
      vx: number;
      vy: number;
      vz: number;
      age: number;
      active: boolean;
    }
    const coinGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12);
    coinGeo.rotateX(Math.PI / 2);
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      metalness: 0.85,
      roughness: 0.2,
    });
    const flyingCoins: FlyingCoin3D[] = [];
    for (let i = 0; i < 28; i++) {
      const cm = new THREE.Mesh(coinGeo, coinMat);
      cm.visible = false;
      scene.add(cm);
      flyingCoins.push({ mesh: cm, vx: 0, vy: 0, vz: 0, age: 0, active: false });
    }
    let coinCursor = 0;
    const spawnCoinFountain = (wx: number, wy: number) => {
      const cx = to3X(wx);
      const cz = to3Z(wy);
      for (let k = 0; k < 12; k++) {
        const fc = flyingCoins[coinCursor % flyingCoins.length];
        coinCursor += 1;
        const a = (Math.PI * 2 * k) / 12 + Math.random() * 0.3;
        fc.mesh.position.set(cx, 0.9, cz);
        fc.mesh.visible = true;
        fc.vx = Math.cos(a) * (0.06 + Math.random() * 0.07);
        fc.vy = 0.2 + Math.random() * 0.14;
        fc.vz = Math.sin(a) * (0.06 + Math.random() * 0.07);
        fc.age = 0;
        fc.active = true;
      }
    };
    const prevChestOpenMap = new Map<string, boolean>();
    const prevFortressBrokenMap = new Map<string, boolean>();

    // 3D Swirling Victory Portal
    const portalGroup = new THREE.Group();
    const portalTorus = new THREE.Mesh(
      new THREE.TorusGeometry(1.5, 0.22, 12, 32),
      new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x34d399, emissiveIntensity: 1.1 })
    );
    portalTorus.position.y = 1.65;
    portalGroup.add(portalTorus);
    const portalCore = new THREE.Mesh(
      new THREE.CircleGeometry(1.32, 24),
      new THREE.MeshBasicMaterial({ color: 0x6ee7b7, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    portalCore.position.y = 1.65;
    portalGroup.add(portalCore);
    scene.add(portalGroup);

    // Sleek Flat Glowing Floor Path Dots (hugging ground y=0.07 — NEVER looks like flying bullets!)
    const chevrons: THREE.Mesh[] = [];
    const chevGeo = new THREE.RingGeometry(0.16, 0.34, 16);
    chevGeo.rotateX(-Math.PI / 2);
    const chevMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(chevGeo, chevMat);
      m.position.y = 0.07;
      m.visible = false;
      scene.add(m);
      chevrons.push(m);
    }

    // Fortnite / Roblox Player-Built 3D Defensive Walls Pool (up to 12 glowing armored walls!)
    const builtWallPool: THREE.Group[] = [];
    const builtWallBaseMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: 0x0369a1,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.5,
    });
    const builtWallTrimMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    for (let i = 0; i < 12; i++) {
      const wg = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.85, 0.62), builtWallBaseMat);
      slab.position.y = 0.92;
      wg.add(slab);
      const topTrim = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.16, 0.72), builtWallTrimMat);
      topTrim.position.y = 1.9;
      wg.add(topTrim);
      wg.visible = false;
      scene.add(wg);
      builtWallPool.push(wg);
    }

    // Brawl Stars 3D Impact Spark Particles Pool (bursts on enemy hits!)
    interface Spark3D {
      mesh: THREE.Mesh;
      vx: number;
      vy: number;
      vz: number;
      life: number;
    }
    const sparks: Spark3D[] = [];
    const sparkGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    for (let i = 0; i < 32; i++) {
      const sm = new THREE.Mesh(
        sparkGeo,
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfacc15 : 0xfb923c })
      );
      sm.visible = false;
      scene.add(sm);
      sparks.push({ mesh: sm, vx: 0, vy: 0, vz: 0, life: 0 });
    }
    let sparkCursor = 0;
    const spawnHitBurst = (wx: number, wy: number) => {
      const bx = to3X(wx);
      const bz = to3Z(wy);
      for (let k = 0; k < 8; k++) {
        const sp = sparks[sparkCursor % sparks.length];
        sparkCursor += 1;
        const a = (Math.PI * 2 * k) / 8 + Math.random() * 0.4;
        const spd = 0.09 + Math.random() * 0.12;
        sp.mesh.position.set(bx, 1.0, bz);
        sp.mesh.visible = true;
        sp.vx = Math.cos(a) * spd;
        sp.vy = 0.14 + Math.random() * 0.12;
        sp.vz = Math.sin(a) * spd;
        sp.life = 22;
      }
    };
    const prevEnemyHpMap = new Map<string, number>();
    const enemyFlashUntilMap = new Map<string, number>();

    // Pulsing 3D Target Beacon Ring
    const targetRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.25, 0.1, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    targetRing.rotation.x = Math.PI / 2;
    targetRing.position.y = 0.12;
    targetRing.visible = false;
    scene.add(targetRing);

    // Dynamic Projectile Pool (20 glowing 3D bolts)
    const projPool: THREE.Mesh[] = [];
    const projGeo = new THREE.SphereGeometry(0.24, 8, 8);
    for (let i = 0; i < 20; i++) {
      const pm = new THREE.Mesh(projGeo, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      pm.visible = false;
      scene.add(pm);
      projPool.push(pm);
    }

    // Brawl Stars Live 3D Aim Laser Beam + Reticle Tip (shown while dragging Fire Joystick!)
    const aimBeamGroup = new THREE.Group();
    const aimStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.65, 9.5),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
      })
    );
    aimStrip.rotation.x = -Math.PI / 2;
    aimStrip.position.set(0, 0.2, 5.2);
    aimBeamGroup.add(aimStrip);
    const aimTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.0, 4),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    aimTip.rotation.x = Math.PI / 2;
    aimTip.position.set(0, 0.28, 10.2);
    aimBeamGroup.add(aimTip);
    aimBeamGroup.visible = false;
    scene.add(aimBeamGroup);

    // Remote Multiplayer 3D Players Map
    const remoteMap = new Map<string, ReturnType<typeof buildRobloxHeroMesh>>();

    // Glowing Cyan 3D Tap-to-Walk Destination Ring (shows wherever child taps/drags on ground!)
    const tapWalkRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.78, 24),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      })
    );
    tapWalkRing.rotation.x = -Math.PI / 2;
    tapWalkRing.position.y = 0.12;
    tapWalkRing.visible = false;
    scene.add(tapWalkRing);

    // Raycaster for pinpoint 3D ground taps & smooth finger-drag steering (works alongside Joystick!)
    const raycaster = new THREE.Raycaster();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitVec = new THREE.Vector3();
    let activeGroundPointerId: number | null = null;
    let pointerStartX = 0;
    let pointerStartY = 0;
    let pointerStartTime = 0;
    let swipeJumpConsumed = false;

    const raycastTapToWorld = (clientX: number, clientY: number, isDragMove: boolean) => {
      const isChoosingDrop = dropInRef?.current?.phase === 'choosing';
      if (stateRef.current.paused && !isChoosingDrop) {
        activeGroundPointerId = null;
        return;
      }
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      if (raycaster.ray.intersectPlane(groundPlane, hitVec)) {
        onTapRef.current(toWX(hitVec.x), toWY(hitVec.z), isDragMove);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      const isChoosingDrop = dropInRef?.current?.phase === 'choosing';
      if (stateRef.current.paused && !isChoosingDrop) return;
      activeGroundPointerId = e.pointerId;
      pointerStartX = e.clientX;
      pointerStartY = e.clientY;
      pointerStartTime = performance.now();
      swipeJumpConsumed = false;
      raycastTapToWorld(e.clientX, e.clientY, false);
    };
    const handlePointerMove = (e: PointerEvent) => {
      if (activeGroundPointerId !== e.pointerId) return;
      if (stateRef.current.paused) {
        activeGroundPointerId = null;
        return;
      }
      // Intuitive quick Swipe-Up gesture on screen -> instant Hero Jump!
      if (!swipeJumpConsumed && dropInRef?.current?.phase !== 'choosing') {
        const dx = e.clientX - pointerStartX;
        const dy = e.clientY - pointerStartY;
        const elapsed = performance.now() - pointerStartTime;
        if (elapsed < 240 && dy < -36 && Math.abs(dy) > Math.abs(dx) * 1.35) {
          swipeJumpConsumed = true;
          onSwipeJumpRef.current?.();
          return;
        }
      }
      raycastTapToWorld(e.clientX, e.clientY, true);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (activeGroundPointerId === e.pointerId) {
        activeGroundPointerId = null;
        swipeJumpConsumed = false;
      }
    };
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointercancel', handlePointerUp);

    // Resize sync
    const syncSize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth || window.innerWidth);
      const h = Math.max(320, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
    ro?.observe(container);

    // 60FPS Three.js Render Loop
    let rafId = 0;
    let prevAnimNow = performance.now();
    let lastPx = playerRef.current.x;
    let lastPy = playerRef.current.y;
    let smoothYaw = 0;
    let jumpY = 0;
    let jumpVelY = 0;
    let smoothObbyY = 0;
    let fallVelY = 0;
    let lastSeenJumpTick = jumpTriggerRef?.current || 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dtSec = Math.min(0.05, Math.max(0.001, (now - prevAnimNow) * 0.001));
      prevAnimNow = now;
      const t = now * 0.001;
      const p = playerRef.current;
      const st = stateRef.current;
      const sDef = st.stageDef;

      // Hero position, smooth facing & walking swing animation
      const hx = to3X(p.x);
      const hz = to3Z(p.y);
      const vx = p.x - lastPx;
      const vy = p.y - lastPy;
      const moveSpeed = Math.hypot(vx, vy);
      lastPx = p.x;
      lastPy = p.y;
      if (moveSpeed > 0.35) {
        smoothYaw = Math.atan2(vx, vy);
      }

      const isFlying = st.activeVehicle === 'heli' || st.activeVehicle === 'ufo' || st.activeVehicle === 'dragon_mount' || st.activeVehicle === 'quantum_jet';
      // Zero-Gap 3-Story Roblox Sky-Tower Elevation Zones + Real Smooth Gravity Drop (NEVER snaps/clips into stairs!)
      let targetObbyY = 0;
      if (Math.abs(p.x - 240) < 48 && p.y >= 260 && p.y <= 495) {
        // Floor 1 Wooden Stairs (0 -> 4.75)
        const climbFrac = Math.max(0, Math.min(1, (495 - p.y) / 235));
        targetObbyY = climbFrac * 4.75;
      } else if (p.x >= 188 && p.x <= 292 && p.y >= 202 && p.y <= 298) {
        // Floor 1 Platform Deck (generous overlap with Floor 1 & Floor 2 stairs!)
        targetObbyY = 4.85;
      } else if (p.x >= 272 && p.x <= 456 && Math.abs(p.y - 250) < 38) {
        // Floor 1 Fun Neon Slide back down to ground
        const slideFrac = Math.max(0, Math.min(1, (456 - p.x) / 184));
        targetObbyY = slideFrac * 4.75;
      } else if (p.x >= 110 && p.x <= 212 && Math.abs(p.y - 250) < 44) {
        // Floor 2 Stone Stairs going West (4.8 -> 9.15)
        const f2Frac = Math.max(0, Math.min(1, (212 - p.x) / 102));
        targetObbyY = 4.8 + f2Frac * 4.35;
      } else if (p.x >= 48 && p.x <= 144 && p.y >= 200 && p.y <= 300) {
        // Floor 2 Sky Deck (generous overlap with Floor 2 & Floor 3 stairs!)
        targetObbyY = 9.2;
      } else if (Math.abs(p.x - 96) < 44 && p.y >= 115 && p.y <= 215) {
        // Floor 3 Golden Stairs going NORTH (-Z, away from camera!) (9.2 -> 13.4)
        const f3Frac = Math.max(0, Math.min(1, (215 - p.y) / 100));
        targetObbyY = 9.2 + f3Frac * 4.2;
      } else if (Math.abs(p.x - 96) < 54 && p.y >= 42 && p.y <= 130) {
        // Floor 3 Cloud Summit + Sky Zipline Launch! (world x=96, y=94)
        targetObbyY = 13.5;
      }

      // Smooth climb up & real gravity fall down (eliminates 1-frame teleport/clipping into stairs!)
      if (targetObbyY >= smoothObbyY) {
        smoothObbyY += (targetObbyY - smoothObbyY) * 0.35;
        fallVelY = 0;
      } else {
        fallVelY = Math.min(0.65, fallVelY + 0.032);
        smoothObbyY = Math.max(targetObbyY, smoothObbyY - fallVelY);
        if (smoothObbyY <= targetObbyY + 0.02) {
          smoothObbyY = targetObbyY;
          fallVelY = 0;
        }
      }
      const obbyY = smoothObbyY;
      // Real 3D Parabolic Jump Physics (1-Tap Jump Button!) + Subtle Stair-Step Hop!
      const curJumpTick = jumpTriggerRef?.current || 0;
      if (curJumpTick !== lastSeenJumpTick) {
        lastSeenJumpTick = curJumpTick;
        if (jumpY < 0.25) {
          jumpVelY = 0.38;
        }
      }
      if (jumpY > 0 || jumpVelY > 0) {
        jumpY = Math.max(0, jumpY + jumpVelY);
        jumpVelY -= 0.022;
        if (jumpY <= 0) {
          jumpY = 0;
          jumpVelY = 0;
        }
      }
      const onStairs = obbyY > 0.2 && obbyY < 13.0 && moveSpeed > 0.35;
      const stairStepHop = onStairs ? Math.abs(Math.sin(obbyY * 4.5)) * 0.24 : 0;
      const hoverY = obbyY + jumpY + stairStepHop + (isFlying ? 0.65 + Math.sin(t * 5) * 0.14 : 0);
      obbyTower.secretPortalRing.rotation.x = t * 2.4;

      // Live Sky Zipline (אומגה!) Animation from Floor 3 Cloud Summit (-7.2, 16.2, -7.8) -> Swirling New-World Portal (+11.0, 9.4, 8.5)!
      const zipProg = ziplineProgressRef?.current ?? null;
      const isRidingZipline = zipProg !== null && zipProg >= 0 && zipProg <= 1;
      if (isRidingZipline) {
        const zx = -7.2 + (11.0 - -7.2) * zipProg;
        const zy = 16.2 + (9.4 - 16.2) * zipProg;
        const zz = -7.8 + (8.5 - -7.8) * zipProg;
        obbyTower.ziplineTrolley.position.set(zx, zy, zz);
        const worldZipX = to3X(240) + zx;
        const worldZipZ = to3Z(250) + zz;
        heroRig.root.position.set(worldZipX, zy - 2.35, worldZipZ);
        heroRig.root.rotation.y = Math.atan2(11.0 - -7.2, 8.5 - -7.8);
        heroShadow.visible = false;
      } else {
        obbyTower.ziplineTrolley.position.set(-7.2, 16.2, -7.8);
        heroShadow.visible = true;
        heroShadow.position.set(hx, obbyY + 0.08, hz);
        const shScale = Math.max(0.45, 1 - jumpY * 0.14);
        heroShadow.scale.set(shScale, shScale, 1);
      }

      // Update Glowing Cyan Tap-to-Walk Target Ring on the ground
      if (p.targetX !== null && p.targetY !== null && Math.hypot(p.targetX - p.x, p.targetY - p.y) > 14) {
        tapWalkRing.visible = true;
        tapWalkRing.position.set(to3X(p.targetX), 0.12 + obbyY * 0.1, to3Z(p.targetY));
        const tapPulse = 0.85 + Math.sin(t * 10) * 0.2;
        tapWalkRing.scale.set(tapPulse, tapPulse, 1);
      } else {
        tapWalkRing.visible = false;
      }
      const rescuedCount = worldRef.current.rescuePets.filter((pt) => pt.rescued).length;
      const powerScale = 1 + Math.min(3, rescuedCount) * 0.13; // Rescuing animals makes Hero visibly grow stronger!

      // Dramatic Fortnite-style Elimination UFO Mothership Tractor-Beam Lift (2.1s cinematic!)
      const beamUntil = respawnBeamUntilRef?.current || 0;
      const beamRemaining = beamUntil - now;
      const isAbducting = beamRemaining > 0;
      if (isAbducting) {
        const progress = Math.max(0, Math.min(1, 1 - beamRemaining / 2100));
        const descentY = progress < 0.22 ? (1 - progress / 0.22) * 10 : 0;
        ufoDrone.visible = true;
        ufoDrone.position.set(hx, descentY, hz);
        ufoDrone.rotation.y = t * 4.6;
        const rings = (ufoDrone.userData?.risingRings as THREE.Mesh[] | undefined) || [];
        rings.forEach((ring, idx) => {
          const cycle = ((t * 2.2 + idx * 0.33) % 1);
          ring.position.y = 0.4 + cycle * 7.6;
          const sc = 1.15 - cycle * 0.65;
          ring.scale.set(sc, sc, 1);
        });
        const liftFrac = Math.max(0, (progress - 0.18) / 0.82);
        heroRig.root.position.set(hx, liftFrac * 6.4, hz);
        heroRig.root.rotation.y = t * 11;
        heroRig.root.scale.setScalar(Math.max(0.18, powerScale * (1 - liftFrac * 0.72)));
      } else {
        ufoDrone.visible = false;
        const aimNow = aimStateRef?.current;
        if (aimNow?.active) {
          const aimYaw = Math.atan2(Math.cos(aimNow.angle), Math.sin(aimNow.angle));
          smoothYaw = aimYaw;
          aimBeamGroup.visible = true;
          aimBeamGroup.position.set(hx, 0, hz);
          aimBeamGroup.rotation.y = aimYaw;
        } else {
          aimBeamGroup.visible = false;
        }
        if (!isRidingZipline) {
          const drop = dropInRef?.current;
          planePropLeft.rotation.z = t * 26;
          planePropRight.rotation.z = -t * 26;
          if (drop && drop.phase === 'choosing') {
            scene.background = new THREE.Color(0x0b1736); // Deep sunlit space-orbit blue!
            scene.fog = null;
            earthGlobe.visible = true;
            earthGlobe.rotation.y = t * 0.35;
            earthGlobe.scale.setScalar(1);
            // Rescue Squad Plane orbits visibly around Planet Earth ready for deployment!
            rescuePlane.visible = true;
            const orbitAngle = t * 0.75;
            rescuePlane.position.set(
              Math.cos(orbitAngle) * 14.5,
              52 + Math.sin(orbitAngle * 1.4) * 3.2,
              Math.sin(orbitAngle) * 14.5
            );
            rescuePlane.rotation.set(0, -orbitAngle, 0.22);
            rescuePlane.scale.setScalar(0.95);
            parachuteMesh.visible = false;
            landingCrosshair.visible = false;
            heroRig.root.position.set(hx, 68, hz);
            heroRig.root.rotation.set(0, smoothYaw, 0);
            heroRig.root.scale.setScalar(powerScale);
          } else if (drop && drop.phase === 'gliding') {
            const pDrop = drop.progress;
            if (pDrop < 0.16) {
              // Phase 0: Fast cinematic zoom from Space Orbit right up to the Rescue Airplane flying high above the country!
              const zFrac = pDrop / 0.16;
              scene.background = new THREE.Color(0x0b1736).lerp(brightSkyBlue, zFrac);
              scene.fog = null;
              earthGlobe.visible = true;
              earthGlobe.rotation.y = t * 0.6;
              earthGlobe.scale.setScalar(1 + zFrac * 3.8);
              rescuePlane.visible = true;
              rescuePlane.position.set(hx, 94, hz + 4 - zFrac * 4);
              rescuePlane.rotation.set(0.05, Math.PI, 0);
              rescuePlane.scale.setScalar(1.65);
              parachuteMesh.visible = false;
              landingCrosshair.visible = false;
              heroRig.root.position.set(hx, 92, hz);
            } else {
              earthGlobe.visible = false;
              scene.background = brightSkyBlue;
              scene.fog = null;
              landingCrosshair.visible = true;
              landingCrosshair.position.set(hx, 0.18, hz);
              const chPulse = 0.9 + Math.sin(t * 9) * 0.18;
              landingCrosshair.scale.set(chPulse, chPulse, 1);
              // Hero physically exits the Rescue Airplane at high altitude (y=92) as the plane continues flying forward!
              const planeFlyFrac = Math.min(1, (pDrop - 0.16) / 0.48);
              rescuePlane.visible = pDrop < 0.66;
              rescuePlane.position.set(hx + planeFlyFrac * 22, 94 + planeFlyFrac * 4, hz - planeFlyFrac * 58);
              rescuePlane.rotation.set(0.04, Math.PI + 0.28, -0.12);
              rescuePlane.scale.setScalar(1.7);
              if (pDrop < 0.42) {
                // Phase 1: High-altitude leap OUT of the Rescue Plane & thrilling freefall sky-dive (y=92 -> 42)!
                const diveFrac = (pDrop - 0.16) / 0.26;
                const skyY = 92 - diveFrac * 50;
                parachuteMesh.visible = false;
                heroRig.root.position.set(hx, skyY, hz);
                heroRig.root.rotation.set(1.12, smoothYaw, Math.sin(t * 10) * 0.16);
                heroRig.root.scale.setScalar(powerScale * 1.15);
              } else {
                // Phase 2: POP! Wide Parachute Canopy deploys at y=42 and glides smoothly down for ~3.7 seconds!
                const glideFrac = (pDrop - 0.42) / 0.58;
                const skyY = Math.max(0, (1 - glideFrac) * 42);
                const popScale = Math.min(1.55, glideFrac * 8.5);
                parachuteMesh.visible = true;
                parachuteMesh.scale.setScalar(popScale);
                heroRig.root.position.set(hx, skyY, hz);
                heroRig.root.rotation.set(0.12 * (1 - glideFrac), smoothYaw, Math.sin(t * 3.6) * 0.18);
                heroRig.root.scale.setScalar(powerScale);
              }
            }
          } else {
            earthGlobe.visible = false;
            rescuePlane.visible = false;
            scene.background = biomeSkyColor;
            scene.fog = normalFog;
            parachuteMesh.visible = false;
            landingCrosshair.visible = false;
            heroRig.root.position.set(hx, hoverY, hz);
            heroRig.root.rotation.set(0, smoothYaw, 0);
            heroRig.root.scale.setScalar(powerScale);
          }

          // Hatched Companion Pet from Pet Eggs (e.g. Dog / Fox / Dragon) visibly runs & bounces beside Hero in 3D
          // WITH its live Growth Scale (Baby/Teen/Adult) + 3D Mutation FX + Superpower Visual Aura!
          const activeCompanion = st.activePetDef || null;
          if (activeCompanion && (!drop || drop.phase === 'landed')) {
            const evoSnap = loadLocalPetEvolutionState();
            const petGrowth = evoSnap.growthByPetId[activeCompanion.id];
            const petMut = evoSnap.mutationsByPetId[activeCompanion.id];
            const petSig = `${activeCompanion.id}_${petGrowth?.treatsFed || 0}_${petMut?.mutationId || 'none'}`;
            if (builtCompanionPetId !== petSig) {
              while (companionPetRoot.children.length > 0) {
                companionPetRoot.remove(companionPetRoot.children[0]);
              }
              const treatsFed = petGrowth?.treatsFed || 0;
              const gStage = computePetGrowthStage(treatsFed);
              const gScale = computePet3DScale(treatsFed);
              const pet3d = buildCute3DPetMesh(activeCompanion.id, activeCompanion.name);
              pet3d.scale.setScalar(0.95 * gScale);
              companionPetRoot.add(pet3d);
              if (gStage === 'adult') {
                attach3DAdultCrown(companionPetRoot);
              }
              if (petMut?.mutationId) {
                attach3DMutationVisuals(companionPetRoot, petMut.mutationId);
              }
              const auraColorInt = hexToInt(activeCompanion.auraColor, 0x38bdf8);
              const spType = activeCompanion.superpowerType;
              const ringRadius = spType === 'frost_slow' || spType === 'coin_magnet' ? 1.45 : 0.85;
              companionPetAura = new THREE.Mesh(
                new THREE.TorusGeometry(ringRadius, 0.08, 8, 24),
                new THREE.MeshBasicMaterial({ color: auraColorInt, transparent: true, opacity: 0.78 })
              );
              companionPetAura.rotation.x = Math.PI / 2;
              companionPetAura.position.y = 0.1;
              companionPetRoot.add(companionPetAura);

              // Species-Specific 3D Superpower Visual FX!
              if (spType === 'shield_guard' || spType === 'cosmic_nova') {
                const dome = new THREE.Mesh(
                  new THREE.SphereGeometry(1.15, 16, 12),
                  new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, wireframe: true })
                );
                dome.position.y = 0.85;
                companionPetRoot.add(dome);
              } else if (spType === 'heal_aura') {
                const halo = new THREE.Mesh(
                  new THREE.TorusGeometry(0.55, 0.07, 8, 18),
                  new THREE.MeshBasicMaterial({ color: 0x4ade80 })
                );
                halo.rotation.x = Math.PI / 2;
                halo.position.y = 1.85;
                companionPetRoot.add(halo);
              } else if (spType === 'fire_bolt') {
                const flameOrb = new THREE.Mesh(
                  new THREE.SphereGeometry(0.28, 12, 10),
                  new THREE.MeshBasicMaterial({ color: 0xfb923c })
                );
                flameOrb.position.set(0.85, 1.1, 0);
                companionPetRoot.add(flameOrb);
              }
              builtCompanionPetId = petSig;
            }
            companionPetRoot.visible = true;
            const mutDefLive = petMut ? getPetMutationById(petMut.mutationId) : null;
            const sideAngle = smoothYaw + Math.PI * 0.65;
            const petTargetX = hx + Math.sin(sideAngle) * 1.85;
            const petTargetZ = hz + Math.cos(sideAngle) * 1.85;
            companionPetRoot.position.x += (petTargetX - companionPetRoot.position.x) * 0.16;
            companionPetRoot.position.z += (petTargetZ - companionPetRoot.position.z) * 0.16;
            const hoverOffset = mutDefLive?.grantsHover ? 0.85 + Math.sin(t * 4.5) * 0.25 : Math.abs(Math.sin(t * 7.5)) * 0.32;
            companionPetRoot.position.y = Math.max(0, obbyY) + hoverOffset;
            companionPetRoot.rotation.y = smoothYaw;
            if (companionPetAura) {
              companionPetAura.rotation.z = t * 2.8;
              const pulse = 1 + Math.sin(t * 5.2) * 0.14;
              companionPetAura.scale.set(pulse, pulse, 1);
            }
            // Visually embody the Pet's Superpower directly on the HERO's body (zero text clutter, instant confidence!)
            const spType = activeCompanion.superpowerType;
            heroPetBuffRing.visible = true;
            heroPetBuffMat.color.setHex(hexToInt(activeCompanion.auraColor, 0x38bdf8));
            const buffPulse =
              spType === 'frost_slow' || spType === 'coin_magnet'
                ? 1.25 + Math.sin(t * 5.5) * 0.22
                : 1.0 + Math.sin(t * 6.5) * 0.12;
            heroPetBuffRing.scale.set(buffPulse, buffPulse, 1);
            speedTrailMesh.visible = spType === 'speed_dash' && moveSpeed > 0.35;
            if (speedTrailMesh.visible) {
              speedTrailMat.opacity = 0.38 + Math.sin(t * 16) * 0.22;
              speedTrailMesh.scale.set(1, 0.9 + Math.min(1.2, moveSpeed * 0.14), 1);
            }
          } else {
            companionPetRoot.visible = false;
            heroPetBuffRing.visible = false;
            speedTrailMesh.visible = false;
          }
        }
      }

      // Animate Flowing River Ripples, Waterfall Splash & Parked Jeep/Helicopter (follows where player exited!)
      for (const rp of riverRipples) {
        rp.position.z += 0.085;
        if (rp.position.z > riverStartZ + riverLenZ - 0.5) {
          rp.position.z = riverStartZ + 0.8;
        }
      }
      splashFoam.scale.setScalar(0.85 + Math.sin(t * 10) * 0.25);
      parkedHeli.rotor.rotation.y = t * 5.5;
      if (parkedVehiclesRef?.current) {
        parkedJeep.position.set(to3X(parkedVehiclesRef.current.jeep.x), 0, to3Z(parkedVehiclesRef.current.jeep.y));
        parkedHeli.group.position.set(to3X(parkedVehiclesRef.current.heli.x), 0, to3Z(parkedVehiclesRef.current.heli.y));
      }
      parkedJeep.visible = st.activeVehicle !== 'jeep';
      parkedHeli.group.visible = st.activeVehicle !== 'heli';

      vehicleMesh.visible = st.activeVehicle !== 'walk';
      rotorBar.visible = isFlying;
      if (isFlying) rotorBar.rotation.y = t * 18;

      if (heroGlb) {
        if (heroGlbRunAct) {
          // Physically speed up the Hero's running stride when boosted by a Speed Pet (e.g. Dog) or Turbo!
          heroGlbRunAct.timeScale = Math.max(1.0, Math.min(2.1, moveSpeed / 4.2));
        }
        heroGlb.mixer.update(dtSec);
        const movingNow = moveSpeed > 0.35 && st.activeVehicle === 'walk';
        if (movingNow !== heroGlbIsRunning) {
          heroGlbIsRunning = movingNow;
          if (movingNow && heroGlbRunAct) {
            heroGlbRunAct.reset().fadeIn(0.15).play();
            heroGlbIdleAct?.fadeOut(0.15);
          } else if (!movingNow && heroGlbIdleAct) {
            heroGlbIdleAct.reset().fadeIn(0.15).play();
            heroGlbRunAct?.fadeOut(0.15);
          }
        }
      } else if (moveSpeed > 0.35 && st.activeVehicle === 'walk') {
        const swing = Math.sin(t * 14) * 0.65;
        heroRig.leftLeg.rotation.x = swing;
        heroRig.rightLeg.rotation.x = -swing;
        heroRig.leftArm.rotation.x = -swing * 0.7;
        heroRig.rightArm.rotation.x = swing * 0.5;
      } else {
        heroRig.leftLeg.rotation.x = 0;
        heroRig.rightLeg.rotation.x = 0;
        heroRig.leftArm.rotation.x = 0;
        heroRig.rightArm.rotation.x = -0.2;
      }

      // 360° Shield Dome
      const superActive = now < st.superModeUntil;
      shieldDome.visible = st.shieldHitsLeft > 0 || superActive;
      if (shieldDome.visible) {
        shieldDome.rotation.y = t * 1.4;
        shieldDome.rotation.x = t * 0.7;
        const sm = shieldDome.material as THREE.MeshBasicMaterial;
        sm.color.setHex(superActive ? 0xfacc15 : 0x38bdf8);
      }

      // Smooth Brawl Stars 48° Follow Camera (Panoramic Sky View during Fortnite Parachute Drop-In, Zoom presets, Sky-Tower & UFO Abduction!)
      const dropCam = dropInRef?.current;
      const isChoosingDropCam = dropCam?.phase === 'choosing';
      const isGlidingDropCam = dropCam?.phase === 'gliding';
      const zoomMode = st.cameraZoomMode || 'normal';
      // Closer, crisp default action camera (normal) so Hero, Pets & Chests are big & unmistakable; Wide is 1-tap away!
      const baseCamY = zoomMode === 'wide' ? 32.0 : zoomMode === 'close' ? 9.2 : 13.8;
      const baseCamZ = zoomMode === 'wide' ? 25.5 : zoomMode === 'close' ? 8.2 : 11.4;
      const rumbleX = isAbducting ? Math.sin(t * 55) * 0.22 : 0;
      const rumbleZ = isAbducting ? Math.cos(t * 48) * 0.22 : 0;
      const heroSkyY = heroRig.root.position.y;
      const pCamDrop = dropCam?.progress || 0;
      const isZoomingEarth = isGlidingDropCam && pCamDrop < 0.16;
      // Blend smoothly into normal action camera during final 14% of landing!
      const landingBlend = isGlidingDropCam && pCamDrop > 0.86 ? (pCamDrop - 0.86) / 0.14 : 0;
      const camTargetX = isChoosingDropCam
        ? 0
        : isGlidingDropCam && !isZoomingEarth
          ? hx + 6.8 * (1 - landingBlend)
          : isRidingZipline
            ? heroRig.root.position.x
            : hx + rumbleX;
      const camTargetY = isChoosingDropCam || isZoomingEarth
        ? 54.0
        : isGlidingDropCam
          ? (heroSkyY + 2.1) * (1 - landingBlend) + baseCamY * landingBlend
          : isAbducting
            ? 12.2
            : isRidingZipline
              ? heroRig.root.position.y + 10.5
              : baseCamY + obbyY * 0.92;
      const camTargetZ = isChoosingDropCam
        ? 30.0
        : isZoomingEarth
          ? 30.0 - (pCamDrop / 0.16) * 20.0
          : isGlidingDropCam
            ? hz + 10.6 * (1 - landingBlend) + baseCamZ * landingBlend
            : (isRidingZipline ? heroRig.root.position.z : hz) + (isAbducting ? 11.2 : baseCamZ) + rumbleZ;
      const camFollowLerp = isChoosingDropCam ? 0.14 : isGlidingDropCam ? 0.18 : 0.24;
      camera.position.x += (camTargetX - camera.position.x) * camFollowLerp;
      camera.position.y += (camTargetY - camera.position.y) * (isGlidingDropCam ? 0.18 : 0.14);
      camera.position.z += (camTargetZ - camera.position.z) * camFollowLerp;
      camera.lookAt(
        isChoosingDropCam || isZoomingEarth ? 0 : isGlidingDropCam ? hx : camera.position.x,
        isChoosingDropCam || isZoomingEarth
          ? 52.0
          : isGlidingDropCam
            ? (heroSkyY + 2.0) * (1 - landingBlend) + 0.4 * landingBlend
            : isAbducting
              ? 3.8
              : isRidingZipline
                ? heroRig.root.position.y
                : 0.4 + obbyY * 0.85,
        isChoosingDropCam || isZoomingEarth
          ? 0
          : isGlidingDropCam
            ? hz
            : camera.position.z - (isAbducting ? 11.2 : baseCamZ)
      );

      // Update AI Partner
      const ai = aiPartnerRef.current;
      aiRig.root.visible = Boolean(st.aiPartnerEnabled && ai.enabled);
      if (aiRig.root.visible) {
        aiRig.root.position.set(to3X(ai.x), 0, to3Z(ai.y));
        aiRig.leftLeg.rotation.x = Math.sin(t * 10) * 0.45;
        aiRig.rightLeg.rotation.x = -Math.sin(t * 10) * 0.45;
      }

      // Update Chests + Trigger Roblox 3D Gold Coin Fountain when opened!
      for (const ch of worldRef.current.chests) {
        const entry = chestMap.get(ch.id);
        if (!entry) continue;
        const wasOpened = prevChestOpenMap.get(ch.id);
        if (wasOpened === false && ch.opened) {
          spawnCoinFountain(ch.x, ch.y);
        }
        prevChestOpenMap.set(ch.id, ch.opened);
        entry.beam.visible = !ch.opened;
        entry.lid.rotation.x = ch.opened ? -1.15 : 0;
        entry.group.scale.setScalar(ch.opened ? 0.78 : 1.0);
      }

      // Animate Spinning 3D Gold Coins flying out of chests & magnet-curving into the Hero!
      for (const fc of flyingCoins) {
        if (!fc.active) continue;
        fc.age += 1;
        fc.mesh.rotation.y += 0.28;
        if (fc.age < 18) {
          fc.mesh.position.x += fc.vx;
          fc.mesh.position.y += fc.vy;
          fc.mesh.position.z += fc.vz;
          fc.vy -= 0.014;
        } else {
          fc.mesh.position.x += (hx - fc.mesh.position.x) * 0.18;
          fc.mesh.position.y += (1.2 - fc.mesh.position.y) * 0.18;
          fc.mesh.position.z += (hz - fc.mesh.position.z) * 0.18;
          if (Math.hypot(hx - fc.mesh.position.x, hz - fc.mesh.position.z) < 0.65 || fc.age > 55) {
            fc.active = false;
            fc.mesh.visible = false;
          }
        }
      }

      // Update Breakable 3D Fortress Walls + Massive Explosion Burst when shattered by TNT!
      for (const fw of fortressWallsRef?.current || []) {
        const fg = fortressWallMeshes.get(fw.id);
        if (!fg) continue;
        const wasBroken = prevFortressBrokenMap.get(fw.id);
        if (wasBroken === false && fw.destroyed) {
          spawnHitBurst(fw.x, fw.y);
          spawnHitBurst(fw.x + 25, fw.y - 20);
        }
        prevFortressBrokenMap.set(fw.id, fw.destroyed);
        fg.visible = !fw.destroyed;
      }

      // Update Active Flashing 3D TNT Crates
      const tnts = activeTntRef?.current || [];
      for (let i = 0; i < tntPool.length; i++) {
        const tn = tnts[i];
        if (tn) {
          tntPool[i].visible = true;
          tntPool[i].position.set(to3X(tn.x), 0, to3Z(tn.y));
          const pulse = 1.0 + Math.abs(Math.sin(t * 18)) * 0.25;
          tntPool[i].scale.setScalar(pulse);
        } else {
          tntPool[i].visible = false;
        }
      }

      // Drift clouds slowly overhead
      for (const cg of cloudMeshes) {
        cg.position.x += 0.018;
        if (cg.position.x > arenaW / 2 + 16) cg.position.x = -arenaW / 2 - 16;
      }

      // Update Player-Built 3D Defensive Walls (Grid-aligned clean square box!)
      const activeWalls = builtWallsRef?.current || [];
      for (let i = 0; i < builtWallPool.length; i++) {
        const w = activeWalls[i];
        if (w) {
          builtWallPool[i].visible = true;
          builtWallPool[i].position.set(to3X(w.x), 0, to3Z(w.y));
          builtWallPool[i].rotation.y = w.angle;
        } else {
          builtWallPool[i].visible = false;
        }
      }

      // Update 3D Impact Spark Particles
      for (const sp of sparks) {
        if (sp.life > 0) {
          sp.life -= 1;
          sp.mesh.position.x += sp.vx;
          sp.mesh.position.y += sp.vy;
          sp.mesh.position.z += sp.vz;
          sp.vy -= 0.012;
          sp.mesh.rotation.x += 0.18;
          sp.mesh.rotation.y += 0.22;
          if (sp.life <= 0 || sp.mesh.position.y < 0.05) {
            sp.life = 0;
            sp.mesh.visible = false;
          }
        }
      }

      // Update Enemies + Face Player + Swinging Attack Arms + White Hit-Flash & 3D Spark Burst!
      for (const en of worldRef.current.enemies) {
        const entry = enemyMap.get(en.id);
        if (!entry) continue;
        const prevHp = prevEnemyHpMap.get(en.id);
        if (prevHp !== undefined && en.hp < prevHp) {
          spawnHitBurst(en.x, en.y);
          enemyFlashUntilMap.set(en.id, now + 110);
        }
        prevEnemyHpMap.set(en.id, en.hp);
        entry.group.visible = !en.defeated;
        if (!en.defeated) {
          const ex3 = to3X(en.x);
          const ez3 = to3Z(en.y);
          entry.group.position.set(ex3, Math.abs(Math.sin(t * 6 + en.homeX)) * 0.16, ez3);
          entry.group.rotation.y = Math.atan2(hx - ex3, hz - ez3);
          entry.leftArm.rotation.x = Math.sin(t * 8 + en.homeX) * 0.7;
          entry.rightArm.rotation.x = -Math.sin(t * 8 + en.homeX) * 0.9 - 0.35;
          const pct = Math.max(0.02, Math.min(1, en.hp / Math.max(1, en.maxHp)));
          entry.hpFill.scale.x = pct;
          const hpMat = entry.hpFill.material as THREE.MeshBasicMaterial;
          if (hpMat && hpMat.color) {
            hpMat.color.setHex(pct > 0.6 ? 0x22c55e : pct > 0.3 ? 0xfacc15 : 0xef4444);
          }
          const flashing = (enemyFlashUntilMap.get(en.id) || 0) > now;
          const mat = entry.bodyMesh.material as THREE.MeshStandardMaterial;
          if (mat && mat.emissive) {
            mat.emissive.setHex(flashing ? 0xffffff : 0x000000);
            mat.emissiveIntensity = flashing ? 0.9 : 0;
          }
        }
      }

      // Update Glowing Red 3D Enemy Fireballs
      const eProjs = enemyProjectilesRef?.current || [];
      for (let i = 0; i < enemyFireballPool.length; i++) {
        const ep = eProjs[i];
        if (ep) {
          enemyFireballPool[i].visible = true;
          enemyFireballPool[i].position.set(to3X(ep.x), 1.0, to3Z(ep.y));
          const pulse = 0.95 + Math.sin(t * 20 + i) * 0.2;
          enemyFireballPool[i].scale.setScalar(pulse);
        } else {
          enemyFireballPool[i].visible = false;
        }
      }

      // Update Rescue Pets: caged animals stay at their cage; once rescued they beam joyfully UP into the Rescue Plane / World Album (ZERO clutter/herd behind Hero!)
      for (const pt of worldRef.current.rescuePets) {
        const entry = petMap.get(pt.id);
        if (!entry) continue;
        entry.cage.visible = !pt.rescued;
        const p3x = to3X(pt.x);
        const p3z = to3Z(pt.y);
        if (!pt.rescued) {
          entry.group.visible = true;
          entry.group.scale.setScalar(1);
          entry.group.position.set(p3x, Math.abs(Math.sin(t * 3.5)) * 0.14, p3z);
        } else {
          const ud = entry.group.userData as { rescuedAt?: number };
          if (!ud.rescuedAt) ud.rescuedAt = now;
          const elapsed = (now - ud.rescuedAt) / 1000;
          if (elapsed < 1.15) {
            const frac = elapsed / 1.15;
            entry.group.visible = true;
            entry.group.position.set(p3x, frac * 13.5, p3z);
            entry.group.rotation.y = t * 10;
            entry.group.scale.setScalar(Math.max(0.05, 1 - frac * 0.92));
          } else {
            entry.group.visible = false;
          }
        }
      }

      // Update Victory Portal
      const allMapPets = worldRef.current.rescuePets.filter((pt) => pt.unlockMode === 'keys');
      const isPortalOpen = st.keysCollected >= sDef.keysRequired && st.stageBossDefeated && allMapPets.every((pt) => pt.rescued);
      portalGroup.position.set(to3X(sDef.portalX), 0, to3Z(sDef.portalY));
      portalGroup.visible = isPortalOpen;
      if (isPortalOpen) {
        portalTorus.rotation.z = t * 2.2;
      }

      // Update Nearest-Target 3D Glowing Chevron Path (>>>)
      let navX: number | null = null;
      let navY: number | null = null;
      let navHex = 0xfacc15;
      const pickNearest = <T extends { x: number; y: number }>(items: T[]): T | null => {
        let best: T | null = null;
        let bestD = Infinity;
        for (const it of items) {
          const d = Math.hypot(it.x - p.x, it.y - p.y);
          if (d < bestD) {
            bestD = d;
            best = it;
          }
        }
        return best;
      };
      const readyPets = worldRef.current.rescuePets.filter(
        (pt) => !pt.rescued && pt.unlockMode === 'keys' && st.keysCollected >= pt.keysNeeded
      );
      if (isPortalOpen) {
        navX = sDef.portalX;
        navY = sDef.portalY;
        navHex = 0x34d399;
      } else if (readyPets.length > 0) {
        const np = pickNearest(readyPets);
        if (np) {
          navX = np.x;
          navY = np.y;
          navHex = 0x34d399;
        }
      } else if (st.keysCollected < sDef.keysRequired) {
        const keyChests = worldRef.current.chests.filter((c) => !c.opened && c.hasStageKey);
        const nc = pickNearest(keyChests.length > 0 ? keyChests : worldRef.current.chests.filter((c) => !c.opened));
        if (nc) {
          navX = nc.x;
          navY = nc.y;
        }
      } else {
        const boss = worldRef.current.enemies.find((e) => e.isStageBoss && !e.defeated);
        if (boss) {
          navX = boss.x;
          navY = boss.y;
          navHex = 0xf87171;
        }
      }

      if (navX !== null && navY !== null) {
        const tx = to3X(navX);
        const tz = to3Z(navY);
        targetRing.visible = true;
        targetRing.position.set(tx, 0.14, tz);
        const rScale = 1.0 + Math.sin(t * 7) * 0.18;
        targetRing.scale.set(rScale, rScale, 1);
        (targetRing.material as THREE.MeshBasicMaterial).color.setHex(navHex);
        chevMat.color.setHex(navHex);

        const dist3 = Math.hypot(tx - hx, tz - hz);
        const ang3 = Math.atan2(tx - hx, tz - hz);
        for (let i = 0; i < chevrons.length; i++) {
          const frac = (i + 1) / (chevrons.length + 1);
          const d = 2.0 + frac * Math.min(dist3 - 2.2, 14);
          if (dist3 > 3.0 && d < dist3 - 1.2) {
            chevrons[i].visible = true;
            chevrons[i].position.set(hx + Math.sin(ang3) * d, 0.08, hz + Math.cos(ang3) * d);
            const pulse = 0.82 + Math.sin(t * 5 - i * 0.6) * 0.22;
            chevrons[i].scale.setScalar(pulse);
          } else {
            chevrons[i].visible = false;
          }
        }
      } else {
        targetRing.visible = false;
        chevrons.forEach((c) => (c.visible = false));
      }

      // Update Projectiles
      const projs = projectilesRef.current;
      for (let i = 0; i < projPool.length; i++) {
        const pr = projs[i];
        if (pr) {
          projPool[i].visible = true;
          projPool[i].position.set(to3X(pr.x), 0.9, to3Z(pr.y));
          (projPool[i].material as THREE.MeshBasicMaterial).color.setHex(hexToInt(pr.color, 0x38bdf8));
        } else {
          projPool[i].visible = false;
        }
      }

      // Update Remote Multiplayer Players
      const room = liveRoomRef.current;
      const seenUids = new Set<string>();
      if (room?.players) {
        for (const pl of Object.values(room.players)) {
          if (pl.uid === myUid) continue;
          seenUids.add(pl.uid);
          let rig = remoteMap.get(pl.uid);
          if (!rig) {
            rig = buildRobloxHeroMesh(0x4ade80, 0x064e3b, 0x059669);
            scene.add(rig.root);
            remoteMap.set(pl.uid, rig);
          }
          rig.root.visible = true;
          rig.root.position.set(to3X(pl.x), 0, to3Z(pl.y));
        }
      }
      remoteMap.forEach((rig, uid) => {
        if (!seenUids.has(uid)) rig.root.visible = false;
      });

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      sceneDisposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointercancel', handlePointerUp);
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      renderer.dispose();
    };
    // Only rebuild the WebGL scene when stageNumber or user changes (NEVER on HUD/ammo re-renders!)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageNumber, myUid]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        touchAction: 'none',
      }}
    />
  );
};

export default AdventureWorld3DRenderer;
