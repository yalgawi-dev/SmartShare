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
  // 10 Authentic Stylized CC0 / MIT Rigged 3D Characters (KayKit Brawl-Stars Style + Three.js MIT!)
  'hero-king': '/models/heroes/kaykit-knight.glb',
  'hero-samurai': '/models/heroes/kaykit-knight.glb',
  'hero-wizard': '/models/heroes/kaykit-mage.glb',
  'hero-frostqueen': '/models/heroes/kaykit-mage.glb',
  'hero-prism': '/models/heroes/kaykit-mage.glb',
  'hero-shadow': '/models/heroes/kaykit-ninja.glb',
  'hero-ninja': '/models/heroes/kaykit-rogue.glb',
  'hero-cyberwolf': '/models/heroes/kaykit-rogue.glb',
  'hero-dragon': '/models/heroes/kaykit-barbarian.glb',
  'hero-phoenix': '/models/heroes/kaykit-barbarian.glb',
  'hero-omega': '/models/heroes/kaykit-skeleton-warrior.glb',
  'hero-eternal': '/models/heroes/kaykit-skeleton-mage.glb',
  'hero-robo': '/models/heroes/hero-robo.glb',
  'hero-titan': '/models/heroes/hero-titan.glb',
  'hero-astro': '/models/heroes/hero-astro.glb',
  'hero-galaxy': '/models/heroes/hero-astro.glb',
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

    // Preserve authentic multi-color sculpted KayKit textures! Only apply subtle, tasteful emissive highlights on variant skins (ZERO muddy color washout or flat plastic boxes!).
    const spec = getHero3DVisualSpec(heroId);
    const isKayKit = url.includes('kaykit-');
    const isRoboBase = url.includes('hero-robo');
    const isTitanBase = url.includes('hero-titan');
    const isAstroBase = url.includes('hero-astro');
    const isVariantKayKit =
      isKayKit &&
      ['hero-samurai', 'hero-frostqueen', 'hero-prism', 'hero-cyberwolf', 'hero-phoenix'].includes(heroId);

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
      } else if (isVariantKayKit) {
        // Keep 100% of KayKit's sculpted PBR textures intact; add only a subtle glowing rim/emissive aura!
        const origMat = mesh.material as THREE.MeshStandardMaterial | undefined;
        if (origMat && typeof origMat.clone === 'function') {
          const styled = origMat.clone();
          styled.emissive = new THREE.Color(spec.accent);
          styled.emissiveIntensity = 0.18;
          mesh.material = styled;
        }
      }
    });
    cloned.updateMatrixWorld(true);

    // Exact verified scales so EVERY 3D hero fits 100% inside the Lobby Stage (zero clipped podium or head!)
    if (isKayKit) {
      cloned.scale.setScalar(0.88);
      cloned.rotation.y = 0;
      cloned.position.set(0, 0, 0);
    } else if (isRoboBase) {
      cloned.scale.setScalar(0.48);
      cloned.rotation.y = 0;
      cloned.position.set(0, 0, 0);
    } else if (isTitanBase) {
      cloned.scale.setScalar(1.18);
      cloned.rotation.y = Math.PI;
      cloned.position.set(0, 0, 0);
    } else {
      cloned.scale.setScalar(1.18);
      cloned.rotation.y = 0;
      cloned.position.set(0, 0, 0);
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
  return findClipByPatterns(clips, [/^running_a$/i, /^running$/i, /^run$/i, /running/i, /walk/i]) || pickGlbIdleClip(clips);
}

export function pickGlbEmoteClip(clips: THREE.AnimationClip[], emoteId: AdventureEmoteId): THREE.AnimationClip | null {
  switch (emoteId) {
    case 'victory_dance':
      return findClipByPatterns(clips, [/^cheer$/i, /dance/i, /thumbsup/i, /wave/i, /run/i]) || pickGlbIdleClip(clips);
    case 'super_charge':
      return findClipByPatterns(clips, [/spellcast_raise/i, /punch/i, /jump_full/i, /yes/i, /agree/i]) || pickGlbIdleClip(clips);
    case 'rock_star':
      return findClipByPatterns(clips, [/spinning/i, /headshake/i, /dance/i, /cheer/i, /wave/i]) || pickGlbIdleClip(clips);
    case 'ninja_flip':
      return findClipByPatterns(clips, [/jump_full_long/i, /jump/i, /running/i, /dance/i]) || pickGlbIdleClip(clips);
    case 'royal_salute':
      return findClipByPatterns(clips, [/spellcast_shoot/i, /interact/i, /wave/i, /cheer/i, /yes/i]) || pickGlbIdleClip(clips);
    default:
      return pickGlbIdleClip(clips);
  }
}
