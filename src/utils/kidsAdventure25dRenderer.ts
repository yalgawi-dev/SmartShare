import type { AdventureLandmark } from './kidsAdventureEngine';

export interface SuperShockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

/**
 * Bakes rich 2.5D layered biome terrain, ground shadows, 3D trees, faceted boulders,
 * roads, river ripples, and buildings ONCE per stage onto an offscreen canvas (0ms CPU per frame!).
 */
export function bake25dStaticWorldCanvas(
  worldWidth: number,
  worldHeight: number,
  landmarks: AdventureLandmark[]
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = worldWidth;
  canvas.height = worldHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Rich 2.5D Biome Grounds with subtle depth gradients
  const forestGrad = ctx.createLinearGradient(0, 0, 800, 560);
  forestGrad.addColorStop(0, '#166534');
  forestGrad.addColorStop(1, '#14532d');
  ctx.fillStyle = forestGrad;
  ctx.fillRect(0, 0, 800, 560);

  // Subtle grass tufts in Forest
  ctx.fillStyle = 'rgba(74, 222, 128, 0.14)';
  for (let gx = 35; gx < 780; gx += 68) {
    for (let gy = 35; gy < 540; gy += 64) {
      const ox = (gy % 128 === 35 ? 18 : 0);
      ctx.beginPath();
      ctx.ellipse(gx + ox, gy, 16, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Cyber City biome (top-right)
  const cityGrad = ctx.createLinearGradient(800, 0, 1600, 560);
  cityGrad.addColorStop(0, '#1e293b');
  cityGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = cityGrad;
  ctx.fillRect(800, 0, 800, 560);

  // Subtle cyber grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 800; x <= 1600; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 560);
    ctx.stroke();
  }
  for (let y = 0; y <= 560; y += 48) {
    ctx.beginPath();
    ctx.moveTo(800, y);
    ctx.lineTo(1600, y);
    ctx.stroke();
  }

  // Asphalt roads + dashed markings
  ctx.fillStyle = '#334155';
  ctx.fillRect(800, 260, 800, 54);
  ctx.fillRect(1140, 0, 54, 560);
  ctx.strokeStyle = '#facc15';
  ctx.setLineDash([14, 14]);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(800, 287);
  ctx.lineTo(1600, 287);
  ctx.stroke();
  ctx.setLineDash([]);

  // Desert Oasis biome (bottom-left)
  const desertGrad = ctx.createLinearGradient(0, 560, 800, 1100);
  desertGrad.addColorStop(0, '#b45309');
  desertGrad.addColorStop(1, '#78350f');
  ctx.fillStyle = desertGrad;
  ctx.fillRect(0, 560, 800, 540);

  // Soft desert dune ripples
  ctx.fillStyle = 'rgba(253, 230, 138, 0.1)';
  for (let dx = 50; dx < 750; dx += 110) {
    for (let dy = 610; dy < 1060; dy += 95) {
      ctx.beginPath();
      ctx.ellipse(dx, dy, 38, 12, -0.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Boss Volcano biome (bottom-right)
  const lavaGrad = ctx.createLinearGradient(800, 560, 1600, 1100);
  lavaGrad.addColorStop(0, '#450a0a');
  lavaGrad.addColorStop(1, '#290505');
  ctx.fillStyle = lavaGrad;
  ctx.fillRect(800, 560, 800, 540);

  // Glowing magma veins
  ctx.strokeStyle = 'rgba(249, 115, 22, 0.22)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(860 + i * 115, 580);
    ctx.quadraticCurveTo(910 + i * 110, 820, 850 + i * 120, 1080);
    ctx.stroke();
  }

  // River & 2.5D Wooden Bridge with plank details & shadow
  ctx.fillStyle = '#0369a1';
  ctx.fillRect(780, 560, 60, 540);
  ctx.fillStyle = 'rgba(125, 211, 252, 0.22)';
  for (let ry = 580; ry < 1080; ry += 42) {
    ctx.fillRect(794, ry, 8, 18);
    ctx.fillRect(816, ry + 16, 6, 14);
  }
  // Bridge shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(776, 753, 76, 80);
  // Bridge wood planks
  ctx.fillStyle = '#b45309';
  ctx.fillRect(772, 745, 76, 80);
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  for (let py = 755; py < 825; py += 12) {
    ctx.beginPath();
    ctx.moveTo(772, py);
    ctx.lineTo(848, py);
    ctx.stroke();
  }
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(772, 745, 76, 80);

  // 2. Bake 2.5D Solid Landmarks (Trees, Palms, Rocks, Houses, Castle, Garage) — bushes are rendered dynamically!
  const sortedStatic = [...landmarks]
    .filter((lm) => lm.kind !== 'bush')
    .sort((a, b) => a.y - b.y);

  for (const lm of sortedStatic) {
    if (lm.kind === 'tree') {
      draw25dTree(ctx, lm.x, lm.y, lm.size);
    } else if (lm.kind === 'rock') {
      draw25dRock(ctx, lm.x, lm.y, lm.size);
    } else if (lm.kind === 'palm') {
      draw25dPalm(ctx, lm.x, lm.y, lm.size);
    } else {
      // 2.5D Ground shadow + building pedestal
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(lm.x + 6, lm.y + lm.size * 0.38, lm.size * 0.62, lm.size * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `${lm.size}px system-ui`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const icon = lm.kind === 'house' ? '🏠' : lm.kind === 'garage' ? '⛽' : '🏰';
      ctx.fillText(icon, lm.x, lm.y);

      if (lm.label) {
        ctx.font = 'bold 12px system-ui';
        const tw = ctx.measureText(lm.label).width;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.beginPath();
        ctx.roundRect(lm.x - tw / 2 - 8, lm.y + lm.size * 0.52, tw + 16, 20, 8);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(lm.label, lm.x, lm.y + lm.size * 0.52 + 10);
      }
    }
  }

  return canvas;
}

function draw25dTree(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const r = size * 0.68;
  // Directional 2.5D ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(x + 8, y + r * 0.52, r * 0.92, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  // 3D Trunk
  ctx.fillStyle = '#78350f';
  ctx.fillRect(x - 5, y - 4, 10, r * 0.62);
  ctx.fillStyle = '#92400e';
  ctx.fillRect(x - 3, y - 4, 4, r * 0.6);
  // 3-Tier 2.5D Shaded Canopy
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.arc(x, y - r * 0.15, r * 0.78, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(x - r * 0.18, y - r * 0.32, r * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.arc(x - r * 0.25, y - r * 0.45, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
}

function draw25dPalm(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const r = size * 0.65;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(x + 9, y + r * 0.5, r * 0.85, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `${size}px system-ui`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🌴', x, y);
}

function draw25dRock(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const r = size * 0.62;
  // Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.ellipse(x + 6, y + r * 0.42, r * 0.95, r * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  // Base boulder
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.88, r * 0.66, 0, 0, Math.PI * 2);
  ctx.fill();
  // Top highlight facet (2.5D lighting!)
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.2, y - r * 0.22, r * 0.48, r * 0.3, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.88, r * 0.66, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * Renders Brawl Stars interactive stealth bushes (turn translucent when the player hides inside!).
 */
export function drawInteractive25dBushes(
  ctx: CanvasRenderingContext2D,
  landmarks: AdventureLandmark[],
  playerX: number,
  playerY: number,
  camX: number,
  camY: number,
  vw: number,
  vh: number,
  tick: number
): boolean {
  let playerInsideAnyBush = false;
  const sway = Math.sin(tick * 0.05) * 1.4;

  for (const lm of landmarks) {
    if (lm.kind !== 'bush') continue;
    // Viewport cull for crisp 60FPS
    if (lm.x < camX - 80 || lm.x > camX + vw + 80 || lm.y < camY - 80 || lm.y > camY + vh + 80) {
      continue;
    }
    const r = lm.size * 0.72;
    const dist = Math.hypot(playerX - lm.x, playerY - lm.y);
    const isInside = dist < r + 10;
    if (isInside) playerInsideAnyBush = true;

    ctx.save();
    ctx.globalAlpha = isInside ? 0.44 : 0.94;

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(lm.x + 4, lm.y + r * 0.42, r * 1.05, r * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    // Multi-lobe lush 2.5D bush cluster
    const lobes = [
      { dx: -r * 0.42, dy: r * 0.08, rad: r * 0.56, col: '#15803d' },
      { dx: r * 0.42, dy: r * 0.08, rad: r * 0.54, col: '#166534' },
      { dx: sway * 0.6, dy: -r * 0.14, rad: r * 0.64, col: '#22c55e' },
      { dx: -r * 0.16 + sway, dy: -r * 0.28, rad: r * 0.34, col: '#4ade80' },
    ];
    for (const lb of lobes) {
      ctx.fillStyle = lb.col;
      ctx.beginPath();
      ctx.arc(lm.x + lb.dx, lm.y + lb.dy, lb.rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle stealth ring when player is hidden inside!
    if (isInside) {
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(lm.x, lm.y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  return playerInsideAnyBush;
}

/**
 * Smooth circle-sliding collision against solid 2.5D trees, palms, and rocks.
 */
export function resolve25dObstacleCollision(
  x: number,
  y: number,
  entityRadius: number,
  landmarks: AdventureLandmark[]
): { x: number; y: number } {
  let nx = x;
  let ny = y;
  for (const lm of landmarks) {
    if (lm.kind !== 'tree' && lm.kind !== 'rock' && lm.kind !== 'palm') continue;
    const obsR = lm.size * 0.42;
    const dx = nx - lm.x;
    const dy = ny - lm.y;
    const dist = Math.hypot(dx, dy);
    const minDist = entityRadius + obsR;
    if (dist > 0.01 && dist < minDist) {
      const push = minDist - dist;
      nx += (dx / dist) * push;
      ny += (dy / dist) * push;
    }
  }
  return { x: nx, y: ny };
}

/**
 * Draws the expanding 2.5D Super Nova Shockwave ring when the child triggers ⚡ SUPER!
 */
export function drawSuperShockwave(ctx: CanvasRenderingContext2D, wave: SuperShockwave | null) {
  if (!wave || wave.alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = wave.alpha;
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(wave.x, wave.y, Math.max(4, wave.radius - 12), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
