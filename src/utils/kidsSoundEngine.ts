'use client';

/**
 * Zero-KB Web Audio API Gaming Sound Engine for Kids Calendar & Battle Arena (Rule 6, 8, 13).
 * Synthesizes authentic Roblox / Brawl Stars style tactile sounds:
 * - iOS Safari / WebKit silent-buffer AudioContext unlock (fixes silent audio on iPhone!)
 * - Battle Start Horn & Sword Draw
 * - Hero Attack Slash + Impact Thump + Combo Crit Sparkle
 * - Boss Hit / Shield Crack Crunch
 * - Boss KO Explosion + Victory Fanfare
 * - Defeat Descend & Low-Time Tension Tick
 * - Chest Shake, Loot Reveal, Coin / XP Ding, UI Pop
 */

const MUTE_KEY = 'smartshare_kids_sound_muted_v1';

let sharedCtx: AudioContext | null = null;
let iosUnlocked = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctx();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

/**
 * Call synchronously inside any button click / touch handler on iOS Safari
 * so AudioContext stays unlocked even across async awaits.
 */
export function unlockKidsAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  if (!iosUnlocked) {
    try {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
      iosUnlocked = true;
    } catch {
      // ignore unlock errors
    }
  }
}

/** Ensures AudioContext is resumed before scheduling notes (prevents dropped first sound on iOS) */
function withReadyAudio(fn: (ctx: AudioContext) => void): void {
  if (isKidsSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx
      .resume()
      .then(() => fn(ctx))
      .catch(() => {});
  } else {
    fn(ctx);
  }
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
  volume = 0.16,
  endFreq?: number
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), now);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.025);
}

/** Synthesizes short filtered white-noise burst for sword swooshes, impacts & explosions */
function playNoiseBurst(
  ctx: AudioContext,
  startOffset: number,
  duration: number,
  volume = 0.14,
  filterFreq = 1200,
  filterType: BiquadFilterType = 'bandpass'
) {
  const sampleRate = ctx.sampleRate || 44100;
  const frameCount = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(filterFreq, ctx.currentTime + startOffset);

  const gain = ctx.createGain();
  const now = ctx.currentTime + startOffset;
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(now);
  src.stop(now + duration + 0.02);
}

/** Subtle crisp Roblox-style UI tap pop */
export function playUiTapSound(): void {
  withReadyAudio((ctx) => {
    playTone(ctx, 540, 0, 0.055, 'sine', 0.1, 760);
  });
}

/** Epic Battle Start Horn + Sword Draw Swoosh */
export function playBattleStartSound(): void {
  withReadyAudio((ctx) => {
    // Metallic sword swoosh
    playNoiseBurst(ctx, 0, 0.14, 0.14, 2400, 'highpass');
    // Heroic 3-note battle horn
    playTone(ctx, 329.63, 0.04, 0.13, 'sawtooth', 0.11); // E4
    playTone(ctx, 440.0, 0.16, 0.13, 'sawtooth', 0.12); // A4
    playTone(ctx, 659.25, 0.28, 0.34, 'triangle', 0.18); // E5
    playTone(ctx, 329.63, 0.28, 0.34, 'sine', 0.12); // E4 bass
  });
}

/** Punchy Hero Attack: Sword/Laser Slash + Impact Boom + Rising Combo Crit Sparkle! */
export function playHeroAttackSound(combo = 1): void {
  withReadyAudio((ctx) => {
    const pitchBoost = 1 + Math.min(combo - 1, 5) * 0.08;
    // Fast attack whoosh
    playNoiseBurst(ctx, 0, 0.09, 0.15, 1900 * pitchBoost, 'bandpass');
    // Impact punch bass drop
    playTone(ctx, 185 * pitchBoost, 0.04, 0.14, 'triangle', 0.22, 58);
    // Crisp hit confirm chime
    playTone(ctx, 784 * pitchBoost, 0.06, 0.13, 'sine', 0.15, 1046 * pitchBoost);
    // Combo Crit electric arpeggio on 2x+ streak
    if (combo >= 2) {
      playTone(ctx, 1174.66 * Math.min(pitchBoost, 1.3), 0.12, 0.18, 'triangle', 0.16);
      playTone(ctx, 1567.98 * Math.min(pitchBoost, 1.3), 0.18, 0.22, 'sine', 0.16);
    }
  });
}

