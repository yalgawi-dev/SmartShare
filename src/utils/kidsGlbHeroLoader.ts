'use client';

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AdventureEmoteId } from '@/utils/kidsAdventureEngine';

/**
 * Single Source of Truth (Rule 4 DRY) for rigged 3D `.glb` Hero Models.
 * Any `.glb` dropped into `public/models/heroes/` and listed here automatically
 * renders with full skeletal animations in BOTH the Lobby Stage and 3D Adventure World!
 */
export const GLB_HERO_MODEL_URLS: Record<string, string> = {
  'hero-robo': '/models/heroes/hero-robo.glb',
  'hero-titan': '/models/heroes/hero-titan.glb',
  'hero-astro': '/models/heroes/hero-astro.glb',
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

    // Critical for Three.js SkinnedMesh: disable frustum culling & apply Hero Space-Suit material styling for hero-astro!
    cloned.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.frustumCulled = false;
        if (heroId === 'hero-astro') {
          const matName = String((mesh.material as THREE.Material | undefined)?.name || mesh.name || '').toLowerCase();
          const isJoint = matName.includes('joint');
          mesh.material = isJoint
            ? new THREE.MeshStandardMaterial({
                color: 0x38bdf8,
                emissive: 0x6366f1,
                emissiveIntensity: 0.72,
                metalness: 0.75,
                roughness: 0.2,
              })
            : new THREE.MeshStandardMaterial({
                color: 0xf8fafc,
                emissive: 0x1e1b4b,
                emissiveIntensity: 0.12,
                metalness: 0.35,
                roughness: 0.22,
              });
        }
      }
    });
    cloned.updateMatrixWorld(true);

    // Verified exact visual scales for our MIT SkinnedMesh models (prevents SkinnedMesh cm-bone Box3 shrinking to 0.01x!)
    const KNOWN_HERO_SCALES: Record<string, { scale: number; rotY: number; offsetY: number }> = {
      'hero-robo': { scale: 0.44, rotY: 0, offsetY: 0 },
      'hero-titan': { scale: 1.08, rotY: Math.PI, offsetY: 0 },
      'hero-astro': { scale: 1.08, rotY: 0, offsetY: 0 },
    };

    const known = KNOWN_HERO_SCALES[heroId];
    if (known) {
      cloned.scale.setScalar(known.scale);
      cloned.rotation.y = known.rotY;
      cloned.position.set(0, known.offsetY, 0);
    } else {
      const box = new THREE.Box3().setFromObject(cloned);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const h = Math.max(0.25, size.y);
      const sc = Math.max(0.2, Math.min(2.5, targetHeight / h));
      cloned.scale.setScalar(sc);
      cloned.position.set(-center.x * sc, -box.min.y * sc, -center.z * sc);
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
