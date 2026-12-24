'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { uploadBlobToStorage, uploadImageToStorage } from '@/lib/firebase';
import { compressImage } from '@/utils/imageOptimizer';
import { authedFetch } from '@/utils/authedFetch';
import { isVideoFile, uploadAndCompressVideo } from '@/services/videoUploadService';
import UniversalViewerModal from '@/components/common/ViewerEngine/UniversalViewerModal';
import {
  addContractAttachment,
  addContractClaim,
  cancelContractLedgerDeletionRequest,
  computeLedgerTotals,
  deleteContractPayment,
  deleteContractPropertyExpense,
  ensureContractInviteRecord,
  findCrossLedgerDuplicate,
  logMilestoneRemindersToCalendar,
  PROPERTY_EXPENSE_CATEGORY_LABELS,
  recordContractPayment,
  respondToContractLedgerDeletion,
  subscribeContractMessages,
  unarchiveContractLedger,
  updateContractLedger,
  updateContractPayment,
} from '@/services/contractLedgerService';
import {
  CONTRACT_DOCUMENT_ACCEPT,
  type ContractLedger,
  type ContractMilestone,
  type ContractPaymentMethod,
  type UtilityBillType,
} from '@/types/contractLedger';
import {
  buildEqualSharesMap,
  ContractPartnerSharesEditor,
  extractSpaceShareMembers,
} from './ContractPartnerSharesEditor';
import { ContractDeleteModal } from './ContractDeleteModal';
import { ContractPropertyExpenseForm } from './ContractPropertyExpenseForm';
import { CounterpartyProfileCard } from './CounterpartyProfileCard';
import { ContractMessagesPanel } from './ContractMessagesPanel';
import { useHardwareBack } from '@/hooks/useHardwareBack';

