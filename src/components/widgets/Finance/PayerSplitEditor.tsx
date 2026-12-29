'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { calculateCurrentSharesSnapshot, getOtherSpaceParticipants } from '@/utils/partnerUtils';
import { formatAmountInputDisplay, stripAmountCommas } from '@/utils/numberFormat';

export interface SplitPartnerOption {
  userId: string;
  name: string;
  defaultSharePct: number;
}

export type PayerSplitMode = 'single' | 'all_by_shares' | 'custom_split';

/**
 * Single Source of Truth (DRY) builder for participating partner options in any space.
 * Reused across FinanceAddExpenseForm, SharedFileHandler, and FinanceTransactions.
 */
export function buildSpacePartnerOptions(
  space: any,
  user: any,
  explicitMembers?: any[]
): SplitPartnerOption[] {
  if (!space) return [];
  const sharesSnap = calculateCurrentSharesSnapshot(space);
  const myUid = user?.id || 'me';
  const creatorUid = space?.creatorId || myUid;

  const rawMembers: any[] = Array.isArray(explicitMembers)
    ? explicitMembers
    : getOtherSpaceParticipants(space, myUid).filter(
        (m: any) =>
          m &&
          m.userId &&
          m.isActive !== false &&
          m.userId !== myUid &&
          m.userId !== 'virtual_treasury_member' &&
          (m.status === 'active' || m.status === 'pending' || m.status === 'disputed' || m.status === 'extension_requested' || !m.status)
      );

  const realPartnerMembers = rawMembers.filter(
    (m: any) => m && m.userId && m.userId !== myUid && m.userId !== 'virtual_treasury_member'
  );
  const totalCount = realPartnerMembers.length + 1;
  const defaultEqualPct = totalCount > 0 ? 100 / totalCount : 100;

  const myShare = sharesSnap[myUid] ?? sharesSnap[creatorUid] ?? defaultEqualPct;
  const list: SplitPartnerOption[] = [
    {
      userId: myUid,
      name: user?.realName || 'אני',
      defaultSharePct: Number(myShare) || defaultEqualPct,
    },
  ];

  realPartnerMembers.forEach((m: any) => {
    const mShare =
      sharesSnap[m.userId] ??
      (typeof m.sharePercentage === 'number' ? m.sharePercentage : defaultEqualPct);
    list.push({
      userId: m.userId,
      name: m.name || 'שותף',
      defaultSharePct: Number(mShare) || defaultEqualPct,
    });
  });

  return list;
}

/**
 * Pure helper (Single Source of Truth): detects if an `all_by_shares` split
 * contains a private top-up by one partner on top of the joint bank account.
 * Works accurately for any number of partners and any share percentages.
 */
export function detectJointTopUp(
  totalAmount: number,
  splits: Record<string, number> | undefined,
  allPartners: SplitPartnerOption[]
): { hasTopUp: boolean; jointAmount: number; topUpAmount: number; topUpPartnerId: string } {
  const cleanTotal = Number(totalAmount) || 0;
  if (cleanTotal <= 0 || !splits || allPartners.length < 2) {
    return { hasTopUp: false, jointAmount: cleanTotal, topUpAmount: 0, topUpPartnerId: allPartners[0]?.userId || '' };
  }
  const totalPct = allPartners.reduce((acc, p) => acc + (p.defaultSharePct || 0), 0) || 100;
  let minImpliedJoint = cleanTotal;
  let maxExcess = 0;
  let maxExcessUid = allPartners[0].userId;

  allPartners.forEach((p) => {
    const frac = (p.defaultSharePct || 0) / totalPct;
    if (frac <= 0) return;
    const paid = Number(splits[p.userId] || 0);
    const impliedJoint = paid / frac;
    if (impliedJoint < minImpliedJoint) {
      minImpliedJoint = impliedJoint;
    }
  });

  const jointAmount = Number(Math.max(0, Math.min(cleanTotal, minImpliedJoint)).toFixed(2));
  const topUpAmount = Number(Math.max(0, cleanTotal - jointAmount).toFixed(2));

  if (topUpAmount < 1) {
    return { hasTopUp: false, jointAmount: cleanTotal, topUpAmount: 0, topUpPartnerId: allPartners[0].userId };
  }

  allPartners.forEach((p) => {
    const frac = (p.defaultSharePct || 0) / totalPct;
    const paid = Number(splits[p.userId] || 0);
    const excess = paid - jointAmount * frac;
    if (excess > maxExcess) {
      maxExcess = excess;
      maxExcessUid = p.userId;
    }
  });

  return {
    hasTopUp: maxExcess >= 1,
    jointAmount,
    topUpAmount: Number(maxExcess.toFixed(2)),
    topUpPartnerId: maxExcessUid,
  };
}

