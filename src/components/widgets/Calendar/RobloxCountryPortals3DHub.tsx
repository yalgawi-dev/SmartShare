'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { getRescueCountryMeta } from '@/utils/kidsAdventureEngine';
import { getArenaHeroById } from '@/utils/kidsArenaCatalog';
import { build3DParkedJeepMesh, getHero3DVisualSpec } from '@/utils/kidsAdventure3dMeshes';
import {
  loadGlbHeroInstance,
  pickGlbIdleClip,
  pickGlbRunClip,
  type LoadedGlbHeroInstance,
} from '@/utils/kidsGlbHeroLoader';
import { playDragonFireMatchSound, playUiTapSound } from '@/utils/kidsSoundEngine';

interface RobloxCountryPortals3DHubProps {
  activeHeroId: string;
  selectedStage: number;
  onEnterCountryGate: (stageNum: number) => void;
  onBackToStage?: () => void;
}

const PORTAL_STAGES: Array<{ stage: number; color: number; hex: string }> = [
  { stage: 1, color: 0x10b981, hex: '#10b981' }, // Amazon
  { stage: 2, color: 0xf59e0b, hex: '#f59e0b' }, // Egypt
  { stage: 3, color: 0x38bdf8, hex: '#38bdf8' }, // Iceland
  { stage: 4, color: 0xef4444, hex: '#ef4444' }, // Japan
  { stage: 5, color: 0xa855f7, hex: '#a855f7' }, // Star City
  { stage: 6, color: 0x06b6d4, hex: '#06b6d4' }, // Coral Ocean
];

function createTerminalFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, 256, 256);
    // Crisp marble airport terminal tiles
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillRect(128, 128, 128, 128);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, 125, 125);
    ctx.strokeRect(129.5, 1.5, 125, 125);
    ctx.strokeRect(1.5, 129.5, 125, 125);
    ctx.strokeRect(129.5, 129.5, 125, 125);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  return tex;
}

