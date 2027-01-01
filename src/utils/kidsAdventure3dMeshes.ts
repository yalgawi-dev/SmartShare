'use client';

import * as THREE from 'three';

/**
 * Builds an adorable Roblox Adopt-Me style 3D Low-Poly Animal (ears, eyes, snout, paws, tail, optional wings/horn).
 * Replaces plain spheres so rescued pets look like genuine 3D companions!
 */
export function buildCute3DPetMesh(petId: string, petName: string): THREE.Group {
  const g = new THREE.Group();
  const key = `${petId} ${petName}`.toLowerCase();

  let primary = 0xd97706; // golden puppy default
  let belly = 0xfef3c7;
  let accent = 0x92400e;
  let hasWings = false;
  let hasHorn = false;
  let hasMane = false;
  let hasFloppyEars = false;
  let isAquatic = false;

  if (key.includes('pup') || key.includes('גור') || key.includes('כלב')) {
    primary = 0xd97706;
    belly = 0xfef3c7;
    accent = 0x78350f;
    hasFloppyEars = true;
  } else if (key.includes('cat') || key.includes('חתול')) {
    primary = 0xf59e0b;
    belly = 0xfffbeb;
    accent = 0xb45309;
  } else if (key.includes('lion') || key.includes('אריה')) {
    primary = 0xf59e0b;
    belly = 0xfef3c7;
    accent = 0x92400e;
    hasMane = true;
  } else if (key.includes('dolphin') || key.includes('דולפין') || key.includes('shark') || key.includes('כריש')) {
    primary = key.includes('shark') || key.includes('כריש') ? 0x3b82f6 : 0x06b6d4;
    belly = 0xe0f2fe;
    accent = 0x0284c7;
    isAquatic = true;
  } else if (key.includes('שועל') || key.includes('fox')) {
    primary = 0xf97316;
    belly = 0xffedd5;
    accent = 0x7c2d12;
  } else if (key.includes('ינשוף') || key.includes('owl') || key.includes('עוף') || key.includes('חול') || key.includes('parrot') || key.includes('תוכי')) {
    primary = key.includes('parrot') || key.includes('תוכי') ? 0x22c55e : 0x8b5cf6;
    belly = 0xede9fe;
    accent = 0xfacc15;
    hasWings = true;
  } else if (key.includes('חד') || key.includes('unicorn')) {
    primary = 0xf8fafc;
    belly = 0xfce7f3;
    accent = 0xf472b6;
    hasHorn = true;
  } else if (key.includes('פנדה') || key.includes('panda') || key.includes('penguin') || key.includes('פינגווין')) {
    primary = 0xf8fafc;
    belly = 0x1e293b;
    accent = 0x0f172a;
  } else if (key.includes('wolf') || key.includes('זאב')) {
    primary = 0x64748b;
    belly = 0xe2e8f0;
    accent = 0x334155;
  } else {
    // Dragon cub!
    primary = 0x10b981;
    belly = 0xfef08a;
    accent = 0xf59e0b;
    hasWings = true;
  }

  const matMain = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.42, metalness: 0.08 });
  const matBelly = new THREE.MeshStandardMaterial({ color: belly, roughness: 0.48 });
  const matAccent = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.38, metalness: 0.12 });
  const matEye = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.5 });
  const matShine = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // Smooth rounded anatomical torso
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), matMain);
  body.scale.set(0.85, 0.72, isAquatic ? 1.45 : 1.18);
  body.position.y = 0.46;
  g.add(body);

  const bellyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), matBelly);
  bellyMesh.scale.set(0.82, 0.58, 1.05);
  bellyMesh.position.set(0, 0.38, 0.06);
  g.add(bellyMesh);

  // Smooth rounded realistic head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), matMain);
  head.position.set(0, 0.84, 0.38);
  g.add(head);

  // Rounded Snout + Black Shiny Nose
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), matBelly);
  snout.scale.set(1.05, 0.78, 1.15);
  snout.position.set(0, 0.76, 0.68);
  g.add(snout);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), matEye);
  nose.position.set(0, 0.81, 0.83);
  g.add(nose);

  // Expressive Glossy Round Eyes + White Highlight Sparkles
  [-0.14, 0.14].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), matEye);
    eye.position.set(ex, 0.91, 0.69);
    g.add(eye);
    const sparkle = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), matShine);
    sparkle.position.set(ex + 0.02, 0.935, 0.745);
    g.add(sparkle);
  });

  // Species-Specific Ears / Mane / Dorsal Fin
  if (hasFloppyEars) {
    // Realistic floppy puppy ears!
    [-0.32, 0.32].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.22, 6, 8), matAccent);
      ear.position.set(ex, 0.82, 0.34);
      ear.rotation.z = ex < 0 ? 0.35 : -0.35;
      g.add(ear);
    });
  } else if (isAquatic) {
    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.36, 4), matAccent);
    dorsal.position.set(0, 0.86, -0.05);
    dorsal.rotation.x = -0.35;
    g.add(dorsal);
  } else {
    const earGeo = new THREE.ConeGeometry(0.11, 0.26, 8);
    const earL = new THREE.Mesh(earGeo, matAccent);
    earL.position.set(-0.2, 1.16, 0.32);
    const earR = new THREE.Mesh(earGeo, matAccent);
    earR.position.set(0.2, 1.16, 0.32);
    g.add(earL, earR);
  }

  if (hasMane) {
    const mane = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.12, 10, 18), matAccent);
    mane.position.set(0, 0.84, 0.26);
    g.add(mane);
  }

  // Optional Unicorn Horn
  if (hasHorn) {
    const horn = new THREE.Mesh(
      new THREE.ConeGeometry(0.075, 0.36, 8),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.5 })
    );
    horn.position.set(0, 1.22, 0.48);
    horn.rotation.x = 0.28;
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

