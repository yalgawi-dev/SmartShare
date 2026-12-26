'use client';

import {
  ref,
  set,
  update,
  get,
  remove,
  onValue,
  onDisconnect,
  off,
} from 'firebase/database';
import { getRealtimeDb } from '@/lib/firebase';
import type { AdventureVehicleId } from '@/utils/kidsAdventureEngine';

export type LiveAdventureMode = 'coop' | 'race' | 'pvp';

export const LIVE_PVP_MAX_HP = 10;

export interface LiveAdventurePlayerState {
  uid: string;
  name: string;
  heroId: string;
  vehicle: AdventureVehicleId;
  x: number;
  y: number;
  rescuesCount: number;
  bossDamage: number;
  frozenUntil: number;
  /** Live 1v1 PvP Energy/HP (starts at 10) */
  pvpHp?: number;
  pvpMaxHp?: number;
  lastHitAt?: number;
  quickChatText?: string;
  quickChatAt?: number;
  joinedAt: number;
  lastSeen: number;
}

export interface LiveAdventureRoom {
  roomId: string;
  mode: LiveAdventureMode;
  stage: number;
  hostUid: string;
  createdAt: number;
  bossHpDamageTotal: number;
  /** Live 1v1 PvP winner UID once opponent reaches 0 HP */
  pvpWinnerUid?: string | null;
  pvpRound?: number;
  rescuedPetIds?: Record<string, string>; // petId -> uid who rescued it
  players?: Record<string, LiveAdventurePlayerState>;
}

const ROOMS_ROOT = 'adventure_rooms';

function generate4DigitRoomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function buildRobloxInviteUrl(roomId: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://smart-share-tvwn-delta.vercel.app';
  return `${origin}/?adventureRoom=${encodeURIComponent(roomId)}`;
}

/**
 * Create a fresh 4-digit Live Roblox-style Adventure Room in Firebase RTDB.
 * Auto-cleans the player entry on disconnect so RTDB storage stays near 0 KB!
 */
export async function createLiveAdventureRoom(params: {
  uid: string;
  name: string;
  heroId: string;
  stage: number;
  mode: LiveAdventureMode;
  spawnX: number;
  spawnY: number;
}): Promise<{ ok: true; roomId: string } | { ok: false; error: string }> {
  const rtdb = getRealtimeDb();
  if (!rtdb) {
    return { ok: false, error: 'מסד הנתונים החי (RTDB) אינו זמין כרגע.' };
  }

  const roomId = generate4DigitRoomCode();
  const now = Date.now();
  const roomRef = ref(rtdb, `${ROOMS_ROOT}/${roomId}`);
  const myPlayerRef = ref(rtdb, `${ROOMS_ROOT}/${roomId}/players/${params.uid}`);

  const initialPlayer: LiveAdventurePlayerState = {
    uid: params.uid,
    name: params.name,
    heroId: params.heroId,
    vehicle: 'walk',
    x: params.spawnX,
    y: params.spawnY,
    rescuesCount: 0,
    bossDamage: 0,
    frozenUntil: 0,
    pvpHp: LIVE_PVP_MAX_HP,
    pvpMaxHp: LIVE_PVP_MAX_HP,
    joinedAt: now,
    lastSeen: now,
  };

  const roomPayload: LiveAdventureRoom = {
    roomId,
    mode: params.mode,
    stage: params.stage,
    hostUid: params.uid,
    createdAt: now,
    bossHpDamageTotal: 0,
    pvpWinnerUid: null,
    pvpRound: 1,
    players: {
      [params.uid]: initialPlayer,
    },
  };

  try {
    await set(roomRef, roomPayload);
    // Zero-storage leak guarantee: remove player on disconnect
    try {
      await onDisconnect(myPlayerRef).remove();
    } catch {
      // ignore onDisconnect errors in restricted environments
    }
    return { ok: true, roomId };
  } catch (err) {
    console.error('[LiveAdventure] Failed to create room:', err);
    return {
      ok: false,
      error:
        'יש להפעיל את Realtime Database פעם אחת ב־Firebase Console (europe-west1) כדי לפתוח חדרים חיים.',
    };
  }
}

/**
 * Join an existing 4-digit Live Adventure Room by code or Roblox Invite Link.
 */
