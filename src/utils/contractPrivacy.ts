import type { ContractLedger } from '@/types/contractLedger';

/**
 * DRY Single Source of Truth for Automatic Per-Card Partner Discretion (Portfolio Mode).
 *
 * Strictly scoped to Spaces with `enableContractLedgers === true` and non-creator partners.
 * Regular Partner Settlements without Contract Ledgers are 100% untouched.
 */

export function canUserSeeContractLedger(
  ledger: ContractLedger,
  userId: string | undefined,
  isCreator: boolean
): boolean {
  if (isCreator) return true;
  if (!userId) return false;
  // If card has no custom partnerShares, it belongs to all Space partners by default
  if (!ledger.partnerShares || Object.keys(ledger.partnerShares).length === 0) {
    return true;
  }
  return Number(ledger.partnerShares[userId] || 0) > 0;
}

export function filterVisibleContractLedgers(
  ledgers: ContractLedger[],
  userId: string | undefined,
  isCreator: boolean
): ContractLedger[] {
  if (isCreator) return ledgers;
  return ledgers.filter((l) => canUserSeeContractLedger(l, userId, isCreator));
}

/**
 * Filters Space invoices for a non-creator partner when Contract Ledgers are enabled:
 * hides rolled-up invoices belonging to cards where this partner has 0% share,
 * and hides transfers exclusively between two OTHER partners.
 * Returns `invoices` untouched for Space creators or regular Spaces without Contract Ledgers.
 */
export function filterVisibleInvoicesForPartner(
  invoices: any[],
  liveLedgers: ContractLedger[],
  space: any,
  userId: string | undefined,
  isCreator: boolean
): any[] {
  if (isCreator || !space?.settings?.enableContractLedgers || !userId) {
    return invoices;
  }

  const ledgerMap = new Map<string, ContractLedger>();
  liveLedgers.forEach((l) => ledgerMap.set(l.id, l));

  return (invoices || []).filter((inv: any) => {
    if (!inv) return false;

    // 1. Rolled-up invoice linked to a Contract Ledger
    if (inv.linkedContractLedgerId) {
      const parentLedger = ledgerMap.get(inv.linkedContractLedgerId);
      if (parentLedger) {
        return canUserSeeContractLedger(parentLedger, userId, false);
      }
      // Fallback to invoice's own sharesSnapshot if ledger isn't loaded yet
      if (inv.sharesSnapshot && Object.keys(inv.sharesSnapshot).length > 0) {
        return Number(inv.sharesSnapshot[userId] || 0) > 0;
      }
    }

    // 2. Custom sharesSnapshot on standalone expense/income
    if (inv.sharesSnapshot && Object.keys(inv.sharesSnapshot).length > 0) {
      const hasAnyZero = Object.values(inv.sharesSnapshot).some((v) => Number(v) === 0);
      if (hasAnyZero || inv.sharesSnapshot[userId] !== undefined) {
        const myShare = Number(inv.sharesSnapshot[userId] || 0);
        if (myShare <= 0 && inv.payerId !== userId && inv.targetId !== userId) {
          return false;
        }
      }
    }

    // 3. Direct transfer between two OTHER partners (unrelated to this user)
    if (inv.type === 'transfer' && inv.payerId !== userId && inv.targetId !== userId) {
      const hasCustomLedgers = liveLedgers.some(
        (l) => !l.deletedAt && l.partnerShares && Object.keys(l.partnerShares).length > 0
      );
      if (hasCustomLedgers) return false;
    }

    return true;
  });
}

/**
 * Returns the set of partner userIds that share at least one visible ContractLedger with `userId`.
 * Returns `null` when NO restriction should apply (creator, regular Spaces, or no custom-split cards).
 */
export function getCoPartnerIdsForUser(
  liveLedgers: ContractLedger[],
  space: any,
  userId: string | undefined,
  isCreator: boolean
): Set<string> | null {
  if (isCreator || !space?.settings?.enableContractLedgers || !userId) {
    return null;
  }

  const nonTrashed = (liveLedgers || []).filter((l) => !l.deletedAt);
  const hasAnyCustomSplit = nonTrashed.some(
    (l) => l.partnerShares && Object.keys(l.partnerShares).length > 0
  );
  if (!hasAnyCustomSplit) {
    return null;
  }

  const allowed = new Set<string>([userId]);
  if (space?.creatorId) allowed.add(String(space.creatorId));

  nonTrashed.forEach((led) => {
    if (!canUserSeeContractLedger(led, userId, false)) return;
    if (led.partnerShares && Object.keys(led.partnerShares).length > 0) {
      Object.entries(led.partnerShares).forEach(([uid, pct]) => {
        if (Number(pct) > 0) allowed.add(uid);
      });
    } else {
      // Shared default card -> all active space members are co-partners on this card
      (space?.members || []).forEach((m: any) => {
        if (m?.userId && m.isActive !== false && m.status !== 'removed') {
          allowed.add(String(m.userId));
        }
      });
    }
  });

  return allowed;
}