/**
 * Builds a menacing Roblox / Brawl Stars 3D Monster or Giant Stage Boss
 * (horns, glowing angry red eyes, white fangs, swinging claw arms + weapon, stomping legs, and red ground Danger Ring!).
 */
export function buildMenacing3DEnemyMesh(
  kind: 'wolf' | 'snake' | 'king_boss',
  isStageBoss: boolean
): { group: THREE.Group; bodyMesh: THREE.Mesh; leftArm: THREE.Group; rightArm: THREE.Group; hpFill: THREE.Mesh } {
  const g = new THREE.Group();
  const sc = isStageBoss ? 1.85 : 1.0;

  const skinColor = isStageBoss ? 0x7f1d1d : kind === 'snake' ? 0x14532d : 0x4c1d95;
  const armorColor = isStageBoss ? 0x1e293b : kind === 'snake' ? 0x166534 : 0x2e1065;

  const matBody = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.45, metalness: 0.25 });
  const matArmor = new THREE.MeshStandardMaterial({ color: armorColor, roughness: 0.4, metalness: 0.4 });
  const matHorn = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.4 });
  const matEye = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const matWeapon = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.7,
    metalness: 0.6,
  });

  // Red Danger Ring on ground so kids INSTANTLY recognize enemies!
  const dangerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.72 * sc, 0.96 * sc, 20),
    new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
  );
  dangerRing.rotation.x = -Math.PI / 2;
  dangerRing.position.y = 0.05;
  g.add(dangerRing);

  // Muscular Monster Torso (index 1 -> bodyMesh for Hit-Flash!)
  const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.92 * sc, 0.9 * sc, 0.68 * sc), matBody);
  bodyMesh.position.y = 0.92 * sc;
  g.add(bodyMesh);

  // Monster Head with Angry Red Eyes & White Fangs
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.74 * sc, 0.62 * sc, 0.64 * sc), matArmor);
  head.position.set(0, 1.66 * sc, 0.06 * sc);
  g.add(head);

  const eyeGeo = new THREE.BoxGeometry(0.18 * sc, 0.12 * sc, 0.08 * sc);
  const eyeL = new THREE.Mesh(eyeGeo, matEye);
  eyeL.position.set(-0.18 * sc, 1.72 * sc, 0.39 * sc);
  eyeL.rotation.z = -0.25;
  const eyeR = new THREE.Mesh(eyeGeo, matEye);
  eyeR.position.set(0.18 * sc, 1.72 * sc, 0.39 * sc);
  eyeR.rotation.z = 0.25;
  g.add(eyeL, eyeR);

  // White Fangs
  const fangGeo = new THREE.ConeGeometry(0.06 * sc, 0.16 * sc, 4);
  fangGeo.rotateX(Math.PI);
  const fangL = new THREE.Mesh(fangGeo, matHorn);
  fangL.position.set(-0.14 * sc, 1.44 * sc, 0.38 * sc);
  const fangR = new THREE.Mesh(fangGeo, matHorn);
  fangR.position.set(0.14 * sc, 1.44 * sc, 0.38 * sc);
  g.add(fangL, fangR);

  // 2 Menacing Curved Horns
  const hornGeo = new THREE.ConeGeometry(0.12 * sc, 0.45 * sc, 5);
  const hornL = new THREE.Mesh(hornGeo, matHorn);
  hornL.position.set(-0.32 * sc, 2.08 * sc, 0);
  hornL.rotation.z = 0.45;
  const hornR = new THREE.Mesh(hornGeo, matHorn);
  hornR.position.set(0.32 * sc, 2.08 * sc, 0);
  hornR.rotation.z = -0.45;
  g.add(hornL, hornR);

  if (isStageBoss) {
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38 * sc, 0.3 * sc, 0.26 * sc, 6),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.6, metalness: 0.85 })
    );
    crown.position.y = 2.1 * sc;
    g.add(crown);
  }

  // Swinging Claw Arms + Glowing Red Weapon!
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.64 * sc, 1.25 * sc, 0);
  const la = new THREE.Mesh(new THREE.BoxGeometry(0.3 * sc, 0.72 * sc, 0.3 * sc), matArmor);
  la.position.y = -0.28 * sc;
  leftArm.add(la);
  g.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.64 * sc, 1.25 * sc, 0);
  const ra = new THREE.Mesh(new THREE.BoxGeometry(0.3 * sc, 0.72 * sc, 0.3 * sc), matArmor);
  ra.position.y = -0.28 * sc;
  rightArm.add(ra);
  const club = new THREE.Mesh(new THREE.BoxGeometry(0.16 * sc, 0.95 * sc, 0.16 * sc), matWeapon);
  club.position.set(0, -0.55 * sc, 0.45 * sc);
  club.rotation.x = Math.PI / 2.4;
  rightArm.add(club);
  g.add(rightArm);

  // 2 Stomping Legs
  const legGeo = new THREE.BoxGeometry(0.32 * sc, 0.52 * sc, 0.34 * sc);
  const legL = new THREE.Mesh(legGeo, matArmor);
  legL.position.set(-0.24 * sc, 0.26 * sc, 0);
  const legR = new THREE.Mesh(legGeo, matArmor);
  legR.position.set(0.24 * sc, 0.26 * sc, 0);
  g.add(legL, legR);

  // Big, Unmistakable Brawl-Stars 3D Overhead Health Bar (dark outline + thick vibrant fill!)
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(2.05 * sc, 0.34),
    new THREE.MeshBasicMaterial({ color: 0x020617, side: THREE.DoubleSide })
  );
  hpBg.position.y = 2.62 * sc;
  g.add(hpBg);

  const hpFill = new THREE.Mesh(
    new THREE.PlaneGeometry(1.92 * sc, 0.24),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide })
  );
  hpFill.position.set(0, 2.62 * sc, 0.03);
  g.add(hpFill);

  return { group: g, bodyMesh, leftArm, rightArm, hpFill };
}

