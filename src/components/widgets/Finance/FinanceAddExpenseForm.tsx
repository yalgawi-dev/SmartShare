import React, { useMemo, useState, useEffect } from 'react';
import PdfThumbnail from '../../shared/PdfThumbnail';
import ScannerModal from '../ScannerModal';
import { APP_VERSION } from '@/constants/version';
import { uploadBlobToStorage } from '@/lib/firebase';
import { parseCleanAmount, matchInvoiceToExpenses } from '@/utils/invoiceMatcher';
import { useSpaces, InvoiceSupportingDoc } from '@/app/context/SpacesContext';
import { InvoiceSupportingDocsStrip } from './InvoiceSupportingDocsStrip';
import { calculateCurrentSharesSnapshot, getOtherSpaceParticipants } from '@/utils/partnerUtils';
import { PayerSplitEditor, PayerSplitMode, SplitPartnerOption, buildSpacePartnerOptions, computeSplitsFromPercents } from './PayerSplitEditor';
import { formatAmountInputDisplay, stripAmountCommas } from '@/utils/numberFormat';

interface FinanceAddExpenseFormProps {
  space?: any;
  user: any;
  validMembers: any[];
  activePartnersCount: number;
  ocrData: any;
  retroInvoiceToEdit?: any;
  customCategories?: string[];
  scannedImage: string | null;
  isAnalyzing: boolean;
  ocrElapsedTime: number;
  ocrDebugMessage: string | null;
  handleAddExpense: (e: React.FormEvent<HTMLFormElement>, options?: { overrideCategory?: string; customPayerId?: string; attachmentUrl?: string | null; rawPdfUrl?: string | null; targetSpaceId?: string; linkedContractLedgerId?: string; supportingDocs?: InvoiceSupportingDoc[] }) => void;
  contractLedgers?: Array<{ id: string; title: string; counterpartyName?: string; profile?: string; partnerShares?: Record<string, number> }>;
  handleCloseForm: () => void;
  isScanning: boolean;
  setIsScanning: (val: boolean) => void;
  runOcrPipeline: (imgUrl: string) => void;
  setPreviewImage: (url: string | null) => void;
  selectedPayerId: string;
  setSelectedPayerId: (val: string) => void;
  selectedCategory: string;
  setSelectedCategory: (val: string) => void;
  onAttachToExisting?: (targetExpenseId: string, applyAmount?: boolean) => void;
}

