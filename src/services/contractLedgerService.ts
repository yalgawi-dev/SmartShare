'use client';

/**
 * Headless Unified Contract Ledger Service (`spaces/{spaceId}/contractLedgers/{ledgerId}`).
 *
 * Strictly decoupled from main Partner Settlements (Rule 16) and stored in a dedicated
 * Firestore subcollection so it NEVER bloats the main Space document (1MB Firestore limit).
 */

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, uploadBlobToStorage, uploadImageToStorage } from '@/lib/firebase';
import { compressImage } from '@/utils/imageOptimizer';
import { isVideoFile, uploadAndCompressVideo } from '@/services/videoUploadService';
import { createCalendarEvent } from '@/services/calendarService';
import type {
  ContractAttachmentItem,
  ContractInvoiceClaim,
  ContractLedger,
  ContractLedgerDeletionRequest,
  ContractLedgerDirection,
  ContractLedgerMessage,
  ContractLedgerProfile,
  ContractMilestone,
  ContractPaymentMethod,
  ContractPaymentRecord,
  ContractPropertyExpense,
  ContractPropertyExpenseCategory,
} from '@/types/contractLedger';

export const PROPERTY_EXPENSE_CATEGORY_LABELS: Record<ContractPropertyExpenseCategory, string> = {
  repair: '🔧 תיקון ותחזוקה',
  insurance: '🛡️ ביטוח מבנה',
  management: '🏢 ניהול ותיווך',
  legal: '⚖️ עו״ד ורו״ח',
  equipment: '🛋️ ציוד וריהוט',
  other: '🧾 הוצאה אחרת',
};

export const TRASH_RETENTION_DAYS = 30;
const autoPurgedLedgerIds = new Set<string>();

function sanitize<T>(data: T): T {
  if (data === null || data === undefined) return data;
  if (Array.isArray(data)) {
    return data.filter((item) => item !== undefined).map((item) => sanitize(item)) as unknown as T;
  }
  if (typeof data === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(data as Record<string, any>)) {
      if (v !== undefined) out[k] = sanitize(v);
    }
    return out as T;
  }
  return data;
}