/**
 * Realistic Roblox-style 3D Treasure Chest with arched wooden lid, iron straps & glowing golden lock clasp!
 */
export function buildRealistic3DChestMesh(hasStageKey: boolean): { group: THREE.Group; lidPivot: THREE.Group; beam: THREE.Mesh } {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: hasStageKey ? 0x92400e : 0x78350f,
    roughness: 0.55,
    metalness: 0.15,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: hasStageKey ? 0xfacc15 : 0x475569,
    emissive: hasStageKey ? 0xb45309 : 0x000000,
    emissiveIntensity: hasStageKey ? 0.45 : 0,
    metalness: 0.8,
    roughness: 0.25,
  });

  // Base wooden box
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.64, 0.9), woodMat);
  base.position.y = 0.32;
  g.add(base);

  // Iron/Gold vertical straps
  [-0.42, 0.42].forEach((sx) => {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.66, 0.94), trimMat);
    strap.position.set(sx, 0.33, 0);
    g.add(strap);
  });

  // Hinged Arched Lid Pivot (at back edge so it flips open realistically!)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.64, -0.45);
  const lidCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.26, 10, 1, false, 0, Math.PI), woodMat);
  lidCyl.rotation.z = Math.PI / 2;
  lidCyl.rotation.y = Math.PI / 2;
  lidCyl.position.set(0, 0, 0.45);
  lidPivot.add(lidCyl);

  // Glowing Golden Lock Clasp on front of lid
  const clasp = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.28, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.8, metalness: 0.9 })
  );
  clasp.position.set(0, 0.06, 0.92);
  lidPivot.add(clasp);
  g.add(lidPivot);

  // Tall Translucent Loot Beacon shooting skyward
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.5, 7.5, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: hasStageKey ? 0xfacc15 : 0x38bdf8,
      transparent: true,
      opacity: hasStageKey ? 0.32 : 0.12,
      side: THREE.DoubleSide,
    })
  );
  beam.position.y = 3.9;
  g.add(beam);

  return { group: g, lidPivot, beam };
}

