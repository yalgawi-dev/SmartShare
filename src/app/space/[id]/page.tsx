'use client';

import { use, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import styles from './page.module.css';
import Link from 'next/link';
import { useSpaces } from '../../context/SpacesContext';
import { useAuth } from '../../context/AuthContext';
import { useChat } from '../../context/ChatContext';
import ChatDrawer from '../../../components/widgets/Chat/ChatDrawer';
import { getFeatureById, AVAILABLE_FEATURES, FeatureId } from '../../data/features';
import { DocumentsWidget } from '../../../components/widgets/Vault/DocumentsWidget';
import { FileShareWidget } from '../../../components/widgets/FileShare/FileShareWidget';
import { SmartCalendarWidget } from '../../../components/widgets/Calendar/SmartCalendarWidget';
import { CoParentingHub } from '../../../components/widgets/CoParenting/CoParentingHub';
import { CoParentingActionDock } from '../../../components/widgets/CoParenting/CoParentingActionDock';
import { RentalHub } from '../../../components/widgets/Rental/RentalHub';
import { RentalActionDock } from '../../../components/widgets/Rental/RentalActionDock';
import { FinanceHub } from '../../../components/widgets/Finance/FinanceHub';
import { FinanceActionDock } from '../../../components/widgets/Finance/FinanceActionDock';
import BookingStudioHub from '../../../components/widgets/BookingStudio/BookingStudioHub';
import SpaceClientCrmWidget from '../../../components/common/ClientCrmEngine/SpaceClientCrmWidget';
import { IncomeWidget } from '../../../components/widgets/Income/IncomeWidget';
import FinanceWidget from '../../../components/widgets/FinanceWidget';
import AlbumWidget from '../../../components/widgets/AlbumWidget';
import GalleryWidget from '../../../components/widgets/GalleryWidget';
import { PushNotificationReminder } from '../../../components/widgets/PushNotificationReminder';
import GenericWidget from '../../../components/widgets/GenericWidget';
import { FloatingActionBar } from '../../../components/widgets/FloatingActionBar';
import ScannerModal from '../../../components/widgets/ScannerModal';
import { DOCUMENT_MAX_BYTES, compressImageWebP } from '../../../utils/imageOptimizer';
import { recordSpaceVisit } from '../../../utils/spaceSorting';
import { getSpaceUnreadSummary } from '../../../utils/chatUnreadUtils';
import { useTelemetryTracker } from '../../../hooks/useTelemetryTracker';
import { useAssistant } from '../../../components/common/AssistantEngine/AssistantContext';
import { getSharingWallCounts } from '@/utils/fileShareUtils';

import TopGuestsWidget from '../../../components/widgets/TopGuestsWidget';
import WelcomeGate from '../../../components/widgets/Partners/WelcomeGate';
import GroupPendingLockScreen from '../../../components/widgets/Partners/GroupPendingLockScreen';

import PendingInvoicesBanner from '../../../components/widgets/Finance/PendingInvoicesBanner';
import { PartnersDirectoryWidget } from '../../../components/widgets/Partners/PartnersDirectoryWidget';
import { PartnersInviteModal } from '../../../components/widgets/Partners/PartnersInviteModal';
import PartnerControlPanel from '../../../components/widgets/Partners/PartnerControlPanel';
import { compressImage } from '../../../utils/imageOptimizer';
import { db, uploadImageToStorage } from '@/lib/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import InstallAppHeaderButton from '../../../components/InstallAppHeaderButton';
import { SpaceAnnouncementBanner } from '../../../components/common/SpaceAnnouncementBanner';
import VersionBadge from '../../../components/common/VersionBadge';
import { useCanStepBack, useHardwareBack, useHardwareBackStep, triggerSingleStepBack } from '@/hooks/useHardwareBack';

function EmptyStateCarousel() {
  return (
    <div className="card glass-panel" style={{ textAlign: 'center', padding: '3rem 1.5rem', borderRadius: '24px', background: 'linear-gradient(135deg, rgba(255,255,255,0.8), rgba(240,244,248,0.6))', border: '1px solid rgba(255,255,255,0.5)', boxShadow: '0 10px 40px rgba(0,0,0,0.05)', marginTop: '2rem' }}>
      <div style={{ fontSize: '3.5rem', marginBottom: '1rem', textShadow: '0 4px 10px rgba(0,0,0,0.1)' }}>🛠️</div>
      <h2 style={{ fontSize: '1.8rem', fontWeight: '800', marginBottom: '1rem', color: '#1e293b' }}>ברוך הבא לקיר האישי שלך</h2>
      <p style={{ color: '#475569', fontSize: '1.1rem', lineHeight: '1.6', maxWidth: '500px', margin: '0 auto 2rem auto' }}>
        בניגוד למסך הראשי שמכיל את כל המרחבים, הקיר הזה הוא <strong>המרחב הפרטי שלך להרכבה עצמית</strong>.
        <br/><br/>
        כאן תוכל לחבר רק את הכלים והתוספים שאתה באמת צריך: ניהול הוצאות עם שותפים, מחסן מסמכים חכם, גלריית תמונות, ועוד.
      </p>
      
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', textAlign: 'right', background: 'white', padding: '1.5rem', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 4px 15px rgba(0,0,0,0.02)' }}>
        <div>
          <h4 style={{ color: '#3b82f6', margin: '0 0 0.5rem 0', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><span>1️⃣</span> בחר כלים ותוספים</h4>
          <span style={{ fontSize: '0.85rem', color: '#64748b' }}>לחץ על הכפתור <strong>"הוסף כלים"</strong> (למעלה) כדי להפעיל כלים חדשים לקיר.</span>
        </div>
        <div>
          <h4 style={{ color: '#10b981', margin: '0 0 0.5rem 0', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><span>2️⃣</span> התאם אישית</h4>
          <span style={{ fontSize: '0.85rem', color: '#64748b' }}>כל כלי שתבחר יתווסף וישתלב במערכת, מוכן לעבודה מיידית.</span>
        </div>
        <div>
          <h4 style={{ color: '#8b5cf6', margin: '0 0 0.5rem 0', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><span>3️⃣</span> עבודת צוות (אופציונלי)</h4>
          <span style={{ fontSize: '0.85rem', color: '#64748b' }}>אם תרצה, תוכל להזמין שותפים לקיר ולנהל את המידע יחד איתם.</span>
        </div>
      </div>
      
      <div style={{ marginTop: '2.5rem' }}>
        <p style={{ fontSize: '0.9rem', color: '#94a3b8', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
           טיפ: כדי להסיר כלים בעתיד, או לנהל את ההגדרות שלהם, לחץ על גלגל השיניים (⚙️) בראש העמוד.
        </p>
      </div>
    </div>
  );
}
export default function SpaceWallPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const isGuestMode = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('role') === 'guest' : false;
  
  const { spaces, isLoaded, toggleFeature, updateSpaceTitle, updateSpaceDate, updateSpaceCover, updateSpaceIcon, updateSpaceSettings, getRoleForSpace, migrateGuestToRealUser, updateShelfEvent, markConversationRead, requestGroupJoin, addInboxItems, restoreSpace, updateDocument, mergeDocuments, removeDocument } = useSpaces() as any;
  const { user } = useAuth();
  const { openChat } = useChat();
  const space = spaces.find(s => s.id === id);

  // Hook up user active dwell time and space visit tracking
  useTelemetryTracker(id, space?.title || 'מרחב');


  
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isAnnouncementEditorOpen, setIsAnnouncementEditorOpen] = useState(false);
    const [isEditingDate, setIsEditingDate] = useState(false);
  const [editDateValue, setEditDateValue] = useState('');
  
  const [showInvite, setShowInvite] = useState(false);
  const [showFeatureMenu, setShowFeatureMenu] = useState(false);
  const [showPartnersModal, setShowPartnersModal] = useState(() => { if (typeof window !== 'undefined') { return new URLSearchParams(window.location.search).get('tab') === 'partners'; } return false; });
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [editingSpaceId, setEditingSpaceId] = useState<string | null>(null);
  const [editTitleValue, setEditTitleValue] = useState('');
  const [showRestrictedActionModal, setShowRestrictedActionModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isAddingExpense, setIsAddingExpense] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState<'camera' | 'upload'>('camera');
  const [scannerCategory, setScannerCategory] = useState<'receipt' | 'document' | 'image'>('receipt');
  const [financeTab, setFinanceTabState] = useState<'summary' | 'transactions' | 'inbox' | 'shelves' | 'documents' | 'fileshare' | 'smart_calendar' | 'income'>(() => { if (typeof window !== 'undefined') { const t = new URLSearchParams(window.location.search).get('tab'); if (t === 'inbox' || t === 'transactions' || t === 'documents' || t === 'shelves' || t === 'fileshare' || t === 'smart_calendar' || t === 'income') return t as any; } return 'summary'; });
  const tabHistoryRef = useRef<Array<'summary' | 'transactions' | 'inbox' | 'shelves' | 'documents' | 'fileshare' | 'smart_calendar' | 'income'>>([]);
  const [tabStepDepth, setTabStepDepth] = useState(0);
  const setFinanceTab = useCallback((next: any, opts?: { replace?: boolean }) => {
    setFinanceTabState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      if (resolved === prev) return prev;
      if (!opts?.replace) {
        tabHistoryRef.current = [...tabHistoryRef.current.slice(-19), prev];
        setTabStepDepth(tabHistoryRef.current.length);
      }
      return resolved;
    });
  }, []);
  const [tooltipData, setTooltipData] = useState<{ id: string, text: string, target: 'tools' | 'settings' } | null>(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('chat');
    }
    return null;
  });

  // Android / Galaxy & iOS Hardware Back Button — step back EXACTLY 1 tab/overlay at a time, remembering previous tabs!
  useHardwareBackStep(
    tabStepDepth > 0 ? `${tabStepDepth}:${financeTab}` : null,
    () => {
      const prevTab = tabHistoryRef.current.pop();
      setTabStepDepth(tabHistoryRef.current.length);
      if (prevTab) {
        setFinanceTabState(prevTab);
      }
    },
    'space-tab'
  );
  useHardwareBack(showFeatureMenu, () => setShowFeatureMenu(false), 'space-tools-menu');
  useHardwareBack(showPartnersModal, () => setShowPartnersModal(false), 'space-partners');
  useHardwareBack(showInviteModal, () => setShowInviteModal(false), 'space-invite-modal');
  useHardwareBack(showInvite, () => setShowInvite(false), 'space-invite');
  useHardwareBack(isAnnouncementEditorOpen, () => setIsAnnouncementEditorOpen(false), 'space-announcement');
  useHardwareBack(isAddingExpense, () => setIsAddingExpense(false), 'space-add-expense');
  useHardwareBack(isScannerOpen, () => setIsScannerOpen(false), 'space-scanner');
  useHardwareBack(!!activeChatId, () => setActiveChatId(null), 'space-chat');

  const [showChatPicker, setShowChatPicker] = useState(false);
  useHardwareBack(showChatPicker, () => setShowChatPicker(false), 'space-chat-picker');

  const spaceUnread = useMemo(() => getSpaceUnreadSummary(space, user), [space, user]);
  const unreadChatCount = spaceUnread.totalUnread;
  const firstUnreadConvoId = spaceUnread.firstUnreadConvoId;
  
  const { updateScreenContext } = useAssistant();

  useEffect(() => {
    if (typeof window !== 'undefined' && id) {
      recordSpaceVisit(id);
    }
  }, [id]);

  useEffect(() => {
    if (!space?.id) return;
    const feats = space.features || [];
    const widget =
      showPartnersModal ? 'partners' :
      feats.includes('finance') && (financeTab === 'summary' || financeTab === 'transactions' || financeTab === 'inbox') ? 'accounting' :
      (financeTab === 'documents' || financeTab === 'shelves' || feats.includes('documents')) ? 'documents' :
      (financeTab === 'fileshare' || feats.includes('fileshare')) ? 'fileshare' :
      'general';
    const role = getRoleForSpace(space.id);

    updateScreenContext({
      route: `/space/${space.id}`,
      spaceId: space.id,
      spaceTitle: space.title,
      activeWidget: widget,
      userRole: role === 'creator' ? 'creator' : role === 'partner' ? 'partner' : 'guest'
    });
  }, [space?.id, space?.title, space?.features, showPartnersModal, financeTab, getRoleForSpace, updateScreenContext]);

  useEffect(() => {
    const handleBackStep = (e: any) => {
      if (showPartnersModal) {
        setShowPartnersModal(false);
        if (e?.detail) e.detail.handled = true;
        return;
      }
      if (showFeatureMenu) {
        setShowFeatureMenu(false);
        if (e?.detail) e.detail.handled = true;
        return;
      }
    };
    window.addEventListener('smartshare:navigate_back_one_step', handleBackStep);
    return () => window.removeEventListener('smartshare:navigate_back_one_step', handleBackStep);
  }, [showPartnersModal, showFeatureMenu]);

  useEffect(() => {
    if (typeof window !== 'undefined' && activeChatId) {
      // Allow opening the chat panel to view history (it will be frozen)
      
      // Clear URL so refreshing doesn't keep opening it if they close it
      const url = new URL(window.location.href);
      url.searchParams.delete('chat');
      window.history.replaceState({}, document.title, url.toString());
    }
  }, [activeChatId, space?.features]);

  const [pendingEventScan, setPendingEventScan] = useState<{ eventId: string; shelfId?: string; folderId?: string | null } | null>(null);
  const [editingDocumentInfo, setEditingDocumentInfo] = useState<{ docId: string; title: string; pages: string[]; sourceDocIds?: string[]; itemType?: 'vault' | 'fileshare'; initialStep?: 'scanning' | 'cropping' | 'review' } | null>(null);
  const [isScannerBannerDismissed, setIsScannerBannerDismissed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('hide_scanner_banner_' + id) === '1';
    }
    return false;
  });

  useEffect(() => {
    const handleScannerForEvent = (e: any) => {
      const { eventId, shelfId, folderId, mode } = e.detail || {};
      if (eventId || shelfId) {
        setPendingEventScan({ eventId: eventId || '', shelfId, folderId: typeof folderId !== 'undefined' ? folderId : null });
        setScannerMode(mode || 'camera');
        setScannerCategory('document');
        setIsScannerOpen(true);
      }
    };
    window.addEventListener('smartshare:open_scanner_event', handleScannerForEvent);

    const handleScannerForDoc = (e: any) => {
      const { doc, docs } = e.detail || {};
      if (Array.isArray(docs) && docs.length > 0) {
        console.log('[PAGE SCANNER RECEIVE] docs received in event:', docs.length, docs.map((d: any) => ({ id: d.id, title: d.title, pages: d.pages?.length })));
        // Multi-document merge & reverse-engineering into scanner
        const allPages: string[] = [];
        docs.forEach((d: any) => {
          if (Array.isArray(d.pages) && d.pages.length > 0) {
            allPages.push(...d.pages);
          } else if (d.url) {
            allPages.push(d.url);
          }
        });
        const primaryDoc = docs[0];
        setEditingDocumentInfo({
          docId: primaryDoc.id,
          title: 'איחוד מסמכים למגילה',
          pages: allPages,
          sourceDocIds: docs.map((d: any) => d.id),
          itemType: e.detail?.itemType || 'vault'
        });
        setPendingEventScan(null);
        setScannerMode('camera');
        setScannerCategory('document');
        setIsScannerOpen(true);
      } else if (doc) {
        const docPages = (doc.pages && doc.pages.length > 0) ? doc.pages : (doc.url ? [doc.url] : []);
        setEditingDocumentInfo({
          docId: doc.id,
          title: doc.title || doc.name || 'מסמך',
          pages: docPages,
          itemType: e.detail?.itemType || 'vault',
          initialStep: e.detail?.defaultStep
        });
        setPendingEventScan(null);
        setScannerMode('camera');
        setScannerCategory('document');
        setIsScannerOpen(true);
      }
    };
    window.addEventListener('smartshare:open_scanner_for_doc', handleScannerForDoc);

    const handleConvertDocToExpense = (e: any) => {
      const { url, allPages } = e.detail || {};
      if (url) {
        setFinanceTab('transactions');
        setTimeout(() => {
          if (financeRef.current && typeof financeRef.current.processScan === 'function') {
            financeRef.current.processScan(url, allPages);
          }
        }, 150);
      }
    };
    window.addEventListener('smartshare:convert_doc_to_expense', handleConvertDocToExpense);

    const handleOpenInvite = () => {
      setShowInviteModal(true);
    };
    window.addEventListener('smartshare:open_invite', handleOpenInvite);

    return () => {
      window.removeEventListener('smartshare:open_scanner_event', handleScannerForEvent);
      window.removeEventListener('smartshare:open_scanner_for_doc', handleScannerForDoc);
      window.removeEventListener('smartshare:convert_doc_to_expense', handleConvertDocToExpense);
      window.removeEventListener('smartshare:open_invite', handleOpenInvite);
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      setTimeout(() => {
        const id = window.location.hash.substring(1);
        const el = document.getElementById(id);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const oldBg = el.style.backgroundColor;
          el.style.transition = 'background-color 0.5s ease';
          el.style.backgroundColor = 'rgba(253, 224, 71, 0.6)';
          setTimeout(() => el.style.backgroundColor = oldBg, 3500);
        }
      }, 500);
    }
  }, []);
  
    const getChatMemberAndMode = (chatId: string) => {
    if (!space || !user) return null;
    if (chatId === 'group') return { member: { userId: 'group', name: 'קבוצת המרחב', status: 'active' }, mode: 'peer' as const };
    
    const isMeCreator = space.creatorId === user.id;
    if (isMeCreator) {
       const m = space.members?.find((x: any) => x.userId === chatId);
       if (m) return { member: m, mode: 'creator' as const };
    } else {
       if (chatId === space.creatorId || chatId === space.createdBy) {
          const me = space.members?.find((x: any) => x.userId === user.id);
          if (me) return { member: me, mode: 'partner' as const };
       } else {
          const m = space.members?.find((x: any) => x.userId === chatId);
          if (m) return { member: m, mode: 'peer' as const };
       }
    }
    return null;
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const triggerScanWhenReady = (targetFile: string, allPages?: string[], rawPdfBlob?: Blob, skipOcr?: boolean) => {
      let attempts = 0;
      const checkAndTrigger = setInterval(() => {
        attempts++;
        if (financeRef.current && typeof financeRef.current.processScan === 'function') {
          clearInterval(checkAndTrigger);
          financeRef.current.processScan(targetFile, allPages, undefined, rawPdfBlob, skipOcr);
          try {
            if (typeof window !== 'undefined') {
              (window as any).__SMARTSHARE_PENDING_SHARED_EXPENSE__ = null;
            }
            localStorage.removeItem('smartshare_latest_shared_backup');
            const blobDbReq = indexedDB.open('SmartShareSharedBlobsDB', 1);
            blobDbReq.onsuccess = (ev: any) => {
              const bdb = ev.target.result;
              if (bdb.objectStoreNames.contains('blobs')) {
                const btx = bdb.transaction('blobs', 'readwrite');
                btx.objectStore('blobs').delete('pending_expense');
              }
            };
            const delDbReq = indexedDB.open('MySpaceDB', 1);
            delDbReq.onsuccess = (ev: any) => {
              const d = ev.target.result;
              if (d.objectStoreNames.contains('sharedFiles')) {
                const dtx = d.transaction('sharedFiles', 'readwrite');
                dtx.objectStore('sharedFiles').delete('latest_shared');
              }
            };
          } catch (err) {}
        } else if (attempts > 40) {
          clearInterval(checkAndTrigger);
        }
      }, 150);
    };

    // Listen to custom event for instantaneous shared expense triggering
    const handleTriggerShared = (ev: any) => {
      const detail = ev.detail;
      if (detail && (!detail.spaceId || detail.spaceId === space?.id)) {
        setIsAddingExpense(true);
        triggerScanWhenReady(detail.primary, detail.allPages, detail.rawPdfBlob, Boolean(detail.skipOcr));
      }
    };
    window.addEventListener('smartshare:trigger_shared_expense', handleTriggerShared);

    const params = new URLSearchParams(window.location.search);
    if (params.get('addExpense') === 'true') {
      setIsAddingExpense(true);
      if (params.get('triggerOcr') === 'true') {
        // 1. Instant check from in-memory window payload (zero delay, preserves raw Blob directly)
        const pendingMemory = (window as any).__SMARTSHARE_PENDING_SHARED_EXPENSE__;
        if (pendingMemory && (!pendingMemory.spaceId || pendingMemory.spaceId === space?.id)) {
          (window as any).__SMARTSHARE_PENDING_SHARED_EXPENSE__ = null;
          triggerScanWhenReady(pendingMemory.primary, pendingMemory.allPages, pendingMemory.rawPdfBlob, Boolean(pendingMemory.skipOcr));
        } else {
          // 2. Check SmartShareSharedBlobsDB
          try {
            const blobReq = indexedDB.open('SmartShareSharedBlobsDB', 1);
            blobReq.onsuccess = (e: any) => {
              const bdb = e.target.result;
              if (bdb.objectStoreNames.contains('blobs')) {
                const btx = bdb.transaction('blobs', 'readonly');
                const bstore = btx.objectStore('blobs');
                const getReq = bstore.get('pending_expense');
                getReq.onsuccess = () => {
                  const bRes = getReq.result;
                  if (bRes && (!bRes.spaceId || bRes.spaceId === space?.id)) {
                    triggerScanWhenReady(bRes.primary, bRes.allPages, bRes.rawPdfBlob, Boolean(bRes.skipOcr));
                  }
                };
              }
            };
          } catch (e) {}

          // 3. Check localStorage backup
          let foundInBackup = false;
          try {
            const rawBackup = localStorage.getItem('smartshare_latest_shared_backup');
            if (rawBackup) {
              const res = JSON.parse(rawBackup);
              const targetFile = res?.primary || (res?.files && res.files[0]) || (Array.isArray(res) ? res[0] : null);
              const allPages = Array.isArray(res?.allPages) && res.allPages.length > 0 ? res.allPages : (Array.isArray(res) ? res : undefined);
              if (targetFile) {
                foundInBackup = true;
                triggerScanWhenReady(targetFile, allPages);
              }
            }
          } catch(e) {}

          // 4. Fallback to MySpaceDB
          if (!foundInBackup) {
            const request = indexedDB.open('MySpaceDB', 1);
            request.onsuccess = (e: any) => {
              const db = e.target.result;
              if (!db.objectStoreNames.contains('sharedFiles')) return;
              const tx = db.transaction('sharedFiles', 'readonly');
              const store = tx.objectStore('sharedFiles');
              const getReq = store.get('latest_shared');
              getReq.onsuccess = () => {
                const res = getReq.result;
                let targetFile: string | null = null;
                let allPages: string[] | undefined = undefined;

                if (res) {
                  if (typeof res === 'object' && !Array.isArray(res)) {
                    targetFile = res.primary || (res.files && res.files[0]) || null;
                    allPages = Array.isArray(res.allPages) && res.allPages.length > 0 ? res.allPages : (Array.isArray(res.files) ? res.files : undefined);
                  } else if (Array.isArray(res)) {
                    targetFile = res[0] || null;
                    allPages = res.length > 1 ? res : undefined;
                  }
                }

                if (targetFile) {
                  triggerScanWhenReady(targetFile, allPages, res?.rawPdfBlob);
                }
              };
            };
          }
        }
      }
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    return () => {
      window.removeEventListener('smartshare:trigger_shared_expense', handleTriggerShared);
    };
  }, [space?.id]);

  // Handle openChat URL param (?openChat=group or ?openChat=userId)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const targetChat = params.get('openChat');
    if (targetChat) {
      setTimeout(() => {
        if (typeof markConversationRead === 'function' && user?.id && id) {
          markConversationRead(id, targetChat, user.id, space?.creatorId || user.id);
        }
        openChat(targetChat);
      }, 400);
    }
  }, []);

  // Handle tab URL param (?tab=partners, ?tab=inbox, ?tab=fileshare, etc.) and smartshare:open_tab events
  useEffect(() => {
    const handleCheckTabs = () => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      if (tabParam === 'partners') {
        setShowPartnersModal(true);
      } else if (tabParam === 'inbox' || tabParam === 'transactions' || tabParam === 'documents' || tabParam === 'shelves' || tabParam === 'fileshare' || tabParam === 'smart_calendar' || tabParam === 'income') {
        setFinanceTab(tabParam as any, { replace: true });
      }
    };

    handleCheckTabs();

    const handleCustomOpenTab = (e: any) => {
      const detail = e.detail;
      if (!detail) return;
      if (!detail.spaceId || detail.spaceId === id) {
        if (detail.tab === 'partners') {
          setShowPartnersModal(true);
        } else if (detail.tab === 'inbox' || detail.tab === 'transactions' || detail.tab === 'documents' || detail.tab === 'shelves' || detail.tab === 'fileshare' || detail.tab === 'smart_calendar' || detail.tab === 'income') {
          setFinanceTab(detail.tab);
        }
      }
    };

    window.addEventListener('smartshare:open_tab', handleCustomOpenTab);

    return () => {
      window.removeEventListener('smartshare:open_tab', handleCustomOpenTab);
    };
  }, [id, setFinanceTab]);

  // Handle Group Invite URL param (?groupInvite=true)
  useEffect(() => {
    if (typeof window === 'undefined' || !space || !user) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('groupInvite') === 'true') {
      const inviter = params.get('inviter') || space.createdBy || 'מנהל המרחב';
      const inviterId = params.get('inviterId') || space.creatorId;
      
      const isCreator = space.creatorId === user.id || space.createdBy === user.realName;
      const isAlreadyMember = (space.members || []).some((m: any) => m.userId === user.id && m.isActive !== false && m.status === 'active');
      const isAlreadyPending = (space.pendingGroupMembers || []).some((p: any) => p.id === user.id);

      if (!isCreator && !isAlreadyMember && !isAlreadyPending && requestGroupJoin) {
        requestGroupJoin(space.id, {
          id: user.id,
          name: user.realName || user.nickname || user.email || 'משתתף חדש',
          phone: (user as any).phone || undefined,
          avatarUrl: user.avatarUrl || undefined,
          inviterName: inviter,
          inviterId: inviterId
        });
      }
    }
  }, [space, user, requestGroupJoin]);
  useEffect(() => {
    if (typeof window !== 'undefined') {
      let hasSeenTools = false;
      let hasSeenUpsell = false;
      let hasSeenArchive = false;
      try {
        hasSeenTools = !!localStorage.getItem('tutorial_add_tools');
        hasSeenUpsell = !!localStorage.getItem('tutorial_upsell_partners');
        hasSeenArchive = !!localStorage.getItem('tutorial_feature_archive');
      } catch (e) {}
      
      const hasEverUsedPartners = spaces.some(s => (s.features || []).includes('partners'));
      const spaceFeatures = spaces.find(s => s.id === id)?.features || [];
      const role = getRoleForSpace(id);

      if (!hasSeenTools && spaceFeatures.length === 0 && role === 'creator') {
        setTooltipData({ id: 'tutorial_add_tools', text: 'התחל מכאן: הוסף כלים חכמים  למרחב שלך כדי להתחיל לעבוד', target: 'tools' });
      } else if (!hasSeenArchive && spaceFeatures.length > 0 && role === 'creator') {
        setTooltipData({ id: 'tutorial_feature_archive', text: 'הידעת? כיבוי פיצ\'ר לא מוחק את הנתונים שלו! אפשר לכבות כדי לנקות את המסך ולהדליק שוב מתי שתרצה, הכל יישמר בדיוק איפה שעצרת.', target: 'settings' });
      } else if (!hasSeenUpsell && spaceFeatures.includes('finance') && !hasEverUsedPartners && role === 'creator') {
        setTooltipData({ id: 'tutorial_upsell_partners', text: 'הידעת? אפשר להוסיף שותפים למרחב. המערכת תנהל אוטומטית מי שילם וכמה חייבים אחד לשני!', target: 'tools' });
      }
    }
  }, [id, spaces, getRoleForSpace]);

  const financeRef = useRef<any>(null);
  const documentsRef = useRef<any>(null);


  const fileInputRef = useRef<HTMLInputElement>(null);
