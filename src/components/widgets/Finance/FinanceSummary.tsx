import { normalizeToYMD, getDateRangeForPreset, HEBREW_MONTHS } from '../../../utils/dateUtils';
import React, { useState, useEffect, useMemo } from 'react';
import { usePresence } from '../../../hooks/usePresence';
import { useSpaces } from '@/app/context/SpacesContext';
import { createPortal } from 'react-dom';
import { isCashboxEnabled, TREASURY_MEMBER_ID, createVirtualTreasury } from '../Cashbox/CashboxEngine';
import { CashboxWidget } from '../Cashbox/CashboxWidget';
import { getCoPartnerIdsForUser } from '@/utils/contractPrivacy';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import {
  computeSharedPoolEquivalent,
  isSharedPoolTransfer,
} from '@/utils/partnerSettlementMath';
import { PartnerSettlementGuideModal } from './PartnerSettlementGuideModal';
interface FinanceSummaryProps { [key: string]: any;
  onTriggerTransfer?: any;
  space: any;
  user: any;
  invoices: any[];
  liveContractLedgers?: any[];
  onDeleteIncomeInvoice?: (invId: string) => void;
  activePartnersCount: number;
  hasScanner: boolean;
  setActiveTab: (tab: 'summary' | 'transactions') => void;
  setFilter: (filter: string) => void;
  updateSpaceSettings: any;
  onRestrictedAction?: (action: () => void) => void;
  onOpenPartnersModal?: () => void;
}