/**
 * Parked 3D Sports Jeep standing on the map ready to hop in and drive!
 */
export function build3DParkedJeepMesh(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.55 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0284c7, emissiveIntensity: 0.35, roughness: 0.1 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.6, 2.55), bodyMat);
  chassis.position.y = 0.52;
  g.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 1.35), glassMat);
  cabin.position.set(0, 1.05, -0.15);
  g.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.14, 1.42), bodyMat);
  roof.position.set(0, 1.42, -0.15);
  g.add(roof);

  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12);
  [
    [-0.92, 0.36, 0.8],
    [0.92, 0.36, 0.8],
    [-0.92, 0.36, -0.8],
    [0.92, 0.36, -0.8],
  ].forEach(([wx, wy, wz]) => {
    const w = new THREE.Mesh(wheelGeo, darkMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, wy, wz);
    g.add(w);
  });

  // Glowing pickup ring under parked car
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.55, 1.8, 24),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  g.add(ring);

  return g;
}

/**
 * Parked 3D Helicopter on a Glowing Helipad ready to fly over the river!
 */
export function build3DParkedHeliMesh(): { group: THREE.Group; rotor: THREE.Mesh } {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3, metalness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xca8a04, emissiveIntensity: 0.3 });
  const padMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55, side: THREE.DoubleSide });

  const pad = new THREE.Mesh(new THREE.RingGeometry(1.65, 2.0, 24), padMat);
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.06;
  g.add(pad);

  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.95, 2.15), bodyMat);
  hull.position.y = 0.78;
  g.add(hull);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.58, 0.75), glassMat);
  cockpit.position.set(0, 0.88, 0.92);
  g.add(cockpit);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 1.8), bodyMat);
  tail.position.set(0, 0.85, -1.75);
  g.add(tail);

  const rotor = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.08, 0.24),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.4 })
  );
  rotor.position.y = 1.48;
  g.add(rotor);

  return { group: g, rotor };
}

/**
 * Scenic 3D Snow-Capped Mountain Horizon ringing the outside of the valley!
 */
export function build3DMountainRange(arenaW: number, arenaH: number, rockColor: number): THREE.Group {
  const g = new THREE.Group();
  const mtnMat = new THREE.MeshStandardMaterial({ color: rockColor, roughness: 0.88, flatShading: true });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65, flatShading: true });

  const addPeak = (x: number, z: number, radius: number, height: number) => {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 6), mtnMat);
    peak.position.set(x, height / 2 - 0.3, z);
    g.add(peak);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.38, height * 0.34, 6), snowMat);
    cap.position.set(x, height - height * 0.17 - 0.25, z);
    g.add(cap);
  };

  // North & South mountain chains
  for (let x = -arenaW / 2 - 10; x <= arenaW / 2 + 10; x += 11) {
    const h1 = 9 + Math.abs(Math.sin(x * 0.3)) * 7;
    addPeak(x, -arenaH / 2 - 8.5, 6.2, h1);
    const h2 = 8 + Math.abs(Math.cos(x * 0.25)) * 6;
    addPeak(x, arenaH / 2 + 9.5, 5.8, h2);
  }
  // West & East mountain ridges
  for (let z = -arenaH / 2; z <= arenaH / 2; z += 11) {
    const h3 = 9 + Math.abs(Math.sin(z * 0.4)) * 6;
    addPeak(-arenaW / 2 - 8.5, z, 6.0, h3);
    addPeak(arenaW / 2 + 8.5, z, 6.0, h3);
  }

  return g;
}

/**
 * Dramatic Fortnite-style Elimination UFO Mothership + Multi-Layer Cyan/Violet Tractor Beam + Rising Energy Rings!
 */