/**
 * Converts a percentage map ({ [uid]: pct }) into exact ₪ amounts matching totalAmount.
 */
export function computeSplitsFromPercents(
  totalAmount: number,
  percents: Record<string, number>
): Record<string, number> {
  const cleanAmt = Number(totalAmount);
  if (isNaN(cleanAmt) || cleanAmt <= 0) return {};
  const entries = Object.entries(percents || {}).filter(([, pct]) => Number(pct) > 0);
  if (entries.length === 0) return {};
  const totalPct = entries.reduce((acc, [, pct]) => acc + Number(pct), 0) || 100;
  const result: Record<string, number> = {};
  let runningSum = 0;
  entries.forEach(([uid, pct], idx) => {
    if (idx === entries.length - 1) {
      result[uid] = Number(Math.max(0, cleanAmt - runningSum).toFixed(2));
    } else {
      const shareAmt = Number(((cleanAmt * Number(pct)) / totalPct).toFixed(2));
      result[uid] = shareAmt;
      runningSum += shareAmt;
    }
  });
  return result;
}

interface PayerSplitEditorProps {
  totalAmount: number;
  allPartners: SplitPartnerOption[];
  selectedPayerId: string;
  onSelectSinglePayer: (payerId: string) => void;
  splitMode: PayerSplitMode;
  onChangeSplitMode: (mode: PayerSplitMode) => void;
  payerSplits: Record<string, number>;
  onChangePayerSplits: (splits: Record<string, number>) => void;
  payerSplitPercents?: Record<string, number>;
  onChangePayerSplitPercents?: (pcts: Record<string, number>) => void;
  label?: string;
}

/**
 * Reusable Multi-Payer & Joint Account Split Engine (Rule DRY - Single Source of Truth)
 * Supports:
 * 1. Single Payer ('single')
 * 2. Paid by all partners together by their project share percentages / Joint Loan Account ('all_by_shares')
 * 3. Custom Split among selected partners ('custom_split') with seamless toggle between:
 *    - Exact Amount in ₪ (auto-computes percentage & auto-balances remaining partner)
 *    - Percentage % (auto-computes ₪ amount & auto-balances remaining partner)
 *    - Equal split among checked partners (1-click button)
 */