function createGateSignSprite(flag: string, title: string, accentHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 148;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(14, 14, 484, 120, 32);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px "Heebo", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${flag} ${title}`, 256, 78);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.3, 1.24, 1);
  return sprite;
}

/**
 * International 3D Rescue Airport Terminal Plaza (Rules 6, 8, 13).
 * - Bright sunlit marble terminal floor with glowing runways to 6 3D Country Departure Gates (360°).
 * - Flying Rescue Airplane overhead + Fluffy Sky Clouds + Drivable Airport Shuttle Vehicle!
 * - Supports ALL 3 controls simultaneously: Joystick + Tap-to-Walk on floor + Drag 360° Orbit Camera!
 */
export const RobloxCountryPortals3DHub: React.FC<RobloxCountryPortals3DHubProps> = ({
  activeHeroId,
  selectedStage,
  onEnterCountryGate,
  onBackToStage,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onEnterRef = useRef(onEnterCountryGate);
  onEnterRef.current = onEnterCountryGate;
  const joyVecRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);
  const drivingCarRef = useRef<boolean>(false);
  const [drivingCar, setDrivingCar] = useState(false);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [enteringCountry, setEnteringCountry] = useState<string | null>(null);

  useEffect(() => {
    drivingCarRef.current = drivingCar;
  }, [drivingCar]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(280, container.clientWidth || 360);
    const height = Math.max(260, container.clientHeight || 380);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x38bdf8); // Bright sunlit airport sky blue!
    scene.fog = new THREE.Fog(0x7dd3fc, 38, 86);

    const camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 140);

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
    renderer.toneMappingExposure = 1.12;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Bright Daylight Terminal Studio Lighting
    scene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.35));
    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.5);
    sunLight.position.set(16, 28, 18);
    scene.add(sunLight);

    // Bright Marble Airport Terminal Floor (Radius 23m)
    const floorTex = createTerminalFloorTexture();
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(23, 24, 0.7, 56),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.38, metalness: 0.12 })
    );
    floor.position.y = -0.35;
    scene.add(floor);

    // Center Departure Concierge Pad + Glowing Ring
    const innerPad = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 6.0, 0.12, 40),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.4 })
    );
    innerPad.position.y = 0.02;
    scene.add(innerPad);

    const centerRing = new THREE.Mesh(
      new THREE.TorusGeometry(5.8, 0.16, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9 })
    );
    centerRing.rotation.x = Math.PI / 2;
    centerRing.position.y = 0.09;
    scene.add(centerRing);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(22.2, 0.24, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.08;
    scene.add(outerRing);

    // Fluffy White Sky Clouds drifting high above the Airport Terminal
    const clouds: THREE.Group[] = [];
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    for (let i = 0; i < 8; i++) {
      const cg = new THREE.Group();
      const ang = (i / 8) * Math.PI * 2;
      cg.position.set(Math.cos(ang) * 28, 13 + (i % 3) * 2.5, Math.sin(ang) * 28);
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(2.1 - p * 0.35, 10, 8), cloudMat);
        puff.position.set((p - 1) * 1.9, (p % 2) * 0.5, 0);
        cg.add(puff);
      }
      scene.add(cg);
      clouds.push(cg);
    }

    // Overhead Flying Rescue Airplane circling above the Terminal!
    const skyPlane = new THREE.Group();
    const pBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.55, 3.6, 10),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.4 })
    );
    pBody.rotation.x = Math.PI / 2;
    skyPlane.add(pBody);
    const pWings = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.14, 1.1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })
    );
    skyPlane.add(pWings);
    const pTail = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 1.15, 0.85),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
    );
    pTail.position.set(0, 0.65, -1.5);
    skyPlane.add(pTail);
    scene.add(skyPlane);

    // Build 6 International 3D Departure Portal Gates + Warm Lamp Posts around 360°!
    const gates: Array<{
      stage: number;
      country: string;
      pos: THREE.Vector3;
      vortex: THREE.Mesh;
    }> = [];

    const gateRadius = 16.2;
    PORTAL_STAGES.forEach((ps, idx) => {
      const cm = getRescueCountryMeta(ps.stage);
      const angle = (idx / PORTAL_STAGES.length) * Math.PI * 2 - Math.PI / 2;
      const gx = Math.cos(angle) * gateRadius;
      const gz = Math.sin(angle) * gateRadius;

      // Glowing Departure Runway Carpet leading from Center Plaza to Gate
      const pathLen = gateRadius - 6.2;
      const path = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.05, pathLen),
        new THREE.MeshStandardMaterial({ color: ps.color, emissive: ps.color, emissiveIntensity: 0.25, roughness: 0.5 })
      );
      path.position.set(Math.cos(angle) * (6.0 + pathLen / 2), 0.03, Math.sin(angle) * (6.0 + pathLen / 2));
      path.lookAt(0, 0.03, 0);
      scene.add(path);

      // Sleek Airport Lamp Post between gates
      const lampAngle = angle + Math.PI / PORTAL_STAGES.length;
      const lampPost = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.16, 4.6, 8),
        new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.3 })
      );
      lampPost.position.set(Math.cos(lampAngle) * 14.2, 2.3, Math.sin(lampAngle) * 14.2);
      scene.add(lampPost);
      const lampBulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.38, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      lampBulb.position.set(Math.cos(lampAngle) * 14.2, 4.75, Math.sin(lampAngle) * 14.2);
      scene.add(lampBulb);

      const gateGroup = new THREE.Group();
      gateGroup.position.set(gx, 0, gz);
      gateGroup.lookAt(0, 0, 0);

      const isCurrent = selectedStage === ps.stage;
      const archMat = new THREE.MeshStandardMaterial({
        color: isCurrent ? 0xfacc15 : ps.color,
        emissive: ps.color,
        emissiveIntensity: isCurrent ? 0.85 : 0.48,
        roughness: 0.25,
        metalness: 0.55,
      });

      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.26, 12, 32, Math.PI * 1.12), archMat);
      ring.position.y = 2.15;
      ring.rotation.z = -Math.PI * 0.06;
      gateGroup.add(ring);

      const tunnelWall = new THREE.Mesh(
        new THREE.CylinderGeometry(2.15, 2.15, 2.3, 18, 1, true, 0, Math.PI),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: ps.color,
          emissiveIntensity: 0.22,
          side: THREE.DoubleSide,
          roughness: 0.5,
        })
      );
      tunnelWall.rotation.z = Math.PI / 2;
      tunnelWall.rotation.y = Math.PI / 2;
      tunnelWall.position.set(0, 2.15, -1.15);
      gateGroup.add(tunnelWall);

      const pillarGeo = new THREE.BoxGeometry(0.55, 2.95, 0.72);
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.25 });
      const pL = new THREE.Mesh(pillarGeo, pillarMat);
      pL.position.set(-2.1, 1.48, 0);
      gateGroup.add(pL);
      const pR = pL.clone();
      pR.position.x = 2.1;
      gateGroup.add(pR);

      const vortex = new THREE.Mesh(
        new THREE.CircleGeometry(1.9, 28),
        new THREE.MeshBasicMaterial({
          color: ps.color,
          transparent: true,
          opacity: 0.74,
          side: THREE.DoubleSide,
        })
      );
      vortex.position.set(0, 2.15, -0.06);
      gateGroup.add(vortex);

      const sign = createGateSignSprite(cm.flag, cm.shortName, ps.hex);
      sign.position.set(0, 4.85, 0);
      gateGroup.add(sign);

      scene.add(gateGroup);
      gates.push({
        stage: ps.stage,
        country: `${cm.flag} ${cm.country}`,
        pos: new THREE.Vector3(gx, 0, gz),
        vortex,
      });
    });

    // Parked Airport Shuttle Vehicle in the Plaza + Drivable Vehicle mounted under Hero!
    const parkedShuttle = build3DParkedJeepMesh();
    parkedShuttle.position.set(3.4, 0, 1.5);
    parkedShuttle.rotation.y = -0.6;
    scene.add(parkedShuttle);

    const heroDef = getArenaHeroById(activeHeroId);
    const heroSpec = getHero3DVisualSpec(heroDef.id, heroDef.accentColor);
    const heroRoot = new THREE.Group();
    heroRoot.position.set(0, 0, 0);
    scene.add(heroRoot);

    const heroShuttle = build3DParkedJeepMesh();
    heroShuttle.visible = false;
    heroRoot.add(heroShuttle);

    const playerHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1.05, 28),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.88, side: THREE.DoubleSide })
    );
    playerHalo.rotation.x = -Math.PI / 2;
    playerHalo.position.y = 0.11;
    heroRoot.add(playerHalo);

    const holoBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.55, 2.1, 14),
      new THREE.MeshBasicMaterial({ color: heroSpec.accent, transparent: true, opacity: 0.45 })
    );
    holoBeam.position.y = 1.05;
    heroRoot.add(holoBeam);

    let glbInst: LoadedGlbHeroInstance | null = null;
    let idleAct: THREE.AnimationAction | null = null;
    let runAct: THREE.AnimationAction | null = null;
    let isRunning = false;
    let disposed = false;

    void loadGlbHeroInstance(heroDef.id, 2.1).then((inst) => {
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

    // Tap-to-Walk Glowing Target Ring (works alongside Joystick + 360° Drag Orbit!)
    const walkRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.78, 24),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    walkRing.rotation.x = -Math.PI / 2;
    walkRing.position.y = 0.08;
    walkRing.visible = false;
    scene.add(walkRing);

    const tapTarget = new THREE.Vector3();
    let hasTapTarget = false;
    const raycaster = new THREE.Raycaster();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitVec = new THREE.Vector3();

    let cameraYaw = 0;
    let dragPointerId: number | null = null;
    let startPointerX = 0;
    let startPointerY = 0;
    let startPointerTime = 0;
    let lastDragX = 0;
    let totalDragDist = 0;
    let enteredGate = false;
    const openedAt = performance.now();

    const onDown = (e: PointerEvent) => {
      if (enteredGate) return;
      dragPointerId = e.pointerId;
      startPointerX = e.clientX;
      startPointerY = e.clientY;
      startPointerTime = performance.now();
      lastDragX = e.clientX;
      totalDragDist = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return;
      const dx = e.clientX - lastDragX;
      lastDragX = e.clientX;
      totalDragDist += Math.hypot(e.clientX - startPointerX, e.clientY - startPointerY) * 0.25 + Math.abs(dx);
      if (totalDragDist > 8) {
        cameraYaw -= dx * 0.0095;
      }
    };
    const onUp = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return;
      dragPointerId = null;
      const elapsed = performance.now() - startPointerTime;
      const moveDist = Math.hypot(e.clientX - startPointerX, e.clientY - startPointerY);
      // Short clean tap (< 10px drag, > 450ms after open) -> Tap-to-Walk to that spot on the floor!
      if (moveDist < 10 && elapsed < 280 && performance.now() - openedAt > 450 && !enteredGate) {
        const rect = renderer.domElement.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(ndc, camera);
        if (raycaster.ray.intersectPlane(groundPlane, hitVec)) {
          const distFromCenter = Math.hypot(hitVec.x, hitVec.z);
          if (distFromCenter > 20.0) {
            hitVec.x = (hitVec.x / distFromCenter) * 20.0;
            hitVec.z = (hitVec.z / distFromCenter) * 20.0;
          }
          tapTarget.set(hitVec.x, 0, hitVec.z);
          hasTapTarget = true;
          walkRing.position.set(hitVec.x, 0.1, hitVec.z);
          walkRing.visible = true;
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

    let rafId = 0;
    let prevNow = performance.now();
    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, (now - prevNow) / 1000);
      prevNow = now;
      const t = now * 0.001;

      // Animate overhead Rescue Airplane & drifting clouds
      const pAng = t * 0.35;
      skyPlane.position.set(Math.cos(pAng) * 20, 12.5, Math.sin(pAng) * 20);
      skyPlane.rotation.set(0, -pAng, 0.18);
      clouds.forEach((cl, i) => {
        cl.position.y = 13 + (i % 3) * 2.5 + Math.sin(t * 0.6 + i) * 0.35;
      });

      for (const g of gates) {
        g.vortex.rotation.z = t * 1.9;
        const sc = 0.94 + Math.sin(t * 4 + g.stage) * 0.06;
        g.vortex.scale.set(sc, sc, 1);
      }

      const isCar = drivingCarRef.current;
      heroShuttle.visible = isCar;
      parkedShuttle.visible = !isCar;
      if (glbInst) {
        glbInst.group.position.y = isCar ? 0.55 : 0;
      }

      const moveSpeed = (isCar ? 16.5 : 10.5) * dt;
      const j = joyVecRef.current;
      const mag = Math.hypot(j.dx, j.dy);
      let movingNow = false;
      if (mag > 0.08 && !enteredGate) {
        hasTapTarget = false;
        walkRing.visible = false;
        movingNow = true;
        const fwdX = -Math.sin(cameraYaw);
        const fwdZ = -Math.cos(cameraYaw);
        const rightX = Math.cos(cameraYaw);
        const rightZ = -Math.sin(cameraYaw);
        const moveX = rightX * j.dx + fwdX * (-j.dy);
        const moveZ = rightZ * j.dx + fwdZ * (-j.dy);
        heroRoot.position.x += moveX * moveSpeed;
        heroRoot.position.z += moveZ * moveSpeed;
        heroRoot.rotation.y = Math.atan2(moveX, moveZ);
      } else if (hasTapTarget && !enteredGate) {
        const dx = tapTarget.x - heroRoot.position.x;
        const dz = tapTarget.z - heroRoot.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.4) {
          movingNow = true;
          const step = Math.min(dist, moveSpeed);
          heroRoot.position.x += (dx / dist) * step;
          heroRoot.position.z += (dz / dist) * step;
          heroRoot.rotation.y = Math.atan2(dx, dz);
        } else {
          hasTapTarget = false;
          walkRing.visible = false;
        }
      }

      const distFromCenter = Math.hypot(heroRoot.position.x, heroRoot.position.z);
      if (distFromCenter > 20.5) {
        heroRoot.position.x = (heroRoot.position.x / distFromCenter) * 20.5;
        heroRoot.position.z = (heroRoot.position.z / distFromCenter) * 20.5;
      }

      if (!enteredGate) {
        for (const g of gates) {
          if (Math.hypot(heroRoot.position.x - g.pos.x, heroRoot.position.z - g.pos.z) < 2.25) {
            enteredGate = true;
            playDragonFireMatchSound(4);
            setEnteringCountry(g.country);
            window.setTimeout(() => {
              if (!disposed) onEnterRef.current(g.stage);
            }, 380);
            break;
          }
        }
      }

      if (glbInst) {
        glbInst.mixer.update(dt);
        const shouldRun = movingNow && !isCar;
        if (shouldRun !== isRunning) {
          isRunning = shouldRun;
          if (shouldRun && runAct) {
            runAct.reset().fadeIn(0.12).play();
            idleAct?.fadeOut(0.12);
          } else if (!shouldRun && idleAct) {
            idleAct.reset().fadeIn(0.12).play();
            runAct?.fadeOut(0.12);
          }
        }
      }

      const camDist = 11.4;
      const camHeight = 6.3;
      const targetCamX = heroRoot.position.x + Math.sin(cameraYaw) * camDist;
      const targetCamZ = heroRoot.position.z + Math.cos(cameraYaw) * camDist;
      camera.position.x += (targetCamX - camera.position.x) * 0.16;
      camera.position.y += (camHeight - camera.position.y) * 0.16;
      camera.position.z += (targetCamZ - camera.position.z) * 0.16;
      camera.lookAt(
        heroRoot.position.x - Math.sin(cameraYaw) * 4.0,
        2.1,
        heroRoot.position.z - Math.cos(cameraYaw) * 4.0
      );

      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      floorTex.dispose();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onUp);
      renderer.dispose();
    };
  }, [activeHeroId, selectedStage]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', touchAction: 'none' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%', touchAction: 'none' }} />

      {onBackToStage && (
        <button
          type="button"
          onClick={() => {
            playUiTapSound();
            onBackToStage();
          }}
          style={{
            position: 'absolute',
            top: 'max(10px, env(safe-area-inset-top))',
            right: '12px',
            zIndex: 15,
            border: '1.5px solid rgba(255,255,255,0.45)',
            borderRadius: '999px',
            padding: '6px 14px',
            background: 'rgba(15,23,42,0.84)',
            color: '#ffffff',
            fontSize: '0.78rem',
            fontWeight: 900,
            cursor: 'pointer',
          }}
        >
          🎭 חזור לבמה
        </button>
      )}

      {/* 1-Tap Airport Shuttle Car Toggle! */}
      <button
        type="button"
        onClick={() => {
          playUiTapSound();
          setDrivingCar((v) => !v);
        }}
        style={{
          position: 'absolute',
          bottom: 'max(22px, env(safe-area-inset-bottom))',
          right: '18px',
          zIndex: 15,
          border: drivingCar ? '2px solid #fb923c' : '2px solid #facc15',
          borderRadius: '999px',
          padding: '10px 16px',
          background: drivingCar ? 'rgba(234,88,12,0.92)' : 'rgba(15,23,42,0.88)',
          color: '#ffffff',
          fontSize: '0.82rem',
          fontWeight: 900,
          cursor: 'pointer',
          boxShadow: '0 8px 20px rgba(0,0,0,0.4)',
        }}
      >
        {drivingCar ? '🚪 צא מהרכב' : '🚙 סע ברכב הטרמינל'}
      </button>

      <div
        style={{
          position: 'absolute',
          top: 'max(10px, env(safe-area-inset-top))',
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(15, 23, 42, 0.84)',
          border: '1px solid rgba(125,211,252,0.5)',
          borderRadius: '999px',
          padding: '5px 14px',
          color: '#e0f2fe',
          fontSize: '0.72rem',
          fontWeight: 900,
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
        }}
      >
        {enteringCountry ? `✈️ ממריא אל ${enteringCountry}...` : '✈️ טרמינל המדינות • 🕹️ ג׳ויסטיק / הקשה להליכה • גרור ל-360°'}
      </div>

      {/* Left-Side Free-Roam Movement Joystick */}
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
          zIndex: 15,
          width: '94px',
          height: '94px',
          borderRadius: '50%',
          border: '2.5px solid rgba(255,255,255,0.55)',
          background: 'rgba(15, 23, 42, 0.48)',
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
            border: '2px solid #38bdf8',
            boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
};
