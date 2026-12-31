'use client';

import * as THREE from 'three';

/**
 * Builds an adorable Roblox Adopt-Me style 3D Low-Poly Animal (ears, eyes, snout, paws, tail, optional wings/horn).
 * Replaces plain spheres so rescued pets look like genuine 3D companions!
 */
export function buildCute3DPetMesh(petId: string, petName: string): THREE.Group {
  const g = new THREE.Group();
  const key = `${petId} ${petName}`.toLowerCase();

  let primary = 0x34d399; // emerald dragon default
  let belly = 0xa7f3d0;
  let accent = 0xfacc15;
  let hasWings = false;
  let hasHorn = false;

  if (key.includes('שועל') || key.includes('fox')) {
    primary = 0xf97316;
    belly = 0xffedd5;
    accent = 0x7c2d12;
  } else if (key.includes('ינשוף') || key.includes('owl') || key.includes('עוף') || key.includes('חול')) {
    primary = 0x8b5cf6;
    belly = 0xede9fe;
    accent = 0xfacc15;
    hasWings = true;
  } else if (key.includes('חד') || key.includes('unicorn')) {
    primary = 0xf8fafc;
    belly = 0xfce7f3;
    accent = 0xf472b6;
    hasHorn = true;
  } else if (key.includes('פנדה') || key.includes('panda')) {
    primary = 0xf8fafc;
    belly = 0x1e293b;
    accent = 0x0f172a;
  } else {
    // Dragon cub!
    primary = 0x10b981;
    belly = 0xfef08a;
    accent = 0xf59e0b;
    hasWings = true;
  }

  const matMain = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.45 });
  const matBelly = new THREE.MeshStandardMaterial({ color: belly, roughness: 0.5 });
  const matAccent = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.35, metalness: 0.2 });
  const matEye = new THREE.MeshBasicMaterial({ color: 0x0f172a });

  // Chunky cute body
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.48, 0.82), matMain);
  body.position.y = 0.42;
  g.add(body);

  const bellyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.72), matBelly);
  bellyMesh.position.set(0, 0.34, 0.08);
  g.add(bellyMesh);

  // Cute oversized Roblox pet head
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.52, 0.54), matMain);
  head.position.set(0, 0.78, 0.32);
  g.add(head);

  // Snout / Nose
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.16), matBelly);
  snout.position.set(0, 0.7, 0.62);
  g.add(snout);

  // 2 Cute Eyes
  const eyeGeo = new THREE.BoxGeometry(0.1, 0.12, 0.05);
  const eyeL = new THREE.Mesh(eyeGeo, matEye);
  eyeL.position.set(-0.15, 0.84, 0.6);
  const eyeR = new THREE.Mesh(eyeGeo, matEye);
  eyeR.position.set(0.15, 0.84, 0.6);
  g.add(eyeL, eyeR);

  // 2 Pointy Ears
  const earGeo = new THREE.ConeGeometry(0.13, 0.28, 4);
  const earL = new THREE.Mesh(earGeo, matAccent);
  earL.position.set(-0.2, 1.14, 0.28);
  const earR = new THREE.Mesh(earGeo, matAccent);
  earR.position.set(0.2, 1.14, 0.28);
  g.add(earL, earR);

  // Optional Unicorn Horn
  if (hasHorn) {
    const horn = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.36, 6),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.5 })
    );
    horn.position.set(0, 1.2, 0.45);
    horn.rotation.x = 0.25;
    g.add(horn);
  }

  // Optional Cute Wings (for Dragon / Owl / Phoenix)
  if (hasWings) {
    const wingGeo = new THREE.BoxGeometry(0.45, 0.08, 0.32);
    const wingL = new THREE.Mesh(wingGeo, matAccent);
    wingL.position.set(-0.48, 0.56, 0);
    wingL.rotation.z = 0.35;
    const wingR = new THREE.Mesh(wingGeo, matAccent);
    wingR.position.set(0.48, 0.56, 0);
    wingR.rotation.z = -0.35;
    g.add(wingL, wingR);
  }

  // 4 Little Paws
  const pawGeo = new THREE.BoxGeometry(0.18, 0.22, 0.2);
  [
    [-0.22, 0.11, 0.26],
    [0.22, 0.11, 0.26],
    [-0.22, 0.11, -0.26],
    [0.22, 0.11, -0.26],
  ].forEach(([px, py, pz]) => {
    const paw = new THREE.Mesh(pawGeo, matAccent);
    paw.position.set(px, py, pz);
    g.add(paw);
  });

  // Cute Wagging Tail
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.42), matAccent);
  tail.position.set(0, 0.5, -0.52);
  tail.rotation.x = 0.45;
  g.add(tail);

  return g;
}

/**
 * Builds a recognizable red Roblox/Minecraft-style 3D TNT Bomb Crate with glowing fuse!
 */
export function build3DTntCrateMesh(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.85, 0.85),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.45, roughness: 0.4 })
  );
  body.position.y = 0.44;
  g.add(body);

  const band = new THREE.Mesh(
    new THREE.BoxGeometry(0.89, 0.24, 0.89),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  band.position.y = 0.44;
  g.add(band);

  const spark = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 })
  );
  spark.position.y = 1.02;
  g.add(spark);

  return g;
}