export const PayerSplitEditor: React.FC<PayerSplitEditorProps> = ({
  totalAmount,
  allPartners,
  selectedPayerId,
  onSelectSinglePayer,
  splitMode,
  onChangeSplitMode,
  payerSplits,
  onChangePayerSplits,
  payerSplitPercents,
  onChangePayerSplitPercents,
  label = 'מי שילם?'
}) => {
  // Input unit in custom mode: 'amount' (₪) or 'percent' (%)
  const [inputUnit, setInputUnit] = useState<'amount' | 'percent'>('amount');
  // Track which partners are checked in custom_split mode
  const [checkedPartnerIds, setCheckedPartnerIds] = useState<string[]>(() => {
    const existingKeys = Object.keys(payerSplits || {}).filter(k => (payerSplits[k] || 0) > 0);
    if (existingKeys.length > 0) return existingKeys;
    const existingPctKeys = Object.keys(payerSplitPercents || {}).filter(k => (payerSplitPercents?.[k] || 0) > 0);
    if (existingPctKeys.length > 0) return existingPctKeys;
    return allPartners.map(p => p.userId);
  });

  const cleanTotal = useMemo(() => {
    const num = Number(totalAmount);
    return !isNaN(num) && num > 0 ? num : 0;
  }, [totalAmount]);

  // Private Top-Up over Joint Account ("שולם מחשבון משותף + השלמה מחשבון פרטי")
  const initialTopUp = useMemo(
    () => (splitMode === 'all_by_shares' ? detectJointTopUp(cleanTotal, payerSplits, allPartners) : { hasTopUp: false, jointAmount: cleanTotal, topUpAmount: 0, topUpPartnerId: allPartners[0]?.userId || '' }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [showPrivateTopUp, setShowPrivateTopUp] = useState<boolean>(initialTopUp.hasTopUp);
  const [privateTopUpPartnerId, setPrivateTopUpPartnerId] = useState<string>(
    initialTopUp.topUpPartnerId || allPartners[0]?.userId || ''
  );
  const [privateTopUpInput, setPrivateTopUpInput] = useState<string>(
    initialTopUp.hasTopUp && initialTopUp.topUpAmount > 0 ? String(initialTopUp.topUpAmount) : ''
  );

  // When totalAmount is not known yet (e.g. external share modal or before typing amount) and percent callback is provided,
  // operate directly in % mode so the user can configure custom percentages upfront.
  const isPercentOnlyMode = cleanTotal <= 0 && typeof onChangePayerSplitPercents === 'function';
  const effectiveUnit: 'amount' | 'percent' = isPercentOnlyMode ? 'percent' : inputUnit;

  // Keep checkedPartnerIds aligned if partner list changes (e.g. switching spaces in SharedFileHandler)
  const partnerIdsSignature = allPartners.map(p => p.userId).join(',');
  useEffect(() => {
    const validIds = new Set(allPartners.map(p => p.userId));
    setCheckedPartnerIds(prev => {
      const filtered = prev.filter(id => validIds.has(id));
      return filtered.length > 0 ? filtered : allPartners.map(p => p.userId);
    });
    if (allPartners.length > 0 && !allPartners.some((p) => p.userId === privateTopUpPartnerId)) {
      setPrivateTopUpPartnerId(allPartners[0].userId);
    }
  }, [partnerIdsSignature]);

  // Helper: compute shares distribution across all partners
  const computeAllByShares = (amt: number): Record<string, number> => {
    const result: Record<string, number> = {};
    if (allPartners.length === 0) return result;
    const totalPct = allPartners.reduce((acc, p) => acc + (p.defaultSharePct || 0), 0) || 100;
    let runningSum = 0;
    allPartners.forEach((p, idx) => {
      if (idx === allPartners.length - 1) {
        result[p.userId] = Number(Math.max(0, amt - runningSum).toFixed(2));
      } else {
        const shareAmt = Number(((amt * (p.defaultSharePct || 0)) / totalPct).toFixed(2));
        result[p.userId] = shareAmt;
        runningSum += shareAmt;
      }
    });
    return result;
  };

  // Helper: compute Joint Bank Account + Private Top-Up splits cleanly
  const computeJointWithPrivateTopUp = (amt: number, topUpRaw: number, topUpUid: string): Record<string, number> => {
    const clampedTopUp = Math.max(0, Math.min(amt, Number(topUpRaw) || 0));
    const jointPart = Number(Math.max(0, amt - clampedTopUp).toFixed(2));
    const splits = computeAllByShares(jointPart);
    if (clampedTopUp > 0 && topUpUid) {
      splits[topUpUid] = Number(((splits[topUpUid] || 0) + clampedTopUp).toFixed(2));
    }
    return splits;
  };

  const parsedPrivateTopUp = useMemo(() => {
    if (!showPrivateTopUp) return 0;
    const n = parseFloat(stripAmountCommas(privateTopUpInput));
    if (isNaN(n) || n <= 0) return 0;
    return Number(Math.min(cleanTotal, n).toFixed(2));
  }, [showPrivateTopUp, privateTopUpInput, cleanTotal]);

  // Helper: compute equal distribution across checked partners (works for both ₪ and 100%)
  const computeEqualAmongChecked = (amt: number, ids: string[]): Record<string, number> => {
    const result: Record<string, number> = {};
    if (ids.length === 0) return result;
    let runningSum = 0;
    ids.forEach((uid, idx) => {
      if (idx === ids.length - 1) {
        result[uid] = Number(Math.max(0, amt - runningSum).toFixed(2));
      } else {
        const shareAmt = Number((amt / ids.length).toFixed(2));
        result[uid] = shareAmt;
        runningSum += shareAmt;
      }
    });
    return result;
  };

  // Keep 'all_by_shares' synchronized whenever totalAmount or private top-up changes
  useEffect(() => {
    if (splitMode === 'all_by_shares') {
      const targetUid = privateTopUpPartnerId || allPartners[0]?.userId || '';
      const nextSplits = showPrivateTopUp && parsedPrivateTopUp > 0
        ? computeJointWithPrivateTopUp(cleanTotal, parsedPrivateTopUp, targetUid)
        : computeAllByShares(cleanTotal);
      onChangePayerSplits(nextSplits);
      if (onChangePayerSplitPercents && cleanTotal > 0) {
        const nextPcts: Record<string, number> = {};
        Object.entries(nextSplits).forEach(([k, v]) => {
          nextPcts[k] = Number(((v / cleanTotal) * 100).toFixed(2));
        });
        onChangePayerSplitPercents(nextPcts);
      }
    }
  }, [splitMode, cleanTotal, allPartners.length, showPrivateTopUp, parsedPrivateTopUp, privateTopUpPartnerId]);

  const handleModeSwitch = (newMode: PayerSplitMode) => {
    onChangeSplitMode(newMode);
    if (newMode === 'single') {
      onChangePayerSplits({});
      if (onChangePayerSplitPercents) onChangePayerSplitPercents({});
    } else if (newMode === 'all_by_shares') {
      onChangePayerSplits(computeAllByShares(cleanTotal));
      if (onChangePayerSplitPercents) onChangePayerSplitPercents(computeAllByShares(100));
    } else if (newMode === 'custom_split') {
      const activeIds = checkedPartnerIds.length > 0 ? checkedPartnerIds : allPartners.map(p => p.userId);
      setCheckedPartnerIds(activeIds);
      if (isPercentOnlyMode && onChangePayerSplitPercents) {
        const currentPctSum = Object.values(payerSplitPercents || {}).reduce((a, b) => a + (Number(b) || 0), 0);
        if (currentPctSum <= 0 || Math.abs(currentPctSum - 100) > 1) {
          onChangePayerSplitPercents(computeAllByShares(100));
        }
      } else {
        const currentSum = Object.values(payerSplits || {}).reduce((a, b) => a + (Number(b) || 0), 0);
        if (currentSum <= 0 || Math.abs(currentSum - cleanTotal) > 1) {
          onChangePayerSplits(computeAllByShares(cleanTotal));
        }
      }
    }
  };

  const handleTogglePartnerCheck = (uid: string) => {
    const isChecked = checkedPartnerIds.includes(uid);
    let nextIds: string[];
    if (isChecked) {
      if (checkedPartnerIds.length <= 1) return; // Must keep at least 1 payer
      nextIds = checkedPartnerIds.filter(id => id !== uid);
    } else {
      nextIds = [...checkedPartnerIds, uid];
    }
    setCheckedPartnerIds(nextIds);
    // Redistribute equally among the newly checked partners
    if (isPercentOnlyMode && onChangePayerSplitPercents) {
      onChangePayerSplitPercents(computeEqualAmongChecked(100, nextIds));
    } else {
      onChangePayerSplits(computeEqualAmongChecked(cleanTotal, nextIds));
      if (onChangePayerSplitPercents) {
        onChangePayerSplitPercents(computeEqualAmongChecked(100, nextIds));
      }
    }
  };

  // Update a specific partner's amount (or percentage) and auto-balance the remaining partner if 2 are checked (or last checked partner)
  const handlePartnerValueChange = (uid: string, rawVal: string) => {
    const parsed = parseFloat(stripAmountCommas(rawVal));
    const val = isNaN(parsed) ? 0 : Math.max(0, parsed);

    if (isPercentOnlyMode && onChangePayerSplitPercents) {
      const clampedPct = Number(Math.min(100, val).toFixed(2));
      const nextPcts: Record<string, number> = {};
      checkedPartnerIds.forEach(id => {
        nextPcts[id] = Number(payerSplitPercents?.[id] || 0);
      });
      nextPcts[uid] = clampedPct;

      const otherCheckedIds = checkedPartnerIds.filter(id => id !== uid);
      if (otherCheckedIds.length === 1) {
        const otherId = otherCheckedIds[0];
        nextPcts[otherId] = Number(Math.max(0, 100 - clampedPct).toFixed(2));
      } else if (otherCheckedIds.length > 1) {
        const lastOtherId = otherCheckedIds[otherCheckedIds.length - 1];
        const sumExceptLast = checkedPartnerIds
          .filter(id => id !== lastOtherId)
          .reduce((acc, id) => acc + (nextPcts[id] || 0), 0);
        if (sumExceptLast <= 100) {
          nextPcts[lastOtherId] = Number(Math.max(0, 100 - sumExceptLast).toFixed(2));
        }
      }

      onChangePayerSplitPercents(nextPcts);
      return;
    }

    const newExactAmount = effectiveUnit === 'percent'
      ? Number(((cleanTotal * Math.min(100, val)) / 100).toFixed(2))
      : Number(val.toFixed(2));

    const nextSplits: Record<string, number> = {};
    checkedPartnerIds.forEach(id => {
      nextSplits[id] = Number(payerSplits[id] || 0);
    });
    nextSplits[uid] = newExactAmount;

    // Smart Auto-Complete: If 2 partners are checked, automatically fill the other partner with the remainder!
    // If >2 partners are checked, auto-adjust the last checked partner (if it's not the one being edited)
    const otherCheckedIds = checkedPartnerIds.filter(id => id !== uid);
    if (cleanTotal > 0 && otherCheckedIds.length === 1) {
      const otherId = otherCheckedIds[0];
      nextSplits[otherId] = Number(Math.max(0, cleanTotal - newExactAmount).toFixed(2));
    } else if (cleanTotal > 0 && otherCheckedIds.length > 1) {
      const lastOtherId = otherCheckedIds[otherCheckedIds.length - 1];
      const sumExceptLast = checkedPartnerIds
        .filter(id => id !== lastOtherId)
        .reduce((acc, id) => acc + (nextSplits[id] || 0), 0);
      if (sumExceptLast <= cleanTotal) {
        nextSplits[lastOtherId] = Number(Math.max(0, cleanTotal - sumExceptLast).toFixed(2));
      }
    }

    onChangePayerSplits(nextSplits);
    if (onChangePayerSplitPercents && cleanTotal > 0) {
      const nextPcts: Record<string, number> = {};
      Object.entries(nextSplits).forEach(([k, v]) => {
        nextPcts[k] = Number(((v / cleanTotal) * 100).toFixed(2));
      });
      onChangePayerSplitPercents(nextPcts);
    }
  };

  const allocatedSum = useMemo(() => {
    if (isPercentOnlyMode) {
      return Object.entries(payerSplitPercents || {}).reduce((acc, [uid, val]) => {
        if (splitMode === 'custom_split' && !checkedPartnerIds.includes(uid)) return acc;
        return acc + (Number(val) || 0);
      }, 0);
    }
    return Object.entries(payerSplits || {}).reduce((acc, [uid, val]) => {
      if (splitMode === 'custom_split' && !checkedPartnerIds.includes(uid)) return acc;
      return acc + (Number(val) || 0);
    }, 0);
  }, [payerSplits, payerSplitPercents, isPercentOnlyMode, splitMode, checkedPartnerIds]);

  const diffFromTotal = isPercentOnlyMode
    ? Number((100 - allocatedSum).toFixed(2))
    : Number((cleanTotal - allocatedSum).toFixed(2));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', background: '#f8fafc', padding: '0.85rem', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
      <label style={{ fontSize: '0.85rem', color: '#1e293b', fontWeight: 800, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{label}</span>
        {splitMode !== 'single' && (cleanTotal > 0 || (isPercentOnlyMode && splitMode === 'custom_split')) && (
          <span style={{ fontSize: '0.74rem', color: Math.abs(diffFromTotal) < 0.5 ? '#059669' : '#d97706', fontWeight: 700 }}>
            {Math.abs(diffFromTotal) < 0.5
              ? '✓ מאוזן (100%)'
              : isPercentOnlyMode
                ? `הפרש להשלמה: ${diffFromTotal}%`
                : `הפרש להשלמה: ₪${diffFromTotal.toLocaleString()}`}
          </span>
        )}
      </label>

      {/* 3 Mode Pill Selector */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.35rem' }}>
        <button
          type="button"
          onClick={() => handleModeSwitch('single')}
          style={{
            padding: '0.5rem 0.35rem',
            borderRadius: '10px',
            border: splitMode === 'single' ? '2px solid #2563eb' : '1px solid #cbd5e1',
            background: splitMode === 'single' ? '#eff6ff' : '#ffffff',
            color: splitMode === 'single' ? '#1d4ed8' : '#475569',
            fontWeight: splitMode === 'single' ? 800 : 600,
            fontSize: '0.74rem',
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '2px',
            textAlign: 'center'
          }}
        >
          <span style={{ fontSize: '1rem' }}>👤</span>
          <span>משלם יחיד</span>
        </button>

        <button
          type="button"
          onClick={() => handleModeSwitch('all_by_shares')}
          style={{
            padding: '0.5rem 0.35rem',
            borderRadius: '10px',
            border: splitMode === 'all_by_shares' ? '2px solid #059669' : '1px solid #cbd5e1',
            background: splitMode === 'all_by_shares' ? '#ecfdf5' : '#ffffff',
            color: splitMode === 'all_by_shares' ? '#047857' : '#475569',
            fontWeight: splitMode === 'all_by_shares' ? 800 : 600,
            fontSize: '0.74rem',
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '2px',
            textAlign: 'center'
          }}
        >
          <span style={{ fontSize: '1rem' }}>🏦</span>
          <span>כולם / חשבון משותף</span>
        </button>

        <button
          type="button"
          onClick={() => handleModeSwitch('custom_split')}
          style={{
            padding: '0.5rem 0.35rem',
            borderRadius: '10px',
            border: splitMode === 'custom_split' ? '2px solid #7c3aed' : '1px solid #cbd5e1',
            background: splitMode === 'custom_split' ? '#f5f3ff' : '#ffffff',
            color: splitMode === 'custom_split' ? '#6d28d9' : '#475569',
            fontWeight: splitMode === 'custom_split' ? 800 : 600,
            fontSize: '0.74rem',
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '2px',
            textAlign: 'center'
          }}
        >
          <span style={{ fontSize: '1rem' }}>⚖️</span>
          <span>פיצול מותאם (₪ / %)</span>
        </button>
      </div>

      {/* MODE 1: SINGLE PAYER */}
      {splitMode === 'single' && (
        <select
          required
          value={selectedPayerId}
          onChange={e => onSelectSinglePayer(e.target.value)}
          style={{ padding: '0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.95rem', background: '#ffffff', color: '#0f172a', fontWeight: 600 }}
        >
          {allPartners.map(p => (
            <option key={p.userId} value={p.userId}>
              {p.name} ({Number(p.defaultSharePct.toFixed(1))}%)
            </option>
          ))}
        </select>
      )}

      {/* MODE 2: ALL PARTNERS TOGETHER / JOINT ACCOUNT (+ Optional Private Top-Up!) */}
      {splitMode === 'all_by_shares' && (() => {
        const jointBankPart = Number(Math.max(0, cleanTotal - parsedPrivateTopUp).toFixed(2));
        const topUpPartner = allPartners.find((p) => p.userId === privateTopUpPartnerId) || allPartners[0];
        const totalPctSum = allPartners.reduce((acc, p) => acc + (p.defaultSharePct || 0), 0) || 100;
        const topUpPartnerFrac = topUpPartner ? (topUpPartner.defaultSharePct || 0) / totalPctSum : 0.5;
        const netCreditForTopUpPartner = parsedPrivateTopUp > 0
          ? Number((parsedPrivateTopUp * (1 - topUpPartnerFrac)).toFixed(2))
          : 0;

        return (
          <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '14px', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            <div style={{ fontSize: '0.78rem', color: '#065f46', fontWeight: 700, lineHeight: 1.4 }}>
              🏦{' '}
              {parsedPrivateTopUp > 0
                ? 'חשבון משותף + השלמה פרטית — ההשלמה נזקפת ישירות למשלים.'
                : 'שולם מהחשבון המשותף לפי אחוזי השותפות (מאוזן בין כולם).'}
            </div>

            {/* Clean 1-Tap Apple Toggle for Private Supplement over Joint Account */}
            {cleanTotal > 0 && allPartners.length >= 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => {
                    const next = !showPrivateTopUp;
                    setShowPrivateTopUp(next);
                    if (!next) setPrivateTopUpInput('');
                  }}
                  style={{
                    alignSelf: 'flex-start',
                    padding: '0.36rem 0.72rem',
                    borderRadius: '999px',
                    border: showPrivateTopUp ? '1.5px solid #2563eb' : '1px solid #6ee7b7',
                    background: showPrivateTopUp ? '#eff6ff' : '#ffffff',
                    color: showPrivateTopUp ? '#1d4ed8' : '#047857',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {showPrivateTopUp ? '✕ בטל השלמה פרטית (100% משותף)' : '+ חלק הושלם מחשבון פרטי?'}
                </button>

                {showPrivateTopUp && (
                  <div
                    style={{
                      background: '#ffffff',
                      border: '1.5px solid #bfdbfe',
                      borderRadius: '12px',
                      padding: '0.75rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.6rem',
                    }}
                  >
                    {/* Field 1: Full-width Private Top-Up Amount */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                      <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#334155' }}>
                        סכום שהושלם מהחשבון הפרטי (₪)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={formatAmountInputDisplay(privateTopUpInput)}
                        onChange={(e) => setPrivateTopUpInput(stripAmountCommas(e.target.value))}
                        placeholder="למשל 1,260"
                        dir="ltr"
                        style={{
                          padding: '0.55rem 0.75rem',
                          borderRadius: '10px',
                          border: '1.5px solid #93c5fd',
                          fontSize: '0.95rem',
                          fontWeight: 800,
                          color: '#0f172a',
                          textAlign: 'right',
                          width: '100%',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    {/* Field 2: Full-name Apple Partner Pills (zero text clipping!) */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                      <label style={{ fontSize: '0.75rem', fontWeight: 800, color: '#334155' }}>
                        מי השלים מהחשבון הפרטי?
                      </label>
                      {allPartners.length <= 4 ? (
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          {allPartners.map((p) => {
                            const active = p.userId === privateTopUpPartnerId;
                            return (
                              <button
                                key={p.userId}
                                type="button"
                                onClick={() => setPrivateTopUpPartnerId(p.userId)}
                                style={{
                                  flex: 1,
                                  minWidth: '110px',
                                  padding: '0.45rem 0.65rem',
                                  borderRadius: '10px',
                                  border: active ? '2px solid #2563eb' : '1px solid #cbd5e1',
                                  background: active ? '#eff6ff' : '#f8fafc',
                                  color: active ? '#1d4ed8' : '#334155',
                                  fontSize: '0.82rem',
                                  fontWeight: active ? 800 : 600,
                                  cursor: 'pointer',
                                  textAlign: 'center',
                                }}
                              >
                                <bdi>{p.name}</bdi>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <select
                          value={privateTopUpPartnerId}
                          onChange={(e) => setPrivateTopUpPartnerId(e.target.value)}
                          style={{
                            padding: '0.55rem 0.7rem',
                            borderRadius: '10px',
                            border: '1px solid #cbd5e1',
                            fontSize: '0.88rem',
                            fontWeight: 700,
                            color: '#0f172a',
                            background: '#ffffff',
                            width: '100%',
                            boxSizing: 'border-box',
                          }}
                        >
                          {allPartners.map((p) => (
                            <option key={p.userId} value={p.userId}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {/* Real-time Source Breakdown + Settlement Impact (BiDi-safe!) */}
                    <div
                      style={{
                        background: '#eff6ff',
                        borderRadius: '10px',
                        padding: '0.55rem 0.7rem',
                        fontSize: '0.78rem',
                        color: '#1e3a8a',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.28rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
                        <span>🏦 מהחשבון המשותף:</span>
                        <span dir="ltr" style={{ whiteSpace: 'nowrap', fontWeight: 800 }}>
                          ₪{jointBankPart.toLocaleString('he-IL', { maximumFractionDigits: 2 })}
                        </span>
                      </div>
                      {parsedPrivateTopUp > 0 && topUpPartner && (
                        <>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', fontWeight: 800, color: '#1d4ed8' }}>
                            <span>
                              👤 השלמה פרטית (<bdi>{topUpPartner.name}</bdi>):
                            </span>
                            <span dir="ltr" style={{ whiteSpace: 'nowrap' }}>
                              ₪{parsedPrivateTopUp.toLocaleString('he-IL', { maximumFractionDigits: 2 })}
                            </span>
                          </div>
                          {netCreditForTopUpPartner > 0 && (
                            <div
                              style={{
                                borderTop: '1px dashed #bfdbfe',
                                paddingTop: '0.32rem',
                                marginTop: '0.1rem',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '0.5rem',
                                fontWeight: 800,
                                color: '#047857',
                              }}
                            >
                              <span>
                                💡 מגיע ל-<bdi>{topUpPartner.name}</bdi> בהתחשבנות:
                              </span>
                              <span dir="ltr" style={{ whiteSpace: 'nowrap', fontSize: '0.84rem' }}>
                                +₪{netCreditForTopUpPartner.toLocaleString('he-IL', { maximumFractionDigits: 2 })}
                              </span>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.1rem' }}>
              {allPartners.map((p) => {
                const paidAmt = payerSplits[p.userId] ?? Number(((cleanTotal * p.defaultSharePct) / 100).toFixed(2));
                const isTopUpPayer = parsedPrivateTopUp > 0 && p.userId === topUpPartner?.userId;
                return (
                  <div key={p.userId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', background: '#ffffff', padding: '0.45rem 0.7rem', borderRadius: '10px', border: isTopUpPayer ? '1.5px solid #93c5fd' : '1px solid #d1fae5', fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', minWidth: 0 }}>
                      <span style={{ fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        <bdi>{p.name}</bdi>
                      </span>
                      {isTopUpPayer && (
                        <span style={{ fontSize: '0.68rem', color: '#1d4ed8', fontWeight: 700 }}>
                          כולל השלמה פרטית
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                      {cleanTotal > 0 && (
                        <span dir="ltr" style={{ color: isTopUpPayer ? '#1d4ed8' : '#059669', fontWeight: 800, whiteSpace: 'nowrap' }}>
                          ₪{paidAmt.toLocaleString('he-IL', { maximumFractionDigits: 2 })}
                        </span>
                      )}
                      <span style={{ background: '#d1fae5', color: '#047857', padding: '2px 6px', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {Number(p.defaultSharePct.toFixed(1))}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* MODE 3: CUSTOM SPLIT (BY EXACT AMOUNT ₪ OR PERCENTAGE %, PARTIAL OR ALL PARTNERS) */}
      {splitMode === 'custom_split' && (
        <div style={{ background: '#ffffff', border: '1px solid #ddd6fe', borderRadius: '12px', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {/* Controls Header: Toggle ₪ vs % + Equal Split Button */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            {!isPercentOnlyMode && (
              <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: '8px', padding: '2px', border: '1px solid #cbd5e1' }}>
                <button
                  type="button"
                  onClick={() => setInputUnit('amount')}
                  style={{
                    padding: '0.3rem 0.6rem',
                    borderRadius: '6px',
                    border: 'none',
                    background: effectiveUnit === 'amount' ? '#7c3aed' : 'transparent',
                    color: effectiveUnit === 'amount' ? '#ffffff' : '#475569',
                    fontWeight: 700,
                    fontSize: '0.74rem',
                    cursor: 'pointer'
                  }}
                >
                  ₪ לפי סכום כסף
                </button>
                <button
                  type="button"
                  onClick={() => setInputUnit('percent')}
                  style={{
                    padding: '0.3rem 0.6rem',
                    borderRadius: '6px',
                    border: 'none',
                    background: effectiveUnit === 'percent' ? '#7c3aed' : 'transparent',
                    color: effectiveUnit === 'percent' ? '#ffffff' : '#475569',
                    fontWeight: 700,
                    fontSize: '0.74rem',
                    cursor: 'pointer'
                  }}
                >
                  % לפי אחוזים
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (isPercentOnlyMode && onChangePayerSplitPercents) {
                  onChangePayerSplitPercents(computeEqualAmongChecked(100, checkedPartnerIds));
                } else {
                  onChangePayerSplits(computeEqualAmongChecked(cleanTotal, checkedPartnerIds));
                  if (onChangePayerSplitPercents) {
                    onChangePayerSplitPercents(computeEqualAmongChecked(100, checkedPartnerIds));
                  }
                }
              }}
              style={{
                padding: '0.3rem 0.6rem',
                borderRadius: '8px',
                border: '1px solid #c4b5fd',
                background: '#f5f3ff',
                color: '#6d28d9',
                fontWeight: 700,
                fontSize: '0.72rem',
                cursor: 'pointer'
              }}
            >
              ⚖️ חלק שווה בשווה בין המסומנים ({checkedPartnerIds.length})
            </button>
          </div>

          {cleanTotal <= 0 && (
            <div style={{ fontSize: '0.75rem', color: isPercentOnlyMode ? '#5b21b6' : '#d97706', background: isPercentOnlyMode ? '#f5f3ff' : '#fffbeb', padding: '0.4rem 0.6rem', borderRadius: '8px', border: isPercentOnlyMode ? '1px solid #ddd6fe' : '1px solid #fde68a' }}>
              {isPercentOnlyMode
                ? '💡 קבע אחוזי תשלום עכשיו — הסכומים ב-₪ יחושבו אוטומטית ברגע שסכום החשבונית ייסרק או יוזן.'
                : '💡 הזן קודם את סכום החשבונית למעלה כדי שהמערכת תחשב אוטומטית את הסכומים והאחוזים בין השותפים.'}
            </div>
          )}

          {/* Partner Rows */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {allPartners.map(p => {
              const isChecked = checkedPartnerIds.includes(p.userId);
              const partnerAmt = isChecked ? Number(payerSplits[p.userId] || 0) : 0;
              const partnerPct = isPercentOnlyMode
                ? (isChecked ? Number(payerSplitPercents?.[p.userId] || 0) : 0)
                : (cleanTotal > 0 ? Number(((partnerAmt / cleanTotal) * 100).toFixed(1)) : 0);

              return (
                <div
                  key={p.userId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.45rem 0.6rem',
                    borderRadius: '10px',
                    background: isChecked ? '#f5f3ff' : '#f8fafc',
                    border: isChecked ? '1.5px solid #c4b5fd' : '1px solid #e2e8f0',
                    opacity: isChecked ? 1 : 0.6
                  }}
                >
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', minWidth: 0, flex: 1 }}>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleTogglePartnerCheck(p.userId)}
                      style={{ width: '17px', height: '17px', accentColor: '#7c3aed', cursor: 'pointer', flexShrink: 0 }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.name}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
                        {isPercentOnlyMode
                          ? `חלקו בתשלום: ${partnerPct}%`
                          : effectiveUnit === 'amount'
                            ? `מהווה ${partnerPct}% מהחשבונית`
                            : `שילם בפועל: ₪${partnerAmt.toLocaleString('he-IL', { maximumFractionDigits: 2 })}`}
                      </div>
                    </div>
                  </label>

                  {isChecked && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
                      <input
                        type={effectiveUnit === 'amount' ? 'text' : 'number'}
                        inputMode="decimal"
                        dir="ltr"
                        step={effectiveUnit === 'amount' ? undefined : '0.01'}
                        min={effectiveUnit === 'amount' ? undefined : '0'}
                        value={effectiveUnit === 'amount' ? (partnerAmt ? formatAmountInputDisplay(partnerAmt) : '') : (partnerPct || '')}
                        onChange={(e) => handlePartnerValueChange(p.userId, e.target.value)}
                        placeholder={effectiveUnit === 'amount' ? '0 ₪' : '0%'}
                        style={{
                          width: '104px',
                          padding: '0.35rem 0.5rem',
                          borderRadius: '8px',
                          border: '1px solid #a78bfa',
                          fontSize: '0.85rem',
                          fontWeight: 800,
                          color: '#0f172a',
                          background: '#ffffff',
                          textAlign: 'left',
                          fontVariantNumeric: 'tabular-nums',
                          outline: 'none'
                        }}
                      />
                      <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#6d28d9', width: '18px' }}>
                        {effectiveUnit === 'amount' ? '₪' : '%'}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