export function subscribeSpaceContractLedgers(
  spaceId: string,
  onUpdate: (ledgers: ContractLedger[]) => void
): () => void {
  if (!spaceId) {
    onUpdate([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, 'spaces', spaceId, 'contractLedgers'),
    (snap) => {
      const list: ContractLedger[] = [];
      const nowMs = Date.now();
      snap.forEach((d) => {
        const raw = d.data() as Omit<ContractLedger, 'id'>;
        const item: ContractLedger = {
          ...raw,
          id: d.id,
          attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
          milestones: Array.isArray(raw.milestones) ? raw.milestones : [],
          claims: Array.isArray(raw.claims) ? raw.claims : [],
          payments: Array.isArray(raw.payments) ? raw.payments : [],
          expenses: Array.isArray(raw.expenses) ? raw.expenses : [],
        };
        // Auto-purge expired Trash ledgers (past 30-day retention window)
        if (item.deletedAt && item.purgeAt) {
          const purgeMs = new Date(item.purgeAt).getTime();
          if (!Number.isNaN(purgeMs) && purgeMs <= nowMs) {
            if (!autoPurgedLedgerIds.has(d.id)) {
              autoPurgedLedgerIds.add(d.id);
              void deleteDoc(doc(db, 'spaces', spaceId, 'contractLedgers', d.id)).catch(() => {
                autoPurgedLedgerIds.delete(d.id);
              });
            }
            return;
          }
        }
        list.push(item);
      });
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(list);
    },
    (err) => {
      console.warn('[ContractLedgerService] subscription warning:', err);
      onUpdate([]);
    }
  );
}

export async function createContractLedger(
  spaceId: string,
  input: {
    title: string;
    counterpartyName: string;
    counterpartyPhone?: string;
    profile: ContractLedgerProfile;
    direction: ContractLedgerDirection;
    contractAmount: number;
    extrasAmount?: number;
    syncToMainFinance: boolean;
    partnerShares?: Record<string, number>;
    milestones?: ContractMilestone[];
    createdBy: string;
  }
): Promise<ContractLedger> {
  const id = `clg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const inviteCode = `cg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();

  const ledger: ContractLedger = {
    id,
    spaceId,
    title: input.title.trim(),
    counterpartyName: input.counterpartyName.trim() || input.title.trim(),
    ...(input.counterpartyPhone ? { counterpartyPhone: input.counterpartyPhone.trim() } : {}),
    profile: input.profile,
    direction: input.direction,
    contractAmount: Number(input.contractAmount) || 0,
    extrasAmount: Number(input.extrasAmount) || 0,
    syncToMainFinance: input.syncToMainFinance,
    ...(input.partnerShares && Object.keys(input.partnerShares).length > 0
      ? { partnerShares: input.partnerShares }
      : {}),
    attachments: [],
    milestones: input.milestones || [],
    claims: [],
    payments: [],
    inviteCode,
    createdBy: input.createdBy,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(doc(db, 'spaces', spaceId, 'contractLedgers', id), sanitize(ledger));
  // Register direct invite lookup record (zero Space exposure for counterparty!)
  await setDoc(
    doc(db, 'contract_invites', inviteCode),
    sanitize({ spaceId, ledgerId: id, inviteCode, createdAt: now })
  );
  return ledger;
}

/**
 * Ensures `contract_invites/{inviteCode}` exists before sharing a link (handles legacy ledgers too).
 */
export async function ensureContractInviteRecord(ledger: ContractLedger): Promise<string> {
  const code = ledger.inviteCode || `cg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  if (!ledger.inviteCode) {
    await updateContractLedger(ledger.spaceId, ledger.id, { inviteCode: code });
  }
  await setDoc(
    doc(db, 'contract_invites', code),
    sanitize({
      spaceId: ledger.spaceId,
      ledgerId: ledger.id,
      inviteCode: code,
      updatedAt: new Date().toISOString(),
    }),
    { merge: true }
  );
  return code;
}

/**
 * Resolves an isolated counterparty invite code (`/contract/[code]`) -> `{ spaceId, ledgerId }`.
 */
export async function resolveContractInviteCode(
  inviteCode: string
): Promise<{ spaceId: string; ledgerId: string } | null> {
  if (!inviteCode) return null;
  try {
    const snap = await getDoc(doc(db, 'contract_invites', inviteCode));
    if (!snap.exists()) return null;
    const d = snap.data() as any;
    if (!d?.spaceId || !d?.ledgerId) return null;
    return { spaceId: String(d.spaceId), ledgerId: String(d.ledgerId) };
  } catch (err) {
    console.warn('[ContractLedgerService] resolve invite error:', err);
    return null;
  }
}

/**
 * Subscribes to a single ContractLedger document (used by the isolated Counterparty Portal).
 */
export function subscribeSingleContractLedger(
  spaceId: string,
  ledgerId: string,
  onUpdate: (ledger: ContractLedger | null) => void
): () => void {
  if (!spaceId || !ledgerId) {
    onUpdate(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'spaces', spaceId, 'contractLedgers', ledgerId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const raw = snap.data() as Omit<ContractLedger, 'id'>;
      onUpdate({
        ...raw,
        id: snap.id,
        attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
        milestones: Array.isArray(raw.milestones) ? raw.milestones : [],
        claims: Array.isArray(raw.claims) ? raw.claims : [],
        payments: Array.isArray(raw.payments) ? raw.payments : [],
        expenses: Array.isArray(raw.expenses) ? raw.expenses : [],
      });
    },
    () => onUpdate(null)
  );
}

/**
 * Marks that the external counterparty actually opened and connected to their personal contract link.
 */
export async function markCounterpartyConnected(
  spaceId: string,
  ledgerId: string,
  connectedName: string
): Promise<void> {
  await updateContractLedger(spaceId, ledgerId, {
    counterpartyJoinedAt: new Date().toISOString(),
    counterpartyConnectedName: connectedName.trim() || undefined,
  });
}

export async function updateContractLedger(
  spaceId: string,
  ledgerId: string,
  patch: Partial<Omit<ContractLedger, 'id' | 'spaceId' | 'createdAt'>>
): Promise<void> {
  await updateDoc(
    doc(db, 'spaces', spaceId, 'contractLedgers', ledgerId),
    sanitize({
      ...patch,
      updatedAt: new Date().toISOString(),
    })
  );
}

export async function deleteContractLedger(spaceId: string, ledgerId: string): Promise<void> {
  await deleteDoc(doc(db, 'spaces', spaceId, 'contractLedgers', ledgerId));
}

export function isLedgerInTrash(ledger: ContractLedger): boolean {
  return Boolean(ledger.deletedAt);
}

export function isLedgerArchived(ledger: ContractLedger): boolean {
  return Boolean(ledger.archivedAt) && !ledger.deletedAt;
}

export function isLedgerActive(ledger: ContractLedger): boolean {
  return !ledger.deletedAt && !ledger.archivedAt;
}

export function getDaysRemainingInTrash(ledger: ContractLedger): number {
  if (!ledger.purgeAt) return TRASH_RETENTION_DAYS;
  const diffMs = new Date(ledger.purgeAt).getTime() - Date.now();
  if (Number.isNaN(diffMs)) return TRASH_RETENTION_DAYS;
  return Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
}

/**
 * Single Source of Truth: computes which active partners hold > 0% share on a ContractLedger
 * and therefore must consent before a card with real executed payments can be moved to Trash.
 */
export function computeRequiredDeletionApprovers(
  ledger: ContractLedger,
  space: any,
  currentUser: any
): Array<{ userId: string; name: string; sharePct: number }> {
  const membersMap = new Map<string, { userId: string; name: string; globalShare?: number }>();

  const creatorId = space?.creatorId || (currentUser?.id && !space?.creatorId ? currentUser.id : undefined);
  if (creatorId) {
    const creatorMember = (space?.members || []).find((m: any) => m?.userId === creatorId);
    membersMap.set(String(creatorId), {
      userId: String(creatorId),
      name:
        creatorMember?.name ||
        creatorMember?.realName ||
        (currentUser?.id === creatorId ? currentUser?.realName || currentUser?.nickname || 'אני' : space?.createdBy || 'יוצר המרחב'),
      globalShare: typeof creatorMember?.sharePercentage === 'number' ? creatorMember.sharePercentage : undefined,
    });
  }

  for (const m of space?.members || []) {
    if (!m || !m.userId || m.isActive === false || m.status === 'removed' || m.userId === 'treasury_virtual') continue;
    const uid = String(m.userId);
    if (!membersMap.has(uid)) {
      membersMap.set(uid, {
        userId: uid,
        name: m.name || m.realName || 'שותף',
        globalShare: typeof m.sharePercentage === 'number' ? m.sharePercentage : undefined,
      });
    }
  }

  if (membersMap.size === 0 && currentUser?.id) {
    membersMap.set(String(currentUser.id), {
      userId: String(currentUser.id),
      name: currentUser.realName || currentUser.nickname || 'אני',
      globalShare: 100,
    });
  }

  const allMembers = Array.from(membersMap.values());
  const customShares = ledger.partnerShares && Object.keys(ledger.partnerShares).length > 0 ? ledger.partnerShares : null;

  if (customShares) {
    return allMembers
      .map((m) => ({
        userId: m.userId,
        name: m.name,
        sharePct: Number(customShares[m.userId] ?? 0),
      }))
      .filter((m) => m.sharePct > 0);
  }

  // Fallback to Space global shares (or equal split when global shares are not configured)
  const hasExplicitGlobal = allMembers.some((m) => typeof m.globalShare === 'number' && m.globalShare > 0);
  if (hasExplicitGlobal) {
    const explicit = allMembers
      .map((m) => ({
        userId: m.userId,
        name: m.name,
        sharePct: typeof m.globalShare === 'number' ? m.globalShare : 0,
      }))
      .filter((m) => m.sharePct > 0);
    if (explicit.length > 0) return explicit;
  }

  const equalPct = allMembers.length > 0 ? Math.round((100 / allMembers.length) * 10) / 10 : 100;
  return allMembers.map((m) => ({ userId: m.userId, name: m.name, sharePct: equalPct }));
}

export async function archiveContractLedger(
  spaceId: string,
  ledgerId: string,
  actorId: string,
  actorName: string
): Promise<void> {
  await updateDoc(doc(db, 'spaces', spaceId, 'contractLedgers', ledgerId), {
    archivedAt: new Date().toISOString(),
    archivedBy: actorId,
    archivedByName: actorName,
    updatedAt: new Date().toISOString(),
  });
}

export async function unarchiveContractLedger(spaceId: string, ledgerId: string): Promise<void> {
  await updateDoc(doc(db, 'spaces', spaceId, 'contractLedgers', ledgerId), {
    archivedAt: deleteField(),
    archivedBy: deleteField(),
    archivedByName: deleteField(),
    updatedAt: new Date().toISOString(),
  });
}

export async function softDeleteContractLedger(
  spaceId: string,
  ledgerId: string,
  actorId: string,
  actorName: string
): Promise<void> {
  const now = new Date();
  const purge = new Date(now.getTime() + TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  await updateDoc(doc(db, 'spaces', spaceId, 'contractLedgers', ledgerId), {
    deletedAt: now.toISOString(),
    deletedBy: actorId,
    deletedByName: actorName,
    purgeAt: purge.toISOString(),
    deletionRequest: deleteField(),
    updatedAt: now.toISOString(),
  });
}

export async function restoreContractLedger(spaceId: string, ledgerId: string): Promise<void> {
  await updateDoc(doc(db, 'spaces', spaceId, 'contractLedgers', ledgerId), {
    deletedAt: deleteField(),
    deletedBy: deleteField(),
    deletedByName: deleteField(),
    purgeAt: deleteField(),
    deletionRequest: deleteField(),
    updatedAt: new Date().toISOString(),
  });
}

export async function permanentlyDeleteContractLedger(spaceId: string, ledgerId: string): Promise<void> {
  await deleteContractLedger(spaceId, ledgerId);
}

/**
 * Initiates a multi-partner deletion request for a ledger with real payments.
 * If the requester is the sole required approver (100% owner), immediately moves to 30-day Trash.
 */
export async function requestContractLedgerDeletion(
  spaceId: string,
  ledger: ContractLedger,
  params: {
    requestedBy: string;
    requestedByName: string;
    reason?: string;
    approversNeeded: string[];
  }
): Promise<'moved_to_trash' | 'pending_approval'> {
  const uniqueNeeded = Array.from(new Set(params.approversNeeded.filter(Boolean)));
  const agreed = uniqueNeeded.includes(params.requestedBy) ? [params.requestedBy] : [];
  const allApproved = uniqueNeeded.length === 0 || uniqueNeeded.every((uid) => agreed.includes(uid));

  if (allApproved) {
    await softDeleteContractLedger(spaceId, ledger.id, params.requestedBy, params.requestedByName);
    return 'moved_to_trash';
  }

  const req: ContractLedgerDeletionRequest = {
    requestedBy: params.requestedBy,
    requestedByName: params.requestedByName,
    requestedAt: new Date().toISOString(),
    ...(params.reason?.trim() ? { reason: params.reason.trim() } : {}),
    approversNeeded: uniqueNeeded,
    approversAgreed: agreed,
    status: 'pending',
  };

  await updateContractLedger(spaceId, ledger.id, { deletionRequest: req });
  return 'pending_approval';
}

/**
 * Partner responds to an active deletion request. Once all >0% partners approve,
 * the ledger is automatically moved to the 30-day Recycle Bin.
 */
export async function respondToContractLedgerDeletion(
  spaceId: string,
  ledger: ContractLedger,
  params: {
    responderId: string;
    responderName: string;
    decision: 'approve' | 'reject';
  }
): Promise<'moved_to_trash' | 'approved_partial' | 'rejected'> {
  const req = ledger.deletionRequest;
  if (!req || req.status !== 'pending') return 'rejected';

  if (params.decision === 'reject') {
    await updateContractLedger(spaceId, ledger.id, {
      deletionRequest: {
        ...req,
        status: 'rejected',
        rejectedBy: params.responderId,
        rejectedByName: params.responderName,
        rejectedAt: new Date().toISOString(),
      },
    });
    return 'rejected';
  }

  const nextAgreed = Array.from(new Set([...(req.approversAgreed || []), params.responderId]));
  const allApproved = (req.approversNeeded || []).every((uid) => nextAgreed.includes(uid));

  if (allApproved) {
    await softDeleteContractLedger(spaceId, ledger.id, req.requestedBy, req.requestedByName);
    return 'moved_to_trash';
  }

  await updateContractLedger(spaceId, ledger.id, {
    deletionRequest: {
      ...req,
      approversAgreed: nextAgreed,
    },
  });
  return 'approved_partial';
}

export async function cancelContractLedgerDeletionRequest(spaceId: string, ledgerId: string): Promise<void> {
  await updateDoc(doc(db, 'spaces', spaceId, 'contractLedgers', ledgerId), {
    deletionRequest: deleteField(),
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Computes financial summary for a single ContractLedger (Single Source of Truth).
 */
export function computeLedgerTotals(ledger: ContractLedger) {
  const totalContract = (Number(ledger.contractAmount) || 0) + (Number(ledger.extrasAmount) || 0);
  const totalPaid = (ledger.payments || []).reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  const totalExpenses = (ledger.expenses || []).reduce((acc, ex) => acc + (Number(ex.amount) || 0), 0);
  const expensesCount = (ledger.expenses || []).length;
  const netProfit = ledger.direction === 'income' ? totalPaid - totalExpenses : totalPaid;
  const remaining = Math.max(0, totalContract - totalPaid);
  const overBudget = totalContract > 0 && totalPaid > totalContract ? totalPaid - totalContract : 0;
  const percentPaid = totalContract > 0 ? Math.min(100, Math.round((totalPaid / totalContract) * 100)) : 0;
  const openClaimsCount = (ledger.claims || []).filter((c) => c.status !== 'paid').length;
  const openClaimsAmount = (ledger.claims || [])
    .filter((c) => c.status !== 'paid')
    .reduce((acc, c) => acc + Math.max(0, (Number(c.amount) || 0) - (Number(c.paidAmount) || 0)), 0);
  const unconfirmedPaymentsCount = (ledger.payments || []).filter((p) => !p.counterpartyConfirmedAt).length;

  return {
    totalContract,
    totalPaid,
    totalExpenses,
    expensesCount,
    netProfit,
    remaining,
    overBudget,
    percentPaid,
    openClaimsCount,
    openClaimsAmount,
    unconfirmedPaymentsCount,
  };
}

/**
 * Generates monthly or quarterly rental/installment milestones (e.g., 12 monthly rent payments).
 */
export function generatePeriodicMilestones(params: {
  installmentAmount: number;
  startDate: string; // YYYY-MM-DD
  count: number;
  stepMonths: 1 | 3;
  prefixLabel?: string;
}): ContractMilestone[] {
  const base = params.startDate && /^\d{4}-\d{2}-\d{2}$/.test(params.startDate)
    ? new Date(`${params.startDate}T12:00:00`)
    : new Date();
  const list: ContractMilestone[] = [];
  const totalAmount = params.installmentAmount * params.count;

  for (let i = 0; i < params.count; i++) {
    const dt = new Date(base.getFullYear(), base.getMonth() + i * params.stepMonths, base.getDate(), 12);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    const ymd = `${y}-${m}-${d}`;
    const monthNameHe = dt.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
    const label = params.prefixLabel
      ? `${params.prefixLabel} ${i + 1} (${monthNameHe})`
      : params.stepMonths === 3
        ? `תשלום רבעוני ${i + 1} (${monthNameHe})`
        : `שכ״ד חודש ${i + 1} (${monthNameHe})`;

    list.push({
      id: `ms_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      title: label,
      amount: params.installmentAmount,
      percent: totalAmount > 0 ? Math.round((params.installmentAmount / totalAmount) * 100) : undefined,
      dueDate: ymd,
      paidAmount: 0,
      status: 'pending',
    });
  }
  return list;
}