export function FinanceSummary({
  space,
  user,
  invoices,
  liveContractLedgers = [],
  onDeleteIncomeInvoice,
  activePartnersCount,
  hasScanner,
  setActiveTab,
  setFilter,
  updateSpaceSettings,
  onRestrictedAction,
  onTriggerTransfer,
  onOpenPartnersModal,
  datePreset: controlledDatePreset,
  setDatePreset: setControlledDatePreset,
  customStartDate: controlledCustomStart,
  setCustomStartDate: setControlledCustomStart,
  customEndDate: controlledCustomEnd,
  setCustomEndDate: setControlledCustomEnd,
}: FinanceSummaryProps) {
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showTotalBreakdown, setShowTotalBreakdown] = useState(false);
  const [confirmDeleteIncId, setConfirmDeleteIncId] = useState<string | null>(null);
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositDesc, setDepositDesc] = useState('');
  const [depositType, setDepositType] = useState('loan');
  const [transactionAction, setTransactionAction] = useState('deposit');
  const [depositPartnerId, setDepositPartnerId] = useState('');
  const [showSettlementBreakdown, setShowSettlementBreakdown] = useState(false);
  const [showSettlementGuide, setShowSettlementGuide] = useState(false);
  useHardwareBack(showSettlementBreakdown, () => setShowSettlementBreakdown(false), 'finance-settlement-breakdown');
  useHardwareBack(showDepositModal, () => setShowDepositModal(false), 'finance-cashbox-deposit');
  const isSharedOnly = Boolean(space?.settings?.sharedExpensesOnly || space?.settings?.disableSettlements);
  const isMonthlyRolling = Boolean(space?.settings?.monthlyRollingDefault);

  // Date Filtering State (Synced with parent FinanceWidget so drilling down into Transactions preserves the exact period!)
  const [localDatePreset, setLocalDatePreset] = useState<string>(() => isMonthlyRolling ? 'current_month' : 'all');
  const [localCustomStart, setLocalCustomStart] = useState<string>('');
  const [localCustomEnd, setLocalCustomEnd] = useState<string>('');
  const datePreset = controlledDatePreset !== undefined ? controlledDatePreset : localDatePreset;
  const setDatePreset = setControlledDatePreset || setLocalDatePreset;
  const customStartDate = controlledCustomStart !== undefined ? controlledCustomStart : localCustomStart;
  const setCustomStartDate = setControlledCustomStart || setLocalCustomStart;
  const customEndDate = controlledCustomEnd !== undefined ? controlledCustomEnd : localCustomEnd;
  const setCustomEndDate = setControlledCustomEnd || setLocalCustomEnd;
  const [showDateFilterModal, setShowDateFilterModal] = useState<boolean>(false);

  // Long-press handling for previous month peek (Only when monthlyRollingDefault is on)
  const [isPeekingPreviousMonth, setIsPeekingPreviousMonth] = useState<boolean>(false);
  const longPressTimerRef = React.useRef<any>(null);
  const isLongPressTriggeredRef = React.useRef<boolean>(false);

  // Compute active effective date range
  const effectiveRange = useMemo(() => {
    if (isMonthlyRolling && isPeekingPreviousMonth) {
      return getDateRangeForPreset('last_month');
    }
    if (datePreset === 'custom') {
      let label = 'טווח מותאם';
      if (customStartDate && customEndDate) label = `${customStartDate.split('-').reverse().join('.')} - ${customEndDate.split('-').reverse().join('.')}`;
      else if (customStartDate) label = `החל מ-${customStartDate.split('-').reverse().join('.')}`;
      else if (customEndDate) label = `עד ${customEndDate.split('-').reverse().join('.')}`;
      return { startDate: customStartDate, endDate: customEndDate, label };
    }
    return getDateRangeForPreset(datePreset);
  }, [datePreset, customStartDate, customEndDate, isMonthlyRolling, isPeekingPreviousMonth]);

  const presenceUids = useMemo(() => {
    const uids = space?.members?.map((m: any) => m.userId) || [];
    if (space?.creatorId && !uids.includes(space.creatorId)) {
      uids.push(space.creatorId);
    }
    return uids;
  }, [space]);
  const { getPresenceColor } = usePresence(presenceUids);

  // Resolve current member (for per-member permission checks like canEditShares)
  // NOTE: isRestricted is NOT computed here — it lives in page.tsx as the Single Source of Truth.
  // Actions that need restriction go through onRestrictedAction callback.
  const myPartnerToken = (() => {
    if (typeof window === 'undefined') return null;
    const fromUrl = new URLSearchParams(window.location.search).get('invite');
    if (fromUrl) return fromUrl;
    if (user?.spaceKeys?.[space.id]?.token) return user.spaceKeys[space.id].token;
    try {
      const local = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
      if (local[space.id]?.token) return local[space.id].token;
    } catch(e){}
    return null;
  })();
  const myMember = space.members?.find((m: any) => m.userId === user?.id || (myPartnerToken && m.userId === myPartnerToken));
  
  const rawActiveInvoices = invoices.filter((inv: any) => inv.isActive !== false);
  const activeInvoices = useMemo(() => {
    if (!effectiveRange.startDate && !effectiveRange.endDate) return rawActiveInvoices;
    return rawActiveInvoices.filter((inv: any) => {
      const invYMD = normalizeToYMD(inv.date || inv.createdAt);
      if (!invYMD) return true; // keep if no date
      if (effectiveRange.startDate && invYMD < effectiveRange.startDate) return false;
      if (effectiveRange.endDate && invYMD > effectiveRange.endDate) return false;
      return true;
    });
  }, [rawActiveInvoices, effectiveRange]);
  const expensesOnly = activeInvoices.filter((inv: any) => inv.type !== 'transfer' && inv.type !== 'income' && inv.status !== 'dispute' && inv.category !== 'cashbox_equity' && inv.category !== 'cashbox_withdrawal');
  const incomesOnly = activeInvoices.filter((inv: any) => inv.type === 'income' && inv.status !== 'dispute');
  const transfersOnly = activeInvoices.filter((inv: any) => inv.type === 'transfer' && inv.status === 'approved');
  const disputedInvoices = activeInvoices.filter((inv: any) => inv.type !== 'transfer' && inv.type !== 'income' && inv.status === 'dispute' && inv.category !== 'cashbox_equity' && inv.category !== 'cashbox_withdrawal');
  
  const totalExpenses = expensesOnly.reduce((acc: number, inv: any) => acc + (inv.amount || 0), 0);
  const totalIncomes = incomesOnly.reduce((acc: number, inv: any) => acc + (inv.amount || 0), 0);
  const incomeContractLedgers = (liveContractLedgers || []).filter((l: any) => l?.direction === 'income');
  const totalContractedIncome = incomeContractLedgers.reduce(
    (acc: number, l: any) => acc + (Number(l.contractAmount) || 0) + (Number(l.extrasAmount) || 0),
    0
  );
  const hasIncomes = totalIncomes > 0 || incomesOnly.length > 0 || incomeContractLedgers.length > 0;
  const hasExpenses = totalExpenses > 0 || expensesOnly.length > 0;
  // Strictly scoped to Contract Ledgers mode ONLY — zero impact on regular Partner Settlements!
  const hasCustomCardSplits = Boolean(
    space?.settings?.enableContractLedgers &&
    (liveContractLedgers || []).some(
      (l: any) => !l?.deletedAt && l?.partnerShares && Object.keys(l.partnerShares).length > 0
    )
  );
  const netCashflow = totalIncomes - totalExpenses;
  const totalDisputed = disputedInvoices.reduce((acc: number, inv: any) => acc + (inv.amount || 0), 0);
  const totalStoreCredits = expensesOnly.filter((inv: any) => inv.isStoreCredit && inv.amount < 0).reduce((acc: number, inv: any) => acc + Math.abs(inv.amount || 0), 0);

  // UNIFIED FINANCIAL ENGINE
  const unifiedBalances = new Map<string, any>();

  // Smart name resolution: avoid showing stale 'משתמש' name if Google/Facebook already provided a real name.
  // AuthContext updates Firestore async, but the render may happen before that round-trip completes.
  const GUEST_PLACEHOLDERS = ['משתמש', 'אורח אנונימי', 'Guest'];
  const myRealName = (user?.realName && !GUEST_PLACEHOLDERS.includes(user.realName))
    ? user.realName
    : (user?.nickname && !GUEST_PLACEHOLDERS.includes(user.nickname))
      ? user.nickname
      : '';
  
  const hasPartners = space.features?.includes('partners') || false;
  
  // Prevent random anonymous viewers from being added to the math engine
    // READ ROLES DIRECTLY FROM THE PARTNERS ENGINE (SINGLE SOURCE OF TRUTH)
  const { getRoleForSpace, getTokenForSpace, addInvoice } = useSpaces();
  const myRole = getRoleForSpace(space.id);
  let isCreatorMe = myRole === 'creator';
  const myId = user?.id || 'me';
  if (space.creatorId && myId === space.creatorId) isCreatorMe = true;
  
  
  
  const creatorId = space.creatorId || (isCreatorMe ? myId : (space.masterKey ? 'creator_master' : (space.createdBy || 'creator_unknown')));
  const creatorName = (isCreatorMe && myRealName && myRealName !== 'אני' && myRealName !== 'אורח') ? myRealName : ((!space.createdBy || space.createdBy === 'אורח' || space.createdBy === 'אני') ? 'יוצר המרחב' : space.createdBy);
  
  unifiedBalances.set(creatorId, { name: creatorName, paid: 0, expected: 0, balance: 0, userId: creatorId, isMember: true, transfersSent: 0, transfersReceived: 0, incomeExpected: 0, incomeHeld: 0, p: 0, rawP: 0, isCreator: true });

  const validMembers = space.members?.filter((m: any) => m.userId && m.status !== 'removed') || [];
  validMembers.forEach((m: any) => {
    if ((isCreatorMe && m.userId === user?.id) || m.userId === space.creatorId || m.userId === space.createdBy) return; 
    
    if (!unifiedBalances.has(m.userId)) {
      unifiedBalances.set(m.userId, { name: m.name || (m.userId === user?.id ? myRealName : 'משתמש'), paid: 0, expected: 0, balance: 0, userId: m.userId, isMember: true, transfersSent: 0, transfersReceived: 0, incomeExpected: 0, incomeHeld: 0, p: 0, rawP: 0, isCreator: false, status: m.status, joinedAt: m.joinedAt });
    }
  });

  // Note: Strict Decoupling - Pending invites are managed in PartnersDirectoryWidget only.

  if (isCashboxEnabled(space)) {
    unifiedBalances.set(TREASURY_MEMBER_ID, { 
      ...createVirtualTreasury(),
      paid: 0, expected: 0, balance: 0, 
      isMember: true, 
      transfersSent: 0, transfersReceived: 0, 
      p: 0, rawP: 0, isCreator: false
    });
  }

  const resolveSingleUserId = (rawId: string | undefined, rawName?: string): string => {
    const resolvedId = rawId;
    const trimmedName = (rawName || '').trim();

    // 1. Exact UID match ALWAYS takes precedence over display-name heuristics!
    // Prevents non-creator partner expenses from ever being misattributed to creatorId.
    if (resolvedId && (resolvedId === TREASURY_MEMBER_ID || unifiedBalances.has(resolvedId))) {
      return resolvedId;
    }
    if ((isCreatorMe && resolvedId === user?.id) || (space.creatorId && resolvedId === space.creatorId) || (space.createdBy && resolvedId === space.createdBy)) {
      return creatorId;
    }

    // 2. Legacy 'me' / 'אני' fallback (respect actual viewer identity when non-creator)
    if (resolvedId === 'me' || trimmedName === 'אני' || trimmedName === 'אורח' || trimmedName === 'אני (לא פעיל)') {
      return isCreatorMe ? creatorId : (unifiedBalances.has(myId) ? myId : creatorId);
    }

    // 3. Name-based fallback ONLY when UID was not already resolved above
    if (trimmedName) {
      if (trimmedName === creatorName || trimmedName === space.createdBy || (isCreatorMe && myRealName && trimmedName === myRealName)) {
        return creatorId;
      }
      const existingMember = validMembers.find((m: any) => m.name === trimmedName);
      if (existingMember) return existingMember.userId;
      if (!isCreatorMe && myRealName && trimmedName === myRealName && unifiedBalances.has(myId)) {
        return myId;
      }
    }

    if (resolvedId !== TREASURY_MEMBER_ID && (!resolvedId || !unifiedBalances.has(resolvedId))) {
      if (trimmedName) return 'guest_name_' + trimmedName;
      if (!resolvedId) return 'unknown_' + Math.random();
    }
    return resolvedId || 'unknown';
  };

  const resolveUserId = (invoiceObj: any, idField: string, nameField: string) => {
    return resolveSingleUserId(invoiceObj[idField], invoiceObj[nameField]);
  };

  expensesOnly.forEach((inv: any) => {
    // Multi-payer split support ('all_by_shares' or 'custom_split' via inv.payerSplits)
    if (inv.payerSplits && typeof inv.payerSplits === 'object' && Object.keys(inv.payerSplits).length > 0) {
      if (inv.isStoreCredit && inv.amount < 0) {
        return;
      }
      Object.entries(inv.payerSplits).forEach(([splitUid, splitAmt]) => {
        const numericAmt = Number(splitAmt) || 0;
        if (Math.abs(numericAmt) < 0.005) return;
        const matchedSplitId = resolveSingleUserId(splitUid);
        if (!unifiedBalances.has(matchedSplitId)) {
          const foundMem = validMembers.find((m: any) => m.userId === splitUid);
          unifiedBalances.set(matchedSplitId, {
            name: foundMem?.name || 'שותף במרחב',
            paid: 0, expected: 0, balance: 0,
            userId: matchedSplitId,
            isMember: Boolean(foundMem),
            transfersSent: 0, transfersReceived: 0,
            p: 0
          });
        }
        unifiedBalances.get(matchedSplitId)!.paid += numericAmt;
      });
      return;
    }

    let matchedId = resolveUserId(inv, 'payerId', 'payerName');
    
    if (!unifiedBalances.has(matchedId)) {
      unifiedBalances.set(matchedId, { 
        name: inv.payerName || 'ספק חיצוני / לא מזוהה', 
        paid: 0, expected: 0, balance: 0, 
        userId: matchedId, 
        isMember: false, 
        transfersSent: 0, transfersReceived: 0,
        p: 0
      });
    }
    // If it's a store credit (negative amount), the payer didn't get cash back, so their out-of-pocket paid amount shouldn't decrease!
      if (inv.isStoreCredit && inv.amount < 0) {
        // Do nothing to paid
      } else {
        unifiedBalances.get(matchedId)!.paid += (inv.amount || 0);
      }
  });

  const allBalancesArray = Array.from(unifiedBalances.values()).sort((a,b) => b.paid - a.paid);
  
  // Calculate expected & balance for ALL involved
  const balances = allBalancesArray.filter(b => (b.isMember || b.paid > 0) && !b.userId.startsWith('equity_') && b.userId !== 'none' && b.userId !== TREASURY_MEMBER_ID);
  
  // Only ACTIVE members participate in percentage sharing
  const activeParticipatingMembers = balances.filter(b => {
    if (!b.isMember || b.userId === TREASURY_MEMBER_ID) return false;
    const memberObj = validMembers.find((vm: any) => vm.userId === b.userId);
    if (memberObj && memberObj.isActive === false) return false;
    return true;
  });
  const totalParticipatingMembers = activeParticipatingMembers.length;
  const activeMembersCount = totalParticipatingMembers;
  const defaultShare = totalParticipatingMembers > 0 ? (100 / totalParticipatingMembers) : 100;
  
  // First pass: assign shares to partners
  let totalPartnerShares = 0;
  balances.forEach(b => {
    if (b.userId === TREASURY_MEMBER_ID) {
      b.p = 0;
    } else if (!b.isCreator && b.isMember) {
      const m = validMembers.find((vm: any) => vm.userId === b.userId);
      if (m && m.isActive === false) {
        b.p = 0;
      } else {
        const partnerP = (m && typeof m.sharePercentage === 'number' && m.sharePercentage > 0) ? m.sharePercentage : defaultShare;
        b.p = partnerP;
        totalPartnerShares += partnerP;
      }
    }
  });

  // If total partner shares exceed 90% (leaving less than 10% for creator) or > 100%, scale/cap gracefully
  if (totalPartnerShares >= 100 && totalParticipatingMembers > 1) {
    const scaleFactor = 90 / totalPartnerShares; // reserve at least 10% for creator when shared
    balances.forEach(b => {
      if (!b.isCreator && b.isMember && b.userId !== TREASURY_MEMBER_ID) {
        b.p = Number((b.p * scaleFactor).toFixed(1));
      }
    });
    totalPartnerShares = 90;
  }

  // Second pass: creator gets remainder to guarantee total = 100%
  balances.forEach(b => {
    if (b.isCreator) {
      if (totalParticipatingMembers <= 1) {
        b.p = 100;
      } else {
        const remainingForCreator = Math.max(0, 100 - totalPartnerShares);
        b.p = Number(remainingForCreator.toFixed(1));
      }
    } else if (b.userId !== TREASURY_MEMBER_ID && !b.isMember) {
      b.p = 0;
    }
  });

  balances.forEach(b => { b.expected = 0; b.incomeExpected = 0; });

  const resolveEffectiveSharesForInvoice = (inv: any) => {
    const linkedLedger = inv.linkedContractLedgerId
      ? (liveContractLedgers || []).find((l: any) => l.id === inv.linkedContractLedgerId)
      : null;
    const hasLiveLedgerShares = Boolean(
      linkedLedger?.partnerShares && Object.keys(linkedLedger.partnerShares).length > 0
    );
    const hasCustomSnap = Boolean(inv.sharesSnapshot && Object.keys(inv.sharesSnapshot).length > 0);
    // Single Source of Truth: for contract-linked invoices, ALWAYS prefer the live ledger's current partnerShares
    // (or live space default `b.p` if the ledger uses default!) so stale pre-join snapshots never lock 100%/0%!
    const activeMap: Record<string, number> | null = hasLiveLedgerShares
      ? linkedLedger.partnerShares
      : linkedLedger
        ? null
        : hasCustomSnap
          ? inv.sharesSnapshot
          : null;

    const getShare = (b: any): number => {
      if (activeMap) {
        if (activeMap[b.userId] !== undefined) return Number(activeMap[b.userId]) || 0;
        if (b.isCreator && space.creatorId && activeMap[space.creatorId] !== undefined) {
          return Number(activeMap[space.creatorId]) || 0;
        }
        return 0;
      }
      return Number(b.p) || 0;
    };

    const excluded = inv.excludedMembers || [];
    const participating = balances.filter((b) => {
      if (!b.isMember) return false;
      // If a partner explicitly has >0% on the live property ledger, NEVER let an old pre-join excludedMembers hide their share!
      if (hasLiveLedgerShares && getShare(b) > 0) return true;
      if (linkedLedger && !hasLiveLedgerShares) return true;
      return !excluded.includes(b.userId);
    });

    const totalParticipatingShares = participating.reduce((sum, b) => sum + getShare(b), 0);
    return { participating, getShare, totalParticipatingShares };
  };

  incomesOnly.forEach((inv) => {
    const invAmount = inv.amount || 0;
    const isDirectSplit =
      inv.payerId === '__shared_direct__' ||
      inv.targetId === '__shared_direct__' ||
      inv.splitDirectly === true;

    const { participating, getShare, totalParticipatingShares } = resolveEffectiveSharesForInvoice(inv);

    if (totalParticipatingShares > 0) {
      participating.forEach((b) => {
        const shareAmt = invAmount * (getShare(b) / totalParticipatingShares);
        b.incomeExpected += shareAmt;
        if (isDirectSplit) {
          b.incomeHeld += shareAmt;
        }
      });
    }

    if (!isDirectSplit) {
      let holderId = inv.targetId || inv.payerId || creatorId;
      if ((isCreatorMe && holderId === user?.id) || (space.creatorId && holderId === space.creatorId) || (space.createdBy && holderId === space.createdBy)) {
        holderId = creatorId;
      }
      if (unifiedBalances.has(holderId)) {
        unifiedBalances.get(holderId)!.incomeHeld += invAmount;
      }
    }
  });

  expensesOnly.forEach((inv) => {
    const invAmount = inv.amount || 0;
    const { participating, getShare, totalParticipatingShares } = resolveEffectiveSharesForInvoice(inv);
    if (totalParticipatingShares > 0) {
      participating.forEach((b) => {
        b.expected += invAmount * (getShare(b) / totalParticipatingShares);
      });
    }
  });

  // Process Transfers AFTER partner share percentages (b.p) are resolved so shared-pool
  // reimbursements (loan / business cashbox / pre-split sale) credit each partner by their exact share!
  transfersOnly.forEach((inv: any) => {
    const amt = Number(inv.amount) || 0;
    if (amt <= 0) return;
    const senderId = resolveUserId(inv, 'payerId', 'payerName') || 'unknown_sender';
    const receiverId = resolveUserId(inv, 'targetId', 'targetName') || 'unknown_receiver';

    if (isSharedPoolTransfer(inv)) {
      if (unifiedBalances.has(receiverId)) {
        unifiedBalances.get(receiverId)!.transfersReceived += amt;
      }
      const { participating, getShare, totalParticipatingShares } = resolveEffectiveSharesForInvoice(inv);
      if (totalParticipatingShares > 0) {
        participating.forEach((b) => {
          b.transfersSent += amt * (getShare(b) / totalParticipatingShares);
        });
      }
      // Also reflect outflow on virtual treasury member if present
      if (unifiedBalances.has(TREASURY_MEMBER_ID)) {
        unifiedBalances.get(TREASURY_MEMBER_ID)!.transfersSent += amt;
      }
      return;
    }

    if (unifiedBalances.has(senderId)) unifiedBalances.get(senderId)!.transfersSent += amt;
    if (unifiedBalances.has(receiverId)) unifiedBalances.get(receiverId)!.transfersReceived += amt;
  });

  balances.forEach(b => {
    b.balance = b.paid - b.expected + b.transfersSent - b.transfersReceived + b.incomeExpected - b.incomeHeld;
  });

  
  let myLookupId = myId;
  if (isCreatorMe) {
    myLookupId = creatorId;
  } else if (user?.id && (unifiedBalances.has(user.id) || validMembers.some((m: any) => m.userId === user.id))) {
    myLookupId = user.id;
  } else {
    if (user?.spaceKeys?.[space.id]?.token && unifiedBalances.has(user.spaceKeys[space.id].token)) {
      myLookupId = user.spaceKeys[space.id].token;
    } else if (typeof window !== 'undefined') {
      try {
        const localKeys = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
        if (localKeys[space.id]?.token && unifiedBalances.has(localKeys[space.id].token)) {
          myLookupId = localKeys[space.id].token;
        }
      } catch(e) {}
    }
  }

  let myBalance = unifiedBalances.get(myLookupId)?.balance || 0;

  const coPartnerIds = getCoPartnerIdsForUser(
    liveContractLedgers || [],
    space,
    user?.id,
    isCreatorMe
  );

  const visibleBalances = coPartnerIds
    ? balances.filter((b) => coPartnerIds.has(b.userId))
    : balances;

  const settlements: { from: string, to: string, fromId?: string, toId?: string, amount: number }[] = [];
  
  const debtors = visibleBalances.filter(b => b.balance <= -0.5 && b.userId !== TREASURY_MEMBER_ID).map(b => ({ ...b, amount: Math.abs(b.balance) }));
  const creditors = visibleBalances.filter(b => b.balance >= 0.5 && b.userId !== TREASURY_MEMBER_ID).map(b => ({ ...b, amount: b.balance }));
  
  // Handle unallocated shares (the void)
  const sumBalances = visibleBalances.reduce((acc, b) => acc + b.balance, 0);
  if (sumBalances > 0.5) {
    debtors.push({ name: 'קופה כללית (חסרים שותפים)', amount: sumBalances, balance: -sumBalances } as any);
  } else if (sumBalances < -0.5) {
    creditors.push({ name: 'קופה כללית (עודף אחוזים)', amount: Math.abs(sumBalances), balance: Math.abs(sumBalances) } as any);
  }

  // Greedy Settlement Algorithm
  debtors.sort((a,b) => b.amount - a.amount);
  creditors.sort((a,b) => b.amount - a.amount);
  
  let i = 0, j = 0;
  while(i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const amount = Math.min(d.amount, c.amount);
    
    if (amount >= 0.5) {
      settlements.push({ from: d.name, to: c.name, fromId: d.userId, toId: c.userId, amount });
    }
    
    d.amount -= amount;
    c.amount -= amount;
    
    if (d.amount < 0.5) i++;
    if (c.amount < 0.5) j++;
  }

  const treasuryBalanceObj = balances.find(b => b.userId === TREASURY_MEMBER_ID);

  return (
    <div>
      {/* Summary Metrics */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
        
        {/* Row 1: Total Expenses with Date Range Selector & Long Press */}
        <div 
          onClick={() => {
            if (isLongPressTriggeredRef.current) {
              isLongPressTriggeredRef.current = false;
              return;
            }
            setFilter('all');
            setActiveTab('transactions');
          }}
          onMouseDown={() => {
            if (!isMonthlyRolling) return;
            isLongPressTriggeredRef.current = false;
            longPressTimerRef.current = setTimeout(() => {
              isLongPressTriggeredRef.current = true;
              setIsPeekingPreviousMonth(true);
            }, 500);
          }}
          onMouseUp={() => {
            if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
            if (isPeekingPreviousMonth) {
              setIsPeekingPreviousMonth(false);
            }
          }}
          onMouseLeave={() => {
            if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
            if (isPeekingPreviousMonth) {
              setIsPeekingPreviousMonth(false);
            }
          }}
          onTouchStart={() => {
            if (!isMonthlyRolling) return;
            isLongPressTriggeredRef.current = false;
            longPressTimerRef.current = setTimeout(() => {
              isLongPressTriggeredRef.current = true;
              setIsPeekingPreviousMonth(true);
            }, 500);
          }}
          onTouchEnd={() => {
            if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
            if (isPeekingPreviousMonth) {
              setIsPeekingPreviousMonth(false);
            }
          }}
          style={{ 
            background: isPeekingPreviousMonth ? 'rgba(239, 68, 68, 0.05)' : 'rgba(0,0,0,0.02)', 
            padding: '1.25rem 1.5rem', 
            borderRadius: 'var(--radius-md)', 
            border: isPeekingPreviousMonth ? '1.5px dashed #f87171' : '1px solid var(--border-light)', 
            textAlign: 'center', 
            cursor: 'pointer', 
            transition: 'all 0.2s', 
            width: '100%',
            position: 'relative',
            userSelect: 'none'
          }}
          title={isMonthlyRolling ? "לחיצה רגילה: פירוט לפי קטגוריות. לחיצה ממושכת: הצגת חודש קודם." : "פירוט ההוצאות לפי קטגוריות"}
        >
          {/* Header Row: Label & Date Filter Controls (always aligned in 1 clean row!) */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', flexWrap: 'nowrap', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.9rem', color: hasIncomes && !hasExpenses ? '#047857' : 'var(--text-secondary)', fontWeight: 800, whiteSpace: 'nowrap' }}>
              {hasIncomes && !hasExpenses
                ? '💰 סה״כ הכנסות שנגבו'
                : hasIncomes && hasExpenses
                  ? '⚖️ הכנסות והוצאות'
                  : 'סה"כ הוצאות'}
            </span>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }} onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setShowDateFilterModal(true)}
                style={{
                  background: (effectiveRange.startDate || effectiveRange.endDate) ? '#eff6ff' : 'var(--bg-main)',
                  border: (effectiveRange.startDate || effectiveRange.endDate) ? '1px solid #bfdbfe' : '1px solid var(--border-light)',
                  color: (effectiveRange.startDate || effectiveRange.endDate) ? '#1d4ed8' : 'var(--text-primary)',
                  padding: '0.25rem 0.65rem',
                  borderRadius: '12px',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  boxShadow: 'var(--shadow-sm)'
                }}
                title="בחירת טווח זמנים לסיכום ההוצאות והמאזנים"
              >
                <span>📅</span>
                <span>{isPeekingPreviousMonth ? 'חודש קודם (מציץ)' : (effectiveRange.label || 'כל הזמנים')}</span>
                <span style={{ fontSize: '0.65rem', opacity: 0.7 }}>▾</span>
              </button>
            </div>
          </div>

          {/* Amount Display — Adapts cleanly for Income-Only, Mixed (Income + Expense), and Expense-Only Spaces! */}
          {hasIncomes && hasExpenses ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.35rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '12px', padding: '0.6rem' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#047857' }}>🟢 הכנסות שנגבו</div>
                  <div dir="ltr" style={{ fontSize: '1.4rem', fontWeight: 900, color: '#065f46' }}>
                    {totalIncomes.toLocaleString(undefined, { maximumFractionDigits: 0 })} ₪
                  </div>
                </div>
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '12px', padding: '0.6rem' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#b91c1c' }}>🔴 סה״כ הוצאות</div>
                  <div dir="ltr" style={{ fontSize: '1.4rem', fontWeight: 900, color: '#991b1b' }}>
                    {totalExpenses.toLocaleString(undefined, { maximumFractionDigits: 0 })} ₪
                  </div>
                </div>
              </div>
              <div style={{ fontSize: '0.82rem', fontWeight: 900, color: netCashflow >= 0 ? '#047857' : '#dc2626' }}>
                ⚖️ יתרה נטו: <span dir="ltr">{netCashflow >= 0 ? '+' : '-'}{Math.abs(netCashflow).toLocaleString(undefined, { maximumFractionDigits: 0 })} ₪</span>
              </div>
            </div>
          ) : hasIncomes && !hasExpenses ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem', marginTop: '0.25rem' }}>
              <h3 dir="ltr" style={{ margin: 0, fontSize: '2.4rem', color: '#059669', fontWeight: 900 }}>
                {totalIncomes.toLocaleString(undefined, { maximumFractionDigits: 0 })} ₪
              </h3>
              {totalContractedIncome > 0 && (
                <div style={{ width: '100%', maxWidth: '290px', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <div style={{ height: '6px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.min(100, Math.round((totalIncomes / totalContractedIncome) * 100))}%`,
                        background: 'linear-gradient(90deg, #10b981, #059669)',
                        borderRadius: '999px',
                      }}
                    />
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                    <span style={{ whiteSpace: 'nowrap' }}>
                      מתוך <span dir="ltr">{totalContractedIncome.toLocaleString('he-IL')} ₪</span> חוזים
                    </span>
                    <span>•</span>
                    <span style={{ whiteSpace: 'nowrap' }}>
                      נותר לגבייה:{' '}
                      <strong dir="ltr" style={{ color: '#0f172a' }}>
                        {Math.max(0, totalContractedIncome - totalIncomes).toLocaleString('he-IL')} ₪
                      </strong>
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.25rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              <h3 dir="ltr" style={{ margin: 0, fontSize: '2.4rem', color: isPeekingPreviousMonth ? '#dc2626' : 'var(--text-primary)' }}>
                {totalExpenses.toLocaleString(undefined, {maximumFractionDigits: 0})} ₪
              </h3>
              {totalDisputed > 0 && (
                <span onClick={(e) => { e.stopPropagation(); setActiveTab('transactions'); setFilter('dispute'); }} style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fecdd3', padding: '0.3rem 0.6rem', borderRadius: '16px', fontSize: '0.85rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.3rem', whiteSpace: 'nowrap' }}>
                  + {totalDisputed.toLocaleString()} ₪ במחלוקת
                </span>
              )}
            </div>
          )}

          {/* Subtle Apple Action Row: Clear tap cue to Expenses + optional Breakdown modal */}
          <div style={{ marginTop: '0.45rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#4f46e5' }}>
              לפירוט כל ההוצאות ‹
            </span>
            <span style={{ color: '#cbd5e1' }}>•</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowTotalBreakdown(true);
              }}
              style={{
                border: '1px solid #e2e8f0',
                background: '#ffffff',
                color: '#475569',
                borderRadius: '999px',
                padding: '2px 9px',
                fontSize: '0.72rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              פילוח שותפים
            </button>
          </div>

          {/* Contextual Notice */}
          <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            {isPeekingPreviousMonth ? (
              <span style={{ color: '#dc2626', fontWeight: 700, background: '#fee2e2', padding: '1px 8px', borderRadius: '8px' }}>
                👀 הצצה לחודש קודם ({effectiveRange.label}) • שחרר כדי לחזור
              </span>
            ) : (effectiveRange.startDate || effectiveRange.endDate) ? (
              <span style={{ color: '#2563eb', fontWeight: 600 }}>
                💡 הנתונים והמאזנים מחושבים עבור {effectiveRange.label}
              </span>
            ) : (
              <span>
                {hasIncomes && !hasExpenses
                  ? '💡 מציג את כל ההכנסות שנגבו מיום פתיחת המרחב'
                  : hasIncomes && hasExpenses
                    ? '💡 משקלל את כל ההכנסות, ההוצאות ואחוזי השותפים בכל כרטיסייה'
                    : '💡 מציג את כל ההוצאות מיום פתיחת המרחב'}
              </span>
            )}
            {isMonthlyRolling && !isPeekingPreviousMonth && (
              <span style={{ color: '#64748b', fontSize: '0.7rem' }}>
                (לחיצה ארוכה = חודש קודם)
              </span>
            )}
          </div>
        </div>

        {/* Row 2: Pending and Balances */}
        {(() => {
          if (!hasPartners || isSharedOnly) return null;

          const pendingCount = activeInvoices.filter((i: any) => { 
            if (i.status !== 'pending') return false; 
            if ((i.type === 'income' || i.category === 'הכנסת עסק') && !space?.features?.includes('income')) return false; 
            if ((i.type === 'transfer' || i.category === 'העברה/קיזוז') && !space?.features?.includes('partners')) return false; 
            
            // If there are no active partners in the space, past or standalone invoices have nobody to wait for
            if (activePartnersCount === 0 && i.type !== 'transfer') return false;

            // Check if this invoice is auto-approved because all partners are excluded or exempt
            const excluded = i.excludedMembers || [];
            const activeMems = (space.members || []).filter((m: any) => m.isActive !== false && (m.status === 'active' || m.status === 'pending' || m.status === 'extension_requested'));
            const creatorObj = { userId: creatorId, name: creatorName };
            const everyone = [creatorObj, ...activeMems];
            const participating = everyone.filter((m: any) => !excluded.includes(m.userId) && m.userId !== 'treasury_virtual');
            const approvedBy = i.approvedBy || [];
            const waitingFor = participating.filter((m: any) => {
              if (m.userId === i.payerId || m.userId === 'me') return false;
              if (isCreatorMe && i.payerId === space.creatorId && m.userId === creatorId) return false;
              if (approvedBy.includes(m.userId)) return false;
              return true;
            });
            if (waitingFor.length === 0 && (excluded.length > 0 || participating.length <= 1)) return false;

            return true; 
          }).length;

          const confirmedOtherPartnersCount = (space?.members || []).filter(
            (m: any) =>
              m &&
              m.userId &&
              m.userId !== user?.id &&
              m.userId !== myId &&
              m.status !== 'removed' &&
              m.isActive !== false
          ).length;

          const showPendingCard = confirmedOtherPartnersCount > 0 || pendingCount > 0;
          const showBalanceCard = confirmedOtherPartnersCount > 0 || Math.abs(myBalance) >= 0.5 || settlements.length > 0;

          if (!showPendingCard && !showBalanceCard) return null;

          const gridStyle = (showPendingCard && showBalanceCard) 
            ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }
            : { display: 'grid', gridTemplateColumns: '1fr', gap: '1rem' };

          return (
            <div style={gridStyle}>
              {showPendingCard && (
                <div 
                  onClick={() => { 
                    setActiveTab('transactions');
                    if (activePartnersCount === 0) {
                      setFilter('all');
                      return;
                    }
                    const hasPendingMe = activeInvoices.some((i: any) => {
                      if (i.status !== 'pending') return false;
                      if (i.type === 'transfer') {
                        if (i.targetId === user?.id || i.targetId === myId) return true;
                        if (isCreatorMe && i.payerId !== user?.id && i.payerId !== 'me' && i.payerId !== myId) return true;
                        return false;
                      }
                      if (i.payerId === user?.id || i.payerId === myId || i.payerId === 'me') return false;
                      if (isCreatorMe && (i.payerId === (space.creatorId || space.createdBy) || i.payerId === creatorId)) return false;
                      if ((i.approvedBy || []).includes(user?.id) || (i.approvedBy || []).includes(myId)) return false;
                      if ((i.excludedMembers || []).includes(user?.id) || (i.excludedMembers || []).includes(myId)) return false;
                      return true;
                    });
                    setFilter(hasPendingMe ? 'pending_me' : 'pending_partners'); 
                  }}
                  style={{ background: 'rgba(0,0,0,0.02)', padding: '1.25rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)', textAlign: 'center', cursor: 'pointer', transition: 'background 0.2s' }}
                  title="למעבר מהיר לעמוד ההוצאות"
                >
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>ממתינות לאישור</p>
                  <h3 style={{ margin: '0.5rem 0 0 0', fontSize: '1.75rem', color: '#f59e0b' }}>
                    {pendingCount}
                  </h3>
                </div>
              )}
              
              {showBalanceCard && (
                <div 
                  onClick={() => setShowSettlementBreakdown(true)}
                  style={{ background: 'rgba(0,0,0,0.02)', padding: '1.25rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)', textAlign: 'center', cursor: 'pointer', transition: 'background 0.2s', position: 'relative' }}
                  title="פירוט של התחשבנות היתרות בין כל השותפים במרחב"
                >
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    {!unifiedBalances.has(myLookupId) ? 'התחשבנות כוללת' : (myBalance > 0.5 ? 'שותפים חייבים לי:' : (myBalance < -0.5 ? 'אני חייב/ת להעביר:' : 'החשבון שלי מאוזן'))}
                  </p>
                  <h3 style={{ margin: '0.5rem 0 0 0', fontSize: 'clamp(1.25rem, 5vw, 1.7rem)', whiteSpace: 'nowrap', color: myBalance >= 0 ? '#10b981' : '#ef4444' }} dir="ltr">
                    {!unifiedBalances.has(myLookupId) ? <span style={{fontSize: '1.1rem', textDecoration:'underline'}}>פירוט חובות</span> : `${Math.abs(myBalance).toLocaleString(undefined, {maximumFractionDigits: 0})} ₪`}
                  </h3>
                </div>
              )}
            </div>
          );
        })()}

        {/* Row 3: Cashbox */}
        {isCashboxEnabled(space) && (
          <div style={{ width: '100%' }}>
            <CashboxWidget invoices={invoices} onDeposit={() => setShowDepositModal(true)} />
          </div>
        )}
      </div>

      <div style={{ marginBottom: '1.5rem', paddingBottom: '5.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <h4 style={{ margin: 0, fontSize: '1.1rem' }}>
            {isSharedOnly
              ? 'סיכום תשלומים לפי שותף'
              : activePartnersCount > 0
                ? 'טבלת מאזנים והתחשבנות'
                : hasIncomes && !hasExpenses
                  ? 'התפלגות הכנסות'
                  : 'התפלגות הוצאות'}
          </h4>
        </div>
          
          <div style={{ overflowX: 'auto', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right', fontSize: '0.76rem' }}>
              <thead>
                <tr style={{ background: 'var(--bg-main)', borderBottom: '1px solid var(--border-light)', whiteSpace: 'nowrap' }}>
                  <th style={{ padding: '0.48rem 0.45rem' }}>שותף</th>
                  {hasIncomes && <th style={{ padding: '0.48rem 0.25rem', color: '#047857', textAlign: 'center' }}>גבה</th>}
                  {hasIncomes && activePartnersCount > 0 && !isSharedOnly && <th style={{ padding: '0.48rem 0.25rem', color: '#334155', textAlign: 'center' }}>חלקו</th>}
                  {(!hasIncomes || hasExpenses) && <th style={{ padding: '0.48rem 0.25rem', textAlign: 'center' }}>שולם</th>}
                  {hasPartners && activePartnersCount > 0 && !isSharedOnly && <th style={{ padding: '0.48rem 0.35rem', textAlign: 'left' }}>מאזן</th>}
                </tr>
              </thead>
              <tbody>
                {visibleBalances
                  .filter((b) => b.userId !== TREASURY_MEMBER_ID)
                  .sort((a, b) => {
                    const isAMe = a.userId === user?.id || (isCreatorMe && a.isCreator);
                    const isBMe = b.userId === user?.id || (isCreatorMe && b.isCreator);
                    if (isAMe && !isBMe) return -1;
                    if (!isAMe && isBMe) return 1;
                    if (a.isCreator && !b.isCreator) return -1;
                    if (!a.isCreator && b.isCreator) return 1;
                    return b.paid - a.paid;
                  })
                  .map((b) => {
                  const memberObj = space.members?.find((m: any) => m.userId === b.userId);
                  const isInactive = (memberObj?.isActive === false) || (activePartnersCount === 0 && b.userId !== myId);
                  const isExcludedFromPast = b.isMember && !b.isCreator && expensesOnly.length > 0 && expensesOnly.every((inv: any) => (inv.excludedMembers || []).includes(b.userId));

                  return (
                    <tr 
                      key={b.userId || b.name}
                      id={`partner-row-${b.userId}`}
                      style={{ 
                        borderBottom: '1px solid var(--border-light)', 
                        background: b.userId === user?.id ? 'rgba(79, 70, 229, 0.05)' : 'transparent', 
                        opacity: isInactive ? 0.6 : 1
                      }}
                    >
                      <td style={{ padding: '0.5rem 0.6rem', fontWeight: b.userId === user?.id ? 'bold' : 'normal' }}>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'inherit', whiteSpace: 'nowrap' }}>
                            {hasPartners && activePartnersCount > 0 && (
                              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: getPresenceColor(b.userId, user?.id), boxShadow: '0 0 2px rgba(0,0,0,0.2)', flexShrink: 0 }} title="מצב התחברות" />
                            )}
                            {b.name} 
                            {b.userId === user?.id && <span style={{fontSize: '0.75rem', color: 'var(--text-secondary)'}}>(אני)</span>}
                            {isInactive && <span style={{fontSize: '0.7rem', color: 'var(--text-secondary)'}}>(לא פעיל)</span>}
                          </span>
                          {(() => {
                              const partnerDisputes = disputedInvoices.filter((i: any) => {
                                if (i.payerId === b.userId || (b.isCreator && i.payerId === 'me')) return true;
                                if (i.rejectedById === b.userId) return true;
                                if (!i.rejectedById && i.rejectedBy && i.rejectedBy.trim() === b.name.trim()) return true;
                                
                                const onlyOnePartner = activeMembersCount === 1;
                                if (onlyOnePartner && !b.isCreator && i.payerId !== b.userId) return true;
                                if (onlyOnePartner && b.isCreator && i.payerId !== b.userId && i.payerId !== 'me') return true;
                                
                                return false;
                              });
                              const disputedAmt = partnerDisputes.reduce((acc, i) => acc + (i.amount || 0), 0);
                            
                            if (disputedAmt > 0) {
                              return (
                                <div 
                                  onClick={(e) => { e.stopPropagation(); setActiveTab('transactions'); setFilter('dispute'); }} 
                                  style={{ marginTop: '0.15rem', display: 'inline-block', fontSize: '0.7rem', color: '#991b1b', background: '#fee2e2', padding: '0.1rem 0.35rem', borderRadius: '10px', cursor: 'pointer', alignSelf: 'flex-start', border: '1px solid #fecdd3', whiteSpace: 'nowrap' }}
                                >
                                  ❌ {disputedAmt.toLocaleString()}₪ במחלוקת
                                </div>
                              );
                            }
                            return null;
                          })()}
                          {isExcludedFromPast && (
                            <span style={{ fontSize: '0.65rem', color: '#64748b', marginTop: '0.1rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }} title="שותף זה הצטרף ללא חיוב רטרואקטיבי על הוצאות העבר">
                              🛡️ ללא הוצאות עבר
                            </span>
                          )}
                          {!isSharedOnly && (() => {
                            const isRentalPortfolio = space?.templateId === 'rental';
                            const hasActivity = totalIncomes > 0 || totalExpenses > 0;
                            const showWeighted = (hasCustomCardSplits || isRentalPortfolio) && hasActivity;
                            const effectivePct = showWeighted
                              ? totalIncomes > 0
                                ? (Number(b.incomeExpected || 0) / totalIncomes) * 100
                                : (Number(b.expected || 0) / totalExpenses) * 100
                              : b.p;
                            return (
                              <span style={{ fontSize: '0.64rem', color: '#0f766e', fontWeight: 800, marginTop: '1px' }}>
                                {isRentalPortfolio && !hasActivity ? 'לפי נכס' : `${effectivePct.toFixed(0)}%${isRentalPortfolio ? ' (לפי נכסים)' : ''}`}
                              </span>
                            );
                          })()}
                        </div>
                      </td>
                      {hasIncomes && (
                        <td dir="ltr" style={{ padding: '0.48rem 0.25rem', color: '#047857', fontWeight: 800, textAlign: 'center', whiteSpace: 'nowrap' }}>
                          {Number(b.incomeHeld || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })} ₪
                        </td>
                      )}
                      {hasIncomes && activePartnersCount > 0 && !isSharedOnly && (
                        <td dir="ltr" style={{ padding: '0.48rem 0.25rem', color: '#334155', fontWeight: 700, textAlign: 'center', whiteSpace: 'nowrap' }}>
                          {Math.round(Number(b.incomeExpected || 0)).toLocaleString()} ₪
                        </td>
                      )}
                      {(!hasIncomes || hasExpenses) && (
                        <td dir="ltr" style={{ padding: '0.48rem 0.25rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          {b.paid.toLocaleString(undefined, { maximumFractionDigits: 0 })} ₪
                        </td>
                      )}
                      {hasPartners && activePartnersCount > 0 && !isSharedOnly && (() => {
                        const displayBalance = Math.round(b.balance);
                        return (
                          <td style={{ padding: '0.48rem 0.35rem', fontWeight: 900, textAlign: 'left', whiteSpace: 'nowrap', color: displayBalance > 0 ? '#10b981' : displayBalance < 0 ? '#ef4444' : 'var(--text-secondary)' }} dir="ltr">
                            {displayBalance > 0 ? '+' : (displayBalance < 0 ? '-' : '')}{'₪'}{Math.abs(displayBalance).toLocaleString(undefined, {maximumFractionDigits: 0})}
                            {displayBalance !== 0 && (
                              <div style={{ fontSize: '0.6rem', fontWeight: 800, opacity: 0.85 }}>
                                {displayBalance < 0 ? 'להעביר' : 'מגיע לו'}
                              </div>
                            )}
                          </td>
                        );
                      })()}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {isSharedOnly ? (
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.75rem', lineHeight: '1.4' }}>
              💡 במרחב זה מוגדר מעקב משותף ללא התחשבנות הדדית.
            </p>
          ) : activePartnersCount > 0 ? (
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.75rem', lineHeight: '1.4' }}>
              {hasIncomes && !hasExpenses ? (
                <>💡 <strong>איך מתחשבנים בהכנסות?</strong> שותף שגבה יותר מחלקו (מאזן באדום/מינוס) מעביר את ההפרש לשותף שמגיע לו (בירוק/פלוס) עד לאיפוס.</>
              ) : (
                <>💡 <strong>איך מתחשבנים?</strong> מי שהמאזן שלו באדום (מינוס) צריך להעביר את הכסף למי שהמאזן שלו בירוק (פלוס), עד שהקופה כולה מתאפסת.</>
              )}
            </p>
          ) : null}

          {(() => {
            const pendingList = (space?.pendingInvites || []).filter(
              (inv: any) => inv && inv.status !== 'declined' && inv.status !== 'accepted'
            );
            if (pendingList.length === 0) return null;
            return (
              <div
                style={{
                  marginTop: '0.65rem',
                  padding: '0.6rem 0.75rem',
                  borderRadius: '10px',
                  background: '#fdf4ff',
                  border: '1px solid #e9d5ff',
                  color: '#6b21a8',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  lineHeight: 1.45,
                }}
              >
                ⏳ <strong>ממתינים לאישור הצטרפות:</strong>{' '}
                {pendingList
                  .map((p: any) => `${p.name || p.email || 'שותף'}${p.sharePercentage ? ` (${p.sharePercentage}%)` : ''}`)
                  .join(', ')}{' '}
                — יצטרפו לטבלת המאזנים ולחלוקת אחוזי הנכסים מיד עם אישור ההזמנה.
              </div>
            );
          })()}
        </div>

      <div style={{ height: '4.5rem' }} />

      {!hasScanner && (
        <div style={{ padding: '1rem', background: '#fff3cd', color: '#856404', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'flex-start', gap: '0.75rem', border: '1px solid #ffeeba' }}>
          <span style={{ fontSize: '1.25rem' }}>💡</span>
          <div style={{ fontSize: '0.9rem' }}>
            <strong>טיפ:</strong> רוב המשתמשים מצרפים את פיצ'ר ה-<strong>סורק חשבוניות</strong> כדי למנוע אובדן קבלות ולהאיץ את ההקלדה.
          </div>
        </div>
      )}

      {/* Total Breakdown Modal (Shows transparent Income list + delete option when incomes exist!) */}
      {showTotalBreakdown && typeof document !== 'undefined' && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="bottom-sheet-overlay" onClick={() => setShowTotalBreakdown(false)} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }}></div>
          <div dir="rtl" className="bottom-sheet" style={{ position: 'relative', width: '92%', maxWidth: '430px', background: 'var(--bg-card)', borderRadius: '24px', padding: '1.4rem', boxShadow: '0 10px 40px rgba(0,0,0,0.2)', maxHeight: '82vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 900 }}>
                {hasIncomes && !hasExpenses ? '💰 פירוט הכנסות שנגבו' : '📊 פירוט סה״כ תנועות'}
              </h3>
              <button onClick={() => setShowTotalBreakdown(false)} style={{ background: 'none', border: 'none', fontSize: '1.5rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>×</button>
            </div>

            {incomesOnly.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginBottom: '1rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#047857' }}>
                  הכנסות מתועדות ({incomesOnly.length}):
                </div>
                {incomesOnly.map((inc: any) => (
                  <div
                    key={inc.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.7rem 0.8rem',
                      background: '#f0fdf4',
                      borderRadius: '12px',
                      border: '1px solid #bbf7d0',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a' }}>
                        {inc.supplier || inc.category || 'הכנסה'}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#475569' }}>
                        {inc.date || ''} • גבה: {inc.payerName || 'שותף'}
                        {!inc.linkedContractLedgerId && (
                          <span style={{ color: '#b45309', fontWeight: 700 }}> • רישום ידני קודם</span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                      <span dir="ltr" style={{ fontWeight: 900, color: '#059669', fontSize: '0.92rem' }}>
                        {Number(inc.amount || 0).toLocaleString()} ₪
                      </span>
                      {onDeleteIncomeInvoice && (
                        confirmDeleteIncId === inc.id ? (
                          <div style={{ display: 'flex', gap: '0.25rem' }}>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteIncomeInvoice(inc.id);
                                setConfirmDeleteIncId(null);
                              }}
                              style={{
                                border: 'none',
                                background: '#dc2626',
                                color: '#ffffff',
                                borderRadius: '7px',
                                padding: '0.22rem 0.45rem',
                                fontSize: '0.68rem',
                                fontWeight: 900,
                                cursor: 'pointer',
                              }}
                            >
                              אשר
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteIncId(null)}
                              style={{
                                border: '1px solid #cbd5e1',
                                background: '#ffffff',
                                color: '#475569',
                                borderRadius: '7px',
                                padding: '0.22rem 0.4rem',
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                              }}
                            >
                              ביטול
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteIncId(inc.id)}
                            title="מחק רישום הכנסה זה"
                            style={{
                              border: 'none',
                              background: '#fee2e2',
                              color: '#dc2626',
                              borderRadius: '8px',
                              padding: '0.25rem 0.48rem',
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            🗑️
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(!hasIncomes || hasExpenses) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {allBalancesArray
                  .filter(b => (b.isMember || b.paid > 0) && (!coPartnerIds || coPartnerIds.has(b.userId)))
                  .map((b, idx) => {
                  const memberObj = space.members?.find((m: any) => m.userId === b.userId);
                  const isInactive = memberObj && (memberObj.isActive === false || memberObj.status === 'disputed');
                  return (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.85rem 1rem', background: 'var(--bg-main)', borderRadius: '12px', border: '1px solid var(--border-light)' }}>
                    <span style={{ fontWeight: 'bold' }}>
                      {b.name} 
                      {b.userId === user?.id ? ' (שלי)' : ''}
                      {isInactive && <span style={{ fontSize: '0.75rem', color: '#ef4444', marginRight: '0.25rem' }}>(לא פעיל)</span>}
                    </span>
                    <span dir="ltr">{b.paid.toLocaleString(undefined, {maximumFractionDigits: 0})} ₪</span>
                  </div>
                );
                })}
              </div>
            )}
            <button onClick={() => setShowTotalBreakdown(false)} style={{ width: '100%', marginTop: '1.25rem', padding: '0.9rem', background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer' }}>סגור</button>
          </div>
        </div>,
        document.body
      )}

      {/* Settlement Breakdown Modal (with full Invoice-Level Balance Drivers!) */}
      {showSettlementBreakdown && typeof document !== 'undefined' && createPortal(
        (() => {
          const myBalObj = balances.find((b) => b.userId === myLookupId) || null;
          type BalanceDriver = {
            id: string;
            title: string;
            dateLabel: string;
            sortKey: string;
            totalAmount: number;
            badge: string;
            delta: number;
          };
          const balanceDrivers: BalanceDriver[] = [];

          if (myBalObj) {
            expensesOnly.forEach((inv: any) => {
              const invAmount = Number(inv.amount || 0);
              if (Math.abs(invAmount) < 0.01) return;
              let myPaid = 0;
              if (inv.payerSplits && typeof inv.payerSplits === 'object' && Object.keys(inv.payerSplits).length > 0) {
                if (!(inv.isStoreCredit && invAmount < 0)) {
                  Object.entries(inv.payerSplits).forEach(([splitUid, splitAmt]) => {
                    if (resolveSingleUserId(splitUid) === myLookupId) {
                      myPaid += Number(splitAmt) || 0;
                    }
                  });
                }
              } else {
                const matchedId = resolveUserId(inv, 'payerId', 'payerName');
                if (matchedId === myLookupId && !(inv.isStoreCredit && invAmount < 0)) {
                  myPaid = invAmount;
                }
              }

              const { participating, getShare, totalParticipatingShares } = resolveEffectiveSharesForInvoice(inv);
              const amIParticipating = participating.some((b) => b.userId === myLookupId);
              const myExpected =
                amIParticipating && totalParticipatingShares > 0
                  ? invAmount * (getShare(myBalObj) / totalParticipatingShares)
                  : 0;

              const delta = Number((myPaid - myExpected).toFixed(2));
              if (Math.abs(delta) >= 0.5) {
                const ymd = normalizeToYMD(inv.date || inv.createdAt) || '';
                const dateLabel = ymd ? ymd.split('-').reverse().join('.') : '';
                const badge =
                  inv.payerSplitMode === 'all_by_shares' && String(inv.payerName || '').includes('+')
                    ? '🏦+👤 משותף+השלמה'
                    : inv.payerSplitMode === 'custom_split' || (inv.payerSplits && Object.keys(inv.payerSplits).length > 1)
                    ? '⚖️ פיצול'
                    : myPaid > 0
                    ? '👤 שילמתי'
                    : `👤 ${String(inv.payerName || 'שותף').split(' ')[0]}`;
                balanceDrivers.push({
                  id: inv.id || `exp_${balanceDrivers.length}`,
                  title: inv.supplier || inv.category || 'הוצאה',
                  dateLabel,
                  sortKey: ymd || String(inv.createdAt || ''),
                  totalAmount: invAmount,
                  badge,
                  delta,
                });
              }
            });

            transfersOnly.forEach((tr: any) => {
              const amt = Number(tr.amount || 0);
              if (amt < 0.5) return;
              const senderId = resolveUserId(tr, 'payerId', 'payerName');
              const receiverId = resolveUserId(tr, 'targetId', 'targetName');
              let delta = 0;
              if (isSharedPoolTransfer(tr)) {
                const { participating, getShare, totalParticipatingShares } = resolveEffectiveSharesForInvoice(tr);
                const amIParticipating = participating.some((b) => b.userId === myLookupId);
                const myPoolShare =
                  amIParticipating && totalParticipatingShares > 0
                    ? amt * (getShare(myBalObj) / totalParticipatingShares)
                    : 0;
                delta += myPoolShare;
                if (receiverId === myLookupId) delta -= amt;
              } else {
                if (senderId === myLookupId) delta += amt;
                if (receiverId === myLookupId) delta -= amt;
              }
              if (Math.abs(delta) >= 0.5) {
                const ymd = normalizeToYMD(tr.date || tr.createdAt) || '';
                const dateLabel = ymd ? ymd.split('-').reverse().join('.') : '';
                balanceDrivers.push({
                  id: tr.id || `tr_${balanceDrivers.length}`,
                  title: tr.supplier || tr.category || (delta > 0 ? 'העברה שביצעתי' : 'החזר שקיבלתי'),
                  dateLabel,
                  sortKey: ymd || String(tr.createdAt || ''),
                  totalAmount: amt,
                  badge: isSharedPoolTransfer(tr)
                    ? '🏦 החזר מכסף משותף'
                    : delta > 0
                      ? '💸 העברה ממני'
                      : '💸 החזר אליי',
                  delta: Number(delta.toFixed(2)),
                });
              }
            });

            incomesOnly.forEach((inc: any) => {
              const incAmt = Number(inc.amount || 0);
              if (Math.abs(incAmt) < 0.01) return;
              const isDirectSplit =
                inc.payerId === '__shared_direct__' ||
                inc.targetId === '__shared_direct__' ||
                inc.splitDirectly === true;
              if (isDirectSplit) return;
              const { participating, getShare, totalParticipatingShares } = resolveEffectiveSharesForInvoice(inc);
              const amIParticipating = participating.some((b) => b.userId === myLookupId);
              const myIncExpected =
                amIParticipating && totalParticipatingShares > 0
                  ? incAmt * (getShare(myBalObj) / totalParticipatingShares)
                  : 0;
              let holderId = inc.targetId || inc.payerId || creatorId;
              if ((isCreatorMe && holderId === user?.id) || (space.creatorId && holderId === space.creatorId) || (space.createdBy && holderId === space.createdBy)) {
                holderId = creatorId;
              }
              const myIncHeld = holderId === myLookupId ? incAmt : 0;
              const delta = Number((myIncExpected - myIncHeld).toFixed(2));
              if (Math.abs(delta) >= 0.5) {
                const ymd = normalizeToYMD(inc.date || inc.createdAt) || '';
                const dateLabel = ymd ? ymd.split('-').reverse().join('.') : '';
                balanceDrivers.push({
                  id: inc.id || `inc_${balanceDrivers.length}`,
                  title: inc.clientName || inc.supplier || 'הכנסה',
                  dateLabel,
                  sortKey: ymd || String(inc.createdAt || ''),
                  totalAmount: incAmt,
                  badge: myIncHeld > 0 ? '💰 התקבלה אצלי' : '💰 הכנסה אצל שותף',
                  delta,
                });
              }
            });

            balanceDrivers.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
          }

          return (
            <div style={{ position: 'fixed', inset: 0, zIndex: 2147483641, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0.75rem' }}>
              <div className="bottom-sheet-overlay" onClick={() => setShowSettlementBreakdown(false)} style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,0.52)', backdropFilter: 'blur(3px)' }}></div>
              <div
                dir="rtl"
                className="bottom-sheet"
                style={{
                  position: 'relative',
                  width: '100%',
                  maxWidth: '440px',
                  maxHeight: '88dvh',
                  overflowY: 'auto',
                  background: 'var(--bg-card)',
                  borderRadius: '24px',
                  padding: '1.25rem',
                  boxShadow: '0 16px 48px rgba(15,23,42,0.24)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.9rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 900 }}>💸 התחשבנות וקיזוזים</h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <button
                      type="button"
                      onClick={() => setShowSettlementGuide(true)}
                      style={{
                        border: '1px solid #93c5fd',
                        background: '#eff6ff',
                        color: '#1d4ed8',
                        borderRadius: '999px',
                        padding: '0.28rem 0.6rem',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      ❓ שאלות ותשובות
                    </button>
                    <button onClick={() => setShowSettlementBreakdown(false)} style={{ background: '#f1f5f9', border: 'none', width: '32px', height: '32px', borderRadius: '50%', fontSize: '1.15rem', color: '#475569', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                  </div>
                </div>

                {/* Net Settlements Summary Cards */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  {settlements.length === 0 ? (
                    <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)', background: 'var(--bg-main)', borderRadius: '14px' }}>
                      <span style={{ fontSize: '1.8rem', display: 'block', marginBottom: '0.35rem' }}>⚖️</span>
                      כולם מאוזנים! אין חובות במרחב הזה.
                    </div>
                  ) : (
                    settlements.map((s: any, idx: number) => {
                      const fromName = s.from === myId ? myRealName : (unifiedBalances.get(s.from)?.name || s.from);
                      const toName = s.to === myId ? myRealName : (unifiedBalances.get(s.to)?.name || s.to);
                      const isCurrentDebtor = s.fromId === myId || s.fromId === user?.id || (isCreatorMe && s.fromId === creatorId);
                      const targetPartnerId = isCurrentDebtor ? s.toId : s.fromId;
                      const receiverBalObj = s.toId ? unifiedBalances.get(s.toId) : null;
                      const receiverSharePct =
                        receiverBalObj && typeof receiverBalObj.p === 'number' && receiverBalObj.p > 0 && receiverBalObj.p < 100
                          ? receiverBalObj.p
                          : 50;
                      const sharedPoolAmt = computeSharedPoolEquivalent(s.amount, receiverSharePct);

                      return (
                        <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', padding: '0.95rem', background: 'var(--bg-main)', borderRadius: '14px', border: '1px solid var(--border-light)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap', fontSize: '0.92rem', minWidth: 0 }}>
                              <span style={{ fontWeight: 800 }}><bdi>{fromName}</bdi></span>
                              <span style={{ color: 'var(--text-secondary)' }}>חייב/ת ל-</span>
                              <span style={{ fontWeight: 800 }}><bdi>{toName}</bdi></span>
                            </div>
                            <div
                              dir="ltr"
                              style={{
                                fontWeight: 900,
                                color: '#059669',
                                fontSize: '1.12rem',
                                whiteSpace: 'nowrap',
                                flexShrink: 0,
                              }}
                            >
                              ₪{s.amount.toLocaleString('he-IL', { maximumFractionDigits: 0 })}
                            </div>
                          </div>

                          {/* Clear 1-line comparison: Private Pocket vs Shared Business/Loan Pool */}
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.35rem',
                              padding: '0.45rem 0.65rem',
                              borderRadius: '10px',
                              background: '#eff6ff',
                              border: '1px solid #dbeafe',
                              fontSize: '0.73rem',
                              fontWeight: 700,
                              color: '#1e3a8a',
                            }}
                          >
                            <span>👤 מכיס אישי: <strong>₪{s.amount.toLocaleString('he-IL', { maximumFractionDigits: 0 })}</strong></span>
                            <span>•</span>
                            <span>🏦 מכסף משותף (הלוואה/קופה): <strong>₪{sharedPoolAmt.toLocaleString('he-IL', { maximumFractionDigits: 0 })}</strong></span>
                          </div>

                          {onTriggerTransfer && targetPartnerId && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px dashed var(--border-light)', paddingTop: '0.5rem' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowSettlementBreakdown(false);
                                  const myEffId = user?.id || 'me';
                                  const isCurrentCreditor = s.toId === myId || s.toId === user?.id || (isCreatorMe && s.toId === creatorId);
                                  const resolvedFromId = isCurrentDebtor ? myEffId : s.fromId;
                                  const resolvedToId = isCurrentCreditor ? myEffId : s.toId;
                                  const cleanAmount = Math.round(Number(s.amount || 0) * 100) / 100;
                                  onTriggerTransfer(resolvedToId, cleanAmount, resolvedFromId, receiverSharePct);
                                }}
                                style={{ background: isCurrentDebtor ? 'var(--primary)' : '#10b981', color: 'white', border: 'none', padding: '0.48rem 0.9rem', borderRadius: '10px', fontSize: '0.84rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                              >
                                <span>💸</span>
                                <span>{isCurrentDebtor ? 'בצע העברה וסגור חוב' : 'רשום קבלת החזר'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Invoice-Level Breakdown of What Created My Balance */}
                {balanceDrivers.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.2rem' }}>
                      <span style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                        📋 פירוט החשבונות שיוצרים את היתרה ({balanceDrivers.length})
                      </span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                        ללא הוצאות מאוזנות
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.4rem',
                        maxHeight: '240px',
                        overflowY: 'auto',
                        paddingLeft: '2px',
                      }}
                    >
                      {balanceDrivers.map((d) => {
                        const isPositive = d.delta > 0;
                        return (
                          <div
                            key={d.id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.5rem',
                              padding: '0.55rem 0.7rem',
                              background: '#f8fafc',
                              borderRadius: '11px',
                              border: '1px solid #e2e8f0',
                            }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, flex: 1 }}>
                              <div style={{ fontWeight: 800, fontSize: '0.83rem', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {d.title}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', fontSize: '0.7rem', color: '#64748b' }}>
                                <span style={{ background: '#ffffff', border: '1px solid #e2e8f0', padding: '1px 5px', borderRadius: '6px', fontWeight: 700, color: '#334155' }}>
                                  {d.badge}
                                </span>
                                <span dir="ltr" style={{ whiteSpace: 'nowrap' }}>
                                  סה״כ ₪{d.totalAmount.toLocaleString('he-IL', { maximumFractionDigits: 0 })}
                                </span>
                                {d.dateLabel && <span>• {d.dateLabel}</span>}
                              </div>
                            </div>
                            <div
                              dir="ltr"
                              style={{
                                fontWeight: 900,
                                fontSize: '0.88rem',
                                color: isPositive ? '#059669' : '#dc2626',
                                whiteSpace: 'nowrap',
                                flexShrink: 0,
                              }}
                            >
                              {isPositive ? '+' : '-'}₪{Math.abs(d.delta).toLocaleString('he-IL', { maximumFractionDigits: 0 })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {onTriggerTransfer && (
                  <button
                    onClick={() => { setShowSettlementBreakdown(false); onTriggerTransfer(); }}
                    style={{ width: '100%', padding: '0.88rem', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: '12px', fontWeight: 800, cursor: 'pointer', fontSize: '0.96rem', boxShadow: '0 4px 12px rgba(99,102,241,0.28)' }}>
                    💳 תשלום חדש (העברה/הכנסה)
                  </button>
                )}
              </div>
            </div>
          );
        })(),
        document.body
      )}


      {/* Cashbox Deposit/Withdrawal Modal */}
      {showDepositModal && typeof document !== 'undefined' && createPortal(
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }} onClick={() => setShowDepositModal(false)}>
          <div style={{ background: 'var(--bg-main)', padding: '2rem', borderRadius: '16px', width: '90%', maxWidth: '420px', boxShadow: '0 10px 25px rgba(0,0,0,0.2)', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            
            <div style={{ display: 'flex', background: 'var(--bg-card)', borderRadius: '8px', padding: '0.25rem', marginBottom: '1.5rem', boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.05)' }}>
              <button 
                onClick={() => setTransactionAction('deposit')} 
                style={{ flex: 1, padding: '0.5rem', borderRadius: '6px', border: 'none', background: transactionAction === 'deposit' ? 'var(--primary)' : 'transparent', color: transactionAction === 'deposit' ? 'white' : 'var(--text-secondary)', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s' }}
              >
                הפקדה לקופה
              </button>
              <button 
                onClick={() => setTransactionAction('withdraw')} 
                style={{ flex: 1, padding: '0.5rem', borderRadius: '6px', border: 'none', background: transactionAction === 'withdraw' ? '#ef4444' : 'transparent', color: transactionAction === 'withdraw' ? 'white' : 'var(--text-secondary)', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s' }}
              >
                משיכה מהקופה
              </button>
            </div>
            
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>סכום (₪)</label>
              <input type="number" value={depositAmount} onChange={e => setDepositAmount(e.target.value)} placeholder="0" style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '1.5rem', textAlign: 'center', fontWeight: 'bold' }} autoFocus />
            </div>

            {activeMembersCount > 1 ? (
              <div style={{ marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem', background: 'rgba(0,0,0,0.02)', padding: '1rem', borderRadius: '8px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>סוג פעולה</label>
                
                {transactionAction === 'deposit' ? (
                  <>
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', cursor: 'pointer' }}>
                      <input type="radio" checked={depositType === 'loan'} onChange={() => setDepositType('loan')} style={{ marginTop: '0.2rem' }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.9rem', fontWeight: 'bold' }}>השקעה בעסק (הלוואת בעלים)</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>הקופה תחזיר לך את הסכום מתוך הרווחים לפני חלוקתם. השותפים האחרים לא חייבים לך כסף מכיסם.</div>
                      </div>
                    </label>
                    
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', cursor: 'pointer' }}>
                      <input type="radio" checked={depositType === 'partner'} onChange={() => setDepositType('partner')} style={{ marginTop: '0.2rem' }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.9rem', fontWeight: 'bold' }}>תשלום עבור שותף אחר</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>אתה משלם את חלקו של שותף אחר. הוא ייכנס לחוב אישי כלפיך ועליו להחזיר לך את הכסף.</div>
                        {depositType === 'partner' && (
                          <select 
                            value={depositPartnerId} 
                            onChange={e => setDepositPartnerId(e.target.value)}
                            style={{ width: '100%', marginTop: '0.5rem', padding: '0.5rem', borderRadius: '6px', border: '1px solid var(--border-light)' }}
                          >
                            <option value="">בחר שותף חיב...</option>
                            {balances.filter(b => b.isMember && b.userId !== myId).map(b => (
                              <option key={b.userId} value={b.userId}>{b.name}</option>
                            ))}
                          </select>
                        )}
                      </div>
                    </label>
                    
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', cursor: 'pointer' }}>
                      <input type="radio" checked={depositType === 'equity'} onChange={() => setDepositType('equity')} style={{ marginTop: '0.2rem' }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.9rem', fontWeight: 'bold' }}>הזרמת הון / אקוויטי</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>הכסף נשאר בעסק ולא נוצר חוב לאף אחד (חלוקה שווה וללא פנקסנות עתידית).</div>
                      </div>
                    </label>
                  </>
                ) : (
                  <>
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', cursor: 'pointer' }}>
                      <input type="radio" checked={depositType === 'loan'} onChange={() => setDepositType('loan')} style={{ marginTop: '0.2rem' }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.9rem', fontWeight: 'bold' }}>משיכת בעלים / דיבידנד</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>הקופה תשלם לך. (מקטין את החוב של הקופה כלפיך).</div>
                      </div>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', cursor: 'pointer' }}>
                      <input type="radio" checked={depositType === 'equity'} onChange={() => setDepositType('equity')} style={{ marginTop: '0.2rem' }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.9rem', fontWeight: 'bold' }}>הוצאת אקוויטי</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>הכסף יוצא מהעסק ולא נוצר חוב לאף אחד.</div>
                      </div>
                    </label>
                  </>
                )}
              </div>
            ) : (
              <div style={{ background: 'rgba(16, 185, 129, 0.1)', padding: '1rem', borderRadius: '8px', color: '#047857', marginBottom: '1.5rem', fontSize: '0.85rem' }}>
                <strong>מצב יחיד (Solo):</strong> {transactionAction === 'deposit' ? 'הפקדה זו תגדיל את יתרת הקופה. כיוון שאין שותפים פעילים, לא יירשם שום חוב במאזן האישי.' : 'משיכה זו תקטין את יתרת הקופה. לא יירשם חוב.'}
              </div>
            )}

            <div style={{ marginBottom: '2rem' }}>
              <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>תיאור (אופציונלי)</label>
              <input type="text" value={depositDesc} onChange={e => setDepositDesc(e.target.value)} placeholder="לדוגמה: יתרת מזומן מאירוע" style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border-light)' }} />
            </div>

            <div style={{ display: 'flex', gap: '1rem' }}>
              <button onClick={() => setShowDepositModal(false)} style={{ flex: 1, padding: '0.8rem', background: 'transparent', border: '1px solid var(--border-light)', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', color: 'var(--text-secondary)' }}>ביטול</button>
              <button 
                onClick={() => {
                  const amt = parseFloat(depositAmount);
                  if (isNaN(amt) || amt <= 0) { alert('אנא הזן סכום תקין (גדול מ-0)'); return; }
                  
                  if (activeMembersCount > 1 && transactionAction === 'deposit' && depositType === 'partner' && !depositPartnerId) {
                    alert('יש לבחור שותף עבורו מתבצעת ההפקדה.');
                    return;
                  }
                  
                  let newExpense: any = {
                    id: 'cashbox_' + Date.now().toString(),
                    desc: depositDesc || (transactionAction === 'deposit' ? 'הפקדה לקופה' : 'משיכה מהקופה'),
                    amount: amt,
                    date: new Date().toISOString(),
                    isActive: true,
                    metadata: {}
                  };

                  const isSolo = activeMembersCount <= 1;

                  if (transactionAction === 'deposit') {
                    if (isSolo || depositType === 'equity') {
                      newExpense.type = 'expense'; // Force it as expense so 'transfersSent' doesn't apply
                      newExpense.category = 'cashbox_equity';
                      newExpense.payer = 'equity_injection'; 
                      newExpense.payerId = 'equity_injection';
                    } else if (depositType === 'loan') {
                      newExpense.type = 'transfer';
                      newExpense.status = 'approved';
                      newExpense.payerId = myId;
                      newExpense.targetId = TREASURY_MEMBER_ID;
                      newExpense.category = 'הלוואת בעלים / השקעה';
                    } else if (depositType === 'partner') {
                      newExpense.type = 'transfer';
                      newExpense.status = 'approved';
                      newExpense.payerId = myId;
                      newExpense.targetId = depositPartnerId;
                      newExpense.category = 'cashbox_partner';
                    }
                  } else {
                    // Withdrawal
                    if (isSolo || depositType === 'equity') {
                      newExpense.type = 'expense';
                      newExpense.category = 'cashbox_withdrawal';
                      newExpense.payer = 'equity_withdrawal';
                      newExpense.payerId = 'equity_withdrawal';
                    } else {
                      newExpense.type = 'transfer';
                      newExpense.status = 'approved';
                      newExpense.payerId = TREASURY_MEMBER_ID;
                      newExpense.targetId = myId;
                      newExpense.category = 'משיכת בעלים / החזר הלוואה';
                    }
                  }
                  
                  addInvoice(space.id, newExpense);
                  setShowDepositModal(false);
                  setDepositAmount('');
                  setDepositDesc('');
                }} 
                style={{ flex: 1, padding: '0.8rem', background: transactionAction === 'deposit' ? '#10b981' : '#ef4444', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', boxShadow: '0 4px 10px rgba(0,0,0,0.1)' }}
              >
                {transactionAction === 'deposit' ? 'הפקד לקופה' : 'משוך מהקופה'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

    
      {/* Date Range Selector Modal */}
      {showDateFilterModal && typeof document !== 'undefined' && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 100000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="bottom-sheet-overlay" onClick={() => setShowDateFilterModal(false)} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }}></div>
          <div className="bottom-sheet" style={{ position: 'relative', width: '92%', maxWidth: '440px', background: 'var(--bg-card)', borderRadius: '24px', padding: '1.5rem', boxShadow: '0 10px 40px rgba(0,0,0,0.25)', maxHeight: '90vh', overflowY: 'auto' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid var(--border-light)', paddingBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.4rem' }}>📅</span>
                <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--text-primary)' }}>בחירת טווח זמנים להוצאות ומאזנים</h3>
              </div>
              <button onClick={() => setShowDateFilterModal(false)} style={{ background: 'none', border: 'none', fontSize: '1.5rem', color: 'var(--text-secondary)', cursor: 'pointer', padding: '0.2rem' }}>×</button>
            </div>

            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 0, marginBottom: '1rem', lineHeight: '1.4' }}>
              בחירת טווח תעדכן את סה״כ ההוצאות, את טבלת חלוקת התשלומים ואת מאזני השותפים בדיוק עבור התקופה הנבחרת.
            </p>

            {/* Quick Presets Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', marginBottom: '1.25rem' }}>
              {[
                { key: 'all', label: 'כל הזמנים (הכל)', icon: '♾️' },
                { key: 'current_month', label: 'החודש הנוכחי', icon: '📍' },
                { key: 'last_month', label: 'חודש קודם', icon: '⏪' },
                { key: 'last_3_months', label: '3 חודשים אחרונים', icon: '📊' },
                { key: 'year_to_date', label: 'מתחילת השנה', icon: '📅' },
              ].map(p => {
                const isSelected = datePreset === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => {
                      setDatePreset(p.key);
                      setCustomStartDate('');
                      setCustomEndDate('');
                      setShowDateFilterModal(false);
                    }}
                    style={{
                      padding: '0.7rem 0.6rem',
                      borderRadius: '12px',
                      border: isSelected ? '2px solid var(--primary, #3b82f6)' : '1px solid var(--border-light)',
                      background: isSelected ? 'rgba(59, 130, 246, 0.08)' : 'var(--bg-main)',
                      color: isSelected ? 'var(--primary, #3b82f6)' : 'var(--text-primary)',
                      fontWeight: isSelected ? 800 : 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      justifyContent: 'center',
                      fontSize: '0.82rem',
                      transition: 'all 0.15s'
                    }}
                  >
                    <span>{p.icon}</span>
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Custom Range Section */}
            <div style={{ background: 'rgba(0,0,0,0.02)', padding: '1rem', borderRadius: '16px', border: '1px solid var(--border-light)', marginBottom: '1.25rem' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span>🎯</span>
                <span>טווח תאריכים מותאם אישית:</span>
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>מתאריך:</label>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => {
                      setCustomStartDate(e.target.value);
                      setDatePreset('custom');
                    }}
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '0.85rem', background: 'var(--bg-card)', color: 'var(--text-primary)' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>עד תאריך:</label>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => {
                      setCustomEndDate(e.target.value);
                      setDatePreset('custom');
                    }}
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '0.85rem', background: 'var(--bg-card)', color: 'var(--text-primary)' }}
                  />
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => {
                  setDatePreset('all');
                  setCustomStartDate('');
                  setCustomEndDate('');
                  setShowDateFilterModal(false);
                }}
                style={{ flex: 1, padding: '0.75rem', background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', fontSize: '0.85rem', color: 'var(--text-secondary)' }}
              >
                ✕ בטל סינון (הצג הכל)
              </button>
              <button
                type="button"
                onClick={() => setShowDateFilterModal(false)}
                style={{ flex: 1, padding: '0.75rem', background: 'var(--primary, #3b82f6)', color: 'white', border: 'none', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', fontSize: '0.85rem', boxShadow: '0 2px 6px rgba(59, 130, 246, 0.3)' }}
              >
                ✓ החל טווח
              </button>
            </div>

          </div>
        </div>,
        document.body
      )}
      {showSettlementGuide && (
        <PartnerSettlementGuideModal
          onClose={() => setShowSettlementGuide(false)}
          samplePrivateAmount={settlements[0]?.amount ? Math.round(settlements[0].amount) : 5000}
          sampleSharedAmount={
            settlements[0]?.amount
              ? Math.round(computeSharedPoolEquivalent(settlements[0].amount, 50))
              : 10000
          }
        />
      )}
</div>
  );
}



