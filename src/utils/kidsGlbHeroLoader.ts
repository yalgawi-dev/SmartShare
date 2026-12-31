'use client';

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AdventureEmoteId } from '@/utils/kidsAdventureEngine';
import { getHero3DVisualSpec } from '@/utils/kidsAdventure3dMeshes';

/**
 * Single Source of Truth (Rule 4 DRY) for rigged 3D `.glb` Hero Models.
 * Like Fortnite's Base-Skeleton architecture, ALL 16 heroes reuse our 3 cached MIT rigged `.glb`
 * skeletons (0 extra network weight!) with unique PBR Armor Shaders + 3D Signature Accessories!
 */
export const GLB_HERO_MODEL_URLS: Record<string, string> = {
  'hero-robo': '/models/heroes/hero-robo.glb',
  'hero-titan': '/models/heroes/hero-titan.glb',
  'hero-ninja': '/models/heroes/hero-titan.glb',
  'hero-shadow': '/models/heroes/hero-titan.glb',
  'hero-dragon': '/models/heroes/hero-titan.glb',
  'hero-phoenix': '/models/heroes/hero-titan.glb',
  'hero-king': '/models/heroes/hero-titan.glb',
  'hero-samurai': '/models/heroes/hero-titan.glb',
  'hero-cyberwolf': '/models/heroes/hero-titan.glb',
  'hero-omega': '/models/heroes/hero-titan.glb',
  'hero-astro': '/models/heroes/hero-astro.glb',
  'hero-wizard': '/models/heroes/hero-astro.glb',
  'hero-galaxy': '/models/heroes/hero-astro.glb',
  'hero-frostqueen': '/models/heroes/hero-astro.glb',
  'hero-prism': '/models/heroes/hero-astro.glb',
  'hero-eternal': '/models/heroes/hero-astro.glb',
};

let sharedLoader: GLTFLoader | null = null;
const gltfCache = new Map<string, Promise<GLTF>>();

function getSharedGltfLoader(): GLTFLoader {
  if (sharedLoader) return sharedLoader;
  const loader = new GLTFLoader();
  try {
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    loader.setDRACOLoader(draco);
  } catch {
    // Graceful fallback if Draco decoder is unavailable
  }
  sharedLoader = loader;
  return loader;
}

export interface LoadedGlbHeroInstance {
  group: THREE.Group;
  mixer: THREE.AnimationMixer;
  clips: THREE.AnimationClip[];
}

export function hasGlbModelForHero(heroId: string): boolean {
  return Boolean(GLB_HERO_MODEL_URLS[heroId]);
}

/**
 * Loads (with in-memory caching), clones, auto-scales to `targetHeight`, and ground-aligns a rigged `.glb` hero!
 */
