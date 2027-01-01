'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ADVENTURE_RARITY_META } from '@/utils/kidsAdventureEngine';
import { getArenaHeroById } from '@/utils/kidsArenaCatalog';
import { buildCute3DPetMesh, getHero3DVisualSpec } from '@/utils/kidsAdventure3dMeshes';
import { getCompanionPetById, type KidsCompanionPetDef } from '@/utils/kidsPetEggsEngine';
import {
  loadGlbHeroInstance,
  pickGlbIdleClip,
  pickGlbRunClip,
  type LoadedGlbHeroInstance,
} from '@/utils/kidsGlbHeroLoader';
import { playDragonFireMatchSound, playUiTapSound } from '@/utils/kidsSoundEngine';
import { speakEnglish } from './StudyPromptDisplay';

interface RobloxPetBase3DSceneProps {
  activeHeroId: string;
  ownedPetIds: string[];
  equippedPetId: string | null;
  rescuedPetCounts?: Record<string, number>;
  closeLabel?: string;
  onEquipPet: (petId: string | null) => void;
  onOpenEggsAlbum?: () => void;
  onClose: () => void;
}

interface BaseStationDef {
  index: number;
  floor: 1 | 2;
  x: number;
  y: number;
  z: number;
}

// 12 Glowing Pedestal Stations: 6 on Ground Floor (y=0) + 6 on Upper VIP Floor (y=4.6)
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
];

const BASE_LAYOUT_STORAGE_KEY = 'smartshare_pet_base_slots_v1';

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

