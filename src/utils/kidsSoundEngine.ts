'use client';

/**
 * iOS-Proof Zero-KB Gaming Sound Engine for Kids Calendar & Battle Arena (Rule 6, 8, 13, 21).
 *
 * Why previous Web Audio API (`AudioContext`) was silent on iPhones:
 * - On iOS Safari, `AudioContext` uses the `ambient` audio category, which is 100% MUTED whenever
 *   the iPhone's physical Silent/Ring switch is on Silent (even at 100% media volume!).
 * - HTML5 `<audio>` playing a pure binary PCM WAV `Blob` (`URL.createObjectURL`, zero Base64!)
 *   uses iOS's `playback` Media channel — so sounds play LOUD AND CLEAR on every iPhone even
 *   with the physical Silent switch enabled, AND stay unlocked across async `await` calls!
 */

const MUTE_KEY = 'smartshare_kids_sound_muted_v1';
const SAMPLE_RATE = 22050;

type SoundId =
  | 'ui_tap'
  | 'battle_start'
  | 'hero_attack'
  | 'hero_attack_combo'
  | 'boss_hit'
  | 'boss_ko'
  | 'battle_defeat'
  | 'timer_tick'
  | 'timer_tick_urgent'
  | 'chest_shake'
  | 'chest_reveal'
  | 'chest_reveal_epic'
  | 'xp_coin'
  | 'xp_coin_2x'
  | 'victory_fanfare'
  | 'dragon_fire'
  | 'dragon_fire_combo'
  | 'match_wrong'
  | 'emote_victory_dance'
  | 'emote_super_charge'
  | 'emote_rock_star'
  | 'emote_ninja_flip'
  | 'emote_royal_salute'
  | 'ufo_abduction'
  | 'hero_sig_robo'
  | 'hero_sig_ninja'
  | 'hero_sig_dragon'
  | 'hero_sig_knight'
  | 'hero_sig_wizard'
  | 'hero_sig_astro'
  | 'hero_sig_wolf'
  | 'hero_sig_boss'
  | 'lobby_focus_bgm';

interface NoteSpec {
  start: number;
  dur: number;
  freq: number;
  endFreq?: number;
  vol: number;
  wave?: 'sine' | 'triangle' | 'square' | 'sawtooth' | 'noise';
}

const wavUrlCache = new Map<SoundId, string>();
let silentWavUrl: string | null = null;
let audioPool: HTMLAudioElement[] = [];
let poolCursor = 0;
let audioUnlocked = false;
let sharedCtx: AudioContext | null = null;

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1)
  );
}

