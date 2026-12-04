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
  ContractLedgerDirection,
  ContractLedgerProfile,
  ContractMilestone,
  ContractPaymentMethod,
  ContractPaymentRecord,
} from '@/types/contractLedger';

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
      snap.forEach((d) => {
        const raw = d.data() as Omit<ContractLedger, 'id'>;
        list.push({
          ...raw,
          id: d.id,
          attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
          milestones: Array.isArray(raw.milestones) ? raw.milestones : [],
          claims: Array.isArray(raw.claims) ? raw.claims : [],
          payments: Array.isArray(raw.payments) ? raw.payments : [],
        });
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

/**
 * Computes financial summary for a single ContractLedger (Single Source of Truth).
 */
export function computeLedgerTotals(ledger: ContractLedger) {
  const totalContract = (Number(ledger.contractAmount) || 0) + (Number(ledger.extrasAmount) || 0);
  const totalPaid = (ledger.payments || []).reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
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

  // 2. Check against all Contract Sub-Ledgers' payments
  for (const led of params.allLedgers || []) {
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
