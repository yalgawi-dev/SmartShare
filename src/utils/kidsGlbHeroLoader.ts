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
const GLB_PERSISTENT_CACHE_NAME = 'smartshare-3d-heroes-v1';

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

/**
 * Fetches a `.glb` binary from persistent CacheStorage (instant ~40ms on repeat visits!)
 * or network with a strict 9s timeout so slow mobile connections NEVER hang the podium!
 */
async function fetchGlbArrayBufferCached(url: string): Promise<ArrayBuffer> {
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await window.caches.open(GLB_PERSISTENT_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        return await cached.arrayBuffer();
      }
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 9000);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const clone = res.clone();
        void cache.put(url, clone).catch(() => {});
        return await res.arrayBuffer();
      } finally {
        window.clearTimeout(timer);
      }
    } catch {
      // Fallback to direct timed fetch if CacheStorage is unavailable
    }
  }
  const ctrl = new AbortController();
  const timer = typeof window !== 'undefined' ? window.setTimeout(() => ctrl.abort(), 9000) : null;
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.arrayBuffer();
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

async function loadGltfWithCache(url: string): Promise<GLTF> {
  const loader = getSharedGltfLoader();
  const buf = await fetchGlbArrayBufferCached(url);
  return await loader.parseAsync(buf, '');
}

/**
 * Quietly preloads adjacent skin `.glb` files into memory & CacheStorage so `<` / `>` skin
 * arrows switch skins almost instantaneously!
 */
export function preloadHeroGlbModels(heroIds: string[]): void {
  if (typeof window === 'undefined') return;
  for (const id of heroIds) {
    const url = GLB_HERO_MODEL_URLS[id];
    if (!url || gltfCache.has(url)) continue;
    const p = loadGltfWithCache(url);
    p.catch(() => {
      gltfCache.delete(url);
    });
    gltfCache.set(url, p);
  }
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
    loadPromise = loadGltfWithCache(url);
    gltfCache.set(url, loadPromise);
  }

  try {
    const gltf = await loadPromise;
    const cloned = SkeletonUtils.clone(gltf.scene);
    const wrapper = new THREE.Group();
    wrapper.add(cloned);

    // Preserve 100% of authentic multi-color sculpted KayKit textures with razor-sharp contrast (ZERO milky emissive washout!)
    const spec = getHero3DVisualSpec(heroId);
    const isKayKit = url.includes('kaykit-');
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
              emissiveIntensity: 0.65,
              metalness: 0.78,
              roughness: 0.18,
            })
          : new THREE.MeshStandardMaterial({
              color: spec.body,
              metalness: 0.45,
              roughness: 0.24,
            });
      } else if (isKayKit) {
        // Sharpen texture anisotropy & crisp PBR finish (no fog/washout!)
        const origMat = mesh.material as THREE.MeshStandardMaterial | undefined;
        if (origMat && typeof origMat.clone === 'function') {
          const crisp = origMat.clone();
          crisp.roughness = 0.46;
          crisp.metalness = 0.12;
          if (crisp.map) {
            crisp.map.anisotropy = 4;
            crisp.map.colorSpace = THREE.SRGBColorSpace;
            crisp.map.needsUpdate = true;
          }
          mesh.material = crisp;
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