/**
 * Schedules day-before Calendar reminders for every milestone with a dueDate!
 */
export async function logMilestoneRemindersToCalendar(params: {
  spaceId: string;
  ledger: ContractLedger;
  actorId: string;
  actorName: string;
}): Promise<number> {
  const { spaceId, ledger, actorId, actorName } = params;
  const updatedMilestones = [...(ledger.milestones || [])];
  let loggedCount = 0;

  for (let i = 0; i < updatedMilestones.length; i++) {
    const ms = updatedMilestones[i];
    if (!ms.dueDate || ms.status === 'paid' || ms.reminderLoggedToCalendar) continue;

    // Schedule reminder 1 day before dueDate
    const dueDt = new Date(`${ms.dueDate}T12:00:00`);
    dueDt.setDate(dueDt.getDate() - 1);
    const y = dueDt.getFullYear();
    const m = String(dueDt.getMonth() + 1).padStart(2, '0');
    const d = String(dueDt.getDate()).padStart(2, '0');
    const reminderYmd = `${y}-${m}-${d}`;

    const actionVerb =
      ledger.profile === 'rental'
        ? ledger.direction === 'income'
          ? `להפקיד צ׳ק / לגבות שכ״ד מ-${ledger.counterpartyName}`
          : `לשלם שכ״ד ל-${ledger.counterpartyName}`
        : ledger.direction === 'income'
          ? `מועד גבייה מ-${ledger.counterpartyName}`
          : `מועד תשלום ל-${ledger.counterpartyName}`;

    await createCalendarEvent(spaceId, {
      title: `🔔 מחר (${ms.dueDate.split('-').reverse().join('.')}): ${actionVerb} — ${Number(ms.amount).toLocaleString('he-IL')} ₪`,
      date: reminderYmd,
      time: '09:00',
      category: 'general',
      customCategoryIcon: '🔔',
      customCategoryLabel: 'תזכורת תשלום',
      visibility: 'shared',
      childIds: 'all',
      completed: false,
      notes: `${ledger.title} • ${ms.title}`,
      createdBy: actorId,
      createdByName: actorName,
      spaceMembersOnly: true,
    });

    updatedMilestones[i] = { ...ms, reminderLoggedToCalendar: true };
    loggedCount++;
  }

  if (loggedCount > 0) {
    await updateContractLedger(spaceId, ledger.id, { milestones: updatedMilestones });
  }
  return loggedCount;
}

