'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { AdventureEmoteId } from '@/utils/kidsAdventureEngine';
import type { ArenaHeroDef } from '@/utils/kidsArenaCatalog';
import { getHero3DVisualSpec } from '@/utils/kidsAdventure3dMeshes';
import {
  hasGlbModelForHero,
  loadGlbHeroInstance,
  pickGlbEmoteClip,
  pickGlbIdleClip,
  type LoadedGlbHeroInstance,
} from '@/utils/kidsGlbHeroLoader';

interface RobloxAvatar3DStageProps {
  hero: ArenaHeroDef;
  activeEmoteId: AdventureEmoteId;
  emoteBurstTick: number;
  squadHeroIds?: string[];
  height?: number;
}

/**
 * Real 60FPS WebGL Three.js 3D Fortnite/Roblox Squad Avatar Podium (Rules 6, 8, 13).
 * Dynamically imported ONLY inside the Kids Lobby so 0KB impacts the rest of SmartShare.
 * Supports 360° touch/mouse spin, Studio ACES 3-Point Lighting, 2–3 Live Squad Teammates on stage,
 * and 5 fully articulated 3D skeletal dances.
 */
export const RobloxAvatar3DStage: React.FC<RobloxAvatar3DStageProps> = ({
  hero,
  activeEmoteId,
  emoteBurstTick,
  squadHeroIds = [],
  height = 178,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const emoteRef = useRef<{ id: AdventureEmoteId; startedAt: number }>({
    id: activeEmoteId,
    startedAt: 0,
  });
  const dragRef = useRef<{ dragging: boolean; lastX: number; userYaw: number }>({
    dragging: false,
    lastX: 0,
    userYaw: 0,
  });

  useEffect(() => {
    emoteRef.current = {
      id: activeEmoteId,
      startedAt: performance.now(),
    };
  }, [activeEmoteId, emoteBurstTick]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(220, container.clientWidth || 320);
    // Responsive height cap: in landscape (short viewport), never exceed 50% of screen height so Hero head NEVER clips!
    const maxSafeH = typeof window !== 'undefined' && window.innerHeight < 520
      ? Math.max(150, Math.round(window.innerHeight * 0.48))
      : height;
    const h = Math.max(150, Math.min(height, maxSafeH));

    const hasSquad = squadHeroIds.length > 0;
    const baseCamY = hasSquad ? 1.56 : 1.48;
    const baseLookY = 1.08;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / h, 0.1, 50);
    camera.position.set(0, baseCamY, hasSquad ? 6.15 : 5.25);
    camera.lookAt(0, baseLookY, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // High-Contrast Studio 3-Point Lighting (Pixar / Brawl Stars crispness — zero dull washed-out look!)
    const ambient = new THREE.AmbientLight(0xffffff, 0.58);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 2.15);
    keyLight.position.set(3.2, 5.2, 4.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.72);
    fillLight.position.set(-3.5, 2.4, 2.6);
    scene.add(fillLight);

    const palette = getHero3DVisualSpec(hero.id, hero.accentColor);
    const rimLight = new THREE.DirectionalLight(palette.accent, 1.35);
    rimLight.position.set(-2.2, 3.2, -3.5);
    scene.add(rimLight);

    // Materials
    const matBody = new THREE.MeshStandardMaterial({ color: palette.body, roughness: 0.45, metalness: 0.25 });
    const matArmor = new THREE.MeshStandardMaterial({ color: palette.armor, roughness: 0.32, metalness: 0.5 });
    const matSkin = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.55, metalness: 0.05 });
    const matGlow = new THREE.MeshStandardMaterial({
      color: palette.accent,
      emissive: palette.accent,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    });
    const matVisor = new THREE.MeshStandardMaterial({
      color: palette.visor,
      emissive: palette.visor,
      emissiveIntensity: 1.15,
      roughness: 0.15,
    });
    const matGold = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xb45309,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.85,
    });

    // Holographic 3D Podium
    const podiumGroup = new THREE.Group();
    const baseCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(1.12, 1.24, 0.16, 32),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.7 })
    );
    baseCyl.position.y = -0.08;
    podiumGroup.add(baseCyl);

    const neonRing = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.038, 12, 48), matGlow);
    neonRing.rotation.x = Math.PI / 2;
    neonRing.position.y = 0.01;
    podiumGroup.add(neonRing);

    const auraRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.025, 10, 40),
      new THREE.MeshBasicMaterial({ color: palette.accent, transparent: true, opacity: 0.0 })
    );
    auraRing.rotation.x = Math.PI / 2;
    auraRing.position.y = 0.6;
    podiumGroup.add(auraRing);
    scene.add(podiumGroup);

    // Floating Energy Particles around stage
    const orbMeshes: THREE.Mesh[] = [];
    const orbGeo = new THREE.SphereGeometry(0.045, 8, 8);
    for (let i = 0; i < 6; i++) {
      const orb = new THREE.Mesh(orbGeo, matGlow);
      podiumGroup.add(orb);
      orbMeshes.push(orb);
    }

    // Articulated Roblox-Style 3D Hero Rig
    const heroRoot = new THREE.Group();
    scene.add(heroRoot);

    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.96;
    heroRoot.add(bodyPivot);

    // Torso + Armored Chestplate + Glowing Core
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.78, 0.42), matBody);
    bodyPivot.add(torso);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.46), matArmor);
    chestPlate.position.y = 0.1;
    bodyPivot.add(chestPlate);

    const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matGlow);
    chestCore.position.set(0, 0.12, 0.25);
    bodyPivot.add(chestCore);

    // Optional Flowing 3D Cape
    let capeMesh: THREE.Mesh | null = null;
    if (palette.hasCape) {
      capeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.88, 0.05), matArmor);
      capeMesh.position.set(0, -0.08, -0.26);
      capeMesh.rotation.x = 0.14;
      bodyPivot.add(capeMesh);
    }

    // Head Group (Helmet/Hood + Face + Glowing Eyes/Visor + Optional Crown)
    const headPivot = new THREE.Group();
    headPivot.position.y = 0.68;
    bodyPivot.add(headPivot);

    const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.54), matSkin);
    headPivot.add(headBox);

    const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.26, 0.6), matArmor);
    hoodTop.position.y = 0.2;
    headPivot.add(hoodTop);

    const hoodBack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.28), matArmor);
    hoodBack.position.set(0, 0.02, -0.17);
    headPivot.add(hoodBack);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.08), matVisor);
    visor.position.set(0, 0.04, 0.26);
    headPivot.add(visor);

    const maskLower = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.18, 0.34), matBody);
    maskLower.position.set(0, -0.19, 0.13);
    headPivot.add(maskLower);

    if (palette.hasCrown) {
      const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.16, 6), matGold);
      crownBase.position.y = 0.42;
      headPivot.add(crownBase);
    }
    if (palette.hasAntenna) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 6), matArmor);
      rod.position.y = 0.44;
      headPivot.add(rod);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), matGlow);
      tip.position.y = 0.64;
      headPivot.add(tip);
    }
    if (palette.hasAstroDome) {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, 16, 14),
        new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.34, roughness: 0.1, metalness: 0.2 })
      );
      dome.position.y = 0.04;
      headPivot.add(dome);
    }
    if (palette.hasWizardHat) {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.52, 0.07, 12), matArmor);
      brim.position.y = 0.34;
      headPivot.add(brim);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.68, 10), matArmor);
      cone.position.y = 0.68;
      cone.rotation.z = -0.14;
      headPivot.add(cone);
    }
    if (palette.hasHorns || palette.hasWolfEars) {
      const earGeo = new THREE.ConeGeometry(0.11, 0.34, 5);
      const earMat = palette.hasWolfEars ? matArmor : matGold;
      const eL = new THREE.Mesh(earGeo, earMat);
      eL.position.set(-0.26, 0.42, 0);
      eL.rotation.z = 0.35;
      const eR = new THREE.Mesh(earGeo, earMat);
      eR.position.set(0.26, 0.42, 0);
      eR.rotation.z = -0.35;
      headPivot.add(eL, eR);
    }
    if (palette.hasJetpack) {
      const jp = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.54, 0.28), matArmor);
      jp.position.set(0, 0.08, -0.34);
      bodyPivot.add(jp);
      [-0.18, 0.18].forEach((tx) => {
        const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.22, 8), matGlow);
        thruster.position.set(tx, -0.22, -0.36);
        bodyPivot.add(thruster);
      });
    }
    if (palette.hasWings) {
      const wGeo = new THREE.BoxGeometry(0.88, 0.46, 0.06);
      const wL = new THREE.Mesh(wGeo, matGlow);
      wL.position.set(-0.74, 0.18, -0.26);
      wL.rotation.set(0.1, 0.35, 0.25);
      const wR = new THREE.Mesh(wGeo, matGlow);
      wR.position.set(0.74, 0.18, -0.26);
      wR.rotation.set(0.1, -0.35, -0.25);
      bodyPivot.add(wL, wR);
    }

    // Left Arm
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.54, 0.28, 0);
    bodyPivot.add(leftArmPivot);

    const leftPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.34), matArmor);
    leftArmPivot.add(leftPauldron);
    const leftArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.66, 0.26), matBody);
    leftArmMesh.position.y = -0.32;
    leftArmPivot.add(leftArmMesh);
    if (palette.hasDualBlades) {
      const leftBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.76, 0.03), matGlow);
      leftBlade.position.set(0, -0.58, 0.56);
      leftBlade.rotation.x = Math.PI / 2.2;
      leftArmPivot.add(leftBlade);
    }

    // Right Arm + Glowing Energy Blade!
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.54, 0.28, 0);
    bodyPivot.add(rightArmPivot);

    const rightPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.34), matArmor);
    rightArmPivot.add(rightPauldron);
    const rightArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.66, 0.26), matBody);
    rightArmMesh.position.y = -0.32;
    rightArmPivot.add(rightArmMesh);

    const swordHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 8), matGold);
    swordHandle.position.set(0, -0.62, 0.18);
    swordHandle.rotation.x = Math.PI / 2.2;
    rightArmPivot.add(swordHandle);

    const swordBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.03), matGlow);
    swordBlade.position.set(0, -0.58, 0.62);
    swordBlade.rotation.x = Math.PI / 2.2;
    rightArmPivot.add(swordBlade);

    // Legs
    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.2, 0.56, 0);
    heroRoot.add(leftLegPivot);
    const leftLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.56, 0.32), matBody);
    leftLegMesh.position.y = -0.28;
    leftLegPivot.add(leftLegMesh);
    const leftBoot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.38), matArmor);
    leftBoot.position.set(0, -0.5, 0.03);
    leftLegPivot.add(leftBoot);

    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.2, 0.56, 0);
    heroRoot.add(rightLegPivot);
    const rightLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.56, 0.32), matBody);
    rightLegMesh.position.y = -0.28;
    rightLegPivot.add(rightLegMesh);
    const rightBoot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.38), matArmor);
    rightBoot.position.set(0, -0.5, 0.03);
    rightLegPivot.add(rightBoot);

    // Progressive Enhancement: Load real rigged `.glb` 3D character if available for this skin!
    let glbInstance: LoadedGlbHeroInstance | null = null;
    let glbCurrentAction: THREE.AnimationAction | null = null;
    let lastPlayedEmoteStart = -1;
    let disposed = false;

    const playGlbClip = (clip: THREE.AnimationClip | null, loopOnce = false) => {
      if (!glbInstance || !clip) return;
      const nextAction = glbInstance.mixer.clipAction(clip);
      if (glbCurrentAction === nextAction && !loopOnce) return;
      nextAction.reset();
      if (loopOnce) {
        nextAction.setLoop(THREE.LoopRepeat, 2);
      } else {
        nextAction.setLoop(THREE.LoopRepeat, Infinity);
      }
      nextAction.fadeIn(0.2).play();
      if (glbCurrentAction && glbCurrentAction !== nextAction) {
        glbCurrentAction.fadeOut(0.2);
      }
      glbCurrentAction = nextAction;
    };

    // NEVER flash the old blocky cube hero while a rigged `.glb` hero is downloading!
    // Instead, show a sleek Fortnite Hologram Beam on the podium for the split second while `.glb` loads.
    const expectsGlb = hasGlbModelForHero(hero.id);
    if (expectsGlb) {
      bodyPivot.visible = false;
      leftLegPivot.visible = false;
      rightLegPivot.visible = false;
    }
    const loadingBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.85, 2.2, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: palette.accent,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
      })
    );
    loadingBeam.position.y = 1.1;
    loadingBeam.visible = expectsGlb;
    podiumGroup.add(loadingBeam);

    void loadGlbHeroInstance(hero.id, 1.95).then((inst) => {
      if (disposed) return;
      loadingBeam.visible = false;
      if (!inst) {
        // Offline fallback only if `.glb` failed to load
        bodyPivot.visible = true;
        leftLegPivot.visible = true;
        rightLegPivot.visible = true;
        return;
      }
      glbInstance = inst;
      bodyPivot.visible = false;
      leftLegPivot.visible = false;
      rightLegPivot.visible = false;
      heroRoot.add(inst.group);
      playGlbClip(pickGlbIdleClip(inst.clips));
    });

    // Fortnite Squad Lobby: render up to 2 live teammates standing on flanking glowing podiums!
    const squadMixers: THREE.AnimationMixer[] = [];
    const squadSlots = [-1.75, 1.75];
    squadHeroIds.slice(0, 2).forEach((sqHeroId, idx) => {
      const sx = squadSlots[idx];
      const spGroup = new THREE.Group();
      spGroup.position.set(sx, 0, -0.55);
      const spBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.82, 0.92, 0.14, 24),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.7 })
      );
      spBase.position.y = -0.07;
      spGroup.add(spBase);
      const spRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.78, 0.03, 10, 32),
        new THREE.MeshBasicMaterial({ color: 0x34d399 })
      );
      spRing.rotation.x = Math.PI / 2;
      spRing.position.y = 0.01;
      spGroup.add(spRing);
      scene.add(spGroup);

      void loadGlbHeroInstance(sqHeroId, 1.85).then((sqInst) => {
        if (!sqInst || disposed) return;
        sqInst.group.scale.setScalar(0.86);
        sqInst.group.rotation.y = sx < 0 ? 0.25 : -0.25;
        spGroup.add(sqInst.group);
        const idle = pickGlbIdleClip(sqInst.clips);
        if (idle) sqInst.mixer.clipAction(idle).play();
        squadMixers.push(sqInst.mixer);
      });
    });

    // Live Resize sync (adapts smoothly when Skins Carousel / Emotes Bar opens WITHOUT destroying WebGL or cancelling GLB loads!)
    const syncSize = () => {
      if (!container) return;
      const w = Math.max(220, container.clientWidth || 320);
      const liveH = Math.max(150, container.clientHeight || h);
      camera.aspect = w / liveH;
      camera.updateProjectionMatrix();
      renderer.setSize(w, liveH);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
    ro?.observe(container);

    // 60FPS Animation Loop (Idle + 5 Articulated 3D Emote Dances + Smart Follow-Camera so Jump NEVER clips head!)
    let rafId = 0;
    let prevNow = performance.now();
    let smoothLookY = baseLookY;
    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) * 0.001));
      prevNow = now;
      const t = now * 0.001;
      const em = emoteRef.current;
      const emAge = (now - em.startedAt) * 0.001;
      const emActive = em.startedAt > 0 && emAge < 2.2;

      if (loadingBeam.visible) {
        loadingBeam.rotation.y = t * 3.2;
        (loadingBeam.material as THREE.MeshBasicMaterial).opacity = 0.2 + Math.sin(t * 7) * 0.12;
      }
      if (glbInstance) {
        glbInstance.mixer.update(dt);
        if (emActive && lastPlayedEmoteStart !== em.startedAt) {
          lastPlayedEmoteStart = em.startedAt;
          playGlbClip(pickGlbEmoteClip(glbInstance.clips, em.id), true);
        } else if (!emActive && lastPlayedEmoteStart > 0) {
          lastPlayedEmoteStart = -1;
          playGlbClip(pickGlbIdleClip(glbInstance.clips), false);
        }
      }
      for (const sm of squadMixers) sm.update(dt);

      // Reset transforms smoothly
      heroRoot.position.set(0, 0, 0);
      heroRoot.rotation.set(0, dragRef.current.userYaw + Math.sin(t * 0.9) * 0.18, 0);
      bodyPivot.position.y = 0.96 + Math.sin(t * 2.6) * 0.025;
      bodyPivot.rotation.set(0, 0, 0);
      headPivot.rotation.set(0, Math.sin(t * 1.4) * 0.08, 0);
      leftArmPivot.rotation.set(0.12, 0, 0.14);
      rightArmPivot.rotation.set(-0.22, 0, -0.14);
      leftLegPivot.rotation.set(0, 0, 0);
      rightLegPivot.rotation.set(0, 0, 0);
      (auraRing.material as THREE.MeshBasicMaterial).opacity = 0;

      if (capeMesh) {
        capeMesh.rotation.x = 0.16 + Math.sin(t * 3.2) * 0.07;
      }

      if (emActive) {
        if (em.id === 'victory_dance') {
          const beat = emAge * 10;
          heroRoot.position.y = Math.abs(Math.sin(beat)) * 0.28;
          heroRoot.rotation.y = dragRef.current.userYaw + emAge * Math.PI * 1.8;
          leftArmPivot.rotation.z = 2.4 + Math.sin(beat) * 0.45;
          rightArmPivot.rotation.z = -2.4 - Math.sin(beat) * 0.45;
          leftLegPivot.rotation.x = Math.sin(beat) * 0.55;
          rightLegPivot.rotation.x = -Math.sin(beat) * 0.55;
          bodyPivot.rotation.z = Math.sin(beat * 0.5) * 0.14;
        } else if (em.id === 'super_charge') {
          const lift = Math.min(1, emAge * 1.8);
          heroRoot.position.y = lift * 0.36 + Math.sin(emAge * 24) * 0.03;
          leftArmPivot.rotation.z = 1.45;
          rightArmPivot.rotation.z = -1.45;
          leftArmPivot.rotation.x = -0.5;
          rightArmPivot.rotation.x = -0.5;
          headPivot.rotation.x = -0.25;
          const auraMat = auraRing.material as THREE.MeshBasicMaterial;
          auraMat.opacity = 0.78;
          const sc = 0.75 + ((emAge * 1.8) % 1.0) * 1.1;
          auraRing.scale.set(sc, sc, 1);
          auraRing.position.y = 0.3 + ((emAge * 1.8) % 1.0) * 1.2;
        } else if (em.id === 'rock_star') {
          const strum = emAge * 16;
          leftLegPivot.rotation.z = 0.2;
          rightLegPivot.rotation.z = -0.2;
          headPivot.rotation.x = Math.sin(strum * 0.5) * 0.35;
          bodyPivot.rotation.z = Math.sin(strum * 0.25) * 0.16;
          leftArmPivot.rotation.set(-1.1, 0.3, 0.55);
          rightArmPivot.rotation.set(-0.9 + Math.sin(strum) * 0.45, -0.4, -0.4);
        } else if (em.id === 'ninja_flip') {
          const p = Math.min(1, emAge / 1.15);
          const arc = Math.sin(p * Math.PI);
          // Rigged GLB already has its own skeletal jump height, so add a smooth controlled lift (zero double-jump clipping!)
          heroRoot.position.y = arc * (glbInstance ? 0.48 : 0.88);
          bodyPivot.rotation.x = p * Math.PI * 2;
          leftArmPivot.rotation.z = 0.9;
          rightArmPivot.rotation.z = -0.9;
          leftLegPivot.rotation.x = arc * 0.9;
          rightLegPivot.rotation.x = -arc * 0.5;
        } else if (em.id === 'royal_salute') {
          const bow = Math.sin(Math.min(1, emAge / 1.6) * Math.PI);
          bodyPivot.rotation.x = bow * 0.28;
          rightArmPivot.rotation.set(-2.2 * bow, 0, -0.35);
          leftArmPivot.rotation.set(0.25 * bow, 0, 0.25);
          const auraMat = auraRing.material as THREE.MeshBasicMaterial;
          auraMat.opacity = 0.55 * bow;
          auraRing.scale.set(1.15, 1.15, 1);
          auraRing.position.y = 1.65;
        }
      }

      // Orbiting stage particles
      orbMeshes.forEach((orb, idx) => {
        const ang = t * 1.4 + (idx * Math.PI * 2) / orbMeshes.length;
        const rad = 1.02 + Math.sin(t * 2 + idx) * 0.12;
        orb.position.set(Math.cos(ang) * rad, 0.25 + Math.sin(t * 2.4 + idx) * 0.28, Math.sin(ang) * rad);
      });

      // Smart Fortnite Follow-Camera: smoothly tilts upward during any jump/flip so the Hero's head NEVER clips without shrinking the Hero!
      const jumpLift = heroRoot.position.y + (emActive && em.id === 'ninja_flip' && glbInstance ? 0.45 : 0);
      const targetCamY = baseCamY + jumpLift * 0.72;
      const targetLookY = baseLookY + jumpLift * 0.85;
      camera.position.y += (targetCamY - camera.position.y) * 0.16;
      smoothLookY += (targetLookY - smoothLookY) * 0.16;
      camera.lookAt(0, smoothLookY, 0);

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      renderer.dispose();
    };
    // Key ONLY on hero.id and squadHeroIds (NEVER on `height`, so opening drawers never cancels GLB loads!)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hero.id, squadHeroIds.join(',')]);

  return (
    <div
      ref={containerRef}
      onPointerDown={(e) => {
        dragRef.current.dragging = true;
        dragRef.current.lastX = e.clientX;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.dragging) return;
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        dragRef.current.userYaw += dx * 0.014;
      }}
      onPointerUp={() => {
        dragRef.current.dragging = false;
      }}
      onPointerCancel={() => {
        dragRef.current.dragging = false;
      }}
      title="גרור באצבע לסובב 360°"
      style={{
        width: '100%',
        height: `${height}px`,
        cursor: 'grab',
        touchAction: 'none',
        position: 'relative',
      }}
    />
  );
};

export default RobloxAvatar3DStage;