export function build3DUfoBeamDrone(): THREE.Group {
  const g = new THREE.Group();

  // Giant Armored Mothership Saucer Disc
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 3.6, 0.95, 24),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.2 })
  );
  disc.position.y = 8.4;
  g.add(disc);

  // Glowing Metallic Rim Ring
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(3.45, 0.18, 10, 28),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 8.2;
  g.add(rim);

  // 8 Bright Neon Perimeter Thruster Lights
  const lightGeo = new THREE.SphereGeometry(0.26, 8, 8);
  const cyanLightMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const violetLightMat = new THREE.MeshBasicMaterial({ color: 0xe879f9 });
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * 2 * i) / 8;
    const bulb = new THREE.Mesh(lightGeo, i % 2 === 0 ? cyanLightMat : violetLightMat);
    bulb.position.set(Math.cos(a) * 3.15, 8.15, Math.sin(a) * 3.15);
    g.add(bulb);
  }

  // Glowing Cockpit Energy Dome
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.65, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.25 })
  );
  dome.position.y = 8.8;
  g.add(dome);

  // Outer Wide Translucent Violet-Cyan Tractor Beam Cone
  const outerBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 3.4, 8.4, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    })
  );
  outerBeam.position.y = 4.2;
  g.add(outerBeam);

  // Inner Bright White-Cyan Core Energy Beam
  const innerBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 1.35, 8.4, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    })
  );
  innerBeam.position.y = 4.2;
  g.add(innerBeam);

  // Ground Target Impact Disc under the Beam
  const groundGlow = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 24),
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
    })
  );
  groundGlow.rotation.x = -Math.PI / 2;
  groundGlow.position.y = 0.09;
  g.add(groundGlow);

  // 3 Rising Energy Rings (animated upward inside AdventureWorld3DRenderer!)
  const risingRings: THREE.Mesh[] = [];
  for (let r = 0; r < 3; r++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.1 - r * 0.3, 0.12, 8, 24),
      new THREE.MeshBasicMaterial({
        color: r % 2 === 0 ? 0x67e8f9 : 0xe879f9,
        transparent: true,
        opacity: 0.85,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.0 + r * 2.4;
    g.add(ring);
    risingRings.push(ring);
  }
  g.userData.risingRings = risingRings;

  g.visible = false;
  return g;
}

/**
 * Realistic 3-Story Roblox Obby Sky-Tower with Solid Risers + Handrails + Fun Neon Slide (Floor 1) +
 * Real Diagonal 3D Sky Zipline (אומגה) from Floor 3 Cloud Summit straight into the Swirling New-World Portal!
 * Origin at world (x=240, y=250):
 * - Floor 1 Stairs: x=240, y=470 -> 280 (height 0 -> 4.6)
 * - Floor 1 Platform: x=240, y=250 (height 4.6) -> Neon Slide going East (+X to x=440) back down to ground
 * - Floor 2 Stairs: x=200 -> 120, y=250 (height 4.6 -> 9.0) -> Floor 2 Platform at (x=96, y=250, height 9.0)
 * - Floor 3 Stairs: x=96, y=290 -> 400 (height 9.0 -> 13.2) -> Cloud Summit at (x=96, y=430, height 13.2)
 * - Sky Zipline (אומגה): from Cloud Summit (x=96, y=430, h=13.2) diagonally across the sky to New-World Portal at (x=460, y=560, h=6.8)!
 */
