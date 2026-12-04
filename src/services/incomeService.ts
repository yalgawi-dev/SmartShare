/**
 * Standalone Income Engine (`IncomeEngine`) — Firestore Service (Single Source of Truth)
 * Stored in dedicated sub-collection `spaces/{spaceId}/incomes` so it NEVER bloats the
 * root Space document and remains 100% decoupled from `invoices[]` (Rule 16, ADR-021).
 */

import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { IncomeRecord, MonthlyIncomeSummary } from '@/types/income';

function incomesCol(spaceId: string) {
  return collection(db, 'spaces', spaceId, 'incomes');
}

function stripUndefined<T extends Record<string, any>>(obj: T): Partial<T> {
  const out: Record<string, any> = {};
  Object.keys(obj).forEach((k) => {
    if (obj[k] !== undefined) out[k] = obj[k];
  });
  return out as Partial<T>;
}

export function subscribeSpaceIncomes(
  spaceId: string,
  onUpdate: (items: IncomeRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!spaceId) {
    onUpdate([]);
    return () => {};
  }
  const q = query(incomesCol(spaceId), orderBy('date', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const list: IncomeRecord[] = snap.docs.map((d) => ({
        id: d.id,
        spaceId,
        ...(d.data() as Omit<IncomeRecord, 'id' | 'spaceId'>),
      }));
      // Stable secondary sort by createdAt desc for same-date entries
      list.sort((a, b) => {
        const dCmp = (b.date || '').localeCompare(a.date || '');
        if (dCmp !== 0) return dCmp;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
      onUpdate(list);
    },
    (err) => {
      console.error('[incomeService] subscribeSpaceIncomes error:', err);
      onError?.(err);
    }
  );
}

export async function createSpaceIncome(
  spaceId: string,
  payload: Omit<IncomeRecord, 'id' | 'spaceId' | 'createdAt'>
): Promise<string> {
  const clean = stripUndefined({
    ...payload,
    spaceId,
    visibility: payload.visibility || 'open_all',
    createdAt: new Date().toISOString(),
  });
  const ref = await addDoc(incomesCol(spaceId), clean);
  return ref.id;
}

export async function updateSpaceIncome(
  spaceId: string,
  incomeId: string,
  patch: Partial<Omit<IncomeRecord, 'id' | 'spaceId' | 'createdAt'>>
): Promise<void> {
  const clean = stripUndefined({
    ...patch,
    updatedAt: new Date().toISOString(),
  });
  await updateDoc(doc(db, 'spaces', spaceId, 'incomes', incomeId), clean);
}

export async function softDeleteSpaceIncome(
  spaceId: string,
  incomeId: string,
  deletedBy: string,
  deletedByName: string
): Promise<void> {
  await updateDoc(doc(db, 'spaces', spaceId, 'incomes', incomeId), {
    deletedAt: new Date().toISOString(),
    deletedBy,
    deletedByName,
  });
}

/**
 * Pure DRY calculation helper for monthly or all-time income summary.
 * Accepts optional `monthlyExpenses` ONLY when the space also uses the Finance module (puzzle-piece integration).
 */
export function computeIncomeSummary(
  incomes: IncomeRecord[],
  monthPrefix: string | 'all',
  monthlyExpenses?: number
): MonthlyIncomeSummary {
  const active = incomes.filter((item) => {
    if (item.deletedAt) return false;
    if (monthPrefix === 'all') return true;
    return typeof item.date === 'string' && item.date.startsWith(monthPrefix);
  });

  let receivedTotal = 0;
  let expectedTotal = 0;
  let receivedCount = 0;
  let expectedCount = 0;

  for (const item of active) {
    const amt = Number(item.amount) || 0;
    if (item.status === 'expected') {
      expectedTotal += amt;
      expectedCount++;
    } else {
      receivedTotal += amt;
      receivedCount++;
    }
  }

  const grandTotal = receivedTotal + expectedTotal;
  const hasExpenses = typeof monthlyExpenses === 'number' && !Number.isNaN(monthlyExpenses);

  return {
    receivedTotal,
    expectedTotal,
    grandTotal,
    receivedCount,
    expectedCount,
    ...(hasExpenses
      ? {
          monthlyExpenses,
          netCashflow: receivedTotal - monthlyExpenses,
        }
      : {}),
  };
}