function createPetSignSprite(pet: KidsCompanionPetDef, rescueCount: number): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 520;
  c.height = 236;
  const ctx = c.getContext('2d');
  if (ctx) {
    const rMeta = ADVENTURE_RARITY_META[pet.rarity];
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.strokeStyle = pet.auraColor;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(10, 10, 500, 216, 28);
    ctx.fill();
    ctx.stroke();

    // Line 1: Rarity Badge + Rescue Count (Steal-a-Brainrot overhead display!)
    ctx.fillStyle = rMeta.color;
    ctx.font = '900 26px "Heebo", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const topLine = rescueCount > 0 ? `${rMeta.label}  •  הוצלה ×${rescueCount}` : `${rMeta.label}  •  נדיר בבייס`;
    ctx.fillText(topLine, 260, 42);

    // Line 2: Pet Name + English Name
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 36px "Heebo", system-ui, sans-serif';
    ctx.fillText(`${pet.name} • ${pet.englishName}`, 260, 92);

    // Line 3: Study Collectible Value (replaces real money with Study Coins!)
    ctx.fillStyle = '#fde047';
    ctx.font = '900 27px "Heebo", system-ui, sans-serif';
    ctx.fillText(`📚 שווי לימודי: ${pet.studyValueCoins.toLocaleString('he-IL')} 🪙`, 260, 142);

    // Line 4: Unique Superpower Badge
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '900 25px "Heebo", system-ui, sans-serif';
    ctx.fillText(`${pet.superpowerName}`, 260, 190);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(3.4, 1.54, 1);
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
  ownedPetIds,
  equippedPetId,
  rescuedPetCounts = {},
  closeLabel = '▶️ חזור',
  onEquipPet,
  onOpenEggsAlbum,
  onClose,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [slotPets, setSlotPets] = useState<Record<number, string>>(() => loadSavedSlotLayout(ownedPetIds));
  const [carriedPetId, setCarriedPetId] = useState<string | null>(null);
  const [nearbyStationIdx, setNearbyStationIdx] = useState<number | null>(null);
  const [activeFloor, setActiveFloor] = useState<1 | 2>(1);
  const [baseToast, setBaseToast] = useState<string>('');
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const slotPetsRef = useRef(slotPets);
  slotPetsRef.current = slotPets;
  const carriedPetRef = useRef(carriedPetId);
  carriedPetRef.current = carriedPetId;
  const teleportFloorRef = useRef<1 | 2 | null>(null);
  const rescuedCountsRef = useRef(rescuedPetCounts);
  rescuedCountsRef.current = rescuedPetCounts;
  const joyVecRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);

  const showToast = (msg: string) => {
    setBaseToast(msg);
    window.setTimeout(() => setBaseToast((cur) => (cur === msg ? '' : cur)), 2200);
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
    scene.background = new THREE.Color(0x0f172a);
    scene.fog = new THREE.Fog(0x0f172a, 28, 68);

    const camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 120);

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

    // Bright High-Tech Sanctuary Lighting
    scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x1e293b, 1.35));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
    dirLight.position.set(10, 20, 12);
    scene.add(dirLight);
    const neonPoint = new THREE.PointLight(0x38bdf8, 1.8, 30);
    neonPoint.position.set(0, 7.5, 0);
    scene.add(neonPoint);

    // Floor 1 Hall (16 x 16)
    const floor1 = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.5, 16),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.2 })
    );
    floor1.position.y = -0.25;
    scene.add(floor1);

    // Glowing Center Carpet on Floor 1
    const carpet = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 14.5),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.25, roughness: 0.5 })
    );
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.y = 0.02;
    scene.add(carpet);

    // Glass & Steel Sanctuary Cage Perimeter Walls + Glowing Laser Entry Door (Front Z=+8)
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      roughness: 0.1,
      metalness: 0.5,
      side: THREE.DoubleSide,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.3 });

    // Back, Left, Right Glass Walls (Height 9.5m covering BOTH Floor 1 & Floor 2!)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 9.5, 0.25), glassMat);
    backWall.position.set(0, 4.75, -8);
    scene.add(backWall);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 9.5, 16), glassMat);
    leftWall.position.set(-8, 4.75, 0);
    scene.add(leftWall);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 9.5, 16), glassMat);
    rightWall.position.set(8, 4.75, 0);
    scene.add(rightWall);

    // 4 Corner Steel Pillars + Laser Security Gate Frame at Front (Z=+8)
    [
      [-7.9, -7.9],
      [7.9, -7.9],
      [-7.9, 7.9],
      [7.9, 7.9],
    ].forEach(([px, pz]) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 9.6, 0.65), steelMat);
      col.position.set(px, 4.8, pz);
      scene.add(col);
    });
    // Front Laser Security Bars (signature Steal-a-Brainrot Base look!)
    const laserMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.55 });
    for (let ly = 0.9; ly <= 3.6; ly += 0.9) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 8), laserMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, ly, 7.9);
      scene.add(bar);
    }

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

    // Neon Trim along Floor 2 Balconies
    const neonTrimMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    [-2.3, 2.3].forEach((bx) => {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 12.2), neonTrimMat);
      trim.position.set(bx, 4.6, 1.8);
      scene.add(trim);
    });

    // Central 3D Staircase Ramp from Floor 1 (z=+2.8, y=0) up to Floor 2 Back Bridge (z=-4.2, y=4.6)!
    const stepCount = 12;
    for (let i = 0; i < stepCount; i++) {
      const frac = (i + 0.5) / stepCount;
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.38, 0.72),
        new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.25, roughness: 0.4 })
      );
      step.position.set(0, frac * 4.6 - 0.15, 2.8 - frac * 7.0);
      scene.add(step);
    }

    // Build all 12 Glowing Pedestal Stations!
    const stationRings: THREE.Mesh[] = [];
    const stationPetGroups = new Map<number, { petId: string; group: THREE.Group }>();
    BASE_STATIONS.forEach((st) => {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.32, 0.36, 20),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.65 })
      );
      base.position.set(st.x, st.y + 0.18, st.z);
      scene.add(base);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.22, 0.08, 8, 28),
        new THREE.MeshBasicMaterial({ color: st.floor === 2 ? 0xfacc15 : 0x38bdf8 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(st.x, st.y + 0.38, st.z);
      scene.add(ring);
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

    // 360° Free Orbit Camera by dragging on screen + Tap-to-Walk to any floor/station spot!
    let cameraYaw = 0;
    let dragPointerId: number | null = null;
    let downX = 0;
    let downY = 0;
    let lastDragX = 0;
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
      dragTotalPx = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return;
      const dx = e.clientX - lastDragX;
      lastDragX = e.clientX;
      dragTotalPx += Math.hypot(e.clientX - downX, e.clientY - downY) > 6 ? Math.abs(dx) + 2 : 0;
      cameraYaw -= dx * 0.0095;
    };
    const onUp = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return;
      dragPointerId = null;
      if (dragTotalPx < 14 && Math.hypot(e.clientX - downX, e.clientY - downY) < 16) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        walkPlane.constant = -(heroRoot.position.y > 2.2 ? 4.6 : 0);
        const hitPt = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(walkPlane, hitPt)) {
          tapWalkTarget = {
            x: Math.max(-7.1, Math.min(7.1, hitPt.x)),
            z: Math.max(-7.1, Math.min(7.1, hitPt.z)),
          };
          tapMarker.position.set(tapWalkTarget.x, (heroRoot.position.y > 2.2 ? 4.6 : 0) + 0.08, tapWalkTarget.z);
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

    let lastNearbyReported: number | null = null;
    let rafId = 0;
    let prevNow = performance.now();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, (now - prevNow) / 1000);
      prevNow = now;
      const t = now * 0.001;

      // Sync 3D Pet Models on all 12 Stations dynamically whenever user moves/places a pet!
      const slotsNow = slotPetsRef.current;
      for (const st of BASE_STATIONS) {
        const desiredPid = slotsNow[st.index] || null;
        const cur = stationPetGroups.get(st.index);
        if (desiredPid && cur?.petId !== desiredPid) {
          if (cur) scene.remove(cur.group);
          const pDef = getCompanionPetById(desiredPid);
          if (pDef) {
            const pg = new THREE.Group();
            const petMesh = buildCute3DPetMesh(pDef.id, pDef.name);
            petMesh.scale.setScalar(1.25);
            pg.add(petMesh);
            const sign = createPetSignSprite(pDef, rescuedCountsRef.current[pDef.id] || 0);
            sign.position.set(0, 2.55, 0);
            pg.add(sign);
            pg.position.set(st.x, st.y + 0.42, st.z);
            scene.add(pg);
            stationPetGroups.set(st.index, { petId: desiredPid, group: pg });
          }
        } else if (!desiredPid && cur) {
          scene.remove(cur.group);
          stationPetGroups.delete(st.index);
        }
        const liveEntry = stationPetGroups.get(st.index);
        if (liveEntry) {
          liveEntry.group.rotation.y = Math.sin(t * 1.2 + st.index) * 0.45 + (st.x < 0 ? Math.PI / 2 : -Math.PI / 2);
          liveEntry.group.position.y = st.y + 0.42 + Math.abs(Math.sin(t * 3.8 + st.index)) * 0.14;
        }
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

      // Move Hero smoothly via Joystick OR Tap-to-Walk + Auto-Climb the Central 3D Stairs between Floor 1 & Floor 2!
      const j = joyVecRef.current;
      const mag = Math.hypot(j.dx, j.dy);
      let movingNow = false;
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
        const speed = 9.2 * dt;
        heroRoot.position.x = Math.max(-7.1, Math.min(7.1, heroRoot.position.x + moveX * speed));
        heroRoot.position.z = Math.max(-7.1, Math.min(7.1, heroRoot.position.z + moveZ * speed));
        heroRoot.rotation.y = Math.atan2(moveX, moveZ);
      } else if (tapWalkTarget) {
        const dxT = tapWalkTarget.x - heroRoot.position.x;
        const dzT = tapWalkTarget.z - heroRoot.position.z;
        const distT = Math.hypot(dxT, dzT);
        if (distT > 0.25) {
          movingNow = true;
          const speed = Math.min(distT, 9.2 * dt);
          heroRoot.position.x = Math.max(-7.1, Math.min(7.1, heroRoot.position.x + (dxT / distT) * speed));
          heroRoot.position.z = Math.max(-7.1, Math.min(7.1, heroRoot.position.z + (dzT / distT) * speed));
          heroRoot.rotation.y = Math.atan2(dxT, dzT);
        } else {
          tapWalkTarget = null;
          tapMarker.visible = false;
        }
      }

      // Optional 1-Tap Floor Elevator Jump (Floor 1 <-> Floor 2)
      if (teleportFloorRef.current !== null) {
        const destFloor = teleportFloorRef.current;
        teleportFloorRef.current = null;
        tapWalkTarget = null;
        tapMarker.visible = false;
        if (destFloor === 2) {
          heroRoot.position.set(0, 4.6, -5.2);
          setActiveFloor(2);
        } else {
          heroRoot.position.set(0, 0, 5.2);
          setActiveFloor(1);
        }
      }

      // Smooth 2-Story Staircase & Balcony Height Resolver (generous stair width so climbing up & down works every time!)
      const hx = heroRoot.position.x;
      const hz = heroRoot.position.z;
      let targetY = heroRoot.position.y > 2.2 ? 4.6 : 0;
      if (Math.abs(hx) <= 2.4 && hz <= 3.3 && hz >= -4.5) {
        // On central stairs!
        const frac = Math.max(0, Math.min(1, (3.3 - hz) / 7.5));
        targetY = frac * 4.6;
      } else if (heroRoot.position.y > 2.1) {
        // Stay securely on Floor 2 balconies or back bridge!
        const onUpperDeck = Math.abs(hx) >= 1.9 || hz <= -3.6;
        targetY = onUpperDeck ? 4.6 : 0;
      } else {
        targetY = 0;
      }
      heroRoot.position.y += (targetY - heroRoot.position.y) * 0.28;
      const computedFloor: 1 | 2 = heroRoot.position.y > 2.3 ? 2 : 1;
      setActiveFloor((prev) => (prev === computedFloor ? prev : computedFloor));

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

      // Smooth 360° Follow Camera inside the 2-Story Base
      const camDist = 8.4;
      const camY = heroRoot.position.y + 4.4;
      camera.position.x += (hx + Math.sin(cameraYaw) * camDist - camera.position.x) * 0.16;
      camera.position.y += (camY - camera.position.y) * 0.16;
      camera.position.z += (hz + Math.cos(cameraYaw) * camDist - camera.position.z) * 0.16;
      camera.lookAt(hx - Math.sin(cameraYaw) * 2.2, heroRoot.position.y + 1.5, hz - Math.cos(cameraYaw) * 2.2);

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

      {/* Top Bar: Title + Back Button */}
      <div
        style={{
          position: 'absolute',
          top: 'max(10px, env(safe-area-inset-top))',
          left: '12px',
          right: '12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            background: 'rgba(15, 23, 42, 0.84)',
            border: '1.5px solid #facc15',
            borderRadius: '999px',
            padding: '5px 14px',
            color: '#fef08a',
            fontSize: '0.78rem',
            fontWeight: 900,
          }}
        >
          🏛️ הבייס שלי (2 קומות • {ownedPetIds.length}/12 תחנות)
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', pointerEvents: 'auto' }}>
          <button
            type="button"
            onClick={() => {
              playUiTapSound();
              teleportFloorRef.current = activeFloor === 1 ? 2 : 1;
            }}
            style={{
              border: '1.5px solid #38bdf8',
              borderRadius: '999px',
              padding: '6px 12px',
              background: 'rgba(2,132,199,0.88)',
              color: '#ffffff',
              fontSize: '0.76rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            {activeFloor === 1 ? '⬆️ לקומה 2' : '⬇️ לקומה 1'}
          </button>
          {onOpenEggsAlbum && (
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                onOpenEggsAlbum();
              }}
              style={{
                border: '1.5px solid #facc15',
                borderRadius: '999px',
                padding: '6px 12px',
                background: 'rgba(180,83,9,0.9)',
                color: '#fef08a',
                fontSize: '0.76rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              🥚 ביצים ואלבום
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playUiTapSound();
              onClose();
            }}
            style={{
              border: '1.5px solid #4ade80',
              borderRadius: '999px',
              padding: '6px 14px',
              background: 'rgba(5,150,105,0.92)',
              color: '#ffffff',
              fontSize: '0.78rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            {closeLabel}
          </button>
        </div>
      </div>

      {/* Carried Pet Status / Toast */}
      {(baseToast || carriedPetDef) && (
        <div
          style={{
            position: 'absolute',
            top: '52px',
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
    </div>
  );
};