interface ContractLedgerDetailModalProps {
  space: any;
  ledger: ContractLedger;
  allLedgers: ContractLedger[];
  currentUser: any;
  onRollupToMainFinance: (payload: {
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
  onSyncContractInvoice?: (paymentId: string, patch: { amount?: number; date?: string; note?: string }) => void;
  onSyncContractLedgerShares?: (ledgerId: string, partnerShares?: Record<string, number>) => void;
  onDeleteContractInvoices?: (filter: { paymentId?: string; expenseId?: string; ledgerId?: string }) => void;
  onOpenPartnersModal?: () => void;
  initialTab?: 'payments' | 'milestones' | 'docs' | 'utilities' | 'messages';
  onClose: () => void;
}

const METHOD_LABELS: Record<ContractPaymentMethod, string> = {
  transfer: '🏦 העברה בנקאית',
  cash: '💵 מזומן',
  check: '🧾 צ׳ק',
  bit: '📱 ביט / פייבוקס',
  credit: '💳 אשראי',
};

const UTILITY_LABELS: Record<UtilityBillType, string> = {
  arnona: '🏛️ ארנונה',
  electricity: '⚡ חשמל',
  water: '💧 מים',
  vaad: '🏢 ועד בית',
  gas: '🔥 גז',
  other: '📄 אחר',
};

export const ContractLedgerDetailModal: React.FC<ContractLedgerDetailModalProps> = ({
  space,
  ledger,
  allLedgers,
  currentUser,
  onRollupToMainFinance,
  onSyncContractInvoice,
  onSyncContractLedgerShares,
  onDeleteContractInvoices,
  onOpenPartnersModal,
  initialTab,
  onClose,
}) => {
  const [innerTab, setInnerTab] = useState<'payments' | 'milestones' | 'docs' | 'utilities' | 'messages'>(initialTab || 'payments');
  const [messagesCount, setMessagesCount] = useState(0);
  const [viewerDoc, setViewerDoc] = useState<{ url: string; title: string; type?: string; thumbnailUrl?: string } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!space?.id || !ledger?.id) return;
    return subscribeContractMessages(space.id, ledger.id, (list) => setMessagesCount(list.length));
  }, [space?.id, ledger?.id]);

  const spaceShareMembers = useMemo(
    () => extractSpaceShareMembers(space, currentUser),
    [space, currentUser]
  );
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [respondingDel, setRespondingDel] = useState(false);
  const [showAddPropertyExpense, setShowAddPropertyExpense] = useState(false);
  const [paymentsSubFilter, setPaymentsSubFilter] = useState<'all' | 'income' | 'expenses'>('all');
  const [confirmDeleteExpId, setConfirmDeleteExpId] = useState<string | null>(null);

  // Per-Card Partner Ownership Shares Editor (retroactive & live-synced to Parent Settlement!)
  const [showSharesPanel, setShowSharesPanel] = useState(false);
  useHardwareBack(showSharesPanel, () => setShowSharesPanel(false), 'contract-shares-sheet');
  const [useCustomShares, setUseCustomShares] = useState(
    Boolean(ledger.partnerShares && Object.keys(ledger.partnerShares).length > 0)
  );
  const [draftShares, setDraftShares] = useState<Record<string, number>>(() =>
    ledger.partnerShares && Object.keys(ledger.partnerShares).length > 0
      ? { ...ledger.partnerShares }
      : buildEqualSharesMap(extractSpaceShareMembers(space, currentUser))
  );
  const [sharesSaveStatus, setSharesSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  // Snapshot of exact shares BEFORE the user started editing so 1-Tap Undo ALWAYS restores the previous state!
  const [previousSharesSnapshot, setPreviousSharesSnapshot] = useState<{
    hadCustom: boolean;
    shares: Record<string, number>;
  } | null>(null);
  const sharesAutoSaveTimerRef = useRef<number | null>(null);

  const persistSharesNow = async (nextCustom: boolean, nextSharesMap: Record<string, number>) => {
    if (nextCustom) {
      const sumPct = Object.values(nextSharesMap).reduce((s, v) => s + (Number(v) || 0), 0);
      if (Math.abs(sumPct - 100) > 0.2) return;
    }
    setSharesSaveStatus('saving');
    try {
      const payload = nextCustom ? nextSharesMap : undefined;
      await updateContractLedger(space.id, ledger.id, {
        partnerShares: payload || {},
      });
      onSyncContractLedgerShares?.(ledger.id, payload);
      setSharesSaveStatus('saved');
    } catch (err) {
      console.error('Auto-save shares failed:', err);
      setSharesSaveStatus('error');
    }
  };

  const handleOpenSharesPanel = () => {
    setShowSharesPanel((prev) => {
      const next = !prev;
      if (next) {
        const hadCustom = Boolean(ledger.partnerShares && Object.keys(ledger.partnerShares).length > 0);
        const currentMap = hadCustom
          ? { ...ledger.partnerShares }
          : buildEqualSharesMap(spaceShareMembers);
        setPreviousSharesSnapshot({ hadCustom, shares: { ...currentMap } });
        setUseCustomShares(hadCustom);
        setDraftShares(currentMap);
        setSharesSaveStatus('idle');
      }
      return next;
    });
  };

  const handleInstantSharesChange = (nextMap: Record<string, number>) => {
    setUseCustomShares(true);
    setDraftShares(nextMap);
    if (sharesAutoSaveTimerRef.current) window.clearTimeout(sharesAutoSaveTimerRef.current);
    const sumPct = Object.values(nextMap).reduce((s, v) => s + (Number(v) || 0), 0);
    if (Math.abs(sumPct - 100) <= 0.2) {
      setSharesSaveStatus('saving');
      sharesAutoSaveTimerRef.current = window.setTimeout(() => {
        void persistSharesNow(true, nextMap);
      }, 320);
    } else {
      setSharesSaveStatus('idle');
    }
  };

  const handleResetSharesToDefault = () => {
    if (sharesAutoSaveTimerRef.current) window.clearTimeout(sharesAutoSaveTimerRef.current);
    setUseCustomShares(false);
    setDraftShares(buildEqualSharesMap(spaceShareMembers));
    void persistSharesNow(false, {});
  };

  const handleUndoShares = () => {
    if (!previousSharesSnapshot) return;
    if (sharesAutoSaveTimerRef.current) window.clearTimeout(sharesAutoSaveTimerRef.current);
    setUseCustomShares(previousSharesSnapshot.hadCustom);
    setDraftShares({ ...previousSharesSnapshot.shares });
    void persistSharesNow(previousSharesSnapshot.hadCustom, previousSharesSnapshot.shares);
  };

  // Add Claim (Invoice Request — NEVER rolls up until paid!)
  const [showAddClaim, setShowAddClaim] = useState(false);
  const [claimTitle, setClaimTitle] = useState('');
  const [claimAmount, setClaimAmount] = useState('');
  const [claimDate, setClaimDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [claimFile, setClaimFile] = useState<File | null>(null);
  const [savingClaim, setSavingClaim] = useState(false);

  // Record Actual Payment (rolls up to Main Finance + Calendar!)
  const [showAddPayment, setShowAddPayment] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState<ContractPaymentMethod>('transfer');
  const [payPayerId, setPayPayerId] = useState<string>(currentUser?.id || 'me');
  const [payNote, setPayNote] = useState('');
  const [payClaimId, setPayClaimId] = useState<string | undefined>(undefined);
  const [payMilestoneId, setPayMilestoneId] = useState<string | undefined>(undefined);
  const [payFile, setPayFile] = useState<File | null>(null);
  const [savingPay, setSavingPay] = useState(false);
  const [isScanningCheckOcr, setIsScanningCheckOcr] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const payOcrInputRef = useRef<HTMLInputElement>(null);
  const payDirectInputRef = useRef<HTMLInputElement>(null);

  // Add Milestone
  const [showAddMilestone, setShowAddMilestone] = useState(false);
  const [showAllMilestones, setShowAllMilestones] = useState(false);
  const [msTitle, setMsTitle] = useState('');
  const [msAmount, setMsAmount] = useState('');
  const [msDueDate, setMsDueDate] = useState('');

  // Upload states (Docs / Video / Utility)
  const [uploadStage, setUploadStage] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [utilityType, setUtilityType] = useState<UtilityBillType>('arnona');
  const [utilityPeriod, setUtilityPeriod] = useState('');
  const [utilityAmount, setUtilityAmount] = useState('');

  const contractInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const checkInputRef = useRef<HTMLInputElement>(null);
  const utilityInputRef = useRef<HTMLInputElement>(null);

  const totals = useMemo(() => computeLedgerTotals(ledger), [ledger]);
  const actorName = currentUser?.realName || currentUser?.nickname || 'שותף';

  const activeMembers = useMemo(() => {
    const raw = (space?.members || []).filter(
      (m: any) => m && m.userId && m.isActive !== false && m.status !== 'removed'
    );
    if (raw.length === 0 && currentUser?.id) {
      return [{ userId: currentUser.id, name: actorName }];
    }
    return raw.map((m: any) => ({
      userId: String(m.userId),
      name: m.name || m.realName || 'שותף',
    }));
  }, [space?.members, currentUser?.id, actorName]);

  // Live Cross-Ledger Duplicate Warning (Parent Main Finance <-> All Sub-Ledgers!)
  const duplicateHit = useMemo(() => {
    const amt = Number(payAmount);
    if (!showAddPayment || !amt || amt <= 0) return null;
    return findCrossLedgerDuplicate({
      amount: amt,
      date: payDate,
      counterpartyName: ledger.counterpartyName,
      mainInvoices: space?.invoices || [],
      allLedgers,
    });
  }, [showAddPayment, payAmount, payDate, ledger.counterpartyName, space?.invoices, allLedgers]);

  if (typeof document === 'undefined') return null;

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((cur) => (cur === msg ? null : cur)), 3500);
  };

  const buildCounterpartyUrl = (code: string) => {
    const origin =
      typeof window !== 'undefined'
        ? window.location.origin
        : 'https://smart-share-tvwn-delta.vercel.app';
    return `${origin}/contract/${encodeURIComponent(code)}`;
  };

  const handleCopyCounterpartyInvite = async () => {
    const code = await ensureContractInviteRecord(ledger);
    const url = buildCounterpartyUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2500);
      flash('📋 קישור הכרטיסייה האישית הועתק! שלח אותו לצד השני.');
    } catch {
      window.prompt('העתק קישור אישי לצד השני:', url);
    }
  };

  const handleWhatsAppCounterpartyInvite = async () => {
    const code = await ensureContractInviteRecord(ledger);
    const url = buildCounterpartyUrl(code);
    const cleanPhone = (ledger.counterpartyPhone || '').replace(/[^\d]/g, '');
    const waPhone = cleanPhone.startsWith('0') ? `972${cleanPhone.slice(1)}` : cleanPhone;
    const msg = `היי ${ledger.counterpartyName}! פתחתי לנו כרטיסיית מעקב מסודרת עבור "${ledger.title}" באפליקציית MySpace (הסכם, תשלומים, אישורים ומסמכים).\nלחץ/י כאן לכניסה ישירה לכרטיסייה שלך:\n${url}`;
    const base = waPhone ? `https://wa.me/${waPhone}` : 'https://wa.me/';
    window.open(`${base}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleScanCheckWithOcr = async (file: File | undefined) => {
    if (!file) return;
    setPayFile(file);
    setIsScanningCheckOcr(true);
    try {
      const compressed = await compressImage(file, 1400, 1400, 0.85);
      const res = await authedFetch('/api/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: compressed }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.amount && Number(data.amount) > 0) {
          setPayAmount(String(data.amount));
        }
        if (data?.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
          setPayDate(data.date);
        }
        const extractedNum = data?.invoiceNumber || data?.checkNumber;
        if (extractedNum) {
          setPayNote((prev) =>
            prev ? `${prev} • מס׳ צ׳ק/אסמכתא: ${extractedNum}` : `מס׳ צ׳ק/אסמכתא: ${extractedNum}`
          );
        }
        flash('🤖 סריקת הצ׳ק הושלמה! הסכום והפרטים מולאו אוטומטית והצילום צורף.');
      } else {
        flash('📷 הצילום צורף (לא ניתן היה לחלץ פרטים אוטומטית — השלם ידנית).');
      }
    } catch {
      flash('📷 הצילום צורף (השלם את הפרטים ידנית).');
    } finally {
      setIsScanningCheckOcr(false);
    }
  };

  const uploadBinaryAttachment = async (file: File, folderPrefix: string): Promise<{ url: string; thumbnailUrl?: string; size: number }> => {
    if (isVideoFile(file)) {
      const vid = await uploadAndCompressVideo(file, {
        targetFolder: 'vault',
        spaceId: space.id,
        fileName: file.name,
        onStage: (s) => setUploadStage(s),
        onProgress: (p) => setUploadPercent(p),
      });
      return { url: vid.url, thumbnailUrl: vid.thumbnailUrl, size: vid.compressedBytes };
    }
    if (file.type.startsWith('image/')) {
      setUploadStage('☁️ מכווץ ומעלה תמונה לענן...');
      setUploadPercent(45);
      const webp = await compressImage(file, 1600, 1600, 0.84);
      const url = await uploadImageToStorage(webp, `${folderPrefix}/${Date.now()}.webp`, (p) => setUploadPercent(p));
      return { url, thumbnailUrl: url, size: Math.round((webp.length * 3) / 4) };
    }
    setUploadStage('☁️ מעלה קובץ לענן...');
    const ext = file.name.split('.').pop()?.toLowerCase() || 'pdf';
    const url = await uploadBlobToStorage(file, `${folderPrefix}/${Date.now()}.${ext}`, (p) => setUploadPercent(p), file.name);
    return { url, size: file.size };
  };

  const handleSaveClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimTitle.trim() || !(Number(claimAmount) > 0)) return;
    setSavingClaim(true);
    try {
      let attachmentUrl: string | undefined = undefined;
      if (claimFile) {
        const up = await uploadBinaryAttachment(claimFile, `vault/${space.id}/contracts/${ledger.id}`);
        attachmentUrl = up.url;
      }
      await addContractClaim(space.id, ledger, {
        title: claimTitle.trim(),
        amount: Number(claimAmount),
        date: claimDate,
        ...(attachmentUrl ? { attachmentUrl } : {}),
        submittedBy: currentUser?.id || 'me',
        submittedByName: actorName,
      });
      setClaimTitle('');
      setClaimAmount('');
      setClaimFile(null);
      setShowAddClaim(false);
      flash('⏳ דרישת התשלום נשמרה כפתוחה (לא נכנסה לראשי עד לתשלום בפועל)');
    } finally {
      setSavingClaim(false);
      setUploadStage(null);
      setUploadPercent(0);
    }
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(payAmount);
    if (!(amt > 0)) return;
    if (duplicateHit) {
      const ok = window.confirm(
        `⚠️ אזהרת כפילות!\nנמצאה תנועה דומה בסך ${duplicateHit.amount.toLocaleString('he-IL')} ₪ (${duplicateHit.label}, תאריך ${duplicateHit.date}).\nלהמשיך ולרשום בכל זאת?`
      );
      if (!ok) return;
    }

    setSavingPay(true);
    try {
      let attachmentUrl: string | undefined = undefined;
      if (payFile) {
        const up = await uploadBinaryAttachment(payFile, `vault/${space.id}/contracts/${ledger.id}`);
        attachmentUrl = up.url;
      }
      const isDirectSplit = payPayerId === '__shared_direct__';
      const chosenPayer = !isDirectSplit ? activeMembers.find((m: any) => m.userId === payPayerId) : undefined;
      await recordContractPayment({
        spaceId: space.id,
        ledger,
        amount: amt,
        date: payDate,
        method: payMethod,
        payerId: isDirectSplit ? '__shared_direct__' : (chosenPayer?.userId || currentUser?.id || 'me'),
        payerName: isDirectSplit ? 'חולק ישירות בין השותפים' : (chosenPayer?.name || actorName),
        actorId: currentUser?.id || 'me',
        attachmentUrl,
        claimId: payClaimId,
        milestoneId: payMilestoneId,
        note: payNote,
        onRollupToMainFinance,
      });
      setPayAmount('');
      setPayNote('');
      setPayFile(null);
      setPayClaimId(undefined);
      setPayMilestoneId(undefined);
      setShowAddPayment(false);
      flash(
        ledger.syncToMainFinance
          ? '✅ התשלום תועד, ירד מהיתרה וגולגל אוטומטית להתחשבנות הראשית וליומן!'
          : '✅ התשלום תועד וירד מהיתרה!'
      );
    } finally {
      setSavingPay(false);
      setUploadStage(null);
      setUploadPercent(0);
    }
  };

  const handleQuickPayClaim = (claimId: string, remainingAmt: number, title: string) => {
    setPayClaimId(claimId);
    setPayMilestoneId(undefined);
    setPayAmount(String(remainingAmt));
    setPayNote(`תשלום עבור: ${title}`);
    setShowAddClaim(false);
    setShowAddPayment(true);
  };

  const handleQuickPayMilestone = (ms: ContractMilestone) => {
    const rem = Math.max(0, Number(ms.amount) - (Number(ms.paidAmount) || 0));
    setPayMilestoneId(ms.id);
    setPayClaimId(undefined);
    setPayAmount(String(rem || ms.amount));
    setPayNote(`שלב: ${ms.title}`);
    setInnerTab('payments');
    setShowAddPayment(true);
  };

  const handleAddMilestoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msTitle.trim() || !(Number(msAmount) > 0)) return;
    const nextMs: ContractMilestone = {
      id: `ms_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      title: msTitle.trim(),
      amount: Number(msAmount),
      dueDate: msDueDate || undefined,
      paidAmount: 0,
      status: 'pending',
    };
    await updateContractLedger(space.id, ledger.id, {
      milestones: [...(ledger.milestones || []), nextMs],
    });
    setMsTitle('');
    setMsAmount('');
    setMsDueDate('');
    setShowAddMilestone(false);
    flash('🏁 שלב התשלום נוסף בהצלחה!');
  };

  const handleSyncReminders = async () => {
    const count = await logMilestoneRemindersToCalendar({
      spaceId: space.id,
      ledger,
      actorId: currentUser?.id || 'me',
      actorName,
    });
    if (count > 0) {
      flash(`🔔 נוספו ${count} תזכורות (יום לפני כל מועד תשלום) ליומן המרחב!`);
    } else {
      flash('ℹ️ לכל השלבים עם תאריך כבר קיימת תזכורת ביומן (או שכולם שולמו).');
    }
  };

  const handleDirectUploadMany = async (
    fileList: FileList | null,
    kind: 'contract' | 'entry_video' | 'check' | 'utility'
  ) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    try {
      let currentLedger = ledger;
      const existingKindCount = (ledger.attachments || []).filter((a) => a.kind === kind).length;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const idxNum = existingKindCount + i + 1;
        if (files.length > 1) {
          setUploadStage(`☁️ מעלה קובץ ${i + 1} מתוך ${files.length}...`);
        }
        const up = await uploadBinaryAttachment(file, `vault/${space.id}/contracts/${ledger.id}`);
        const cleanBase = file.name.replace(/\.[^/.]+$/, '').trim();
        const defaultTitle =
          kind === 'contract'
            ? idxNum === 1 ? 'הסכם חתום' : `נספח / הסכם #${idxNum}${cleanBase ? ` (${cleanBase})` : ''}`
            : kind === 'entry_video'
              ? `סרטון מצב הנכס #${idxNum}${cleanBase ? ` (${cleanBase})` : ''}`
              : kind === 'check'
                ? `צ׳ק / מסמך #${idxNum}${cleanBase ? ` (${cleanBase})` : ''}`
                : `${UTILITY_LABELS[utilityType]}${utilityPeriod ? ` — ${utilityPeriod}` : ''}`;

        const createdAtt = await addContractAttachment(space.id, currentLedger, {
          kind,
          title: defaultTitle,
          url: up.url,
          thumbnailUrl: up.thumbnailUrl,
          mimeType: file.type,
          fileSize: up.size,
          ...(kind === 'utility' ? { utilityType, periodLabel: utilityPeriod || undefined, amount: Number(utilityAmount) || undefined } : {}),
          uploadedBy: currentUser?.id || 'me',
          uploadedByName: actorName,
        });
        currentLedger = {
          ...currentLedger,
          attachments: [createdAtt, ...(currentLedger.attachments || [])],
        };
      }

      if (kind === 'utility') {
        setUtilityPeriod('');
        setUtilityAmount('');
      }
      flash(
        files.length > 1
          ? `✅ הועלו ${files.length} קבצים בהצלחה לענן!`
          : `✅ הקובץ נשמר בהצלחה בענן!`
      );
    } catch (err: any) {
      alert(err?.message || 'שגיאה בהעלאת הקובץ');
    } finally {
      setTimeout(() => {
        setUploadStage(null);
        setUploadPercent(0);
      }, 900);
    }
  };

  const handleDeleteAttachment = async (attId: string, title: string) => {
    if (!window.confirm(`למחוק את "${title}"?`)) return;
    const nextAttachments = (ledger.attachments || []).filter((a) => a.id !== attId);
    const nextContract = nextAttachments.find((a) => a.kind === 'contract');
    const nextVideo = nextAttachments.find((a) => a.kind === 'entry_video');
    await updateContractLedger(space.id, ledger.id, {
      attachments: nextAttachments,
      contractUrl: nextContract?.url || '',
      entryVideoUrl: nextVideo?.url || '',
      entryVideoThumbUrl: nextVideo?.thumbnailUrl || '',
    });
    flash('🗑️ הקובץ הוסר.');
  };

  const handleEditExtras = async () => {
    const val = window.prompt(
      'הזן סכום תוספות / חריגים מאושרים (₪) מעבר להסכם המקורי:',
      String(ledger.extrasAmount || 0)
    );
    if (val === null) return;
    const num = Number(val);
    if (Number.isNaN(num) || num < 0) return;
    await updateContractLedger(space.id, ledger.id, { extrasAmount: num });
    flash('✅ סכום החריגים עודכן.');
  };

  const regularAttachments = (ledger.attachments || []).filter((a) => a.kind !== 'utility');
  const utilityAttachments = (ledger.attachments || []).filter((a) => a.kind === 'utility');

  return createPortal(
    <>
      <style>{`[data-assistant-drawer="true"] { display: none !important; }`}</style>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 999998,
          background: 'rgba(15, 23, 42, 0.62)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          padding: '0.5rem',
        }}
        onClick={onClose}
      >
        <div
          dir="rtl"
          onClick={(e) => {
            e.stopPropagation();
            if (showHeaderMenu) setShowHeaderMenu(false);
          }}
          style={{
            width: '100%',
            maxWidth: '560px',
            maxHeight: '94dvh',
            background: '#ffffff',
            borderRadius: '22px',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 24px 60px rgba(15, 23, 42, 0.36)',
          }}
        >
          {/* Clean Apple Top Header & Financial Balance Summary */}
          <div
            style={{
              padding: '0.78rem 0.95rem',
              background:
                ledger.direction === 'income'
                  ? 'linear-gradient(135deg, #ecfdf5 0%, #f8fafc 100%)'
                  : 'linear-gradient(135deg, #eef2ff 0%, #f8fafc 100%)',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>
                {ledger.profile === 'rental' ? '🏠' : ledger.profile === 'client' ? '💼' : '👷'} {ledger.title}
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', position: 'relative', flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowHeaderMenu((v) => !v);
                  }}
                  title="פעולות נוספות"
                  style={{
                    border: 'none',
                    background: '#ffffff',
                    width: '30px',
                    height: '30px',
                    borderRadius: '50%',
                    cursor: 'pointer',
                    fontWeight: 900,
                    color: '#475569',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.08)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1rem',
                  }}
                >
                  ⋯
                </button>
                {showHeaderMenu && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: 'absolute',
                      top: '36px',
                      left: 0,
                      minWidth: '185px',
                      background: '#ffffff',
                      borderRadius: '14px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 14px 36px rgba(15, 23, 42, 0.18)',
                      padding: '0.35rem',
                      zIndex: 50,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowHeaderMenu(false);
                        void handleEditExtras();
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        textAlign: 'right',
                        padding: '0.5rem 0.65rem',
                        borderRadius: '9px',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        color: '#334155',
                        cursor: 'pointer',
                      }}
                    >
                      ✏️ {ledger.extrasAmount > 0 ? `ערוך חריגים (${ledger.extrasAmount.toLocaleString('he-IL')} ₪)` : 'הוסף חריגים להסכם'}
                    </button>
                    <div style={{ height: '1px', background: '#f1f5f9', margin: '2px 0' }} />
                    <button
                      type="button"
                      onClick={() => {
                        setShowHeaderMenu(false);
                        setShowDeleteModal(true);
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        textAlign: 'right',
                        padding: '0.5rem 0.65rem',
                        borderRadius: '9px',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        color: '#dc2626',
                        cursor: 'pointer',
                      }}
                    >
                      🗑️ מחק / ארכב כרטיסייה
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    border: 'none',
                    background: '#ffffff',
                    width: '30px',
                    height: '30px',
                    borderRadius: '50%',
                    cursor: 'pointer',
                    fontWeight: 900,
                    color: '#475569',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.08)',
                  }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Counterparty / Tenant Profile Strip + 1-Tap Contact + Dedicated Tenant Portal Invite */}
            <CounterpartyProfileCard
              spaceId={space.id}
              ledger={ledger}
              actorId={currentUser?.id || 'me'}
              actorName={actorName}
              onInviteWhatsApp={() => void handleWhatsAppCounterpartyInvite()}
              onCopyInviteLink={() => void handleCopyCounterpartyInvite()}
              copiedInvite={copiedInvite}
              onUpdated={(msg) => flash(msg)}
            />

            {/* Calm Single-Line Apple Ownership Row (100% separated from Tenant Portal, opens dedicated Sheet!) */}
            {(spaceShareMembers.length >= 2 || (space?.templateId === 'rental' && ledger.direction === 'income')) && (() => {
              const hasCustom = Boolean(ledger.partnerShares && Object.keys(ledger.partnerShares).length > 0);
              const ownershipSummary = hasCustom
                ? Object.entries(ledger.partnerShares!)
                    .filter(([, pct]) => Number(pct) > 0)
                    .map(([uid, pct]) => {
                      const m = spaceShareMembers.find((x) => x.userId === uid);
                      return `${(m?.name || 'שותף').split(' ')[0]} ${pct}%`;
                    })
                    .join(' • ')
                : spaceShareMembers.length >= 2
                  ? 'לפי ברירת המחדל'
                  : '100% בבעלותך';
              return (
                <button
                  type="button"
                  onClick={handleOpenSharesPanel}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '12px',
                    padding: '0.5rem 0.72rem',
                    cursor: 'pointer',
                    textAlign: 'right',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                    <span style={{ fontSize: '0.88rem', flexShrink: 0 }}>👥</span>
                    <span style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 700, flexShrink: 0 }}>
                      בעלות:
                    </span>
                    <span
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 900,
                        color: '#0f172a',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {ownershipSummary}
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      color: '#4f46e5',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    ניהול שותפים ‹
                  </span>
                </button>
              );
            })()}

            {/* Dedicated Apple Bottom Sheet for Property Ownership & Partner Shares (never clutters main card!) */}
            {showSharesPanel && typeof document !== 'undefined' && createPortal(
              <div
                dir="rtl"
                onClick={() => setShowSharesPanel(false)}
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: 100040,
                  background: 'rgba(15, 23, 42, 0.56)',
                  backdropFilter: 'blur(4px)',
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  padding: '0.75rem',
                }}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    width: '100%',
                    maxWidth: '480px',
                    maxHeight: '82dvh',
                    overflowY: 'auto',
                    background: '#ffffff',
                    borderRadius: '22px',
                    padding: '1rem 1rem calc(1rem + env(safe-area-inset-bottom, 0px))',
                    boxShadow: '0 24px 60px rgba(15,23,42,0.32)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.8rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 900, color: '#0f172a' }}>
                        👥 בעלות ושותפים בנכס
                      </h3>
                      <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {ledger.title}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSharesPanel(false)}
                      style={{
                        width: '34px',
                        height: '34px',
                        borderRadius: '999px',
                        border: 'none',
                        background: '#f1f5f9',
                        color: '#475569',
                        fontSize: '1rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                      title="סגור"
                      aria-label="סגור"
                    >
                      ✕
                    </button>
                  </div>

                  {spaceShareMembers.length < 2 ? (
                    <div
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '14px',
                        padding: '0.85rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.4rem',
                      }}
                    >
                      <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f172a' }}>
                        כרגע אתה הבעלים היחיד בנכס (100%)
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#475569', lineHeight: 1.5 }}>
                        כדי לחלק הכנסות והוצאות של נכס זה עם שותף (למשל 50%/50% או 90%/10%), הוסף תחילה שותף למרחב.
                      </div>
                    </div>
                  ) : (
                    <ContractPartnerSharesEditor
                      space={space}
                      currentUser={currentUser}
                      enabled={true}
                      shares={draftShares}
                      direction={ledger.direction}
                      onToggleEnabled={setUseCustomShares}
                      onChangeShares={handleInstantSharesChange}
                      instantMode={true}
                      saveStatus={sharesSaveStatus}
                      isUsingDefault={!useCustomShares}
                      onResetToDefault={handleResetSharesToDefault}
                      canUndo={Boolean(
                        previousSharesSnapshot &&
                          (previousSharesSnapshot.hadCustom !== useCustomShares ||
                            JSON.stringify(previousSharesSnapshot.shares) !== JSON.stringify(draftShares))
                      )}
                      onUndo={handleUndoShares}
                    />
                  )}

                  {/* Footer Actions: ALWAYS offer adding a new partner + crystal-clear Done button */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.2rem' }}>
                    {onOpenPartnersModal && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowSharesPanel(false);
                          onClose();
                          onOpenPartnersModal();
                        }}
                        style={{
                          width: '100%',
                          border: '1.5px solid #c7d2fe',
                          borderRadius: '13px',
                          padding: '0.72rem 0.9rem',
                          background: '#eef2ff',
                          color: '#3730a3',
                          fontSize: '0.86rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <span>➕</span>
                        <span>הוסף שותף חדש למרחב</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowSharesPanel(false)}
                      style={{
                        width: '100%',
                        border: 'none',
                        borderRadius: '13px',
                        padding: '0.82rem 1rem',
                        background: 'linear-gradient(135deg, #0f172a, #1e293b)',
                        color: '#ffffff',
                        fontSize: '0.92rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      ✓ סיום
                    </button>
                  </div>
                </div>
              </div>,
              document.body
            )}

            {/* Balance Strip (Calm 3-KPI Big-Tech Layout) */}
            {ledger.direction === 'income' && totals.totalExpenses > 0 ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
                <div style={{ background: '#ffffff', borderRadius: '10px', padding: '0.45rem 0.55rem', border: '1px solid #a7f3d0' }}>
                  <div style={{ fontSize: '0.66rem', color: '#065f46', fontWeight: 700 }}>💰 הכנסות שנגבו</div>
                  <div dir="ltr" style={{ fontSize: '0.92rem', fontWeight: 900, color: '#059669' }}>
                    {totals.totalPaid.toLocaleString('he-IL')} ₪
                  </div>
                  <div style={{ fontSize: '0.64rem', color: '#64748b', fontWeight: 700 }}>
                    {totals.totalContract > 0 ? `${totals.percentPaid}% מההסכם` : `${ledger.payments.length} תשלומים`}
                  </div>
                </div>
                <div style={{ background: '#ffffff', borderRadius: '10px', padding: '0.45rem 0.55rem', border: '1px solid #fecdd3' }}>
                  <div style={{ fontSize: '0.66rem', color: '#9f1239', fontWeight: 700 }}>🔧 הוצאות נכס</div>
                  <div dir="ltr" style={{ fontSize: '0.92rem', fontWeight: 900, color: '#be123c' }}>
                    {totals.totalExpenses.toLocaleString('he-IL')} ₪
                  </div>
                  <div style={{ fontSize: '0.64rem', color: '#64748b', fontWeight: 700 }}>
                    {totals.expensesCount} קבלות/תיקונים
                  </div>
                </div>
                <div style={{ background: '#ffffff', borderRadius: '10px', padding: '0.45rem 0.55rem', border: '1px solid #cbd5e1' }}>
                  <div style={{ fontSize: '0.66rem', color: '#334155', fontWeight: 700 }}>📊 רווח נטו</div>
                  <div
                    dir="ltr"
                    style={{
                      fontSize: '0.92rem',
                      fontWeight: 900,
                      color: totals.netProfit >= 0 ? '#0f172a' : '#dc2626',
                    }}
                  >
                    {totals.netProfit.toLocaleString('he-IL')} ₪
                  </div>
                  <div style={{ fontSize: '0.64rem', color: '#64748b', fontWeight: 700 }}>הכנסות פחות הוצאות</div>
                </div>
              </div>
            ) : (
              /* Apple Wallet Single Hero Financial Card (zero duplicate 52,800 boxes!) */
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '14px',
                  padding: '0.62rem 0.8rem',
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                  <div>
                    <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>
                      {totals.overBudget > 0 ? 'חריגה מההסכם' : 'יתרה פתוחה'}
                    </div>
                    <div
                      dir="ltr"
                      style={{
                        fontSize: '1.22rem',
                        fontWeight: 900,
                        color: totals.overBudget > 0 ? '#dc2626' : '#0f172a',
                        lineHeight: 1.15,
                      }}
                    >
                      {totals.overBudget > 0
                        ? `${totals.overBudget.toLocaleString('he-IL')} ₪`
                        : `${totals.remaining.toLocaleString('he-IL')} ₪`}
                    </div>
                  </div>
                  <div style={{ textAlign: 'left', fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>
                    <div>
                      {ledger.direction === 'income' ? 'התקבל' : 'שולם'}{' '}
                      <strong style={{ color: '#059669' }}>{totals.totalPaid.toLocaleString('he-IL')} ₪</strong>{' '}
                      מתוך {totals.totalContract.toLocaleString('he-IL')} ₪ ({totals.percentPaid}%)
                    </div>
                    {totals.openClaimsCount > 0 && (
                      <div style={{ fontSize: '0.66rem', color: '#d97706', fontWeight: 800 }}>
                        ⏳ {totals.openClaimsCount} דרישות פתוחות
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ height: '6px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${totals.percentPaid}%`,
                      height: '100%',
                      background: totals.overBudget > 0 ? '#dc2626' : 'linear-gradient(90deg, #10b981, #059669)',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>
            )}

            {ledger.direction === 'income' && totals.totalExpenses > 0 && (
            <div style={{ height: '6px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${totals.percentPaid}%`,
                  height: '100%',
                  background: totals.overBudget > 0 ? '#dc2626' : 'linear-gradient(90deg, #10b981, #059669)',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>
            )}

            {(ledger.contractUrl || ledger.entryVideoUrl) && (
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                {ledger.contractUrl && (
                  <button
                    type="button"
                    onClick={() => setViewerDoc({ url: ledger.contractUrl!, title: `הסכם — ${ledger.title}` })}
                    style={{
                      border: '1px solid #c7d2fe',
                      background: '#ffffff',
                      color: '#3730a3',
                      borderRadius: '8px',
                      padding: '3px 9px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    📄 צפה בהסכם החתום
                  </button>
                )}
                {ledger.entryVideoUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setViewerDoc({
                        url: ledger.entryVideoUrl!,
                        title: `סרטון כניסה — ${ledger.title}`,
                        type: 'video',
                        thumbnailUrl: ledger.entryVideoThumbUrl,
                      })
                    }
                    style={{
                      border: '1px solid #f0abfc',
                      background: '#fae8ff',
                      color: '#86198f',
                      borderRadius: '8px',
                      padding: '3px 9px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    🎬 צפה בסרטון כניסה
                  </button>
                )}
              </div>
            )}

            {/* Archived Banner */}
            {ledger.archivedAt && !ledger.deletedAt && (
              <div
                style={{
                  background: '#eff6ff',
                  border: '1px solid #93c5fd',
                  borderRadius: '10px',
                  padding: '0.45rem 0.65rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  color: '#1e3a8a',
                }}
              >
                <span>📦 כרטיסייה זו נמצאת בארכיון (הנתונים נשמרים בדוחות).</span>
                <button
                  type="button"
                  onClick={async () => {
                    await unarchiveContractLedger(space.id, ledger.id);
                    flash('↩️ הכרטיסייה הוחזרה לרשימה הפעילה!');
                  }}
                  style={{
                    border: 'none',
                    borderRadius: '8px',
                    padding: '4px 9px',
                    background: '#2563eb',
                    color: '#ffffff',
                    fontSize: '0.72rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  ↩️ החזר לפעיל
                </button>
              </div>
            )}

            {/* Pending Multi-Partner Deletion Request Banner */}
            {ledger.deletionRequest?.status === 'pending' && (() => {
              const req = ledger.deletionRequest!;
              const myId = currentUser?.id || 'me';
              const isNeeded = (req.approversNeeded || []).includes(myId);
              const alreadyAgreed = (req.approversAgreed || []).includes(myId);
              const isRequester = req.requestedBy === myId;
              const agreedCount = (req.approversAgreed || []).length;
              const totalNeeded = (req.approversNeeded || []).length;

              return (
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1.5px solid #fca5a5',
                    borderRadius: '11px',
                    padding: '0.55rem 0.7rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem',
                  }}
                >
                  <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#991b1b' }}>
                    🗳️ בקשת מחיקה בהסכמת שותפים ({agreedCount}/{totalNeeded} אישרו)
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#7f1d1d', lineHeight: 1.4 }}>
                    <strong>{req.requestedByName}</strong> ביקש/ה להעביר כרטיסייה זו לסל האשפה
                    {req.reason ? ` — סיבה: "${req.reason}"` : ''}.
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {isNeeded && !alreadyAgreed && (
                      <>
                        <button
                          type="button"
                          disabled={respondingDel}
                          onClick={async () => {
                            setRespondingDel(true);
                            try {
                              const res = await respondToContractLedgerDeletion(space.id, ledger, {
                                responderId: myId,
                                responderName: actorName,
                                decision: 'approve',
                              });
                              if (res === 'moved_to_trash') {
                                onDeleteContractInvoices?.({ ledgerId: ledger.id });
                                onClose();
                              } else {
                                flash('✅ האישור שלך נקלט! ממתין לשאר השותפים.');
                              }
                            } finally {
                              setRespondingDel(false);
                            }
                          }}
                          style={{
                            border: 'none',
                            borderRadius: '8px',
                            padding: '4px 10px',
                            background: '#dc2626',
                            color: '#ffffff',
                            fontSize: '0.72rem',
                            fontWeight: 900,
                            cursor: respondingDel ? 'wait' : 'pointer',
                          }}
                        >
                          ✅ אשר העברה לסל אשפה
                        </button>
                        <button
                          type="button"
                          disabled={respondingDel}
                          onClick={async () => {
                            setRespondingDel(true);
                            try {
                              await respondToContractLedgerDeletion(space.id, ledger, {
                                responderId: myId,
                                responderName: actorName,
                                decision: 'reject',
                              });
                              flash('🛡️ בקשת המחיקה נדחתה — הכרטיסייה נשמרת.');
                            } finally {
                              setRespondingDel(false);
                            }
                          }}
                          style={{
                            border: '1px solid #cbd5e1',
                            borderRadius: '8px',
                            padding: '4px 10px',
                            background: '#ffffff',
                            color: '#334155',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            cursor: respondingDel ? 'wait' : 'pointer',
                          }}
                        >
                          ❌ דחה בקשה
                        </button>
                      </>
                    )}
                    {isNeeded && alreadyAgreed && (
                      <span style={{ fontSize: '0.71rem', fontWeight: 800, color: '#047857' }}>
                        ✓ אישרת — ממתין לאישור שאר השותפים
                      </span>
                    )}
                    {isRequester && (
                      <button
                        type="button"
                        disabled={respondingDel}
                        onClick={async () => {
                          setRespondingDel(true);
                          try {
                            await cancelContractLedgerDeletionRequest(space.id, ledger.id);
                            flash('↩️ בקשת המחיקה בוטלה.');
                          } finally {
                            setRespondingDel(false);
                          }
                        }}
                        style={{
                          border: '1px solid #fca5a5',
                          borderRadius: '8px',
                          padding: '3px 9px',
                          background: '#ffffff',
                          color: '#991b1b',
                          fontSize: '0.71rem',
                          fontWeight: 800,
                          cursor: respondingDel ? 'wait' : 'pointer',
                        }}
                      >
                        בטל בקשה
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Inner Tabs (including Bidirectional Messages & Docs Thread) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: ledger.profile === 'rental' ? 'repeat(5, 1fr)' : 'repeat(4, 1fr)',
              gap: '3px',
              padding: '0.4rem 0.55rem',
              background: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
            }}
          >
            {[
              { id: 'payments' as const, label: `💳 תשלומים (${ledger.payments.length})` },
              { id: 'messages' as const, label: `💬 הודעות (${messagesCount})` },
              { id: 'milestones' as const, label: `🏁 שלבים (${ledger.milestones.length})` },
              { id: 'docs' as const, label: `📄 הסכם (${regularAttachments.length})` },
              ...(ledger.profile === 'rental'
                ? [{ id: 'utilities' as const, label: `⚡ חשבונות (${utilityAttachments.length})` }]
                : []),
            ].map((t) => {
              const active = innerTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInnerTab(t.id)}
                  style={{
                    border: 'none',
                    borderRadius: '9px',
                    padding: '0.42rem 0.2rem',
                    background: active ? '#4f46e5' : 'transparent',
                    color: active ? '#ffffff' : '#475569',
                    fontSize: '0.67rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    lineHeight: 1.2,
                  }}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Upload / Status Banner */}
          {uploadStage && (
            <div style={{ padding: '0.55rem 0.9rem', background: '#eef2ff', borderBottom: '1px solid #c7d2fe' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', fontWeight: 800, color: '#3730a3' }}>
                <span>{uploadStage}</span>
                <span>{uploadPercent}%</span>
              </div>
              <div style={{ height: '5px', background: '#dbeafe', borderRadius: '999px', marginTop: '4px', overflow: 'hidden' }}>
                <div style={{ width: `${uploadPercent}%`, height: '100%', background: '#4f46e5', transition: 'width 0.25s' }} />
              </div>
            </div>
          )}

          {statusMsg && (
            <div style={{ padding: '0.5rem 0.9rem', background: '#ecfdf5', color: '#065f46', fontSize: '0.77rem', fontWeight: 800, borderBottom: '1px solid #a7f3d0' }}>
              {statusMsg}
            </div>
          )}

          {/* Scrollable Tab Body */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {/* TAB: BIDIRECTIONAL MESSAGES & DOCUMENT LOG */}
            {innerTab === 'messages' && (
              <ContractMessagesPanel
                spaceId={space.id}
                ledgerId={ledger.id}
                senderRole="owner"
                senderId={currentUser?.id || 'me'}
                senderName={actorName}
                counterpartyLabel={ledger.counterpartyName}
                onOpenAttachment={(doc) => setViewerDoc(doc)}
                onLogIssueAsExpense={
                  ledger.direction === 'income'
                    ? () => {
                        setInnerTab('payments');
                        setShowAddPropertyExpense(true);
                        setShowAddPayment(false);
                        setShowAddClaim(false);
                      }
                    : undefined
                }
                onCountChange={setMessagesCount}
              />
            )}

            {/* TAB 1: CLAIMS & PAYMENTS */}
            {innerTab === 'payments' && (
              <>
                {/* Action Buttons */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddPayment((v) => !v);
                      setShowAddClaim(false);
                      setShowAddPropertyExpense(false);
                      setPayClaimId(undefined);
                      setPayMilestoneId(undefined);
                    }}
                    style={{
                      padding: '0.55rem',
                      borderRadius: '11px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #059669, #10b981)',
                      color: '#ffffff',
                      fontSize: '0.79rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    {ledger.direction === 'income' ? '💰 + תעד הכנסה / תשלום' : '✅ + תעד תשלום בפועל'}
                  </button>
                  {ledger.direction === 'income' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddPropertyExpense((v) => !v);
                        setShowAddPayment(false);
                        setShowAddClaim(false);
                      }}
                      style={{
                        padding: '0.55rem',
                        borderRadius: '11px',
                        border: '1.5px solid #fda4af',
                        background: '#fff1f2',
                        color: '#9f1239',
                        fontSize: '0.79rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      🔧 + הוצאה על הנכס
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddClaim((v) => !v);
                        setShowAddPayment(false);
                      }}
                      style={{
                        padding: '0.55rem',
                        borderRadius: '11px',
                        border: '1.5px solid #f59e0b',
                        background: '#fffbeb',
                        color: '#92400e',
                        fontSize: '0.79rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      ⏳ + דרישת תשלום / חשבונית
                    </button>
                  )}
                </div>

                {ledger.direction === 'income' && !showAddClaim && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddClaim(true);
                        setShowAddPayment(false);
                        setShowAddPropertyExpense(false);
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#b45309',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        padding: '0 2px',
                      }}
                    >
                      + הוסף דרישת תשלום פתוחה (טרם שולמה)
                    </button>
                  </div>
                )}

                {showAddPropertyExpense && (
                  <ContractPropertyExpenseForm
                    space={space}
                    ledger={ledger}
                    currentUser={currentUser}
                    activeMembers={activeMembers}
                    uploadBinaryAttachment={uploadBinaryAttachment}
                    onRollupToMainFinance={onRollupToMainFinance}
                    onSaved={(msg) => flash(msg)}
                    onClose={() => setShowAddPropertyExpense(false)}
                  />
                )}

                {/* Inline Add Claim Form */}
                {showAddClaim && (
                  <form
                    onSubmit={handleSaveClaim}
                    style={{ background: '#fffbeb', border: '1.5px solid #fcd34d', borderRadius: '12px', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                      <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#92400e' }}>
                        ⏳ דרישת תשלום / חשבונית פתוחה (לא נכנסת לראשי עד שתשולם)
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAddClaim(false)}
                        style={{
                          border: '1px solid #fcd34d',
                          background: '#ffffff',
                          color: '#92400e',
                          borderRadius: '8px',
                          padding: '2px 8px',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        ✕ סגור
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder={
                        ledger.profile === 'rental'
                          ? 'תיאור (למשל: דרישת שכ״ד, תיקון, חשבון)...'
                          : 'תיאור (למשל: חשבון חלקי #2, יציקת תקרה)...'
                      }
                      value={claimTitle}
                      onChange={(e) => setClaimTitle(e.target.value)}
                      style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid #fcd34d', fontSize: '0.82rem' }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.4rem' }}>
                      <input
                        type="number"
                        required
                        min={1}
                        placeholder="סכום (₪)"
                        value={claimAmount}
                        onChange={(e) => setClaimAmount(e.target.value)}
                        style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid #fcd34d', fontSize: '0.82rem' }}
                      />
                      <input
                        type="date"
                        value={claimDate}
                        onChange={(e) => setClaimDate(e.target.value)}
                        style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem 0.55rem', borderRadius: '8px', border: '1px solid #fcd34d', fontSize: '0.78rem' }}
                      />
                    </div>
                    <input
                      type="file"
                      accept={CONTRACT_DOCUMENT_ACCEPT}
                      onChange={(e) => setClaimFile(e.target.files?.[0] || null)}
                      style={{ fontSize: '0.75rem', width: '100%', boxSizing: 'border-box' }}
                    />
                    <button
                      type="submit"
                      disabled={savingClaim}
                      style={{ padding: '0.52rem', borderRadius: '9px', border: 'none', background: '#d97706', color: '#fff', fontWeight: 800, cursor: 'pointer' }}
                    >
                      {savingClaim ? 'שומר...' : 'שמור כדרישה פתוחה'}
                    </button>
                  </form>
                )}

                {/* Inline Record Actual Payment Form */}
                {showAddPayment && (
                  <form
                    onSubmit={handleSavePayment}
                    style={{ background: '#ecfdf5', border: '1.5px solid #6ee7b7', borderRadius: '12px', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                      <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#065f46' }}>
                        {payClaimId
                          ? '✅ תשלום עבור דרישה פתוחה (יגלגל לראשי וליומן)'
                          : '✅ תיעוד תשלום בפועל (יורד מהיתרה ומגלגל לראשי)'}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAddPayment(false)}
                        style={{
                          border: '1px solid #6ee7b7',
                          background: '#ffffff',
                          color: '#065f46',
                          borderRadius: '8px',
                          padding: '2px 8px',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        ✕ סגור
                      </button>
                    </div>

                    {duplicateHit && (
                      <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '0.45rem 0.6rem', fontSize: '0.73rem', color: '#991b1b', fontWeight: 800 }}>
                        ⚠️ אזהרת כפילות: נמצא תשלום זהה של {duplicateHit.amount.toLocaleString('he-IL')} ₪ ב-{duplicateHit.label} ({duplicateHit.date})!
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.4rem' }}>
                      <input
                        type="number"
                        required
                        min={1}
                        placeholder="סכום ששולם בפועל (₪)"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid #6ee7b7', fontSize: '0.84rem', fontWeight: 800 }}
                      />
                      <input
                        type="date"
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem 0.55rem', borderRadius: '8px', border: '1px solid #6ee7b7', fontSize: '0.78rem' }}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: activeMembers.length >= 2 ? 'minmax(0, 1fr) minmax(0, 1fr)' : '1fr', gap: '0.4rem' }}>
                      <select
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value as ContractPaymentMethod)}
                        style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.48rem', borderRadius: '8px', border: '1px solid #6ee7b7', fontSize: '0.78rem', background: '#fff' }}
                      >
                        {(Object.keys(METHOD_LABELS) as ContractPaymentMethod[]).map((m) => (
                          <option key={m} value={m}>
                            {METHOD_LABELS[m]}
                          </option>
                        ))}
                      </select>
                      {activeMembers.length >= 2 && (
                        <select
                          value={payPayerId}
                          onChange={(e) => setPayPayerId(e.target.value)}
                          style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.48rem', borderRadius: '8px', border: '1px solid #6ee7b7', fontSize: '0.78rem', background: '#fff', fontWeight: 700 }}
                        >
                          {activeMembers.map((m: any) => (
                            <option key={m.userId} value={m.userId}>
                              {ledger.direction === 'income' ? `🏦 נכנס לחשבון של: ${m.name}` : `שילם: ${m.name}`}
                            </option>
                          ))}
                          {ledger.direction === 'income' && (
                            <option value="__shared_direct__">
                              🏛️ חולק ישירות בין השותפים (לפי אחוזי הנכס)
                            </option>
                          )}
                        </select>
                      )}
                    </div>

                    <input
                      type="text"
                      placeholder="הערה / מספר צ׳ק / אסמכתא..."
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.48rem 0.65rem', borderRadius: '8px', border: '1px solid #6ee7b7', fontSize: '0.8rem' }}
                    />

                    {/* Dual Check / Receipt Capture: WITH OCR vs Direct Photo (NO OCR) */}
                    <input
                      ref={payOcrInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        void handleScanCheckWithOcr(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <input
                      ref={payDirectInputRef}
                      type="file"
                      accept={CONTRACT_DOCUMENT_ACCEPT}
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        if (f) {
                          setPayFile(f);
                          flash(`📷 הקובץ "${f.name}" צורף (ללא OCR).`);
                        }
                        e.target.value = '';
                      }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.4rem' }}>
                      <button
                        type="button"
                        disabled={isScanningCheckOcr}
                        onClick={() => payOcrInputRef.current?.click()}
                        style={{
                          padding: '0.46rem 0.4rem',
                          borderRadius: '8px',
                          border: '1.5px solid #4f46e5',
                          background: '#eef2ff',
                          color: '#3730a3',
                          fontSize: '0.73rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {isScanningCheckOcr ? '⏳ סורק צ׳ק...' : '🤖 סרוק צ׳ק (OCR)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => payDirectInputRef.current?.click()}
                        style={{
                          padding: '0.46rem 0.4rem',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#334155',
                          fontSize: '0.73rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        📷 צלם/צרף ללא OCR
                      </button>
                    </div>
                    {payFile && (
                      <div style={{ fontSize: '0.71rem', color: '#047857', fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>📎 מצורף: {payFile.name}</span>
                        <button type="button" onClick={() => setPayFile(null)} style={{ border: 'none', background: 'transparent', color: '#dc2626', fontWeight: 800, cursor: 'pointer', fontSize: '0.7rem' }}>
                          הסר
                        </button>
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={savingPay}
                      style={{ padding: '0.55rem', borderRadius: '9px', border: 'none', background: '#059669', color: '#fff', fontWeight: 900, cursor: 'pointer' }}
                    >
                      {savingPay ? 'מתעד ומסנכרן...' : '✓ אשר ושמור תשלום בפועל'}
                    </button>
                  </form>
                )}

                {/* Open Claims Section */}
                {(ledger.claims || []).filter((c) => c.status !== 'paid').length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#92400e' }}>
                      ⏳ חשבוניות ודרישות פתוחות לתשלום (עדיין לא שולמו ולא בראשי):
                    </div>
                    {(ledger.claims || [])
                      .filter((c) => c.status !== 'paid')
                      .map((c) => {
                        const rem = Math.max(0, Number(c.amount) - (Number(c.paidAmount) || 0));
                        return (
                          <div
                            key={c.id}
                            style={{
                              background: '#fffbeb',
                              border: '1px solid #fde68a',
                              borderRadius: '11px',
                              padding: '0.6rem 0.75rem',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.5rem',
                            }}
                          >
                            <div>
                              <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>{c.title}</div>
                              <div style={{ fontSize: '0.72rem', color: '#92400e', fontWeight: 700 }}>
                                {c.status === 'partial'
                                  ? `🟠 שולם ${c.paidAmount.toLocaleString('he-IL')} ₪ מתוך ${c.amount.toLocaleString('he-IL')} ₪ (נותר ${rem.toLocaleString('he-IL')} ₪)`
                                  : `סכום: ${c.amount.toLocaleString('he-IL')} ₪ • ${c.date}`}
                              </div>
                              {c.attachmentUrl && (
                                <button
                                  type="button"
                                  onClick={() => setViewerDoc({ url: c.attachmentUrl!, title: c.title })}
                                  style={{ border: 'none', background: 'transparent', padding: 0, marginTop: '2px', fontSize: '0.7rem', color: '#2563eb', fontWeight: 800, cursor: 'pointer' }}
                                >
                                  🧾 צפה בחשבונית
                                </button>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleQuickPayClaim(c.id, rem, c.title)}
                              style={{
                                border: 'none',
                                borderRadius: '9px',
                                padding: '0.4rem 0.65rem',
                                background: '#059669',
                                color: '#fff',
                                fontSize: '0.73rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              ✅ שלם ({rem.toLocaleString('he-IL')} ₪)
                            </button>
                          </div>
                        );
                      })}
                  </div>
                )}

                {/* Clean Sub-Filter when Property Expenses exist */}
                {(ledger.expenses || []).length > 0 && (
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {[
                      { id: 'all' as const, label: `הכל (${ledger.payments.length + (ledger.expenses || []).length})` },
                      { id: 'income' as const, label: `💰 הכנסות (${ledger.payments.length})` },
                      { id: 'expenses' as const, label: `🔧 הוצאות נכס (${(ledger.expenses || []).length})` },
                    ].map((f) => {
                      const active = paymentsSubFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setPaymentsSubFilter(f.id)}
                          style={{
                            border: active ? '1.5px solid #0f172a' : '1px solid #cbd5e1',
                            background: active ? '#0f172a' : '#ffffff',
                            color: active ? '#ffffff' : '#475569',
                            borderRadius: '999px',
                            padding: '3px 10px',
                            fontSize: '0.71rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Property Maintenance & Deductible Expenses List */}
                {(ledger.expenses || []).length > 0 && paymentsSubFilter !== 'income' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#9f1239' }}>
                      🔧 הוצאות תחזוקה ותיקונים על הנכס ({(ledger.expenses || []).length}):
                    </div>
                    {(ledger.expenses || []).map((ex) => {
                      const confirming = confirmDeleteExpId === ex.id;
                      return (
                        <div
                          key={ex.id}
                          style={{
                            background: '#fff1f2',
                            border: '1px solid #fecdd3',
                            borderRadius: '11px',
                            padding: '0.6rem 0.75rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.3rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                            <div>
                              <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a' }}>
                                {PROPERTY_EXPENSE_CATEGORY_LABELS[ex.category] || '🔧'} • {ex.title}
                              </div>
                              <div style={{ fontSize: '0.71rem', color: '#475569', fontWeight: 700 }}>
                                {ex.date} • שולם ע״י {ex.payerName}
                                {ex.supplier ? ` • ${ex.supplier}` : ''}
                              </div>
                            </div>
                            <div dir="ltr" style={{ fontSize: '0.88rem', fontWeight: 900, color: '#be123c', whiteSpace: 'nowrap' }}>
                              -{Number(ex.amount).toLocaleString('he-IL')} ₪
                            </div>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.67rem', fontWeight: 800, background: '#ffffff', color: '#334155', padding: '1px 7px', borderRadius: '999px', border: '1px solid #fecdd3' }}>
                                {ex.shareMode === 'payer_only' ? '👤 100% על המשלם' : '⚖️ לפי אחוזי הכרטיסייה'}
                              </span>
                              {ex.isTaxDeductible !== false && (
                                <span style={{ fontSize: '0.67rem', fontWeight: 800, background: '#ecfdf5', color: '#065f46', padding: '1px 7px', borderRadius: '999px' }}>
                                  📑 מוכר למס
                                </span>
                              )}
                              {ex.attachmentUrl && (
                                <button
                                  type="button"
                                  onClick={() => setViewerDoc({ url: ex.attachmentUrl!, title: `קבלה — ${ex.title}` })}
                                  style={{ border: 'none', background: 'transparent', padding: 0, fontSize: '0.7rem', color: '#2563eb', fontWeight: 800, cursor: 'pointer' }}
                                >
                                  📎 צפה בקבלה
                                </button>
                              )}
                            </div>
                            {confirming ? (
                              <div style={{ display: 'flex', gap: '0.25rem' }}>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    onDeleteContractInvoices?.({ expenseId: ex.id, paymentId: ex.id });
                                    await deleteContractPropertyExpense(space.id, ledger, ex.id);
                                    setConfirmDeleteExpId(null);
                                    flash('🗑️ ההוצאה הוסרה מהכרטיסייה ומהסיכום הראשי.');
                                  }}
                                  style={{ border: 'none', borderRadius: '7px', padding: '2px 8px', background: '#dc2626', color: '#ffffff', fontSize: '0.69rem', fontWeight: 900, cursor: 'pointer' }}
                                >
                                  אשר מחיקה
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteExpId(null)}
                                  style={{ border: '1px solid #cbd5e1', borderRadius: '7px', padding: '2px 7px', background: '#ffffff', color: '#475569', fontSize: '0.69rem', fontWeight: 800, cursor: 'pointer' }}
                                >
                                  ביטול
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteExpId(ex.id)}
                                style={{ border: 'none', background: 'transparent', color: '#94a3b8', fontSize: '0.72rem', cursor: 'pointer' }}
                                title="מחק הוצאה"
                              >
                                🗑️
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Executed Payments History */}
                {paymentsSubFilter !== 'expenses' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#1e293b' }}>
                    📋 היסטוריית תשלומים בפועל ({ledger.payments.length}):
                  </div>
                  {ledger.payments.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '1.2rem', color: '#94a3b8', fontSize: '0.8rem', background: '#f8fafc', borderRadius: '12px' }}>
                      עדיין לא נרשמו תשלומים בפועל בכרטיסייה זו.
                    </div>
                  ) : (
                    ledger.payments.map((p) => (
                      <div
                        key={p.id}
                        style={{
                          background: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: '11px',
                          padding: '0.6rem 0.75rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.3rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                          <span style={{ fontSize: '0.88rem', fontWeight: 900, color: '#059669' }}>
                            {Number(p.amount).toLocaleString('he-IL')} ₪
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <span style={{ fontSize: '0.71rem', color: '#64748b', fontWeight: 700 }}>
                              {p.date} • {METHOD_LABELS[p.method]}
                            </span>
                            <button
                              type="button"
                              title="ערוך סכום תשלום"
                              onClick={async () => {
                                const raw = window.prompt('ערוך סכום התשלום (₪):', String(p.amount));
                                if (raw === null) return;
                                const nextAmt = Number(raw);
                                if (!(nextAmt > 0)) return;
                                await updateContractPayment(space.id, ledger, p.id, { amount: nextAmt });
                                onSyncContractInvoice?.(p.id, { amount: nextAmt });
                                flash('✅ סכום התשלום עודכן וסונכרן גם בראשי ובדוחות!');
                              }}
                              style={{ border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', borderRadius: '6px', padding: '1px 5px', fontSize: '0.68rem', cursor: 'pointer' }}
                            >
                              ✏️
                            </button>
                            <button
                              type="button"
                              title="מחק תשלום (כולל מהראשי והדוחות)"
                              onClick={async () => {
                                if (!window.confirm(`למחוק תשלום זה בסך ${Number(p.amount).toLocaleString('he-IL')} ₪? (יימחק גם מההתחשבנות הראשית והדוחות)`)) return;
                                await deleteContractPayment(space.id, ledger, p.id);
                                onDeleteContractInvoices?.({ paymentId: p.id });
                                flash('🗑️ התשלום נמחק וסונכרן גם בראשי ובדוחות!');
                              }}
                              style={{ border: 'none', background: '#fef2f2', color: '#dc2626', borderRadius: '6px', padding: '1px 5px', fontSize: '0.68rem', cursor: 'pointer' }}
                            >
                              🗑️
                            </button>
                          </div>
                        </div>
                        <div style={{ fontSize: '0.74rem', color: '#334155', fontWeight: 600 }}>
                          {ledger.direction === 'income' ? 'קיבל' : 'שילם'}: <strong>{p.payerName}</strong>
                          {p.note ? ` • ${p.note}` : ''}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem', marginTop: '2px' }}>
                          {p.counterpartyConfirmedAt ? (
                            <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#047857', background: '#ecfdf5', padding: '2px 7px', borderRadius: '999px' }}>
                              ✅ אושר ע״י {p.counterpartyConfirmedByName || ledger.counterpartyName} ({new Date(p.counterpartyConfirmedAt).toLocaleDateString('he-IL')})
                            </span>
                          ) : ledger.counterpartyJoinedAt ? (
                            <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#92400e', background: '#fef3c7', padding: '2px 7px', borderRadius: '999px' }}>
                              🟡 ממתין לאישור של {ledger.counterpartyName} בקישור שלה
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#475569', background: '#f1f5f9', padding: '2px 7px', borderRadius: '999px' }}>
                              🔒 תיעוד פנימי (הזמן את {ledger.counterpartyName} למעלה לאישור דו-צדדי)
                            </span>
                          )}
                          {p.attachmentUrl && (
                            <button
                              type="button"
                              onClick={() => setViewerDoc({ url: p.attachmentUrl!, title: `אסמכתא — ${p.amount} ₪` })}
                              style={{ border: 'none', background: 'transparent', padding: 0, fontSize: '0.7rem', color: '#2563eb', fontWeight: 800, cursor: 'pointer' }}
                            >
                              🧾 צפה בקבלה
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
                )}
              </>
            )}

            {/* TAB 2: MILESTONES & PAYMENT SCHEDULE */}
            {innerTab === 'milestones' && (
              <>
                {/* Clean Apple Schedule Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a' }}>
                    לוח תשלומים ({ledger.milestones.filter((m) => m.status === 'paid').length}/{ledger.milestones.length})
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    {(ledger.milestones || []).some((m) => m.dueDate && m.status !== 'paid' && !m.reminderLoggedToCalendar) && (
                      <button
                        type="button"
                        onClick={() => void handleSyncReminders()}
                        style={{
                          padding: '0.32rem 0.62rem',
                          borderRadius: '999px',
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#334155',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        🔔 תזכורות ביומן
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowAddMilestone((v) => !v)}
                      style={{
                        padding: '0.32rem 0.65rem',
                        borderRadius: '999px',
                        border: '1px solid #c7d2fe',
                        background: '#eef2ff',
                        color: '#3730a3',
                        fontSize: '0.72rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      + שלב
                    </button>
                  </div>
                </div>

                {showAddMilestone && (
                  <form
                    onSubmit={handleAddMilestoneSubmit}
                    style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}
                  >
                    <input
                      type="text"
                      required
                      placeholder="שם השלב (למשל: שכ״ד חודש 13, מקדמה)..."
                      value={msTitle}
                      onChange={(e) => setMsTitle(e.target.value)}
                      style={{ padding: '0.48rem 0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                      <input
                        type="number"
                        required
                        min={1}
                        placeholder="סכום (₪)"
                        value={msAmount}
                        onChange={(e) => setMsAmount(e.target.value)}
                        style={{ padding: '0.48rem 0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                      />
                      <input
                        type="date"
                        value={msDueDate}
                        onChange={(e) => setMsDueDate(e.target.value)}
                        style={{ padding: '0.48rem 0.65rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                      />
                    </div>
                    <button type="submit" style={{ padding: '0.48rem', borderRadius: '8px', border: 'none', background: '#4f46e5', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>
                      ✓ שמור שלב
                    </button>
                  </form>
                )}

                {ledger.milestones.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '1.25rem', color: '#94a3b8', fontSize: '0.8rem', background: '#f8fafc', borderRadius: '12px' }}>
                    לא הוגדרו שלבי תשלום עדיין — הוסף שלבים לפי ההסכם כדי לעקוב אחרי כל אבן דרך.
                  </div>
                ) : (() => {
                  const todayStr = new Date().toISOString().slice(0, 10);
                  const visibleMilestones = showAllMilestones ? ledger.milestones : ledger.milestones.slice(0, 4);
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      {visibleMilestones.map((ms) => {
                        const pct = ms.amount > 0 ? Math.min(100, Math.round(((ms.paidAmount || 0) / ms.amount) * 100)) : 0;
                        const isOverdue = Boolean(ms.dueDate && ms.status !== 'paid' && ms.dueDate < todayStr);
                        const isDueToday = Boolean(ms.dueDate && ms.status !== 'paid' && ms.dueDate === todayStr);
                        const formattedDate = ms.dueDate ? ms.dueDate.split('-').reverse().join('.') : '';
                        return (
                          <div
                            key={ms.id}
                            style={{
                              background: ms.status === 'paid' ? '#f0fdf4' : isOverdue ? '#fffbeb' : '#ffffff',
                              border: ms.status === 'paid' ? '1px solid #bbf7d0' : isOverdue ? '1px solid #fde68a' : '1px solid #e2e8f0',
                              borderRadius: '13px',
                              padding: '0.58rem 0.72rem',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.3rem',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontSize: '0.83rem', fontWeight: 800, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {ms.title}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '2px', flexWrap: 'wrap' }}>
                                  {ms.status === 'paid' ? (
                                    <span style={{ fontSize: '0.67rem', fontWeight: 800, color: '#047857', background: '#dcfce7', padding: '1px 6px', borderRadius: '999px' }}>
                                      ✓ שולם
                                    </span>
                                  ) : isOverdue ? (
                                    <span style={{ fontSize: '0.67rem', fontWeight: 800, color: '#b45309', background: '#fef3c7', padding: '1px 6px', borderRadius: '999px' }}>
                                      ⏰ ממתין ({formattedDate})
                                    </span>
                                  ) : isDueToday ? (
                                    <span style={{ fontSize: '0.67rem', fontWeight: 800, color: '#0369a1', background: '#e0f2fe', padding: '1px 6px', borderRadius: '999px' }}>
                                      📅 היום
                                    </span>
                                  ) : formattedDate ? (
                                    <span style={{ fontSize: '0.69rem', fontWeight: 700, color: '#64748b' }}>
                                      {formattedDate}
                                    </span>
                                  ) : null}
                                  {ms.reminderLoggedToCalendar && (
                                    <span style={{ fontSize: '0.65rem', color: '#64748b', fontWeight: 700 }}>🔔 ביומן</span>
                                  )}
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                                <div dir="ltr" style={{ fontSize: '0.88rem', fontWeight: 900, color: ms.status === 'paid' ? '#059669' : '#0f172a', whiteSpace: 'nowrap' }}>
                                  {Number(ms.amount).toLocaleString('he-IL')} ₪
                                </div>
                                {ms.status !== 'paid' && (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickPayMilestone(ms)}
                                    style={{
                                      border: 'none',
                                      borderRadius: '999px',
                                      padding: '0.34rem 0.72rem',
                                      background: '#059669',
                                      color: '#ffffff',
                                      fontSize: '0.73rem',
                                      fontWeight: 900,
                                      cursor: 'pointer',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {ledger.direction === 'income' ? '✓ קלוט' : '💳 שלם'}
                                  </button>
                                )}
                              </div>
                            </div>
                            {ms.status === 'partial' && (
                              <div style={{ height: '4px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                                <div style={{ width: `${pct}%`, height: '100%', background: '#10b981' }} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {ledger.milestones.length > 4 && (
                        <button
                          type="button"
                          onClick={() => setShowAllMilestones((v) => !v)}
                          style={{
                            border: '1px solid #e2e8f0',
                            background: '#f8fafc',
                            color: '#334155',
                            borderRadius: '11px',
                            padding: '0.48rem',
                            fontSize: '0.76rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {showAllMilestones
                            ? 'הצג פחות ▲'
                            : `הצג את כל ${ledger.milestones.length} החודשים ▾`}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </>
            )}

            {/* TAB 3: CONTRACT PDF, MOVE-IN VIDEOS (Firebase FFmpeg!), CHECKS — MULTI-FILE SUPPORT */}
            {innerTab === 'docs' && (
              <>
                <input ref={contractInputRef} type="file" multiple accept={CONTRACT_DOCUMENT_ACCEPT} style={{ display: 'none' }} onChange={(e) => { void handleDirectUploadMany(e.target.files, 'contract'); e.target.value = ''; }} />
                <input ref={videoInputRef} type="file" multiple accept="video/*,.mp4,.mov,.webm,.m4v" style={{ display: 'none' }} onChange={(e) => { void handleDirectUploadMany(e.target.files, 'entry_video'); e.target.value = ''; }} />
                <input ref={checkInputRef} type="file" multiple accept={CONTRACT_DOCUMENT_ACCEPT} style={{ display: 'none' }} onChange={(e) => { void handleDirectUploadMany(e.target.files, 'check'); e.target.value = ''; }} />

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.45rem' }}>
                  <button
                    type="button"
                    onClick={() => contractInputRef.current?.click()}
                    style={{ padding: '0.6rem 0.3rem', borderRadius: '11px', border: '1.5px solid #c7d2fe', background: '#eef2ff', color: '#3730a3', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    📄 הסכם / נספחים (אפשר כמה)
                  </button>
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    style={{ padding: '0.6rem 0.3rem', borderRadius: '11px', border: '1.5px solid #f0abfc', background: '#fae8ff', color: '#86198f', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    🎬 סרטונים (אפשר כמה • HD)
                  </button>
                  <button
                    type="button"
                    onClick={() => checkInputRef.current?.click()}
                    style={{ padding: '0.6rem 0.3rem', borderRadius: '11px', border: '1.5px solid #cbd5e1', background: '#f8fafc', color: '#334155', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    🧾 צ׳קים / מסמכים (אפשר כמה)
                  </button>
                </div>

                {regularAttachments.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '1.25rem', color: '#94a3b8', fontSize: '0.8rem', background: '#f8fafc', borderRadius: '12px' }}>
                    ניתן להעלות ללא הגבלה: הסכם ונספחים, כמה סרטוני כניסה/חדרים (נדחסים אוטומטית בענן Firebase), וצילומי צ׳קים וביטחונות.
                  </div>
                ) : (
                  regularAttachments.map((att) => (
                    <div
                      key={att.id}
                      onClick={() =>
                        setViewerDoc({
                          url: att.url,
                          title: att.title,
                          type: att.kind === 'entry_video' ? 'video' : undefined,
                          thumbnailUrl: att.thumbnailUrl,
                        })
                      }
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '0.6rem 0.75rem',
                        borderRadius: '11px',
                        border: '1px solid #e2e8f0',
                        background: '#ffffff',
                        cursor: 'pointer',
                        gap: '0.5rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                        <span style={{ fontSize: '1.25rem', flexShrink: 0 }}>
                          {att.kind === 'entry_video' ? '🎬' : att.kind === 'contract' ? '📄' : '🧾'}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{att.title}</div>
                          <div style={{ fontSize: '0.69rem', color: '#64748b' }}>
                            הועלה ע״י {att.uploadedByName} • {new Date(att.uploadedAt).toLocaleDateString('he-IL')}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#4f46e5' }}>צפה ↗</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteAttachment(att.id, att.title);
                          }}
                          style={{ border: 'none', background: '#fef2f2', color: '#dc2626', borderRadius: '6px', padding: '2px 6px', fontSize: '0.72rem', cursor: 'pointer' }}
                          title="מחק קובץ"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </>
            )}

            {/* TAB 4: RENTAL UTILITY BILLS (Arnona, Electricity, Water, Vaad Bayit) */}
            {innerTab === 'utilities' && (
              <>
                <input ref={utilityInputRef} type="file" multiple accept={CONTRACT_DOCUMENT_ACCEPT} style={{ display: 'none' }} onChange={(e) => { void handleDirectUploadMany(e.target.files, 'utility'); e.target.value = ''; }} />
                <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#0f172a' }}>
                    ⚡ צרף אישור תשלום חשבון שוטף (מעקב היעדר חובות)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.4rem' }}>
                    <select
                      value={utilityType}
                      onChange={(e) => setUtilityType(e.target.value as UtilityBillType)}
                      style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.48rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.78rem', background: '#fff' }}
                    >
                      {(Object.keys(UTILITY_LABELS) as UtilityBillType[]).map((u) => (
                        <option key={u} value={u}>
                          {UTILITY_LABELS[u]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      placeholder="סכום (₪)"
                      value={utilityAmount}
                      onChange={(e) => setUtilityAmount(e.target.value)}
                      style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.48rem 0.55rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="תקופה (למשל: ינואר–פברואר 2026)"
                    value={utilityPeriod}
                    onChange={(e) => setUtilityPeriod(e.target.value)}
                    style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.48rem 0.55rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                  />
                  <button
                    type="button"
                    onClick={() => utilityInputRef.current?.click()}
                    style={{ padding: '0.5rem', borderRadius: '9px', border: 'none', background: '#2563eb', color: '#fff', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    📎 העלה קבלת תשלום
                  </button>
                </div>

                {utilityAttachments.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '1.1rem', color: '#94a3b8', fontSize: '0.8rem', background: '#f8fafc', borderRadius: '12px' }}>
                    עדיין לא הועלו קבלות ארנונה, חשמל, מים או ועד בית.
                  </div>
                ) : (
                  utilityAttachments.map((att) => (
                    <div
                      key={att.id}
                      onClick={() => setViewerDoc({ url: att.url, title: att.title })}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '0.55rem 0.75rem',
                        borderRadius: '10px',
                        border: '1px solid #e2e8f0',
                        background: '#ffffff',
                        cursor: 'pointer',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f172a' }}>{att.title}</div>
                        <div style={{ fontSize: '0.69rem', color: '#64748b' }}>
                          {att.amount ? `${att.amount.toLocaleString('he-IL')} ₪ • ` : ''}
                          {new Date(att.uploadedAt).toLocaleDateString('he-IL')}
                        </div>
                      </div>
                      <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#059669' }}>✅ שולם ↗</span>
                    </div>
                  ))
                )}
              </>
            )}
          </div>

          {/* Duplicate bottom footer removed — close (`✕`) and destructive archive/delete (`⋯`) live cleanly in the Apple top bar! */}
        </div>
      </div>

      {showDeleteModal && (
        <ContractDeleteModal
          space={space}
          ledger={ledger}
          currentUser={currentUser}
          onMovedToTrash={() => {
            onDeleteContractInvoices?.({ ledgerId: ledger.id });
            setShowDeleteModal(false);
            onClose();
          }}
          onArchived={() => {
            setShowDeleteModal(false);
            onClose();
          }}
          onDeletionRequested={() => {
            setShowDeleteModal(false);
            flash('🗳️ בקשת המחיקה נשלחה לכל השותפים בכרטיסייה לאישור.');
          }}
          onClose={() => setShowDeleteModal(false)}
        />
      )}

      {viewerDoc && (
        <UniversalViewerModal
          docs={[viewerDoc]}
          initialIndex={0}
          onClose={() => setViewerDoc(null)}
        />
      )}
    </>,
    document.body
  );
};