export async function joinLiveAdventureRoom(params: {
  roomId: string;
  uid: string;
  name: string;
  heroId: string;
  spawnX: number;
  spawnY: number;
}): Promise<
  | { ok: true; room: LiveAdventureRoom }
  | { ok: false; error: string }
> {
  const rtdb = getRealtimeDb();
  if (!rtdb) {
    return { ok: false, error: 'מסד הנתונים החי (RTDB) אינו זמין כרגע.' };
  }

  const cleanCode = params.roomId.replace(/\D/g, '').slice(0, 6);
  if (!cleanCode) {
    return { ok: false, error: 'נא להזין קוד חדר תקין (4 ספרות).' };
  }

  try {
    const roomRef = ref(rtdb, `${ROOMS_ROOT}/${cleanCode}`);
    const snap = await get(roomRef);
    if (!snap.exists()) {
      return { ok: false, error: `חדר #${cleanCode} לא נמצא או שכבר נסגר.` };
    }
    const room = snap.val() as LiveAdventureRoom;
    const now = Date.now();
    const myPlayerRef = ref(rtdb, `${ROOMS_ROOT}/${cleanCode}/players/${params.uid}`);
    const myPlayer: LiveAdventurePlayerState = {
      uid: params.uid,
      name: params.name,
      heroId: params.heroId,
      vehicle: 'walk',
      x: params.spawnX,
      y: params.spawnY,
      rescuesCount: 0,
      bossDamage: 0,
      frozenUntil: 0,
      pvpHp: LIVE_PVP_MAX_HP,
      pvpMaxHp: LIVE_PVP_MAX_HP,
      joinedAt: now,
      lastSeen: now,
    };
    await set(myPlayerRef, myPlayer);
    try {
      await onDisconnect(myPlayerRef).remove();
    } catch {
      // ignore
    }
    return { ok: true, room };
  } catch (err) {
    console.error('[LiveAdventure] Failed to join room:', err);
    return {
      ok: false,
      error: 'לא הצלחנו להתחבר לחדר החי. ודא שהאינטרנט תקין ושהחדר פתוח.',
    };
  }
}

export function subscribeLiveAdventureRoom(
  roomId: string,
  onUpdate: (room: LiveAdventureRoom | null) => void
): () => void {
  const rtdb = getRealtimeDb();
  if (!rtdb || !roomId) return () => {};
  const roomRef = ref(rtdb, `${ROOMS_ROOT}/${roomId}`);
  const handler = onValue(roomRef, (snap) => {
    if (!snap.exists()) {
      onUpdate(null);
      return;
    }
    onUpdate(snap.val() as LiveAdventureRoom);
  });
  return () => {
    off(roomRef, 'value', handler);
  };
}

export async function syncLivePlayerTransform(params: {
  roomId: string;
  uid: string;
  x: number;
  y: number;
  vehicle: AdventureVehicleId;
  heroId: string;
  rescuesCount: number;
  bossDamage: number;
}): Promise<void> {
  const rtdb = getRealtimeDb();
  if (!rtdb || !params.roomId || !params.uid) return;
  try {
    const myPlayerRef = ref(rtdb, `${ROOMS_ROOT}/${params.roomId}/players/${params.uid}`);
    await update(myPlayerRef, {
      x: Math.round(params.x),
      y: Math.round(params.y),
      vehicle: params.vehicle,
      heroId: params.heroId,
      rescuesCount: params.rescuesCount,
      bossDamage: params.bossDamage,
      lastSeen: Date.now(),
    });
  } catch {
    // non-fatal network hiccup
  }
}

export async function syncLiveRescuedPet(
  roomId: string,
  petId: string,
  uid: string
): Promise<void> {
  const rtdb = getRealtimeDb();
  if (!rtdb || !roomId || !petId) return;
  try {
    await update(ref(rtdb, `${ROOMS_ROOT}/${roomId}/rescuedPetIds`), {
      [petId]: uid,
    });
  } catch {
    // ignore
  }
}

/**
 * Kid-safe Mario-Kart / Roblox Freeze Bubble (slows opponent for 2s in Speed Race — zero violence!).
 */
