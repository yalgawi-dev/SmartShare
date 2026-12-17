'use client';

/**
 * Zero-KB Web Audio API Gaming Sound Engine for Kids Calendar Mode (Rule 6, 8, 13).
 * Synthesizes authentic Roblox / Brawl Stars style tactile sounds:
 * - Chest Shake & Rising Drumroll
 * - Epic Loot Reveal Chord & Sparkle Arpeggio
 * - Coin / XP Ding (with Double-XP power chime!)
 * - 100% Victory Fanfare
 * Works natively on iOS Safari/Chrome & Android with zero external MP3 latency.
 */

const MUTE_KEY = 'smartshare_kids_sound_muted_v1';

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctx();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function isKidsSoundMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setKidsSoundMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'triangle',
  volume = 0.14,
  endFreq?: number
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** Rhythmic chest-shake & rising drumroll tension (700ms) */
export function playChestShakeSound(): void {
  if (isKidsSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const steps = [0, 0.11, 0.21, 0.30, 0.38, 0.45, 0.51, 0.57, 0.62];
  steps.forEach((t, idx) => {
    const baseFreq = 190 + idx * 38;
    playTone(ctx, baseFreq, t, 0.075, 'triangle', 0.13, baseFreq * 1.18);
  });
}

/** Sparkling Roblox / Brawl Stars style chest reveal chime */
export function playChestRevealSound(isEpic = false): void {
  if (isKidsSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const notes = isEpic
    ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98] // C5 E5 G5 C6 E6 G6
    : [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  notes.forEach((freq, idx) => {
    playTone(ctx, freq, idx * 0.065, isEpic ? 0.42 : 0.32, 'sine', 0.16);
    playTone(ctx, freq * 2, idx * 0.065 + 0.01, 0.22, 'triangle', 0.05);
  });
}

/** Crisp Coin / XP gain chime (double sparkle when 2x XP active!) */
export function playXpCoinSound(isDoubleXp = false): void {
  if (isKidsSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  playTone(ctx, 987.77, 0, 0.11, 'sine', 0.14); // B5
  playTone(ctx, 1318.51, 0.08, 0.24, 'sine', 0.15); // E6
  if (isDoubleXp) {
    playTone(ctx, 1567.98, 0.16, 0.26, 'triangle', 0.15); // G6
    playTone(ctx, 1975.53, 0.23, 0.32, 'sine', 0.14); // B6
  }
}

/** Triumphant Victory Fanfare when reaching 100% goal! */
export function playVictoryFanfareSound(): void {
  if (isKidsSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const seq: Array<[number, number, number]> = [
    [523.25, 0.0, 0.14],   // C5
    [659.25, 0.13, 0.14],  // E5
    [783.99, 0.26, 0.14],  // G5
    [1046.5, 0.40, 0.55],  // C6 (hold)
    [783.99, 0.40, 0.55],  // G5 harmony
    [659.25, 0.40, 0.55],  // E5 harmony
  ];
  seq.forEach(([f, start, dur]) => playTone(ctx, f, start, dur, 'triangle', 0.14));
}
