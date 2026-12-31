'use client';

import React, { useEffect, useRef } from 'react';
import { WORLD_HEIGHT, WORLD_WIDTH } from '@/utils/kidsAdventureEngine';
import type { Adventure3DPlayerRef, Adventure3DWorldRef } from './AdventureWorld3DRenderer';
import type { LiveAdventureRoom } from '@/services/kidsAdventureMultiplayerService';

export interface AdventureBuiltWall {
  id: string;
  x: number;
  y: number;
  angle: number;
  hp: number;
  expiresAt: number;
}

interface AdventureWorld3DMinimapProps {
  playerRef: React.MutableRefObject<Adventure3DPlayerRef>;
  worldRef: React.MutableRefObject<Adventure3DWorldRef>;
  builtWallsRef: React.MutableRefObject<AdventureBuiltWall[]>;
  liveRoomRef: React.MutableRefObject<LiveAdventureRoom | null>;
  myUid: string;
  portalX: number;
  portalY: number;
  portalUnlocked: boolean;
}

/**
 * Translucent Roblox / Fortnite Corner Radar Minimap (Rules 6, 8, 13).
 * Renders the full 1600x1100 world at ~15fps so kids can instantly orient themselves
 * and locate key chests, bosses, rescue pets, built walls, and the victory portal.
 */
export const AdventureWorld3DMinimap: React.FC<AdventureWorld3DMinimapProps> = ({
  playerRef,
  worldRef,
  builtWallsRef,
  liveRoomRef,
  myUid,
  portalX,
  portalY,
  portalUnlocked,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const portalRef = useRef({ portalX, portalY, portalUnlocked });
  portalRef.current = { portalX, portalY, portalUnlocked };

  useEffect(() => {
    let rafId = 0;
    let frame = 0;
    const W = 104;
    const H = 72;

    const draw = () => {
      rafId = requestAnimationFrame(draw);
      frame += 1;
      if (frame % 4 !== 0) return; // ~15fps is plenty for radar & saves battery

      const c = canvasRef.current;
      const ctx = c?.getContext('2d');
      if (!c || !ctx) return;

      ctx.clearRect(0, 0, W, H);
      // Dark translucent radar backdrop
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(0, 0, W, H);

      // Center road + exact physics-synced river (x=775..845, y=560..1100)
      ctx.fillStyle = 'rgba(71, 85, 105, 0.55)';
      ctx.fillRect(0, H * 0.46, W, H * 0.08);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.fillRect(W * (775 / WORLD_WIDTH), H * (560 / WORLD_HEIGHT), W * (70 / WORLD_WIDTH), H * ((WORLD_HEIGHT - 560) / WORLD_HEIGHT));

      const sx = W / WORLD_WIDTH;
      const sy = H / WORLD_HEIGHT;

      // Built walls (cyan bars)
      ctx.fillStyle = '#38bdf8';
      for (const wall of builtWallsRef.current) {
        ctx.fillRect(wall.x * sx - 2.5, wall.y * sy - 1.5, 5, 3);
      }

      // Unopened chests (gold for key chests, soft blue for normal)
      for (const ch of worldRef.current.chests) {
        if (ch.opened) continue;
        ctx.beginPath();
        ctx.arc(ch.x * sx, ch.y * sy, ch.hasStageKey ? 2.8 : 1.8, 0, Math.PI * 2);
        ctx.fillStyle = ch.hasStageKey ? '#facc15' : '#93c5fd';
        ctx.fill();
      }

      // Rescue pets (emerald dots)
      for (const pt of worldRef.current.rescuePets) {
        if (pt.rescued) continue;
        ctx.beginPath();
        ctx.arc(pt.x * sx, pt.y * sy, 2.7, 0, Math.PI * 2);
        ctx.fillStyle = '#34d399';
        ctx.fill();
      }

      // Victory portal
      if (portalRef.current.portalUnlocked) {
        ctx.beginPath();
        ctx.arc(portalRef.current.portalX * sx, portalRef.current.portalY * sy, 4, 0, Math.PI * 2);
        ctx.strokeStyle = '#6ee7b7';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Enemies & Stage Boss
      for (const en of worldRef.current.enemies) {
        if (en.defeated) continue;
        ctx.beginPath();
        ctx.arc(en.x * sx, en.y * sy, en.isStageBoss ? 3.8 : 2, 0, Math.PI * 2);
        ctx.fillStyle = en.isStageBoss ? '#ef4444' : '#fb923c';
        ctx.fill();
      }

      // Live multiplayer friends
      const room = liveRoomRef.current;
      if (room?.players) {
        for (const pl of Object.values(room.players)) {
          if (pl.uid === myUid) continue;
          ctx.beginPath();
          ctx.arc(pl.x * sx, pl.y * sy, 2.6, 0, Math.PI * 2);
          ctx.fillStyle = '#4ade80';
          ctx.fill();
        }
      }

      // Local player (bright pulsing white/cyan dot)
      const px = playerRef.current.x * sx;
      const py = playerRef.current.y * sy;
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [playerRef, worldRef, builtWallsRef, liveRoomRef, myUid]);

  return (
    <div
      style={{
        position: 'absolute',
        top: 'calc(max(8px, env(safe-area-inset-top)) + 46px)',
        left: '10px',
        zIndex: 19,
        borderRadius: '12px',
        overflow: 'hidden',
        border: '1.5px solid rgba(148, 163, 184, 0.5)',
        boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
        pointerEvents: 'none',
      }}
    >
      <canvas ref={canvasRef} width={104} height={72} style={{ display: 'block', width: '104px', height: '72px' }} />
      <div
        style={{
          position: 'absolute',
          bottom: '2px',
          right: '4px',
          fontSize: '0.52rem',
          fontWeight: 900,
          color: 'rgba(226,232,240,0.85)',
          textShadow: '0 1px 2px #000',
        }}
      >
        מפה
      </div>
    </div>
  );
};