export function FinanceAddExpenseForm({
  space,
  user,
  validMembers,
  activePartnersCount,
  customCategories,
  ocrData,
  retroInvoiceToEdit,
  scannedImage,
  isAnalyzing,
  ocrElapsedTime,
  ocrDebugMessage,
  handleAddExpense,
  handleCloseForm,
  isScanning,
  setIsScanning,
  runOcrPipeline,
  setPreviewImage,
  selectedPayerId,
  setSelectedPayerId,
  selectedCategory,
  setSelectedCategory,
  onAttachToExisting,
  contractLedgers = [],
}: FinanceAddExpenseFormProps) {
  const [isCredit, setIsCredit] = React.useState(ocrData?.isCreditInvoice || false);
  const [selectedContractLedgerId, setSelectedContractLedgerId] = React.useState<string>(() =>
    contractLedgers.length === 1 && space?.templateId === 'rental' ? contractLedgers[0].id : ''
  );
  // Manual-only direct attachment WITHOUT OCR (Rule 21: Native Binary Blob upload, 0 OCR calls!)
  const manualFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [manualAttachmentUrl, setManualAttachmentUrl] = React.useState<string | null>(null);
  const [manualAttachmentRawPdfUrl, setManualAttachmentRawPdfUrl] = React.useState<string | null>(null);
  const [manualAttachmentName, setManualAttachmentName] = React.useState<string>('');
  const [manualUploadPercent, setManualUploadPercent] = React.useState<number | null>(null);
  const [supportingDocs, setSupportingDocs] = React.useState<InvoiceSupportingDoc[]>(() =>
    Array.isArray(retroInvoiceToEdit?.supportingDocs) ? retroInvoiceToEdit.supportingDocs : []
  );

  const handleManualAttachWithoutOcr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentSpace?.id) return;
    setManualUploadPercent(0);
    setManualAttachmentName(file.name);
    try {
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const ext = isPdf ? 'pdf' : (file.name.split('.').pop()?.toLowerCase() || 'jpg');
      const url = await uploadBlobToStorage(
        file,
        `invoices/${currentSpace.id}/manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`,
        (pct) => setManualUploadPercent(pct)
      );
      setManualAttachmentUrl(url);
      setManualAttachmentRawPdfUrl(isPdf ? url : null);
      setManualUploadPercent(null);
    } catch (err) {
      console.error('Manual attach without OCR failed:', err);
      setManualUploadError('העלאת הקובץ נכשלה. נסה שוב.');
      setManualUploadPercent(null);
      setManualAttachmentName('');
    }
  };
  const [manualUploadError, setManualUploadError] = React.useState<string | null>(null);
  const [isStoreCredit, setIsStoreCredit] = React.useState(false);
  const [isNoVat, setIsNoVat] = React.useState<boolean>(() => Boolean(retroInvoiceToEdit?.isNoVat || retroInvoiceToEdit?.nonTaxExpense));
  const [nonTaxExpense, setNonTaxExpense] = React.useState<boolean>(() => Boolean(retroInvoiceToEdit?.nonTaxExpense));
  const [showAdvancedFields, setShowAdvancedFields] = React.useState<boolean>(() =>
    Boolean(ocrData?.vatAmount || ocrData?.clientName || ocrData?.invoiceNumber || ocrData?.vatNumber)
  );
  const [showSupportingDocs, setShowSupportingDocs] = React.useState<boolean>(() =>
    Array.isArray(retroInvoiceToEdit?.supportingDocs) && retroInvoiceToEdit.supportingDocs.length > 0
  );
  const [customCategoryText, setCustomCategoryText] = React.useState<string>('');
  const [customCategoryConfirmed, setCustomCategoryConfirmed] = React.useState<boolean>(false);
  const [payerSplitMode, setPayerSplitMode] = useState<PayerSplitMode>(() => retroInvoiceToEdit?.payerSplitMode || 'single');
  const [payerSplits, setPayerSplits] = useState<Record<string, number>>(() => retroInvoiceToEdit?.payerSplits || {});
  const [payerSplitPercents, setPayerSplitPercents] = useState<Record<string, number>>({});

    React.useEffect(() => {
      if (ocrData?.isCreditInvoice !== undefined) {
        setIsCredit(ocrData.isCreditInvoice);
      }
    }, [ocrData]);

    const [formValues, setFormValues] = React.useState({
    supplier: ocrData?.vendor || retroInvoiceToEdit?.supplier || '',
      clientName: ocrData?.clientName || retroInvoiceToEdit?.clientName || '',
    amount: ocrData?.amount ? String(ocrData.amount).replace(/[^\d.]/g, '') : (retroInvoiceToEdit?.amount ? String(retroInvoiceToEdit.amount) : ''),
    vatAmount: ocrData?.vatAmount ? String(ocrData.vatAmount).replace(/[^\d.]/g, '') : '',
    date: ocrData?.date || retroInvoiceToEdit?.date || new Date().toISOString().split('T')[0]
  });

  React.useEffect(() => {
    if (ocrData || retroInvoiceToEdit) {
      if (retroInvoiceToEdit?.isNoVat !== undefined || retroInvoiceToEdit?.nonTaxExpense !== undefined) {
        setIsNoVat(Boolean(retroInvoiceToEdit.isNoVat || retroInvoiceToEdit.nonTaxExpense));
        setNonTaxExpense(Boolean(retroInvoiceToEdit.nonTaxExpense));
      }
      setFormValues({
        supplier: ocrData?.vendor || retroInvoiceToEdit?.supplier || '',
          clientName: ocrData?.clientName || retroInvoiceToEdit?.clientName || '',
        amount: ocrData?.amount ? String(ocrData.amount).replace(/[^\d.]/g, '') : (retroInvoiceToEdit?.amount ? String(retroInvoiceToEdit.amount) : ''),
        vatAmount: ocrData?.vatAmount ? String(ocrData.vatAmount).replace(/[^\d.]/g, '') : '',
        date: ocrData?.date || retroInvoiceToEdit?.date || new Date().toISOString().split('T')[0]
      });
    }
  }, [ocrData, retroInvoiceToEdit]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'amount' || name === 'vatAmount') {
      setFormValues(prev => ({ ...prev, [name]: stripAmountCommas(value) }));
    } else {
      setFormValues(prev => ({ ...prev, [name]: value }));
    }
  };

  const { spaces } = useSpaces();
  const [targetSpaceId, setTargetSpaceId] = useState<string>(space?.id || '');
  const [isSpacePickerOpen, setIsSpacePickerOpen] = useState(false);

  useEffect(() => {
    if (space?.id && !targetSpaceId) {
      setTargetSpaceId(space.id);
    }
  }, [space?.id, targetSpaceId]);

  // All active spaces with Finance enabled that the user can move this scanned expense to
  const financeEligibleSpaces = useMemo(() => {
    return (spaces || []).filter((s: any) => {
      if (!s || s.deletedAt || s.archivedAt || s.isArchived) return false;
      const feats: string[] = Array.isArray(s.features) ? s.features : [];
      return feats.includes('finance');
    });
  }, [spaces]);

  const currentSpace = (spaces || []).find((s: any) => s.id === targetSpaceId) || space;
  const isSwitchedSpace = Boolean(targetSpaceId && space?.id && targetSpaceId !== space.id);
  const effectiveInvoices = currentSpace?.invoices || space?.invoices || [];

  const effectiveValidMembers = useMemo(() => {
    if (!isSwitchedSpace) return validMembers;
    return getOtherSpaceParticipants(currentSpace, user?.id);
  }, [isSwitchedSpace, validMembers, currentSpace, user?.id]);

  // Build unified list of participating partners (self + effectiveValidMembers) using DRY Single Source of Truth helper
  const allPartnerOptions: SplitPartnerOption[] = useMemo(
    () => buildSpacePartnerOptions(currentSpace, user, effectiveValidMembers),
    [currentSpace, user, effectiveValidMembers]
  );

  // Auto-sync ₪ splits from pre-selected percentages (e.g. from SharedFileHandler) once amount is scanned or changed
  useEffect(() => {
    const amt = Number(formValues.amount);
    if (payerSplitMode === 'custom_split' && amt > 0 && Object.keys(payerSplitPercents).length > 0) {
      setPayerSplits((prev) => {
        const currentSum = Object.values(prev || {}).reduce((acc, v) => acc + (Number(v) || 0), 0);
        if (currentSum > 0 && Math.abs(currentSum - amt) <= 0.5) {
          return prev; // Already balanced in ₪ — preserve exact agorot
        }
        return computeSplitsFromPercents(amt, payerSplitPercents);
      });
    }
  }, [formValues.amount, payerSplitMode, payerSplitPercents]);

  const [dismissedMatchId, setDismissedMatchId] = useState<string | null>(null);

  // Pool of candidate unattached expenses in this space
  const unattachedExpenses = useMemo(() => {
    return effectiveInvoices.filter(
      (inv: any) =>
        inv.isActive !== false &&
        inv.type !== 'transfer' &&
        inv.type !== 'income' &&
        inv.category !== 'cashbox_equity' &&
        inv.category !== 'cashbox_withdrawal' &&
        (!inv.hasAttachment || !inv.attachmentUrl || String(inv.attachmentUrl).trim() === '')
    );
  }, [effectiveInvoices]);

  // Guaranteed reactive match: whether from OCR result, form inputs, or Firestore updates
  const effectiveUnattachedMatch = useMemo(() => {
    if (retroInvoiceToEdit) return null;
    
    // 1. Direct match already computed on ocrData
    if (ocrData?._unattachedMatch && ocrData._unattachedMatch.id !== dismissedMatchId) {
      return ocrData._unattachedMatch;
    }

    // 2. Reactively check based on current form values or OCR data
    const targetAmt = parseCleanAmount(formValues.amount || ocrData?.amount);
    if (!targetAmt || targetAmt <= 0) return null;

    // Check exact amount first (100% fail-safe)
    const exact = unattachedExpenses.find(e => {
      if (e.id === dismissedMatchId) return false;
      const eAmt = parseCleanAmount(e.amount);
      return eAmt != null && Math.abs(eAmt - targetAmt) < 0.01;
    });
    if (exact) return exact;

    // Fallback to fuzzy ranking
    const targetSupplier = formValues.supplier || ocrData?.vendor || ocrData?.supplier || null;
    const ranked = matchInvoiceToExpenses(
      {
        amount: targetAmt,
        supplier: targetSupplier,
        date: formValues.date || ocrData?.date || null,
        invoiceNumber: ocrData?.invoiceNumber || null,
        vatNumber: ocrData?.vatNumber || null
      },
      unattachedExpenses.filter(e => e.id !== dismissedMatchId),
      { minScore: 30, limit: 1 }
    );

    return (ranked && ranked.length > 0) ? ranked[0].item : null;
  }, [ocrData, formValues.amount, formValues.supplier, formValues.date, unattachedExpenses, dismissedMatchId, retroInvoiceToEdit]);

  const isFormValid = formValues.supplier.trim() !== '' && formValues.amount.toString().trim() !== '' && formValues.date.trim() !== '';

  const renderSmartInput = (name: string, type: string, label: string, placeholder: string, value: string | number, aiExtracted: boolean, required = false, step?: string) => {
    const isMissing = required && !value && scannedImage && !isAnalyzing;
    const isCurrencyField = type === 'number' && (name === 'amount' || name === 'vatAmount');
    const displayValue = isCurrencyField ? formatAmountInputDisplay(value) : value;
    
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: '130px' }}>
        <label style={{ fontSize: '0.85rem', color: isMissing ? '#ef4444' : 'var(--text-secondary)', fontWeight: 'bold', display: 'flex', justifyContent: 'space-between' }}>
          <span>{label} {required && '*'}</span>
          {aiExtracted && <span title="זוהה אוטומטית ע״י AI" style={{ color: '#10b981', fontSize: '0.9rem' }}>✨ חולץ ע״י AI</span>}
        </label>
        <div style={{ position: 'relative' }}>
          <input 
            required={required} 
            name={name} 
            type={isCurrencyField ? 'text' : type}
            inputMode={isCurrencyField ? 'decimal' : undefined}
            dir={isCurrencyField ? 'ltr' : undefined}
            step={isCurrencyField ? undefined : step}
            value={displayValue}
            onChange={handleChange}
            placeholder={placeholder} 
            style={{ 
              width: '100%', 
              padding: '0.875rem', 
              borderRadius: '12px', 
              border: isMissing ? '2px solid #ef4444' : (aiExtracted ? '2px solid #10b981' : '1px solid var(--border-light)'), 
              fontSize: '1rem', 
              background: isMissing ? '#fef2f2' : (aiExtracted ? '#ecfdf5' : 'rgba(0,0,0,0.02)'), 
              color: 'var(--text-primary)',
              textAlign: isCurrencyField ? 'left' : undefined,
              fontVariantNumeric: isCurrencyField ? 'tabular-nums' : undefined,
              transition: 'all 0.2s ease'
            }} 
          />
        </div>
        {isMissing && <span style={{ color: '#ef4444', fontSize: '0.75rem', marginTop: '0.25rem' }}>⚠️ חסר נתון, אנא השלם</span>}
      </div>
    );
  };

  return (
    <>
      <style dangerouslySetInnerHTML={{__html: `
        .scanner-fab-button, [data-assistant-drawer="true"] { display: none !important; }
      `}} />
      <div className="bottom-sheet-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, background: 'rgba(0,0,0,0.5)' }}></div>
      <div className="bottom-sheet" style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1001, background: 'var(--bg-card)', padding: '2rem', borderTopLeftRadius: '24px', borderTopRightRadius: '24px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 -10px 40px rgba(0,0,0,0.2)' }}> 
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>הוספת הוצאה חדשה</h3>
              <span style={{ fontSize: '0.72rem', background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: '6px', padding: '1px 6px', fontWeight: 'bold' }}>{APP_VERSION}</span>
            </div>
            {currentSpace?.title && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'nowrap', fontSize: '0.82rem', color: 'var(--text-secondary)', minWidth: 0 }}>
                  <span style={{
                    fontWeight: 700,
                    color: isSwitchedSpace ? '#0369a1' : 'var(--primary)',
                    background: isSwitchedSpace ? '#e0f2fe' : 'rgba(79, 70, 229, 0.08)',
                    border: isSwitchedSpace ? '1px solid #7dd3fc' : 'none',
                    padding: '2px 8px',
                    borderRadius: '8px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: '200px',
                  }}>
                    {isSwitchedSpace ? '🔄 ' : '📁 '}{currentSpace.icon ? currentSpace.icon + ' ' : ''}{currentSpace.title}
                  </span>
                  {!retroInvoiceToEdit && financeEligibleSpaces.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setIsSpacePickerOpen((prev) => !prev)}
                      style={{
                        background: isSpacePickerOpen ? '#eef2ff' : 'transparent',
                        color: '#475569',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        padding: '2px 7px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {isSpacePickerOpen ? 'סגור' : '⇄ החלף'}
                    </button>
                  )}
                </div>

                {isSpacePickerOpen && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      background: '#f8fafc',
                      border: '1px solid #cbd5e1',
                      borderRadius: '11px',
                      padding: '0.45rem',
                      marginTop: '2px',
                      maxHeight: '170px',
                      overflowY: 'auto',
                    }}
                  >
                    <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700, padding: '0 4px' }}>
                      בחר מרחב יעד (כל נתוני הסריקה יישמרו):
                    </div>
                    {financeEligibleSpaces.map((sp: any) => {
                      const isCurrent = sp.id === currentSpace.id;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => {
                            setTargetSpaceId(sp.id);
                            setSelectedPayerId(user?.id || 'me');
                            setPayerSplitMode('single');
                            setPayerSplits({});
                            setPayerSplitPercents({});
                            setIsSpacePickerOpen(false);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '0.42rem 0.6rem',
                            borderRadius: '8px',
                            border: isCurrent ? '1.5px solid #4f46e5' : '1px solid transparent',
                            background: isCurrent ? '#eef2ff' : '#ffffff',
                            color: isCurrent ? '#3730a3' : '#0f172a',
                            fontWeight: isCurrent ? 800 : 600,
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            textAlign: 'right',
                          }}
                        >
                          <span>{sp.icon ? `${sp.icon} ` : '📁 '}{sp.title}</span>
                          {isCurrent && <span>✓</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
          <button type="button" onClick={handleCloseForm} style={{ background: 'none', border: 'none', fontSize: '1.5rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>✕</button>
        </div>
        
        <form
          key={JSON.stringify(ocrData) + (scannedImage || 'new-expense')}
          onSubmit={(e) =>
            handleAddExpense(
              e,
              {
                targetSpaceId: currentSpace?.id,
                ...(selectedContractLedgerId ? { linkedContractLedgerId: selectedContractLedgerId } : {}),
                ...(manualAttachmentUrl
                  ? { attachmentUrl: manualAttachmentUrl, rawPdfUrl: manualAttachmentRawPdfUrl }
                  : {}),
                ...(supportingDocs.length > 0 ? { supportingDocs } : {}),
              }
            )
          }
          style={{ display: 'flex', flexDirection: 'column', gap: '1rem', width: '100%', maxWidth: '100%' }}
        >

          {/* Property / Project Assignment Selector (when Contract Ledgers are active in this Space) */}
          {!retroInvoiceToEdit && contractLedgers.length > 0 && currentSpace?.id === space?.id && (
            <div
              style={{
                background: 'linear-gradient(135deg, #f0fdfa 0%, #eff6ff 100%)',
                border: '1.5px solid #99f6e4',
                borderRadius: '14px',
                padding: '0.8rem 0.9rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              <label
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 900,
                  color: '#0f172a',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <span>🏘️</span>
                <span>שיוך לנכס / פרויקט (מומלץ כשיש מספר נכסים):</span>
              </label>
              <select
                value={selectedContractLedgerId}
                onChange={(e) => setSelectedContractLedgerId(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.62rem 0.75rem',
                  borderRadius: '10px',
                  border: '1.5px solid #0f766e',
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.88rem',
                  fontWeight: 800,
                  outline: 'none',
                }}
              >
                <option value="">🌐 הוצאה כללית למרחב (ללא שיוך לנכס ספציפי)</option>
                {contractLedgers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.profile === 'rental' ? '🏠' : l.profile === 'client' ? '💼' : '👷'} {l.title}
                    {l.counterpartyName ? ` (${l.counterpartyName})` : ''}
                  </option>
                ))}
              </select>
              {selectedContractLedgerId && (
                <div style={{ fontSize: '0.73rem', color: '#0f766e', fontWeight: 700, lineHeight: 1.4 }}>
                  ✓ ההוצאה תיכנס ישירות לכרטיסיית הנכס, תשתמש באחוזי השותפים שלו ותיכלל בדוח המס השנתי.
                </div>
              )}
            </div>
          )}

          {/* Smart Match Warning (Top Priority): If an unattached existing expense already matches this invoice */}
          {effectiveUnattachedMatch && onAttachToExisting && !retroInvoiceToEdit && (
            <div style={{
              padding: '1.1rem',
              background: 'linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%)',
              border: '2px solid #22c55e',
              borderRadius: '16px',
              color: '#15803d',
              fontSize: '0.92rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              boxShadow: '0 4px 14px rgba(34, 197, 94, 0.18)',
              position: 'relative',
              animation: 'fadeIn 0.3s ease-out'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span style={{ fontSize: '1.5rem' }}>💡</span>
                <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#166534' }}>
                  נמצאה התאמה להוצאה קיימת שממתינה לחשבונית!
                </div>
              </div>

              <div style={{
                background: '#ffffff',
                border: '1.5px solid #86efac',
                borderRadius: '12px',
                padding: '0.9rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.35rem'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 800, fontSize: '1.1rem', color: '#1e293b' }}>
                    {effectiveUnattachedMatch.supplier || 'הוצאה ללא שם ספק'}
                  </span>
                  <span style={{ fontWeight: 800, fontSize: '1.25rem', color: '#16a34a' }}>
                    ₪{effectiveUnattachedMatch.amount != null ? Number(effectiveUnattachedMatch.amount).toLocaleString('he-IL') : '0'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '1rem', fontSize: '0.82rem', color: '#64748b' }}>
                  <span>📅 תאריך רישום: {effectiveUnattachedMatch.date || 'לא צוין'}</span>
                  {effectiveUnattachedMatch.payerName && (
                    <span>👤 נרשם ע"י: {effectiveUnattachedMatch.payerName}</span>
                  )}
                </div>
                {effectiveUnattachedMatch.note && (
                  <div style={{ fontSize: '0.8rem', color: '#64748b', fontStyle: 'italic', marginTop: '0.2rem' }}>
                    הערה: "{effectiveUnattachedMatch.note}"
                  </div>
                )}
              </div>

              <div style={{ fontSize: '0.85rem', color: '#166534', lineHeight: 1.4, fontWeight: 600 }}>
                נמצאה הוצאה קיימת ללא חשבונית בסכום זהה. במקום לפתוח הוצאה כפולה, מומלץ לשייך את החשבונית אליה ישירות:
              </div>

              <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.2rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => onAttachToExisting(effectiveUnattachedMatch.id, true)}
                  style={{
                    flex: '1 1 200px',
                    background: '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    padding: '0.85rem 1rem',
                    borderRadius: '12px',
                    fontWeight: 800,
                    fontSize: '0.95rem',
                    cursor: 'pointer',
                    boxShadow: '0 3px 10px rgba(22, 163, 74, 0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem'
                  }}
                >
                  <span>📎 שייך להוצאה הקיימת וסגור</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    // Dismiss warning and let user proceed as new expense
                    setDismissedMatchId(effectiveUnattachedMatch.id);
                    if (ocrData) {
                      delete ocrData._unattachedMatch;
                    }
                  }}
                  style={{
                    background: 'white',
                    color: '#475569',
                    border: '1px solid #cbd5e1',
                    padding: '0.85rem 1rem',
                    borderRadius: '12px',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    cursor: 'pointer'
                  }}
                >
                  המשך כהוצאה חדשה בכל זאת
                </button>
              </div>
            </div>
          )}

          {retroInvoiceToEdit && ocrData?.amount && Number(retroInvoiceToEdit.amount) > 0 && Math.abs(Number(retroInvoiceToEdit.amount) - Number(ocrData.amount)) >= 1 && (
            <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', padding: '1rem', borderRadius: '8px', color: '#b45309', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.2rem' }}>⚠️</span>
              <div>
                <strong>שים לב לפער בסכום!</strong>
                <br/>
                הסכום המקורי שהקלדת היה ₪{retroInvoiceToEdit.amount}, אך מערכת ה-AI זיהתה בסריקה ₪{ocrData.amount}. 
                <br/>
                הסכום בטופס עודכן ל-₪{ocrData.amount}, אנא ודא שהסכום נכון לפני השמירה.
              </div>
            </div>
          )}


          {/* Credit Invoice Toggle */}
          <div style={{ display: 'flex', background: 'rgba(0,0,0,0.03)', borderRadius: 'var(--radius-lg)', padding: '0.4rem', marginBottom: '1.5rem', border: '1px solid var(--border-light)' }}>
            <button
              type="button"
              onClick={() => setIsCredit(false)}
              style={{ flex: 1, padding: '0.6rem', borderRadius: 'var(--radius-md)', border: 'none', background: !isCredit ? 'white' : 'transparent', color: !isCredit ? 'var(--primary)' : 'var(--text-secondary)', fontWeight: 'bold', boxShadow: !isCredit ? '0 2px 8px rgba(0,0,0,0.05)' : 'none', cursor: 'pointer', transition: 'all 0.2s' }}
            >
              חשבונית / קבלה
            </button>
            <button
              type="button"
              onClick={() => setIsCredit(true)}
              style={{ flex: 1, padding: '0.6rem', borderRadius: 'var(--radius-md)', border: 'none', background: isCredit ? '#fef2f2' : 'transparent', color: isCredit ? '#ef4444' : 'var(--text-secondary)', fontWeight: 'bold', boxShadow: isCredit ? '0 2px 8px rgba(239,68,68,0.1)' : 'none', cursor: 'pointer', transition: 'all 0.2s' }}
            >
              חשבונית זיכוי
            </button>
          </div>

          {/* Store Credit Question (Only if Credit) */}
          {isCredit && (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius-lg)', padding: '1rem', marginBottom: '1.5rem', animation: 'fadeIn 0.3s ease-out' }}>
              <p style={{ margin: '0 0 0.75rem 0', fontWeight: 'bold', color: '#991b1b', fontSize: '0.95rem' }}>האם הכסף הוחזר אליך לחשבון / אשראי?</p>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setIsStoreCredit(false)}
                  style={{ flex: 1, padding: '0.5rem', borderRadius: 'var(--radius-md)', border: !isStoreCredit ? '2px solid #ef4444' : '1px solid #fca5a5', background: !isStoreCredit ? '#ef4444' : 'white', color: !isStoreCredit ? 'white' : '#ef4444', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s' }}
                >
                  כן, קיבלתי זיכוי
                </button>
                <button
                  type="button"
                  onClick={() => setIsStoreCredit(true)}
                  style={{ flex: 1, padding: '0.5rem', borderRadius: 'var(--radius-md)', border: isStoreCredit ? '2px solid #ef4444' : '1px solid #fca5a5', background: isStoreCredit ? '#ef4444' : 'white', color: isStoreCredit ? 'white' : '#ef4444', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s' }}
                >
                  לא, נשאר בחנות
                </button>
              </div>
              {isStoreCredit && <p style={{ margin: '0.75rem 0 0 0', fontSize: '0.8rem', color: '#b91c1c' }}>הזיכוי יקוזז מסך הוצאות הפרויקט, אך לא יפגע בהתחשבנות שלך (כיוון ששילמת מכספך).</p>}
            </div>
          )}
          
          <input type="hidden" name="isCredit" value={isCredit ? 'true' : 'false'} />
          <input type="hidden" name="isStoreCredit" value={isStoreCredit ? 'true' : 'false'} />


          {isAnalyzing && (
            <div style={{ padding: '1.5rem', background: 'var(--bg-main)', borderRadius: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1rem', border: '1px solid var(--border-light)' }}>
              <div style={{ fontSize: '3rem', animation: 'bounce 1s infinite' }}>🤖</div>
              <div style={{ fontWeight: 'bold', color: 'var(--text-primary)' }}>מפענח את הקבלה...</div>
              <div style={{ fontSize: '1.5rem', fontFamily: 'monospace', color: 'var(--primary)', fontWeight: 'bold' }}>
                {ocrElapsedTime.toFixed(1)}s
              </div>
              <style>
                {`
                  @keyframes bounce {
                    0%, 100% { transform: translateY(0); }
                    50% { transform: translateY(-10px); }
                  }
                `}
              </style>
            </div>
          )}
          
          {/* OCR Performance Debug Panel - hidden by default to keep UI clean and prevent confusion */}

          {ocrDebugMessage && (
            <div style={{ padding: '1rem', background: '#fee2e2', color: '#991b1b', borderRadius: '12px', border: '1px solid #f87171', fontSize: '0.9rem', whiteSpace: 'pre-wrap', direction: 'rtl', textAlign: 'right' }}>
              {ocrDebugMessage}
            </div>
          )}


          {ocrData?._duplicateWarning && (
            <div style={{ padding: '1rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '12px', color: '#dc2626', fontSize: '0.9rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.2rem' }}>⚠️</span>
                <div>
                  <strong>חשד לכפילות מול מסמך קיים!</strong> {ocrData._duplicateWarning}
                </div>
              </div>
              
              {ocrData._duplicateInvoice && (ocrData._duplicateInvoice.attachmentUrl || ocrData._duplicateInvoice.imageUrl) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', background: 'white', padding: '1rem', borderRadius: '8px', border: '1px solid #fca5a5' }}>
                  
                  {/* CURRENT SCANNED INVOICE */}
                  <div style={{ textAlign: 'center' }}>
                    <p style={{ margin: '0 0 0.5rem 0', fontWeight: 'bold', fontSize: '1.1rem', color: '#b91c1c' }}>הסריקה החדשה (עכשיו)</p>
                    <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.9rem', color: '#666' }}>
                      {ocrData.date || 'לא זוהה תאריך'} • ₪{ocrData.amount || 'לא זוהה סכום'}
                    </p>
                    <div style={{ position: 'relative', display: 'inline-block', width: '100%' }}>
                      {(() => {
                        const url = scannedImage;
                        if (!url) return <div style={{height: '250px'}}/>;
                        if (url.includes('.pdf') || url.startsWith('data:application/pdf')) {
                          return <PdfThumbnail base64Uri={url} onClick={() => window.open(url, '_blank')} style={{ width: '100%', maxHeight: '350px', border: '1px solid #eee', borderRadius: '8px', cursor: 'pointer', objectFit: 'contain' }} />
                        }
                        return <img src={url} onClick={() => setPreviewImage(url)} style={{ width: '100%', maxHeight: '350px', border: '1px solid #eee', borderRadius: '8px', cursor: 'zoom-in', objectFit: 'contain' }} />
                      })()}
                      <div style={{ position: 'absolute', bottom: '0.5rem', left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,0.6)', color: 'white', padding: '0.3rem 0.6rem', borderRadius: '20px', fontSize: '0.8rem', pointerEvents: 'none' }}>לחץ להגדלה</div>
                    </div>
                  </div>

                  <hr style={{ width: '100%', border: 'none', borderTop: '2px dashed #fca5a5', margin: '0' }} />
                  
                  {/* EXISTING INVOICE */}
                  <div style={{ textAlign: 'center' }}>
                    <p style={{ margin: '0 0 0.5rem 0', fontWeight: 'bold', fontSize: '1.1rem', color: '#b91c1c' }}>רשומה קיימת במערכת</p>
                    <p style={{ margin: '0 0 0.2rem 0', fontSize: '0.9rem', color: '#666' }}>
                      {ocrData._duplicateInvoice.date} • ₪{ocrData._duplicateInvoice.amount}
                    </p>
                    <p style={{ margin: '0 0 0.8rem 0', fontSize: '0.8rem', color: '#888' }}>
                      הועלתה למערכת ב: {ocrData._duplicateInvoice.createdAt ? new Date(ocrData._duplicateInvoice.createdAt).toLocaleDateString('he-IL') : 'לא ידוע'}
                    </p>
                    <div style={{ position: 'relative', display: 'inline-block', width: '100%' }}>
                      {(() => {
                        const url = ocrData._duplicateInvoice.attachmentUrl || ocrData._duplicateInvoice.imageUrl;
                        if (url.includes('.pdf') || url.startsWith('data:application/pdf')) {
                          return <PdfThumbnail base64Uri={url} onClick={() => window.open(url, '_blank')} style={{ width: '100%', maxHeight: '350px', border: '1px solid #eee', borderRadius: '8px', cursor: 'pointer', objectFit: 'contain' }} />
                        }
                        return <img src={url} onClick={() => setPreviewImage(url)} style={{ width: '100%', maxHeight: '350px', border: '1px solid #eee', borderRadius: '8px', cursor: 'zoom-in', objectFit: 'contain' }} />
                      })()}
                      <div style={{ position: 'absolute', bottom: '0.5rem', left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,0.6)', color: 'white', padding: '0.3rem 0.6rem', borderRadius: '20px', fontSize: '0.8rem', pointerEvents: 'none' }}>לחץ להגדלה</div>
                    </div>
                  </div>
                  
                </div>
              )}
            </div>
          )}
          {ocrData?._docTypeWarning && (
            <div style={{ padding: '0.75rem 1rem', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '12px', color: '#d97706', fontSize: '0.9rem', display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.2rem' }}>📄</span>
              <div>
                <strong>סוג מסמך לא שגרתי:</strong> {ocrData._docTypeWarning}
              </div>
            </div>
          )}
          
          {ocrData?.documentType && (
            <div style={{ display: 'inline-flex', alignItems: 'center', alignSelf: 'flex-start', gap: '0.5rem', background: '#eef2ff', color: '#4f46e5', padding: '0.5rem 1rem', borderRadius: '999px', fontSize: '0.85rem', fontWeight: 'bold', border: '1px solid #c7d2fe' }}>
              📄 סוג מסמך (AI): {ocrData.documentType}
              <input type="hidden" name="documentType" value={ocrData.documentType} />
            </div>
          )}

          {/* Core Essential Fields (Apple-grade Progressive Disclosure: 3 clean fields upfront!) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            {renderSmartInput('supplier', 'text', 'שם העסק / תיאור', 'למשל: הום סנטר, חשמל...', formValues.supplier, !!ocrData.vendor, true)}
            <div style={{ display: 'flex', gap: '0.5rem', width: '100%' }}>
              {renderSmartInput(
                'amount',
                'number',
                isNoVat ? 'סכום נטו (₪)' : 'סכום כולל מע״מ (₪)',
                'סכום ₪',
                formValues.amount,
                !!ocrData.amount,
                true,
                '0.01'
              )}
              {renderSmartInput('date', 'date', 'תאריך ההוצאה', '', formValues.date, !!ocrData.date, true)}
            </div>
          </div>

          <input type="hidden" name="isNoVat" value={isNoVat ? 'true' : 'false'} />

          {/* NO-VAT CHECKBOX TOGGLE — Always visible right under Amount for immediate clarity */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: isNoVat ? '#f0fdf4' : '#f8fafc',
              border: isNoVat ? '1.5px solid #86efac' : '1px solid var(--border-light)',
              borderRadius: '12px',
              padding: '0.6rem 0.85rem',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onClick={() => {
              setIsNoVat((prev) => {
                const next = !prev;
                if (next) setFormValues((f) => ({ ...f, vatAmount: '' }));
                return next;
              });
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <input
                type="checkbox"
                checked={isNoVat}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIsNoVat(checked);
                  if (checked) setFormValues((f) => ({ ...f, vatAmount: '' }));
                }}
                onClick={(e) => e.stopPropagation()}
                style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#16a34a', flexShrink: 0 }}
              />
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 800, color: isNoVat ? '#15803d' : 'var(--text-primary)' }}>
                  הוצאה ללא מע״מ (פטור / מיסי מקרקעין)
                </span>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                  לדוגמה: מס שבח, מס רכישה, היטל השבחה או קנסות
                </span>
              </div>
            </div>
            {isNoVat && (
              <span style={{ fontSize: '0.72rem', fontWeight: 800, background: '#dcfce7', color: '#166534', padding: '2px 7px', borderRadius: '999px', flexShrink: 0 }}>
                0 ₪ מע״מ
              </span>
            )}
          </div>

          {/* Non-Tax / Cash Internal Expense Toggle (No invoice exists, excluded from accountant/tax reports!) */}
          <input type="hidden" name="nonTaxExpense" value={nonTaxExpense ? 'true' : 'false'} />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: nonTaxExpense ? '#f1f5f9' : '#f8fafc',
              border: nonTaxExpense ? '1.5px solid #475569' : '1px solid var(--border-light)',
              borderRadius: '12px',
              padding: '0.6rem 0.85rem',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onClick={() => {
              setNonTaxExpense((prev) => {
                const next = !prev;
                if (next) {
                  setIsNoVat(true);
                  setFormValues((f) => ({ ...f, vatAmount: '' }));
                }
                return next;
              });
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <input
                type="checkbox"
                checked={nonTaxExpense}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setNonTaxExpense(checked);
                  if (checked) {
                    setIsNoVat(true);
                    setFormValues((f) => ({ ...f, vatAmount: '' }));
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#334155', flexShrink: 0 }}
              />
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 800, color: nonTaxExpense ? '#0f172a' : 'var(--text-primary)' }}>
                  💵 הוצאה פנימית (ללא חשבונית / לא למס)
                </span>
                <span style={{ fontSize: '0.71rem', color: 'var(--text-secondary)' }}>
                  נכלל בעלויות ובהתחשבנות שותפים • ללא מע״מ • מוחרג מדוח רו״ח ומאזהרת חוסר קבלה
                </span>
              </div>
            </div>
            {nonTaxExpense && (
              <span style={{ fontSize: '0.7rem', fontWeight: 800, background: '#e2e8f0', color: '#334155', padding: '2px 7px', borderRadius: '999px', flexShrink: 0 }}>
                פנימי
              </span>
            )}
          </div>

          {/* Collapsible Advanced Accounting Details (Client, VAT #, Invoice #, Company ID) */}
          <button
            type="button"
            onClick={() => setShowAdvancedFields((prev) => !prev)}
            style={{
              width: '100%',
              padding: '0.56rem 0.85rem',
              borderRadius: '12px',
              border: '1px solid var(--border-light)',
              background: showAdvancedFields ? '#eef2ff' : '#f8fafc',
              color: showAdvancedFields ? '#3730a3' : '#475569',
              fontSize: '0.81rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>{showAdvancedFields ? '▾ הסתר פרטי הנה״ח נוספים' : '➕ פרטים נוספים (ח.פ, אסמכתא, מע״מ, לכבוד)'}</span>
          </button>

          {showAdvancedFields && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', padding: '0.75rem', borderRadius: '14px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', gap: '0.5rem', width: '100%', flexWrap: 'wrap' }}>
                {renderSmartInput('clientName', 'text', 'מקבל השירות (לכבוד)', 'אופציונלי', formValues.clientName, !!ocrData.clientName, false)}
                {!isNoVat ? (
                  renderSmartInput('vatAmount', 'number', 'סכום מע״מ (₪)', 'אופציונלי', formValues.vatAmount, !!ocrData.vatAmount, false, '0.01')
                ) : (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: '130px' }}>
                    <label style={{ fontSize: '0.85rem', color: '#16a34a', fontWeight: 'bold' }}>
                      סטטוס מע״מ
                    </label>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.875rem',
                      borderRadius: '12px',
                      background: '#f0fdf4',
                      border: '1.5px solid #86efac',
                      color: '#15803d',
                      fontSize: '0.84rem',
                      fontWeight: 700
                    }}>
                      <span>🛡️</span>
                      <span>פטור ממע״מ (0 ₪)</span>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', width: '100%', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: '130px' }}>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 'bold', display: 'flex', justifyContent: 'space-between' }}>
                    <span>מס&apos; חשבונית / אסמכתא</span>
                    {!!ocrData.invoiceNumber && <span title="זוהה אוטומטית ע״י AI" style={{ color: '#10b981', fontSize: '0.82rem' }}>✨ AI</span>}
                  </label>
                  <input name="invoiceNumber" defaultValue={ocrData.invoiceNumber || ''} placeholder="אופציונלי" style={{ width: '100%', padding: '0.8rem', borderRadius: '12px', border: !!ocrData.invoiceNumber ? '2px solid #10b981' : '1px solid var(--border-light)', background: !!ocrData.invoiceNumber ? '#ecfdf5' : '#ffffff', fontSize: '0.95rem', color: 'var(--text-primary)' }} />
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: '130px' }}>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 'bold', display: 'flex', justifyContent: 'space-between' }}>
                    <span>ח.פ / עוסק מורשה</span>
                    {!!ocrData.vatNumber && <span title="זוהה אוטומטית ע״י AI" style={{ color: '#10b981', fontSize: '0.82rem' }}>✨ AI</span>}
                  </label>
                  <input name="vatNumber" defaultValue={ocrData.vatNumber || ''} placeholder="אופציונלי" style={{ width: '100%', padding: '0.8rem', borderRadius: '12px', border: !!ocrData.vatNumber ? '2px solid #10b981' : '1px solid var(--border-light)', background: !!ocrData.vatNumber ? '#ecfdf5' : '#ffffff', fontSize: '0.95rem', color: 'var(--text-primary)' }} />
                </div>
              </div>
            </div>
          )}
          
          {effectiveValidMembers.length > 0 && (
            selectedCategory === 'העברה/קיזוז' || selectedCategory === 'הכנסת עסק' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>
                  {selectedCategory === 'העברה/קיזוז' ? 'מאת (משלם)' : 'מי שמר את הכסף? (מוחזק אצל)'}
                </label>
                <select 
                  required 
                  value={selectedPayerId} 
                  onChange={e => setSelectedPayerId(e.target.value)}
                  style={{ padding: '0.875rem', borderRadius: '12px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'rgba(0,0,0,0.02)' }}
                >
                  <option value={user?.id || 'me'}>{user?.realName || 'אני'}</option>
                  {effectiveValidMembers.map((m: any) => (
                    <option key={m.userId} value={m.userId}>{m.name}</option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <PayerSplitEditor
                  totalAmount={Number(formValues.amount) || 0}
                  allPartners={allPartnerOptions}
                  selectedPayerId={selectedPayerId}
                  onSelectSinglePayer={setSelectedPayerId}
                  splitMode={payerSplitMode}
                  onChangeSplitMode={setPayerSplitMode}
                  payerSplits={payerSplits}
                  onChangePayerSplits={setPayerSplits}
                  payerSplitPercents={payerSplitPercents}
                  onChangePayerSplitPercents={setPayerSplitPercents}
                  label="מי שילם?"
                />
                <input type="hidden" name="payerSplitMode" value={payerSplitMode} />
                <input type="hidden" name="payerSplitsJson" value={payerSplitMode !== 'single' ? JSON.stringify(payerSplits) : ''} />
              </>
            )
          )}
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>קטגוריית הוצאה</label>
            <select 
              required 
              value={selectedCategory}
              onChange={e => {
                setSelectedCategory(e.target.value);
                if (e.target.value !== 'other') {
                  setCustomCategoryText('');
                  setCustomCategoryConfirmed(false);
                }
              }}
              style={{ padding: '0.875rem', borderRadius: '12px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'rgba(0,0,0,0.02)' }}
            >
              <option value="כללי">כללי</option>
              <option value="רכבים ותחבורה">רכבים ותחבורה</option>
              <option value="תקשורת">תקשורת</option>
              <option value="חומרים">חומרים</option>
              <option value="הנהלת חשבונות">הנהלת חשבונות</option>
              {customCategories && customCategories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
              {validMembers.some(m => m.userId === 'virtual_treasury_member') && (
                <>
                  <option value="הכנסת עסק">הכנסת עסק</option>
                  <option value="העברה/קיזוז">העברה/קיזוז (קופה/שותף)</option>
                </>
              )}
              <option value="other">אחר (הזן קטגוריה)...</option>
            </select>
            {selectedCategory === 'other' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.2rem' }}>
                {customCategoryConfirmed && customCategoryText.trim() ? (
                  <>
                    <input type="hidden" name="categoryCustom" value={customCategoryText.trim()} />
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        padding: '0.68rem 0.85rem',
                        borderRadius: '12px',
                        background: '#f0fdf4',
                        border: '1.5px solid #86efac',
                        color: '#15803d',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                        <span>✅</span>
                        <span style={{ fontSize: '0.86rem', fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          קטגוריה חדשה: &quot;{customCategoryText.trim()}&quot; (תישמר ברשימה)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCustomCategoryConfirmed(false)}
                        style={{
                          padding: '0.25rem 0.6rem',
                          borderRadius: '8px',
                          border: '1px solid #86efac',
                          background: '#ffffff',
                          color: '#166534',
                          fontSize: '0.76rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        ערוך
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'stretch' }}>
                      <input
                        required
                        name="categoryCustom"
                        value={customCategoryText}
                        onChange={(e) => {
                          setCustomCategoryText(e.target.value);
                          setCustomCategoryConfirmed(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && customCategoryText.trim()) {
                            e.preventDefault();
                            setCustomCategoryConfirmed(true);
                          }
                        }}
                        placeholder="הקלד שם קטגוריה חדשה..."
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: '0.8rem 0.9rem',
                          borderRadius: '12px',
                          border: '1.5px solid var(--primary)',
                          fontSize: '0.98rem',
                          background: '#fff',
                        }}
                      />
                      <button
                        type="button"
                        disabled={!customCategoryText.trim()}
                        onClick={() => {
                          if (customCategoryText.trim()) setCustomCategoryConfirmed(true);
                        }}
                        style={{
                          padding: '0 0.95rem',
                          borderRadius: '12px',
                          border: 'none',
                          background: customCategoryText.trim() ? '#16a34a' : '#cbd5e1',
                          color: '#ffffff',
                          fontSize: '0.86rem',
                          fontWeight: 900,
                          cursor: customCategoryText.trim() ? 'pointer' : 'not-allowed',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        ✓ אשר
                      </button>
                    </div>
                    {customCategoryText.trim() && (
                      <div style={{ fontSize: '0.75rem', color: '#15803d', fontWeight: 700, paddingRight: '0.2rem' }}>
                        ✓ &quot;{customCategoryText.trim()}&quot; תתווסף אוטומטית לרשימת הקטגוריות שלך בשמירה
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
          
          {selectedCategory === 'העברה/קיזוז' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>אל (מקבל)</label>
              <select 
                required 
                name="targetId"
                style={{ padding: '0.875rem', borderRadius: '12px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'rgba(0,0,0,0.02)' }}
              >
                <option value="" disabled selected>בחר מקבל...</option>
                <option value={user?.id || 'me'}>{user?.realName || 'אני'}</option>
                {validMembers.map((m: any) => (
                  <option key={`target_${m.userId}`} value={m.userId}>{m.name}</option>
                ))}
              </select>
            </div>
          )}
          
          <textarea name="note" placeholder="הערות (אופציונלי)" rows={2} style={{ padding: '0.875rem', borderRadius: '12px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'rgba(0,0,0,0.02)', resize: 'vertical' }}></textarea>

          {/* Manual-Only Direct Receipt/PDF Attachment WITHOUT OCR (Never affects automatic OCR scan flows!) */}
          {!scannedImage && !isAnalyzing && (
            <div
              style={{
                padding: '0.75rem 0.9rem',
                borderRadius: '13px',
                border: manualAttachmentUrl ? '1.5px solid #86efac' : '1.5px dashed #cbd5e1',
                background: manualAttachmentUrl ? '#f0fdf4' : '#f8fafc',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <input
                ref={manualFileInputRef}
                type="file"
                accept="image/*,application/pdf,.pdf"
                onChange={handleManualAttachWithoutOcr}
                style={{ display: 'none' }}
              />
              {manualUploadPercent !== null ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 800, color: '#1e3a8a' }}>
                    <span>☁️ מצרף קובץ ללא OCR...</span>
                    <span>{manualUploadPercent}%</span>
                  </div>
                  <div style={{ width: '100%', height: '6px', borderRadius: '999px', background: '#dbeafe', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.max(5, manualUploadPercent)}%`, height: '100%', background: '#4f46e5', transition: 'width 0.15s ease' }} />
                  </div>
                </div>
              ) : manualAttachmentUrl ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#15803d', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    ✅ צורף ללא OCR: {manualAttachmentName || 'קובץ מצורף'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setManualAttachmentUrl(null);
                      setManualAttachmentRawPdfUrl(null);
                      setManualAttachmentName('');
                    }}
                    style={{
                      padding: '0.25rem 0.6rem',
                      borderRadius: '8px',
                      border: '1px solid #fca5a5',
                      background: '#fff',
                      color: '#dc2626',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    ✕ הסר
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setManualUploadError(null);
                    manualFileInputRef.current?.click();
                  }}
                  style={{
                    width: '100%',
                    padding: '0.68rem 0.85rem',
                    borderRadius: '10px',
                    border: '1.5px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#334155',
                    fontWeight: 800,
                    fontSize: '0.86rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem',
                  }}
                >
                  <span>📎</span>
                  <span>צרף חשבונית / קבלה — תמונה או PDF</span>
                </button>
              )}
              {manualUploadError && (
                <div style={{ fontSize: '0.78rem', color: '#dc2626', fontWeight: 700, textAlign: 'center' }}>
                  ⚠️ {manualUploadError}
                </div>
              )}
            </div>
          )}

          {/* Collapsible Non-Accounting Supporting Documents (e.g. Bank Transfer Confirmation while waiting for Tax Invoice) */}
          {currentSpace?.id && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <button
                type="button"
                onClick={() => setShowSupportingDocs((prev) => !prev)}
                style={{
                  width: '100%',
                  padding: '0.56rem 0.85rem',
                  borderRadius: '12px',
                  border: '1px solid var(--border-light)',
                  background: showSupportingDocs || supportingDocs.length > 0 ? '#f0f9ff' : '#f8fafc',
                  color: showSupportingDocs || supportingDocs.length > 0 ? '#0369a1' : '#475569',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>
                  {showSupportingDocs
                    ? '▾ הסתר מסמכים נלווים (אישור העברה / משלוח)'
                    : '🏦 מסמכים נלווים — אישור העברה / תעודת משלוח (אופציונלי)'}
                </span>
                {supportingDocs.length > 0 && (
                  <span style={{ fontSize: '0.7rem', background: '#0284c7', color: '#ffffff', padding: '1px 7px', borderRadius: '999px', fontWeight: 900 }}>
                    {supportingDocs.length}
                  </span>
                )}
              </button>

              {showSupportingDocs && (
                <InvoiceSupportingDocsStrip
                  spaceId={currentSpace.id}
                  docs={supportingDocs}
                  uploadedByName={user?.realName || user?.nickname || 'שותף'}
                  compact
                  onChangeDocs={setSupportingDocs}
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
            </div>
          )}

          {/* Sticky Apple-Grade Save Footer with Live Amount Preview */}
          <div
            style={{
              position: 'sticky',
              bottom: '-2rem',
              marginTop: '0.5rem',
              marginLeft: '-2rem',
              marginRight: '-2rem',
              padding: '0.75rem 2rem calc(0.85rem + env(safe-area-inset-bottom, 0px))',
              background: 'rgba(255,255,255,0.96)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              borderTop: '1px solid #e2e8f0',
              zIndex: 15,
            }}
          >
            {ocrData?._duplicateWarning && (
              <button type="button" onClick={() => handleCloseForm()} style={{ width: '100%', marginBottom: '0.65rem', background: '#fee2e2', color: '#b91c1c', border: '1px solid #f87171', padding: '0.85rem', borderRadius: '12px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.95rem', transition: 'all 0.2s ease' }}>
                דלג על חשבונית זו (כפילות)
              </button>
            )}
            <div style={{
              marginBottom: '0.5rem',
              color: '#64748b',
              fontSize: '0.75rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.35rem',
              lineHeight: 1.35,
              textAlign: 'center',
            }}>
              <span>🔒</span>
              <span>אין חיובים אמיתיים — תמיד ניתן לערוך או למחוק בכל רגע.</span>
            </div>
            <button
              type="submit"
              disabled={!isFormValid && !isAnalyzing}
              style={{
                width: '100%',
                background: (isFormValid || isAnalyzing) ? 'var(--primary)' : '#9ca3af',
                color: 'white',
                border: 'none',
                padding: '0.95rem 1rem',
                borderRadius: '13px',
                cursor: (isFormValid || isAnalyzing) ? 'pointer' : 'not-allowed',
                fontWeight: 900,
                fontSize: '1rem',
                boxShadow: (isFormValid || isAnalyzing) ? '0 4px 14px rgba(79, 70, 229, 0.32)' : 'none',
                transition: 'all 0.2s ease',
              }}
            >
              {(() => {
                const baseLabel = retroInvoiceToEdit ? '💾 שמור וצרף חשבונית' : '💾 שמור הוצאה';
                const amt = Number(formValues.amount);
                return amt > 0 ? `${baseLabel} • ₪${amt.toLocaleString('he-IL')}` : baseLabel;
              })()}
            </button>
          </div>
        </form>
        
        {scannedImage && (
          <div style={{ marginTop: '1.5rem', textAlign: 'center' }}>
            <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>מסמך מצורף (נסרק בהצלחה):</p>
            {(scannedImage.includes('.pdf') || scannedImage.startsWith('data:application/pdf')) ? (
              <PdfThumbnail 
                base64Uri={scannedImage}
                onClick={() => window.open(scannedImage, '_blank')}
                style={{ maxWidth: '100%', maxHeight: '200px', border: '1px solid var(--border-light)', borderRadius: '12px', objectFit: 'contain', cursor: 'pointer' }}
              />
            ) : (
              <img 
                src={scannedImage} 
                alt="Scanned Attachment" 
                onClick={() => setPreviewImage(scannedImage)}
                style={{ maxWidth: '100%', maxHeight: '200px', border: '1px solid var(--border-light)', borderRadius: '12px', objectFit: 'contain', cursor: 'zoom-in' }} 
              />
            )}
          </div>
        )}
        {isAnalyzing && (
          <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', zIndex: 99999, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
            <style dangerouslySetInnerHTML={{__html: `
              @keyframes pulsebot { 0% { transform: scale(1); } 50% { transform: scale(1.1); } 100% { transform: scale(1); } }
            `}} />
            <div style={{ fontSize: '4rem', marginBottom: '1rem', animation: 'pulsebot 1.5s infinite' }}>🤖</div>
            <h2 style={{ margin: 0 }}>מפענח נתונים...</h2>
            <p style={{ marginTop: '0.5rem', opacity: 0.8 }}>קורא את החשבונית בעזרת בינה מלאכותית</p>
          </div>
        )}
      </div>
    </>
  );
}
