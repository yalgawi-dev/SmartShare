"use client";
import { isDuplicateInvoice } from '../../utils/duplicateCheck';
import { matchInvoiceToExpenses } from '../../utils/invoiceMatcher';
import { recordTelemetryAction } from '../../utils/telemetryTracker';
import { authedFetch } from '@/utils/authedFetch';
// @ts-nocheck

import { PartnersInviteModal } from './Partners/PartnersInviteModal';
import React, { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useSpaces } from '../../app/context/SpacesContext';
import { useAuth } from '../../app/context/AuthContext';
import { FinanceSummary } from './Finance/FinanceSummary';
import { FinanceOnboardingCard } from './Finance/FinanceOnboardingCard';
import { FinanceInbox } from './Finance/FinanceInbox';
import { calculateCurrentSharesSnapshot, getOtherSpaceParticipants } from '../../utils/partnerUtils';
import { parseFormattedAmount } from '../../utils/numberFormat';
import { FinanceTransactions } from './Finance/FinanceTransactions';
import { FinanceAddExpenseForm } from './Finance/FinanceAddExpenseForm';
import { buildSpacePartnerOptions, detectJointTopUp } from './Finance/PayerSplitEditor';
import { FinanceTransferModal } from './Finance/FinanceTransferModal';
import {
  SHARED_POOL_PAYER_LABEL,
  type TransferFundingSource,
} from '@/utils/partnerSettlementMath';
import { ContractLedgersHub } from './Finance/Contracts/ContractLedgersHub';
import { isLedgerActive, recordContractPropertyExpense, subscribeSpaceContractLedgers } from '@/services/contractLedgerService';
import type { ContractLedger } from '@/types/contractLedger';
import {
  filterVisibleContractLedgers,
  filterVisibleInvoicesForPartner,
} from '@/utils/contractPrivacy';
import { isCashboxEnabled, createVirtualTreasury } from './Cashbox/CashboxEngine';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { shareDocument } from '@/utils/documentUtils';
import VersionBadge from '@/components/common/VersionBadge';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { getDateRangeForPreset, normalizeToYMD } from '../../utils/dateUtils';

const FinanceWidget = forwardRef(({ space, activePartnersCount, onRemove, isAddingExpense, setIsAddingExpense, onRestrictedAction, activeTab, setActiveTab, onOpenPartnersModal, onOpenInvitePartner, onOpenScanner }: { space: any, activePartnersCount: number, onRemove?: () => void, isAddingExpense?: boolean, setIsAddingExpense?: (v: boolean) => void, onRestrictedAction?: (action: () => void) => void, activeTab: 'summary'|'transactions'|'inbox', setActiveTab: (tab: 'summary'|'transactions'|'inbox') => void, onOpenPartnersModal?: () => void, onOpenInvitePartner?: () => void, onOpenScanner?: () => void }, ref) => {
  const { user } = useAuth();
  const { spaces } = useSpaces();
  const router = useRouter();

  // Keep fresh references to avoid any stale closure bugs when called via imperative handles
  const spaceRef = useRef(space);
  useEffect(() => {
    spaceRef.current = space;
  }, [space]);

  const spacesRef = useRef(spaces);
  useEffect(() => {
    spacesRef.current = spaces;
  }, [spaces]);
  
  // Check if current user is a restricted partner (pending / guest)
  // NOTE: isRestricted logic lives in page.tsx (Single Source of Truth).
  // FinanceWidget receives it as a callback to avoid duplication.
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

  const handleRestrictedAction = (action: () => void) => {
    if (onRestrictedAction) {
      onRestrictedAction(action);
    } else {
      action(); // fallback if prop not supplied
    }
  };

  const rootRef = useRef<HTMLDivElement>(null);
  const runOcrPipelineRef = useRef<any>(null);
  
  useImperativeHandle(ref, () => ({
    processScan: (url: string, allPages?: string[], retroInvoice?: any, rawPdfSource?: Blob | string, skipOcr?: boolean) => {
      if (runOcrPipelineRef.current) {
        runOcrPipelineRef.current(url, allPages, retroInvoice, rawPdfSource, skipOcr);
      } else {
        runOcrPipeline(url, allPages, retroInvoice, rawPdfSource, skipOcr);
      }
    },
    processBatch: (urls: string[]) => {
      if (!urls || urls.length === 0) return;
      if (urls.length > 1) {
        setBatchQueue(urls.slice(1));
        setToastMsg(`מעבד חשבונית 1 מתוך ${urls.length}...`);
        setTimeout(() => setToastMsg(null), 3500);
      }
      if (runOcrPipelineRef.current) {
        runOcrPipelineRef.current(urls[0]);
      } else {
        runOcrPipeline(urls[0]);
      }
    },
    setFilter: (newFilter: 'all' | 'pending_me' | 'pending_partners' | 'dispute' | 'archive' | 'no_receipt') => {
      setActiveTab('transactions');
      setFilter(newFilter);
    },
    scrollIntoView: (options: any) => {
      rootRef.current?.scrollIntoView(options);
    }
  }));

  const [filter, setFilter] = useState<'all' | 'pending_me' | 'pending_partners' | 'dispute' | 'archive' | 'no_receipt'>('all');
  const isContractLedgersEnabled = Boolean(space.settings?.enableContractLedgers);
  const [liveContractLedgers, setLiveContractLedgers] = useState<ContractLedger[]>([]);
  const [contractLedgersLoaded, setContractLedgersLoaded] = useState(false);
  const healedOrphanIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!space?.id || !isContractLedgersEnabled) {
      setLiveContractLedgers([]);
      setContractLedgersLoaded(false);
      return;
    }
    return subscribeSpaceContractLedgers(space.id, (list) => {
      setLiveContractLedgers(list);
      setContractLedgersLoaded(true);
    });
  }, [space?.id, isContractLedgersEnabled]);

  const [financeViewMode, setFinanceViewMode] = useState<'partners' | 'contracts'>(() => {
    if (typeof window !== 'undefined') {
      const mode = new URLSearchParams(window.location.search).get('mode');
      if (mode === 'contracts') return 'contracts';
    }
    return 'partners';
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !isContractLedgersEnabled) return;
    const mode = new URLSearchParams(window.location.search).get('mode');
    if (mode === 'contracts') {
      setFinanceViewMode('contracts');
    }
  }, [isContractLedgersEnabled]);

  // Sync internal financeViewMode when parent template shell (e.g. RentalHub) switches between 'contracts' and 'summary'
  useEffect(() => {
    if (!isContractLedgersEnabled) return;
    if ((activeTab as string) === 'contracts') {
      setFinanceViewMode('contracts');
    } else if (activeTab === 'summary' || activeTab === 'transactions' || activeTab === 'inbox') {
      setFinanceViewMode('partners');
    }
  }, [activeTab, isContractLedgersEnabled]);

  // Broadcast active finance mode to FloatingActionBar so the bottom dock adapts cleanly (Rule 16)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mode = isContractLedgersEnabled ? financeViewMode : 'partners';
    window.dispatchEvent(new CustomEvent('smartshare:finance_mode_change', { detail: { mode } }));
    const onSwitchPartners = () => setFinanceViewMode('partners');
    const onOpenReports = () => router.push(`/space/${space.id}/reports`);
    window.addEventListener('smartshare:finance_switch_partners', onSwitchPartners);
    window.addEventListener('smartshare:open_reports', onOpenReports);
    return () => {
      window.removeEventListener('smartshare:finance_switch_partners', onSwitchPartners);
      window.removeEventListener('smartshare:open_reports', onOpenReports);
      window.dispatchEvent(new CustomEvent('smartshare:finance_mode_change', { detail: { mode: 'partners' } }));
    };
  }, [isContractLedgersEnabled, financeViewMode, router, space.id]);
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);
  
  const [retroInvoiceToEdit, setRetroInvoiceToEdit] = useState<any>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [ocrData, setOcrData] = useState<{amount?: number, date?: string, vendor?: string, clientName?: string, vatNumber?: string, invoiceNumber?: string, pages?: string[], [key: string]: any}>({});
  const [ocrDebugMessage, setOcrDebugMessage] = useState<string | null>(null);
  const [ocrElapsedTime, setOcrElapsedTime] = useState<number>(0);
  const [scannedImage, setScannedImage] = useState<string | null>(null);
  const [reviewingInboxItemId, setReviewingInboxItemId] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  useHardwareBack(Boolean(previewImage), () => setPreviewImage(null), 'finance-receipt-preview');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [batchQueue, setBatchQueue] = useState<string[]>([]);

  const searchParams = useSearchParams();
    const [selectedPayerId, setSelectedPayerId] = useState<string>('me');
    
    useEffect(() => {
      const p = searchParams?.get('payerId');
      if (p) setSelectedPayerId(p);
    }, [searchParams]);
  const [selectedCategory, setSelectedCategory] = useState('כללי');

  const [preselectedAmount, setPreselectedAmount] = useState<number | undefined>(undefined);
  const [preselectedFromId, setPreselectedFromId] = useState<string | undefined>(undefined);
  const [preselectedTargetId, setPreselectedTargetId] = useState<string | undefined>(undefined);
  const [preselectedReceiverSharePercent, setPreselectedReceiverSharePercent] = useState<number>(50);

  const onTriggerTransfer = (targetId?: string, amount?: number, fromId?: string, receiverSharePercent?: number) => {
    setSelectedCategory('העברה/קיזוז');
    setPreselectedFromId(fromId || undefined);
    setPreselectedTargetId(targetId || undefined);
    setPreselectedAmount(typeof amount === 'number' && !Number.isNaN(amount) ? Math.round(amount * 100) / 100 : undefined);
    setPreselectedReceiverSharePercent(
      typeof receiverSharePercent === 'number' && receiverSharePercent > 0 && receiverSharePercent < 100
        ? receiverSharePercent
        : 50
    );
    if (setIsAddingExpense) setIsAddingExpense(true);
  };
  const { addInvoice, updateInvoice, attachFileToInvoice, updateSpaceSettings, updateSharesBulk, getRoleForSpace, getTokenForSpace, removeInboxItem } = useSpaces();
  const myRole = getRoleForSpace(space.id);
  const isCreatorMe = myRole === 'creator' || (space.creatorId && user?.id === space.creatorId);
  const myEffectiveId = user?.id || 'me';
  const [showInviteModal, setShowInviteModal] = useState(false);
  const isSharedOnly = Boolean(space.settings?.sharedExpensesOnly || space.settings?.disableSettlements);

  const handleInviteClick = () => {
    if (onRestrictedAction) {
      onRestrictedAction(() => {
        if (myMember && myMember.canInvitePartners === false && !user?.isAdmin) {
          alert('אין לך הרשאה להזמין שותפים במרחב זה.');
        } else {
          setShowInviteModal(true);
        }
      });
    } else if (myMember && myMember.canInvitePartners === false && !user?.isAdmin) {
      alert('אין לך הרשאה להזמין שותפים במרחב זה.');
    } else {
      setShowInviteModal(true);
    }
  };

  
  const [showFabMenu, setShowFabMenu] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setShowFabMenu(false);
      const reader = new FileReader();
      reader.onload = (ev) => {
         const url = ev.target?.result as string;
         setScannedImage(url);
         runOcrPipeline(url, undefined);
      };
      reader.readAsDataURL(file);
    }
  };