/**
 * Cross-Level Duplicate Check (Parent Main Finance <-> All Contract Sub-Ledgers).
 * Prevents accidentally entering the same payment both in Main Finance and in a Vendor/Rental sub-ledger!
 */
export function findCrossLedgerDuplicate(params: {
  amount: number;
  date: string; // YYYY-MM-DD
  counterpartyName: string;
  mainInvoices: any[];
  allLedgers: ContractLedger[];
  excludeLedgerId?: string;
}): { source: 'main' | 'subledger'; label: string; date: string; amount: number } | null {
  const targetAmt = Number(params.amount) || 0;
  if (targetAmt <= 0) return null;

  const targetTime = params.date ? new Date(`${params.date}T12:00:00`).getTime() : Date.now();
  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
  const normName = (params.counterpartyName || '').trim().toLowerCase();

  // 1. Check against main Partner Settlement invoices
  for (const inv of params.mainInvoices || []) {
    if (!inv || inv.status === 'rejected' || inv.isActive === false) continue;
    const invAmt = Number(inv.amount) || 0;
    if (Math.abs(invAmt - targetAmt) > 1) continue;
    const invTime = inv.date ? new Date(`${inv.date}T12:00:00`).getTime() : 0;
    if (invTime && Math.abs(invTime - targetTime) <= THREE_DAYS_MS) {
      const invSupplier = String(inv.supplier || '').toLowerCase();
      if (!normName || invSupplier.includes(normName) || normName.includes(invSupplier) || Math.abs(invTime - targetTime) <= 86400000) {
        return {
          source: 'main',
          label: `התחשבנות ראשית (${inv.supplier || inv.category || 'הוצאה'})`,
          date: inv.date || '',
          amount: invAmt,
        };
      }
    }
  }

  // 2. Check against all live (non-trashed) Contract Sub-Ledgers' payments
  for (const led of params.allLedgers || []) {
    if (led.deletedAt) continue;
    for (const p of led.payments || []) {
      const pAmt = Number(p.amount) || 0;
      if (Math.abs(pAmt - targetAmt) > 1) continue;
      const pTime = p.date ? new Date(`${p.date}T12:00:00`).getTime() : 0;
      if (pTime && Math.abs(pTime - targetTime) <= THREE_DAYS_MS) {
        return {
          source: 'subledger',
          label: `כרטיסיית "${led.title}"`,
          date: p.date || '',
          amount: pAmt,
        };
      }
    }
  }

  return null;
}

