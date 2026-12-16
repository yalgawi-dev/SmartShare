import { collection, getDocs, limit, query } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { HostActionRuntimeContext } from '../assistantActionExecutor';
import { createSecurityEnvelope, canCallerAccessSpace } from '../assistantFirewall';
import { filterVisibleContractLedgers } from '@/utils/contractPrivacy';
import { isLedgerActive } from '@/services/contractLedgerService';
import type { ContractLedger } from '@/types/contractLedger';

/**
 * Shared Zero-Trust space & ledger helpers for all 4 unified Apple-style Engine Intents (DRY — Rule 2 & 4).
 */
export function findAccessibleSpaces(rawCtx: Record<string, any>, predicate?: (s: any) => boolean) {
  const ctx = rawCtx as HostActionRuntimeContext;
  const envelope = createSecurityEnvelope(ctx.user);
  return (ctx.spaces || [])
    .filter((s: any) => s && !s.deletedAt && canCallerAccessSpace(envelope, s) && (!predicate || predicate(s)))
    .slice(0, 20);
}

export async function fetchVisibleRentalLedgers(space: any, userId?: string): Promise<ContractLedger[]> {
  try {
    const snap = await getDocs(query(collection(db, 'spaces', space.id, 'contractLedgers'), limit(50)));
    const all: ContractLedger[] = [];
    snap.forEach((d) => all.push({ ...(d.data() as ContractLedger), id: d.id }));
    const isCreatorMe = Boolean(!space?.creatorId || (userId && space.creatorId === userId));
    return filterVisibleContractLedgers(all, userId, isCreatorMe).filter((l) => isLedgerActive(l));
  } catch {
    return [];
  }
}