const [isMounted, setIsMounted] = useState(false);
  const uploadPromiseRef = useRef<Promise<string> | null>(null);
  const rawPdfUploadPromiseRef = useRef<Promise<string | undefined> | null>(null);
  const [rawPdfUrl, setRawPdfUrl] = useState<string | null>(null);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  
  

  const runOcrPipeline = async (imgUrl: string, allPages?: string[], retroInvoice?: any, rawPdfSource?: Blob | string, skipOcr?: boolean) => {
    if (retroInvoice) setRetroInvoiceToEdit(retroInvoice); else setRetroInvoiceToEdit(null);
    setIsScanning(false);
    if(setIsAddingExpense) setIsAddingExpense(true); // Open the form immediately
    setOcrData({}); // Clear old data
    setOcrElapsedTime(0);
    rawPdfUploadPromiseRef.current = null;
    setRawPdfUrl(null);

    // Manual-Only External Share (WITHOUT OCR): attach & upload in background, 0 OCR API calls!
    if (skipOcr) {
      setIsAnalyzing(false);
      setScannedImage(imgUrl);
      try {
        const { uploadImageToStorage, uploadBlobToStorage } = await import('../../lib/firebase');
        if (rawPdfSource instanceof Blob) {
          rawPdfUploadPromiseRef.current = uploadBlobToStorage(
            rawPdfSource,
            `invoices/${space.id}/manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.pdf`
          ).then((u) => { setRawPdfUrl(u); return u; }).catch(() => undefined);
        }
        if (imgUrl && !imgUrl.startsWith('http')) {
          uploadPromiseRef.current = uploadImageToStorage(
            imgUrl,
            `invoices/${space.id}/manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.webp`
          );
        }
      } catch (err) {
        console.warn('Manual background upload warning:', err);
      }
      return;
    }

    setIsAnalyzing(true);
    
    if (imgUrl && (imgUrl.includes('image/heic') || imgUrl.includes('image/heif'))) {
      alert("סוג קובץ זה (HEIC) אינו נתמך כרגע בסורק המהיר. אנא העלה תמונה רגילה (JPG/PNG).");
      setIsAnalyzing(false);
      if(setIsAddingExpense) setIsAddingExpense(false);
      return;
    }
    
    const startTime = Date.now();
    const timerInterval = setInterval(() => {
      setOcrElapsedTime((Date.now() - startTime) / 1000);
    }, 100);

    try {
      const { uploadImageToStorage, db } = await import('../../lib/firebase');
      const { doc, getDoc, setDoc, updateDoc, increment } = await import('firebase/firestore');
      const { downscaleBase64, mergeImagesCleanly } = await import('../../utils/imageOptimizer');
      
      let processingUrl = imgUrl;
      
      // Merge multiple pages into one vertical strip (booklet)
      if (allPages && allPages.length > 1 && !imgUrl.startsWith('data:application/pdf')) {
          try {
            processingUrl = await mergeImagesCleanly(allPages);
          } catch (e) {
          console.error('Merge failed', e);
        }
      }
      
      // Check if this is a PDF (check data uri, file extension, or inspect blob if blob: url)
      let isPdf = processingUrl.startsWith('data:application/pdf') || processingUrl.includes('application/pdf') || processingUrl.toLowerCase().includes('.pdf');
      if (!isPdf && processingUrl.startsWith('blob:')) {
        try {
          const headRes = await fetch(processingUrl);
          const blobType = headRes.headers.get('content-type') || '';
          if (blobType.includes('application/pdf')) {
            isPdf = true;
          }
        } catch (e) {}
      }

      // Track B2 (Background - Non Blocking): Check if original PDF is authentic signed/vector, and upload intact original PDF
      if (isPdf || rawPdfSource) {
        (async () => {
          try {
            let pdfBlob: Blob | null = null;
            if (rawPdfSource instanceof Blob) {
              pdfBlob = rawPdfSource;
            } else if (typeof rawPdfSource === 'string' && rawPdfSource.startsWith('data:application/pdf')) {
              pdfBlob = await fetch(rawPdfSource).then(r => r.blob()).catch(() => null);
            } else if (imgUrl.startsWith('blob:') && isPdf) {
              pdfBlob = await fetch(imgUrl).then(r => r.blob()).catch(() => null);
            } else if (imgUrl.startsWith('data:application/pdf')) {
              pdfBlob = await fetch(imgUrl).then(r => r.blob()).catch(() => null);
            }

            if (pdfBlob) {
              const buffer = await pdfBlob.arrayBuffer();
              const { analyzePdfStructure, isTrueOriginalPdf } = await import('../../utils/imageOptimizer');
              const analysis = await analyzePdfStructure(buffer);
              const isOriginalSignedOrVector = isTrueOriginalPdf(analysis, pdfBlob.size);

              if (isOriginalSignedOrVector) {
                const { uploadBlobToStorage } = await import('../../lib/firebase');
                const rawPdfPath = `invoices/${space.id}/${Date.now()}_original.pdf`;
                rawPdfUploadPromiseRef.current = uploadBlobToStorage(pdfBlob, rawPdfPath).then(uploadedUrl => {
                  setRawPdfUrl(uploadedUrl);
                  return uploadedUrl;
                }).catch(err => {
                  console.warn('Background raw PDF upload failed:', err);
                  return undefined;
                });
              }
            }
          } catch (err) {
            console.warn('PDF original check failed:', err);
          }
        })();
      }
      
      let ocrPayload = processingUrl;
      let archiveImgUrl = processingUrl;
      
      if (isPdf) {
        // Industry standard: convert PDF to optimized crisp JPEG to prevent cloud bloat and ensure fast processing
        const converted = await downscaleBase64(processingUrl, 1500, 0.85);
        archiveImgUrl = converted;
        ocrPayload = await downscaleBase64(converted, 800, 0.60);
      } else {
        // --- TRACK A (Foreground): The 40KB OCR Micro-Payload ---
        // Scale down aggressively (800px, 60% quality) just for the AI.
        ocrPayload = await downscaleBase64(imgUrl, 800, 0.60);
        
        // --- TRACK B (Background): The High Quality Archive ---
        archiveImgUrl = await downscaleBase64(imgUrl, 1500, 0.85);
      }
      const filename = `invoices/${space.id}/${Date.now()}.webp`;
      
      // 1. Kick off the heavy Firebase upload, but DO NOT WAIT FOR IT!
      uploadPromiseRef.current = uploadImageToStorage(archiveImgUrl, filename).then(url => {
         setScannedImage(url); // Update state when finished silently
         return url;
      });
      
      // Temporarily set the local preview so the user sees the image immediately
      setScannedImage(imgUrl);
      
      // 2. Immediately send the microscopic payload to Vercel and block ONLY on this!
      const response = await authedFetch('/api/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: ocrPayload, vatRate: space?.settings?.defaultVatRate || 17 }) // We send the raw base64. The API route accepts this!
      });
      
      clearInterval(timerInterval);
      setOcrElapsedTime((Date.now() - startTime) / 1000); // Final precise time
      
      if (response.ok) {
        const data = await response.json();
          
          // Use latest space snapshot from ref or context to avoid stale closure
          const currentSpace = (spacesRef.current || []).find((s: any) => s.id === space.id) || spaceRef.current || space;
          const currentInvoices = currentSpace?.invoices || [];

          if (currentInvoices.length > 0) {
            const exists = currentInvoices.find((inv: any) => (retroInvoice ? inv.id !== retroInvoice.id : true) && isDuplicateInvoice(inv, data));
            if (exists) {
              const warnPrefix = data.invoiceNumber ? ' (מספר ' + data.invoiceNumber + ')' : '';
              data._duplicateWarning = 'נראה שחשבונית/קבלה זו' + warnPrefix + ' כבר הועלתה למערכת בעבר.';
              data._duplicateInvoice = exists;
            }

            // Check if there is an unattached existing expense waiting for this invoice
            if (!retroInvoice) {
              const parsedAmt = typeof data.amount === 'number' 
                ? (isNaN(data.amount) ? null : data.amount) 
                : (data.amount != null ? Number(String(data.amount).replace(/[^\d.-]/g, '')) : null);

              const matchDoc = {
                amount: parsedAmt && !isNaN(parsedAmt) ? parsedAmt : null,
                supplier: data.vendor || data.supplier || null,
                date: data.date || null,
                invoiceNumber: data.invoiceNumber || null,
                vatNumber: data.vatNumber || null
              };

              const candidates = currentInvoices.filter((inv: any) => 
                inv.isActive !== false &&
                inv.type !== 'transfer' &&
                inv.type !== 'income' &&
                inv.category !== 'cashbox_equity' &&
                inv.category !== 'cashbox_withdrawal' &&
                (!inv.hasAttachment || !inv.attachmentUrl || String(inv.attachmentUrl).trim() === '')
              );

              // 1. Smart ranking (minScore 30)
              const ranked = matchInvoiceToExpenses(matchDoc, candidates, { minScore: 30, limit: 1 });
              if (ranked && ranked.length > 0 && ranked[0].item) {
                data._unattachedMatch = ranked[0].item;
                data._unattachedMatchScore = ranked[0].score;
              } else if (matchDoc.amount && matchDoc.amount > 0) {
                // 2. Direct exact-amount fallback: If an unattached expense has the exact same amount, match it immediately!
                const targetAmt = matchDoc.amount;
                const exactMatch = candidates.find((c: any) => {
                  const cRaw = c.amount;
                  const cNum = typeof cRaw === 'number' ? cRaw : Number(String(cRaw || '').replace(/[^\d.-]/g, ''));
                  return !isNaN(cNum) && Math.abs(cNum - targetAmt) < 0.01;
                });
                if (exactMatch) {
                  data._unattachedMatch = exactMatch;
                  data._unattachedMatchScore = 85;
                }
              }
            }
          }
          
          if (data.documentType && (data.documentType.includes('משלוח') || data.documentType.includes('הזמנ') || data.documentType.includes('הצע'))) {
            data._docTypeWarning = 'המסמך זוהה כ-' + data.documentType + ' ולא כחשבונית מס/קבלה. האם ברצונך להוסיף אותו כהוצאה?';
          }
        if (allPages && allPages.length > 1) { data.pages = allPages; }
        setOcrData(data); // This will now correctly populate the form!
        recordTelemetryAction('ocrScan');
        setOcrDebugMessage(null); // Ensure UI is clean
        
        // 3. Track Usage in Firebase
        try {
          if (user?.id) {
            const userStatsRef = doc(db, 'users', user.id, 'stats', 'ocr');
            const userDoc = await getDoc(userStatsRef);
            if (userDoc.exists()) {
              await updateDoc(userStatsRef, { scans: increment(1), lastScan: new Date().toISOString() });
            } else {
              await setDoc(userStatsRef, { scans: 1, lastScan: new Date().toISOString() });
            }
          }
          const globalStatsRef = doc(db, 'system', 'ocr_stats');
          const globalDoc = await getDoc(globalStatsRef);
          if (globalDoc.exists()) {
            await updateDoc(globalStatsRef, { totalScans: increment(1) });
          } else {
            await setDoc(globalStatsRef, { totalScans: 1 });
          }
        } catch (trackingError) {
          console.error("Failed to track OCR usage", trackingError);
        }
      } else {
        const err = await response.json();
        console.error("Cloud OCR API Error:", err);
        setOcrDebugMessage(`${err.error || 'אנא נסה שוב מאוחר יותר.'}`);
      }
    } catch (e: any) {
      clearInterval(timerInterval);
      setOcrElapsedTime((Date.now() - startTime) / 1000);
      console.error("Failed to process cloud upload/OCR", e);
      let errorMsg = e?.message || 'לא ניתן לעבד את הקובץ. ייתכן שהפורמט אינו נתמך (יש להעלות תמונה) או שיש בעיית רשת.';
      if (typeof e === 'string') errorMsg = e;
      else if (e instanceof Event) errorMsg = 'הקובץ אינו תמונה תקינה או שהוא פגום.';
      setOcrDebugMessage(`תקלת תקשורת בסיסית: ${errorMsg}`);
      setScannedImage(imgUrl); // Fallback to local preview
    }
    
    setIsAnalyzing(false);
  };
  runOcrPipelineRef.current = runOcrPipeline;

  
  
  const handleCloseForm = () => {
    setPreselectedAmount(undefined);
    setPreselectedFromId(undefined);
    setPreselectedTargetId(undefined);
    if(setIsAddingExpense) setIsAddingExpense(false);
    setScannedImage(null);
    rawPdfUploadPromiseRef.current = null;
    setRawPdfUrl(null);
    setSelectedCategory('כללי'); // Reset to default so next time 'הזנה' opens the correct modal
    
    setOcrData({});
    setOcrDebugMessage(null);
    setOcrElapsedTime(0);
  
    setBatchQueue(prev => {
      if (prev.length > 0) {
        const nextUrl = prev[0];
        setTimeout(() => {
          runOcrPipeline(nextUrl);
        }, 400);
        return prev.slice(1);
      }
      return prev;
    });
  };

  const hasScanner = space.features.includes('scanner');

  const myId = user?.id || 'unknown_user';
  
  // STRICT ARCHITECTURE: We trust the database. No magical name matching in the UI.
  // The UI receives exactly what is in the DB. payerId is the ONLY source of truth.
  const invoices = space.invoices || [];

  const filteredInvoices = invoices.filter((inv: any) => {
    if (filter === 'archive') return inv.isActive === false;

    // Invoices with pending deletion requests submitted by me belong in pending_partners
    if (filter === 'pending_partners') {
      if (inv.deletionRequest && inv.deletionRequest.status === 'pending' && (inv.deletionRequest.requestedById === myEffectiveId || inv.deletionRequest.requestedById === 'me')) {
        return true;
      }
      if (inv.isActive === false) return false;
      if (inv.status !== 'pending' || (inv.payerId !== myEffectiveId && inv.payerId !== 'me')) return false;
      if (activePartnersCount === 0 && inv.type !== 'transfer') return false;
      const excluded = inv.excludedMembers || [];
      const activeMems = (space.members || []).filter((m: any) => m.isActive !== false && (m.status === 'active' || m.status === 'pending' || m.status === 'extension_requested'));
      const creatorId = space.creatorId || (isCreatorMe ? myEffectiveId : (space.masterKey ? 'creator_master' : (space.createdBy || 'creator_unknown')));
      const creatorObj = { userId: creatorId, name: space.createdBy || 'יוצר המרחב' };
      const everyone = [creatorObj, ...activeMems];
      const participating = everyone.filter((m: any) => !excluded.includes(m.userId) && m.userId !== 'treasury_virtual');
      const approvedBy = inv.approvedBy || [];
      const waitingFor = participating.filter((m: any) => {
        if (m.userId === inv.payerId || m.userId === 'me') return false;
        if (isCreatorMe && inv.payerId === space.creatorId && m.userId === creatorId) return false;
        if (approvedBy.includes(m.userId)) return false;
        return true;
      });
      if (waitingFor.length === 0 && (excluded.length > 0 || participating.length <= 1)) return false;
      return true;
    }

    if (filter === 'pending_me') {
      // Deletion request needing my approval
      if (inv.deletionRequest && inv.deletionRequest.status === 'pending') {
        const req = inv.deletionRequest;
        const needsMyApproval = (req.approversNeeded || []).includes(myEffectiveId) && !(req.approversAgreed || []).includes(myEffectiveId);
        if (needsMyApproval) return true;
      }
      if (inv.isActive === false) return false;
      // Invoices I need to approve
      if (inv.type === 'transfer') {
        return inv.status === 'pending' && (inv.targetId === myEffectiveId || inv.targetId === 'me' || inv.targetId === user?.id);
      }
      if ((inv.excludedMembers || []).includes(myEffectiveId) || (inv.excludedMembers || []).includes(user?.id)) return false;
      if ((inv.approvedBy || []).includes(myEffectiveId) || (inv.approvedBy || []).includes(user?.id)) return false;
      return inv.status === 'pending' && inv.payerId !== myEffectiveId && inv.payerId !== 'me';
    }

    if (inv.isActive === false) return false;
    if (filter === 'no_receipt') return !inv.hasAttachment && inv.type !== 'transfer' && inv.type !== 'income';
    if (filter === 'all') return true;
    return inv.status === filter;
  });


  const validMembers = getOtherSpaceParticipants(space, myEffectiveId, user?.id);
  if (isCashboxEnabled(space)) {
    validMembers.push(createVirtualTreasury());
  }

  const handleAddExpense = async (e: React.FormEvent<HTMLFormElement>, options?: { overrideCategory?: string, customPayerId?: string, fundingSource?: TransferFundingSource, attachmentUrl?: string | null, rawPdfUrl?: string | null, targetSpaceId?: string, linkedContractLedgerId?: string, supportingDocs?: any[] }) => {
    e.preventDefault();
    const destinationSpace =
      options?.targetSpaceId && options.targetSpaceId !== space.id
        ? (spaces || []).find((s: any) => s.id === options.targetSpaceId) || space
        : space;
    const isMovingToOtherSpace = destinationSpace.id !== space.id;
    const destMembers = isMovingToOtherSpace
      ? getOtherSpaceParticipants(destinationSpace, myEffectiveId, user?.id)
      : validMembers;
    const destActivePartnersCount = isMovingToOtherSpace
      ? (destinationSpace.members || []).filter((m: any) => m.userId !== (destinationSpace.creatorId || destinationSpace.createdBy) && m.isActive !== false && m.status !== 'removed').length
      : activePartnersCount;
    const formData = new FormData(e.currentTarget);
    let amount = parseFormattedAmount(formData.get('amount') as string);
      const isCredit = formData.get('isCredit') === 'true';
      const isStoreCredit = formData.get('isStoreCredit') === 'true';
      if (isCredit) {
        amount = -Math.abs(amount);
      }
    const supplier = formData.get('supplier') as string;
    const clientName = formData.get('clientName') as string;
    const isNoVat = formData.get('isNoVat') === 'true';
    const rawSplitMode = (formData.get('payerSplitMode') as 'single' | 'all_by_shares' | 'custom_split') || 'single';
    const rawSplitsJson = (formData.get('payerSplitsJson') as string) || '';
    let parsedPayerSplits: Record<string, number> | undefined = undefined;
    if (rawSplitMode !== 'single' && rawSplitsJson) {
      try {
        const obj = JSON.parse(rawSplitsJson);
        if (obj && typeof obj === 'object') {
          const cleanSplits: Record<string, number> = {};
          Object.entries(obj).forEach(([k, v]) => {
            const num = Number(v);
            if (!isNaN(num) && num > 0) {
              // Normalize self ID to myEffectiveId
              const normKey = (k === 'me' || k === user?.id) ? myEffectiveId : k;
              cleanSplits[normKey] = Number(((cleanSplits[normKey] || 0) + num).toFixed(2));
            }
          });
          if (Object.keys(cleanSplits).length > 0) {
            parsedPayerSplits = cleanSplits;
          }
        }
      } catch (_) {}
    }

    let payerName = user?.realName || 'אני';
    let payerId: string | undefined = myEffectiveId;

    if (parsedPayerSplits && rawSplitMode === 'all_by_shares') {
      const destPartnerOpts = buildSpacePartnerOptions(destinationSpace || space, user, destMembers);
      const topUpCheck = detectJointTopUp(Math.abs(amount), parsedPayerSplits, destPartnerOpts);
      if (topUpCheck.hasTopUp) {
        const topUpPartnerName =
          (topUpCheck.topUpPartnerId === myEffectiveId || topUpCheck.topUpPartnerId === user?.id || topUpCheck.topUpPartnerId === 'me')
            ? (user?.realName || 'אני')
            : (destMembers.find((m: any) => m.userId === topUpCheck.topUpPartnerId)?.name || 'שותף');
        payerName = `🏦 משותף (₪${topUpCheck.jointAmount.toLocaleString('he-IL')}) + 👤 ${topUpPartnerName} (₪${topUpCheck.topUpAmount.toLocaleString('he-IL')})`;
      } else {
        payerName = '🏦 כל השותפים יחד (חשבון משותף)';
      }
      payerId = myEffectiveId;
    } else if (parsedPayerSplits && rawSplitMode === 'custom_split') {
      const splitKeys = Object.keys(parsedPayerSplits);
      const splitLabels = splitKeys.map(uid => {
        const pName = (uid === myEffectiveId || uid === user?.id || uid === 'me')
          ? (user?.realName || 'אני')
          : (destMembers.find((m: any) => m.userId === uid)?.name || 'שותף');
        const pAmt = parsedPayerSplits![uid];
        const pct = amount > 0 ? Math.round((pAmt / Math.abs(amount)) * 100) : 0;
        return `${pName} (${pct}%)`;
      });
      payerName = `⚖️ פיצול: ${splitLabels.join(' + ')}`;
      payerId = myEffectiveId;
    } else if (options?.customPayerId) {
      payerId = options.customPayerId;
      if (payerId === myEffectiveId || payerId === user?.id || payerId === 'me') {
        payerName = user?.realName || 'אני';
        payerId = myEffectiveId;
      } else {
        const partner = destMembers.find((m: any) => m.userId === payerId);
        if (partner) payerName = partner.name;
      }
    } else if (selectedPayerId !== 'me' && selectedPayerId !== user?.id && selectedPayerId !== myEffectiveId) {
      const partner = destMembers.find((m: any) => m.userId === selectedPayerId);
      if (partner) {
        payerName = partner.name;
        payerId = partner.userId;
      }
    }
    
    let category = options?.overrideCategory || selectedCategory;
    if (category === 'other') {
      category = (formData.get('categoryCustom') as string) || 'כללי';
      
      const existingCategories = space.settings?.customCategories || [];
      if (!existingCategories.includes(category)) {
        updateSpaceSettings(space.id, { customCategories: [...existingCategories, category] });
      }
    }
    
    const dateVal = (formData.get('date') as string);
    const date = dateVal ? new Date(dateVal).toLocaleDateString('he-IL') : new Date().toLocaleDateString('he-IL');
    const note = (formData.get('note') as string) || '';
    const vatNumber = (formData.get('vatNumber') as string) || '';
    const invoiceNumber = (formData.get('invoiceNumber') as string) || '';
    const documentType = (formData.get('documentType') as string) || null;
      // If the user clicks Save BEFORE the background upload is done, we wait for it!
    let finalAttachmentUrl = options?.attachmentUrl || ((scannedImage && scannedImage.startsWith('http')) ? scannedImage : null);
    if (uploadPromiseRef.current) {
      try {
        finalAttachmentUrl = await uploadPromiseRef.current;
        uploadPromiseRef.current = null; // Clear it out
      } catch (err) {
        console.error("Background upload failed", err);
        alert("העלאת התמונה נכשלה, לכן החשבונית תישמר ללא תמונה מצורפת. ייתכן שאין לך הרשאות רשת מתאימות.");
      }
    }

    let finalRawPdfUrl = options?.rawPdfUrl || rawPdfUrl;
    if (rawPdfUploadPromiseRef.current) {
      try {
        finalRawPdfUrl = (await rawPdfUploadPromiseRef.current) || finalRawPdfUrl;
        rawPdfUploadPromiseRef.current = null;
      } catch (err) {
        console.warn('Background raw PDF upload wait failed:', err);
      }
    }

    const myApproval = 1; // The person uploading inherently approves it
    const expenseApprovalsNeeded = destActivePartnersCount > 0 ? destActivePartnersCount + 1 : 0;
    
    const isTransfer = category === 'העברה/קיזוז';
    const isIncome = category === 'הכנסת עסק';
    let targetId = undefined;
    if (isTransfer || isIncome) {
      targetId = formData.get('targetId') as string;
      if (targetId === 'me') targetId = user?.id || 'me';
    }

    let finalApprovalsNeeded = expenseApprovalsNeeded;
    let finalApprovedBy = user?.id ? [user.id] : [];
    
    // User's Rule: If I upload an invoice and say someone else paid, both I and the payer inherently approve it!
    if (payerId && payerId !== myEffectiveId && payerId !== user?.id && payerId !== 'me') {
      finalApprovedBy.push(payerId);
    }
    
    let finalApprovalsReceived = finalApprovalsNeeded > 0 ? finalApprovedBy.length : 0;
    let finalStatus = finalApprovalsNeeded === 0 ? 'approved' : (finalApprovalsReceived >= finalApprovalsNeeded ? 'approved' : 'pending');

    if (isTransfer) {
      finalApprovalsNeeded = 1;
      
      // If the person receiving the money is the one logging it, it's auto-approved.
      if (targetId === user?.id || targetId === myEffectiveId) {
        finalApprovalsReceived = 1;
        finalStatus = 'approved';
        finalApprovedBy = user?.id ? [user.id] : (myEffectiveId ? [myEffectiveId] : []);
      } else {
        // I am the payer.
        const targetMember = space.members?.find((m: any) => m.userId === targetId);
        if (targetMember && targetMember.isActive === false) {
          // If paying an inactive partner with proof, auto-approve to clear balance
          finalApprovalsReceived = 1;
          finalStatus = 'approved';
          finalApprovedBy = user?.id ? [user.id] : [myEffectiveId];
        } else {
          finalApprovalsReceived = 0;
          finalStatus = 'pending';
          finalApprovedBy = [];
        }
      }
    }

    const isSharedPoolFunding = isTransfer && options?.fundingSource === 'shared_pool';
    const newInvoice: any = {
      type: isIncome ? 'income' : (isTransfer ? 'transfer' : 'expense'),
      amount,
      isCredit,
      isStoreCredit,
      supplier: isSharedPoolFunding ? '🏦 החזר מכסף משותף (עסק/הלוואה)' : supplier,
      clientName,
      category,
      payerName: isSharedPoolFunding ? SHARED_POOL_PAYER_LABEL : payerName,
      date,
      createdAt: new Date().toISOString(),
      status: finalStatus,
      note,
      vatNumber,
      invoiceNumber,
      documentType,
      approvalsNeeded: finalApprovalsNeeded,
      approvalsReceived: finalApprovalsReceived,
      approvedBy: finalApprovedBy,
      vatRate: destinationSpace.settings?.defaultVatRate || 18,
      isNoVat: isNoVat,
      hasAttachment: !!finalAttachmentUrl,
      payerId: payerId,
      ...(isTransfer && options?.fundingSource ? { fundingSource: options.fundingSource } : {}),
      ...(parsedPayerSplits ? { payerSplits: parsedPayerSplits, payerSplitMode: rawSplitMode } : { payerSplitMode: 'single' })
    };

    if ((isTransfer || isIncome) && targetId) {
      newInvoice.targetId = targetId;
    }
    if (finalAttachmentUrl) {
      newInvoice.attachmentUrl = finalAttachmentUrl;
    }
    if (finalRawPdfUrl) {
      newInvoice.rawPdfUrl = finalRawPdfUrl;
    }
    if (options?.supportingDocs && options.supportingDocs.length > 0) {
      newInvoice.supportingDocs = options.supportingDocs;
    }
    if (reviewingInboxItemId) {
      newInvoice.source = 'inbox';
    }

    if (retroInvoiceToEdit) {
      updateInvoice(space.id, retroInvoiceToEdit.id, newInvoice, payerName, "צורפה חשבונית דרך הסורק ועודכנו פרטים");
      setRetroInvoiceToEdit(null);
      if(setIsAddingExpense) setIsAddingExpense(false);
    } else if (options?.linkedContractLedgerId && !isMovingToOtherSpace && !isTransfer && !isIncome) {
      const targetLedger = liveContractLedgers.find((l) => l.id === options.linkedContractLedgerId);
      if (targetLedger) {
        const mappedCat =
          category?.includes('ביטוח')
            ? 'insurance'
            : category?.includes('ניהול')
              ? 'management'
              : category?.includes('משפטי') || category?.includes('עו״ד')
                ? 'legal'
                : category?.includes('ציוד')
                  ? 'equipment'
                  : 'repair';
        await recordContractPropertyExpense({
          spaceId: space.id,
          ledger: targetLedger,
          title: supplier || category || 'הוצאת נכס',
          supplier: supplier || undefined,
          category: mappedCat,
          amount,
          date,
          payerId,
          payerName,
          actorId: user?.id || myEffectiveId || 'me',
          shareMode: 'card_shares',
          attachmentUrl: finalAttachmentUrl || undefined,
          note: note || undefined,
          isTaxDeductible: true,
          onRollupToMainFinance: (payload) => {
            const linkedInv: any = {
              ...newInvoice,
              supplier: payload.supplier || newInvoice.supplier,
              note: payload.note || newInvoice.note,
              linkedContractLedgerId: payload.linkedContractLedgerId,
              linkedContractPaymentId: payload.linkedContractPaymentId,
              ...(payload.linkedContractExpenseId ? { linkedContractExpenseId: payload.linkedContractExpenseId } : {}),
              ...(payload.sharesSnapshot && Object.keys(payload.sharesSnapshot).length > 0
                ? { sharesSnapshot: payload.sharesSnapshot }
                : {}),
            };
            addInvoice(space.id, linkedInv);
            recordTelemetryAction('invoiceCreate');
            return payload.linkedContractPaymentId;
          },
        });
      } else {
        addInvoice(destinationSpace.id, newInvoice);
        recordTelemetryAction('invoiceCreate');
      }
    } else {
      addInvoice(destinationSpace.id, newInvoice);
      recordTelemetryAction('invoiceCreate');
    }
      if (reviewingInboxItemId) {
        removeInboxItem(space.id, reviewingInboxItemId);
        setReviewingInboxItemId(null);
    setRetroInvoiceToEdit(null);
      }

    handleCloseForm();
    if (!isMovingToOtherSpace) {
      setActiveTab('transactions'); // Move to transactions so they see the newly added item at the top!
    }
    
    setToastMsg(
      isMovingToOtherSpace
        ? `ההוצאה נשמרה בהצלחה במרחב "${destinationSpace.title}"!`
        : 'ההוצאה נוספה בהצלחה!'
    );
    setTimeout(() => setToastMsg(null), 3000);
  };

  const handleAttachToExistingExpense = async (targetExpenseId: string, applyAmount?: boolean) => {
    let finalAttachmentUrl = (scannedImage && scannedImage.startsWith('http')) ? scannedImage : null;
    if (uploadPromiseRef.current) {
      try {
        finalAttachmentUrl = await uploadPromiseRef.current;
        uploadPromiseRef.current = null;
      } catch (err) {
        console.error("Background upload failed during attach", err);
      }
    }

    if (!finalAttachmentUrl && scannedImage) {
      finalAttachmentUrl = scannedImage;
    }

    if (!finalAttachmentUrl) {
      alert("קובץ החשבונית עדיין בתהליך עיבוד. נסה שוב בעוד רגע.");
      return;
    }

    const performer = {
      id: user?.id || myEffectiveId,
      name: user?.realName || user?.nickname || 'שותף במרחב'
    };

    const targetExpense = (space.invoices || []).find((inv: any) => inv.id === targetExpenseId);
    const newAmount = (applyAmount && ocrData?.amount != null) ? Number(ocrData.amount) : undefined;

    let finalRawPdfUrl = rawPdfUrl;
    if (rawPdfUploadPromiseRef.current) {
      try {
        finalRawPdfUrl = (await rawPdfUploadPromiseRef.current) || finalRawPdfUrl;
        rawPdfUploadPromiseRef.current = null;
      } catch (err) {
        console.warn("Background raw PDF upload wait during attach failed", err);
      }
    }

    attachFileToInvoice(
      space.id,
      targetExpenseId,
      {
        url: finalAttachmentUrl,
        pages: ocrData?.pages,
        rawPdfUrl: finalRawPdfUrl || undefined,
        newAmount
      },
      performer
    );

    if (reviewingInboxItemId) {
      removeInboxItem(space.id, reviewingInboxItemId);
      setReviewingInboxItemId(null);
    }
    setRetroInvoiceToEdit(null);

    handleCloseForm();
    setActiveTab('transactions');
    setToastMsg(`החשבונית צורפה בהצלחה להוצאה "${targetExpense?.supplier || 'קיימת'}"!`);
    setTimeout(() => setToastMsg(null), 3500);
  };

  // Non-trashed ledgers (active + archived) remain counted in Parent Summary & Reports;
  // trashed ledgers (`deletedAt`) are excluded immediately and re-included cleanly on restore!
  const liveNonTrashedLedgers = React.useMemo(
    () => liveContractLedgers.filter((l) => !l.deletedAt),
    [liveContractLedgers]
  );

  // Orphan Contract-Ledger Auto-Healing Guard (Data Integrity!):
  // If an old/deleted/trashed Contract Ledger or deleted Payment left behind a ghost rolled-up invoice
  // in `space.invoices[]`, strip it immediately from Parent Summary AND auto-deactivate it in Firestore!
  const orphanContractInvoiceIds = React.useMemo(() => {
    const orphans = new Set<string>();
    if (!isContractLedgersEnabled || !contractLedgersLoaded) return orphans;
    const liveLedgerIds = new Set(liveNonTrashedLedgers.map((l) => l.id));
    const livePaymentIds = new Set<string>();
    liveNonTrashedLedgers.forEach((l) => {
      (l.payments || []).forEach((p) => livePaymentIds.add(p.id));
      (l.expenses || []).forEach((ex) => livePaymentIds.add(ex.id));
    });
    (space.invoices || []).forEach((inv: any) => {
      if (!inv || inv.isActive === false) return;
      if (inv.linkedContractLedgerId && !liveLedgerIds.has(inv.linkedContractLedgerId)) {
        orphans.add(inv.id);
      } else if (inv.linkedContractExpenseId && !livePaymentIds.has(inv.linkedContractExpenseId)) {
        orphans.add(inv.id);
      } else if (inv.linkedContractPaymentId && !livePaymentIds.has(inv.linkedContractPaymentId)) {
        orphans.add(inv.id);
      }
    });
    return orphans;
  }, [isContractLedgersEnabled, contractLedgersLoaded, liveNonTrashedLedgers, space.invoices]);

  useEffect(() => {
    if (!space?.id || orphanContractInvoiceIds.size === 0) return;
    orphanContractInvoiceIds.forEach((invId) => {
      if (healedOrphanIdsRef.current.has(invId)) return;
      healedOrphanIdsRef.current.add(invId);
      updateInvoice(space.id, invId, { isActive: false });
    });
  }, [space?.id, orphanContractInvoiceIds]);

  // Automatic Per-Card Partner Discretion (Portfolio Mode):
  // Non-creator partners only see Contract Ledgers & rolled-up invoices where they hold > 0% share.
  // Regular Partner Settlements (without Contract Ledgers) & Space creators are 100% untouched!
  const visibleLedgersForMe = React.useMemo(
    () => filterVisibleContractLedgers(liveNonTrashedLedgers, myEffectiveId, isCreatorMe),
    [liveNonTrashedLedgers, myEffectiveId, isCreatorMe]
  );

  const sanitizedSummaryInvoices = React.useMemo(() => {
    const nonOrphan = (invoices || []).filter((inv: any) => !orphanContractInvoiceIds.has(inv?.id));
    return filterVisibleInvoicesForPartner(nonOrphan, liveNonTrashedLedgers, space, myEffectiveId, isCreatorMe);
  }, [invoices, orphanContractInvoiceIds, liveNonTrashedLedgers, space, myEffectiveId, isCreatorMe]);

  // Single Source of Truth Date Period Filter shared between FinanceSummary & FinanceTransactions!
  const isMonthlyRollingDefault = Boolean(space?.settings?.monthlyRollingDefault);
  const [datePreset, setDatePreset] = useState<string>(() => (isMonthlyRollingDefault ? 'current_month' : 'all'));
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  const effectiveDateRange = React.useMemo(() => {
    if (datePreset === 'custom') {
      let label = 'טווח מותאם';
      if (customStartDate && customEndDate) {
        label = `${customStartDate.split('-').reverse().join('.')} - ${customEndDate.split('-').reverse().join('.')}`;
      } else if (customStartDate) {
        label = `החל מ-${customStartDate.split('-').reverse().join('.')}`;
      } else if (customEndDate) {
        label = `עד ${customEndDate.split('-').reverse().join('.')}`;
      }
      return { startDate: customStartDate, endDate: customEndDate, label };
    }
    return getDateRangeForPreset(datePreset);
  }, [datePreset, customStartDate, customEndDate]);

  const visibleFilteredInvoices = React.useMemo(() => {
    const partnerVisible = filterVisibleInvoicesForPartner(filteredInvoices, liveNonTrashedLedgers, space, myEffectiveId, isCreatorMe);
    if (!effectiveDateRange.startDate && !effectiveDateRange.endDate) return partnerVisible;
    return partnerVisible.filter((inv: any) => {
      const invYMD = normalizeToYMD(inv.date || inv.createdAt);
      if (!invYMD) return true;
      if (effectiveDateRange.startDate && invYMD < effectiveDateRange.startDate) return false;
      if (effectiveDateRange.endDate && invYMD > effectiveDateRange.endDate) return false;
      return true;
    });
  }, [filteredInvoices, liveNonTrashedLedgers, space, myEffectiveId, isCreatorMe, effectiveDateRange]);

  const hasAnyLiveIncome = React.useMemo(() => {
    const fromInvoices = sanitizedSummaryInvoices.some((inv: any) => inv?.isActive !== false && inv?.type === 'income');
    const fromLedgers = visibleLedgersForMe.some((l) => l.direction === 'income');
    return fromInvoices || fromLedgers;
  }, [sanitizedSummaryInvoices, visibleLedgersForMe]);

  const hasAnyLiveExpense = React.useMemo(() => {
    const fromInvoices = sanitizedSummaryInvoices.some(
      (inv: any) => inv?.isActive !== false && inv?.type !== 'income' && inv?.type !== 'transfer'
    );
    const fromLedgers = visibleLedgersForMe.some((l) => l.direction === 'expense');
    return fromInvoices || fromLedgers;
  }, [sanitizedSummaryInvoices, visibleLedgersForMe]);

  return (
    <div ref={rootRef} className="card glass-panel" style={{ padding: '0', marginBottom: '2rem', background: 'var(--bg-card)', position: 'relative', overflow: 'visible' }}>
      
      {toastMsg && (
        <div style={{ position: 'fixed', top: '10%', left: '50%', transform: 'translateX(-50%)', background: '#10b981', color: 'white', padding: '0.75rem 1.5rem', borderRadius: 'var(--radius-full)', zIndex: 100000, boxShadow: 'var(--shadow-lg)', fontWeight: 'bold', animation: 'fadeIn 0.3s ease-out' }}>
          ✓ {toastMsg}
        </div>
      )}

      
      {/* Header and Controls (shown ONLY on Summary tab — hidden in Transactions & Contracts so lists start immediately!) */}
      {!(isContractLedgersEnabled && financeViewMode === 'contracts') && activeTab === 'summary' && (
      <div style={{ padding: '1.15rem 1.5rem 0.7rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: '1.18rem', margin: 0, color: 'var(--text-primary)', fontWeight: '800', letterSpacing: '-0.02em', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <span>
              {hasAnyLiveIncome && !hasAnyLiveExpense
                ? 'ניהול הכנסות'
                : hasAnyLiveIncome && hasAnyLiveExpense
                  ? 'ניהול הכנסות והוצאות'
                  : 'ניהול הוצאות'}
            </span>
          </h2>
          {onRemove && (
            <button 
              onClick={onRemove}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '1.25rem', color: 'var(--text-secondary)', padding: '0.25rem' }}
              title="הסרת תצוגת הכלי"
            >
              ×
            </button>
          )}
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {space.features?.includes('partners') && !isSharedOnly && (
            <button 
              onClick={() => handleRestrictedAction(() => onTriggerTransfer())}
              style={{ flex: 1, background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '12px', padding: '0.45rem 0.6rem', fontSize: '0.75rem', fontWeight: 'bold', color: 'var(--text-primary)', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.15rem', boxShadow: 'var(--shadow-sm)', minWidth: '4.5rem' }}
              title="רישום העברה או קבלת הכנסה מהעסק"
            >
              <span style={{ fontSize: '1.2rem', lineHeight: '1' }}>💳</span> 
              <span>תשלום</span>
            </button>
          )}
          {space.features?.includes('partners') && (
            <button 
              onClick={() => {
                if (onOpenPartnersModal) {
                  handleRestrictedAction(() => onOpenPartnersModal());
                } else {
                  handleInviteClick();
                }
              }}
              style={{ flex: 1, background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '12px', padding: '0.45rem 0.6rem', fontSize: '0.75rem', fontWeight: 'bold', color: 'var(--text-primary)', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.15rem', boxShadow: 'var(--shadow-sm)', minWidth: '4.5rem' }}
              title="ניהול שותפים / הוספת שותף"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', lineHeight: '1' }}>
                <span style={{ fontSize: '1.2rem' }}>👥</span>
                <span style={{ fontSize: '0.85rem', color: 'var(--primary)', fontWeight: 'bold' }}>{activePartnersCount}</span>
              </div>
              <span>שותפים</span>
            </button>
          )}
          <button 
            onClick={() => handleRestrictedAction(() => router.push(`/space/${space.id}/reports`))}
            style={{ flex: 1, background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '12px', padding: '0.45rem 0.6rem', fontSize: '0.75rem', fontWeight: 'bold', color: 'var(--text-primary)', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.15rem', boxShadow: 'var(--shadow-sm)', minWidth: '4.5rem' }}
            title="מחולל דוחות מתקדם"
          >
            <span style={{ fontSize: '1.2rem', lineHeight: '1' }}>📊</span> 
            <span>דוחות</span>
          </button>
        </div>
      </div>
      )}

      
        {/* TABS - Handled by Bottom Nav Bar */}
        <div style={{ padding: isContractLedgersEnabled && financeViewMode === 'contracts' ? '0.85rem 1rem 0' : '1.5rem', paddingTop: isContractLedgersEnabled && financeViewMode === 'contracts' ? '0.85rem' : activeTab === 'summary' ? '0' : '1rem' }}>
          {isContractLedgersEnabled && (space as any)?.templateId !== 'rental' && (space as any)?.templateId !== 'finance' && (
            <div
              dir="rtl"
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.35rem',
                background: '#f1f5f9',
                padding: '4px',
                borderRadius: '13px',
                border: '1px solid #e2e8f0',
                marginBottom: '0.9rem',
              }}
            >
              <button
                type="button"
                onClick={() => setFinanceViewMode('partners')}
                style={{
                  border: 'none',
                  borderRadius: '10px',
                  padding: '0.5rem 0.4rem',
                  background: financeViewMode === 'partners' ? '#ffffff' : 'transparent',
                  color: financeViewMode === 'partners' ? '#0f172a' : '#64748b',
                  fontSize: '0.8rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: financeViewMode === 'partners' ? '0 2px 6px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                🤝 התחשבנות שותפים
              </button>
              <button
                type="button"
                onClick={() => setFinanceViewMode('contracts')}
                style={{
                  border: 'none',
                  borderRadius: '10px',
                  padding: '0.5rem 0.4rem',
                  background: financeViewMode === 'contracts' ? '#4f46e5' : 'transparent',
                  color: financeViewMode === 'contracts' ? '#ffffff' : '#475569',
                  fontSize: '0.8rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: financeViewMode === 'contracts' ? '0 2px 8px rgba(79,70,229,0.28)' : 'none',
                }}
              >
                👷 ספקים, לקוחות ושכירות
              </button>
            </div>
          )}

          {isContractLedgersEnabled && financeViewMode === 'contracts' ? (
            <ContractLedgersHub
              space={space}
              currentUser={user}
              onOpenPartnersModal={onOpenPartnersModal || handleInviteClick}
              onRollupToMainFinance={async (payload) => {
                // Idempotent guard: never roll up the same contract payment twice!
                const alreadyRolled = (space.invoices || []).find(
                  (inv: any) => inv?.linkedContractPaymentId === payload.linkedContractPaymentId
                );
                if (alreadyRolled) return alreadyRolled.id;

                const sharesSnapshot =
                  payload.sharesSnapshot && Object.keys(payload.sharesSnapshot).length > 0
                    ? payload.sharesSnapshot
                    : calculateCurrentSharesSnapshot(space);
                const newInv: any = {
                  amount: payload.amount,
                  supplier: payload.supplier,
                  payerId: payload.payerId,
                  payerName: payload.payerName,
                  ...(payload.type === 'income' ? { targetId: payload.payerId } : {}),
                  date: payload.date,
                  status: 'approved',
                  note: payload.note,
                  approvalsNeeded: 0,
                  approvalsReceived: 1,
                  approvedBy: [user?.id || payload.payerId],
                  isNoVat: Boolean(payload.isNoVat) || payload.type === 'income',
                  vatRate: Boolean(payload.isNoVat) || payload.type === 'income' ? 0 : (space.settings?.defaultVatRate ?? 18),
                  category: payload.category,
                  hasAttachment: Boolean(payload.attachmentUrl),
                  ...(payload.attachmentUrl ? { attachmentUrl: payload.attachmentUrl } : {}),
                  sharesSnapshot,
                  type: payload.type,
                  linkedContractLedgerId: payload.linkedContractLedgerId,
                  linkedContractPaymentId: payload.linkedContractPaymentId,
                  ...(payload.linkedContractExpenseId ? { linkedContractExpenseId: payload.linkedContractExpenseId } : {}),
                };
                addInvoice(space.id, newInv);
                recordTelemetryAction('invoiceCreate');
                return payload.linkedContractPaymentId;
              }}
              onSyncContractInvoice={(paymentId, patch) => {
                const matched = (space.invoices || []).find((inv: any) => inv?.linkedContractPaymentId === paymentId);
                if (matched) {
                  updateInvoice(space.id, matched.id, patch);
                }
              }}
              onSyncContractLedgerShares={(ledgerId, partnerShares) => {
                const nextSnap =
                  partnerShares && Object.keys(partnerShares).length > 0
                    ? partnerShares
                    : calculateCurrentSharesSnapshot(space);
                const targetLedger = liveContractLedgers.find((l) => l.id === ledgerId);
                const lockedCustomExpIds = new Set(
                  (targetLedger?.expenses || [])
                    .filter((ex) => ex.shareMode === 'payer_only' || ex.shareMode === 'custom')
                    .map((ex) => ex.id)
                );
                (space.invoices || [])
                  .filter((inv: any) => {
                    if (inv?.linkedContractLedgerId !== ledgerId || inv?.isActive === false) return false;
                    if (inv?.linkedContractExpenseId && lockedCustomExpIds.has(inv.linkedContractExpenseId)) return false;
                    return true;
                  })
                  .forEach((inv: any) => {
                    const activeUids = new Set(
                      Object.entries(nextSnap || {})
                        .filter(([, pct]) => Number(pct) > 0)
                        .map(([uid]) => uid)
                    );
                    const nextExcluded = Array.isArray(inv.excludedMembers)
                      ? inv.excludedMembers.filter((uid: string) => !activeUids.has(uid))
                      : [];
                    updateInvoice(space.id, inv.id, {
                      sharesSnapshot: nextSnap,
                      excludedMembers: nextExcluded,
                    });
                  });
              }}
              onDeleteContractInvoices={(filter) => {
                const toDisable = (space.invoices || []).filter((inv: any) => {
                  if (filter.paymentId && inv?.linkedContractPaymentId === filter.paymentId) return true;
                  if (filter.expenseId && inv?.linkedContractExpenseId === filter.expenseId) return true;
                  if (filter.ledgerId && inv?.linkedContractLedgerId === filter.ledgerId) return true;
                  return false;
                });
                toDisable.forEach((inv: any) => {
                  updateInvoice(space.id, inv.id, { isActive: false });
                });
              }}
              onRestoreContractInvoices={(ledgerId) => {
                const targetLedger = liveContractLedgers.find((l) => l.id === ledgerId);
                const validIds = new Set<string>([
                  ...(targetLedger?.payments || []).map((p) => p.id),
                  ...(targetLedger?.expenses || []).map((ex) => ex.id),
                ]);
                const toRestore = (space.invoices || []).filter((inv: any) => {
                  if (!inv || inv.linkedContractLedgerId !== ledgerId || inv.isActive !== false) return false;
                  const refId = inv.linkedContractExpenseId || inv.linkedContractPaymentId;
                  if (refId && validIds.size > 0 && !validIds.has(refId)) {
                    return false;
                  }
                  return true;
                });
                toRestore.forEach((inv: any) => {
                  healedOrphanIdsRef.current.delete(inv.id);
                  updateInvoice(space.id, inv.id, { isActive: true });
                });
              }}
            />
          ) : (
          <>
          {activeTab === 'inbox' && (
            <FinanceInbox
              space={space}
              user={user}
              onReviewItem={(item) => {
                setReviewingInboxItemId(item.id);
                setScannedImage(item.imageUrl);
                
                  const inboxData = item.ocrData || {};
                    if (space?.invoices && space.invoices.length > 0) {
                      const exists = space.invoices.find((inv: any) => isDuplicateInvoice(inv, inboxData));
                      if (exists) {
                        const warnPrefix = inboxData.invoiceNumber ? ' (מספר ' + inboxData.invoiceNumber + ')' : '';
                        inboxData._duplicateWarning = 'נראה שחשבונית/קבלה זו' + warnPrefix + ' כבר הועלתה למערכת בעבר.';
                        inboxData._duplicateInvoice = exists;
                      }
                    }
                  if (inboxData.documentType && (inboxData.documentType.includes('משלוח') || inboxData.documentType.includes('הזמנ') || inboxData.documentType.includes('הצע'))) {
                    inboxData._docTypeWarning = 'המסמך זוהה כ-' + inboxData.documentType + ' ולא כחשבונית מס/קבלה. האם ברצונך להוסיף אותו כהוצאה?';
                  }
                  setOcrData(inboxData);
                if(setIsAddingExpense) setIsAddingExpense(true);
              }}
            />
          )}

          {activeTab === 'summary' && (
          <>
          {sanitizedSummaryInvoices.length === 0 && (
            <FinanceOnboardingCard
              spaceId={space.id}
              activePartnersCount={activePartnersCount}
              hasScanner={Boolean(hasScanner && onOpenScanner)}
              onAddManualExpense={() => handleRestrictedAction(() => setIsAddingExpense?.(true))}
              onScanReceipt={() => onOpenScanner?.()}
              onOpenPartners={onOpenInvitePartner || onOpenPartnersModal}
            />
          )}
          <FinanceSummary 
            space={space}
            user={user}
            invoices={sanitizedSummaryInvoices}
            liveContractLedgers={visibleLedgersForMe}
            onDeleteIncomeInvoice={(invId: string) => handleRestrictedAction(() => updateInvoice(space.id, invId, { isActive: false }))}
            activePartnersCount={activePartnersCount}
            hasScanner={hasScanner}
            setActiveTab={setActiveTab}
            setFilter={setFilter as any}
            updateSpaceSettings={updateSpaceSettings}
            onRestrictedAction={onRestrictedAction}
            onTriggerTransfer={onTriggerTransfer}
            onOpenPartnersModal={onOpenPartnersModal}
            datePreset={datePreset}
            setDatePreset={setDatePreset}
            customStartDate={customStartDate}
            setCustomStartDate={setCustomStartDate}
            customEndDate={customEndDate}
            setCustomEndDate={setCustomEndDate}
          />
          </>
        )}

        {activeTab === 'transactions' && (
          <FinanceTransactions 
            processRetroScan={(url, allPages, retroInv) => { if (retroInv) setRetroInvoiceToEdit(retroInv); runOcrPipeline(url, allPages, retroInv); }}

            invoices={sanitizedSummaryInvoices}
            filteredInvoices={visibleFilteredInvoices}
            activePartnersCount={activePartnersCount}
            user={user}
            space={space}
            updateInvoice={(...args) => handleRestrictedAction(() => updateInvoice(...args))}
            filter={filter}
            setFilter={setFilter as any}
            expandedInvoiceId={expandedInvoiceId}
            setExpandedInvoiceId={setExpandedInvoiceId}
            setPreviewImage={setPreviewImage}
            activeDateRangeLabel={effectiveDateRange.startDate || effectiveDateRange.endDate ? effectiveDateRange.label : ''}
            onClearDateFilter={() => {
              setDatePreset('all');
              setCustomStartDate('');
              setCustomEndDate('');
            }}
          />
        )}
          </>
          )}
      </div>

      
      
      {/* Hidden File Input */}




      {/* Transfer Modal */}
      {isMounted && isAddingExpense && selectedCategory === 'העברה/קיזוז' && createPortal(
        <FinanceTransferModal 
          user={user}
          validMembers={validMembers}
          handleAddExpense={handleAddExpense}
          onClose={handleCloseForm}
          preselectedFromId={preselectedFromId}
          preselectedTargetId={preselectedTargetId || (selectedPayerId !== 'me' && selectedPayerId !== user?.id && selectedPayerId !== myEffectiveId ? selectedPayerId : '')}
          preselectedAmount={preselectedAmount}
          receiverSharePercent={preselectedReceiverSharePercent}
          spaceId={space.id}
        />,
        document.body
      )}

      {/* Add Expense Modal (Bottom Sheet Style) */}
      {isMounted && isAddingExpense && selectedCategory !== 'העברה/קיזוז' && createPortal(
        <FinanceAddExpenseForm 
          space={space}
          contractLedgers={
            isContractLedgersEnabled
              ? filterVisibleContractLedgers(liveContractLedgers, user?.id, isCreatorMe).filter((l) => isLedgerActive(l))
              : []
          }
          retroInvoiceToEdit={retroInvoiceToEdit}
          user={user}
          validMembers={validMembers}
          activePartnersCount={activePartnersCount}
          customCategories={space.settings?.customCategories}
          ocrData={ocrData}
          scannedImage={scannedImage}
          isAnalyzing={isAnalyzing}
          ocrElapsedTime={ocrElapsedTime}
          ocrDebugMessage={ocrDebugMessage}
          handleAddExpense={handleAddExpense}
          handleCloseForm={handleCloseForm}
          isScanning={isScanning}
          setIsScanning={setIsScanning}
          runOcrPipeline={runOcrPipeline}
          setPreviewImage={setPreviewImage}
          onAttachToExisting={handleAttachToExistingExpense}
          selectedPayerId={selectedPayerId}
          setSelectedPayerId={setSelectedPayerId}
          selectedCategory={selectedCategory}
          setSelectedCategory={setSelectedCategory}
        />,
        document.body
      )}

      {/* Full Screen Image Preview Modal */}
      {previewImage && isMounted && createPortal(
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.95)', zIndex: 999999, display: 'flex', flexDirection: 'column' }}>
          
          <button 
            type="button" 
            onClick={() => setPreviewImage(null)} 
            style={{ position: 'absolute', top: '1.5rem', right: '1.5rem', background: 'rgba(255, 255, 255, 0.2)', border: '2px solid white', color: 'white', width: '50px', height: '50px', borderRadius: '50%', fontSize: '1.5rem', cursor: 'pointer', zIndex: 9999999, display: 'flex', alignItems: 'center', justifyContent: 'center', paddingBottom: '3px' }}
            title="סגור תצוגה"
          >
            ✕
          </button>

          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} onClick={() => setPreviewImage(null)}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', height: '100%' }}>
              <TransformWrapper initialScale={1} minScale={1} maxScale={5} centerOnInit={true}>
                <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }} contentStyle={{ width: '100%', height: '100%' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: '1rem', width: '100%' }}>
                    <img src={previewImage} style={{ maxWidth: '100%', maxHeight: '80%', objectFit: 'contain', margin: 'auto' }} />
                    <button onClick={(e) => { e.stopPropagation(); shareDocument(previewImage, 'חשבונית_סרוקה'); }} style={{ background: '#10b981', color: 'white', border: 'none', padding: '0.75rem 1.5rem', borderRadius: '24px', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem', zIndex: 20002 }}>
                      <span>שתף מסמך 📤</span>
                    </button>
                  </div>
                </TransformComponent>
              </TransformWrapper>
            </div>
          </div>
        </div>,
        document.body
      )}

    
      {showInviteModal && <PartnersInviteModal space={space} onClose={() => setShowInviteModal(false)} />}
    </div>
  );
});

export default FinanceWidget;