export function build3DObbyStairsAndSlideMesh(): {
  group: THREE.Group;
  secretPortalRing: THREE.Mesh;
  ziplineTrolley: THREE.Group;
} {
  const g = new THREE.Group();
  const treadMatWood = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.55, metalness: 0.1 });
  const treadMatStone = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6, metalness: 0.2 });
  const treadMatGold = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xb45309,
    emissiveIntensity: 0.28,
    metalness: 0.65,
    roughness: 0.25,
  });
  const riserMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.75, roughness: 0.25 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });

  // FLOOR 1 REALISTIC STAIRS (solid wooden treads + dark risers + silver handrails on BOTH sides!)
  for (let i = 0; i < 8; i++) {
    const stepH = (i + 1) * 0.56;
    const zPos = 11.0 - i * 1.25;
    // Solid dark riser underneath for crisp 3D depth!
    const riser = new THREE.Mesh(new THREE.BoxGeometry(3.4, stepH, 1.18), riserMat);
    riser.position.set(0, stepH / 2, zPos);
    g.add(riser);
    // Warm wooden stair tread on top
    const tread = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.18, 1.32), treadMatWood);
    tread.position.set(0, stepH + 0.06, zPos);
    g.add(tread);
    // Side handrail posts every 2 steps
    if (i % 2 === 0 || i === 7) {
      [-1.72, 1.72].forEach((rx) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 6), railMat);
        post.position.set(rx, stepH + 0.62, zPos);
        g.add(post);
      });
    }
  }
  // Angled side handrails along Floor 1 stairs
  [-1.72, 1.72].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 10.6, 8), railMat);
    rail.position.set(rx, 3.6, 6.6);
    rail.rotation.x = Math.PI / 2 + 0.42;
    g.add(rail);
  });

  // FLOOR 1 PLATFORM at (0, 4.6, 0)
  const plat1 = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 0.45, 4.2),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xd97706, emissiveIntensity: 0.2, roughness: 0.35 })
  );
  plat1.position.set(0, 4.6, 0);
  g.add(plat1);
  [-1.6, 1.6].forEach((px) => {
    const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 4.6, 8), pillarMat);
    pil.position.set(px, 2.3, -1.4);
    g.add(pil);
  });

  // FUN NEON SLIDE from Floor 1 (+X = 2.0, h=4.5) swooping back down to ground (+X = 10.2, h=0.2)!
  const slideLen = 9.4;
  const slideDeck = new THREE.Mesh(
    new THREE.BoxGeometry(slideLen, 0.24, 2.2),
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.55,
      roughness: 0.15,
      metalness: 0.4,
    })
  );
  slideDeck.position.set(6.0, 2.4, 0);
  slideDeck.rotation.z = -0.47;
  g.add(slideDeck);
  [-1.05, 1.05].forEach((rz) => {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(slideLen, 0.45, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xf472b6 })
    );
    rail.position.set(6.0, 2.68, rz);
    rail.rotation.z = -0.47;
    g.add(rail);
  });

  // FLOOR 2 REALISTIC STONE STAIRS going West from x=-2.2 to x=-6.6 (height 4.6 -> 9.0) with risers & rails!
  for (let i = 0; i < 6; i++) {
    const stepH = 4.9 + i * 0.68;
    const xPos = -2.3 - i * 0.85;
    const riser = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.68, 2.9), riserMat);
    riser.position.set(xPos, stepH - 0.34, 0);
    g.add(riser);
    const tread = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.18, 3.1), treadMatStone);
    tread.position.set(xPos, stepH + 0.06, 0);
    g.add(tread);
    if (i % 2 === 0 || i === 5) {
      [-1.48, 1.48].forEach((rz) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 6), railMat);
        post.position.set(xPos, stepH + 0.62, rz);
        g.add(post);
      });
    }
  }
  [-1.48, 1.48].forEach((rz) => {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 6.2, 8), railMat);
    rail.position.set(-4.4, 7.6, rz);
    rail.rotation.z = Math.PI / 2 - 0.66;
    g.add(rail);
  });

  // FLOOR 2 SKY PLATFORM at (-7.2, 9.0, 0) (world x=96, y=250)
  const plat2 = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.45, 3.8),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.3, roughness: 0.25 })
  );
  plat2.position.set(-7.2, 9.0, 0);
  g.add(plat2);
  const pil2 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 9.0, 8), pillarMat);
  pil2.position.set(-7.2, 4.5, 0);
  g.add(pil2);

  // FLOOR 3 REALISTIC GOLDEN STAIRS going NORTH (-Z, away from camera — 100% visible, ZERO occlusion!) (height 9.0 -> 13.2)
  for (let i = 0; i < 6; i++) {
    const stepH = 9.4 + i * 0.65;
    const zPos = -2.2 - i * 0.95;
    const riser = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.65, 0.95), riserMat);
    riser.position.set(-7.2, stepH - 0.32, zPos);
    g.add(riser);
    const tread = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.18, 1.1), treadMatGold);
    tread.position.set(-7.2, stepH + 0.06, zPos);
    g.add(tread);
    if (i % 2 === 0 || i === 5) {
      [-8.7, -5.7].forEach((rx) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 6), railMat);
        post.position.set(rx, stepH + 0.62, zPos);
        g.add(post);
      });
    }
  }
  [-8.7, -5.7].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 6.8, 8), railMat);
    rail.position.set(rx, 12.0, -4.6);
    rail.rotation.x = Math.PI / 2 + 0.58;
    g.add(rail);
  });

  // FLOOR 3 CLOUD SUMMIT PLATFORM at (-7.2, 13.2, -7.8) (world x=96, y=94 — high & 100% open to camera!)
  const summit = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 0.5, 4.4),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xa855f7, emissiveIntensity: 0.3, roughness: 0.3 })
  );
  summit.position.set(-7.2, 13.2, -7.8);
  g.add(summit);
  const pil3 = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.48, 13.2, 8), pillarMat);
  pil3.position.set(-7.2, 6.6, -7.8);
  g.add(pil3);

  // SKY ZIPLINE (אומגה!) LAUNCH GANTRY on Floor 3 Summit -> Diagonal Steel Cable -> Swirling New-World Portal!
  const gantryMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.7, roughness: 0.25 });
  [-1.6, 1.6].forEach((gx) => {
    const gp = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.0, 8), gantryMat);
    gp.position.set(-7.2 + gx, 14.9, -7.8);
    g.add(gp);
  });
  const gantryTop = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.26, 0.32), gantryMat);
  gantryTop.position.set(-7.2, 16.3, -7.8);
  g.add(gantryTop);

  // Taut Diagonal Steel Zipline Cable from (-7.2, 16.2, -7.8) across the sky to Sky Portal Landing (+11.0, 9.4, 8.5)
  const zipStart = new THREE.Vector3(-7.2, 16.2, -7.8);
  const zipEnd = new THREE.Vector3(11.0, 9.4, 8.5);
  const zipDir = new THREE.Vector3().subVectors(zipEnd, zipStart);
  const zipLen = zipDir.length();
  const zipCable = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, zipLen, 8),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  zipCable.position.copy(zipStart).addScaledVector(zipDir, 0.5);
  zipCable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), zipDir.clone().normalize());
  g.add(zipCable);

  // Animated Glowing Golden Zipline Trolley + Handlebar!
  const ziplineTrolley = new THREE.Group();
  const wheel = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.42, 0.42),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.6, metalness: 0.8 })
  );
  ziplineTrolley.add(wheel);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 6), railMat);
  stem.position.y = -0.5;
  ziplineTrolley.add(stem);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 8), gantryMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = -0.95;
  ziplineTrolley.add(bar);
  ziplineTrolley.position.copy(zipStart);
  g.add(ziplineTrolley);

  // Floating Sky Landing Deck + Swirling Violet New-World Portal at end of Zipline (+11.0, 6.8, 8.5 -> world x=460, y=420)
  const portalDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(2.5, 2.1, 0.5, 16),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x7c3aed, emissiveIntensity: 0.35 })
  );
  portalDeck.position.set(11.0, 6.5, 8.5);
  g.add(portalDeck);

  const secretPortalRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.75, 0.28, 12, 30),
    new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x9333ea, emissiveIntensity: 1.3 })
  );
  secretPortalRing.position.set(11.0, 8.6, 8.5);
  g.add(secretPortalRing);

  const portalDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.5, 22),
    new THREE.MeshBasicMaterial({ color: 0xe879f9, transparent: true, opacity: 0.6, side: THREE.DoubleSide })
  );
  portalDisc.position.set(11.0, 8.6, 8.5);
  g.add(portalDisc);

  return { group: g, secretPortalRing, ziplineTrolley };
}

