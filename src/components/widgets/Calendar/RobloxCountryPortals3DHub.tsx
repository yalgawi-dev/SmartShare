'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { getRescueCountryMeta } from '@/utils/kidsAdventureEngine';
import { getArenaHeroById } from '@/utils/kidsArenaCatalog';
import { getHero3DVisualSpec } from '@/utils/kidsAdventure3dMeshes';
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

function createGateSignSprite(flag: string, title: string, accentHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 148;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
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
  sprite.scale.set(4.2, 1.2, 1);
  return sprite;
}

/**
 * Real Spacious 360° Walkable Roblox Country Portal Plaza (Rules 6, 8, 13).
 * - Bright, spacious circular plaza with 6 walk-through 3D Country Portal Tunnels all around (360°).
 * - Left thumb joystick walks freely anywhere in the plaza (ZERO accidental auto-walks!).
 * - Drag anywhere on screen to orbit the camera 360° around the plaza to see every country gate!
 * - Walk physically through any glowing country gate to warp straight into that country!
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
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [enteringCountry, setEnteringCountry] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(280, container.clientWidth || 360);
    const height = Math.max(260, container.clientHeight || 380);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1d4ed8); // Bright cheerful Roblox sky blue!
    scene.fog = new THREE.Fog(0x1d4ed8, 34, 78);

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
    renderer.toneMappingExposure = 1.18;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Bright Daylight Plaza Lighting (high contrast so Hero & Gates pop clearly!)
    scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x334155, 1.35));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.45);
    dirLight.position.set(12, 22, 14);
    scene.add(dirLight);

    // Spacious Bright Circular 3D Hub Plaza Floor (Radius 22m — plenty of room to roam with friends!)
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(22, 23, 0.6, 48),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.18 })
    );
    floor.position.y = -0.3;
    scene.add(floor);

    const innerPad = new THREE.Mesh(
      new THREE.CylinderGeometry(6.2, 6.5, 0.12, 36),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 })
    );
    innerPad.position.y = 0.02;
    scene.add(innerPad);

    const centerRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.3, 0.14, 8, 44),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    centerRing.rotation.x = Math.PI / 2;
    centerRing.position.y = 0.09;
    scene.add(centerRing);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(21.2, 0.2, 8, 60),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.65 })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.08;
    scene.add(outerRing);

    // Build 6 Walk-Through 3D Country Portal Tunnels spaced evenly around the 360° Plaza!
    const gates: Array<{
      stage: number;
      country: string;
      pos: THREE.Vector3;
      vortex: THREE.Mesh;
    }> = [];

    const gateRadius = 15.8;
    PORTAL_STAGES.forEach((ps, idx) => {
      const cm = getRescueCountryMeta(ps.stage);
      const angle = (idx / PORTAL_STAGES.length) * Math.PI * 2 - Math.PI / 2;
      const gx = Math.cos(angle) * gateRadius;
      const gz = Math.sin(angle) * gateRadius;

      // Glowing walkway path from center plaza to each Country Gate!
      const pathLen = gateRadius - 6.8;
      const path = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.06, pathLen),
        new THREE.MeshStandardMaterial({ color: ps.color, emissive: ps.color, emissiveIntensity: 0.28, roughness: 0.6 })
      );
      path.position.set(Math.cos(angle) * (6.4 + pathLen / 2), 0.03, Math.sin(angle) * (6.4 + pathLen / 2));
      path.lookAt(0, 0.03, 0);
      scene.add(path);

      const gateGroup = new THREE.Group();
      gateGroup.position.set(gx, 0, gz);
      gateGroup.lookAt(0, 0, 0);

      const isCurrent = selectedStage === ps.stage;
      const archMat = new THREE.MeshStandardMaterial({
        color: isCurrent ? 0xfacc15 : ps.color,
        emissive: ps.color,
        emissiveIntensity: isCurrent ? 0.9 : 0.5,
        roughness: 0.25,
        metalness: 0.55,
      });

      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.26, 12, 32, Math.PI * 1.12), archMat);
      ring.position.y = 2.1;
      ring.rotation.z = -Math.PI * 0.06;
      gateGroup.add(ring);

      const tunnelWall = new THREE.Mesh(
        new THREE.CylinderGeometry(2.1, 2.1, 2.2, 18, 1, true, 0, Math.PI),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: ps.color,
          emissiveIntensity: 0.26,
          side: THREE.DoubleSide,
          roughness: 0.5,
        })
      );
      tunnelWall.rotation.z = Math.PI / 2;
      tunnelWall.rotation.y = Math.PI / 2;
      tunnelWall.position.set(0, 2.1, -1.1);
      gateGroup.add(tunnelWall);

      const pillarGeo = new THREE.BoxGeometry(0.55, 2.9, 0.72);
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.3 });
      const pL = new THREE.Mesh(pillarGeo, pillarMat);
      pL.position.set(-2.05, 1.45, 0);
      gateGroup.add(pL);
      const pR = pL.clone();
      pR.position.x = 2.05;
      gateGroup.add(pR);

      const vortex = new THREE.Mesh(
        new THREE.CircleGeometry(1.85, 28),
        new THREE.MeshBasicMaterial({
          color: ps.color,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
        })
      );
      vortex.position.set(0, 2.1, -0.06);
      gateGroup.add(vortex);

      const sign = createGateSignSprite(cm.flag, cm.shortName, ps.hex);
      sign.position.set(0, 4.75, 0);
      gateGroup.add(sign);

      scene.add(gateGroup);
      gates.push({
        stage: ps.stage,
        country: `${cm.flag} ${cm.country}`,
        pos: new THREE.Vector3(gx, 0, gz),
        vortex,
      });
    });

    // Walkable Player 3D Hero in the Center of the Plaza with Bright Visibility Halo Ring!
    const heroDef = getArenaHeroById(activeHeroId);
    const heroSpec = getHero3DVisualSpec(heroDef.id, heroDef.accentColor);
    const heroRoot = new THREE.Group();
    heroRoot.position.set(0, 0, 0);
    scene.add(heroRoot);

    const playerHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1.05, 28),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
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

    // 360° Free Orbit Camera by Dragging Anywhere on Screen!
    let cameraYaw = 0; // 0 looks straight toward North gate (Amazon)
    let dragPointerId: number | null = null;
    let lastDragX = 0;
    let enteredGate = false;

    const onDown = (e: PointerEvent) => {
      dragPointerId = e.pointerId;
      lastDragX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return;
      const dx = e.clientX - lastDragX;
      lastDragX = e.clientX;
      cameraYaw -= dx * 0.0095;
    };
    const onUp = (e: PointerEvent) => {
      if (dragPointerId === e.pointerId) dragPointerId = null;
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

      for (const g of gates) {
        g.vortex.rotation.z = t * 1.9;
        const sc = 0.94 + Math.sin(t * 4 + g.stage) * 0.06;
        g.vortex.scale.set(sc, sc, 1);
      }

      // Camera-Relative Joystick Movement (like Roblox 3rd-person! Walk freely anywhere!)
      const j = joyVecRef.current;
      const mag = Math.hypot(j.dx, j.dy);
      let movingNow = false;
      if (mag > 0.08 && !enteredGate) {
        movingNow = true;
        // Forward is -cos(cameraYaw) in Z, -sin(cameraYaw) in X
        const fwdX = -Math.sin(cameraYaw);
        const fwdZ = -Math.cos(cameraYaw);
        const rightX = Math.cos(cameraYaw);
        const rightZ = -Math.sin(cameraYaw);
        const moveX = rightX * j.dx + fwdX * (-j.dy);
        const moveZ = rightZ * j.dx + fwdZ * (-j.dy);
        const speed = 10.5 * dt;
        heroRoot.position.x += moveX * speed;
        heroRoot.position.z += moveZ * speed;
        const distFromCenter = Math.hypot(heroRoot.position.x, heroRoot.position.z);
        if (distFromCenter > 19.8) {
          heroRoot.position.x = (heroRoot.position.x / distFromCenter) * 19.8;
          heroRoot.position.z = (heroRoot.position.z / distFromCenter) * 19.8;
        }
        heroRoot.rotation.y = Math.atan2(moveX, moveZ);
      }

      // Only enter a Country Gate when Hero physically walks through its doorway!
      if (!enteredGate) {
        for (const g of gates) {
          if (Math.hypot(heroRoot.position.x - g.pos.x, heroRoot.position.z - g.pos.z) < 2.2) {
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

      // Smooth 360° Roblox Orbit Follow Camera behind Hero!
      const camDist = 11.2;
      const camHeight = 6.2;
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

      {/* Optional Back to Hero Stage button when opened full-screen */}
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
            border: '1.5px solid rgba(255,255,255,0.35)',
            borderRadius: '999px',
            padding: '6px 14px',
            background: 'rgba(15,23,42,0.82)',
            color: '#ffffff',
            fontSize: '0.78rem',
            fontWeight: 900,
            cursor: 'pointer',
          }}
        >
          🎭 חזור לבמה
        </button>
      )}

      {/* Subtle Bottom Instruction Pill */}
      <div
        style={{
          position: 'absolute',
          top: 'max(10px, env(safe-area-inset-top))',
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(15, 23, 42, 0.82)',
          border: '1px solid rgba(125,211,252,0.5)',
          borderRadius: '999px',
          padding: '5px 14px',
          color: '#e0f2fe',
          fontSize: '0.74rem',
          fontWeight: 900,
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
        }}
      >
        {enteringCountry ? `🌀 משתגר אל ${enteringCountry}...` : '🕹️ לך בג׳ויסטיק לשער מדינה • 👆 גרור לסובב 360°'}
      </div>

      {/* Left-Side Free-Roam Movement Joystick (Zero accidental gate runs!) */}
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
          border: '2.5px solid rgba(255,255,255,0.45)',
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
            border: '2px solid #38bdf8',
            boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
};
