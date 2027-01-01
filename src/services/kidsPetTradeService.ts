'use client';

import { ref, set, update, get, onValue, off } from 'firebase/database';
import { getRealtimeDb } from '@/lib/firebase';
import type { PetMutationId } from '@/utils/kidsPetEvolutionEngine';

export interface TradePetOfferPayload {
  petId: string;
  treatsFed: number;
  mutationId?: PetMutationId | null;
  stampedRarityPercent?: number | null;
}

export interface LivePetTradeRoom {
  tradeCode: string;
  status: 'open' | 'completed' | 'cancelled';
  createdAt: number;
  hostUid: string;
  hostName: string;
  hostOffer: TradePetOfferPayload;
  hostConfirmed: boolean;
  guestUid?: string;
  guestName?: string;
  guestOffer?: TradePetOfferPayload;
  guestConfirmed?: boolean;
}

const TRADE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateTradeCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += TRADE_CHARS[Math.floor(Math.random() * TRADE_CHARS.length)];
  }
  return out;
}

export async function createPetTradeRoom(params: {
  hostUid: string;
  hostName: string;
  hostOffer: TradePetOfferPayload;
}): Promise<LivePetTradeRoom | null> {
  const db = getRealtimeDb();
  if (!db) return null;
  const tradeCode = generateTradeCode();
  const room: LivePetTradeRoom = {
    tradeCode,
    status: 'open',
    createdAt: Date.now(),
    hostUid: params.hostUid,
    hostName: params.hostName,
    hostOffer: params.hostOffer,
    hostConfirmed: false,
  };
  await set(ref(db, `kids_pet_trades/${tradeCode}`), room);
  return room;
}

export async function joinPetTradeRoom(params: {
  tradeCode: string;
  guestUid: string;
  guestName: string;
  guestOffer: TradePetOfferPayload;
}): Promise<{ ok: boolean; room?: LivePetTradeRoom; error?: string }> {
  const db = getRealtimeDb();
  if (!db) return { ok: false, error: 'שירות התקשורת אינו זמין כרגע' };
  const code = params.tradeCode.trim().toUpperCase();
  const roomRef = ref(db, `kids_pet_trades/${code}`);
  const snap = await get(roomRef);
  if (!snap.exists()) return { ok: false, error: 'קוד ההחלפה לא נמצא — בדוק שוב עם החבר' };
  const cur = snap.val() as LivePetTradeRoom;
  if (cur.status !== 'open') return { ok: false, error: 'החלפה זו כבר הסתיימה או בוטלה' };
  if (cur.hostUid === params.guestUid) return { ok: false, error: 'אי אפשר להחליף עם עצמך 😄' };
  await update(roomRef, {
    guestUid: params.guestUid,
    guestName: params.guestName,
    guestOffer: params.guestOffer,
    guestConfirmed: false,
    hostConfirmed: false,
  });
  const updatedSnap = await get(roomRef);
  return { ok: true, room: updatedSnap.val() as LivePetTradeRoom };
}

export async function togglePetTradeConfirm(params: {
  tradeCode: string;
  role: 'host' | 'guest';
  confirmed: boolean;
}): Promise<void> {
  const db = getRealtimeDb();
  if (!db) return;
  const code = params.tradeCode.trim().toUpperCase();
  const roomRef = ref(db, `kids_pet_trades/${code}`);
  const snap = await get(roomRef);
  if (!snap.exists()) return;
  const cur = snap.val() as LivePetTradeRoom;
  if (cur.status !== 'open' || !cur.guestOffer) return;

  const nextHostConfirmed = params.role === 'host' ? params.confirmed : Boolean(cur.hostConfirmed);
  const nextGuestConfirmed = params.role === 'guest' ? params.confirmed : Boolean(cur.guestConfirmed);
  const patch: Partial<LivePetTradeRoom> = {
    hostConfirmed: nextHostConfirmed,
    guestConfirmed: nextGuestConfirmed,
  };
  if (nextHostConfirmed && nextGuestConfirmed) {
    patch.status = 'completed';
  }
  await update(roomRef, patch);
}

export async function cancelPetTradeRoom(tradeCode: string): Promise<void> {
  const db = getRealtimeDb();
  if (!db) return;
  const code = tradeCode.trim().toUpperCase();
  await update(ref(db, `kids_pet_trades/${code}`), { status: 'cancelled' });
}

export function subscribePetTradeRoom(
  tradeCode: string,
  onChange: (room: LivePetTradeRoom | null) => void
): () => void {
  const db = getRealtimeDb();
  if (!db) return () => {};
  const code = tradeCode.trim().toUpperCase();
  const roomRef = ref(db, `kids_pet_trades/${code}`);
  const handler = (snap: { exists: () => boolean; val: () => unknown }) => {
    onChange(snap.exists() ? (snap.val() as LivePetTradeRoom) : null);
  };
  onValue(roomRef, handler);
  return () => off(roomRef, 'value', handler);
}
