import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { ContractLedger } from '@/types/contractLedger';

export interface LinkedContractEntry {
  inviteCode: string;
  spaceId: string;
  ledgerId: string;
  title: string;
  counterpartyName?: string;
  profile: 'vendor' | 'client' | 'rental';
  direction: 'expense' | 'income';
  leaseEndDate?: string;
  savedAt: string;
  lastOpenedAt: string;
}

const LOCAL_KEY = 'smartshare_linked_contracts_v1';

export function getLocalLinkedContracts(): LinkedContractEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.inviteCode === 'string');
  } catch {
    return [];
  }
}

function writeLocalLinkedContracts(list: LinkedContractEntry[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

export function buildLinkedContractEntry(ledger: ContractLedger): LinkedContractEntry {
  const nowIso = new Date().toISOString();
  return {
    inviteCode: ledger.inviteCode,
    spaceId: ledger.spaceId,
    ledgerId: ledger.id,
    title: ledger.title || 'דירה / חוזה',
    ...(ledger.counterpartyName ? { counterpartyName: ledger.counterpartyName } : {}),
    profile: ledger.profile || 'rental',
    direction: ledger.direction || 'income',
    ...(ledger.leaseEndDate ? { leaseEndDate: ledger.leaseEndDate } : {}),
    savedAt: nowIso,
    lastOpenedAt: nowIso,
  };
}

/**
 * Saves a counterparty's isolated contract portal (`/contract/[inviteCode]`)
 * so they can open it anytime from the SmartShare App Home without needing WhatsApp links again.
 * Persists both locally (instant PWA/guest access) and in `users/{uid}/linkedContracts/{inviteCode}`.
 */
export async function saveLinkedContract(
  ledger: ContractLedger,
  uid?: string | null
): Promise<LinkedContractEntry> {
  const entry = buildLinkedContractEntry(ledger);

  // 1. Always keep local copy up to date
  const current = getLocalLinkedContracts();
  const existing = current.find((c) => c.inviteCode === entry.inviteCode);
  const mergedEntry: LinkedContractEntry = {
    ...entry,
    savedAt: existing?.savedAt || entry.savedAt,
  };
  const nextLocal = [
    mergedEntry,
    ...current.filter((c) => c.inviteCode !== entry.inviteCode),
  ];
  writeLocalLinkedContracts(nextLocal);

  // 2. If signed in, persist to user's private Firestore subcollection
  if (uid) {
    try {
      const ref = doc(db, 'users', uid, 'linkedContracts', entry.inviteCode);
      await setDoc(ref, mergedEntry, { merge: true });
    } catch (err) {
      console.warn('[linkedContracts] Firestore save failed (local copy preserved):', err);
    }
  }

  return mergedEntry;
}

export async function removeLinkedContract(
  inviteCode: string,
  uid?: string | null
): Promise<void> {
  const nextLocal = getLocalLinkedContracts().filter((c) => c.inviteCode !== inviteCode);
  writeLocalLinkedContracts(nextLocal);

  if (uid) {
    try {
      await deleteDoc(doc(db, 'users', uid, 'linkedContracts', inviteCode));
    } catch (err) {
      console.warn('[linkedContracts] Firestore remove failed:', err);
    }
  }
}

/**
 * Subscribes to linked contracts for the current user, merging Firestore cloud records
 * with any locally saved contracts (and auto-syncing local-only entries up to cloud on sign-in).
 */
export function subscribeLinkedContracts(
  uid: string | null | undefined,
  onChange: (items: LinkedContractEntry[]) => void
): () => void {
  const localInitial = getLocalLinkedContracts();
  onChange(localInitial);

  if (!uid) {
    return () => {};
  }

  const colRef = collection(db, 'users', uid, 'linkedContracts');
  return onSnapshot(
    colRef,
    (snap) => {
      const cloudMap = new Map<string, LinkedContractEntry>();
      snap.forEach((docSnap) => {
        const data = docSnap.data() as LinkedContractEntry;
        if (data?.inviteCode) {
          cloudMap.set(data.inviteCode, data);
        }
      });

      // Merge any local-only contracts and sync them up to cloud automatically
      const localList = getLocalLinkedContracts();
      localList.forEach((localItem) => {
        if (!cloudMap.has(localItem.inviteCode)) {
          cloudMap.set(localItem.inviteCode, localItem);
          void setDoc(
            doc(db, 'users', uid, 'linkedContracts', localItem.inviteCode),
            localItem,
            { merge: true }
          ).catch(() => {});
        }
      });

      const merged = Array.from(cloudMap.values()).sort((a, b) =>
        String(b.lastOpenedAt || b.savedAt || '').localeCompare(
          String(a.lastOpenedAt || a.savedAt || '')
        )
      );
      writeLocalLinkedContracts(merged);
      onChange(merged);
    },
    (err) => {
      console.warn('[linkedContracts] subscribe failed:', err);
      onChange(getLocalLinkedContracts());
    }
  );
}