/** Encodes Float32 PCM samples (-1..1) into a pure binary 16-bit mono WAV Blob URL (Zero Base64 — Rule 21) */
function encodePcmToWavBlobUrl(samples: Float32Array, sampleRate = SAMPLE_RATE): string {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

/** Synthesizes a multi-note sound sequence into a Float32 PCM buffer */
function synthesizeNotes(notes: NoteSpec[]): Float32Array {
  const totalSec = Math.max(0.06, ...notes.map((n) => n.start + n.dur)) + 0.03;
  const totalSamples = Math.ceil(totalSec * SAMPLE_RATE);
  const out = new Float32Array(totalSamples);

  for (const n of notes) {
    const startIdx = Math.max(0, Math.floor(n.start * SAMPLE_RATE));
    const len = Math.max(1, Math.floor(n.dur * SAMPLE_RATE));
    const endIdx = Math.min(totalSamples, startIdx + len);
    const attackSamples = Math.max(1, Math.floor(0.008 * SAMPLE_RATE));
    const wave = n.wave || 'triangle';
    let phase = 0;

    for (let i = startIdx; i < endIdx; i++) {
      const local = i - startIdx;
      const tNorm = local / len;
      const curFreq =
        n.endFreq && n.endFreq !== n.freq
          ? n.freq * Math.pow(n.endFreq / n.freq, tNorm)
          : n.freq;

      let env = 1;
      if (local < attackSamples) {
        env = local / attackSamples;
      } else {
        env = Math.pow(1 - tNorm, 1.45);
      }

      let sample = 0;
      if (wave === 'noise') {
        sample = Math.random() * 2 - 1;
      } else {
        phase += (2 * Math.PI * curFreq) / SAMPLE_RATE;
        if (wave === 'sine') {
          sample = Math.sin(phase);
        } else if (wave === 'square') {
          sample = Math.sin(phase) >= 0 ? 0.75 : -0.75;
        } else if (wave === 'sawtooth') {
          sample = 2 * ((phase / (2 * Math.PI)) % 1) - 1;
        } else {
          // triangle
          sample = (2 / Math.PI) * Math.asin(Math.sin(phase));
        }
      }

      out[i] += sample * n.vol * env;
    }
  }

  // Soft limiter to prevent clipping while keeping sounds crisp and loud on phone speakers
  for (let i = 0; i < totalSamples; i++) {
    out[i] = Math.tanh(out[i] * 1.35);
  }
  return out;
}

function getSoundNotes(id: SoundId): NoteSpec[] {
  switch (id) {
    case 'ui_tap':
      return [{ start: 0, dur: 0.06, freq: 560, endFreq: 820, vol: 0.32, wave: 'sine' }];
    case 'battle_start':
      return [
        { start: 0, dur: 0.13, freq: 2200, vol: 0.2, wave: 'noise' },
        { start: 0.04, dur: 0.14, freq: 329.63, vol: 0.34, wave: 'sawtooth' },
        { start: 0.16, dur: 0.14, freq: 440, vol: 0.36, wave: 'sawtooth' },
        { start: 0.28, dur: 0.38, freq: 659.25, vol: 0.45, wave: 'triangle' },
        { start: 0.28, dur: 0.38, freq: 329.63, vol: 0.28, wave: 'sine' },
      ];
    case 'hero_attack':
      return [
        { start: 0, dur: 0.08, freq: 1800, vol: 0.22, wave: 'noise' },
        { start: 0.03, dur: 0.15, freq: 210, endFreq: 58, vol: 0.5, wave: 'triangle' },
        { start: 0.05, dur: 0.16, freq: 784, endFreq: 1046.5, vol: 0.4, wave: 'sine' },
      ];
    case 'hero_attack_combo':
      return [
        { start: 0, dur: 0.09, freq: 2200, vol: 0.24, wave: 'noise' },
        { start: 0.03, dur: 0.15, freq: 240, endFreq: 64, vol: 0.52, wave: 'triangle' },
        { start: 0.05, dur: 0.14, freq: 880, endFreq: 1174.66, vol: 0.42, wave: 'sine' },
        { start: 0.12, dur: 0.18, freq: 1318.51, vol: 0.4, wave: 'triangle' },
        { start: 0.19, dur: 0.24, freq: 1760, vol: 0.4, wave: 'sine' },
      ];
    case 'boss_hit':
      return [
        { start: 0, dur: 0.18, freq: 400, vol: 0.28, wave: 'noise' },
        { start: 0, dur: 0.22, freq: 220, endFreq: 78, vol: 0.44, wave: 'sawtooth' },
        { start: 0.12, dur: 0.24, freq: 155, endFreq: 66, vol: 0.36, wave: 'square' },
      ];
    case 'boss_ko':
      return [
        { start: 0, dur: 0.42, freq: 320, vol: 0.32, wave: 'noise' },
        { start: 0, dur: 0.36, freq: 150, endFreq: 38, vol: 0.48, wave: 'sawtooth' },
        { start: 0.16, dur: 0.28, freq: 523.25, vol: 0.36, wave: 'triangle' },
        { start: 0.22, dur: 0.28, freq: 659.25, vol: 0.38, wave: 'triangle' },
        { start: 0.28, dur: 0.3, freq: 783.99, vol: 0.4, wave: 'triangle' },
        { start: 0.35, dur: 0.44, freq: 1046.5, vol: 0.44, wave: 'sine' },
        { start: 0.42, dur: 0.42, freq: 1567.98, vol: 0.38, wave: 'sine' },
      ];
    case 'battle_defeat':
      return [
        { start: 0, dur: 0.18, freq: 392, endFreq: 370, vol: 0.36, wave: 'triangle' },
        { start: 0.18, dur: 0.18, freq: 349.23, endFreq: 330, vol: 0.36, wave: 'triangle' },
        { start: 0.36, dur: 0.2, freq: 311.13, endFreq: 293.66, vol: 0.36, wave: 'triangle' },
        { start: 0.56, dur: 0.42, freq: 261.63, endFreq: 215, vol: 0.34, wave: 'sawtooth' },
      ];
    case 'timer_tick':
      return [{ start: 0, dur: 0.05, freq: 740, vol: 0.24, wave: 'square' }];
    case 'timer_tick_urgent':
      return [{ start: 0, dur: 0.06, freq: 1040, vol: 0.32, wave: 'square' }];
    case 'chest_shake':
      return [0, 0.11, 0.21, 0.3, 0.38, 0.45, 0.51, 0.57, 0.62].map((t, idx) => ({
        start: t,
        dur: 0.075,
        freq: 190 + idx * 38,
        endFreq: (190 + idx * 38) * 1.18,
        vol: 0.36,
        wave: 'triangle' as const,
      }));
    case 'chest_reveal':
      return [523.25, 659.25, 783.99, 1046.5].map((f, idx) => ({
        start: idx * 0.065,
        dur: 0.34,
        freq: f,
        vol: 0.4,
        wave: 'sine' as const,
      }));
    case 'chest_reveal_epic':
      return [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].map((f, idx) => ({
        start: idx * 0.065,
        dur: 0.42,
        freq: f,
        vol: 0.42,
        wave: 'sine' as const,
      }));
    case 'xp_coin':
      return [
        { start: 0, dur: 0.11, freq: 987.77, vol: 0.38, wave: 'sine' },
        { start: 0.08, dur: 0.24, freq: 1318.51, vol: 0.42, wave: 'sine' },
      ];
    case 'xp_coin_2x':
      return [
        { start: 0, dur: 0.11, freq: 987.77, vol: 0.38, wave: 'sine' },
        { start: 0.08, dur: 0.22, freq: 1318.51, vol: 0.42, wave: 'sine' },
        { start: 0.16, dur: 0.26, freq: 1567.98, vol: 0.42, wave: 'triangle' },
        { start: 0.23, dur: 0.32, freq: 1975.53, vol: 0.4, wave: 'sine' },
      ];
    case 'victory_fanfare':
      return [
        { start: 0, dur: 0.14, freq: 523.25, vol: 0.38, wave: 'triangle' },
        { start: 0.13, dur: 0.14, freq: 659.25, vol: 0.38, wave: 'triangle' },
        { start: 0.26, dur: 0.14, freq: 783.99, vol: 0.4, wave: 'triangle' },
        { start: 0.4, dur: 0.55, freq: 1046.5, vol: 0.44, wave: 'triangle' },
        { start: 0.4, dur: 0.55, freq: 783.99, vol: 0.3, wave: 'sine' },
        { start: 0.4, dur: 0.55, freq: 659.25, vol: 0.26, wave: 'sine' },
      ];
    case 'dragon_fire':
      // Fiery Roblox whoosh + bright ascending power chord!
      return [
        { start: 0, dur: 0.28, freq: 140, endFreq: 520, vol: 0.34, wave: 'noise' },
        { start: 0.02, dur: 0.16, freq: 220, endFreq: 440, vol: 0.28, wave: 'sawtooth' },
        { start: 0.06, dur: 0.16, freq: 659.25, vol: 0.36, wave: 'triangle' },
        { start: 0.13, dur: 0.26, freq: 987.77, vol: 0.42, wave: 'sine' },
      ];
    case 'dragon_fire_combo':
      // Epic blazing Dragon Roar + blazing high arpeggio for Combo x3+!
      return [
        { start: 0, dur: 0.38, freq: 110, endFreq: 680, vol: 0.42, wave: 'noise' },
        { start: 0, dur: 0.22, freq: 185, endFreq: 95, vol: 0.36, wave: 'sawtooth' },
        { start: 0.08, dur: 0.13, freq: 659.25, vol: 0.38, wave: 'triangle' },
        { start: 0.15, dur: 0.14, freq: 880.0, vol: 0.42, wave: 'triangle' },
        { start: 0.22, dur: 0.16, freq: 1174.66, vol: 0.44, wave: 'sine' },
        { start: 0.3, dur: 0.32, freq: 1567.98, vol: 0.46, wave: 'sine' },
      ];
    case 'match_wrong':
      return [
        { start: 0, dur: 0.16, freq: 210, endFreq: 155, vol: 0.32, wave: 'sawtooth' },
        { start: 0.12, dur: 0.18, freq: 155, endFreq: 115, vol: 0.28, wave: 'triangle' },
      ];
    case 'emote_victory_dance':
      // Upbeat funky 8-note disco/arcade victory groove (~1.5s)
      return [
        { start: 0.0, dur: 0.14, freq: 523.25, vol: 0.36, wave: 'square' },
        { start: 0.15, dur: 0.14, freq: 659.25, vol: 0.36, wave: 'square' },
        { start: 0.3, dur: 0.14, freq: 783.99, vol: 0.38, wave: 'square' },
        { start: 0.45, dur: 0.18, freq: 1046.5, vol: 0.42, wave: 'triangle' },
        { start: 0.65, dur: 0.13, freq: 880.0, vol: 0.36, wave: 'square' },
        { start: 0.8, dur: 0.14, freq: 987.77, vol: 0.38, wave: 'square' },
        { start: 0.96, dur: 0.16, freq: 1046.5, vol: 0.42, wave: 'triangle' },
        { start: 1.14, dur: 0.36, freq: 1318.51, vol: 0.44, wave: 'sine' },
      ];
    case 'emote_super_charge':
      // Sci-fi plasma power-up rising sweep + thunderous burst (~1.5s)
      return [
        { start: 0.0, dur: 0.55, freq: 140, endFreq: 640, vol: 0.34, wave: 'sawtooth' },
        { start: 0.45, dur: 0.5, freq: 320, endFreq: 1280, vol: 0.38, wave: 'triangle' },
        { start: 0.92, dur: 0.25, freq: 180, endFreq: 950, vol: 0.32, wave: 'noise' },
        { start: 0.95, dur: 0.48, freq: 880, vol: 0.42, wave: 'sine' },
        { start: 0.95, dur: 0.48, freq: 1318.51, vol: 0.34, wave: 'triangle' },
      ];
    case 'emote_rock_star':
      // Electric guitar power-chord rock riff (~1.6s)
      return [
        { start: 0.0, dur: 0.22, freq: 164.81, vol: 0.4, wave: 'sawtooth' },
        { start: 0.0, dur: 0.22, freq: 246.94, vol: 0.3, wave: 'sawtooth' },
        { start: 0.25, dur: 0.16, freq: 196.0, vol: 0.4, wave: 'sawtooth' },
        { start: 0.43, dur: 0.28, freq: 220.0, vol: 0.42, wave: 'sawtooth' },
        { start: 0.75, dur: 0.18, freq: 164.81, vol: 0.4, wave: 'sawtooth' },
        { start: 0.95, dur: 0.16, freq: 196.0, vol: 0.4, wave: 'sawtooth' },
        { start: 1.13, dur: 0.14, freq: 233.08, vol: 0.42, wave: 'sawtooth' },
        { start: 1.28, dur: 0.34, freq: 220.0, vol: 0.44, wave: 'sawtooth' },
        { start: 1.28, dur: 0.34, freq: 329.63, vol: 0.32, wave: 'square' },
      ];
    case 'emote_ninja_flip':
      // Fast katana whoosh + pentatonic ninja strike + landing (~1.35s)
      return [
        { start: 0.0, dur: 0.22, freq: 900, endFreq: 220, vol: 0.34, wave: 'noise' },
        { start: 0.18, dur: 0.12, freq: 587.33, vol: 0.36, wave: 'triangle' },
        { start: 0.31, dur: 0.12, freq: 659.25, vol: 0.36, wave: 'triangle' },
        { start: 0.44, dur: 0.12, freq: 880.0, vol: 0.38, wave: 'triangle' },
        { start: 0.56, dur: 0.24, freq: 1174.66, vol: 0.4, wave: 'sine' },
        { start: 0.82, dur: 0.22, freq: 1200, endFreq: 280, vol: 0.36, wave: 'noise' },
        { start: 1.02, dur: 0.22, freq: 140, endFreq: 65, vol: 0.42, wave: 'sine' },
      ];
    case 'emote_royal_salute':
      // Majestic brass trumpet royal fanfare (~1.6s)
      return [
        { start: 0.0, dur: 0.16, freq: 392.0, vol: 0.38, wave: 'sawtooth' },
        { start: 0.18, dur: 0.16, freq: 523.25, vol: 0.4, wave: 'sawtooth' },
        { start: 0.36, dur: 0.16, freq: 659.25, vol: 0.42, wave: 'sawtooth' },
        { start: 0.54, dur: 0.36, freq: 783.99, vol: 0.44, wave: 'sawtooth' },
        { start: 0.94, dur: 0.16, freq: 659.25, vol: 0.4, wave: 'sawtooth' },
        { start: 1.12, dur: 0.5, freq: 1046.5, vol: 0.46, wave: 'triangle' },
        { start: 1.12, dur: 0.5, freq: 783.99, vol: 0.34, wave: 'sawtooth' },
      ];
    case 'ufo_abduction':
      // Dramatic Fortnite-style Elimination UFO Mothership descent + rising plasma tractor beam!
      return [
        { start: 0.0, dur: 0.35, freq: 220, endFreq: 95, vol: 0.48, wave: 'sawtooth' },
        { start: 0.08, dur: 0.55, freq: 680, endFreq: 310, vol: 0.36, wave: 'sine' },
        { start: 0.35, dur: 0.45, freq: 150, endFreq: 420, vol: 0.44, wave: 'triangle' },
        { start: 0.72, dur: 0.5, freq: 320, endFreq: 860, vol: 0.42, wave: 'sine' },
        { start: 1.15, dur: 0.55, freq: 520, endFreq: 1320, vol: 0.46, wave: 'triangle' },
        { start: 1.15, dur: 0.55, freq: 180, endFreq: 660, vol: 0.34, wave: 'sawtooth' },
      ];
    case 'hero_sig_robo':
      // Expressive Brawl Stars Rico / R2-D2 cyber-robot chirp + laser beep!
      return [
        { start: 0.0, dur: 0.08, freq: 720, endFreq: 1280, vol: 0.42, wave: 'square' },
        { start: 0.09, dur: 0.07, freq: 1480, endFreq: 840, vol: 0.4, wave: 'sine' },
        { start: 0.17, dur: 0.12, freq: 620, endFreq: 1620, vol: 0.44, wave: 'triangle' },
        { start: 0.31, dur: 0.14, freq: 980, endFreq: 1320, vol: 0.38, wave: 'square' },
      ];
    case 'hero_sig_ninja':
      // Razor-sharp katana metallic SHING! + swift wind slash!
      return [
        { start: 0.0, dur: 0.14, freq: 1800, endFreq: 420, vol: 0.36, wave: 'noise' },
        { start: 0.06, dur: 0.18, freq: 1650, endFreq: 2450, vol: 0.44, wave: 'sawtooth' },
        { start: 0.12, dur: 0.24, freq: 2200, endFreq: 1320, vol: 0.34, wave: 'triangle' },
      ];
    case 'hero_sig_dragon':
      // Fierce warrior/dragon battle roar + fiery flame whoosh!
      return [
        { start: 0.0, dur: 0.34, freq: 165, endFreq: 72, vol: 0.55, wave: 'sawtooth' },
        { start: 0.04, dur: 0.28, freq: 240, endFreq: 110, vol: 0.42, wave: 'square' },
        { start: 0.16, dur: 0.26, freq: 900, endFreq: 280, vol: 0.32, wave: 'noise' },
      ];
    case 'hero_sig_knight':
      // Heroic royal brass horn fanfare + metallic sword clash!
      return [
        { start: 0.0, dur: 0.12, freq: 392.0, vol: 0.42, wave: 'sawtooth' },
        { start: 0.13, dur: 0.12, freq: 523.25, vol: 0.44, wave: 'sawtooth' },
        { start: 0.26, dur: 0.32, freq: 659.25, vol: 0.48, wave: 'sawtooth' },
        { start: 0.26, dur: 0.32, freq: 523.25, vol: 0.32, wave: 'triangle' },
      ];
    case 'hero_sig_wizard':
      // Sparkling arcane crystal magic arpeggio!
      return [
        { start: 0.0, dur: 0.1, freq: 659.25, vol: 0.36, wave: 'sine' },
        { start: 0.07, dur: 0.1, freq: 880.0, vol: 0.38, wave: 'sine' },
        { start: 0.14, dur: 0.12, freq: 1174.66, vol: 0.4, wave: 'triangle' },
        { start: 0.22, dur: 0.24, freq: 1567.98, endFreq: 1760.0, vol: 0.42, wave: 'sine' },
      ];
    case 'hero_sig_astro':
      // Zero-gravity sci-fi warp sweep + cosmic ping!
      return [
        { start: 0.0, dur: 0.28, freq: 280, endFreq: 960, vol: 0.4, wave: 'sine' },
        { start: 0.18, dur: 0.24, freq: 1046.5, endFreq: 1318.5, vol: 0.38, wave: 'triangle' },
      ];
    case 'hero_sig_wolf':
      // Fierce cyber-wolf rising howl + electric spark!
      return [
        { start: 0.0, dur: 0.22, freq: 260, endFreq: 560, vol: 0.44, wave: 'sawtooth' },
        { start: 0.2, dur: 0.34, freq: 560, endFreq: 310, vol: 0.42, wave: 'triangle' },
        { start: 0.12, dur: 0.12, freq: 1400, endFreq: 900, vol: 0.22, wave: 'square' },
      ];
    case 'hero_sig_boss':
      // Epic Mythic/Eternal deep bass drop + power chord!
      return [
        { start: 0.0, dur: 0.38, freq: 130.81, endFreq: 65.4, vol: 0.55, wave: 'sawtooth' },
        { start: 0.08, dur: 0.36, freq: 196.0, vol: 0.4, wave: 'triangle' },
        { start: 0.16, dur: 0.42, freq: 261.63, endFreq: 329.63, vol: 0.42, wave: 'sawtooth' },
      ];
    case 'lobby_focus_bgm': {
      // Calm, Focus-Flow Brawl-Stars / Fortnite style warm Lo-Fi synth groove (8-second seamless loop!)
      // Cmaj9 -> Am9 -> Fmaj7 -> G6 warm progression, soft sine/triangle tones to keep kids focused & relaxed!
      const notes: NoteSpec[] = [];
      const chords: Array<[number, number, number, number]> = [
        [130.81, 261.63, 329.63, 392.0], // Cmaj
        [110.0, 220.0, 261.63, 329.63],  // Am
        [87.31, 220.0, 261.63, 349.23],  // Fmaj
        [98.0, 246.94, 293.66, 392.0],   // G
      ];
      const melody = [523.25, 659.25, 587.33, 523.25, 440.0, 523.25, 659.25, 783.99, 659.25, 587.33, 523.25, 440.0, 493.88, 587.33, 659.25, 587.33];
      chords.forEach(([bass, n1, n2, n3], barIdx) => {
        const barStart = barIdx * 2.0;
        notes.push({ start: barStart, dur: 1.92, freq: bass, vol: 0.24, wave: 'sine' });
        notes.push({ start: barStart, dur: 1.85, freq: n1, vol: 0.14, wave: 'triangle' });
        notes.push({ start: barStart + 0.05, dur: 1.8, freq: n2, vol: 0.12, wave: 'sine' });
        notes.push({ start: barStart + 0.1, dur: 1.75, freq: n3, vol: 0.1, wave: 'sine' });
        // Gentle rhythmic focus pulse
        for (let beat = 0; beat < 4; beat++) {
          const tBeat = barStart + beat * 0.5;
          const mFreq = melody[(barIdx * 4 + beat) % melody.length];
          notes.push({ start: tBeat, dur: 0.36, freq: mFreq, vol: 0.13, wave: 'sine' });
        }
      });
      return notes;
    }
  }
}

function getWavUrl(id: SoundId): string {
  const cached = wavUrlCache.get(id);
  if (cached) return cached;
  const pcm = synthesizeNotes(getSoundNotes(id));
  const url = encodePcmToWavBlobUrl(pcm);
  wavUrlCache.set(id, url);
  return url;
}

function getSilentWavUrl(): string {
  if (!silentWavUrl) {
    silentWavUrl = encodePcmToWavBlobUrl(new Float32Array(256));
  }
  return silentWavUrl;
}

function ensureAudioPool(): HTMLAudioElement[] {
  if (typeof window === 'undefined') return [];
  if (audioPool.length === 0) {
    for (let i = 0; i < 4; i++) {
      const el = new Audio();
      el.preload = 'auto';
      (el as unknown as { playsInline?: boolean }).playsInline = true;
      el.setAttribute('playsinline', 'true');
      el.volume = 1.0;
      audioPool.push(el);
    }
  }
  return audioPool;
}

/**
 * Unlocks BOTH iOS Media Playback channel (bypasses physical iPhone Silent Switch!)
 * AND Web Audio API synchronously inside any user tap/pointerdown.
 */
export function unlockKidsAudio(): void {
  if (typeof window === 'undefined') return;

  // 1. iOS 17+ official AudioSession API -> forces Media Playback category (ignores Silent Switch!)
  try {
    const navAny = navigator as unknown as { audioSession?: { type: string } };
    if (navAny.audioSession && navAny.audioSession.type !== 'playback') {
      navAny.audioSession.type = 'playback';
    }
  } catch {
    // ignore unsupported browsers
  }

  // 2. Prime HTML5 <audio> pool synchronously on first gesture (works on ALL iOS & Android versions!)
  if (!audioUnlocked) {
    const pool = ensureAudioPool();
    const silent = getSilentWavUrl();
    const primer = pool[0];
    if (primer) {
      try {
        primer.src = silent;
        primer.volume = 0.01;
        const p = primer.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            primer.pause();
            primer.currentTime = 0;
            primer.volume = 1.0;
            audioUnlocked = true;
          }).catch(() => {});
        } else {
          audioUnlocked = true;
        }
      } catch {
        // ignore
      }
    }
  }

  // 3. Also unlock Web Audio API context for low-latency desktop / Android playback
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      if (!sharedCtx) sharedCtx = new Ctx();
      if (sharedCtx.state === 'suspended') {
        void sharedCtx.resume().catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

function playSound(id: SoundId): void {
  if (typeof window === 'undefined' || isKidsSoundMuted()) return;

  // Always ensure iOS AudioSession is set to 'playback'
  try {
    const navAny = navigator as unknown as { audioSession?: { type: string } };
    if (navAny.audioSession && navAny.audioSession.type !== 'playback') {
      navAny.audioSession.type = 'playback';
    }
  } catch {
    // ignore
  }

  // Primary universal engine: HTML5 <audio> with pure binary PCM WAV Blob!
  // On iOS, always reuse the guaranteed-unlocked pool[0] element so Media Playback
  // channel plays LOUD even with the physical Silent Switch ON and across async awaits!
  try {
    const pool = ensureAudioPool();
    const el = isIosDevice() ? pool[0] : pool[poolCursor % pool.length];
    if (!isIosDevice()) {
      poolCursor = (poolCursor + 1) % pool.length;
    }
    el.pause();
    el.src = getWavUrl(id);
    el.volume = 1.0;
    el.currentTime = 0;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        playViaWebAudioFallback(id);
      });
    }
  } catch {
    playViaWebAudioFallback(id);
  }
}