/**
 * Epic Fortnite-style Multi-Panel 3D Sky Glider / Parachute Canopy + Handlebar & Suspension Cords!
 */
export function build3DParachuteMesh(): THREE.Group {
  const g = new THREE.Group();
  // Wide curved aerodynamic Glider Canopy (3 vibrant Fortnite panels!)
  const centerPanel = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.22, 2.2),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.28,
    })
  );
  centerPanel.position.y = 3.65;
  g.add(centerPanel);

  const leftWing = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.2, 1.95),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.4,
      roughness: 0.28,
    })
  );
  leftWing.position.set(-2.15, 3.25, 0);
  leftWing.rotation.z = 0.36;
  g.add(leftWing);

  const rightWing = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.2, 1.95),
    new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 0.4,
      roughness: 0.28,
    })
  );
  rightWing.position.set(2.15, 3.25, 0);
  rightWing.rotation.z = -0.36;
  g.add(rightWing);

  // Suspension cords + horizontal glider handlebar
  const cordMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const cordGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.4, 5);
  [
    [-1.7, 0.6],
    [1.7, 0.6],
    [-1.7, -0.6],
    [1.7, -0.6],
  ].forEach(([cx, cz]) => {
    const cord = new THREE.Mesh(cordGeo, cordMat);
    cord.position.set(cx * 0.62, 2.45, cz * 0.5);
    cord.rotation.z = cx < 0 ? -0.42 : 0.42;
    cord.rotation.x = cz < 0 ? 0.16 : -0.16;
    g.add(cord);
  });

  const handleBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 1.8, 8),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8 })
  );
  handleBar.rotation.z = Math.PI / 2;
  handleBar.position.y = 1.65;
  g.add(handleBar);

  g.visible = false;
  return g;
}

export interface Hero3DVisualSpec {
  body: number;
  armor: number;
  skin: number;
  accent: number;
  visor: number;
  hasCrown: boolean;
  hasCape: boolean;
  hasWings: boolean;
  hasJetpack: boolean;
  hasWizardHat: boolean;
  hasHorns: boolean;
  hasAstroDome: boolean;
  hasDualBlades: boolean;
  hasAntenna: boolean;
  hasWolfEars: boolean;
}

/**
 * Single Source of Truth (Rule 4 DRY) for all 16 Hero Skins in 3D!
 * Used by BOTH RobloxAvatar3DStage (Lobby) and AdventureWorld3DRenderer (Gameplay)
 * so every single skin looks unmistakably unique in 3D!
 */
