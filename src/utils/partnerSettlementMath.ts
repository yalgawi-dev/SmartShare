/**
 * Single Source of Truth for Partner Settlement Funding Source Math (DRY — Rules 2, 4, 5).
 *
 * Distinguishes accurately between:
 * 1. `private_partner`: Partner pays from their own personal pocket (50% in a 50/50 partnership).
 * 2. `shared_pool`: Reimbursement taken from shared business funds / joint loan / pre-split sale proceeds
 *    (100% of the out-of-pocket expense in a 50/50 partnership, because the partner already owns 50% of the pool!).
 */

export const SHARED_POOL_PAYER_ID = 'virtual_treasury_member';
export const SHARED_POOL_PAYER_LABEL = '🏦 כסף משותף (עסק / הלוואה / קופה)';

export type TransferFundingSource = 'private_partner' | 'shared_pool';

export function isSharedPoolTransfer(inv: any): boolean {
  if (!inv) return false;
  return (
    inv.fundingSource === 'shared_pool' ||
    inv.payerId === SHARED_POOL_PAYER_ID
  );
}

/**
 * Given a partner's net private-pocket settlement amount (e.g., 5,000 ₪ owed by Mike to Yehuda in 50/50)
 * and the receiver's ownership share percent (e.g., 50%), computes the exact full reimbursement
 * needed from shared business funds to zero out the exact same balance (5,000 / 0.5 = 10,000 ₪).
 */
export function computeSharedPoolEquivalent(
  privateDebtAmount: number,
  receiverSharePercent = 50
): number {
  const amt = Math.max(0, Number(privateDebtAmount) || 0);
  if (amt === 0) return 0;
  const shareRatio = Math.max(0.01, Math.min(0.95, (Number(receiverSharePercent) || 50) / 100));
  const otherPartnersRatio = 1 - shareRatio;
  return Math.round((amt / otherPartnersRatio) * 100) / 100;
}

/**
 * Reverse conversion: given an amount received from shared business funds (e.g., 10,000 ₪),
 * computes the exact private-pocket balance impact on the receiver (10,000 * (1 - 0.5) = 5,000 ₪).
 */
export function computePrivateDebtEquivalent(
  sharedPoolAmount: number,
  receiverSharePercent = 50
): number {
  const amt = Math.max(0, Number(sharedPoolAmount) || 0);
  if (amt === 0) return 0;
  const shareRatio = Math.max(0.01, Math.min(0.95, (Number(receiverSharePercent) || 50) / 100));
  return Math.round((amt * (1 - shareRatio)) * 100) / 100;
}