function playViaWebAudioFallback(id: SoundId): void {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!sharedCtx) sharedCtx = new Ctx();
    const ctx = sharedCtx;
    const run = () => {
      const pcm = synthesizeNotes(getSoundNotes(id));
      const buf = ctx.createBuffer(1, pcm.length, SAMPLE_RATE);
      buf.copyToChannel(new Float32Array(pcm), 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    };
    if (ctx.state === 'suspended') {
      ctx.resume().then(run).catch(() => {});
    } else {
      run();
    }
  } catch {
    // ignore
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

export function playUiTapSound(): void {
  playSound('ui_tap');
}

export function playBattleStartSound(): void {
  playSound('battle_start');
}

export function playHeroAttackSound(combo = 1): void {
  playSound(combo >= 2 ? 'hero_attack_combo' : 'hero_attack');
}

export function playBossHitSound(): void {
  playSound('boss_hit');
}

export function playBossKoExplosionSound(): void {
  playSound('boss_ko');
}

export function playBattleDefeatSound(): void {
  playSound('battle_defeat');
}

export function playTimerTickSound(urgent = false): void {
  playSound(urgent ? 'timer_tick_urgent' : 'timer_tick');
}

export function playChestShakeSound(): void {
  playSound('chest_shake');
}

export function playChestRevealSound(isEpic = false): void {
  playSound(isEpic ? 'chest_reveal_epic' : 'chest_reveal');
}

export function playXpCoinSound(isDoubleXp = false): void {
  playSound(isDoubleXp ? 'xp_coin_2x' : 'xp_coin');
}

export function playVictoryFanfareSound(): void {
  playSound('victory_fanfare');
}

export function playDragonFireMatchSound(combo = 1): void {
  playSound(combo >= 3 ? 'dragon_fire_combo' : 'dragon_fire');
}

export function playMatchWrongSound(): void {
  playSound('match_wrong');
}

export function playEmoteRiffSound(emoteId: string): void {
  switch (emoteId) {
    case 'victory_dance':
      playSound('emote_victory_dance');
      return;
    case 'super_charge':
      playSound('emote_super_charge');
      return;
    case 'rock_star':
      playSound('emote_rock_star');
      return;
    case 'ninja_flip':
      playSound('emote_ninja_flip');
      return;
    case 'royal_salute':
      playSound('emote_royal_salute');
      return;
    default:
      playSound('emote_victory_dance');
  }
}

export function playUfoAbductionSound(): void {
  playSound('ufo_abduction');
}

/** Plays a unique Brawl-Stars-style Signature Battle Cry / Audio Identity for each Hero Skin! */
export function playHeroSignatureSound(heroId: string): void {
  switch (heroId) {
    case 'hero-robo':
      playSound('hero_sig_robo');
      return;
    case 'hero-ninja':
    case 'hero-shadow':
    case 'hero-samurai':
      playSound('hero_sig_ninja');
      return;
    case 'hero-dragon':
    case 'hero-phoenix':
      playSound('hero_sig_dragon');
      return;
    case 'hero-king':
    case 'hero-titan':
      playSound('hero_sig_knight');
      return;
    case 'hero-wizard':
    case 'hero-frostqueen':
    case 'hero-prism':
      playSound('hero_sig_wizard');
      return;
    case 'hero-astro':
    case 'hero-galaxy':
      playSound('hero_sig_astro');
      return;
    case 'hero-cyberwolf':
      playSound('hero_sig_wolf');
      return;
    case 'hero-omega':
    case 'hero-eternal':
      playSound('hero_sig_boss');
      return;
    default:
      playSound('hero_sig_knight');
  }
}

// Calm Focus-Flow Lobby Background Music Controller (Zero Base64 binary WAV loop — Rule 21!)
const BGM_MUTE_KEY = 'smartshare_kids_bgm_muted_v1';
let bgmAudioEl: HTMLAudioElement | null = null;

export function isKidsBgmMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(BGM_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setKidsBgmMuted(muted: boolean): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BGM_MUTE_KEY, muted ? '1' : '0');
    } catch {}
  }
  if (muted) {
    stopKidsLobbyMusic();
  } else {
    startKidsLobbyMusic();
  }
}

export function startKidsLobbyMusic(): void {
  if (typeof window === 'undefined' || isKidsSoundMuted() || isKidsBgmMuted()) return;
  try {
    if (!bgmAudioEl) {
      bgmAudioEl = new Audio();
      bgmAudioEl.loop = true;
      bgmAudioEl.volume = 0.2;
      (bgmAudioEl as unknown as { playsInline?: boolean }).playsInline = true;
      bgmAudioEl.setAttribute('playsinline', 'true');
      bgmAudioEl.src = getWavUrl('lobby_focus_bgm');
    }
    if (bgmAudioEl.paused) {
      void bgmAudioEl.play().catch(() => {});
    }
  } catch {}
}

export function stopKidsLobbyMusic(): void {
  try {
    if (bgmAudioEl && !bgmAudioEl.paused) {
      bgmAudioEl.pause();
    }
  } catch {}
}