export async function sendLiveFreezeBubble(
  roomId: string,
  targetUid: string
): Promise<void> {
  const rtdb = getRealtimeDb();
  if (!rtdb || !roomId || !targetUid) return;
  try {
    await update(ref(rtdb, `${ROOMS_ROOT}/${roomId}/players/${targetUid}`), {
      frozenUntil: Date.now() + 2400,
    });
  } catch {
    // ignore
  }
}

/**
 * Live 1v1 PvP Energy Hit (Kid-Safe Roblox laser tag / energy duel — zero violence!).
 */
export async function sendLivePvpHit(params: {
  roomId: string;
  targetUid: string;
  attackerUid: string;
  currentTargetHp: number;
  damage: number;
}): Promise<void> {
  const rtdb = getRealtimeDb();
  if (!rtdb || !params.roomId || !params.targetUid) return;
  const dmg = Math.max(1, Math.min(3, Math.round(params.damage)));
  const nextHp = Math.max(0, Math.round(params.currentTargetHp) - dmg);
  try {
    const updates: Record<string, unknown> = {
      [`players/${params.targetUid}/pvpHp`]: nextHp,
      [`players/${params.targetUid}/lastHitAt`]: Date.now(),
    };
    if (nextHp <= 0) {
      updates['pvpWinnerUid'] = params.attackerUid;
    }
    await update(ref(rtdb, `${ROOMS_ROOT}/${params.roomId}`), updates);
  } catch {
    // ignore transient hiccup
  }
}

/**
 * Study-to-Heal in Live 1v1 PvP: answering a quick quiz question restores +2 Energy HP!
 */
export async function healLivePvpPlayer(
  roomId: string,
  uid: string,
  currentHp: number,
  amount = 2
): Promise<void> {
  const rtdb = getRealtimeDb();
  if (!rtdb || !roomId || !uid) return;
  const nextHp = Math.min(LIVE_PVP_MAX_HP, Math.max(1, Math.round(currentHp) + amount));
  try {
    await update(ref(rtdb, `${ROOMS_ROOT}/${roomId}/players/${uid}`), {
      pvpHp: nextHp,
    });
  } catch {
    // ignore
  }
}

/**
 * 1-Tap Live PvP Rematch: resets all connected players back to full 10 HP & increments round.
 */
export async function resetLivePvpRematch(
  roomId: string,
  playerUids: string[],
  nextRound: number
): Promise<void> {
  const rtdb = getRealtimeDb();
  if (!rtdb || !roomId) return;
  const updates: Record<string, unknown> = {
    pvpWinnerUid: null,
    pvpRound: nextRound,
  };
  for (const uid of playerUids) {
    updates[`players/${uid}/pvpHp`] = LIVE_PVP_MAX_HP;
    updates[`players/${uid}/pvpMaxHp`] = LIVE_PVP_MAX_HP;
    updates[`players/${uid}/frozenUntil`] = 0;
  }
  try {
    await update(ref(rtdb, `${ROOMS_ROOT}/${roomId}`), updates);
  } catch {
    // ignore
  }
}

/**
 * 100% Kid-Safe Quick-Chat Bubble (Apple Kids & Google Play Families compliant — no open text!).
 */
export const SAFE_QUICK_CHAT_PRESETS: string[] = [
  'בוא לבוס! ⚔️',
  'צריך עזרה! 🆘',
  'תודה אלוף! 🙌',
  'איזה ניצחון! 🔥',
  'עקוב אחריי! 🧭',
  'מחכה בבמה! 🎭',
];

export async function sendLiveQuickChat(
  roomId: string,
  uid: string,
  text: string
): Promise<void> {
  const rtdb = getRealtimeDb();
  if (!rtdb || !roomId || !uid) return;
  try {
    await update(ref(rtdb, `${ROOMS_ROOT}/${roomId}/players/${uid}`), {
      quickChatText: text,
      quickChatAt: Date.now(),
    });
  } catch {
    // ignore
  }
}

export async function leaveLiveAdventureRoom(
  roomId: string,
  uid: string,
  isLastPlayer: boolean
): Promise<void> {
  const rtdb = getRealtimeDb();
  if (!rtdb || !roomId || !uid) return;
  try {
    if (isLastPlayer) {
      await remove(ref(rtdb, `${ROOMS_ROOT}/${roomId}`));
    } else {
      await remove(ref(rtdb, `${ROOMS_ROOT}/${roomId}/players/${uid}`));
    }
  } catch {
    // ignore
  }
}
