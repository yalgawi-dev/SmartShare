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
    // Pill sign board
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(14, 14, 484, 120, 32);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 52px "Heebo", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${flag} ${title}`, 256, 78);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.4, 0.98, 1);
  return sprite;
}

/**
 * Real Walkable 3D Roblox-Style Country Portal Plaza (Rules 6, 8, 13).
 * Hero stands in a glowing 3D plaza surrounded by 6 walk-through Country Portal Tunnels.
 * Tap anywhere on the floor or directly on any 3D portal gate -> Hero runs physically into
 * the tunnel and warps straight into that country's rescue mission!
 */
export const RobloxCountryPortals3DHub: React.FC<RobloxCountryPortals3DHubProps> = ({
  activeHeroId,
  selectedStage,
  onEnterCountryGate,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onEnterRef = useRef(onEnterCountryGate);
  onEnterRef.current = onEnterCountryGate;
  const [enteringCountry, setEnteringCountry] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(280, container.clientWidth || 360);
    const height = Math.max(260, container.clientHeight || 380);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1228);
    scene.fog = new THREE.Fog(0x0b1228, 22, 48);

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 100);
    camera.position.set(0, 7.6, 12.2);
    camera.lookAt(0, 1.5, -2.5);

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

    // Crisp Studio + Plaza Lighting
    scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x1e1b4b, 1.15));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
    dirLight.position.set(8, 16, 10);
    scene.add(dirLight);
    const rimLight = new THREE.PointLight(0x38bdf8, 1.5, 35);
    rimLight.position.set(0, 8, -4);
    scene.add(rimLight);

    // Glowing Circular 3D Hub Plaza Floor
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(14.5, 15.2, 0.5, 40),
      new THREE.MeshStandardMaterial({ color: 0x16213e, roughness: 0.45, metalness: 0.3 })
    );
    floor.position.y = -0.25;
    scene.add(floor);

    const centerRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.09, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
    );
    centerRing.rotation.x = Math.PI / 2;
    centerRing.position.y = 0.03;
    scene.add(centerRing);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(13.8, 0.14, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.45 })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.05;
    scene.add(outerRing);

    // Build 6 Walk-Through 3D Country Portal Tunnels in a wide semicircle in front of the Hero!
    const gates: Array<{
      stage: number;
      country: string;
      pos: THREE.Vector3;
      vortex: THREE.Mesh;
      ring: THREE.Mesh;
      hitBox: THREE.Mesh;
    }> = [];

    const radius = 9.4;
    PORTAL_STAGES.forEach((ps, idx) => {
      const cm = getRescueCountryMeta(ps.stage);
      // Spread smoothly across the front semicircle (-72° to +72°) so all 6 gates are clearly visible!
      const angle = -Math.PI * 0.4 + (idx / (PORTAL_STAGES.length - 1)) * (Math.PI * 0.8);
      const gx = Math.sin(angle) * radius;
      const gz = -Math.cos(angle) * radius + 1.8;

      const gateGroup = new THREE.Group();
      gateGroup.position.set(gx, 0, gz);
      gateGroup.lookAt(0, 0, 2.5);

      const isCurrent = selectedStage === ps.stage;
      const archMat = new THREE.MeshStandardMaterial({
        color: isCurrent ? 0xfacc15 : ps.color,
        emissive: ps.color,
        emissiveIntensity: isCurrent ? 0.85 : 0.45,
        roughness: 0.25,
        metalness: 0.6,
      });

      // Glowing Portal Arch Ring + Short 3D Tunnel Depth
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.2, 12, 28, Math.PI * 1.15), archMat);
      ring.position.y = 1.55;
      ring.rotation.z = -Math.PI * 0.075;
      gateGroup.add(ring);

      const tunnelWall = new THREE.Mesh(
        new THREE.CylinderGeometry(1.52, 1.52, 1.55, 18, 1, true, 0, Math.PI),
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
      tunnelWall.position.set(0, 1.55, -0.78);
      gateGroup.add(tunnelWall);

      // Left & Right Pillars
      const pillarGeo = new THREE.BoxGeometry(0.42, 2.2, 0.55);
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
      const pL = new THREE.Mesh(pillarGeo, pillarMat);
      pL.position.set(-1.48, 1.1, 0);
      gateGroup.add(pL);
      const pR = pL.clone();
      pR.position.x = 1.48;
      gateGroup.add(pR);

      // Swirling Glowing Energy Portal Interior
      const vortex = new THREE.Mesh(
        new THREE.CircleGeometry(1.32, 24),
        new THREE.MeshBasicMaterial({
          color: ps.color,
          transparent: true,
          opacity: 0.62,
          side: THREE.DoubleSide,
        })
      );
      vortex.position.set(0, 1.55, -0.05);
      gateGroup.add(vortex);

      // Crisp 3D Country Flag + Name Sign Floating Directly Above the Gate!
      const sign = createGateSignSprite(cm.flag, cm.shortName, ps.hex);
      sign.position.set(0, 3.65, 0);
      gateGroup.add(sign);

      // Invisible generous raycast hitbox for 1-tap gate selection
      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 4.2, 2.4),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.set(0, 2.0, 0);
      hitBox.userData = { gateStage: ps.stage };
      gateGroup.add(hitBox);

      scene.add(gateGroup);
      gates.push({
        stage: ps.stage,
        country: `${cm.flag} ${cm.country}`,
        pos: new THREE.Vector3(gx, 0, gz),
        vortex,
        ring,
        hitBox,
      });
    });

    // Walkable Player 3D Hero in the Center of the Plaza!
    const heroDef = getArenaHeroById(activeHeroId);
    const heroSpec = getHero3DVisualSpec(heroDef.id, heroDef.accentColor);
    const heroRoot = new THREE.Group();
    heroRoot.position.set(0, 0, 3.2);
    scene.add(heroRoot);

    // Lightweight hologram beacon while `.glb` loads
    const holoBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.55, 2.1, 14),
      new THREE.MeshBasicMaterial({ color: heroSpec.accent, transparent: true, opacity: 0.35 })
    );
    holoBeam.position.y = 1.05;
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

    // Glowing Ground Target Ring when tapping where to walk
    const walkRing = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.68, 22),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    walkRing.rotation.x = -Math.PI / 2;
    walkRing.position.y = 0.06;
    walkRing.visible = false;
    scene.add(walkRing);

    const targetPos = new THREE.Vector3(0, 0, 3.2);
    let hasTarget = false;
    let targetGateStage: number | null = null;
    let enteredGate = false;

    const raycaster = new THREE.Raycaster();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitVec = new THREE.Vector3();
    const gateHitBoxes = gates.map((g) => g.hitBox);
    // 550ms input guard on mount so the tap that opened the 3D Portal Plaza NEVER accidentally sends Hero running into a gate!
    const openedAt = performance.now();

    const handlePointer = (e: PointerEvent) => {
      if (enteredGate || performance.now() - openedAt < 550) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const gateHits = raycaster.intersectObjects(gateHitBoxes, false);
      if (gateHits.length > 0) {
        const st = Number(gateHits[0].object.userData?.gateStage || 1);
        const gObj = gates.find((g) => g.stage === st);
        if (gObj) {
          playUiTapSound();
          targetPos.copy(gObj.pos);
          targetGateStage = gObj.stage;
          hasTarget = true;
          walkRing.position.set(gObj.pos.x, 0.08, gObj.pos.z);
          walkRing.visible = true;
          return;
        }
      }
      if (raycaster.ray.intersectPlane(groundPlane, hitVec)) {
        // Clamp within plaza radius
        const distFromCenter = Math.hypot(hitVec.x, hitVec.z);
        if (distFromCenter > 12.5) {
          hitVec.x = (hitVec.x / distFromCenter) * 12.5;
          hitVec.z = (hitVec.z / distFromCenter) * 12.5;
        }
        targetPos.set(hitVec.x, 0, hitVec.z);
        targetGateStage = null;
        hasTarget = true;
        walkRing.position.set(hitVec.x, 0.08, hitVec.z);
        walkRing.visible = true;
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointer);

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

      // Animate all 6 Country Portal Vortices
      for (const g of gates) {
        g.vortex.rotation.z = t * 1.8;
        const sc = 0.94 + Math.sin(t * 4 + g.stage) * 0.06;
        g.vortex.scale.set(sc, sc, 1);
      }

      // Move Hero smoothly toward tapped floor point or chosen Country Portal Gate
      let movingNow = false;
      if (hasTarget && !enteredGate) {
        const dx = targetPos.x - heroRoot.position.x;
        const dz = targetPos.z - heroRoot.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.35) {
          movingNow = true;
          const step = Math.min(dist, 9.2 * dt);
          heroRoot.position.x += (dx / dist) * step;
          heroRoot.position.z += (dz / dist) * step;
          heroRoot.rotation.y = Math.atan2(dx, dz);
        } else {
          hasTarget = false;
          walkRing.visible = false;
        }
      }

      // Check if Hero physically walked through ANY 3D Country Portal Gate!
      if (!enteredGate) {
        for (const g of gates) {
          const distGate = Math.hypot(heroRoot.position.x - g.pos.x, heroRoot.position.z - g.pos.z);
          if (distGate < 1.85 && (targetGateStage === g.stage || distGate < 1.45)) {
            enteredGate = true;
            playDragonFireMatchSound(4);
            setEnteringCountry(g.country);
            window.setTimeout(() => {
              if (!disposed) onEnterRef.current(g.stage);
            }, 420);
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

      // Smooth 3rd-person follow camera keeping all 6 gates framed!
      const camTargetX = heroRoot.position.x * 0.45;
      const camTargetZ = heroRoot.position.z + 9.2;
      camera.position.x += (camTargetX - camera.position.x) * 0.1;
      camera.position.z += (camTargetZ - camera.position.z) * 0.1;
      camera.lookAt(heroRoot.position.x * 0.55, 1.8, heroRoot.position.z - 5.2);

      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointer);
      renderer.dispose();
    };
  }, [activeHeroId, selectedStage]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%', touchAction: 'none' }} />
      <div
        style={{
          position: 'absolute',
          bottom: '10px',
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(2, 6, 23, 0.78)',
          border: '1px solid rgba(125,211,252,0.45)',
          borderRadius: '999px',
          padding: '5px 14px',
          color: '#e0f2fe',
          fontSize: '0.74rem',
          fontWeight: 900,
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
        }}
      >
        {enteringCountry ? `🌀 משתגר אל ${enteringCountry}...` : '👆 הקש על שער מדינה 3D כדי לרוץ ולהיכנס אליו!'}
      </div>
    </div>
  );
};