export function getHero3DVisualSpec(heroId: string, fallbackAccentHex = '#38bdf8'): Hero3DVisualSpec {
  const clean = (fallbackAccentHex || '').replace('#', '').trim();
  const fallbackAccent = /^[0-9a-fA-F]{6}$/.test(clean) ? parseInt(clean, 16) : 0x38bdf8;
  const base: Hero3DVisualSpec = {
    body: 0x0f172a,
    armor: 0x1e3a5f,
    skin: 0xf6c9a0,
    accent: fallbackAccent,
    visor: fallbackAccent,
    hasCrown: false,
    hasCape: false,
    hasWings: false,
    hasJetpack: false,
    hasWizardHat: false,
    hasHorns: false,
    hasAstroDome: false,
    hasDualBlades: false,
    hasAntenna: false,
    hasWolfEars: false,
  };

  switch (heroId) {
    case 'hero-robo':
      return { ...base, body: 0xe2e8f0, armor: 0x94a3b8, skin: 0xf8fafc, accent: 0x06b6d4, visor: 0x22d3ee, hasJetpack: true, hasAntenna: true };
    case 'hero-astro':
      return { ...base, body: 0xf8fafc, armor: 0xf97316, skin: 0xf6c9a0, accent: 0x38bdf8, visor: 0xfef08a, hasAstroDome: true, hasJetpack: true };
    case 'hero-phoenix':
      return { ...base, body: 0x7f1d1d, armor: 0xea580c, skin: 0xfde68a, accent: 0xfacc15, visor: 0xfef08a, hasWings: true, hasCape: true };
    case 'hero-dragon':
      return { ...base, body: 0x991b1b, armor: 0xd97706, skin: 0xfca5a5, accent: 0xf59e0b, visor: 0xfef08a, hasWings: true, hasHorns: true };
    case 'hero-shadow':
      return { ...base, body: 0x09090b, armor: 0x3b0764, skin: 0x1e1b4b, accent: 0xd946ef, visor: 0xf0abfc, hasCape: true, hasDualBlades: true };
    case 'hero-titan':
      return { ...base, body: 0x475569, armor: 0xb91c1c, skin: 0x94a3b8, accent: 0xfacc15, visor: 0x38bdf8, hasJetpack: true };
    case 'hero-king':
      return { ...base, body: 0x1e3a8a, armor: 0xf59e0b, skin: 0xf6c9a0, accent: 0xfde047, visor: 0x38bdf8, hasCrown: true, hasCape: true };
    case 'hero-wizard':
      return { ...base, body: 0x4c1d95, armor: 0x7c3aed, skin: 0xf6c9a0, accent: 0xc084fc, visor: 0x38bdf8, hasWizardHat: true, hasCape: true };
    case 'hero-galaxy':
      return { ...base, body: 0x1e1b4b, armor: 0x6d28d9, skin: 0x312e81, accent: 0x38bdf8, visor: 0xe879f9, hasAstroDome: true, hasCape: true };
    case 'hero-samurai':
      return { ...base, body: 0x1e1b4b, armor: 0xbe185d, skin: 0xf6c9a0, accent: 0x22d3ee, visor: 0xf472b6, hasHorns: true, hasDualBlades: true };
    case 'hero-frostqueen':
      return { ...base, body: 0xe0f2fe, armor: 0x38bdf8, skin: 0xfef2f2, accent: 0x7dd3fc, visor: 0x0ea5e9, hasCrown: true, hasCape: true };
    case 'hero-cyberwolf':
      return { ...base, body: 0x334155, armor: 0xea580c, skin: 0x64748b, accent: 0xf97316, visor: 0xfef08a, hasWolfEars: true, hasCape: true };
    case 'hero-omega':
      return { ...base, body: 0x18181b, armor: 0xeab308, skin: 0x27272a, accent: 0xf59e0b, visor: 0xef4444, hasCrown: true, hasWings: true, hasHorns: true };
    case 'hero-prism':
      return { ...base, body: 0xf8fafc, armor: 0x38bdf8, skin: 0xe0f2fe, accent: 0xf472b6, visor: 0xa855f7, hasCrown: true, hasWings: true };
    case 'hero-eternal':
      return { ...base, body: 0x312e81, armor: 0xf59e0b, skin: 0xfef9c3, accent: 0xf0abfc, visor: 0x22d3ee, hasCrown: true, hasWings: true, hasDualBlades: true };
    default:
      // hero-ninja
      return base;
  }
}