/** Dramatic Boss Hit / Shield Crack when answering wrong */
export function playBossHitSound(): void {
  withReadyAudio((ctx) => {
    // Heavy crunch noise
    playNoiseBurst(ctx, 0, 0.18, 0.18, 420, 'lowpass');
    // Harsh descending buzz
    playTone(ctx, 210, 0, 0.22, 'sawtooth', 0.14, 82);
    playTone(ctx, 155, 0.12, 0.24, 'square', 0.1, 68);
  });
}

/** Multi-layered Boss KO Explosion + Sparkle Burst */
export function playBossKoExplosionSound(): void {
  withReadyAudio((ctx) => {
    // Deep explosion rumble
    playNoiseBurst(ctx, 0, 0.45, 0.24, 340, 'lowpass');
    playTone(ctx, 140, 0, 0.38, 'sawtooth', 0.18, 36);
    // Triumphant rising victory sparkles
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((f, i) => {
      playTone(ctx, f, 0.18 + i * 0.065, 0.34, 'triangle', 0.16);
    });
  });
}

/** Classic descending game-over synth when time/hearts run out */
export function playBattleDefeatSound(): void {
  withReadyAudio((ctx) => {
    playTone(ctx, 392.0, 0.0, 0.18, 'triangle', 0.14, 370);
    playTone(ctx, 349.23, 0.18, 0.18, 'triangle', 0.14, 330);
    playTone(ctx, 311.13, 0.36, 0.2, 'triangle', 0.14, 293.66);
    playTone(ctx, 261.63, 0.56, 0.42, 'sawtooth', 0.11, 220);
  });
}

/** Crisp tension tick during final 10 seconds */
export function playTimerTickSound(urgent = false): void {
  withReadyAudio((ctx) => {
    playTone(ctx, urgent ? 980 : 720, 0, 0.045, 'square', urgent ? 0.09 : 0.06);
  });
}

/** Rhythmic chest-shake & rising drumroll tension (700ms) */
export function playChestShakeSound(): void {
  withReadyAudio((ctx) => {
    const steps = [0, 0.11, 0.21, 0.30, 0.38, 0.45, 0.51, 0.57, 0.62];
    steps.forEach((t, idx) => {
      const baseFreq = 190 + idx * 38;
      playTone(ctx, baseFreq, t, 0.075, 'triangle', 0.15, baseFreq * 1.18);
    });
  });
}

/** Sparkling Roblox / Brawl Stars style chest reveal chime */
export function playChestRevealSound(isEpic = false): void {
  withReadyAudio((ctx) => {
    const notes = isEpic
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98]
      : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      playTone(ctx, freq, idx * 0.065, isEpic ? 0.42 : 0.32, 'sine', 0.17);
      playTone(ctx, freq * 2, idx * 0.065 + 0.01, 0.22, 'triangle', 0.06);
    });
  });
}

/** Crisp Coin / XP gain chime (double sparkle when 2x XP active!) */
export function playXpCoinSound(isDoubleXp = false): void {
  withReadyAudio((ctx) => {
    playTone(ctx, 987.77, 0, 0.11, 'sine', 0.15); // B5
    playTone(ctx, 1318.51, 0.08, 0.24, 'sine', 0.16); // E6
    if (isDoubleXp) {
      playTone(ctx, 1567.98, 0.16, 0.26, 'triangle', 0.16); // G6
      playTone(ctx, 1975.53, 0.23, 0.32, 'sine', 0.15); // B6
    }
  });
}

/** Triumphant Victory Fanfare when reaching 100% goal! */
export function playVictoryFanfareSound(): void {
  withReadyAudio((ctx) => {
    const seq: Array<[number, number, number]> = [
      [523.25, 0.0, 0.14],   // C5
      [659.25, 0.13, 0.14],  // E5
      [783.99, 0.26, 0.14],  // G5
      [1046.5, 0.40, 0.55],  // C6 (hold)
      [783.99, 0.40, 0.55],  // G5 harmony
      [659.25, 0.40, 0.55],  // E5 harmony
    ];
    seq.forEach(([f, start, dur]) => playTone(ctx, f, start, dur, 'triangle', 0.16));
  });
}