export async function loadGlbHeroInstance(
  heroId: string,
  targetHeight = 1.9
): Promise<LoadedGlbHeroInstance | null> {
  const url = GLB_HERO_MODEL_URLS[heroId];
  if (!url) return null;

  let loadPromise = gltfCache.get(url);
  if (!loadPromise) {
    const loader = getSharedGltfLoader();
    loadPromise = loader.loadAsync(url);
    gltfCache.set(url, loadPromise);
  }

  try {
    const gltf = await loadPromise;
    const cloned = SkeletonUtils.clone(gltf.scene);
    const wrapper = new THREE.Group();
    wrapper.add(cloned);

    // Critical for Three.js SkinnedMesh: disable frustum culling + apply each Hero's unique PBR Armor Shader!
    const spec = getHero3DVisualSpec(heroId);
    const isRoboBase = url.includes('hero-robo');
    const isTitanBase = url.includes('hero-titan');
    const isAstroBase = url.includes('hero-astro');

    cloned.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;

      if (isAstroBase) {
        const matName = String((mesh.material as THREE.Material | undefined)?.name || mesh.name || '').toLowerCase();
        const isJoint = matName.includes('joint');
        mesh.material = isJoint
          ? new THREE.MeshStandardMaterial({
              color: spec.accent,
              emissive: spec.visor,
              emissiveIntensity: 0.72,
              metalness: 0.75,
              roughness: 0.2,
            })
          : new THREE.MeshStandardMaterial({
              color: spec.body,
              emissive: spec.armor,
              emissiveIntensity: 0.16,
              metalness: 0.42,
              roughness: 0.26,
            });
      } else if (isTitanBase && heroId !== 'hero-titan') {
        // Clone & tint Soldier.glb armored textures with each Hero's unique armor/neon palette!
        const origMat = mesh.material as THREE.MeshStandardMaterial | undefined;
        if (origMat && typeof origMat.clone === 'function') {
          const tinted = origMat.clone();
          tinted.color = new THREE.Color(spec.armor).lerp(new THREE.Color(spec.body), 0.35);
          tinted.emissive = new THREE.Color(spec.accent);
          tinted.emissiveIntensity = 0.22;
          tinted.metalness = 0.45;
          tinted.roughness = 0.35;
          mesh.material = tinted;
        }
      }
    });
    cloned.updateMatrixWorld(true);

    // Big, Heroic Verified Scales (~28% larger so every 3D Hero pops clearly on Stage & World!)
    if (isRoboBase) {
      cloned.scale.setScalar(0.55);
      cloned.rotation.y = 0;
      cloned.position.set(0, 0, 0);
    } else if (isTitanBase) {
      cloned.scale.setScalar(1.36);
      cloned.rotation.y = Math.PI;
      cloned.position.set(0, 0, 0);
    } else {
      cloned.scale.setScalar(1.36);
      cloned.rotation.y = 0;
      cloned.position.set(0, 0, 0);
    }

    // Attach Unique 3D Signature Accessories (Wings, Crown, Horns, Wizard Hat, Cape, Astro Dome, Dual Blades!)
    const accGlowMat = new THREE.MeshStandardMaterial({
      color: spec.accent,
      emissive: spec.accent,
      emissiveIntensity: 0.75,
      metalness: 0.5,
      roughness: 0.25,
    });
    const accArmorMat = new THREE.MeshStandardMaterial({
      color: spec.armor,
      metalness: 0.65,
      roughness: 0.25,
    });

    if (spec.hasWings) {
      const wingGeo = new THREE.BoxGeometry(0.95, 0.52, 0.08);
      const leftWing = new THREE.Mesh(wingGeo, accGlowMat);
      leftWing.position.set(-0.62, 1.55, -0.35);
      leftWing.rotation.set(0.1, -0.32, 0.28);
      const rightWing = new THREE.Mesh(wingGeo, accGlowMat);
      rightWing.position.set(0.62, 1.55, -0.35);
      rightWing.rotation.set(0.1, 0.32, -0.28);
      wrapper.add(leftWing, rightWing);
    }
    if (spec.hasCape) {
      const cape = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, 1.35, 0.07),
        new THREE.MeshStandardMaterial({ color: spec.armor, emissive: spec.accent, emissiveIntensity: 0.25, roughness: 0.55 })
      );
      cape.position.set(0, 1.15, -0.38);
      cape.rotation.x = 0.16;
      wrapper.add(cape);
    }
    if (spec.hasCrown) {
      const crown = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.24, 0.22, 6),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.5, metalness: 0.85 })
      );
      crown.position.set(0, 2.38, 0);
      wrapper.add(crown);
    }
    if (spec.hasHorns) {
      const hornGeo = new THREE.ConeGeometry(0.09, 0.42, 6);
      [-0.22, 0.22].forEach((hx) => {
        const horn = new THREE.Mesh(hornGeo, accGlowMat);
        horn.position.set(hx, 2.38, 0.02);
        horn.rotation.z = hx < 0 ? 0.3 : -0.3;
        wrapper.add(horn);
      });
    }
    if (spec.hasWizardHat) {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 16), accArmorMat);
      brim.position.set(0, 2.32, 0);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.78, 12), accArmorMat);
      cone.position.set(0, 2.7, 0);
      wrapper.add(brim, cone);
    }
    if (spec.hasAstroDome) {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 16, 14),
        new THREE.MeshStandardMaterial({
          color: spec.visor,
          emissive: spec.accent,
          emissiveIntensity: 0.45,
          transparent: true,
          opacity: 0.42,
          roughness: 0.1,
        })
      );
      dome.position.set(0, 2.12, 0);
      wrapper.add(dome);
    }
    if (spec.hasDualBlades) {
      const bladeGeo = new THREE.BoxGeometry(0.08, 0.95, 0.08);
      const b1 = new THREE.Mesh(bladeGeo, accGlowMat);
      b1.position.set(-0.56, 1.35, -0.32);
      b1.rotation.z = 0.45;
      const b2 = new THREE.Mesh(bladeGeo, accGlowMat);
      b2.position.set(0.56, 1.35, -0.32);
      b2.rotation.z = -0.45;
      wrapper.add(b1, b2);
    }

    const mixer = new THREE.AnimationMixer(cloned);
    return {
      group: wrapper,
      mixer,
      clips: gltf.animations || [],
    };
  } catch {
    gltfCache.delete(url);
    return null;
  }
}

function findClipByPatterns(clips: THREE.AnimationClip[], patterns: RegExp[]): THREE.AnimationClip | null {
  for (const pat of patterns) {
    const found = clips.find((c) => pat.test(c.name));
    if (found) return found;
  }
  return null;
}

export function pickGlbIdleClip(clips: THREE.AnimationClip[]): THREE.AnimationClip | null {
  return findClipByPatterns(clips, [/^idle$/i, /idle/i, /standing/i]) || clips[0] || null;
}

export function pickGlbRunClip(clips: THREE.AnimationClip[]): THREE.AnimationClip | null {
  return findClipByPatterns(clips, [/^running$/i, /^run$/i, /walk/i]) || pickGlbIdleClip(clips);
}

export function pickGlbEmoteClip(clips: THREE.AnimationClip[], emoteId: AdventureEmoteId): THREE.AnimationClip | null {
  switch (emoteId) {
    case 'victory_dance':
      return findClipByPatterns(clips, [/dance/i, /thumbsup/i, /wave/i, /run/i]) || pickGlbIdleClip(clips);
    case 'super_charge':
      return findClipByPatterns(clips, [/punch/i, /jump/i, /yes/i, /agree/i]) || pickGlbIdleClip(clips);
    case 'rock_star':
      return findClipByPatterns(clips, [/headshake/i, /dance/i, /wave/i, /walk/i]) || pickGlbIdleClip(clips);
    case 'ninja_flip':
      return findClipByPatterns(clips, [/jump/i, /running/i, /run/i, /dance/i]) || pickGlbIdleClip(clips);
    case 'royal_salute':
      return findClipByPatterns(clips, [/wave/i, /thumbsup/i, /yes/i, /agree/i]) || pickGlbIdleClip(clips);
    default:
      return pickGlbIdleClip(clips);
  }
}