// Auto-migrate guest token to real user ID if they are logged in
  useEffect(() => {
    let myPartnerToken = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('invite') : null;
    if (!myPartnerToken && user?.spaceKeys?.[id]?.token) myPartnerToken = user.spaceKeys[id].token;
    if (!myPartnerToken && typeof window !== 'undefined') {
      try {
        const localKeys = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
        if (localKeys[id]?.token) myPartnerToken = localKeys[id].token;
      } catch(e){}
    }
    const realUserMember = space?.members?.find((m: any) => m.userId === user?.id);
    const tokenMember = myPartnerToken ? space?.members?.find((m: any) => m.userId === myPartnerToken) : null;

    if (user?.id && !(user as any).isAnonymous && myPartnerToken) {
      if (realUserMember) {
        // User is already in the space with their real ID, clear the token from URL to avoid ghost duplication
        if (typeof window !== 'undefined' && window.location.search.includes('invite=')) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      } else if (tokenMember && tokenMember.userId !== user.id) {
        if (space && space.id) {
          migrateGuestToRealUser(space.id, myPartnerToken, user.id, user.realName || tokenMember.name);
        }
      }
    }
  }, [user?.id, (user as any)?.isAnonymous, space, id, migrateGuestToRealUser]);

  const spaceFeatures = space?.features || [];
  const hasFinance = spaceFeatures.includes('finance');
  const hasIncome = spaceFeatures.includes('income');
  const hasScanner = spaceFeatures.includes('scanner');
  const hasVault = spaceFeatures.includes('vault');
  const hasFileShare = spaceFeatures.includes('fileshare');
  const hasSmartCalendar = spaceFeatures.includes('smart_calendar');
  const isCoParentingSpace = (space as any)?.templateId === 'coparenting';
  const isRentalSpace = (space as any)?.templateId === 'rental';
  const isBookingSpace = (space as any)?.templateId === 'booking_studio';
  const isFinanceSpace =
    (space as any)?.templateId === 'finance' ||
    (hasFinance && !isCoParentingSpace && !isRentalSpace && !isBookingSpace && (space as any)?.templateId !== 'custom');
  const isCustomShellSpace = isCoParentingSpace || isRentalSpace || isFinanceSpace;
  const coParentingLandingInitRef = useRef<string | null>(null);

  // Land directly on the Flagship Home Dashboard (`🏡 בית`) when opening a Co-Parenting or Rental space
  // (Finance spaces land directly on `summary` — the natural settlements dashboard!)
  // NOTE: All hooks MUST be called unconditionally BEFORE early `if (!isLoaded) / if (!space)` returns (prevents React Error #310!).
  useEffect(() => {
    if (!space?.id) return;
    if ((isCoParentingSpace || isRentalSpace) && coParentingLandingInitRef.current !== space.id) {
      coParentingLandingInitRef.current = space.id;
      const urlTab = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;
      if (!urlTab && financeTab === 'summary') {
        setFinanceTab((isCoParentingSpace ? 'coparent_home' : 'rental_home') as any, { replace: true });
      }
    }
  }, [isCoParentingSpace, isRentalSpace, space?.id, financeTab, setFinanceTab]);

  // If space does not have finance, automatically switch active tab to shelves, fileshare, smart_calendar, or income without polluting back stack
  useEffect(() => {
    if (!space?.id) return;
    if (!hasFinance && hasVault && financeTab === 'summary') {
      setFinanceTab('shelves', { replace: true });
    } else if (!hasFinance && !hasVault && hasFileShare && financeTab === 'summary') {
      setFinanceTab('fileshare', { replace: true });
    } else if (!hasFinance && !hasVault && !hasFileShare && hasSmartCalendar && financeTab === 'summary') {
      setFinanceTab('smart_calendar', { replace: true });
    } else if (!hasFinance && !hasVault && !hasFileShare && !hasSmartCalendar && hasIncome && financeTab === 'summary') {
      setFinanceTab('income', { replace: true });
    }
  }, [space?.id, hasFinance, hasVault, hasFileShare, hasSmartCalendar, hasIncome, financeTab, setFinanceTab]);

  const canStepBackInSpace = useCanStepBack();
  const handleSpaceStepBack = useCallback(() => {
    if (triggerSingleStepBack()) return;
    if (typeof window !== 'undefined') {
      const fromParam = new URLSearchParams(window.location.search).get('from');
      if (fromParam === 'settings_active') {
        router.push(`/settings?tab=spaces&sub=active&targetSpace=${id}`);
        return;
      }
      if (fromParam === 'settings_archived') {
        router.push(`/settings?tab=spaces&sub=archived&targetSpace=${id}`);
        return;
      }
    }
    router.push('/');
  }, [router, id]);

  if (!isLoaded) return <div className={styles.container} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}><h2>טוען מרחב...</h2></div>;
  if (!space) return <div className={styles.container}><h1>המרחב לא נמצא.</h1></div>;

  // Flagship Booking & Client Studio Shell (Template #3 — clean 3-tab Apple UX, zero flash of SmartCalendarWidget!)
  if ((space as any)?.templateId === 'booking_studio' || spaceFeatures.includes('booking')) {
    return <BookingStudioHub space={space} onGoHome={handleSpaceStepBack} />;
  }

  const hasPartners = spaceFeatures.includes('partners');
  const creatorId = space.creatorId || space.createdBy;
  const pendingInvitesCount = (space.pendingInvites || []).length;
  const activeMembersCount = (space.members || []).filter((m: any) => m.userId !== creatorId && m.isActive !== false && m.status !== 'removed').length;
  const totalPartnersCount = hasPartners ? (activeMembersCount + pendingInvitesCount) : 0;
  const hasActivePartners = totalPartnersCount > 0;
  const hasGuestbook = spaceFeatures.includes('guestbook');
  const hasGallery = spaceFeatures.includes('gallery');
  const hasClientsCrm = spaceFeatures.includes('clients_crm');
  const hasBookingTool = spaceFeatures.includes('booking');
  
  const explicitFeatures = ['finance', 'income', 'scanner', 'partners', 'guestbook', 'gallery', 'cashbox', 'vault', 'chat', 'fileshare', 'smart_calendar', 'clients_crm', 'booking'];
  const genericFeatures = spaceFeatures
    .filter(f => !explicitFeatures.includes(f))
    .map(f => getFeatureById(f))
    .filter(f => f !== undefined) as { id: string; name: string; desc: string; icon: string }[];

  const activePartnersCount = totalPartnersCount; 
  const unusedFeatures = AVAILABLE_FEATURES.filter(f => !spaceFeatures.includes(f.id));

  const missingDependenciesMap = new Map<string, string[]>();
  spaceFeatures.forEach(fId => {
    const fData = getFeatureById(fId);
    const missing = fData?.requires?.filter(reqId => !spaceFeatures.includes(reqId)) || [];
    if (missing.length > 0) {
      missingDependenciesMap.set(fId, missing);
    }
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        let url: string;
        if (file.type.startsWith('image/')) {
          url = await compressImageWebP(file, 1600, 1600, 0.85);
        } else {
          url = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (ev) => resolve(ev.target?.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
        }

        if (hasVault && financeTab === 'documents') {
          documentsRef.current?.addDocument(url, 'document');
          showToast('שומר כמסמך במחסן המסמכים');
        } else if (hasFinance) {
          financeRef.current?.processScan(url);
          showToast('שומר חשבונית...');
        } else if (hasVault) {
          documentsRef.current?.addDocument(url, 'document');
          setFinanceTab('documents' as any);
          showToast('שומר כמסמך במחסן המסמכים');
        }
      } catch (err) {
        console.error('File upload failed', err);
      }
    }
  };
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const isAdmin = user?.phone === '+972509666008' || user?.phone === '+972500000000';
  const handleAddFeature = (featureId: string, featureName: string) => {
    const f = getFeatureById(featureId);
    if (f?.inDevelopment && !isAdmin) {
      showToast('הכלי הזה נמצא כרגע בפיתוח וישוחרר בקרוב!');
      return;
    }

    toggleFeature(id, featureId as FeatureId, user?.id || 'me');
    setShowFeatureMenu(false);
    showToast(`נוסף בהצלחה: ${featureName}`);
  };

  const handleRemoveFeature = (featureId: string, featureName: string) => {
    let msg = `האם אתה בטוח שברצונך להסיר את הקומפוננטה "${featureName}" מהמרחב?\n\nהמידע לא יימחק לצמיתות ויישמר בארכיון, אך המערכת תפסיק להציג אותו עד שתוסיף אותו מחדש.`;
    
    if (featureId === 'partners') {
      msg = `שים לב! הסרת רכיב השותפים תהפוך את כל השותפים הקיימים ללא-פעילים.\nמעכשיו והלאה כל ההוצאות יירשמו 100% עליך בלבד!\n(היסטוריית העבר שלהם תישמר בארכיון להתחשבנות קודמת).\n\nהאם אתה בטוח שברצונך להסיר את השותפים?`;
    }

    if (window.confirm(msg)) {
      toggleFeature(id, featureId as FeatureId, user?.id || 'me');
      showToast(`הוסר מהמרחב: ${featureName}`);
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        showToast('מעלה תמונה, אנא המתן...');
        const compressed = await compressImage(file, 1920, 1080, 0.8);
        
        // Optimistic update so user sees it instantly
        updateSpaceCover(id, compressed);
        
        const path = `spaces/covers/${id}_${Date.now()}.jpg`;
        const url = await uploadImageToStorage(compressed, path);
        updateSpaceCover(id, url);
        showToast('תמונת השער עודכנה בהצלחה!');
      } catch (err) {
        console.error('Failed to upload cover', err);
        showToast('שגיאה בהעלאת תמונת השער');
      }
    }
  };

  // Determine if user is pending/restricted
  let myPartnerToken = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('invite') : null;
  if (!myPartnerToken && user?.spaceKeys?.[id]?.token) myPartnerToken = user.spaceKeys[id].token;
  if (!myPartnerToken && typeof window !== 'undefined') {
    try {
      const localKeys = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
      if (localKeys[id]?.token) myPartnerToken = localKeys[id].token;
    } catch(e){}
  }
  const myMember = space.members?.find((m: any) => m.userId === user?.id || (myPartnerToken && m.userId === myPartnerToken));
  const isPending = myMember?.status === "pending" || (myMember?.status as any) === "extension_requested" || myMember?.status === "disputed";
  const isRestricted = (isGuestMode || isPending) && !user?.isAdmin;

  const handleRestrictedAction = (action: () => void) => {
    if (isRestricted) {
      setShowRestrictedActionModal(true);
    } else {
      action();
    }
  };

  const dismissTooltip = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    if (tooltipData) {
      try { localStorage.setItem(tooltipData.id, '1'); } catch(e){}
    }
    setTooltipData(null);
  };

  const myRole = getRoleForSpace(id);
  const isPendingInvite = ((space as any).pendingInvites || []).some((i: any) => i.token === myPartnerToken);
  const isRemovedPartner = myRole === 'partner' && !myMember && !isPendingInvite;

  // Check if someone arrived via an invite link that is no longer active / was deleted
  const urlInviteToken = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('invite') : null;
  const isCreatorOfSpace = space.creatorId === user?.id || space.createdBy === user?.realName;
  const isInvalidInvite = Boolean(urlInviteToken && !isPendingInvite && !myMember && !isCreatorOfSpace);

  // Check if current user is waiting for Group Join approval
  const isGroupInviteParam = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('groupInvite') === 'true';
  const groupPendingEntry = (space.pendingGroupMembers || []).find((p: any) => p.id === user?.id);
  const isGroupPending = !isCreatorOfSpace && !myMember && (Boolean(groupPendingEntry) || isGroupInviteParam);

  if (isInvalidInvite) {
    const inviterName = space.createdBy || 'מנהל המרחב';
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-main)', padding: '2rem' }}>
        <div style={{ background: 'var(--bg-card)', padding: '2.5rem 2rem', borderRadius: '24px', textAlign: 'center', maxWidth: '420px', boxShadow: '0 20px 40px rgba(0,0,0,0.1)', border: '1px solid var(--border-light)' }}>
          <div style={{ fontSize: '3.5rem', marginBottom: '1rem' }}>🔒</div>
          <h2 style={{ margin: '0 0 1rem 0', color: '#1e293b', fontSize: '1.5rem', fontWeight: 800 }}>קישור ההזמנה אינו פעיל</h2>
          <p style={{ color: 'var(--text-secondary)', lineHeight: '1.6', marginBottom: '1rem', fontSize: '1rem' }}>
            הקישור להצטרפות למרחב <strong>"{space.title}"</strong> בוטל או שאינו תקף יותר.
          </p>
          <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '1.75rem', color: '#475569', fontSize: '0.95rem' }}>
            💬 אנא פנה ל<strong>{inviterName}</strong> כדי לקבל קישור הזמנה חדש ומעודכן.
          </div>
          <Link href="/" style={{ display: 'inline-block', background: 'var(--primary)', color: 'white', textDecoration: 'none', padding: '0.85rem 1.8rem', borderRadius: '12px', fontWeight: 'bold', width: '100%', boxSizing: 'border-box', boxShadow: '0 4px 12px rgba(74,91,240,0.25)' }}>
            חזרה לדשבורד
          </Link>
        </div>
      </div>
    );
  }

  if (isGroupPending) {
    const inviterName = groupPendingEntry?.inviterName || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('inviter') : '') || space.createdBy || 'מנהל המרחב';
    return <GroupPendingLockScreen space={space} inviterName={inviterName} />;
  }

  if (isRemovedPartner) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-main)', padding: '2rem' }}>
        <div style={{ background: 'var(--bg-card)', padding: '2rem', borderRadius: '24px', textAlign: 'center', maxWidth: '400px', boxShadow: '0 10px 40px rgba(0,0,0,0.1)', border: '1px solid var(--border-light)' }}>
          <div style={{ fontSize: '3.5rem', marginBottom: '1rem' }}>🚫</div>
          <h2 style={{ margin: '0 0 1rem 0', color: '#ef4444' }}>הגישה נחסמה</h2>
          <p style={{ color: 'var(--text-secondary)', lineHeight: '1.6', marginBottom: '2rem' }}>
            הוצאת מהמרחב הזה על ידי מנהל המערכת, או שההזמנה שלך בוטלה ואינה רלוונטית יותר.
          </p>
          <Link href="/" style={{ display: 'inline-block', background: 'var(--primary)', color: 'white', textDecoration: 'none', padding: '0.8rem 1.5rem', borderRadius: '12px', fontWeight: 'bold' }}>
            חזרה לדשבורד
          </Link>
        </div>
      </div>
    );
  }


  return (
    <div className={styles.container} style={{ maxWidth: '1200px', ...(isCustomShellSpace ? { paddingTop: isCoParentingSpace ? 'calc(114px + env(safe-area-inset-top, 0px))' : 'calc(100px + env(safe-area-inset-top, 0px))' } : {}) }}>

      
      {/* Toast Notification */}
      {toastMessage && (
        <div style={{ position: 'fixed', top: '2rem', left: '50%', transform: 'translateX(-50%)', background: '#10b981', color: 'white', padding: '0.75rem 1.5rem', borderRadius: 'var(--radius-full)', zIndex: 1000, boxShadow: 'var(--shadow-lg)', fontWeight: 'bold', animation: 'fadeIn 0.3s ease-out' }}>
          ✓ {toastMessage}
        </div>
      )}

      {/* Archived Space Notice Banner (Preview / Read-Only Mode) */}
      {(space.status === 'pending_deletion' || (space as any).isArchived) && (
        <div style={{
          background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
          border: '2px solid #fde68a',
          borderRadius: '16px',
          padding: '1rem 1.25rem',
          marginBottom: '1rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          boxShadow: '0 4px 15px rgba(245, 158, 11, 0.12)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span style={{ fontSize: '1.8rem' }}>🗄️</span>
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#92400e' }}>
                מרחב זה נמצא בארכיון (מצב צפייה בלבד)
              </div>
              <div style={{ fontSize: '0.82rem', color: '#b45309', marginTop: '2px' }}>
                {space.deletedByName ? `הועבר לארכיון ע״י ${space.deletedByName} ` : ''}
                {space.deletionScheduledFor ? `• יימחק לצמיתות ב-${new Date(space.deletionScheduledFor).toLocaleDateString('he-IL')}` : ''}
              </div>
            </div>
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <Link 
              href={`/settings?tab=spaces&sub=archived&targetSpace=${space.id}`} 
              style={{
                background: '#ffffff',
                color: '#b45309',
                border: '1.5px solid #fcd34d',
                borderRadius: '10px',
                padding: '0.5rem 1rem',
                fontWeight: 800,
                fontSize: '0.85rem',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
              }}
            >
              <span>↩</span> חזרה להגדרות (ארכיון)
            </Link>
            
            {(space.creatorId === user?.id || space.createdBy === user?.realName || user?.isAdmin) && (
              <button
                onClick={() => {
                  restoreSpace(space.id);
                  setToastMessage('המרחב שוחזר בהצלחה!');
                }}
                style={{
                  background: '#2563eb',
                  color: 'white',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '0.5rem 1.1rem',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  boxShadow: '0 2px 6px rgba(37, 99, 235, 0.3)'
                }}
              >
                ↩️ שחזר מרחב זה
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top Nav */}
      <div style={{ 
        display: 'flex', 
        justifyContent: 'flex-end', 
        alignItems: 'center',
        position: 'sticky',
        top: 0,
        zIndex: 100,
        background: 'var(--bg-main)',
        padding: '0.35rem 0',
        marginBottom: '0.25rem',
        ...(isCustomShellSpace ? { display: 'none' } : {})
      }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          {/* Step-Back / Home Navigation Button (1 step back at a time on Apple & Android!) */}
          <button
            type="button"
            onClick={handleSpaceStepBack}
            style={{
              background: canStepBackInSpace ? '#eef2ff' : 'transparent',
              color: canStepBackInSpace ? '#3730a3' : 'var(--text-primary)',
              border: canStepBackInSpace ? '1.5px solid #818cf8' : '1px solid var(--border-light)',
              width: '40px',
              height: '40px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: 'var(--shadow-sm)',
              fontSize: '1.25rem',
              fontWeight: 900,
              transition: 'all 0.15s ease'
            }}
            title={canStepBackInSpace ? 'חזרה צעד אחד אחורה' : 'חזרה ללוח הראשי'}
          >
            {canStepBackInSpace ? '↩' : '🏠'}
          </button>
          <InstallAppHeaderButton />
          {(isCreatorOfSpace || myRole === 'creator' || myRole === 'admin' || user?.isAdmin) && (
            <button
              type="button"
              onClick={() => setIsAnnouncementEditorOpen(true)}
              style={{
                background: space.settings?.announcementEnabled && space.settings?.announcementText ? '#dbeafe' : 'transparent',
                color: space.settings?.announcementEnabled && space.settings?.announcementText ? '#1d4ed8' : 'var(--text-primary)',
                border: space.settings?.announcementEnabled && space.settings?.announcementText ? '1.5px solid #93c5fd' : '1px solid var(--border-light)',
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                boxShadow: 'var(--shadow-sm)',
                fontSize: '1.15rem',
              }}
              title="הגדרת הודעה מתפרצת במרחב"
            >
              📢
            </button>
          )}
          <div style={{ position: 'relative' }}>
            <button onClick={() => {
              if (myMember && myMember.canEditSettings === false && !user?.isAdmin) {
                alert('אין לך הרשאה לגשת להגדרות במרחב זה.');
              } else {
                handleRestrictedAction(() => { 
                  if (tooltipData?.target === 'settings') dismissTooltip();
                  router.push(`/space/${id}/settings`); 
                })
              }
            }} style={{ background: 'transparent', color: 'var(--text-primary)', border: '1px solid var(--border-light)', width: '40px', height: '40px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: 'var(--shadow-sm)', fontSize: '1.2rem', animation: tooltipData?.target === 'settings' ? 'pulseGlow 2.5s infinite' : 'none' }} title="הגדרות מקומיות">
              ⚙️
            </button>
            {tooltipData?.target === 'settings' && (
              <div style={{ position: 'absolute', top: '100%', right: '0', marginTop: '1rem', background: 'var(--primary)', color: 'white', padding: '0.75rem 1rem', borderRadius: '12px', fontSize: '0.85rem', fontWeight: 'bold', zIndex: 100, animation: 'bounce 2s infinite', width: '250px', boxShadow: '0 4px 12px rgba(99,102,241,0.4)', display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                <div style={{ position: 'absolute', bottom: '100%', right: '15px', borderLeft: '8px solid transparent', borderRight: '8px solid transparent', borderBottom: '8px solid var(--primary)' }}></div>
                <span style={{ flex: 1, whiteSpace: 'normal', lineHeight: '1.4' }}>{tooltipData.text}</span>
                <button onClick={dismissTooltip} style={{ background: 'transparent', border: 'none', color: 'white', cursor: 'pointer', padding: '0', fontSize: '1.2rem', opacity: 0.8, marginTop: '-2px' }} title="הבנתי, אל תציג שוב">×</button>
              </div>
            )}
          </div>
          {spaceFeatures.includes('chat') && (
            <div style={{ position: 'relative' }}>
            <button 
              id="chat-group-btn"
              onClick={() => {
                // If multiple conversations exist in this space (e.g. Group + Partners + Guests), show picker so user sees everyone & chooses who to read!
                if (spaceUnread.conversations.length > 1) {
                  setShowChatPicker((prev) => !prev);
                  return;
                }
                const mySpaceKey = typeof window !== 'undefined' ? (JSON.parse(localStorage.getItem('smartshare_keys') || '{}')[space.id]) : null;
                const isCreator = space.creatorId === user?.id || user?.spaceKeys?.[space.id]?.role === 'creator' || mySpaceKey?.role === 'creator';
                const partnerToken = user?.spaceKeys?.[space.id]?.token || mySpaceKey?.token;
                const myActualId = isCreator ? (space.creatorId || space.createdBy || user?.id) : (partnerToken || user?.id);
                const targetConvoId = firstUnreadConvoId || 'group';
                if (typeof markConversationRead === 'function' && user?.id) {
                  markConversationRead(space.id, targetConvoId, user.id, myActualId);
                }
                openChat(targetConvoId);
              }}
              style={{
                background: '#e0e7ff',
                color: '#4338ca',
                border: '1px solid #c7d2fe',
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                boxShadow: 'var(--shadow-sm)',
                fontSize: '1.2rem',
                flexShrink: 0,
                position: 'relative',
                scrollMarginTop: '100px'
              }}
              title="צ'אט קבוצתי"
            >
              💬
              {unreadChatCount > 0 && (
                <span style={{
                  position: 'absolute', top: '-4px', right: '-4px',
                  background: 'red', color: 'white', fontSize: '0.65rem',
                  fontWeight: 'bold', width: '18px', height: '18px',
                  borderRadius: '50%', display: 'flex', alignItems: 'center',
                  justifyContent: 'center', boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                }}>
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>
            {showChatPicker && (
              <>
                <div
                  onClick={() => setShowChatPicker(false)}
                  style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(15, 23, 42, 0.28)',
                    zIndex: 9998,
                  }}
                />
                <div
                  dir="rtl"
                  style={{
                    position: 'fixed',
                    top: '68px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: 'min(92vw, 360px)',
                    maxHeight: '70dvh',
                    overflowY: 'auto',
                    background: '#ffffff',
                    borderRadius: '18px',
                    border: '1.5px solid #c7d2fe',
                    boxShadow: '0 18px 44px rgba(15, 23, 42, 0.28)',
                    padding: '0.65rem',
                    zIndex: 9999,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem',
                  }}
                >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.15rem 0.3rem 0.35rem', borderBottom: '1px solid #f1f5f9' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a' }}>💬 שיחות במרחב ({spaceUnread.conversations.length})</span>
                  <button type="button" onClick={() => setShowChatPicker(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '0.9rem', color: '#64748b' }}>✕</button>
                </div>
                {spaceUnread.conversations.map((c) => (
                  <button
                    key={c.conversationId}
                    type="button"
                    onClick={() => {
                      const mySpaceKey = typeof window !== 'undefined' ? (JSON.parse(localStorage.getItem('smartshare_keys') || '{}')[space.id]) : null;
                      const isCreator = space.creatorId === user?.id || user?.spaceKeys?.[space.id]?.role === 'creator' || mySpaceKey?.role === 'creator';
                      const partnerToken = user?.spaceKeys?.[space.id]?.token || mySpaceKey?.token;
                      const myActualId = isCreator ? (space.creatorId || space.createdBy || user?.id) : (partnerToken || user?.id);
                      if (typeof markConversationRead === 'function' && user?.id) {
                        markConversationRead(space.id, c.conversationId, user.id, myActualId);
                      }
                      setShowChatPicker(false);
                      openChat(c.conversationId);
                    }}
                    style={{
                      border: c.unreadCount > 0 ? '1.5px solid #fca5a5' : '1px solid #e2e8f0',
                      background: c.unreadCount > 0 ? '#fef2f2' : '#f8fafc',
                      borderRadius: '11px',
                      padding: '0.5rem 0.65rem',
                      textAlign: 'right',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>
                        {c.isGroup ? '👥' : c.isGuest ? '🔗' : '👤'} {c.title}
                      </span>
                      {c.unreadCount > 0 && (
                        <span style={{ background: '#ef4444', color: '#ffffff', fontSize: '0.68rem', fontWeight: 900, padding: '1px 6px', borderRadius: '999px' }}>
                          {c.unreadCount}
                        </span>
                      )}
                    </div>
                    {c.subtitle && (
                      <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>{c.subtitle}</span>
                    )}
                    {c.lastMessageText && (
                      <span style={{ fontSize: '0.73rem', color: '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.lastMessageText}
                      </span>
                    )}
                  </button>
                ))}
                </div>
              </>
            )}
            </div>
          )}
          <div style={{ position: 'relative' }}>
              <button onClick={() => {
                if (myMember && myMember.canAddPlugins === false) {
                  alert('אין לך הרשאה להוסיף או להסיר כלים במרחב זה.');
                } else {
                  handleRestrictedAction(() => {
                    if (tooltipData?.target === 'tools') dismissTooltip();
                    setShowFeatureMenu(true);
                  });
                }
              }} style={{ 
                background: 'var(--primary)', 
                color: 'white', 
                border: 'none', 
                padding: '0.6rem 1.25rem', 
                borderRadius: '50px', 
                fontWeight: 'bold', 
                cursor: 'pointer', 
                boxShadow: 'var(--shadow-sm)',
                animation: tooltipData?.target === 'tools' ? 'pulseGlow 2.5s infinite' : 'none' 
              }}>
                ➕ הוסף כלים
              </button>
              {tooltipData?.target === 'tools' && (
                <div style={{ position: 'absolute', top: '100%', right: '50%', transform: 'translateX(50%)', marginTop: '1rem', background: 'var(--primary)', color: 'white', padding: '0.75rem 1rem', borderRadius: '12px', fontSize: '0.85rem', fontWeight: 'bold', zIndex: 100, animation: 'bounce 2s infinite', width: 'max-content', maxWidth: 'min(280px, calc(100vw - 32px))', boxShadow: '0 4px 12px rgba(99,102,241,0.4)', display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <div style={{ position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)', borderLeft: '8px solid transparent', borderRight: '8px solid transparent', borderBottom: '8px solid var(--primary)' }}></div>
                  <span style={{ flex: 1, whiteSpace: 'normal', lineHeight: '1.4' }}>{tooltipData.text}</span>
                  <button onClick={dismissTooltip} style={{ background: 'transparent', border: 'none', color: 'white', cursor: 'pointer', padding: '0 0.2rem', fontSize: '1.2rem', opacity: 0.8, marginTop: '-2px' }} title="הבנתי, אל תציג שוב">×</button>
                </div>
              )}
            </div>
          </div>
        </div>

        <style>{`
          @keyframes pulseGlow {
            0% { box-shadow: 0 0 0 0 rgba(99, 102, 241, 0.7); }
            70% { box-shadow: 0 0 0 20px rgba(99, 102, 241, 0); }
            100% { box-shadow: 0 0 0 0 rgba(99, 102, 241, 0); }
          }
        `}</style>

      {/* Space Breaking Announcement Banner (Global Engine - Full-Width Marquee Wheel at Top) */}
      <SpaceAnnouncementBanner
        spaceId={id}
        externalOpenEditor={isAnnouncementEditorOpen}
        onCloseExternalEditor={() => setIsAnnouncementEditorOpen(false)}
        onSavedToast={(msg) => showToast(msg)}
      />

      {/* Project Title Row (Hidden when viewing dedicated Sharing Wall OR Flagship Template Shell to avoid duplicate headers!) */}
      {!(hasFileShare && (hasFinance || hasVault) && financeTab === 'fileshare') && !isCustomShellSpace && (
        <header style={{ marginBottom: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.65rem', width: '100%', minWidth: 0 }}>
          <div 
             onClick={() => {
                if (!isRestricted) {
                  const newIcon = window.prompt('הזן אימוג׳י חדש:', space.icon);
                  if (newIcon) updateSpaceIcon(id, newIcon);
                }
             }}
             title={!isRestricted ? "לחץ להחלפת אימוג׳י" : ""}
             style={{ 
              width: '44px', height: '44px', borderRadius: '12px', background: 'var(--bg-card)', 
              boxShadow: 'var(--shadow-sm)', border: '1px solid var(--border-light)', 
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              cursor: !isRestricted ? 'pointer' : 'default', fontSize: '1.5rem'
            }}>
              {space.logoUrl ? <img src={space.logoUrl} alt="Logo" style={{width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover'}} /> : (space.icon || space.title.charAt(0))}
          </div>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', flex: 1, minWidth: 0 }}>
            {/* Line 1: Full Space Title + Edit Pencil (Full Width - Never Clipped) */}
            <h1 
              onClick={() => {
                if (!isRestricted) {
                  setEditTitleValue(space.title);
                  setEditingSpaceId(id);
                }
              }}
              title={!isRestricted ? "לחץ לעריכת שם המרחב" : ""}
              style={{ 
                margin: 0, 
                fontSize: '1.22rem', 
                fontWeight: '800', 
                color: 'var(--text-primary)', 
                letterSpacing: '-0.01em', 
                lineHeight: 1.2,
                cursor: !isRestricted ? 'pointer' : 'default', 
                display: 'inline-flex', 
                alignItems: 'center', 
                gap: '0.35rem',
                minWidth: 0,
                width: '100%'
              }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{space.title}</span>
              {!isRestricted && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.4, flexShrink: 0 }}><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>}
            </h1>

            {/* Line 2: Date + VersionBadge on the right, Sharing Wall button on the left */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', width: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.76rem', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  ({(space as any).createdAt ? new Date((space as any).createdAt).toLocaleDateString('he-IL') : new Date(space.id && !isNaN(Number(space.id)) ? Number(space.id) : Date.now()).toLocaleDateString('he-IL')})
                </span>
                <VersionBadge style={{ fontSize: '0.54rem', padding: '1px 4px', borderRadius: '5px' }} />
              </div>

              {hasIncome && (hasFinance || hasVault || hasFileShare || hasSmartCalendar) && (
                <button
                  type="button"
                  onClick={() =>
                    setFinanceTab(
                      financeTab === 'income'
                        ? (hasFinance ? 'summary' : hasVault ? 'shelves' : hasFileShare ? 'fileshare' : 'smart_calendar')
                        : 'income'
                    )
                  }
                  style={{
                    background: financeTab === 'income' ? 'linear-gradient(135deg, #059669, #047857)' : '#ffffff',
                    color: financeTab === 'income' ? '#ffffff' : '#065f46',
                    border: financeTab === 'income' ? '1.5px solid #047857' : '1px solid #a7f3d0',
                    padding: '0.32rem 0.78rem',
                    borderRadius: '10px',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.32rem',
                    boxShadow: financeTab === 'income' ? '0 3px 10px rgba(5,150,105,0.28)' : 'var(--shadow-sm)',
                    transition: 'all 0.15s ease',
                    flexShrink: 0,
                  }}
                  title={financeTab === 'income' ? 'חזור לדף הראשי של המרחב' : 'פתח את מנוע ההכנסות העצמאי'}
                >
                  <span>{financeTab === 'income' ? '🏠' : '💵'}</span>
                  <span>{financeTab === 'income' ? 'דף ראשי' : 'הכנסות'}</span>
                </button>
              )}

              {hasSmartCalendar && (hasFinance || hasVault || hasFileShare || hasIncome) && (
                <button
                  type="button"
                  onClick={() => setFinanceTab(financeTab === 'smart_calendar' ? (hasFinance ? 'summary' : hasVault ? 'shelves' : 'fileshare') : 'smart_calendar')}
                  style={{
                    background: financeTab === 'smart_calendar' ? 'linear-gradient(135deg, #4f46e5, #2563eb)' : '#ffffff',
                    color: financeTab === 'smart_calendar' ? '#ffffff' : '#334155',
                    border: financeTab === 'smart_calendar' ? '1.5px solid #4338ca' : '1px solid #cbd5e1',
                    padding: '0.32rem 0.78rem',
                    borderRadius: '10px',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.32rem',
                    boxShadow: financeTab === 'smart_calendar' ? '0 3px 10px rgba(79,70,229,0.28)' : 'var(--shadow-sm)',
                    transition: 'all 0.15s ease',
                    flexShrink: 0
                  }}
                  title={financeTab === 'smart_calendar' ? 'חזור לדף הראשי של המרחב' : 'פתח את לוח השנה החכם'}
                >
                  <span>{financeTab === 'smart_calendar' ? '🏠' : '📅'}</span>
                  <span>{financeTab === 'smart_calendar' ? 'דף ראשי' : 'לוח שנה'}</span>
                </button>
              )}

              {hasFileShare && (hasFinance || hasVault) && (
                <button
                  type="button"
                  onClick={() => setFinanceTab('fileshare')}
                  style={{
                    background: '#ffffff',
                    color: '#334155',
                    border: '1px solid #cbd5e1',
                    padding: '0.28rem 0.7rem',
                    borderRadius: '10px',
                    fontWeight: 700,
                    fontSize: '0.76rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    boxShadow: 'var(--shadow-sm)',
                    transition: 'all 0.15s ease',
                    flexShrink: 0
                  }}
                  title="פתח את קיר השיתוף המרוכז של המרחב"
                >
                  <span>📤</span>
                  <span>קיר שיתוף</span>
                  {(() => {
                    const { myFilesCount, incomingSubmissionsCount } = getSharingWallCounts(space.fileShareItems, {
                      spaceId: space.id,
                      documents: space.documents,
                      documentFolders: space.documentFolders,
                      shelves: space.shelves,
                    });
                    if (myFilesCount <= 0 && incomingSubmissionsCount <= 0) return null;
                    return (
                      <>
                        {myFilesCount > 0 && (
                          <span
                            title={`${myFilesCount} קבצים בקיר השיתוף`}
                            style={{
                              background: '#eff6ff',
                              color: '#2563eb',
                              border: '1px solid #bfdbfe',
                              padding: '0 5px',
                              borderRadius: '6px',
                              fontSize: '0.68rem',
                              fontWeight: 800
                            }}
                          >
                            {myFilesCount}
                          </span>
                        )}
                        {incomingSubmissionsCount > 0 && (
                          <span
                            title={`${incomingSubmissionsCount} הצעות והגשות שהתקבלו`}
                            style={{
                              background: '#fef2f2',
                              color: '#dc2626',
                              border: '1px solid #fecaca',
                              padding: '0 5px',
                              borderRadius: '6px',
                              fontSize: '0.66rem',
                              fontWeight: 800
                            }}
                          >
                            📥 {incomingSubmissionsCount}
                          </span>
                        )}
                      </>
                    );
                  })()}
                </button>
              )}
            </div>
          </div>
        </header>
      )}
      
      {/* Hidden file input for cover upload in case we need it elsewhere later */}
      <input type="file" accept="image/*" ref={fileInputRef} onChange={handleCoverUpload} style={{ display: 'none' }} />

      {/* Feature Menu Modal (Bottom Sheet) */}
      {showFeatureMenu && (
        <>
          <div className="bottom-sheet-overlay" onClick={() => setShowFeatureMenu(false)}></div>
          <div className="bottom-sheet" style={{ zIndex: 1001, padding: '2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.5rem' }}>➕ כלים ותוספות</h3>
              <button onClick={() => setShowFeatureMenu(false)} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: 'var(--text-secondary)' }}>✕</button>
            </div>
            
              {unusedFeatures.length === 0 ? (
                <p style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>כל הפיצ'רים כבר פעילים במרחב זה!</p>
              ) : (
                <>
                  {/* Recommended Features */}
                  {unusedFeatures.filter(f => {
                    const recommendedByActive = spaceFeatures.some(activeFid => getFeatureById(activeFid)?.recommends?.includes(f.id));
                    return recommendedByActive;
                  }).length > 0 && (
                    <div style={{ marginBottom: '2rem' }}>
                      <h4 style={{ margin: '0 0 1rem 0', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span>💡</span> כלים נוספים שיכולים לייעל לך את העבודה:
                      </h4>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '1rem' }}>
                        {unusedFeatures.filter(f => spaceFeatures.some(activeFid => getFeatureById(activeFid)?.recommends?.includes(f.id))).map(mod => (
                          <div key={mod.id} onClick={() => handleAddFeature(mod.id, mod.name)} style={{ border: '2px dashed var(--primary)', borderRadius: '16px', padding: '1.25rem', cursor: 'pointer', display: 'flex', gap: '1rem', alignItems: 'center', background: 'rgba(99, 102, 241, 0.05)', transition: 'transform 0.2s', boxShadow: 'var(--shadow-sm)' }}>
                            <div style={{ fontSize: '2rem', flexShrink: 0 }}>{mod.icon}</div>
                            <div>
                              <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                  {mod.name}
                                  {mod.inDevelopment && (
                                    <span style={{ fontSize: '0.65rem', background: '#fef9c3', color: '#854d0e', padding: '0.1rem 0.4rem', borderRadius: '4px', fontWeight: 'bold' }}>בפיתוח</span>
                                  )}
                                </h4>
                              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{mod.desc}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Other Features */}
                  <div>
                    {unusedFeatures.filter(f => !spaceFeatures.some(activeFid => getFeatureById(activeFid)?.recommends?.includes(f.id))).length > 0 && (
                      <h4 style={{ margin: '0 0 1rem 0', color: 'var(--text-secondary)' }}>כל הכלים:</h4>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '1rem' }}>
                      {unusedFeatures.filter(f => !spaceFeatures.some(activeFid => getFeatureById(activeFid)?.recommends?.includes(f.id))).map(mod => (
                        <div key={mod.id} onClick={() => handleAddFeature(mod.id, mod.name)} style={{ border: '1px solid var(--border-light)', borderRadius: '16px', padding: '1.25rem', cursor: 'pointer', display: 'flex', gap: '1rem', alignItems: 'center', background: 'var(--bg-main)', transition: 'transform 0.2s' }}>
                          <div style={{ fontSize: '2rem', flexShrink: 0 }}>{mod.icon}</div>
                          <div>
                            <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                  {mod.name}
                                  {mod.inDevelopment && (
                                    <span style={{ fontSize: '0.65rem', background: '#fef9c3', color: '#854d0e', padding: '0.1rem 0.4rem', borderRadius: '4px', fontWeight: 'bold' }}>בפיתוח</span>
                                  )}
                                </h4>
                            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{mod.desc}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
          </div>
        </>
      )}

      {/* The Unified Wall (Single Column Centered — compact Apple spacing, zero dead white gaps!) */}
      <div style={{ maxWidth: '800px', margin: '0 auto', paddingTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
        <WelcomeGate spaceId={id} inviteToken={new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '').get('invite')} />
        
        {/* Dynamic Alerts Carousel */}
        <div className="hide-scrollbars" style={{ 
          display: 'flex', 
          flexDirection: 'column', 
          gap: '0.65rem',
        }}>
          <PushNotificationReminder userId={user?.id} />
          <PendingInvoicesBanner 
            space={space} 
            onScrollToFinance={() => {
              financeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              financeRef.current?.setFilter('pending_me');
            }} 
          />
        </div>
        
        {/* Gamification / Wall of Fame */}
        <TopGuestsWidget space={space} />

        {/* Standalone Scanner Info Banner (Only when truly standalone without vault, fileshare, or finance) */}
        {hasScanner && !hasVault && !hasFinance && !hasFileShare && !isScannerBannerDismissed && (
          <div style={{
            position: 'relative',
            background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.08) 0%, rgba(168, 85, 247, 0.08) 100%)',
            border: '1.5px dashed var(--primary)',
            borderRadius: '20px',
            padding: '1.75rem',
            textAlign: 'center',
            boxShadow: 'var(--shadow-sm)',
            marginBottom: '1rem'
          }}>
            <button 
              onClick={() => setIsScannerBannerDismissed(true)} 
              style={{ position: 'absolute', top: '12px', left: '12px', background: 'transparent', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: 'var(--text-secondary)', padding: '4px' }}
              title="סגור הודעה זו"
            >
              ✕
            </button>
            <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>📷</div>
            <h3 style={{ margin: '0 0 0.5rem 0', color: 'var(--text-primary)', fontSize: '1.25rem', fontWeight: '800' }}>
              מרחב סריקה מהירה (עצמאי)
            </h3>
            <p style={{ margin: '0 0 1.25rem 0', color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: '1.5', maxWidth: '480px', marginInline: 'auto' }}>
              מרחב זה מוגדר לסריקה, עריכה, שיתוף ישיר או שמירה למכשיר ללא אחסון בענן. אם ברצונך לתייק, לשמור קבצים באפליקציה ולנהל תיקיות — מומלץ להוסיף את תוסף האחסון (מחסן מסמכים).
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                onClick={() => { setScannerMode('camera'); setScannerCategory('document'); setIsScannerOpen(true); }}
                style={{
                  background: 'var(--primary)',
                  color: 'white',
                  border: 'none',
                  borderRadius: '50px',
                  padding: '0.6rem 1.5rem',
                  fontSize: '0.95rem',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  boxShadow: 'var(--shadow-md)'
                }}
              >
                <span>📷</span> פתח סורק עכשיו
              </button>
              <button
                onClick={() => toggleFeature(id, 'vault', user?.id || 'me')}
                style={{
                  background: 'var(--bg-main)',
                  color: 'var(--primary)',
                  border: '1.5px solid var(--primary)',
                  borderRadius: '50px',
                  padding: '0.6rem 1.4rem',
                  fontSize: '0.95rem',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <span>📁</span> הוסף מחסן מסמכים לשמירה
              </button>
              <button
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    localStorage.setItem('hide_scanner_banner_' + id, '1');
                  }
                  setIsScannerBannerDismissed(true);
                }}
                style={{
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border-light)',
                  borderRadius: '50px',
                  padding: '0.6rem 1.2rem',
                  fontSize: '0.85rem',
                  cursor: 'pointer'
                }}
              >
                הבנתי, אל תציג שוב
              </button>
            </div>
          </div>
        )}


        {/* Active Widgets */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          
          {/* Missing Dependencies Banner */}
          {Array.from(missingDependenciesMap.entries()).map(([fId, missingIds]) => {
             const feature = getFeatureById(fId);
             const missingFeatures = missingIds.map(mId => getFeatureById(mId));
             return (
               <div key={`missing-deps-${fId}`} style={{ background: 'rgba(239, 68, 68, 0.05)', border: '2px dashed var(--danger)', padding: '1.5rem', borderRadius: '16px', textAlign: 'center', boxShadow: 'var(--shadow-sm)' }}>
                 <h3 style={{ margin: '0 0 1rem 0', color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                   <span>⚠️</span> {feature?.name} ממתין להשלמת התקנה
                 </h3>
                 <p style={{ margin: '0 0 1.5rem 0', color: 'var(--text-secondary)' }}>כדי שהכלי יוכל לפעול כראוי, המערכת דורשת את הכלים הבאים. לחיצה תתקין אותם מיד:</p>
                 <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                   {missingFeatures.map(m => (
                     <button key={m?.id} onClick={() => toggleFeature(id, m?.id as FeatureId, user?.id || 'me')} style={{ background: 'var(--bg-main)', border: '1px solid var(--danger)', color: 'var(--danger)', padding: '0.5rem 1.5rem', borderRadius: '50px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 'bold', transition: 'all 0.2s', boxShadow: 'var(--shadow-sm)' }}>
                       <span style={{ fontSize: '1.2rem' }}>{m?.icon}</span> התקן את {m?.name}
                     </button>
                   ))}
                   <button onClick={() => toggleFeature(id, feature?.id as FeatureId, user?.id || 'me')} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', textDecoration: 'underline', padding: '0.5rem' }}>
                     או לחץ כאן כדי לבטל את בחירת {feature?.name}
                   </button>
                 </div>
               </div>
             );
          })}

          {/* Flagship Co-Parenting Sanctuary Shell (strictly for `coparenting` template spaces) */}
          {isCoParentingSpace && (
            <CoParentingHub
              space={space}
              activePartnersCount={activePartnersCount}
              activeTab={financeTab}
              onSelectTab={(tab) => setFinanceTab(tab as any)}
              onOpenPartnersModal={() => handleRestrictedAction(() => setShowPartnersModal(true))}
              onOpenChat={() => setActiveChatId('group')}
              onGoHome={handleSpaceStepBack}
            />
          )}

          {/* Flagship Rental & Properties Shell (strictly for `rental` template spaces) */}
          {isRentalSpace && (
            <RentalHub
              space={space}
              activePartnersCount={activePartnersCount}
              activeTab={financeTab}
              onSelectTab={(tab) => setFinanceTab(tab as any)}
              onOpenPartnersModal={() => handleRestrictedAction(() => setShowPartnersModal(true))}
              onOpenChat={() => setActiveChatId('group')}
              onOpenToolsMenu={() => handleRestrictedAction(() => setShowFeatureMenu(true))}
              onGoHome={handleSpaceStepBack}
            />
          )}

          {/* Flagship Finance & Settlements Shell (Template #4 — strictly for `finance` template spaces) */}
          {isFinanceSpace && (
            <FinanceHub
              space={space}
              activeTab={financeTab}
              onSelectTab={(tab) => setFinanceTab(tab as any)}
              onOpenPartnersModal={() => handleRestrictedAction(() => setShowPartnersModal(true))}
              onOpenChat={() => setActiveChatId('group')}
              onOpenToolsMenu={() => handleRestrictedAction(() => setShowFeatureMenu(true))}
              onGoHome={handleSpaceStepBack}
            />
          )}

          {/* Finance is always at the top if active (hidden when on Vault, Sharing Wall, SmartCalendar, Income, or Flagship Home screens) */}
          <div style={{ display: hasFinance && financeTab !== 'documents' && financeTab !== 'shelves' && financeTab !== 'fileshare' && financeTab !== 'smart_calendar' && financeTab !== 'income' && (financeTab as string) !== 'coparent_home' && (financeTab as string) !== 'rental_home' ? 'block' : 'none' }}>
            {hasFinance && <FinanceWidget ref={financeRef} space={space} activePartnersCount={activePartnersCount} isAddingExpense={isAddingExpense} setIsAddingExpense={setIsAddingExpense} onRestrictedAction={handleRestrictedAction} onOpenPartnersModal={() => setShowPartnersModal(true)} onOpenInvitePartner={() => setShowInviteModal(true)} onOpenScanner={() => handleRestrictedAction(() => { setScannerMode('camera'); setScannerCategory('receipt'); setIsScannerOpen(true); })} activeTab={financeTab as any} setActiveTab={setFinanceTab as any} />}
          </div>
          <div style={{ display: hasVault && financeTab !== 'fileshare' && financeTab !== 'smart_calendar' && financeTab !== 'income' && (financeTab as string) !== 'coparent_home' && (financeTab as string) !== 'rental_home' && (!hasFinance || financeTab === 'documents' || financeTab === 'shelves') ? 'block' : 'none' }}>
            {hasVault && <DocumentsWidget ref={documentsRef} space={space} activePartnersCount={activePartnersCount} />}
          </div>

          {/* Dedicated Sharing Wall Screen (shown either when space is FileShare-only, or when user clicked 'קיר שיתוף') */}
          {hasFileShare && (financeTab === 'fileshare' || (!hasFinance && !hasVault && financeTab !== 'smart_calendar' && financeTab !== 'income')) && (
            <FileShareWidget
              space={space}
              hasPartners={hasPartners}
              hasScanner={hasScanner}
              activePartnersCount={activePartnersCount}
              onOpenScanner={() => handleRestrictedAction(() => { setScannerMode('camera'); setScannerCategory('document'); setIsScannerOpen(true); })}
              onBackToSpace={hasFinance || hasVault ? () => setFinanceTab(hasFinance ? 'summary' : 'shelves') : undefined}
              onOpenPartners={() => handleRestrictedAction(() => setShowPartnersModal(true))}
            />
          )}

          {/* Standalone SmartCalendar Add-on */}
          {hasSmartCalendar && (financeTab === 'smart_calendar' || (!hasFinance && !hasVault && !hasFileShare && financeTab !== 'income')) && (
            <SmartCalendarWidget
              space={space}
              allCalendarSpaces={(spaces || []).filter((sp: any) => !sp.deletedAt && Array.isArray(sp.features) && sp.features.includes('smart_calendar'))}
              onOpenFinanceTab={hasFinance ? () => setFinanceTab('summary') : undefined}
            />
          )}

          {/* Standalone Decoupled Income Engine (ADR-021 — 0% dependency on Finance!) */}
          {hasIncome && (financeTab === 'income' || (!hasFinance && !hasVault && !hasFileShare && !hasSmartCalendar)) && (
            <IncomeWidget space={space} hasFinanceModule={hasFinance} />
          )}

          {/* Other features */}
          {hasBookingTool && <BookingStudioHub space={space} onGoHome={handleSpaceStepBack} />}
          {hasClientsCrm && !hasBookingTool && <SpaceClientCrmWidget space={space} />}
          {hasGallery && <GalleryWidget space={space} isGuestMode={isRestricted} />}
          {hasGuestbook && <AlbumWidget space={space} isGuestMode={isRestricted} />}
          
          {genericFeatures.map(f => (
            <GenericWidget 
              key={f.id} 
              spaceId={id} 
              feature={f}
            />
          ))}
          
          {spaceFeatures.length === 0 && (
            <EmptyStateCarousel />
          )}
        </div>
      </div>
      

      {/* Context-Only Co-Parenting Action Pill (replaces generic FloatingActionBar so there are ZERO duplicate nav tabs!) */}
      {isCoParentingSpace && !isRestricted && (
        <CoParentingActionDock
          activeTab={financeTab}
          onAddExpense={() => handleRestrictedAction(() => setIsAddingExpense(true))}
          onOpenScanner={(mode = 'camera', category = 'document') =>
            handleRestrictedAction(() => {
              setScannerMode(mode);
              setScannerCategory(category);
              setIsScannerOpen(true);
            })
          }
          onAddShelf={() =>
            handleRestrictedAction(() => {
              window.dispatchEvent(new CustomEvent('smartshare:vault_smart_add_folder'));
            })
          }
        />
      )}

      {/* Floating Scanner & AppShare & Generic Setup Button (standard spaces only) */}
      {/* Context-Only Rental Action Pill (replaces generic FloatingActionBar so there are ZERO duplicate nav tabs!) */}
      {isRentalSpace && !isRestricted && (
        <RentalActionDock
          activeTab={financeTab}
          isLandlord={(space as any)?.settings?.rentalRole !== 'tenant'}
          onAddExpense={() => handleRestrictedAction(() => setIsAddingExpense(true))}
          onOpenScanner={(mode = 'camera', category = 'document') =>
            handleRestrictedAction(() => {
              setScannerMode(mode);
              setScannerCategory(category);
              setIsScannerOpen(true);
            })
          }
          onAddShelf={() =>
            handleRestrictedAction(() => {
              window.dispatchEvent(new CustomEvent('smartshare:vault_smart_add_folder'));
            })
          }
        />
      )}

      {/* Context-Only Finance & Settlements Action Pill (Template #4 — ZERO duplicate nav tabs!) */}
      {isFinanceSpace && !isRestricted && (
        <FinanceActionDock
          activeTab={financeTab}
          hasScanner={hasScanner}
          onAddExpense={() => handleRestrictedAction(() => setIsAddingExpense(true))}
          onOpenScanner={(mode = 'camera', category = 'receipt') =>
            handleRestrictedAction(() => {
              setScannerMode(mode);
              setScannerCategory(category);
              setIsScannerOpen(true);
            })
          }
          onAddShelf={() =>
            handleRestrictedAction(() => {
              window.dispatchEvent(new CustomEvent('smartshare:vault_smart_add_folder'));
            })
          }
        />
      )}

      {/* Hide generic FloatingActionBar inside Flagship Co-Parenting, Rental & Finance shells (they use their own context-only ActionDock) */}
      {spaceFeatures.length > 0 && !isRestricted && !isCustomShellSpace && (
        <>
          <FloatingActionBar 
            hasFinance={hasFinance}
            hasScanner={hasScanner}
            hasVault={hasVault}
            hasFileShare={hasFileShare}
            showVaultTimeline={!!space.settings?.showVaultTimeline}
            hasPartners={hasPartners}
            hasActivePartners={hasActivePartners}
            partnersCount={activePartnersCount}
            isAddingExpense={isAddingExpense}
            isScannerOpen={isScannerOpen}
            activeTab={financeTab as any}
            setActiveTab={setFinanceTab}
            onAddExpense={() => handleRestrictedAction(() => setIsAddingExpense(true))}
            onOpenScanner={(mode = 'camera', category = 'receipt') => handleRestrictedAction(() => { setScannerMode(mode); setScannerCategory(category); setIsScannerOpen(true); })}
            onOpenPartners={() => handleRestrictedAction(() => setShowPartnersModal(true))}
            hasChat={spaceFeatures.includes('chat')}
            onOpenGroupChat={() => handleRestrictedAction(() => {
              const mySpaceKey = typeof window !== 'undefined' ? (JSON.parse(localStorage.getItem('smartshare_keys') || '{}')[space.id]) : null;
              const isCreator = space.creatorId === user?.id || user?.spaceKeys?.[space.id]?.role === 'creator' || mySpaceKey?.role === 'creator';
              const partnerToken = user?.spaceKeys?.[space.id]?.token || mySpaceKey?.token;
              const myActualId = isCreator ? (space.creatorId || space.createdBy || user?.id) : (partnerToken || user?.id);
              if (typeof markConversationRead === 'function' && user?.id) {
                markConversationRead(space.id, 'group', user.id, myActualId);
              }
              openChat('group');
            })}
            onOpenInvite={() => handleRestrictedAction(() => setShowInviteModal(true))}
            onFileUpload={(file) => handleRestrictedAction(() => handleFileUpload(file))}
          />
        </>
      )}
      
      {isScannerOpen && (
        <ScannerModal 
            onClose={() => { setIsScannerOpen(false); setPendingEventScan(null); setEditingDocumentInfo(null); }}
            hasVault={hasVault}
            hasFinance={hasFinance}
            standalone={!hasVault && !hasFinance}
            maxBytes={DOCUMENT_MAX_BYTES}
            defaultMode={scannerMode}
            defaultCategory={scannerCategory}
            initialPages={editingDocumentInfo?.pages}
            editingDocId={editingDocumentInfo?.docId}
            editingDocTitle={editingDocumentInfo?.title}
            isMultiDocMerge={Boolean(editingDocumentInfo?.sourceDocIds && editingDocumentInfo.sourceDocIds.length > 1)}
            initialStep={editingDocumentInfo?.initialStep}
            onComplete={async (url, _, allPages, routingType, initialFileName) => { 
                setIsScannerOpen(false); 
                if (editingDocumentInfo) {
                  const currentEditing = editingDocumentInfo;
                  setEditingDocumentInfo(null);
                  let updatedPages = allPages && allPages.length > 0 ? allPages : [url];
                  const isMerge = Array.isArray(currentEditing.sourceDocIds) && currentEditing.sourceDocIds.length > 1;

                  let totalWebpBytes = 0;
                  for (const pageUrl of updatedPages) {
                    if (pageUrl.startsWith('data:')) {
                      totalWebpBytes += Math.round((pageUrl.length * 3) / 4);
                    }
                  }

                  // Upload any raw data: URLs to storage first so Firestore 1MB document limit is never exceeded
                  try {
                    updatedPages = await Promise.all(
                      updatedPages.map(async (pageUrl, idx) => {
                        if (pageUrl.startsWith('data:')) {
                          const ext = pageUrl.startsWith('data:application/pdf') ? 'pdf' : (pageUrl.startsWith('data:image/webp') ? 'webp' : 'jpg');
                          const path = `documents/${space.id}/page_${Date.now()}_${idx}_${Math.random().toString(36).substring(7)}.${ext}`;
                          return await uploadImageToStorage(pageUrl, path, undefined, `עמוד ${idx + 1}`);
                        }
                        return pageUrl;
                      })
                    );
                  } catch (uploadErr) {
                    console.error('Failed to upload pages to storage during document save/merge:', uploadErr);
                  }

                  // If some pages were existing HTTP URLs, estimate or measure total size so old 3.7MB PDF size is replaced
                  if (totalWebpBytes === 0 && updatedPages.length > 0) {
                    try {
                      const sizes = await Promise.all(
                        updatedPages.map(u => fetch(u).then(r => r.blob()).then(b => b.size).catch(() => 0))
                      );
                      totalWebpBytes = sizes.reduce((a, b) => a + b, 0);
                    } catch (_) {}
                  }

                  const primaryUpdates: any = {
                    pages: updatedPages,
                    url: updatedPages[0],
                    thumbnailUrl: updatedPages[0],
                    rawPdfUrl: '',
                    type: 'document',
                    ...(totalWebpBytes > 0 ? { fileSize: totalWebpBytes } : {}),
                    ...(isMerge ? { title: `מסמך מאוחד (${updatedPages.length} עמודים)` } : {})
                  };

                  if (currentEditing.itemType === 'fileshare') {
                    // Update FileShare item(s) in Firestore space.fileShareItems
                    const existingItems = Array.isArray(space.fileShareItems) ? space.fileShareItems : [];
                    const secSet = isMerge ? new Set(currentEditing.sourceDocIds!.filter(id => id !== currentEditing.docId)) : new Set<string>();
                    const updatedItems = existingItems.map((it: any) => {
                      if (it.id === currentEditing.docId) {
                        const cleanBaseName = (it.name || 'מסמך').replace(/\.(pdf|webp|jpg|jpeg|png)$/i, '');
                        return {
                          ...it,
                          pages: updatedPages,
                          url: updatedPages[0],
                          thumbnailUrl: updatedPages[0],
                          fileType: 'image',
                          ...(totalWebpBytes > 0 ? { size: totalWebpBytes } : {}),
                          name: isMerge ? `מסמך מאוחד (${updatedPages.length} עמודים).webp` : `${cleanBaseName}.webp`
                        };
                      }
                      if (secSet.has(it.id)) {
                        return { ...it, deletedAt: new Date().toISOString() };
                      }
                      return it;
                    });
                    try {
                      const spaceDocRef = doc(db, 'spaces', space.id);
                      await updateDoc(spaceDocRef, { fileShareItems: updatedItems });
                    } catch (e) {
                      console.error('Failed to update fileshare items after scanner edit/merge:', e);
                    }
                  } else if (isMerge && mergeDocuments) {
                    const secondaryIds = currentEditing.sourceDocIds!.filter(id => id !== currentEditing.docId);
                    mergeDocuments(space.id, currentEditing.docId, primaryUpdates, secondaryIds);
                  } else if (updateDocument) {
                    updateDocument(space.id, currentEditing.docId, primaryUpdates);
                  }

                  setToastMessage(isMerge 
                    ? `האיחוד הושלם בהצלחה! נוצרה מגילה בת ${updatedPages.length} עמודים.` 
                    : `המסמך עודכן בהצלחה! מכיל כעת ${updatedPages.length} עמודים.`);
                  setTimeout(() => setToastMessage(null), 3500);
                  return;
                }
                if (!hasVault && !hasFinance) return; // Standalone handled inside ScannerModal
                const targetEventInfo = pendingEventScan;
                setPendingEventScan(null);
                const targetEventId = targetEventInfo?.eventId;
                const targetShelfId = targetEventInfo?.shelfId;
                const targetFolderId = targetEventInfo?.folderId;

                if (financeTab === 'fileshare' || (!hasFinance && !hasVault && hasFileShare)) {
                    window.dispatchEvent(new CustomEvent('smartshare:fileshare_save_scan', {
                      detail: { url, allPages, routingType }
                    }));
                    return;
                }

                if (routingType === 'receipt_batch' && allPages && allPages.length > 1) {
                    financeRef.current?.processBatch(allPages);
                } else if (financeTab === 'inbox') {
                    // When on invoice inbox tab: save directly to inbox WITHOUT running OCR or opening expense form
                    if (addInboxItems) {
                      addInboxItems(space.id, [{
                        imageUrl: url,
                        pages: allPages && allPages.length > 1 ? allPages : undefined,
                        status: 'ready',
                        uploadedBy: user?.id || 'unknown'
                      }]);
                    }
                } else if (routingType === 'receipt' || !routingType) {
                    financeRef.current?.processScan(url, allPages); 
                } else if (routingType === 'document' || routingType === 'image') {
                    setFinanceTab('documents');
                    const previewDocUrl = (allPages && allPages.length > 0) ? allPages[0] : url;
                    if (targetEventId) {
                      window.dispatchEvent(new CustomEvent('smartshare:doc_upload_started', { 
                        detail: { 
                          eventId: targetEventId, 
                          shelfId: targetShelfId, 
                          previewUrl: previewDocUrl 
                        } 
                      }));
                    }
                    documentsRef.current?.addDocument(url, routingType, allPages, targetEventId || undefined, targetShelfId, false, targetFolderId, initialFileName).then(docId => {
                      if (!targetEventId || !docId) {
                        window.dispatchEvent(new CustomEvent('smartshare:doc_upload_finished'));
                        return;
                      }
                      if (targetEventId === '__new_station__') {
                        // Station not created yet: hand the doc to the open "add station" form
                        window.dispatchEvent(new CustomEvent('smartshare:doc_saved_for_new_station', { 
                          detail: { 
                            docId, 
                            shelfId: targetShelfId, 
                            previewUrl: previewDocUrl 
                          } 
                        }));
                        return;
                      }
                      window.dispatchEvent(new CustomEvent('smartshare:doc_saved_for_edit_station', { 
                        detail: { 
                          docId, 
                          eventId: targetEventId, 
                          shelfId: targetShelfId, 
                          previewUrl: previewDocUrl 
                        } 
                      }));
                    }).catch(err => {
                      console.error('Failed to add document to shelf/station', err);
                      window.dispatchEvent(new CustomEvent('smartshare:doc_upload_finished'));
                    });
                }
            }}
          />
      )}

      {/* Unified Partners Management Modal (v5.0) */}
      {showPartnersModal && (
        <div onClick={() => setShowPartnersModal(false)} style={{ position: 'fixed', inset: 0, zIndex: 100002, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', background: 'rgba(15, 23, 42, 0.62)', padding: '1rem', backdropFilter: 'blur(6px)' }}>
           <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-main, #ffffff)', borderRadius: '24px', padding: '1.25rem 1.25rem 1.4rem', width: '100%', maxWidth: '480px', maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 24px 48px rgba(15, 23, 42, 0.28)' }}>
              <PartnersDirectoryWidget space={space} onClose={() => setShowPartnersModal(false)} />
           </div>
        </div>
      )}

      {/* Invite Modal */}
      {showInviteModal && (
        <PartnersInviteModal space={space} onClose={() => setShowInviteModal(false)} />
      )}

      {/* Restricted Action Modal */}
      {showRestrictedActionModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15,23,42,0.95)', backdropFilter: 'blur(8px)', padding: '1rem' }}>
          <div style={{ background: 'white', width: '100%', maxWidth: '500px', borderRadius: '24px', padding: '1.5rem 1rem', textAlign: 'center', animation: 'scaleIn 0.3s ease-out', position: 'relative', display: 'flex', flexDirection: 'column', gap: '1rem', maxHeight: '95vh', overflowY: 'auto' }}>
            <div style={{ fontSize: '2.5rem', margin: '0 auto', background: '#fef2f2', width: '60px', height: '60px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ef4444' }}>🔒</div>
            
            <div>
              <h3 style={{ margin: '0 0 0.5rem 0', color: '#0f172a', fontSize: '1.5rem', fontWeight: 'bold' }}>פעולה חסומה</h3>
              <p style={{ color: '#475569', margin: 0, lineHeight: 1.6, fontSize: '1.05rem' }}>
                אינך יכול לגשת לאזור זה כרגע. כדי לבצע פעולות, לערוך הגדרות או להוסיף נתונים, עליך <strong>לאשר את הצטרפותך כשותף</strong> במסך הראשי.
              </p>
            </div>

            <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '12px', border: '1px solid #e2e8f0', textAlign: 'right' }}>
              <h4 style={{ margin: '0 0 0.5rem 0', color: '#334155', fontSize: '1rem' }}>מה עליי לעשות עכשיו?</h4>
              <ol style={{ margin: 0, paddingRight: '1.2rem', color: '#475569', lineHeight: 1.6, fontSize: '0.95rem' }}>
                <li>חזור למסך הראשי (בעזרת הכפתור למטה)</li>
                <li>חפש את כרטיס האישור שלך בראש העמוד</li>
                <li>לחץ על <strong>"מסכים, אישור שותפות"</strong></li>
                <li>לאחר מכן כל האזורים ייפתחו עבורך!</li>
                <li><strong>מומלץ:</strong> התקן את האפליקציה במידה ותתבקש לחוויה מושלמת וגישה מהירה.</li>
              </ol>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button 
                onClick={() => {
                  setShowRestrictedActionModal(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                style={{ width: '100%', background: 'var(--primary)', color: 'white', border: 'none', padding: '1rem', borderRadius: '16px', fontWeight: 'bold', fontSize: '1rem', cursor: 'pointer', boxShadow: '0 4px 12px rgba(74,91,240,0.2)' }}
              >
                &larr; הבנתי, חזור למסך הראשי
              </button>
            </div>
          </div>
        </div>
      )}

      
      {editingSpaceId && (
        <div onClick={() => setEditingSpaceId(null)} style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', background: 'rgba(0,0,0,0.6)', padding: '1rem', backdropFilter: 'blur(4px)' }}>
           <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-main)', borderRadius: '24px', padding: '1.5rem', width: '100%', maxWidth: '400px', boxShadow: '0 20px 40px rgba(0,0,0,0.3)' }}>
              <h3 style={{ margin: '0 0 1rem 0', color: 'var(--text-primary)', textAlign: 'center' }}>ערוך שם למרחב</h3>
              <input 
                autoFocus
                type="text" 
                value={editTitleValue} 
                onChange={e => setEditTitleValue(e.target.value)} 
                style={{ width: '100%', padding: '0.75rem', borderRadius: '12px', border: '1px solid var(--border-light)', marginBottom: '1rem', fontSize: '1rem', textAlign: 'right' }} 
              />
              <div style={{ display: 'flex', gap: '1rem' }}>
                <button onClick={() => setEditingSpaceId(null)} style={{ flex: 1, padding: '0.75rem', background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: '12px', color: 'var(--text-secondary)' }}>ביטול</button>
                <button onClick={() => { 
                  if (editTitleValue.trim()) {
                    updateSpaceTitle(id, editTitleValue.trim());
                    setEditingSpaceId(null);
                  }
                }} style={{ flex: 1, padding: '0.75rem', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: '12px', fontWeight: 'bold' }}>שמור שינויים</button>
              </div>
           </div>
        </div>
      )}

      {/* Global Modals */}
      {activeChatId && getChatMemberAndMode(activeChatId) && (
        <PartnerControlPanel
          member={getChatMemberAndMode(activeChatId)!.member}
          space={space}
          viewMode={getChatMemberAndMode(activeChatId)!.mode}
          onClose={() => setActiveChatId(null)}
        />
      )}

      {/* Standalone Chat Drawer */}
      <ChatDrawer spaceId={id} />
    </div>
  );
}
