// @ts-nocheck
import React, { useState, useEffect } from 'react';
import { universalSearch } from '../../../utils/searchEngine';
import { useSpaces } from '../../../app/context/SpacesContext';
import { createPortal } from 'react-dom';
import ScannerModal from '../ScannerModal';
import { isDuplicateInvoice } from '../../../utils/duplicateCheck';
import { DOCUMENT_MAX_BYTES } from '../../../utils/imageOptimizer';
import { convertImagesToPdfBlob, shareDocument, downloadDocument } from '../../../utils/documentUtils';
import PdfThumbnail from '../../shared/PdfThumbnail';
import { recordTelemetryAction } from '../../../utils/telemetryTracker';
import InvoiceAttachMatchModal from './InvoiceAttachMatchModal';
import { InvoiceSupportingDocsStrip } from './InvoiceSupportingDocsStrip';
import UniversalViewerModal, { ViewerDocument } from '../../common/ViewerEngine/UniversalViewerModal';
import { CreateShareLinkModal } from '../FileShare/CreateShareLinkModal';
import { FileShareItem, ShareLinkConfig } from '@/utils/fileShareUtils';
import { calculateCurrentSharesSnapshot } from '../../../utils/partnerUtils';
import { PayerSplitEditor, PayerSplitMode, SplitPartnerOption, detectJointTopUp } from './PayerSplitEditor';
import { formatAmountInputDisplay, stripAmountCommas, parseFormattedAmount } from '@/utils/numberFormat';

/**
 * Normalizes any invoice date string (DD.MM.YYYY, DD/MM/YYYY, YYYY-MM-DD, ISO)
 * into canonical YYYY-MM-DD format for <input type="date"> and accurate comparisons.
 */
function normalizeToYMD(rawDate?: string | null): string {
  if (!rawDate) return '';
  const cleaned = String(rawDate).replace(/[\u200E\u200F\u202A-\u202E]/g, '').trim();
  if (!cleaned) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(cleaned)) return cleaned.slice(0, 10);
  const dmy = cleaned.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const parsed = new Date(cleaned);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

interface FinanceTransactionsProps {
  invoices: any[];
  filteredInvoices: any[];
  activePartnersCount: number;
  user: any;
  space?: any;
  updateInvoice?: (spaceId: string, invoiceId: string, updates: any, performedBy?: string, actionDetail?: string) => void;
  filter: string;
  setFilter: (filter: 'all' | 'pending_me' | 'pending_partners' | 'dispute' | 'archive') => void;
  expandedInvoiceId: string | null;
  processRetroScan?: (url: string, allPages?: string[], retroInv?: any) => void;
  setExpandedInvoiceId: (id: string | null) => void;
  setPreviewImage: (url: string | null) => void;
  activeDateRangeLabel?: string;
  onClearDateFilter?: () => void;
}