/**
 * Adds an open Invoice / Payment Claim to a ContractLedger.
 * Strictly DOES NOT roll up to main Partner Settlement until paid!
 */
export async function addContractClaim(
  spaceId: string,
  ledger: ContractLedger,
  claimInput: Omit<ContractInvoiceClaim, 'id' | 'paidAmount' | 'status' | 'createdAt'>
): Promise<ContractInvoiceClaim> {
  const claim: ContractInvoiceClaim = {
    ...claimInput,
    id: `clm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    paidAmount: 0,
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  const nextClaims = [claim, ...(ledger.claims || [])];
  await updateContractLedger(spaceId, ledger.id, { claims: nextClaims });
  return claim;
}

/**
 * Adds an attachment (Contract PDF, Move-In Video, Check photo, Utility bill) to a ContractLedger.
 */
export async function addContractAttachment(
  spaceId: string,
  ledger: ContractLedger,
  attInput: Omit<ContractAttachmentItem, 'id' | 'uploadedAt'>
): Promise<ContractAttachmentItem> {
  const att: ContractAttachmentItem = {
    ...attInput,
    id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    uploadedAt: new Date().toISOString(),
  };
  const patch: Partial<ContractLedger> = {
    attachments: [att, ...(ledger.attachments || [])],
  };
  if (att.kind === 'contract') {
    patch.contractUrl = att.url;
  } else if (att.kind === 'entry_video') {
    patch.entryVideoUrl = att.url;
    if (att.thumbnailUrl) patch.entryVideoThumbUrl = att.thumbnailUrl;
  }
  await updateContractLedger(spaceId, ledger.id, patch);
  return att;
}

/**
 * Records an actual executed payment (full or partial), updates linked claim & milestone,
 * and rolls up automatically to the Space's main Finance ledger (when syncToMainFinance === true).
 */
export async function recordContractPayment(params: {
  spaceId: string;
  ledger: ContractLedger;
  amount: number;
  date: string;
  method: ContractPaymentMethod;
  payerId: string;
  payerName: string;
  actorId: string;
  attachmentUrl?: string;
  claimId?: string;
  milestoneId?: string;
  note?: string;
  onRollupToMainFinance?: (invoicePayload: {
    amount: number;
    supplier: string;
    payerId: string;
    payerName: string;
    date: string;
    category: string;
    note: string;
    attachmentUrl?: string;
    type: 'expense' | 'income';
    isNoVat?: boolean;
    sharesSnapshot?: Record<string, number>;
    linkedContractLedgerId: string;
    linkedContractPaymentId: string;
  }) => Promise<string | void> | string | void;
}): Promise<ContractPaymentRecord> {
  const { spaceId, ledger } = params;
  const paymentId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();

  // Carry paid claim's invoice attachment forward automatically if payment doesn't attach a separate one
  const matchedClaim = params.claimId
    ? (ledger.claims || []).find((c) => c.id === params.claimId)
    : undefined;
  const effectiveAttachment = params.attachmentUrl || matchedClaim?.attachmentUrl;

  // 1. Update linked Claim (open -> partial / paid)
  const nextClaims = (ledger.claims || []).map((c) => {
    if (c.id !== params.claimId) return c;
    const nextPaid = (Number(c.paidAmount) || 0) + Number(params.amount);
    const nextStatus: ContractInvoiceClaim['status'] =
      nextPaid >= Number(c.amount) ? 'paid' : nextPaid > 0 ? 'partial' : 'open';
    return { ...c, paidAmount: nextPaid, status: nextStatus };
  });

  // 2. Update linked Milestone (pending -> partial / paid)
  const targetMilestoneId = params.milestoneId || matchedClaim?.milestoneId;
  const nextMilestones = (ledger.milestones || []).map((m) => {
    if (m.id !== targetMilestoneId) return m;
    const nextPaid = (Number(m.paidAmount) || 0) + Number(params.amount);
    const nextStatus: ContractMilestone['status'] =
      nextPaid >= Number(m.amount) ? 'paid' : nextPaid > 0 ? 'partial' : 'pending';
    return { ...m, paidAmount: nextPaid, status: nextStatus };
  });

  // 3. Roll up to Main Partner Settlement (idempotent — linked via paymentId!)
  let rolledUpInvoiceId: string | undefined = undefined;
  if (ledger.syncToMainFinance && params.onRollupToMainFinance) {
    const profileCategory =
      ledger.profile === 'rental'
        ? ledger.direction === 'income'
          ? 'שכר דירה (הכנסה)'
          : 'שכר דירה'
        : ledger.profile === 'client'
          ? 'הכנסת לקוח'
          : 'קבלנים וספקים';

    const methodLabels: Record<ContractPaymentMethod, string> = {
      transfer: 'העברה בנקאית',
      cash: 'מזומן',
      check: 'צ׳ק',
      bit: 'ביט / פייבוקס',
      credit: 'אשראי',
    };

    const noteParts = [
      matchedClaim ? `עבור: ${matchedClaim.title}` : undefined,
      `אמצעי: ${methodLabels[params.method]}`,
      params.note?.trim() || undefined,
    ].filter(Boolean);

    const resId = await params.onRollupToMainFinance({
      amount: Number(params.amount),
      supplier: `${ledger.title} (${ledger.counterpartyName})`,
      payerId: params.payerId,
      payerName: params.payerName,
      date: params.date,
      category: profileCategory,
      note: noteParts.join(' • '),
      attachmentUrl: effectiveAttachment,
      type: ledger.direction,
      isNoVat: ledger.profile === 'rental',
      ...(ledger.partnerShares && Object.keys(ledger.partnerShares).length > 0
        ? { sharesSnapshot: ledger.partnerShares }
        : {}),
      linkedContractLedgerId: ledger.id,
      linkedContractPaymentId: paymentId,
    });
    if (typeof resId === 'string' && resId) {
      rolledUpInvoiceId = resId;
    }
  }

  const payment: ContractPaymentRecord = {
    id: paymentId,
    amount: Number(params.amount),
    date: params.date,
    method: params.method,
    payerId: params.payerId,
    payerName: params.payerName,
    ...(effectiveAttachment ? { attachmentUrl: effectiveAttachment } : {}),
    ...(params.claimId ? { claimId: params.claimId } : {}),
    ...(targetMilestoneId ? { milestoneId: targetMilestoneId } : {}),
    ...(params.note?.trim() ? { note: params.note.trim() } : {}),
    ...(rolledUpInvoiceId ? { rolledUpInvoiceId } : {}),
    createdBy: params.actorId,
    createdAt: now,
  };

  await updateContractLedger(spaceId, ledger.id, {
    claims: nextClaims,
    milestones: nextMilestones,
    payments: [payment, ...(ledger.payments || [])],
  });

  return payment;
}

/**
 * Toggles / records Counterparty Receipt Confirmation (for cash/advances legal protection).
 */
export async function confirmContractPaymentByCounterparty(
  spaceId: string,
  ledger: ContractLedger,
  paymentId: string,
  confirmerName: string
): Promise<void> {
  const now = new Date().toISOString();
  const nextPayments = (ledger.payments || []).map((p) =>
    p.id === paymentId
      ? { ...p, counterpartyConfirmedAt: now, counterpartyConfirmedByName: confirmerName }
      : p
  );
  await updateContractLedger(spaceId, ledger.id, { payments: nextPayments });
}

function recomputeClaimsAndMilestones(ledger: ContractLedger, payments: ContractPaymentRecord[]) {
  const nextClaims = (ledger.claims || []).map((c) => {
    const paid = payments
      .filter((p) => p.claimId === c.id)
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
    const status: ContractInvoiceClaim['status'] =
      paid >= Number(c.amount) ? 'paid' : paid > 0 ? 'partial' : 'open';
    return { ...c, paidAmount: paid, status };
  });

  const nextMilestones = (ledger.milestones || []).map((m) => {
    const paid = payments
      .filter((p) => p.milestoneId === m.id)
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
    const status: ContractMilestone['status'] =
      paid >= Number(m.amount) ? 'paid' : paid > 0 ? 'partial' : 'pending';
    return { ...m, paidAmount: paid, status };
  });

  return { nextClaims, nextMilestones };
}

/**
 * Updates an executed payment's amount/date/note and recalculates linked claims & milestones.
 */
export async function updateContractPayment(
  spaceId: string,
  ledger: ContractLedger,
  paymentId: string,
  patch: Partial<Pick<ContractPaymentRecord, 'amount' | 'date' | 'note' | 'method'>>
): Promise<void> {
  const nextPayments = (ledger.payments || []).map((p) =>
    p.id === paymentId ? { ...p, ...patch } : p
  );
  const { nextClaims, nextMilestones } = recomputeClaimsAndMilestones(ledger, nextPayments);
  await updateContractLedger(spaceId, ledger.id, {
    payments: nextPayments,
    claims: nextClaims,
    milestones: nextMilestones,
  });
}

/**
 * Deletes an executed payment from the ledger and recalculates linked claims & milestones.
 */
export async function deleteContractPayment(
  spaceId: string,
  ledger: ContractLedger,
  paymentId: string
): Promise<void> {
  const nextPayments = (ledger.payments || []).filter((p) => p.id !== paymentId);
  const { nextClaims, nextMilestones } = recomputeClaimsAndMilestones(ledger, nextPayments);
  await updateContractLedger(spaceId, ledger.id, {
    payments: nextPayments,
    claims: nextClaims,
    milestones: nextMilestones,
  });
}

/**
 * Records a maintenance / repair / tax-deductible expense directly on a property/income ContractLedger.
 * Respects per-card `partnerShares` (or 100% payer-only override) and rolls up into Main Partner Settlement!
 */
export async function recordContractPropertyExpense(params: {
  spaceId: string;
  ledger: ContractLedger;
  title: string;
  supplier?: string;
  category: ContractPropertyExpenseCategory;
  amount: number;
  date: string;
  payerId: string;
  payerName: string;
  actorId: string;
  shareMode: 'card_shares' | 'payer_only' | 'custom';
  customShares?: Record<string, number>;
  attachmentUrl?: string;
  note?: string;
  isTaxDeductible?: boolean;
  onRollupToMainFinance?: (invoicePayload: {
    amount: number;
    supplier: string;
    payerId: string;
    payerName: string;
    date: string;
    category: string;
    note: string;
    attachmentUrl?: string;
    type: 'expense' | 'income';
    isNoVat?: boolean;
    sharesSnapshot?: Record<string, number>;
    linkedContractLedgerId: string;
    linkedContractPaymentId: string;
    linkedContractExpenseId?: string;
  }) => Promise<string | void> | string | void;
}): Promise<ContractPropertyExpense> {
  const { spaceId, ledger } = params;
  const expenseId = `cexp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();

  const effectiveShares: Record<string, number> | undefined =
    params.shareMode === 'payer_only'
      ? { [params.payerId]: 100 }
      : params.shareMode === 'custom' && params.customShares && Object.keys(params.customShares).length > 0
        ? params.customShares
        : ledger.partnerShares && Object.keys(ledger.partnerShares).length > 0
          ? ledger.partnerShares
          : undefined;

  let rolledUpInvoiceId: string | undefined = undefined;
  if (ledger.syncToMainFinance && params.onRollupToMainFinance) {
    const catLabel = PROPERTY_EXPENSE_CATEGORY_LABELS[params.category] || 'תחזוקת נכס';
    const noteParts = [
      `נכס/כרטיסייה: ${ledger.title}`,
      params.shareMode === 'payer_only' ? 'הוצאה פרטית (100% על המשלם)' : undefined,
      params.note?.trim() || undefined,
    ].filter(Boolean);

    const resId = await params.onRollupToMainFinance({
      amount: Number(params.amount),
      supplier: params.supplier?.trim()
        ? `${params.title.trim()} (${params.supplier.trim()})`
        : `${params.title.trim()} — ${ledger.title}`,
      payerId: params.payerId,
      payerName: params.payerName,
      date: params.date,
      category: catLabel.replace(/^[^\p{L}\p{N}]+\s*/u, ''),
      note: noteParts.join(' • '),
      attachmentUrl: params.attachmentUrl,
      type: 'expense',
      isNoVat: false,
      ...(effectiveShares ? { sharesSnapshot: effectiveShares } : {}),
      linkedContractLedgerId: ledger.id,
      linkedContractPaymentId: expenseId,
      linkedContractExpenseId: expenseId,
    });
    if (typeof resId === 'string' && resId) {
      rolledUpInvoiceId = resId;
    }
  }

  const expense: ContractPropertyExpense = {
    id: expenseId,
    title: params.title.trim(),
    ...(params.supplier?.trim() ? { supplier: params.supplier.trim() } : {}),
    category: params.category,
    amount: Number(params.amount),
    date: params.date,
    payerId: params.payerId,
    payerName: params.payerName,
    shareMode: params.shareMode,
    ...(effectiveShares ? { sharesSnapshot: effectiveShares } : {}),
    ...(params.attachmentUrl ? { attachmentUrl: params.attachmentUrl } : {}),
    ...(params.note?.trim() ? { note: params.note.trim() } : {}),
    isTaxDeductible: params.isTaxDeductible !== false,
    ...(rolledUpInvoiceId ? { rolledUpInvoiceId } : {}),
    createdBy: params.actorId,
    createdAt: now,
  };

  await updateContractLedger(spaceId, ledger.id, {
    expenses: [expense, ...(ledger.expenses || [])],
  });

  return expense;
}

export async function deleteContractPropertyExpense(
  spaceId: string,
  ledger: ContractLedger,
  expenseId: string
): Promise<void> {
  const nextExpenses = (ledger.expenses || []).filter((ex) => ex.id !== expenseId);
  await updateContractLedger(spaceId, ledger.id, { expenses: nextExpenses });
}

/**
 * Subscribes to the dedicated bidirectional communication & document log subcollection
 * (`spaces/{spaceId}/contractLedgers/{ledgerId}/messages`).
 */
export function subscribeContractMessages(
  spaceId: string,
  ledgerId: string,
  onUpdate: (messages: ContractLedgerMessage[]) => void
): () => void {
  if (!spaceId || !ledgerId) {
    onUpdate([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, 'spaces', spaceId, 'contractLedgers', ledgerId, 'messages'),
    (snap) => {
      const list: ContractLedgerMessage[] = [];
      snap.forEach((d) => {
        const raw = d.data() as Omit<ContractLedgerMessage, 'id'>;
        list.push({ ...raw, id: d.id });
      });
      list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
      onUpdate(list);
    },
    (err) => {
      console.warn('[ContractLedgerService] messages subscription warning:', err);
      onUpdate([]);
    }
  );
}

/**
 * Sends a timestamped message (and optional Native Blob attachment) between Owner and Counterparty.
 */
export async function sendContractMessage(
  spaceId: string,
  ledgerId: string,
  input: Omit<ContractLedgerMessage, 'id' | 'createdAt'>
): Promise<ContractLedgerMessage> {
  const id = `cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const msg: ContractLedgerMessage = {
    ...input,
    id,
    createdAt: new Date().toISOString(),
  };
  await setDoc(
    doc(db, 'spaces', spaceId, 'contractLedgers', ledgerId, 'messages', id),
    sanitize(msg)
  );
  return msg;
}

/**
 * Updates the handling status of an issue report message (`open` -> `in_progress` -> `resolved`).
 */
export async function updateContractMessageStatus(
  spaceId: string,
  ledgerId: string,
  messageId: string,
  issueStatus: 'open' | 'in_progress' | 'resolved'
): Promise<void> {
  await updateDoc(
    doc(db, 'spaces', spaceId, 'contractLedgers', ledgerId, 'messages', messageId),
    { issueStatus }
  );
}

/**
 * Schedules a Space Calendar reminder 60 days before `ledger.leaseEndDate` (DRY reuse of `createCalendarEvent`).
 */
export async function logLeaseEndReminderToCalendar(params: {
  spaceId: string;
  ledger: ContractLedger;
  leaseEndDate: string;
  actorId: string;
  actorName: string;
}): Promise<string> {
  const { spaceId, ledger, leaseEndDate, actorId, actorName } = params;
  const endDt = new Date(`${leaseEndDate}T12:00:00`);
  const remDt = new Date(endDt.getTime() - 60 * 24 * 60 * 60 * 1000);
  const today = new Date();
  const effectiveDt = remDt.getTime() < today.getTime() ? today : remDt;

  const y = effectiveDt.getFullYear();
  const m = String(effectiveDt.getMonth() + 1).padStart(2, '0');
  const d = String(effectiveDt.getDate()).padStart(2, '0');
  const reminderYmd = `${y}-${m}-${d}`;

  await createCalendarEvent(spaceId, {
    title: `🔔 חידוש / סיום חוזה בעוד 60 יום — ${ledger.title} (${ledger.counterpartyName})`,
    date: reminderYmd,
    time: '09:00',
    category: 'general',
    customCategoryIcon: '📄',
    customCategoryLabel: 'סיום חוזה שכירות',
    visibility: 'shared',
    childIds: 'all',
    completed: false,
    notes: `תאריך סיום חוזה: ${leaseEndDate.split('-').reverse().join('.')} • בדוק מימוש אופציה / חידוש חוזה וביטחונות.`,
    createdBy: actorId,
    createdByName: actorName,
    spaceMembersOnly: true,
  });

  await updateContractLedger(spaceId, ledger.id, {
    leaseEndDate,
    leaseEndReminderLogged: true,
  });

  return reminderYmd;
}

/**
 * DRY Single Source of Truth helper: uploads a binary File/Blob (Video via Cloud FFmpeg,
 * Image via WebP optimizer, or raw PDF/Document via native Blob upload — Zero Base64)
 * and attaches it to a ContractLedger's `הסכם/וידאו` tab.
 */
export async function uploadAndAttachFileToContractLedger(params: {
  spaceId: string;
  ledger: ContractLedger;
  file: File;
  kind: 'contract' | 'entry_video' | 'check';
  uploadedBy: string;
  uploadedByName: string;
  onStage?: (stage: string) => void;
  onProgress?: (pct: number) => void;
}): Promise<ContractAttachmentItem> {
  const { spaceId, ledger, file, kind, uploadedBy, uploadedByName, onStage, onProgress } = params;
  const folderPrefix = `vault/${spaceId}/contracts/${ledger.id}`;

  let url = '';
  let thumbnailUrl: string | undefined;
  let fileSize = file.size;

  if (isVideoFile(file)) {
    const vid = await uploadAndCompressVideo(file, {
      targetFolder: 'vault',
      spaceId,
      fileName: file.name,
      onStage,
      onProgress,
    });
    url = vid.url;
    thumbnailUrl = vid.thumbnailUrl;
    fileSize = vid.compressedBytes;
  } else if (file.type.startsWith('image/')) {
    onStage?.('☁️ מכווץ ומעלה תמונה לענן...');
    onProgress?.(45);
    const webp = await compressImage(file, 1600, 1600, 0.84);
    url = await uploadImageToStorage(webp, `${folderPrefix}/${Date.now()}.webp`, (p) => onProgress?.(p));
    thumbnailUrl = url;
    fileSize = Math.round((webp.length * 3) / 4);
  } else {
    onStage?.('☁️ מעלה קובץ לענן...');
    const ext = file.name.split('.').pop()?.toLowerCase() || 'pdf';
    url = await uploadBlobToStorage(file, `${folderPrefix}/${Date.now()}.${ext}`, (p) => onProgress?.(p), file.name);
  }

  const existingKindCount = (ledger.attachments || []).filter((a) => a.kind === kind).length;
  const idxNum = existingKindCount + 1;
  const cleanBase = file.name.replace(/\.[^/.]+$/, '').trim();
  const title =
    kind === 'contract'
      ? idxNum === 1
        ? `הסכם חתום${cleanBase ? ` (${cleanBase})` : ''}`
        : `נספח / הסכם #${idxNum}${cleanBase ? ` (${cleanBase})` : ''}`
      : kind === 'entry_video'
        ? `סרטון מצב הנכס #${idxNum}${cleanBase ? ` (${cleanBase})` : ''}`
        : `צ׳ק / מסמך #${idxNum}${cleanBase ? ` (${cleanBase})` : ''}`;

  return addContractAttachment(spaceId, ledger, {
    kind,
    title,
    url,
    thumbnailUrl,
    mimeType: file.type,
    fileSize,
    uploadedBy,
    uploadedByName,
  });
}