export function FinanceTransactions({
  invoices,
  filteredInvoices,
  activePartnersCount,
  user,
  space,
  updateInvoice,
  filter,
  setFilter,
  expandedInvoiceId,
  setExpandedInvoiceId,
  setPreviewImage,
  processRetroScan,
  activeDateRangeLabel,
  onClearDateFilter,
}: FinanceTransactionsProps) {

  const { getTokenForSpace, getRoleForSpace, sendMessageToMember, requestInvoiceDeletion, respondToInvoiceDeletionRequest, updateFileShareItems } = useSpaces() as any;
  const myRole = space ? getRoleForSpace(space.id) : 'none';
  const isCreatorMe = myRole === 'creator' || (space?.creatorId && user?.id === space.creatorId);
  const myEffectiveId = user?.id || 'me';
  const hasFileShare = Boolean(space?.features?.includes('fileshare'));
  const [externalShareInvoiceItem, setExternalShareInvoiceItem] = useState<FileShareItem | null>(null);
  const [deletionRequestModal, setDeletionRequestModal] = useState<{ isOpen: boolean; invoice: any; reason: string }>({ isOpen: false, invoice: null, reason: '' });
  const [editingInvoice, setEditingInvoice] = useState<any>(null);
  const [editForm, setEditForm] = useState({ amount: '', supplier: '', date: '', category: 'כללי', customCategory: '', isNoVat: false });
  const [editPayerId, setEditPayerId] = useState<string>('');
  const [editSplitMode, setEditSplitMode] = useState<PayerSplitMode>('single');
  const [editPayerSplits, setEditPayerSplits] = useState<Record<string, number>>({});

  // Robustly parse any stored invoice date (DD.MM.YYYY, DD/MM/YYYY, YYYY-MM-DD, ISO) into <input type="date"> YYYY-MM-DD
  const toHtmlDateInputValue = (rawDate?: string): string => {
    if (!rawDate) return '';
    const cleaned = String(rawDate).replace(/[\u200E\u200F\u202A-\u202E]/g, '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(cleaned)) return cleaned.slice(0, 10);
    const norm = normalizeToYMD(cleaned);
    if (norm && /^\d{4}-\d{2}-\d{2}$/.test(norm)) return norm;
    const dotOrSlash = cleaned.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (dotOrSlash) {
      return `${dotOrSlash[3]}-${dotOrSlash[2].padStart(2, '0')}-${dotOrSlash[1].padStart(2, '0')}`;
    }
    return '';
  };

  // Guarantee editForm ALWAYS hydrates with the real invoice values whenever editingInvoice opens
  React.useEffect(() => {
    if (!editingInvoice) return;
    const standardCategories = ['כללי', 'רכבים ותחבורה', 'תקשורת', 'חומרים', 'הנהלת חשבונות', ...(space?.settings?.customCategories || [])];
    const isStandard = standardCategories.includes(editingInvoice.category || '');
    const rawAmt = editingInvoice.amount ?? editingInvoice.total;
    const rawSupplier = editingInvoice.supplier || editingInvoice.vendor || editingInvoice.description || '';
    setEditForm({
      amount: rawAmt !== null && rawAmt !== undefined && rawAmt !== '' ? String(rawAmt) : '',
      supplier: rawSupplier,
      date: toHtmlDateInputValue(editingInvoice.date),
      category: isStandard ? (editingInvoice.category || 'כללי') : (editingInvoice.category ? 'other' : 'כללי'),
      customCategory: !isStandard && editingInvoice.category ? editingInvoice.category : '',
      isNoVat: Boolean(editingInvoice.isNoVat)
    });
    setEditPayerId(editingInvoice.payerId === 'me' ? (space?.creatorId || 'me') : (editingInvoice.payerId || space?.creatorId || 'me'));
    setEditSplitMode(editingInvoice.payerSplitMode || (editingInvoice.payerSplits && Object.keys(editingInvoice.payerSplits).length > 0 ? 'custom_split' : 'single'));
    setEditPayerSplits(editingInvoice.payerSplits || {});
  }, [editingInvoice?.id]);

  const allPartnerOptions: SplitPartnerOption[] = React.useMemo(() => {
    const sharesSnap = calculateCurrentSharesSnapshot(space);
    const creatorUid = space?.creatorId || 'me';
    const creatorName = space?.createdBy || 'יוצר המרחב';
    const validMems = (space?.members || []).filter((m: any) => m.status !== 'removed' && m.userId !== creatorUid && m.userId !== 'virtual_treasury_member');
    const totalCount = validMems.length + 1;
    const defaultEqualPct = totalCount > 0 ? 100 / totalCount : 100;

    const list: SplitPartnerOption[] = [
      {
        userId: creatorUid,
        name: isCreatorMe ? (user?.realName || creatorName) : creatorName,
        defaultSharePct: Number(sharesSnap[creatorUid]) || defaultEqualPct
      }
    ];
    validMems.forEach((m: any) => {
      const mShare = sharesSnap[m.userId] ?? (typeof m.sharePercentage === 'number' ? m.sharePercentage : defaultEqualPct);
      list.push({
        userId: m.userId,
        name: m.name || 'שותף',
        defaultSharePct: Number(mShare) || defaultEqualPct
      });
    });
    return list;
  }, [space, isCreatorMe, user?.realName]);
  const [typeFilter, setTypeFilter] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [memberFilter, setMemberFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('table');
  const [showFiltersPanel, setShowFiltersPanel] = useState<boolean>(false);
    const [retroScanInvoice, setRetroScanInvoice] = useState<any>(null);
  const [matchModalExpense, setMatchModalExpense] = useState<any>(null);
  const [viewerDoc, setViewerDoc] = useState<ViewerDocument | null>(null);
  
  const formatDisplayDate = (d: string) => { if (!d) return '---'; if (d.includes('-')) return d.split('-').reverse().join('.'); return d; };

  // Receives the output of the shared ScannerModal (already filtered/cropped/grouped) and ONLY attaches it - no OCR.
    const handleRetroScanComplete = async (url: string, singleImg?: string, allPages?: string[]) => {
    const inv = retroScanInvoice;
    if (inv && processRetroScan) {
      processRetroScan(url, allPages, inv);
    }
    setRetroScanInvoice(null);
  };

  // Income now lives in its own 100% standalone decoupled IncomeEngine (ADR-021, Rule 16).
  // Keep inv.type !== 'income' guards below only so legacy Firestore records never pollute Expenses.
  const showIncome = false;

  const allUsers = [
    { id: space?.creatorId || 'me', name: space?.createdBy || 'יוצר המרחב' },
    ...(space?.members || []).filter((m: any) => m.status !== 'removed').map((m: any) => ({ id: m.userId, name: m.name }))
  ];
  const showTransfers = space?.features?.includes('partners') && activePartnersCount > 0;
  const allCategories = Array.from(new Set(invoices.map((i: any) => i.category).filter(Boolean)));

  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const [touchEndY, setTouchEndY] = useState<number | null>(null);
  
  const minSwipeDistance = 50;

  const relevantInvoices = invoices.filter((inv: any) => {
    if (typeFilter === 'transfer') return inv.type === 'transfer';
    if (typeFilter === 'income') return inv.type === 'income';
    return inv.type !== 'transfer' && inv.type !== 'income';
  });

  const logicallyFiltered = filteredInvoices.filter((inv: any) => {
    let matchesType = false;
    if (typeFilter === 'transfer') matchesType = inv.type === 'transfer';
    else if (typeFilter === 'income') matchesType = inv.type === 'income';
    else matchesType = inv.type !== 'transfer' && inv.type !== 'income';
    
    if (!matchesType) return false;
    if (categoryFilter !== 'all' && inv.category !== categoryFilter) return false;
    if (memberFilter === 'all') return true;

    const effectivePayer = inv.payerId === 'me' ? (space?.creatorId || 'me') : inv.payerId;
    
    if (filter === 'pending_partners') {
      if (effectivePayer === memberFilter) return false; 
      if ((inv.approvedBy || []).includes(memberFilter)) return false; 
      if ((inv.excludedMembers || []).includes(memberFilter)) return false; 
      return true;
    } else if (filter === 'dispute') {
      if (effectivePayer === memberFilter) return true;
      if (inv.rejectedById === memberFilter) return true;
      const filterUser = allUsers.find(u => u.id === memberFilter);
      if (!inv.rejectedById && inv.rejectedBy && filterUser && inv.rejectedBy.trim() === filterUser.name.trim()) return true;
      return false;
    } else {
      const hasSplitShare =
        (inv.payerSplits && Number(inv.payerSplits[memberFilter]) > 0) ||
        (inv.payerSplitMode === 'all_by_shares' && !(inv.excludedMembers || []).includes(memberFilter));
      if (effectivePayer !== memberFilter && !hasSplitShare) return false;
    }

    return true;
  });

  const finallyFiltered = universalSearch(logicallyFiltered, searchQuery, ['supplier', 'note', 'category']);

  useEffect(() => {
    const scrollFilterTab = () => {
      const el = document.getElementById('finance-tab-' + filter);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    };
    scrollFilterTab();
    const timeoutId = setTimeout(scrollFilterTab, 150);
    return () => clearTimeout(timeoutId);
  }, [filter]);

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEndX(null);
    setTouchEndY(null);
    setTouchStartX(e.targetTouches[0].clientX);
    setTouchStartY(e.targetTouches[0].clientY);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    setTouchEndX(e.targetTouches[0].clientX);
    setTouchEndY(e.targetTouches[0].clientY);
  };
  const calculateCanApprove = (inv: any) => {
    if (inv.deletionRequest && inv.deletionRequest.status === 'pending') {
      const req = inv.deletionRequest;
      const needsMyApproval = (req.approversNeeded || []).includes(myEffectiveId) && !(req.approversAgreed || []).includes(myEffectiveId);
      if (needsMyApproval) return true;
    }
    if (inv.isActive === false) return false;
    if ((inv.excludedMembers || []).includes(user?.id) || (inv.excludedMembers || []).includes(myEffectiveId)) return false;
    if ((inv.approvedBy || []).includes(user?.id) || (inv.approvedBy || []).includes(myEffectiveId)) return false;
    if (inv.status !== 'pending') return false;
    if (inv.type === 'transfer') {
      if (inv.targetId === user?.id || inv.targetId === myEffectiveId) return true;
      if (isCreatorMe && inv.payerId !== myEffectiveId && inv.payerId !== 'me') return true;
      return false;
    }
    
    // The person who paid/created the invoice cannot approve it (implicitly approved)
    if (inv.payerId === user?.id || inv.payerId === myEffectiveId || inv.payerId === 'me') return false;
    if (isCreatorMe && inv.payerId === (space?.creatorId || space?.createdBy)) return false;
    
    // If already approved
    if ((inv.approvedBy || []).includes(user?.id) || (inv.approvedBy || []).includes(myEffectiveId)) return false;
    
    return true;
  };

  const onTouchEndHandler = () => {
    if (!touchStartX || !touchEndX || !touchStartY || !touchEndY) return;
    const distanceX = touchStartX - touchEndX;
    const distanceY = touchStartY - touchEndY;
    const isLeftSwipe = distanceX > minSwipeDistance;
    const isRightSwipe = distanceX < -minSwipeDistance;
    const isHorizontalSwipe = Math.abs(distanceX) > Math.abs(distanceY) * 1.5;
    if (isHorizontalSwipe && (isLeftSwipe || isRightSwipe)) {
      const tabs = ["all"];
      const hasArchive = relevantInvoices.some((i: any) => i.isActive === false);
      const hasPendingMe = relevantInvoices.some((i: any) => calculateCanApprove(i));
      const hasPendingPartners = relevantInvoices.some((i: any) => i.status === "pending" && (i.payerId === myEffectiveId || i.payerId === "me"));
      const hasDispute = relevantInvoices.some((i: any) => i.status === "dispute");

      if (hasArchive) tabs.push("archive");
      if (activePartnersCount > 0) tabs.push("pending_me");
      if (activePartnersCount > 0) tabs.push("pending_partners");
      if (hasDispute) tabs.push("dispute");
      
      const currentIndex = tabs.indexOf(filter);
      if (isRightSwipe && currentIndex < tabs.length - 1) {
        setFilter(tabs[currentIndex + 1]);
      } else if (isLeftSwipe && currentIndex > 0) {
        setFilter(tabs[currentIndex - 1]);
      }
    }
  };

  const handleEditSave = (e?: React.FormEvent) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!editingInvoice) {
      alert('שגיאה: לא נבחרה הוצאה לעריכה.');
      return;
    }
    if (!space) {
      alert('שגיאה: מרחב עבודה אינו פעיל.');
      return;
    }
    if (!updateInvoice) {
      alert('שגיאה: פונקציית עדכון הוצאה אינה זמינה.');
      return;
    }

    const newAmount = parseFormattedAmount(editForm.amount);
    if (isNaN(newAmount) || newAmount <= 0) {
      alert('נא להזין סכום תקין הגדול מ-0.');
      return;
    }

    // Normalize both dates to YYYY-MM-DD for accurate comparison (prevents '2.11.2026' !== '2026-11-02' false trigger)
    const normEditDate = normalizeToYMD(editForm.date) || editForm.date || '';
    const normOldDate = normalizeToYMD(editingInvoice.date) || editingInvoice.date || '';
    if (!normEditDate) {
      alert('נא להזין תאריך הוצאה תקין.');
      return;
    }
    const oldAmount = Number(editingInvoice.amount) || 0;
    const isAmountChanged = Math.abs(newAmount - oldAmount) >= 0.01;
    const isDateChanged = normEditDate !== normOldDate;

    const finalCategory = editForm.category === 'other' 
      ? (editForm.customCategory?.trim() || 'כללי') 
      : (editForm.category || 'כללי');
    const oldCategory = editingInvoice.category || 'כללי';
    const isCategoryChanged = finalCategory.trim() !== oldCategory.trim();

    const newSupplier = (editForm.supplier || '').trim() || 'כללי';
    const oldSupplier = (editingInvoice.supplier || '').trim();
    const isSupplierChanged = newSupplier !== oldSupplier;

    const newIsNoVat = Boolean(editForm.isNoVat);
    const oldIsNoVat = Boolean(editingInvoice.isNoVat);
    const isNoVatChanged = newIsNoVat !== oldIsNoVat;

    const oldSplitMode: PayerSplitMode = editingInvoice.payerSplitMode || 'single';
    const isSplitChanged =
      editSplitMode !== oldSplitMode ||
      (editSplitMode === 'single' && editPayerId && editPayerId !== editingInvoice.payerId) ||
      (editSplitMode !== 'single' && JSON.stringify(editPayerSplits) !== JSON.stringify(editingInvoice.payerSplits || {}));

    // 1. ABSOLUTE ZERO-ACTION GUARD:
    // If user clicked 'עריכה' and saved with identical values (no field was modified):
    if (!isAmountChanged && !isDateChanged && !isCategoryChanged && !isSupplierChanged && !isSplitChanged && !isNoVatChanged) {
      // Zero changes occurred! DO NOT reset approvals, DO NOT write audit logs, DO NOT notify partners!
      setEditingInvoice(null);
      return;
    }

    let payerUpdates: any = {};
    if (isSplitChanged || isAmountChanged) {
      if (editSplitMode === 'single') {
        const chosenPartner = allPartnerOptions.find(p => p.userId === editPayerId) || allPartnerOptions[0];
        payerUpdates = {
          payerId: chosenPartner?.userId || editingInvoice.payerId,
          payerName: chosenPartner?.name || editingInvoice.payerName,
          payerSplitMode: 'single',
          payerSplits: null
        };
      } else if (editSplitMode === 'all_by_shares') {
        const topUpCheck = detectJointTopUp(Math.abs(newAmount), editPayerSplits, allPartnerOptions);
        const topUpPartnerName = allPartnerOptions.find((p) => p.userId === topUpCheck.topUpPartnerId)?.name || 'שותף';
        payerUpdates = {
          payerName: topUpCheck.hasTopUp
            ? `🏦 משותף (₪${topUpCheck.jointAmount.toLocaleString('he-IL')}) + 👤 ${topUpPartnerName} (₪${topUpCheck.topUpAmount.toLocaleString('he-IL')})`
            : '🏦 כל השותפים יחד (חשבון משותף)',
          payerSplitMode: 'all_by_shares',
          payerSplits: editPayerSplits
        };
      } else if (editSplitMode === 'custom_split') {
        const cleanSplits: Record<string, number> = {};
        Object.entries(editPayerSplits || {}).forEach(([uid, val]) => {
          const num = Number(val);
          if (!isNaN(num) && num > 0) cleanSplits[uid] = Number(num.toFixed(2));
        });
        const splitLabels = Object.keys(cleanSplits).map(uid => {
          const pName = allPartnerOptions.find(p => p.userId === uid)?.name || 'שותף';
          const pct = newAmount > 0 ? Math.round((cleanSplits[uid] / Math.abs(newAmount)) * 100) : 0;
          return `${pName} (${pct}%)`;
        });
        payerUpdates = {
          payerName: `⚖️ פיצול: ${splitLabels.join(' + ')}`,
          payerSplitMode: 'custom_split',
          payerSplits: cleanSplits
        };
      }
    }

    // If new custom category, save to space customCategories
    if (isCategoryChanged && editForm.category === 'other' && editForm.customCategory?.trim()) {
      const existing = space.settings?.customCategories || [];
      if (!existing.includes(editForm.customCategory.trim()) && updateSpaceSettings) {
        updateSpaceSettings(space.id, { customCategories: [...existing, editForm.customCategory.trim()] });
      }
    }

    let approvalUpdates: Partial<any> = {};
    let logReason = '';

    // Check OCR contradiction ONLY if the user ACTUALLY changed the amount
    const ocrExtractedAmount = editingInvoice.ocrData?.amount ? Number(editingInvoice.ocrData.amount) : null;
    const isContradictingOcr = isAmountChanged && ocrExtractedAmount !== null && !isNaN(ocrExtractedAmount) && Math.abs(newAmount - ocrExtractedAmount) >= 0.01;

    // Financial integrity check: ONLY if the amount, date, or payer split was ACTUALLY changed in a shared space, reset approvals!
    if (isAmountChanged || isDateChanged || isSplitChanged) {
      logReason = `שינוי פיננסי: ${isAmountChanged ? `סכום שונה מ-₪${oldAmount} ל-₪${newAmount}` : ''}${isDateChanged ? ` | תאריך שונה מ-${normOldDate} ל-${normEditDate}` : ''}${isSplitChanged ? ' | עודכן אופן חלוקת התשלום בין השותפים' : ''}`;
      if (isContradictingOcr) {
        logReason += ` [⚠️ סתירה מול סריקת OCR: ₪${ocrExtractedAmount}]`;
      }
      if (activePartnersCount > 0) {
        approvalUpdates = {
          status: 'pending',
          approvalsReceived: 0,
          approvedBy: [],
          previousAmount: oldAmount,
          isOcrMismatched: isContradictingOcr
        };
        logReason += ' | ⚠️ נדרש אימות ואישור שותפים מחדש עקב שינוי נתונים מהותי';
      }
    } else {
      // Cosmetic change only (supplier spelling or category changed, but amount and date are untouched):
      // Keep existing approvals intact! DO NOT reset status!
      logReason = `עודכנו פרטים כלליים: ${isSupplierChanged ? `ספק: "${newSupplier}" (היה "${oldSupplier}")` : ''}${isCategoryChanged ? ` | קטגוריה: "${finalCategory}"` : ''}${isNoVatChanged ? ` | סטטוס מע״מ עודכן ל-${newIsNoVat ? 'ללא מע״מ' : 'כולל מע״מ'}` : ''}`;
    }
    
    updateInvoice(
      space.id, 
      editingInvoice.id, 
      { 
        amount: newAmount, 
        supplier: newSupplier,
        date: editForm.date,
        category: finalCategory,
        isNoVat: newIsNoVat,
        isOcrMismatched: isContradictingOcr,
        ...payerUpdates,
        ...approvalUpdates
      },
      user?.realName || user?.id || 'me',
      logReason
    );
    setEditingInvoice(null);
  };

  const handleApprove = (inv: any) => {
    if (!space || !updateInvoice) return;
    const currentApprovedBy = inv.approvedBy || [];
    if (user?.id && !currentApprovedBy.includes(user.id)) {
      const newApprovedBy = [...currentApprovedBy, user.id];
      const newApprovalsReceived = (inv.approvalsReceived || 0) + 1;
      const newStatus = newApprovalsReceived >= inv.approvalsNeeded ? 'approved' : 'pending';
      recordTelemetryAction('invoiceApprove');
      updateInvoice(space.id, inv.id, {
        approvalsReceived: newApprovalsReceived,
        approvedBy: newApprovedBy,
        status: newStatus
      });
    }
  };

  const handleReject = (inv: any) => {
    if (!space || !updateInvoice) return;
    
    const reason = window.prompt("אנא ציין את סיבת הדחייה/המחלוקת (המידע יופיע בלוג ובצ'אט כהודעה):", "");
    if (reason === null) return; 
    
    const myName = user?.realName || user?.id || 'שותף';
    const detailMsg = reason.trim() ? `סיבה: "${reason.trim()}"` : "ללא פירוט.";
    const invoiceName = inv.supplier || "ספק כללי";
    const invoiceAmt = inv.amount || 0;

    let memberIdTarget = '';
    let fromRole: 'creator' | 'partner' = 'partner';
    if (isCreatorMe) {
       memberIdTarget = inv.payerId; 
       fromRole = 'creator';
    } else {
       memberIdTarget = myEffectiveId; 
       fromRole = 'partner'; 
    }

    const msgText = `[הודעת מערכת]: המשתמש "${myName}" דחה את ההוצאה "${invoiceName}" ע"ס ₪${invoiceAmt}. ${detailMsg}\nההוצאה הוקפאה והועברה לטאב 'בבירור'.`;
    let chatMessage = undefined;
    if (memberIdTarget && memberIdTarget !== 'me' && memberIdTarget !== space.creatorId && memberIdTarget !== space.createdBy) {
      chatMessage = { targetMemberId: memberIdTarget, text: msgText, from: fromRole };
    }

    updateInvoice(
      space.id, 
      inv.id, 
      { status: 'dispute', rejectedBy: myName, rejectedById: myEffectiveId, rejectedReason: reason.trim() }, 
      myName, 
      `דחה/פתח מחלוקת על ההוצאה "${invoiceName}" (₪${invoiceAmt}). ${detailMsg}`,
      chatMessage
    );
  };

  const handleResubmit = (inv: any) => {
    if (!space || !updateInvoice) return;
    
    const myName = user?.realName || user?.id || 'שותף';
    const invoiceName = inv.supplier || "ספק כללי";
    const invoiceAmt = inv.amount || 0;

    let memberIdTarget = inv.rejectedById;
    if (!memberIdTarget && isCreatorMe) {
       const partner = (space.members || []).find((m: any) => m.name === inv.rejectedBy);
       if (partner) memberIdTarget = partner.userId;
    }

    let chatMessage = undefined;
    if (memberIdTarget && memberIdTarget !== 'me' && memberIdTarget !== space.creatorId && memberIdTarget !== space.createdBy) {
      chatMessage = { 
        targetMemberId: memberIdTarget, 
        text: `[הודעת מערכת]: המשתמש "${myName}" שלח מחדש את ההוצאה "${invoiceName}" ע"ס ₪${invoiceAmt} לאישור (לאחר שהייתה במחלוקת).`, 
        from: isCreatorMe ? 'creator' : 'partner' 
      };
    }

    updateInvoice(
      space.id, 
      inv.id, 
      { status: 'pending', rejectedBy: null, rejectedReason: null, rejectedById: null, wasDisputed: true }, 
      myName, 
      `שלח שוב לאישור את ההוצאה "${invoiceName}" (₪${invoiceAmt}) שהייתה במחלוקת.`,
      chatMessage as any
    );
  };




  const handleShareInvoice = async (inv: any) => {
    const targetUrl = inv.rawPdfUrl || inv.attachmentUrl;
    if (!targetUrl) return;
    const invTitle = `invoice_${inv.supplier || 'general'}${inv.rawPdfUrl ? '_signed' : ''}`;
    const docType = inv.rawPdfUrl || String(targetUrl).toLowerCase().includes('.pdf') ? 'pdf' : 'document';
    try {
      await shareDocument(targetUrl, invTitle, {
        mode: 'pdf_pages',
        docType,
        rawPdfUrl: inv.rawPdfUrl,
        pages: Array.isArray(inv.pages) && inv.pages.length > 0 ? inv.pages : undefined,
      });
    } catch (e: any) {
      if (e?.name === 'AbortError' || e?.originalName === 'AbortError') return;
      console.warn('Invoice native share unavailable, downloading as standard PDF:', e);
      await downloadDocument(targetUrl, invTitle, {
        docType,
        rawPdfUrl: inv.rawPdfUrl,
        pages: Array.isArray(inv.pages) && inv.pages.length > 0 ? inv.pages : undefined,
      });
    }
  };

  const getInvoiceApprovalMeta = (inv: any) => {
    if (inv.status === 'approved') return { waitingText: null, effectiveApprovalsNeeded: inv.approvalsNeeded || 1, isAutoApprovedPast: false, uniqueWaitingFor: [] };
    
    if (inv.type === 'transfer') {
      const targetId = inv.targetId;
      if (!targetId) return { waitingText: 'המקבל', effectiveApprovalsNeeded: 1, isAutoApprovedPast: false, uniqueWaitingFor: ['המקבל'] };
      if (targetId === user?.id || targetId === myEffectiveId) return { waitingText: 'אותך (לאישורך)', effectiveApprovalsNeeded: 1, isAutoApprovedPast: false, uniqueWaitingFor: ['אותך (לאישורך)'] };
      const targetName = targetId === space.creatorId ? (space.createdBy || 'יוצר המרחב') : space.members?.find((m: any) => m.userId === targetId)?.name || 'השותף';
      return { waitingText: targetName, effectiveApprovalsNeeded: 1, isAutoApprovedPast: false, uniqueWaitingFor: [targetName] };
    }

    const creatorId = space.creatorId || (space.masterKey ? 'creator_master' : space.createdBy);
    const creatorName = space.creatorName || (isCreatorMe ? (user?.realName || user?.nickname || 'יוצר המרחב') : space.createdBy || 'יוצר המרחב');
    const creatorObj = { userId: creatorId, name: creatorName };

    const allValidMembers = (space.members || []).filter((m: any) => m.isActive !== false && (m.status === 'active' || m.status === 'pending' || m.status === 'extension_requested'));
    const pendingInviteMembers = (space.pendingInvites || []).map((pi: any) => ({
      userId: pi.token,
      name: pi.name || 'שותף מוזמן'
    }));

    const everyone = [creatorObj, ...allValidMembers, ...pendingInviteMembers];
    const excluded = inv.excludedMembers || [];
    const approvedBy = inv.approvedBy || [];

    const participating = everyone.filter((m: any) => !excluded.includes(m.userId) && m.userId !== 'treasury_virtual');

    const waitingFor = participating.filter((m: any) => {
      if (m.userId === inv.payerId) return false;
      if (m.userId === 'me') return false;
      if (isCreatorMe && inv.payerId === space.creatorId && m.userId === creatorId) return false;
      if (approvedBy.includes(m.userId)) return false;
      return true;
    }).map((m: any) => {
      if (m.userId === user?.id || m.userId === myEffectiveId) return 'את/ה';
      return m.name || 'שותף';
    }).filter(Boolean);

    const uniqueWaitingFor = Array.from(new Set(waitingFor));
    const waitingText = uniqueWaitingFor.length > 0 ? uniqueWaitingFor.join(', ') : null;

    const effectiveApprovalsNeeded = Math.max(1, Math.min(inv.approvalsNeeded || 1, participating.length));
    const isAutoApprovedPast = uniqueWaitingFor.length === 0 && (excluded.length > 0 || participating.length <= 1) && inv.status === 'pending';

    return {
      waitingText,
      effectiveApprovalsNeeded,
      isAutoApprovedPast,
      uniqueWaitingFor
    };
  };

  const getPendingApproversText = (inv: any) => {
    return getInvoiceApprovalMeta(inv).waitingText;
  };


  const renderExpandedDetails = (inv: any) => {
    return (
                <div style={{ padding: '1rem', borderTop: '1px solid var(--border-light)', background: 'var(--bg-main)' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                    
                    <div style={{ flex: '1 1 100%', marginBottom: '-0.5rem' }}><h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary)' }}>{inv.supplier || (inv.type === 'income' ? inv.clientName : '') || 'עסק/לקוח'}</h3></div>

                    {/* Transparent Payment Funding Breakdown (Joint + Private Top-Up or Custom Split) */}
                    {inv.type !== 'transfer' && inv.type !== 'income' && inv.payerSplits && typeof inv.payerSplits === 'object' && Object.keys(inv.payerSplits).length > 0 && (() => {
                      const topUpInfo = inv.payerSplitMode === 'all_by_shares'
                        ? detectJointTopUp(Math.abs(Number(inv.amount || 0)), inv.payerSplits, allPartnerOptions)
                        : null;
                      const topUpPartner = topUpInfo?.hasTopUp
                        ? allPartnerOptions.find((p) => p.userId === topUpInfo.topUpPartnerId)
                        : null;
                      const totalPctSum = allPartnerOptions.reduce((acc, p) => acc + (p.defaultSharePct || 0), 0) || 100;
                      const topUpCredit = topUpInfo?.hasTopUp && topUpPartner
                        ? Number((topUpInfo.topUpAmount * (1 - (topUpPartner.defaultSharePct || 0) / totalPctSum)).toFixed(2))
                        : 0;

                      return (
                        <div
                          style={{
                            flex: '1 1 100%',
                            background: topUpInfo?.hasTopUp ? '#eff6ff' : '#f8fafc',
                            border: topUpInfo?.hasTopUp ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                            borderRadius: '12px',
                            padding: '0.7rem 0.85rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.35rem',
                            fontSize: '0.82rem',
                          }}
                        >
                          <div style={{ fontWeight: 800, color: topUpInfo?.hasTopUp ? '#1e3a8a' : '#334155', fontSize: '0.8rem' }}>
                            {topUpInfo?.hasTopUp ? '🏦 פירוט מימון (חשבון משותף + השלמה פרטית)' : '⚖️ פירוט משלמים על הוצאה זו'}
                          </div>

                          {topUpInfo?.hasTopUp && topUpPartner ? (
                            <>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#334155' }}>
                                <span>🏦 מהחשבון המשותף:</span>
                                <span dir="ltr" style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>
                                  ₪{topUpInfo.jointAmount.toLocaleString('he-IL', { maximumFractionDigits: 2 })}
                                </span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#1d4ed8', fontWeight: 700 }}>
                                <span>
                                  👤 השלמה פרטית (<bdi>{topUpPartner.name}</bdi>):
                                </span>
                                <span dir="ltr" style={{ fontWeight: 900, whiteSpace: 'nowrap' }}>
                                  ₪{topUpInfo.topUpAmount.toLocaleString('he-IL', { maximumFractionDigits: 2 })}
                                </span>
                              </div>
                              {topUpCredit > 0 && (
                                <div
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    borderTop: '1px dashed #bfdbfe',
                                    paddingTop: '0.3rem',
                                    marginTop: '0.1rem',
                                    color: '#047857',
                                    fontWeight: 800,
                                  }}
                                >
                                  <span>
                                    💡 מגיע ל-<bdi>{topUpPartner.name}</bdi> בהתחשבנות:
                                  </span>
                                  <span dir="ltr" style={{ whiteSpace: 'nowrap' }}>
                                    +₪{topUpCredit.toLocaleString('he-IL', { maximumFractionDigits: 2 })}
                                  </span>
                                </div>
                              )}
                            </>
                          ) : null}

                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', paddingTop: topUpInfo?.hasTopUp ? '0.2rem' : 0 }}>
                            {Object.entries(inv.payerSplits).map(([uid, val]) => {
                              const numVal = Number(val) || 0;
                              if (numVal <= 0) return null;
                              const pName =
                                allPartnerOptions.find((p) => p.userId === uid)?.name ||
                                allUsers.find((u) => u.id === uid)?.name ||
                                'שותף';
                              return (
                                <span
                                  key={uid}
                                  style={{
                                    background: '#ffffff',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '999px',
                                    padding: '2px 8px',
                                    fontSize: '0.73rem',
                                    fontWeight: 700,
                                    color: '#0f172a',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                  }}
                                >
                                  <bdi>{pName}</bdi>:
                                  <span dir="ltr" style={{ fontWeight: 800, color: '#059669' }}>
                                    ₪{numVal.toLocaleString('he-IL', { maximumFractionDigits: 2 })}
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                    {/* Action Details for Transfers and Incomes */}
                    {(inv.type === 'transfer' || inv.type === 'income') && (
                      <div style={{ flex: '1 1 100%', padding: '0.75rem', background: 'var(--bg-card)', borderRadius: '12px', border: '1px dashed var(--border-light)' }}>
                        <h4 style={{ margin: '0 0 0.5rem 0', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>פרטי הפעולה:</h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.95rem' }}>
                          <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <strong style={{ minWidth: '70px' }}>{inv.type === 'income' ? 'מקור הכנסה:' : 'הועבר מאת:'}</strong>
                            <span>{inv.type === 'income' ? (inv.supplier || inv.clientName || 'עסק/לקוח') : (allUsers.find(u => u.id === inv.payerId)?.name || inv.payerName || 'לא ידוע')}</span>
                          </div>
                          <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <strong style={{ minWidth: '70px' }}>התקבל אצל:</strong>
                            <span style={{ color: '#10b981', fontWeight: 'bold' }}>{allUsers.find(u => u.id === inv.targetId)?.name || (inv.targetId === 'virtual_treasury_member' ? 'קופה כללית' : 'קופה / לא ידוע')}</span>
                          </div>
                          {inv.note && (
                            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
                              <strong style={{ minWidth: '70px' }}>הערה:</strong>
                              <span>{inv.note}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Left Side: Invoice Image */}
                    {inv.hasAttachment && inv.attachmentUrl ? (
                      <div style={{ flex: '1 1 200px', maxWidth: '300px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.35rem' }}>
                          <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: 'bold' }}>חשבונית / קבלה סרוקה:</p>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            {inv.rawPdfUrl && (
                              <a 
                                href={inv.rawPdfUrl}
                                target="_blank"
                                rel="noreferrer"
                                download={`original_${inv.supplier || 'invoice'}.pdf`}
                                onClick={(e) => e.stopPropagation()}
                                style={{ 
                                  background: '#eff6ff', 
                                  color: '#2563eb', 
                                  border: '1px solid #bfdbfe',
                                  borderRadius: '6px',
                                  padding: '2px 6px',
                                  fontSize: '0.75rem', 
                                  fontWeight: 800, 
                                  textDecoration: 'none',
                                  display: 'flex', 
                                  alignItems: 'center', 
                                  gap: '0.2rem' 
                                }}
                                title="הורד מסמך מקור חתום דיגיטלית לצורכי מס"
                              >
                                📄 מקור חתום
                              </a>
                            )}
                            <button onClick={() => handleShareInvoice(inv)} style={{ background: 'none', border: 'none', color: '#3b82f6', fontSize: '0.85rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                              📤 שתף (PDF)
                            </button>
                            {hasFileShare && (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const isPdf = inv.attachmentUrl?.toLowerCase().includes('.pdf');
                                    setExternalShareInvoiceItem({
                                      id: inv.id,
                                      spaceId: space.id,
                                      name: `חשבונית - ${inv.supplier || 'ספק'} (₪${inv.amount || 0})`,
                                      type: 'file',
                                      parentId: null,
                                      url: inv.attachmentUrl,
                                      thumbnailUrl: !isPdf ? inv.attachmentUrl : undefined,
                                      pages: inv.attachmentPages || [inv.attachmentUrl],
                                      fileType: isPdf ? 'pdf' : 'image',
                                      size: 0,
                                      createdAt: Date.now(),
                                      createdBy: user?.id || 'user',
                                      creatorName: user?.realName || 'משתמש',
                                      shareLink: inv.shareLink
                                    });
                                  }}
                                  style={{ background: '#eff6ff', border: '1px solid #bfdbfe', color: '#2563eb', borderRadius: '6px', padding: '2px 6px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.2rem' }}
                                  title="צור קישור שיתוף חיצוני מאובטח לחשבונית זו"
                                >
                                  🔗 קישור
                                </button>
                                <button
                                  type="button"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const existingItems: FileShareItem[] = Array.isArray(space.fileShareItems) ? [...space.fileShareItems] : [];
                                    if (existingItems.some(i => !i.deletedAt && i.linkedSourceId === inv.id)) {
                                      alert('החשבונית כבר משויכת לקיר השיתוף!');
                                      return;
                                    }
                                    const isPdf = inv.attachmentUrl?.toLowerCase().includes('.pdf');
                                    const now = Date.now();
                                    const newItem: FileShareItem = {
                                      id: `wall_inv_${inv.id}_${now}`,
                                      spaceId: space.id,
                                      name: `חשבונית - ${inv.supplier || 'ספק'} (₪${inv.amount || 0})`,
                                      type: 'file',
                                      parentId: null,
                                      url: inv.attachmentUrl,
                                      thumbnailUrl: !isPdf ? inv.attachmentUrl : undefined,
                                      pages: inv.attachmentPages || [inv.attachmentUrl],
                                      fileType: isPdf ? 'pdf' : 'image',
                                      size: 0,
                                      createdAt: now,
                                      createdBy: user?.id || 'user',
                                      creatorName: user?.realName || 'משתמש',
                                      linkedSourceId: inv.id,
                                      linkedSourceType: 'invoice'
                                    };
                                    if (updateFileShareItems) {
                                      await updateFileShareItems(space.id, [...existingItems, newItem]);
                                      alert('החשבונית שויכה לקיר השיתוף בהצלחה (0 נפח כפול)!');
                                    }
                                  }}
                                  style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', color: '#7c3aed', borderRadius: '6px', padding: '2px 6px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.2rem' }}
                                  title="שייך חשבונית זו לקיר השיתוף המרוכז (ללא שכפול נפח)"
                                >
                                  📤 לקיר שיתוף
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                        <div 
                          onClick={() => {
                            if (inv.attachmentPages && inv.attachmentPages.length > 1) {
                              setViewerDoc({
                                id: inv.id,
                                title: inv.supplier || 'חשבונית',
                                url: inv.attachmentUrl,
                                pages: inv.attachmentPages,
                              });
                            } else if (inv.attachmentUrl.includes('.pdf') || inv.attachmentUrl.startsWith('data:application/pdf')) {
                              window.open(inv.attachmentUrl, '_blank');
                            } else {
                              setPreviewImage(inv.attachmentUrl);
                            }
                          }}
                          style={{ width: '100%', height: '150px', background: 'var(--bg-card)', borderRadius: '12px', border: '1px solid var(--border-light)', overflow: 'hidden', cursor: 'pointer', position: 'relative' }}
                        >
                          {inv.attachmentUrl.includes('.pdf') || inv.attachmentUrl.startsWith('data:application/pdf') ? (
                            <PdfThumbnail url={inv.attachmentUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <img 
                              src={inv.attachmentUrl} 
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                              alt="חשבונית סרוקה" 
                              onError={(e) => {
                                const target = e.currentTarget;
                                target.style.display = 'none';
                                const parent = target.parentElement;
                                if (parent) {
                                  parent.style.display = 'flex';
                                  parent.style.flexDirection = 'column';
                                  parent.style.alignItems = 'center';
                                  parent.style.justifyContent = 'center';
                                  parent.style.background = '#f8fafc';
                                  parent.innerHTML = '<span style="font-size: 2.2rem">🧾</span><span style="font-size: 0.75rem; color: #475569; font-weight: bold; margin-top: 4px;">לחץ לפתיחת קובץ</span>';
                                }
                              }}
                            />
                          )}
                          <div style={{ position: 'absolute', bottom: '0.5rem', right: '0.5rem', background: 'rgba(0,0,0,0.6)', color: 'white', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem' }}>🔍 הגדל</div>
                        </div>
                      </div>
                    ) : (
                      <div style={{ flex: '1 1 200px', maxWidth: '300px', padding: '1rem', border: '1px dashed #3b82f6', borderRadius: '12px', color: '#3b82f6', fontSize: '0.9rem', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.75rem', background: 'rgba(59, 130, 246, 0.05)', position: 'relative' }}>
                        {false ? (null) : (
                          <>
                            <span style={{ fontWeight: 'bold' }}>לא צורפה קבלה או חשבונית.</span>
                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                              <button onClick={(e) => { e.stopPropagation(); setRetroScanInvoice(inv); }} style={{ background: '#3b82f6', color: 'white', border: 'none', padding: '0.5rem 0.85rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem', boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)', fontSize: '0.82rem' }}>
                                <span>📷 צלם או ייבא</span>
                              </button>
                              <button onClick={(e) => { e.stopPropagation(); setMatchModalExpense(inv); }} style={{ background: '#16a34a', color: 'white', border: 'none', padding: '0.5rem 0.85rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem', boxShadow: '0 4px 12px rgba(22, 163, 74, 0.3)', fontSize: '0.82rem' }}>
                                <span>🔗 התאם ממחסן</span>
                              </button>
                            </div>
                            {retroScanInvoice?.id === inv.id && typeof document !== 'undefined' && createPortal(<div onClick={(e) => e.stopPropagation()}><ScannerModal hasFinance maxBytes={DOCUMENT_MAX_BYTES} onClose={() => setRetroScanInvoice(null)} onComplete={handleRetroScanComplete} /></div>, document.body)}
                          </>
                        )}
                      </div>
                    )}
                    <div style={{ flex: '2 1 260px', minWidth: 0, width: '100%', maxWidth: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                      {/* Supporting Non-Accounting Documents (Bank Transfer Confirmation / Delivery Note) — 100% transparent to calculations, Excel, ZIP & missing-invoice warning! */}
                      {updateInvoice && (
                        <InvoiceSupportingDocsStrip
                          spaceId={space.id}
                          invoiceId={inv.id}
                          docs={Array.isArray(inv.supportingDocs) ? inv.supportingDocs : []}
                          uploadedByName={user?.realName || user?.nickname || 'שותף'}
                          compact
                          onChangeDocs={(nextDocs) => {
                            updateInvoice(
                              space.id,
                              inv.id,
                              { supportingDocs: nextDocs },
                              user?.realName || 'שותף',
                              nextDocs.length > (inv.supportingDocs?.length || 0)
                                ? 'צורפה אסמכתא / אישור העברה (מסמך נלווה)'
                                : 'הוסר מסמך נלווה'
                            );
                          }}
                          onPreviewDoc={(doc) => {
                            const isPdf = doc.mimeType === 'application/pdf' || doc.url.toLowerCase().includes('.pdf');
                            if (isPdf) {
                              window.open(doc.url, '_blank', 'noopener,noreferrer');
                            } else {
                              setPreviewImage(doc.url);
                            }
                          }}
                        />
                      )}
                      <div>
                        {(() => {
                        const meta = getInvoiceApprovalMeta(inv);
                        const isActuallyApproved = inv.status === 'approved' || meta.isAutoApprovedPast;
                        const neededCount = meta.effectiveApprovalsNeeded;

                        return (
                          <>
                            <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.9rem', fontWeight: 'bold' }}>
                              סטטוס אישורים ({isActuallyApproved ? neededCount : (inv.approvalsReceived || 0)} מתוך {neededCount}):
                            </p>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                              {isActuallyApproved ? (
                                <span style={{ color: '#10b981', fontSize: '0.9rem', fontWeight: 'bold' }}>
                                  ✅ מאושר {meta.isAutoApprovedPast ? '(שותפים פטורים מהוצאת עבר)' : ''}
                                </span>
                              ) : inv.status === 'dispute' ? (
                                <div style={{ background: '#fee2e2', padding: '0.75rem', borderRadius: '8px', border: '1px solid #fecdd3', width: '100%' }}>
                                  <div style={{ color: '#991b1b', fontSize: '0.9rem', fontWeight: 'bold', marginBottom: '0.25rem' }}>❌ נדחה / במחלוקת</div>
                                  {inv.rejectedBy && <div style={{ fontSize: '0.85rem', color: '#991b1b' }}><strong>נדחה ע"י:</strong> {inv.rejectedBy}</div>}
                                  {inv.rejectedReason && <div style={{ fontSize: '0.85rem', color: '#991b1b', marginTop: '0.2rem' }}><strong>סיבה:</strong> {inv.rejectedReason}</div>}
                                  {updateInvoice && (inv.payerId === myEffectiveId || inv.payerId === 'me' || (isCreatorMe && (inv.payerId === space.creatorId || inv.payerId === space.createdBy))) && (
                                    <button onClick={() => handleResubmit(inv)} style={{ marginTop: '0.5rem', background: 'white', color: '#991b1b', border: '1px solid #fecdd3', padding: '0.4rem 0.8rem', borderRadius: '16px', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                      🔄 שלח שוב לאישור
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', width: '100%' }}>
                                  <span style={{ color: '#92400e', fontSize: '0.82rem', fontWeight: 800, background: '#fef3c7', padding: '0.42rem 0.65rem', borderRadius: '10px', border: '1px solid #fde68a', lineHeight: 1.4 }}>
                                    ⏳ ממתין לאישור{meta.waitingText ? ` של ${meta.waitingText}` : ''} ({inv.approvalsReceived || 0} מתוך {neededCount})
                                  </span>
                                  {inv.wasDisputed && (
                                    <span style={{ color: '#991b1b', fontSize: '0.75rem', background: '#fee2e2', padding: '0.25rem 0.5rem', borderRadius: '8px', border: '1px solid #fecdd3' }}>
                                      ⚠️ הוצאה זו הייתה במחלוקת בעבר ותוקנה/נשלחה שוב.
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </>
                        );
                      })()}
                      </div>
                      
                      {/* Deletion Request Banner */}
                      {inv.deletionRequest && inv.deletionRequest.status === 'pending' && (() => {
                        const req = inv.deletionRequest;
                        const isRequester = req.requestedById === myEffectiveId;
                        const needsMyApproval = (req.approversNeeded || []).includes(myEffectiveId) && !(req.approversAgreed || []).includes(myEffectiveId);
                        
                        return (
                          <div style={{ background: '#fff1f2', border: '1.5px solid #fecdd3', borderRadius: '12px', padding: '0.75rem', marginBottom: '0.75rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#be123c', fontWeight: 800, fontSize: '0.88rem' }}>
                              <span>🗑️</span>
                              <span>בקשת מחיקת חשבונית מאושרת</span>
                            </div>
                            <div style={{ fontSize: '0.8rem', color: '#881337', marginTop: '0.25rem' }}>
                              מבקש המחיקה: <strong>{req.requestedBy}</strong> {isRequester ? '(אתה)' : ''}
                            </div>
                            {req.reason && (
                              <div style={{ fontSize: '0.78rem', color: '#9f1239', marginTop: '0.2rem', fontStyle: 'italic' }}>
                                נימוק: "{req.reason}"
                              </div>
                            )}
                            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.35rem' }}>
                              אישרו עד כה: {req.approversAgreed?.length || 0} מתוך {req.approversNeeded?.length || 0} שותפים מאשרים.
                            </div>

                            {needsMyApproval && (
                              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem' }}>
                                <button
                                  type="button"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    if (window.confirm('האם לאשר את מחיקת החשבונית המאושרת והעברתה לארכיון?')) {
                                      await respondToInvoiceDeletionRequest(space.id, inv.id, myEffectiveId, true);
                                    }
                                  }}
                                  style={{ flex: 1, padding: '0.5rem', background: '#e11d48', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}
                                >
                                  ✅ אשר מחיקה
                                </button>
                                <button
                                  type="button"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const reason = window.prompt('נא להזין סיבת דחייה:');
                                    if (reason !== null) {
                                      await respondToInvoiceDeletionRequest(space.id, inv.id, myEffectiveId, false, reason);
                                    }
                                  }}
                                  style={{ flex: 1, padding: '0.5rem', background: 'white', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '8px', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
                                >
                                  ❌ דחה בקשה
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Action Buttons */}
                      <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto' }}>
                        {updateInvoice && calculateCanApprove(inv) && (
                          <button onClick={() => handleApprove(inv)} style={{ flex: 1, padding: '0.75rem', background: '#10b981', color: 'white', border: 'none', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                            ✅ {inv.type === 'transfer' ? 'אשר קבלת תשלום' : 'אשר הוצאה זו'}
                          </button>
                        )}
                        {calculateCanApprove(inv) && activePartnersCount > 0 && (
                          <button onClick={() => handleReject(inv)} style={{ flex: 1, padding: '0.75rem', background: '#ef4444', color: 'white', border: 'none', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                            {inv.type === 'transfer' ? 'פתח מחלוקת' : 'דחה / פתח מחלוקת'}
                          </button>
                        )}
                        {updateInvoice && (inv.payerId === myEffectiveId || inv.payerId === 'me') && inv.status === 'pending' && activePartnersCount > 0 && (
                          <button onClick={() => {
                            if (updateInvoice && space) {
                              updateInvoice(space.id, inv.id, { nudgedAt: Date.now() }, user?.realName || user?.id || 'me', `שלח/ה נדנוד לשותפים לאישור הוצאה מול '${inv.supplier}'`);
                              alert('התזכורת נשלחה בהצלחה! השותפים יראו התראה אדומה בולטת.');
                            }
                          }} style={{ flex: 1, padding: '0.75rem', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                            שלח נדנוד לאישור
                          </button>
                        )}
                        {(inv.payerId === myEffectiveId || inv.payerId === 'me') && (
                          <div style={{ display: 'flex', gap: '0.5rem', flex: 1 }}>
                            {inv.isActive === false ? (
                              <button onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (updateInvoice && space) {
                                  const details = `שחזר/ה את ההוצאה מול הספק '${inv.supplier}' על סך ₪${inv.amount?.toLocaleString()}`;
                                  updateInvoice(space.id, inv.id, { isActive: true }, user?.realName || user?.id || 'me', details);
                                }
                              }} style={{ flex: 1, padding: '0.75rem', background: '#10b981', color: 'white', border: 'none', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                                ↩️ שחזור הוצאה מבוטלת
                              </button>
                            ) : (
                              <>
                                <button onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  if (editingInvoice?.id === inv.id) {
                                    setEditingInvoice(null);
                                  } else {
                                    setEditingInvoice(inv);
                                    let d = normalizeToYMD(inv.date || '') || inv.date || '';
                                    if (d.includes('.')) {
                                      const parts = d.split('.');
                                      if (parts.length === 3) d = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
                                    } else if (d.includes('/')) {
                                      const parts = d.split('/');
                                      if (parts.length === 3) d = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
                                    }
                                    const standardCategories = ['כללי', 'רכבים ותחבורה', 'תקשורת', 'חומרים', 'הנהלת חשבונות', ...(space.settings?.customCategories || [])];
                                    const isStandard = standardCategories.includes(inv.category || '');
                                      setEditForm({
                                        amount: inv.amount !== null && inv.amount !== undefined ? String(inv.amount) : '',
                                        supplier: inv.supplier || '',
                                        date: d,
                                        category: isStandard ? (inv.category || 'כללי') : (inv.category ? 'other' : 'כללי'),
                                        customCategory: !isStandard && inv.category ? inv.category : '',
                                        isNoVat: Boolean(inv.isNoVat)
                                      });
                                      setEditPayerId(inv.payerId === 'me' ? (space?.creatorId || 'me') : (inv.payerId || space?.creatorId || 'me'));
                                      setEditSplitMode(inv.payerSplitMode || (inv.payerSplits && Object.keys(inv.payerSplits).length > 0 ? 'custom_split' : 'single'));
                                      setEditPayerSplits(inv.payerSplits || {});
                                    }
                                  }} style={{ flex: 1, padding: '0.75rem', background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border-light)', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
                                  ✏️ {editingInvoice?.id === inv.id ? 'סגור עריכה' : 'עריכה'}
                                </button>
                                {(() => {
                                  const createdAtTime = inv.createdAt ? new Date(inv.createdAt).getTime() : 0;
                                  const twoHoursMs = 2 * 60 * 60 * 1000;
                                  const msElapsed = Date.now() - createdAtTime;
                                  const isWithinTwoHours = createdAtTime > 0 && msElapsed < twoHoursMs;
                                  const totalMinutesLeft = Math.max(1, Math.ceil((twoHoursMs - msElapsed) / 60000));
                                  const hrsLeft = Math.floor(totalMinutesLeft / 60);
                                  const minsLeft = totalMinutesLeft % 60;
                                  const timeLeftStr = hrsLeft > 0 
                                    ? `${hrsLeft} שע' ${minsLeft > 0 ? `ו-${minsLeft} דק'` : ''}`.trim() 
                                    : `${minsLeft} דק'`;
                                  const isApprovedByOthers = (inv.approvedBy || []).some((id: string) => id !== myEffectiveId && id !== user?.id && id !== 'me');
                                  const canDirectDelete = isWithinTwoHours && !isApprovedByOthers;

                                  return (
                                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                      <button onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();

                                        if (!canDirectDelete && activePartnersCount > 0) {
                                          setDeletionRequestModal({
                                            isOpen: true,
                                            invoice: inv,
                                            reason: ''
                                          });
                                          return;
                                        }

                                        const confirmMsg = canDirectDelete 
                                          ? `ההוצאה הועלתה לאחרונה (נותרו ${timeLeftStr} לחלון הביטול). האם לבטל אותה ישירות ולהעבירה לארכיון?`
                                          : 'האם אתה בטוח שברצונך לבטל הוצאה זו? היא תעבור לארכיון.';

                                        if (window.confirm(confirmMsg)) {
                                          if (updateInvoice && space) {
                                            const details = `ביטל/ה את ההוצאה מול ספק '${inv.supplier}' על סך ₪${inv.amount?.toLocaleString()} והעביר/ה לארכיון`;
                                            updateInvoice(space.id, inv.id, { isActive: false }, user?.realName || user?.id || 'me', details);
                                          } else {
                                            alert('שגיאה. נסה שוב מאוחר יותר');
                                          }
                                        }
                                      }} style={{
                                        width: '100%',
                                        padding: '0.75rem',
                                        background: canDirectDelete ? '#fee2e2' : '#f8fafc',
                                        color: canDirectDelete ? '#991b1b' : '#64748b',
                                        border: canDirectDelete ? 'none' : '1px solid #cbd5e1',
                                        borderRadius: '12px',
                                        fontWeight: 'bold',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '0.35rem'
                                      }}>
                                        <span>{canDirectDelete ? '🗑️ מחיקה מהירה' : '🛡️ בקש מחיקה משותפים'}</span>
                                      </button>
                                      {canDirectDelete ? (
                                        <span style={{ fontSize: '0.7rem', color: '#b91c1c', textAlign: 'center', fontWeight: 600 }}>
                                          {`⏱️ נותרו ${timeLeftStr} למחיקה עצמאית`}
                                        </span>
                                      ) : activePartnersCount > 0 && (
                                        <span style={{ fontSize: '0.7rem', color: '#64748b', textAlign: 'center' }}>
                                          🔒 נעול - מחייב אישור שותפים
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Edit Form Modal */}
                    {editingInvoice?.id === inv.id && (
                      <div style={{ padding: '1rem', borderTop: '1px solid var(--border-light)', background: 'var(--bg-main)', borderBottomLeftRadius: '16px', borderBottomRightRadius: '16px' }}>
                        <form onSubmit={handleEditSave} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                          <h4 style={{ margin: '0 0 0.5rem 0', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <span>✏️ עריכת הוצאה</span>
                          </h4>
                          
                          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            קטגוריית הוצאה
                            <select 
                              value={editForm.category} 
                              onChange={e => setEditForm({ ...editForm, category: e.target.value })}
                              style={{ padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '0.95rem', background: 'var(--bg-card)', color: 'var(--text-primary)' }}
                            >
                              <option value="כללי">כללי</option>
                              <option value="רכבים ותחבורה">רכבים ותחבורה</option>
                              <option value="תקשורת">תקשורת</option>
                              <option value="חומרים">חומרים</option>
                              <option value="הנהלת חשבונות">הנהלת חשבונות</option>
                              {(space.settings?.customCategories || []).map((cat: string) => (
                                <option key={cat} value={cat}>{cat}</option>
                              ))}
                              <option value="other">אחר (הקלד קטגוריה חדשה)...</option>
                            </select>
                          </label>

                          {editForm.category === 'other' && (
                            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                              שם הקטגוריה החדשה
                              <input 
                                type="text" 
                                placeholder="לדוגמה: ביטוחים, ציוד משרדי..." 
                                value={editForm.customCategory} 
                                onChange={e => setEditForm({ ...editForm, customCategory: e.target.value })} 
                                style={{ padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--primary)', fontSize: '0.95rem', background: 'var(--bg-card)', color: 'var(--text-primary)' }} 
                              />
                            </label>
                          )}

                          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            תאריך ההוצאה
                            <input type="date" value={editForm.date} onChange={e => setEditForm({...editForm, date: e.target.value})} style={{ padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'var(--bg-card)', color: 'var(--text-primary)' }} />
                          </label>

                          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            ספק / שם החנות
                            <input type="text" placeholder="לדוגמה: שופרסל" value={editForm.supplier} onChange={e => setEditForm({...editForm, supplier: e.target.value})} style={{ padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'var(--bg-card)', color: 'var(--text-primary)' }} />
                          </label>

                          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            סכום (₪)
                            <input
                              type="text"
                              inputMode="decimal"
                              dir="ltr"
                              placeholder="0.00"
                              value={formatAmountInputDisplay(editForm.amount)}
                              onChange={e => setEditForm({...editForm, amount: stripAmountCommas(e.target.value)})}
                              style={{ padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'var(--bg-card)', color: 'var(--text-primary)', textAlign: 'left', fontVariantNumeric: 'tabular-nums' }}
                            />
                          </label>

                          {/* NO-VAT TOGGLE IN TRANSACTION EDIT FORM */}
                          <div
                            onClick={() => setEditForm(prev => ({ ...prev, isNoVat: !prev.isNoVat }))}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.5rem 0.75rem',
                              borderRadius: '10px',
                              background: editForm.isNoVat ? '#f0fdf4' : 'var(--bg-card)',
                              border: editForm.isNoVat ? '1.5px solid #86efac' : '1px solid var(--border-light)',
                              cursor: 'pointer'
                            }}
                          >
                            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', margin: 0, fontSize: '0.84rem', fontWeight: 700, color: editForm.isNoVat ? '#15803d' : 'var(--text-primary)' }}>
                              <input
                                type="checkbox"
                                checked={editForm.isNoVat}
                                onChange={e => setEditForm({ ...editForm, isNoVat: e.target.checked })}
                                onClick={e => e.stopPropagation()}
                                style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#16a34a' }}
                              />
                              <span>הוצאה ללא מע״מ (פטור ממע״מ / מיסי מקרקעין)</span>
                            </label>
                            {editForm.isNoVat && (
                              <span style={{ fontSize: '0.7rem', fontWeight: 800, background: '#dcfce7', color: '#166534', padding: '1px 6px', borderRadius: '6px' }}>
                                ללא מע״מ
                              </span>
                            )}
                          </div>

                          {allPartnerOptions.length > 1 && inv.type !== 'transfer' && inv.type !== 'income' && (
                            <PayerSplitEditor
                              totalAmount={Number(editForm.amount) || 0}
                              allPartners={allPartnerOptions}
                              selectedPayerId={editPayerId}
                              onSelectSinglePayer={setEditPayerId}
                              splitMode={editSplitMode}
                              onChangeSplitMode={setEditSplitMode}
                              payerSplits={editPayerSplits}
                              onChangePayerSplits={setEditPayerSplits}
                              label="מי שילם? (משלם יחיד / חשבון משותף / פיצול מותאם)"
                            />
                          )}

                          {(() => {
                            const ocrAmt = inv.ocrData?.amount ? Number(inv.ocrData.amount) : null;
                            const currentInputAmt = Number(editForm.amount || 0);
                            const hasOcrConflict = ocrAmt !== null && !isNaN(ocrAmt) && Math.abs(currentInputAmt - ocrAmt) >= 0.01;

                            if (hasOcrConflict) {
                              return (
                                <div style={{ background: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: '10px', padding: '0.65rem 0.85rem', fontSize: '0.8rem', color: '#991b1b', lineHeight: 1.45 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 800, marginBottom: '0.2rem' }}>
                                    <span>⚠️</span>
                                    <span>סתירה בין הסכום שהזנת לסריקת ה-OCR המקורית:</span>
                                  </div>
                                  <div>סכום שפוענח בחשבונית: <strong>₪{ocrAmt?.toLocaleString()}</strong></div>
                                  <div>סכום שהזנת כעת: <strong>₪{currentInputAmt.toLocaleString()}</strong></div>
                                  <div style={{ fontSize: '0.74rem', color: '#b91c1c', marginTop: '0.25rem' }}>
                                    ההוצאה תסומן בחריגה, אישורי השותפים יאופסו, והם יידרשו לבדוק את צילום החשבונית לפני אישור מחדש.
                                  </div>
                                </div>
                              );
                            }

                            if (inv.hasAttachment) {
                              return (
                                <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '0.5rem 0.75rem', fontSize: '0.78rem', color: '#1e40af' }}>
                                  📎 <strong>לתשומת לבך:</strong> להוצאה זו מצורפת חשבונית. שינוי סכום או תאריך ידרוש אישור שותפים מחדש כדי להבטיח התאמה מלאה למסמך.
                                </div>
                              );
                            }

                            return null;
                          })()}

                          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                            <button type="button" onClick={() => setEditingInvoice(null)} style={{ flex: 1, padding: '0.6rem', background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: '8px', cursor: 'pointer', fontWeight: 600, color: 'var(--text-primary)' }}>ביטול</button>
                            <button 
                              type="button" 
                              onClick={() => handleEditSave()} 
                              style={{ flex: 1, padding: '0.6rem', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}
                            >
                              שמור שינויים
                            </button>
                          </div>
                        </form>
                      </div>
                    )}

                  </div>
                </div>
    );
  };

  return (
    <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEndHandler}>
      {/* Main Category Tabs */}
      {(showIncome || showTransfers) && (() => {
        const pendingExpenses = invoices.filter((i: any) => i.status === 'pending' && i.type !== 'transfer' && i.type !== 'income' && i.isActive !== false).length;
        const pendingIncomes = invoices.filter((i: any) => i.status === 'pending' && i.type === 'income' && i.isActive !== false).length;
        const pendingTransfers = invoices.filter((i: any) => i.status === 'pending' && i.type === 'transfer' && i.isActive !== false).length;
        return (
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', background: 'var(--bg-card)', padding: '0.25rem', borderRadius: '12px', boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.05)' }}>
            <button 
              onClick={() => { setTypeFilter('expense'); setFilter('all'); }} 
              style={{ flex: 1, padding: '0.6rem', borderRadius: '10px', border: 'none', background: typeFilter === 'expense' ? 'var(--primary)' : 'transparent', color: typeFilter === 'expense' ? 'white' : 'var(--text-secondary)', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: typeFilter === 'expense' ? 'var(--shadow-sm)' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
            >
              הוצאות
              {pendingExpenses > 0 && (
                <span style={{ background: typeFilter === 'expense' ? 'rgba(255,255,255,0.2)' : 'rgba(239,68,68,0.1)', color: typeFilter === 'expense' ? 'white' : '#ef4444', padding: '0.1rem 0.4rem', borderRadius: '12px', fontSize: '0.75rem' }}>{pendingExpenses}</span>
              )}
            </button>
            {(showIncome || (space?.templateId === 'rental' && space?.settings?.rentalRole !== 'tenant')) && (
              <button 
                onClick={() => { setTypeFilter('income'); setFilter('all'); }} 
                style={{ flex: 1, padding: '0.6rem', borderRadius: '10px', border: 'none', background: typeFilter === 'income' ? '#10b981' : 'transparent', color: typeFilter === 'income' ? 'white' : 'var(--text-secondary)', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: typeFilter === 'income' ? 'var(--shadow-sm)' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
              >
                הכנסות
                {pendingIncomes > 0 && (
                  <span style={{ background: typeFilter === 'income' ? 'rgba(255,255,255,0.2)' : 'rgba(239,68,68,0.1)', color: typeFilter === 'income' ? 'white' : '#ef4444', padding: '0.1rem 0.4rem', borderRadius: '12px', fontSize: '0.75rem' }}>{pendingIncomes}</span>
                )}
              </button>
            )}
            {showTransfers && (
              <button 
                onClick={() => { setTypeFilter('transfer'); setFilter('all'); }} 
                style={{ flex: 1, padding: '0.6rem', borderRadius: '10px', border: 'none', background: typeFilter === 'transfer' ? '#f59e0b' : 'transparent', color: typeFilter === 'transfer' ? 'white' : 'var(--text-secondary)', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: typeFilter === 'transfer' ? 'var(--shadow-sm)' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
              >
                העברות
                {pendingTransfers > 0 && (
                  <span style={{ background: typeFilter === 'transfer' ? 'rgba(255,255,255,0.2)' : 'rgba(239,68,68,0.1)', color: typeFilter === 'transfer' ? 'white' : '#ef4444', padding: '0.1rem 0.4rem', borderRadius: '12px', fontSize: '0.75rem' }}>{pendingTransfers}</span>
                )}
              </button>
            )}
          </div>
        );
      })()}

      {/* Filter Pills */}
      {(() => {
        const hasArchive = relevantInvoices.some((i: any) => i.isActive === false);
        const pendingMeCount = relevantInvoices.filter((i: any) => calculateCanApprove(i)).length;
        const pendingPartnersCount = relevantInvoices.filter((i: any) => i.status === "pending" && (i.payerId === myEffectiveId || i.payerId === "me")).length;
        const noReceiptCount = relevantInvoices.filter((i: any) => i.isActive !== false && !i.hasAttachment && i.type !== 'transfer' && i.type !== 'income').length;
        
        const activeFiltersCount =
          (filter !== 'all' ? 1 : 0) +
          (categoryFilter !== 'all' ? 1 : 0) +
          (memberFilter !== 'all' ? 1 : 0);

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginBottom: '0.65rem' }}>
            {/* Single-Row Apple Search + Filter + View Toggle Bar (saves ~175px above the list!) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.42rem' }}>
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: '11px',
                  padding: '0.46rem 0.68rem',
                }}
              >
                <span style={{ color: '#64748b', fontSize: '0.86rem', flexShrink: 0 }}>🔍</span>
                <input
                  type="text"
                  placeholder="חיפוש ספק, הערה או קטגוריה..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    border: 'none',
                    background: 'transparent',
                    outline: 'none',
                    fontSize: '0.86rem',
                    color: '#0f172a',
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    style={{
                      border: 'none',
                      background: '#e2e8f0',
                      color: '#475569',
                      width: '18px',
                      height: '18px',
                      borderRadius: '50%',
                      fontSize: '0.65rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    ✕
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowFiltersPanel((v) => !v)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                  padding: '0.48rem 0.68rem',
                  borderRadius: '11px',
                  border: showFiltersPanel || activeFiltersCount > 0 ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                  background: showFiltersPanel || activeFiltersCount > 0 ? '#eef2ff' : '#ffffff',
                  color: showFiltersPanel || activeFiltersCount > 0 ? '#3730a3' : '#334155',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                <span>🎛️</span>
                <span>סינון</span>
                {(activeFiltersCount > 0 || pendingMeCount > 0) && (
                  <span
                    style={{
                      background: activeFiltersCount > 0 ? '#4f46e5' : '#f59e0b',
                      color: '#ffffff',
                      fontSize: '0.66rem',
                      fontWeight: 900,
                      padding: '0 5px',
                      borderRadius: '999px',
                      lineHeight: 1.4,
                    }}
                  >
                    {activeFiltersCount > 0 ? activeFiltersCount : pendingMeCount}
                  </span>
                )}
              </button>
            </div>

            {/* Active Filter Quick Chips (shown ONLY when a filter is active & panel is closed) */}
            {!showFiltersPanel && activeFiltersCount > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                {filter !== 'all' && (
                  <span style={{ fontSize: '0.72rem', fontWeight: 800, background: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe', padding: '2px 8px', borderRadius: '999px' }}>
                    {filter === 'pending_me'
                      ? 'ממתינים לאישורי'
                      : filter === 'pending_partners'
                        ? 'ממתין לשותפים'
                        : filter === 'archive'
                          ? 'ארכיון מחוקים'
                          : 'במחלוקת'}
                  </span>
                )}
                {categoryFilter !== 'all' && (
                  <span style={{ fontSize: '0.72rem', fontWeight: 800, background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', padding: '2px 8px', borderRadius: '999px' }}>
                    קטגוריה: {categoryFilter}
                  </span>
                )}
                {memberFilter !== 'all' && (
                  <span style={{ fontSize: '0.72rem', fontWeight: 800, background: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0', padding: '2px 8px', borderRadius: '999px' }}>
                    שולם ע״י: {allUsers.find((u) => u.id === memberFilter)?.name || 'שותף'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setFilter('all');
                    setCategoryFilter('all');
                    setMemberFilter('all');
                  }}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#dc2626',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    padding: '2px 4px',
                  }}
                >
                  נקה הכל ✕
                </button>
              </div>
            )}

            {/* Collapsible Apple Filter Panel (opened on demand via 🎛️ סינון) */}
            {showFiltersPanel && (
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '14px',
                  padding: '0.72rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                }}
              >
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  <button id="finance-tab-all" type="button" onClick={() => setFilter('all')} style={{ padding: '0.34rem 0.72rem', borderRadius: '999px', border: filter === 'all' ? '1.5px solid #4f46e5' : '1px solid #cbd5e1', fontWeight: filter === 'all' ? 900 : 700, fontSize: '0.75rem', cursor: 'pointer', background: filter === 'all' ? '#eef2ff' : '#ffffff', color: filter === 'all' ? '#3730a3' : '#475569' }}>
                    הוצאות פעילות
                  </button>
                  {activePartnersCount > 0 && (
                    <button id="finance-tab-pending_me" type="button" onClick={() => setFilter('pending_me')} style={{ padding: '0.34rem 0.72rem', borderRadius: '999px', border: filter === 'pending_me' ? '1.5px solid #4f46e5' : '1px solid #cbd5e1', background: filter === 'pending_me' ? '#eef2ff' : '#ffffff', color: filter === 'pending_me' ? '#3730a3' : '#475569', fontWeight: filter === 'pending_me' ? 900 : 700, fontSize: '0.75rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                      <span>ממתינים לאישורי</span>
                      {pendingMeCount > 0 && (
                        <span style={{ background: '#f59e0b', color: 'white', borderRadius: '999px', padding: '0 5px', fontSize: '0.68rem', fontWeight: 900 }}>
                          {pendingMeCount}
                        </span>
                      )}
                    </button>
                  )}
                  {activePartnersCount > 0 && (
                    <button id="finance-tab-pending_partners" type="button" onClick={() => setFilter('pending_partners')} style={{ padding: '0.34rem 0.72rem', borderRadius: '999px', border: filter === 'pending_partners' ? '1.5px solid #4f46e5' : '1px solid #cbd5e1', background: filter === 'pending_partners' ? '#eef2ff' : '#ffffff', color: filter === 'pending_partners' ? '#3730a3' : '#475569', fontWeight: filter === 'pending_partners' ? 900 : 700, fontSize: '0.75rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                      <span>ממתין לשותפים</span>
                      {pendingPartnersCount > 0 && (
                        <span style={{ background: '#3b82f6', color: 'white', borderRadius: '999px', padding: '0 5px', fontSize: '0.68rem', fontWeight: 900 }}>
                          {pendingPartnersCount}
                        </span>
                      )}
                    </button>
                  )}
                  {hasArchive && (
                    <button id="finance-tab-archive" type="button" onClick={() => setFilter('archive')} style={{ padding: '0.34rem 0.72rem', borderRadius: '999px', border: filter === 'archive' ? '1.5px solid #4f46e5' : '1px solid #cbd5e1', background: filter === 'archive' ? '#eef2ff' : '#ffffff', color: filter === 'archive' ? '#3730a3' : '#475569', fontWeight: filter === 'archive' ? 900 : 700, fontSize: '0.75rem', cursor: 'pointer' }}>
                      ארכיון מחוקים
                    </button>
                  )}
                  {relevantInvoices.some((i: any) => i.status === 'dispute') && (
                    <button id="finance-tab-dispute" type="button" onClick={() => setFilter('dispute')} style={{ padding: '0.34rem 0.72rem', borderRadius: '999px', border: filter === 'dispute' ? '1.5px solid #dc2626' : '1px solid #fecaca', background: filter === 'dispute' ? '#fee2e2' : '#ffffff', color: '#b91c1c', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}>
                      במחלוקת
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: activePartnersCount > 0 && filter !== 'pending_me' ? '1fr 1fr' : '1fr', gap: '0.5rem' }}>
                  {allCategories.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#64748b' }}>קטגוריה</span>
                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        style={{ width: '100%', padding: '0.45rem 0.55rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.82rem', fontWeight: 700 }}
                      >
                        <option value="all">הכל</option>
                        {allCategories.map((c: any) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {activePartnersCount > 0 && filter !== 'pending_me' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#64748b' }}>
                        {filter === 'pending_partners' ? 'לאישור של' : filter === 'dispute' ? 'נדחה ע״י' : 'שולם ע״י'}
                      </span>
                      <select
                        value={memberFilter}
                        onChange={(e) => setMemberFilter(e.target.value)}
                        style={{ width: '100%', padding: '0.45rem 0.55rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.82rem', fontWeight: 700 }}
                      >
                        <option value="all">הכל</option>
                        {allUsers
                          .filter((u) => (filter === 'pending_partners' ? u.id !== myEffectiveId : true))
                          .map((u) => (
                            <option key={u.id} value={u.id}>{u.name}</option>
                          ))}
                      </select>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  {activeFiltersCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setFilter('all');
                        setCategoryFilter('all');
                        setMemberFilter('all');
                      }}
                      style={{ border: 'none', background: 'transparent', color: '#dc2626', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer', padding: 0 }}
                    >
                      אפס סינונים
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => setShowFiltersPanel(false)}
                    style={{ border: 'none', borderRadius: '9px', background: '#4f46e5', color: '#ffffff', padding: '0.35rem 0.85rem', fontSize: '0.76rem', fontWeight: 900, cursor: 'pointer' }}
                  >
                    ✓ סיום
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Active Date Period Pill (synced from Summary drilldown — 1-tap reset to All Time!) */}
      {activeDateRangeLabel && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            padding: '0.45rem 0.78rem',
            borderRadius: '11px',
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            marginBottom: '0.5rem',
          }}
        >
          <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1d4ed8' }}>
            📅 סינון תקופה פעיל: {activeDateRangeLabel}
          </span>
          {onClearDateFilter && (
            <button
              type="button"
              onClick={onClearDateFilter}
              style={{
                border: '1px solid #93c5fd',
                background: '#ffffff',
                color: '#1d4ed8',
                borderRadius: '999px',
                padding: '2px 10px',
                fontSize: '0.74rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              ✕ הצג כל הזמנים
            </button>
          )}
        </div>
      )}

      {/* Slim Single-Line Total Strip (zero duplicate view-toggle button!) */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.45rem 0.78rem',
          borderRadius: '11px',
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          marginBottom: '0.6rem',
        }}
      >
        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#64748b' }}>
          {memberFilter === 'all'
            ? `סך הכל (${finallyFiltered.length} תנועות)`
            : `חלק משולם (${allUsers.find(u => u.id === memberFilter)?.name || 'שותף'})`}
        </div>
        <div dir="ltr" style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
          ₪
          {memberFilter === 'all'
            ? finallyFiltered.reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0).toLocaleString()
            : Math.round(
                finallyFiltered.reduce((sum, inv) => {
                  if (inv.payerSplits && inv.payerSplits[memberFilter] !== undefined) {
                    return sum + (Number(inv.payerSplits[memberFilter]) || 0);
                  }
                  if (inv.payerSplitMode === 'all_by_shares') {
                    const partnerCount = Math.max(1, allPartnerOptions.length);
                    const pOpt = allPartnerOptions.find(p => p.userId === memberFilter);
                    const pct = pOpt?.defaultSharePct ? pOpt.defaultSharePct / 100 : 1 / partnerCount;
                    return sum + (Number(inv.amount) || 0) * pct;
                  }
                  return sum + (Number(inv.amount) || 0);
                }, 0)
              ).toLocaleString()}
        </div>
      </div>
      {finallyFiltered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)', background: 'rgba(0,0,0,0.02)', borderRadius: 'var(--radius-md)' }}>
            <span style={{ fontSize: '2rem', display: 'block', marginBottom: '0.5rem' }}>📄</span>
            {(() => {
              const selectedName = memberFilter !== 'all' ? (allUsers.find(u => u.id === memberFilter)?.name || '') : '';
              const itemName = typeFilter === 'transfer' ? 'העברות' : typeFilter === 'income' ? 'הכנסות' : 'חשבוניות';

              if (searchQuery && searchQuery.trim()) return `לא נמצאו תוצאות התואמות לחיפוש "${searchQuery}"`;
              if (filter === 'pending_me') return `אין ${itemName} שממתינות לאישור שלך.`;
              if (filter === 'pending_partners') return selectedName ? `אין ${itemName} שממתינות לאישור של ${selectedName}.` : `אין ${itemName} שממתינות לאישור השותפים.`;
              if (filter === 'dispute') return selectedName ? `אין סכסוכים או מחלוקות שקשורים אל ${selectedName}.` : 'אין סכסוכים או מחלוקות פתוחים.';
              return selectedName ? `אין ${itemName} פעילות ששולמו על ידי ${selectedName}.` : `אין ${itemName} פעילות.`;
            })()}
          </div>
        ) : (
        viewMode === 'table' ? (
          /* Apple Card / Bank Ledger Compact List — Zero horizontal clipping, full readable names, tabular-nums amounts! */
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
              marginBottom: '5.5rem',
              boxShadow: '0 2px 10px rgba(15,23,42,0.04)',
            }}
          >
            {finallyFiltered.map((inv: any, idx: number) => {
              const meta = getInvoiceApprovalMeta(inv);
              const isActuallyApproved = inv.status === 'approved' || meta.isAutoApprovedPast;
              const isExpanded = expandedInvoiceId === inv.id;
              const displayTitle = inv.supplier || (inv.type === 'income' ? inv.clientName : '') || 'ללא שם';
              const statusColor = isActuallyApproved ? '#10b981' : inv.status === 'pending' ? '#f59e0b' : '#ef4444';
              const statusLabel = isActuallyApproved ? 'מאושר' : inv.status === 'pending' ? 'ממתין לאישור' : 'במחלוקת';
              const payerShortLabel = (() => {
                if (inv.payerSplitMode === 'all_by_shares') {
                  return String(inv.payerName || '').includes('+') ? '🏦+👤 משותף+השלמה' : '🏦 משותף';
                }
                if (inv.payerSplitMode === 'custom_split' || (inv.payerSplits && Object.keys(inv.payerSplits).length > 1)) {
                  return '⚖️ פיצול';
                }
                const matchedPayer = allUsers.find((u) => u.id === inv.payerId);
                const rawName = matchedPayer?.name || inv.payerName || '';
                const firstWord = String(rawName).trim().split(' ')[0];
                return firstWord ? `👤 ${firstWord}` : '';
              })();
              const showCategoryTag = Boolean(inv.category && inv.category !== 'כללי');

              return (
                <React.Fragment key={inv.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setExpandedInvoiceId(isExpanded ? null : inv.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setExpandedInvoiceId(isExpanded ? null : inv.id);
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.65rem',
                      padding: '0.68rem 0.85rem',
                      borderBottom: idx < finallyFiltered.length - 1 || isExpanded ? '1px solid #f1f5f9' : 'none',
                      background: isExpanded ? '#eef2ff' : '#ffffff',
                      cursor: 'pointer',
                      transition: 'background 0.15s ease',
                    }}
                  >
                    {/* Right Column: Status dot + Full readable supplier name + subtle metadata */}
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.24rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                        <span
                          aria-label={statusLabel}
                          style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            background: statusColor,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            fontSize: '0.92rem',
                            fontWeight: 800,
                            color: '#0f172a',
                            lineHeight: 1.25,
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                            wordBreak: 'break-word',
                          }}
                        >
                          {displayTitle}
                        </span>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.38rem',
                          flexWrap: 'wrap',
                          paddingRight: '0.9rem',
                          fontSize: '0.73rem',
                          color: '#64748b',
                          fontWeight: 600,
                        }}
                      >
                        <span dir="ltr" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {formatDisplayDate(inv.date)}
                        </span>
                        {payerShortLabel && (
                          <>
                            <span style={{ color: '#cbd5e1' }}>•</span>
                            <span style={{ color: '#334155', fontWeight: 700 }}>{payerShortLabel}</span>
                          </>
                        )}
                        {showCategoryTag && (
                          <>
                            <span style={{ color: '#cbd5e1' }}>•</span>
                            <span style={{ color: '#475569' }}>{inv.category}</span>
                          </>
                        )}
                        {!isActuallyApproved && (
                          <span
                            style={{
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              color: inv.status === 'pending' ? '#b45309' : '#b91c1c',
                              background: inv.status === 'pending' ? '#fef3c7' : '#fee2e2',
                              padding: '0 6px',
                              borderRadius: '999px',
                            }}
                          >
                            {statusLabel}
                          </span>
                        )}
                        {inv.isNoVat && (
                          <span
                            style={{
                              fontSize: '0.67rem',
                              fontWeight: 800,
                              color: '#166534',
                              background: '#dcfce7',
                              padding: '0 6px',
                              borderRadius: '999px',
                            }}
                          >
                            ללא מע״מ
                          </span>
                        )}
                        {Array.isArray(inv.supportingDocs) && inv.supportingDocs.length > 0 && (
                          <span
                            style={{
                              fontSize: '0.67rem',
                              fontWeight: 800,
                              color: '#0369a1',
                              background: '#e0f2fe',
                              padding: '0 6px',
                              borderRadius: '999px',
                            }}
                          >
                            🏦 אסמכתא ({inv.supportingDocs.length})
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Left Column: Tabular-nums Amount + Crisp Attachment Status */}
                    <div
                      style={{
                        flexShrink: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-end',
                        gap: '0.2rem',
                      }}
                    >
                      <div
                        dir="ltr"
                        style={{
                          fontSize: '0.96rem',
                          fontWeight: 900,
                          fontVariantNumeric: 'tabular-nums',
                          color: inv.type === 'income' ? '#059669' : '#0f172a',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        ₪{Number(inv.amount || 0).toLocaleString()}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', fontSize: '0.7rem', fontWeight: 700 }}>
                        {inv.hasAttachment ? (
                          <span style={{ color: '#475569' }}>📎 קבלה</span>
                        ) : (
                          <span style={{ color: '#dc2626' }}>⚠️ ללא קבלה</span>
                        )}
                        <span style={{ color: '#94a3b8', fontSize: '0.68rem' }}>{isExpanded ? '▴' : '▾'}</span>
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div style={{ borderBottom: '2px solid var(--primary)', background: '#ffffff' }}>
                      {renderExpandedDetails(inv)}
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* REVERSE CHRONOLOGICAL ORDER (Newest on top) */}
          {finallyFiltered.map((inv: any) => (
            <div key={inv.id} style={{ 
              display: 'flex', 
              flexDirection: 'column', 
              background: 'var(--bg-card, #ffffff)', 
              border: expandedInvoiceId === inv.id ? '1.5px solid #06b6d4' : '1px solid rgba(14, 165, 233, 0.45)', 
              boxShadow: expandedInvoiceId === inv.id ? '0 0 14px rgba(6, 182, 212, 0.28)' : '0 2px 10px rgba(14, 165, 233, 0.1)',
              borderRadius: '16px', 
              overflow: 'hidden',
              transition: 'all 0.25s ease'
            }}>
              
              <div 
                onClick={() => setExpandedInvoiceId(expandedInvoiceId === inv.id ? null : inv.id)}
                style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', padding: '0.9rem 1rem', cursor: 'pointer' }}
              >
                {/* Row 1: Status Icon + Full Supplier Title (never awkwardly clipped!) | Amount + Chevron */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem', flex: 1, minWidth: 0 }}>
                    {(() => {
                      const meta = getInvoiceApprovalMeta(inv);
                      const isActuallyApproved = inv.status === 'approved' || meta.isAutoApprovedPast;
                      return (
                        <div style={{ 
                          width: '36px', height: '36px', flexShrink: 0,
                          borderRadius: '50%', 
                          background: isActuallyApproved ? '#d1fae5' : inv.status === 'pending' ? '#fef3c7' : '#fee2e2',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '1rem',
                          marginTop: '1px'
                        }}>
                          {isActuallyApproved ? '✓' : inv.status === 'pending' ? '⏳' : '❌'}
                        </div>
                      );
                    })()}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, lineHeight: 1.3, color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                        {inv.supplier}
                        {' '}
                        {inv.hasAttachment ? (
                          <span title="מצורפת חשבונית" style={{ fontSize: '0.88rem' }}>📎</span>
                        ) : (
                          <span title="חסר מסמך/קבלה" style={{ fontSize: '0.88rem', color: '#ef4444' }}>⚠️</span>
                        )}
                      </h4>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.35rem 0.5rem', fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                        <span style={{ whiteSpace: 'nowrap' }}>{formatDisplayDate(inv.date)}</span>
                        <span>• {inv.type === 'transfer' ? 'הועבר ע"י:' : inv.type === 'income' ? 'הוכנס ע"י:' : 'שולם ע"י:'} {inv.payerName}</span>
                        {inv.isNoVat && (
                          <span title="הוצאה ללא מע״מ (פטור ממע״מ / מיסי מקרקעין)" style={{ background: '#f0fdf4', color: '#16a34a', padding: '0.08rem 0.45rem', borderRadius: '10px', fontSize: '0.68rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', whiteSpace: 'nowrap', border: '1px solid #bbf7d0', fontWeight: 800 }}>
                            🛡️ ללא מע״מ
                          </span>
                        )}
                        {inv.source === 'inbox' && (
                          <span title="הגיע ממחסן - עבר אוטומציה" style={{ background: '#fef3c7', color: '#d97706', padding: '0.08rem 0.4rem', borderRadius: '10px', fontSize: '0.68rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', whiteSpace: 'nowrap', border: '1px solid #fde68a' }}>
                            🗃️ ממחסן
                          </span>
                        )}
                        {inv.status === 'dispute' && (
                          <span style={{ color: '#ef4444', fontWeight: 'bold' }}>• נדחה ע"י {inv.rejectedBy || 'שותף'}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'left', flexShrink: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <div>
                      {inv.amount < 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                          <h3 style={{ margin: '0 0 0.2rem 0', fontSize: '1.05rem', color: '#ef4444', whiteSpace: 'nowrap' }}>
                            -₪{Math.abs(inv.amount)?.toLocaleString()}
                          </h3>
                          <span style={{ fontSize: '0.65rem', background: '#fef2f2', color: '#ef4444', padding: '0.1rem 0.3rem', borderRadius: '4px', border: '1px solid #fecaca' }}>
                            {inv.isStoreCredit ? 'מקדמה (נשאר בחנות)' : 'זיכוי'}
                          </span>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', margin: '0 0 0.2rem 0' }}>
                          <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                            ₪{inv.amount?.toLocaleString()}
                          </h3>
                          {inv.previousAmount && inv.previousAmount !== inv.amount && (
                            <span style={{ fontSize: '0.72rem', color: '#94a3b8', textDecoration: 'line-through', whiteSpace: 'nowrap' }}>
                              ₪{inv.previousAmount?.toLocaleString()}
                            </span>
                          )}
                          {inv.isOcrMismatched && (
                            <span style={{ fontSize: '0.65rem', background: '#fee2e2', color: '#991b1b', border: '1px solid #fecdd3', padding: '1px 5px', borderRadius: '4px', fontWeight: 'bold', marginTop: '2px', whiteSpace: 'nowrap' }} title="סכום ההוצאה שונה מסריקת ה-OCR">
                              ⚠️ שונה מ-OCR
                            </span>
                          )}
                        </div>
                      )}

                    {(() => {
                      if (activePartnersCount === 0 || inv.status !== 'pending') return null;
                      const meta = getInvoiceApprovalMeta(inv);
                      if (meta.isAutoApprovedPast) {
                        return (
                          <div style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 'bold' }}>
                            <span>✓ מאושר</span>
                          </div>
                        );
                      }
                      return (
                        <div style={{ fontSize: '0.75rem', color: '#f59e0b', fontWeight: 'bold', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.1rem' }}>
                          <span>{inv.approvalsReceived || 0}/{meta.effectiveApprovalsNeeded} אושר</span>
                          {meta.waitingText && !meta.waitingText.startsWith('DEBUG:') && (
                            <span style={{ fontSize: '0.7rem', color: '#b45309' }}>
                              מחכה ל: {meta.waitingText}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  <div style={{ fontSize: '1.2rem', color: 'var(--text-secondary)', transform: expandedInvoiceId === inv.id ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
                    ⌄
                  </div>
                </div>
                </div>
              </div>

              {/* EXPANDED DETAILS */}
              {expandedInvoiceId === inv.id && (
                renderExpandedDetails(inv)
              )}
            </div>
          ))}
        </div>
        )
      )}
      {/* Modal for Deletion Request of Approved Invoice */}
      {deletionRequestModal.isOpen && deletionRequestModal.invoice && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.65)',
          zIndex: 999999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
          direction: 'rtl'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '20px',
            padding: '1.5rem',
            maxWidth: '420px',
            width: '100%',
            boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#be123c', fontWeight: 800, fontSize: '1.05rem' }}>
                <span>🛡️</span>
                <span>מחיקת חשבונית מאושרת</span>
              </div>
              <button
                onClick={() => setDeletionRequestModal({ isOpen: false, invoice: null, reason: '' })}
                style={{ background: '#f1f5f9', border: 'none', borderRadius: '50%', width: '30px', height: '30px', cursor: 'pointer', fontSize: '1.1rem', color: '#64748b' }}
              >✕</button>
            </div>

            <div style={{ fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
              חשבונית זו מול <strong>{deletionRequestModal.invoice.supplier || 'ספק'}</strong> ע"ס <strong>₪{deletionRequestModal.invoice.amount?.toLocaleString()}</strong> כבר אושרה ונחתמה על ידי שותפים במרחב.
              <br />
              לצורך מחיקתה, יש לשלוח בקשה רשמית לשותפים שאישרו אותה. לאחר אישורם, החשבונית תועבר לארכיון.
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.82rem', fontWeight: 700, color: '#475569' }}>
              הסבר / נימוק למחיקה (אופציונלי):
              <input
                type="text"
                placeholder="לדוגמה: הועלתה בטעות פעמיים, סכום שגוי..."
                value={deletionRequestModal.reason}
                onChange={(e) => setDeletionRequestModal(prev => ({ ...prev, reason: e.target.value }))}
                style={{ padding: '0.6rem 0.8rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
              />
            </label>

            <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setDeletionRequestModal({ isOpen: false, invoice: null, reason: '' })}
                style={{ flex: 1, padding: '0.65rem', background: '#f1f5f9', color: '#475569', border: 'none', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}
              >
                ביטול
              </button>
              <button
                type="button"
                onClick={async () => {
                  const inv = deletionRequestModal.invoice;
                  const success = await requestInvoiceDeletion(
                    space.id,
                    inv.id,
                    user?.realName || user?.nickname || 'שותף',
                    myEffectiveId,
                    deletionRequestModal.reason
                  );
                  if (success) {
                    alert('בקשת המחיקה נשלחה בהצלחה לשותפים שאישרו!');
                    setDeletionRequestModal({ isOpen: false, invoice: null, reason: '' });
                  } else {
                    alert('שגיאה בשליחת בקשת מחיקה');
                  }
                }}
                style={{ flex: 2, padding: '0.65rem', background: '#e11d48', color: 'white', border: 'none', borderRadius: '10px', fontWeight: 800, cursor: 'pointer', boxShadow: '0 2px 8px rgba(225,29,72,0.3)' }}
              >
                📤 שלח בקשת מחיקה לשותפים
              </button>
            </div>
          </div>
        </div>
      )}

      {matchModalExpense && space && (
        <InvoiceAttachMatchModal
          space={space}
          targetExpense={matchModalExpense}
          onClose={() => setMatchModalExpense(null)}
          onScanNewForExpense={(exp) => setRetroScanInvoice(exp)}
        />
      )}

      {viewerDoc && (
        <UniversalViewerModal
          docs={[viewerDoc]}
          initialIndex={0}
          onClose={() => setViewerDoc(null)}
        />
      )}

      {externalShareInvoiceItem && (
        <CreateShareLinkModal
          isOpen={Boolean(externalShareInvoiceItem)}
          item={externalShareInvoiceItem}
          space={space}
          spaceTitle={space?.title || 'המרחב שלי'}
          spaceLogoUrl={space?.features?.includes('business_card') ? space?.logoUrl : undefined}
          businessCard={space?.features?.includes('business_card') ? space?.settings?.businessCard : undefined}
          onClose={() => setExternalShareInvoiceItem(null)}
          onSaved={(newConfig?: ShareLinkConfig) => {
            if (updateInvoice && space) {
              updateInvoice(space.id, externalShareInvoiceItem.id, { shareLink: newConfig || null });
            }
          }}
        />
      )}
    </div>
  );
};
