'use client';

import React, { useEffect, useState, useRef } from 'react';
import PdfThumbnail from '../shared/PdfThumbnail';
import { useSpaces } from '../../app/context/SpacesContext';
import { useAuth } from '../../app/context/AuthContext';
import { useRouter } from 'next/navigation';
import { uploadImageToStorage, uploadBlobToStorage } from '../../lib/firebase';
import { isVideoFile, uploadAndCompressVideo } from '../../services/videoUploadService';
import { downscaleBase64, extractPdfPages, analyzePdfStructure, isTrueOriginalPdf, dataUrlBytes, generatePdfFirstPageThumbnail, setCachedPdfBytes, createFastThumbnailBlob } from '../../utils/imageOptimizer';
import { saveLocalDeviceFile } from '../../utils/localDeviceStorage';
import InvoiceAttachMatchModal, { ScannedReceiptInput } from './Finance/InvoiceAttachMatchModal';
import DynamicPdfScrollPreview from './Vault/DynamicPdfScrollPreview';
import { FileShareItem } from '../../utils/fileShareUtils';
import { APP_VERSION } from '../../constants/version';
import { FolderTreeExplorerModal, FolderTreeNode } from '../common/FolderTreeExplorerModal';
import {
  subscribeSpaceContractLedgers,
  uploadAndAttachFileToContractLedger,
} from '../../services/contractLedgerService';
import type { ContractLedger } from '../../types/contractLedger';

export default function SharedFileHandler() {
  const { spaces, addInboxItems, addToPersonalInbox, setPersonalInbox, addDocument, waitForSpaceWrites, addShelf, addDocumentFolder, updateFileShareItems } = useSpaces();
  const { user } = useAuth();
  
  const [clientKeys, setClientKeys] = useState<any>({});
  const [guestTokens, setGuestTokens] = useState<string[]>([]);
  const [sharedFiles, setSharedFiles] = useState<string[]>([]);
  const [sharedBlobs, setSharedBlobs] = useState<any[]>([]);
  const [customFileNames, setCustomFileNames] = useState<string[]>([]);
  const [sharedAllPages, setSharedAllPages] = useState<string[] | null>(null);
  const [isReceivingShare, setIsReceivingShare] = useState(false);
  const [isTreeExplorerOpen, setIsTreeExplorerOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = JSON.parse(localStorage.getItem('smartshare_last_share_target') || '{}');
        return saved.spaceId || '';
      } catch (e) {}
    }
    return '';
  });
  const [selectedShelfId, setSelectedShelfId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = JSON.parse(localStorage.getItem('smartshare_last_share_target') || '{}');
        return saved.shelfId || '';
      } catch (e) {}
    }
    return '';
  });
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = JSON.parse(localStorage.getItem('smartshare_last_share_target') || '{}');
        return typeof saved.folderId !== 'undefined' ? saved.folderId : null;
      } catch (e) {}
    }
    return null;
  });
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isCreatingShelf, setIsCreatingShelf] = useState(false);
  const [newShelfName, setNewShelfName] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ current: 0, total: 0 });
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [uploadStage, setUploadStage] = useState<string>('');
  const preAnalyzedPdfRef = useRef<Map<string, Promise<{ buffer: ArrayBuffer; analysis: Awaited<ReturnType<typeof analyzePdfStructure>> }>>>(new Map());

  // Background Pre-Analysis: While the user picks their destination folder (3-8s),
  // pre-run full C++ PDFium Dual-Check (vectors/text/signatures) so clicking Save starts uploading IMMEDIATELY!
  useEffect(() => {
    if (!isModalOpen || !Array.isArray(sharedBlobs) || sharedBlobs.length === 0) return;
    sharedBlobs.forEach((item: any) => {
      const blob = item?.blob;
      const name = String(item?.name || blob?.name || '');
      const isPdfBlob = blob instanceof Blob && (blob.type === 'application/pdf' || /\.pdf$/i.test(name));
      if (!isPdfBlob) return;
      const cacheKey = `${name}_${blob.size}`;
      if (!preAnalyzedPdfRef.current.has(cacheKey)) {
        const task = (async () => {
          const buffer = await blob.arrayBuffer();
          const analysis = await analyzePdfStructure(buffer);
          return { buffer, analysis };
        })();
        task.catch(() => preAnalyzedPdfRef.current.delete(cacheKey));
        preAnalyzedPdfRef.current.set(cacheKey, task);
      }
    });
  }, [isModalOpen, sharedBlobs]);

  // Initialize editable file names whenever incoming shared files arrive:
  // Prefills clean human-readable filenames, leaves random Android/WhatsApp IDs blank for 1-tap typing!
  useEffect(() => {
    if (!isModalOpen || sharedFiles.length === 0) {
      setCustomFileNames([]);
      return;
    }
    const isGibberishName = (base: string) =>
      !base ||
      /^(img|vid|pxl|dsc|doc|shared|file|image|photo|screenshot|document|wa)[-_ ]?\d+/i.test(base) ||
      /^\d{6,}$/.test(base) ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(base);

    setCustomFileNames((prev) =>
      sharedFiles.map((_, idx) => {
        if (typeof prev[idx] === 'string' && prev[idx].length > 0) return prev[idx];
        const blobItem = sharedBlobs[idx];
        const raw = String(blobItem?.name || blobItem?.blob?.name || '').trim();
        const base = raw.replace(/\.[^/.]+$/, '').trim();
        return isGibberishName(base) ? '' : base;
      })
    );
  }, [isModalOpen, sharedFiles, sharedBlobs]);

  const getCustomBaseName = (idx: number): string => {
    return (customFileNames[idx] || '').trim().replace(/[\\/:*?"<>|]/g, '');
  };

  useEffect(() => {
    if (!isProcessing) {
      setUploadPercent(null);
      setUploadStage('');
    }
  }, [isProcessing]);
  const [searchQuery, setSearchQuery] = useState('');
  const [routeDestination, setRouteDestination] = useState<'direct' | 'direct_manual' | 'inbox' | 'personal' | 'vault' | 'fileshare' | 'attach_existing' | 'contract_ledger'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = JSON.parse(localStorage.getItem('smartshare_last_share_target') || '{}');
        if (saved.destination) return saved.destination;
      } catch (e) {}
    }
    return 'personal';
  });
  const [spaceContractLedgers, setSpaceContractLedgers] = useState<ContractLedger[]>([]);
  const [selectedContractLedgerId, setSelectedContractLedgerId] = useState<string>('');
  const [contractAttachmentKind, setContractAttachmentKind] = useState<'contract' | 'entry_video' | 'check'>('contract');
  const [attachQueueState, setAttachQueueState] = useState<{ spaceId: string; queue: ScannedReceiptInput[] } | null>(null);
  const [zoomedIndex, setZoomedIndex] = useState<number | null>(null);
  const [touchStartX, setTouchStartX] = useState(0);
  const timingStartRef = useRef<number>(Date.now());
  const [showChromeUpdateModal, setShowChromeUpdateModal] = useState(false);
  const isCancelledRef = useRef(false);
  const hasHandledShareRef = useRef(false);
  const router = useRouter();

  // Thorough cleanup of all share caches across browser storage
  const clearAllShareStores = (opts?: { keepLatestShared?: boolean }) => {
    try {
      if (!opts?.keepLatestShared) {
        localStorage.removeItem('smartshare_latest_shared_backup');
      }
      localStorage.removeItem('smartshare_share_checkpoints');
    } catch(e) {}

    if (typeof caches !== 'undefined') {
      try {
        caches.open('smartshare-shared-cache').then(cache => {
          cache.delete('/api/last-shared-files');
        }).catch(() => {});
      } catch(e) {}
    }

    try {
      const blobReq = indexedDB.open('SmartShareSharedBlobsDB', 1);
      blobReq.onupgradeneeded = (e: any) => {
        if (!e.target.result.objectStoreNames.contains('blobs')) {
          e.target.result.createObjectStore('blobs');
        }
      };
      blobReq.onsuccess = (e: any) => {
        const db = e.target.result;
        if (db.objectStoreNames.contains('blobs')) {
          const tx = db.transaction('blobs', 'readwrite');
          tx.objectStore('blobs').delete('latest_blobs');
        }
      };
    } catch(e) {}

    if (!opts?.keepLatestShared) {
      try {
        const dbReq = indexedDB.open('MySpaceDB', 1);
        dbReq.onsuccess = (e: any) => {
          const db = e.target.result;
          if (db.objectStoreNames.contains('sharedFiles')) {
            const tx = db.transaction('sharedFiles', 'readwrite');
            tx.objectStore('sharedFiles').delete('latest_shared');
          }
        };
      } catch(e) {}
    }
  };

  useEffect(() => {
    try {
      const ck = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
      setClientKeys(ck || {});
      const gt = JSON.parse(localStorage.getItem('smartshare_guest_tokens') || '[]');
      setGuestTokens(Array.isArray(gt) ? gt : []);
    } catch(e){}
  }, []);

  const activeSpaces = React.useMemo(() => {
    if (!spaces) return [];
    
    const filtered = spaces.filter((s: any) => {
      if (s.status === 'pending_deletion') return false;
      
      if (user?.id && s.creatorId && user.id === s.creatorId) return true;
      if (user?.spaceKeys?.[s.id]?.role === 'creator') return true;
      if (clientKeys[s.id]?.role === 'creator') return true;
      
      if (user?.spaceKeys?.[s.id]?.role === 'partner') return true;
      if (clientKeys[s.id]?.role === 'partner') return true;
      
      const partnerToken = user?.spaceKeys?.[s.id]?.token || clientKeys[s.id]?.token;
      const isMember = s.members?.some((m: any) => {
        if (user?.id && m.userId === user.id) return true;
        if (partnerToken && m.userId === partnerToken) return true;
        if (Array.isArray(guestTokens) && guestTokens.includes(m.userId)) return true;
        return false;
      });
      return isMember;
    });

    return filtered.sort((a: any, b: any) => {
      const getLatest = (space: any) => {
        let latest = new Date(space.createdAt || 0).getTime();
        
        if (space.invoices && space.invoices.length > 0) {
          const invDates = space.invoices.map((i: any) => new Date(i.createdAt || i.date || 0).getTime()).filter((t: number) => !isNaN(t));
          if (invDates.length > 0) {
            latest = Math.max(latest, ...invDates);
          }
        }
        
        if (space.inbox && space.inbox.length > 0) {
          const inboxDates = space.inbox.map((i: any) => new Date(i.createdAt || 0).getTime()).filter((t: number) => !isNaN(t));
          if (inboxDates.length > 0) {
            latest = Math.max(latest, ...inboxDates);
          }
        }
        return latest;
      };
      
      return getLatest(b) - getLatest(a);
    });
  }, [spaces, user, clientKeys, guestTokens]);

  const displayedSpaces = React.useMemo(() => {
    if (!searchQuery.trim()) return activeSpaces;
    const lowerQuery = searchQuery.toLowerCase();
    return activeSpaces.filter((s: any) => s.title?.toLowerCase().includes(lowerQuery));
  }, [activeSpaces, searchQuery]);

  const processFoundBlobs = React.useCallback(async (blobItems: any[]) => {
    if (!blobItems || blobItems.length === 0 || isCancelledRef.current || hasHandledShareRef.current) return;
    hasHandledShareRef.current = true;
    clearAllShareStores();
    setIsReceivingShare(false);
    setSharedBlobs(blobItems);

    // Convert blobs to Object URLs for instant, 0ms, zero-memory-cost previews
    const previewUrls: string[] = [];
    for (const item of blobItems) {
      if (item.blob instanceof Blob) {
        previewUrls.push(URL.createObjectURL(item.blob));
      } else if (typeof item === 'string') {
        previewUrls.push(item);
      }
    }

    if (previewUrls.length === 0) return;

    // Immediately open the modal and display previews without blocking on heavy extraction!
    setSharedFiles(previewUrls);
    setRouteDestination(previewUrls.length > 1 ? 'personal' : 'direct');
    setIsModalOpen(true);
  }, []);

  const processFoundFiles = React.useCallback(async (rawResult: any, source: string) => {
    if (!rawResult || isCancelledRef.current || hasHandledShareRef.current) return;
    const files = Array.isArray(rawResult) ? rawResult : [rawResult];
    if (files.length === 0) return;

    // Immediately remove from persistent stores so interval checks never re-trigger
    hasHandledShareRef.current = true;
    clearAllShareStores();
    setIsReceivingShare(false);

    // Instant Modal Launch: Open modal immediately (<10ms) without running CPU extraction on open!
    setSharedAllPages(null);
    setSharedFiles(files);
    setRouteDestination(files.length > 1 ? 'personal' : 'direct');
    setIsModalOpen(true);
  }, []);

  const handleCancelShare = React.useCallback(() => {
    hasHandledShareRef.current = true;
    isCancelledRef.current = true;
    setIsReceivingShare(false);
    setIsModalOpen(false);
    setSharedFiles([]);
    setSharedBlobs([]);
    setCustomFileNames([]);
    setSharedAllPages(null);
    clearAllShareStores();
    if (typeof window !== 'undefined' && window.location.search.includes('shared=')) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const searchParams = new URLSearchParams(window.location.search);
    const hasSharedParam = searchParams.get('shared');

    if (hasSharedParam) {
      if (hasSharedParam === 'empty') {
        setIsReceivingShare(false);
        setShowChromeUpdateModal(true);
      } else {
        // Fresh share arrived — reset cancel/handled guards and show HUD
        isCancelledRef.current = false;
        hasHandledShareRef.current = false;
        setIsReceivingShare(true);
      }
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    const checkPendingFiles = async () => {
      if (isCancelledRef.current || hasHandledShareRef.current) return false;

      // 1. Check dedicated SharedBlobs DB first (instant binary read!)
      try {
        const blobReq = indexedDB.open('SmartShareSharedBlobsDB', 1);
        blobReq.onupgradeneeded = (e: any) => {
          if (!e.target.result.objectStoreNames.contains('blobs')) {
            e.target.result.createObjectStore('blobs');
          }
        };
        blobReq.onsuccess = (e: any) => {
          const db = e.target.result;
          if (db.objectStoreNames.contains('blobs')) {
            const tx = db.transaction('blobs', 'readonly');
            const store = tx.objectStore('blobs');
            const getBlobsReq = store.get('latest_blobs');
            getBlobsReq.onsuccess = () => {
              if (getBlobsReq.result && Array.isArray(getBlobsReq.result) && getBlobsReq.result.length > 0) {
                processFoundBlobs(getBlobsReq.result);
                return;
              }
            };
          }
        };
      } catch (blobErr) {}

      // 2. Check MySpaceDB sharedFiles fallback
      try {
        const req = indexedDB.open('MySpaceDB', 1);
        req.onsuccess = (e: any) => {
          const db = e.target.result;
          if (db.objectStoreNames.contains('sharedFiles')) {
            const tx = db.transaction('sharedFiles', 'readonly');
            const store = tx.objectStore('sharedFiles');
            const getReq = store.get('latest_shared');
            getReq.onsuccess = () => {
              if (getReq.result && !isCancelledRef.current && !hasHandledShareRef.current) {
                processFoundFiles(getReq.result, 'INDEXED_DB');
              }
            };
          }
        };
      } catch (idbErr) {}

      // 2. Check Cache Storage fallback
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open('smartshare-shared-cache');
          const match = (await cache.match('/api/last-shared-files')) || 
                        (await cache.match(new URL('/api/last-shared-files', window.location.origin).href));
          if (match) {
            const data = await match.json();
            if (data && (Array.isArray(data) ? data.length > 0 : true)) {
              await cache.delete('/api/last-shared-files');
              processFoundFiles(data, 'SW_CACHE_STORAGE');
              return true;
            }
          }
        } catch (cErr) {
          console.warn('Cache check err:', cErr);
        }
      }

      // 2. Check LocalStorage fallback
      try {
        const backup = JSON.parse(localStorage.getItem('smartshare_latest_shared_backup') || 'null');
        if (backup && (Array.isArray(backup) ? backup.length > 0 : true)) {
          localStorage.removeItem('smartshare_latest_shared_backup');
          processFoundFiles(backup, 'LOCAL_STORAGE_BACKUP');
          return true;
        }
      } catch (err) {}

      // 3. Check IndexedDB without specifying version to avoid lockups
      try {
        const req = indexedDB.open('MySpaceDB');
        req.onsuccess = (e: any) => {
          const db = e.target.result;
          if (db.objectStoreNames.contains('sharedFiles')) {
            const tx = db.transaction('sharedFiles', 'readonly');
            const store = tx.objectStore('sharedFiles');
            const getReq = store.get('latest_shared');
            getReq.onsuccess = () => {
              if (getReq.result && !isCancelledRef.current && !hasHandledShareRef.current) {
                processFoundFiles(getReq.result, 'INDEXED_DB');
              }
            };
          }
        };
      } catch (idbErr) {}

      return false;
    };

    // Check immediately, then poll rapidly (every 250ms for 5 seconds) to catch the SW write reliably
    checkPendingFiles();
    const pollInterval = setInterval(() => {
      if (hasHandledShareRef.current || isCancelledRef.current) {
        clearInterval(pollInterval);
        return;
      }
      checkPendingFiles();
    }, 250);

    const safetyTimeout = setTimeout(() => {
      clearInterval(pollInterval);
      setIsReceivingShare(false);
    }, 10000);

    // Listen to messages from Service Worker
    const handleSwMessage = (event: MessageEvent) => {
      if (!event.data || isCancelledRef.current || hasHandledShareRef.current) return;
      if (event.data.action === 'SHARE_BLOBS_AVAILABLE') {
        checkPendingFiles();
      } else if (event.data.action === 'SHARE_FILES_PAYLOAD' && event.data.files && event.data.files.length > 0) {
        processFoundFiles(event.data.files, 'SW_POST_MESSAGE');
      } else if (event.data.action === 'NEW_SHARE_RECEIVED') {
        checkPendingFiles();
      }
    };

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);

      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ action: 'REQUEST_PENDING_SHARE' });
      }
      navigator.serviceWorker.ready.then((reg) => {
        if (reg.active) {
          reg.active.postMessage({ action: 'REQUEST_PENDING_SHARE' });
        }
      });
    }

    // Keep checking every 300ms for up to 3.5 seconds to guarantee capture in all lifecycle states
    let retries = 0;
    const interval = setInterval(async () => {
      if (isCancelledRef.current || hasHandledShareRef.current) {
        clearInterval(interval);
        return;
      }
      retries++;
      const found = await checkPendingFiles();
      if (found || retries > 12) {
        clearInterval(interval);
      }
    }, 300);

    return () => {
      clearInterval(pollInterval);
      clearTimeout(safetyTimeout);
      clearInterval(interval);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [processFoundFiles, processFoundBlobs]);

  const currentSelectedSpace = React.useMemo(() => {
    return activeSpaces.find((s: any) => s.id === selectedSpaceId) || displayedSpaces[0] || null;
  }, [activeSpaces, displayedSpaces, selectedSpaceId]);

  const spaceHasFinance = React.useMemo(() => {
    return (currentSelectedSpace?.features || []).includes('finance');
  }, [currentSelectedSpace]);

  const spaceHasContracts = React.useMemo(() => {
    return spaceHasFinance && Boolean((currentSelectedSpace as any)?.settings?.enableContractLedgers);
  }, [currentSelectedSpace, spaceHasFinance]);

  // Subscribe to Space Contract Ledgers ONLY when the share modal is open on a Contracts-enabled space
  useEffect(() => {
    if (!isModalOpen || !selectedSpaceId || !spaceHasContracts) {
      setSpaceContractLedgers([]);
      return;
    }
    return subscribeSpaceContractLedgers(selectedSpaceId, (list) => {
      setSpaceContractLedgers(list);
      setSelectedContractLedgerId((prev) => {
        if (prev && list.some((l) => l.id === prev)) return prev;
        return list[0]?.id || '';
      });
    });
  }, [isModalOpen, selectedSpaceId, spaceHasContracts]);

  // Smart auto-default slot for Contract Ledger share: videos -> entry_video, otherwise contract
  useEffect(() => {
    if (!isModalOpen || sharedFiles.length === 0) return;
    const hasVideo = sharedFiles.some((uri, idx) => {
      const b = sharedBlobs[idx];
      const name = b?.name || b?.blob?.name || '';
      return isVideoFile(b?.blob || name || uri, b?.type);
    });
    if (hasVideo) {
      setContractAttachmentKind('entry_video');
    }
  }, [isModalOpen, sharedFiles, sharedBlobs]);

  const spaceHasVault = React.useMemo(() => {
    const f = currentSelectedSpace?.features || [];
    return f.includes('vault') || f.includes('documents');
  }, [currentSelectedSpace]);

  const spaceHasFileShare = React.useMemo(() => {
    const f = currentSelectedSpace?.features || [];
    return f.includes('fileshare') || ((currentSelectedSpace as any)?.type === 'file_share') || Boolean(currentSelectedSpace?.title && currentSelectedSpace.title.includes('שיתוף'));
  }, [currentSelectedSpace]);

  useEffect(() => {
    if (isModalOpen && displayedSpaces && displayedSpaces.length > 0) {
      if (!selectedSpaceId || !displayedSpaces.find((s:any) => s.id === selectedSpaceId)) {
        try {
          const saved = JSON.parse(localStorage.getItem('smartshare_last_share_target') || '{}');
          if (saved.spaceId && displayedSpaces.some((s: any) => s.id === saved.spaceId)) {
            setSelectedSpaceId(saved.spaceId);
            return;
          }
        } catch (e) {}
        const initSpace = displayedSpaces[0];
        setSelectedSpaceId(initSpace.id);
      }
    }
  }, [isModalOpen, displayedSpaces, selectedSpaceId]);

  // Automatically tune destination based on the space capabilities
  useEffect(() => {
    if (routeDestination === 'personal') return;
    if (routeDestination === 'contract_ledger' && !spaceHasContracts) {
      setRouteDestination(spaceHasFinance ? (sharedFiles.length > 1 ? 'inbox' : 'direct') : spaceHasVault ? 'vault' : 'fileshare');
      return;
    }
    if (routeDestination === 'contract_ledger' && spaceHasContracts) return;
    if (spaceHasFileShare && !spaceHasVault && !spaceHasFinance) {
      setRouteDestination('fileshare');
    } else if (spaceHasFinance && !spaceHasVault && !spaceHasFileShare) {
      if (routeDestination === 'vault' || routeDestination === 'fileshare') setRouteDestination(sharedFiles.length > 1 ? 'inbox' : 'direct');
    } else if (!spaceHasFinance && spaceHasVault && !spaceHasFileShare) {
      if (routeDestination === 'direct' || routeDestination === 'direct_manual' || routeDestination === 'inbox' || routeDestination === 'attach_existing' || routeDestination === 'fileshare') setRouteDestination('vault');
    } else if (spaceHasFileShare && routeDestination !== 'fileshare' && routeDestination !== 'vault' && routeDestination !== 'direct' && routeDestination !== 'direct_manual' && routeDestination !== 'inbox' && routeDestination !== 'attach_existing') {
      setRouteDestination('fileshare');
    }
  }, [selectedSpaceId, spaceHasFinance, spaceHasContracts, spaceHasVault, spaceHasFileShare, routeDestination, sharedFiles.length]);

  useEffect(() => {
    if (selectedSpaceId) {
      const sp = activeSpaces.find((s: any) => s.id === selectedSpaceId);
      const sh = sp?.shelves || [];
      if (sh.length > 0) {
        if (!selectedShelfId || !sh.some((x: any) => x.id === selectedShelfId)) {
          try {
            const saved = JSON.parse(localStorage.getItem('smartshare_last_share_target') || '{}');
            if (saved.spaceId === selectedSpaceId && saved.shelfId && sh.some((x: any) => x.id === saved.shelfId)) {
              setSelectedShelfId(saved.shelfId);
              if (saved.folderId) setSelectedFolderId(saved.folderId);
              return;
            }
          } catch (e) {}
          setSelectedShelfId(sh[0].id);
        }
      } else {
        setSelectedShelfId('__new__');
      }
    }
  }, [selectedSpaceId, activeSpaces, selectedShelfId]);

  const handleProcess = async () => {
    if (routeDestination !== 'personal' && !selectedSpaceId) return;
    if (sharedFiles.length === 0) return;

    // Persist chosen target space, shelf, folder and destination for fast subsequent shares
    try {
      localStorage.setItem('smartshare_last_share_target', JSON.stringify({
        spaceId: selectedSpaceId,
        shelfId: selectedShelfId,
        folderId: selectedFolderId,
        destination: routeDestination
      }));
    } catch (e) {}

    // Auto-create shelf if user typed a new shelf name or chose __new__
    let effectiveShelfId = selectedShelfId;
    if (routeDestination === 'vault') {
      const currentSpace = activeSpaces.find((s: any) => s.id === selectedSpaceId);
      const existingShelves = currentSpace?.shelves || [];

      if (isCreatingShelf && newShelfName.trim() && selectedSpaceId) {
        try {
          const createdShelfId = addShelf(selectedSpaceId, {
            name: newShelfName.trim(),
            allowedPartners: []
          });
          if (createdShelfId) {
            effectiveShelfId = createdShelfId;
            setSelectedShelfId(createdShelfId);
          }
        } catch (err) {
          console.warn('Failed auto-creating custom shelf on submit:', err);
        }
      } else if (!effectiveShelfId || effectiveShelfId === '__new__') {
        if (existingShelves.length > 0 && effectiveShelfId !== '__new__') {
          effectiveShelfId = existingShelves[0].id;
        } else {
          try {
            const createdShelfId = addShelf(selectedSpaceId, {
              name: 'כללי',
              allowedPartners: []
            });
            if (createdShelfId) {
              effectiveShelfId = createdShelfId;
              setSelectedShelfId(createdShelfId);
            }
          } catch (err) {
            console.warn('Failed auto-creating shelf on submit:', err);
          }
        }
      }
    }

    // Auto-create folder if user typed a new folder name without clicking "צור"
    // Sanitize effectiveFolderId: ensure a stale localStorage folderId from another space/shelf is NEVER written to the wrong shelf!
    let effectiveFolderId = selectedFolderId;
    if (effectiveFolderId && routeDestination === 'direct' && effectiveShelfId && effectiveShelfId !== '__new__') {
      const targetSp = spaces?.find((s: any) => s.id === selectedSpaceId);
      const validFolder = (targetSp?.documentFolders || []).some(
        (f: any) => f.id === effectiveFolderId && f.shelfId === effectiveShelfId && !f.deletedAt
      );
      if (!validFolder) {
        effectiveFolderId = null;
      }
    }
    if (isCreatingFolder && newFolderName.trim() && selectedSpaceId && effectiveShelfId && effectiveShelfId !== '__new__') {
      try {
        const createdId = addDocumentFolder(selectedSpaceId, {
          name: newFolderName.trim(),
          shelfId: effectiveShelfId,
          parentId: selectedFolderId || undefined,
          allowedPartners: []
        });
        if (createdId) {
          effectiveFolderId = createdId;
          setSelectedFolderId(createdId);
        }
      } catch (err) {
        console.warn('Failed auto-creating folder on submit:', err);
      }
    }

    hasHandledShareRef.current = true;
    isCancelledRef.current = true;
    clearAllShareStores({ keepLatestShared: routeDestination === 'direct' });
    setIsProcessing(true);
    
    try {
      if (routeDestination === 'personal') {
          setUploadProgress({ current: 0, total: sharedFiles.length });
          const filesToProcess = [...sharedFiles];
          for (let i = 0; i < filesToProcess.length; i++) {
            setUploadProgress({ current: i + 1, total: filesToProcess.length });
            const cleanUri = filesToProcess[i].replace(/^"|"$/g, '');
            const correspondingBlob = sharedBlobs[i];
            const isVidPersonal = isVideoFile(correspondingBlob?.blob || correspondingBlob?.name || cleanUri, correspondingBlob?.type);
            let publicUrl = '';
            if (isVidPersonal) {
              const blobToUpload = (correspondingBlob?.blob instanceof Blob)
                ? correspondingBlob.blob
                : await fetch(cleanUri).then(r => r.blob());
              const vidRes = await uploadAndCompressVideo(blobToUpload, {
                targetFolder: 'vault',
                spaceId: user?.id || 'me',
                fileName: correspondingBlob?.name || 'video.mp4',
                onStage: (stage) => setUploadStage(stage),
                onProgress: (pct) => setUploadPercent(pct),
              });
              publicUrl = vidRes.url;
            } else {
              const compressedUri = await downscaleBase64(cleanUri, 1500, 0.85);
              publicUrl = await uploadImageToStorage(compressedUri, 'personal_inbox/' + (user?.id || 'me') + '/' + Date.now() + '-' + Math.random().toString(36).substring(7) + '.webp');
            }
            await addToPersonalInbox({
              imageUrl: publicUrl,
              status: 'processing',
              suggestedPayerId: user?.id,
              uploadedBy: user?.id || 'me'
            });
          }
          
          try {
            const dbReq = indexedDB.open('MySpaceDB', 1);
            dbReq.onsuccess = (e: any) => {
              const db = e.target.result;
              if (db.objectStoreNames.contains('sharedFiles')) {
                const tx = db.transaction('sharedFiles', 'readwrite');
                tx.objectStore('sharedFiles').delete('latest_shared');
              }
            };
          } catch(e) {}
          
          setSharedFiles([]);
          setIsModalOpen(false);
          setIsProcessing(false);
          router.replace('/');
          return;
        } else if (routeDestination === 'inbox') {
        const itemsToAdd = [];
          let currentIdx = 0;
          setUploadProgress({ current: 0, total: sharedFiles.length });
          for (const dataUri of sharedFiles) {
              currentIdx++;
              setUploadProgress({ current: currentIdx, total: sharedFiles.length });
              const cleanUri = dataUri.replace(/^"|"$/g, '');
              let compressedUri = cleanUri;
              try {
                compressedUri = await downscaleBase64(cleanUri, 1500, 0.85);
              } catch (err) {
                console.error('Downscale failed', err);
              }
              const publicUrl = await uploadImageToStorage(compressedUri, 'inbox/' + selectedSpaceId + '/' + Date.now() + '-' + Math.random().toString(36).substring(7) + '.webp');
              itemsToAdd.push({
                imageUrl: publicUrl,
                createdAt: new Date().toISOString(),
                status: 'processing' as any,
                suggestedPayerId: user?.id,
                uploadedBy: user?.id || 'me'
              });
            }
          await addInboxItems(selectedSpaceId, itemsToAdd);
        
        const request = indexedDB.open('MySpaceDB', 1);
        request.onsuccess = (e: any) => {
          const db = e.target.result;
          const tx = db.transaction('sharedFiles', 'readwrite');
          tx.objectStore('sharedFiles').delete('latest_shared');
        };
        
        setIsModalOpen(false);
        setIsProcessing(false);
        // הועבר בהצלחה
        router.push('/space/' + selectedSpaceId);
      } else if (routeDestination === 'vault') {
        let targetShelfId = effectiveShelfId || selectedShelfId;
        const currentSpace = activeSpaces.find((s: any) => s.id === selectedSpaceId);
        const existingShelves = currentSpace?.shelves || [];
        
        if (!targetShelfId || targetShelfId === '__new__') {
          if (existingShelves.length > 0 && targetShelfId !== '__new__') {
            targetShelfId = existingShelves[0].id;
          } else {
            targetShelfId = addShelf(selectedSpaceId, {
              name: 'כללי',
              allowedPartners: []
            });
          }
        }

        setUploadProgress({ current: 0, total: sharedFiles.length });
        let currentIdx = 0;
        const tStartProcess = performance.now();
        const logs: { step: string; ms: number }[] = [];
        for (const dataUri of sharedFiles) {
          currentIdx++;
          setUploadProgress({ current: currentIdx, total: sharedFiles.length });
          const cleanUri = dataUri.replace(/^"|"$/g, '');
          const correspondingBlob = sharedBlobs[currentIdx - 1];
          const rawFileName = correspondingBlob?.name || correspondingBlob?.blob?.name || '';
          const lowerName = rawFileName.toLowerCase();
          const lowerMime = (correspondingBlob?.type || correspondingBlob?.blob?.type || '').toLowerCase();
          const isVideo = isVideoFile(correspondingBlob?.blob || rawFileName || cleanUri, correspondingBlob?.type);
          const isCad = !isVideo && (/\.(dwg|dwfx|dwf|dxf)$/i.test(lowerName) || cleanUri.includes('dwfx') || cleanUri.includes('dwg'));
          const isArchive = !isVideo && (
            /\.(zip|rar|7z)$/i.test(lowerName) ||
            lowerMime.includes('zip') ||
            lowerMime.includes('rar') ||
            lowerMime.includes('7z')
          );
          const isOffice = !isVideo && (
            /\.(docx?|xlsx?|pptx?|csv|txt|rtf)$/i.test(lowerName) ||
            lowerMime.includes('msword') ||
            lowerMime.includes('wordprocessingml') ||
            lowerMime.includes('ms-excel') ||
            lowerMime.includes('spreadsheetml') ||
            lowerMime.includes('ms-powerpoint') ||
            lowerMime.includes('presentationml') ||
            lowerMime.includes('rtf')
          );

          const isPdf = !isVideo && !isCad && !isOffice && !isArchive && Boolean(
            (correspondingBlob?.blob && (correspondingBlob.blob.type === 'application/pdf' || correspondingBlob.blob.name?.toLowerCase().endsWith('.pdf'))) ||
            correspondingBlob?.type === 'application/pdf' ||
            correspondingBlob?.name?.toLowerCase().endsWith('.pdf') ||
            cleanUri.toLowerCase().includes('.pdf') ||
            cleanUri.startsWith('data:application/pdf')
          );

          const spaceOverride = user?.storageConfig?.spaceOverrides?.[selectedSpaceId];
          const effectiveTarget = spaceOverride || user?.storageConfig?.defaultTarget || 'cloud';

          if (isVideo) {
            const blobToUpload = (correspondingBlob?.blob instanceof Blob)
              ? correspondingBlob.blob
              : await fetch(cleanUri).then(r => r.blob());

            const customBase = getCustomBaseName(currentIdx - 1);
            const cleanTitle = customBase || (rawFileName ? rawFileName.replace(/\.[^/.]+$/, '') : 'סרטון וידאו');
            const vidRes = await uploadAndCompressVideo(blobToUpload, {
              targetFolder: 'vault',
              spaceId: selectedSpaceId,
              fileName: rawFileName || 'video.mp4',
              onStage: (stage) => setUploadStage(stage),
              onProgress: (pct) => setUploadPercent(pct),
            });

            addDocument(selectedSpaceId, {
              shelfId: targetShelfId,
              folderId: effectiveFolderId || undefined,
              url: vidRes.url,
              ...(vidRes.thumbnailUrl ? { thumbnailUrl: vidRes.thumbnailUrl } : {}),
              title: cleanTitle,
              type: 'video',
              addedBy: user?.id || 'me',
              storageTarget: effectiveTarget as 'cloud' | 'local' | 'gdrive',
              fileSize: vidRes.compressedBytes,
            });
          } else if (isCad || isOffice || isArchive) {
            // High-speed direct bypass for CAD, Office & Archive files (Rule 21 & ADR):
            // Upload binary blob directly to cloud storage without converting to webp or extracting pages!
            const blobToUpload = (correspondingBlob?.blob instanceof Blob)
              ? correspondingBlob.blob
              : await fetch(cleanUri).then(r => r.blob());

            const extMatch = lowerName.match(/\.(dwg|dwfx|dwf|dxf|zip|rar|7z|docx?|xlsx?|pptx?|csv|txt|rtf)$/i);
            const fallbackMimeExt = lowerMime.includes('wordprocessingml')
              ? 'docx'
              : lowerMime.includes('msword')
                ? 'doc'
                : lowerMime.includes('spreadsheetml')
                  ? 'xlsx'
                  : lowerMime.includes('ms-excel')
                    ? 'xls'
                    : lowerMime.includes('presentationml')
                      ? 'pptx'
                      : lowerMime.includes('zip')
                        ? 'zip'
                        : lowerMime.includes('rar')
                          ? 'rar'
                          : lowerMime.includes('7z')
                            ? '7z'
                            : 'bin';
            const ext = extMatch ? extMatch[1].toLowerCase() : fallbackMimeExt;
            const customBase = getCustomBaseName(currentIdx - 1);
            const cleanTitle = customBase || (rawFileName ? rawFileName.replace(/\.[^/.]+$/, '') : (isCad ? 'שרטוט הנדסי' : 'קובץ מסמך'));

            const downloadUrl = await uploadBlobToStorage(
              blobToUpload,
              `vault/${selectedSpaceId}/${Date.now()}-${Math.random().toString(36).substring(7)}.${ext}`
            );

            addDocument(selectedSpaceId, {
              shelfId: targetShelfId,
              folderId: effectiveFolderId || undefined,
              url: downloadUrl,
              title: cleanTitle,
              type: 'document',
              addedBy: user?.id || 'me',
              storageTarget: effectiveTarget as 'cloud' | 'local' | 'gdrive',
              fileSize: blobToUpload.size
            });
          } else if (isPdf) {
            setUploadStage('🔍 בודק מבנה, וקטורים וחתימות ב-PDF...');
            setUploadPercent(0);
            const blobToUpload = (correspondingBlob?.blob instanceof Blob)
              ? correspondingBlob.blob
              : await fetch(cleanUri).then(r => r.blob());

            const cacheKey = `${correspondingBlob?.name || cleanUri}_${blobToUpload.size}`;
            let buffer: ArrayBuffer;
            let analysis: Awaited<ReturnType<typeof analyzePdfStructure>>;
            const prePromise = preAnalyzedPdfRef.current.get(cacheKey);
            if (prePromise) {
              const pre = await prePromise;
              buffer = pre.buffer;
              analysis = pre.analysis;
            } else {
              buffer = await blobToUpload.arrayBuffer();
              analysis = await analyzePdfStructure(buffer);
            }
            // Strict check: digital signatures OR single-page blueprints/CAD plans retain intact raw PDF!
            const isOriginalSignedOrVector = isTrueOriginalPdf(analysis, blobToUpload.size);
            const isSinglePageBlueprint = (analysis.pageCount === 1 && blobToUpload.size > 2 * 1024 * 1024);
            const shouldRetainRawPdf = isOriginalSignedOrVector || isSinglePageBlueprint;

            let uploadedPages: string[] = [];
            let rawPdfDownloadUrl: string | undefined = undefined;
            let compressedSize = 0;

            if (shouldRetainRawPdf) {
              // ── Parallel Pipeline: Upload Raw PDF (resumable with live %) + Page-1 Thumbnail simultaneously! ──
              logs.push({ step: '1. דילוג על רינדור טלפון (קובץ שרטוט/מסמך דיגיטלי נשמר במקורו)', ms: 0 });
              setUploadStage(`☁️ מעלה PDF מקורי לענן (${(blobToUpload.size / (1024 * 1024)).toFixed(1)} MB)...`);

              const tUploadStart = performance.now();
              const pdfUploadPromise = uploadBlobToStorage(
                blobToUpload,
                `vault/${selectedSpaceId}/${Date.now()}-${Math.random().toString(36).substring(7)}.pdf`,
                (pct) => setUploadPercent(pct)
              );

              const thumbUploadPromise = (async (): Promise<string | null> => {
                try {
                  const thumbDataUrl = await generatePdfFirstPageThumbnail(blobToUpload, 380, 0.72);
                  if (thumbDataUrl) {
                    return await uploadImageToStorage(
                      thumbDataUrl,
                      `vault/${selectedSpaceId}/thumb_${Date.now()}-${Math.random().toString(36).substring(7)}.webp`
                    );
                  }
                } catch (thumbErr) {
                  console.warn('Failed to generate thumbnail for raw PDF:', thumbErr);
                }
                return null;
              })();

              const [uploadedPdfUrl, uploadedThumbUrl] = await Promise.all([pdfUploadPromise, thumbUploadPromise]);
              rawPdfDownloadUrl = uploadedPdfUrl;
              if (uploadedThumbUrl) {
                uploadedPages = [uploadedThumbUrl];
              }
              setUploadPercent(100);

              // Write-Through IndexedDB Binary Cache so the VERY FIRST open inside the app is instant (<0.5s, 0ms network!)
              if (rawPdfDownloadUrl) {
                setCachedPdfBytes(rawPdfDownloadUrl, new Uint8Array(buffer)).catch(() => {});
              }

              const tUploadEnd = performance.now();
              logs.push({ step: `2. העלאת קובץ PDF מקורי + תצוגה מקדימה במקביל (${(blobToUpload.size / (1024*1024)).toFixed(1)} MB)`, ms: Math.round(tUploadEnd - tUploadStart) });
            } else {
              // Standard documents / raster scans: convert pages to optimized WebP
              const tExtractStart = performance.now();
              const webpPages = await extractPdfPages(blobToUpload, 2000, 0.85);
              const tExtractEnd = performance.now();
              logs.push({ step: '1. רינדור דפי ה-PDF לקנבס וכיווץ WebP (מעבד טלפון)', ms: Math.round(tExtractEnd - tExtractStart) });

              if (webpPages.length > 0) {
                compressedSize = webpPages.reduce((acc, p) => acc + dataUrlBytes(p), 0);
              }

              // Upload pages in controlled concurrency pool (max 3 at a time) to prevent network/socket exhaustion
              const tUploadStart = performance.now();
              const uploadedUrls: string[] = new Array(webpPages.length);
              const CONCURRENCY_LIMIT = 3;
              for (let i = 0; i < webpPages.length; i += CONCURRENCY_LIMIT) {
                const chunk = webpPages.slice(i, i + CONCURRENCY_LIMIT);
                const chunkResults = await Promise.all(
                  chunk.map((pageUri, idxInChunk) => {
                    const pageIndex = i + idxInChunk;
                    return uploadImageToStorage(
                      pageUri,
                      `vault/${selectedSpaceId}/${Date.now()}-${pageIndex}-${Math.random().toString(36).substring(7)}.webp`
                    );
                  })
                );
                chunkResults.forEach((url, idxInChunk) => {
                  uploadedUrls[i + idxInChunk] = url;
                });
              }
              uploadedPages = uploadedUrls;
              const tUploadEnd = performance.now();
              logs.push({ step: '2. העלאת קבצי WebP לשרת הענן (Supabase)', ms: Math.round(tUploadEnd - tUploadStart) });
            }

            const rawFileName = correspondingBlob?.name || correspondingBlob?.blob?.name || '';
            const customBase = getCustomBaseName(currentIdx - 1);
            const isGeneratedDocName = !rawFileName || /^doc_\d+/i.test(rawFileName) || /^shared_\d+/i.test(rawFileName);
            const defaultCleanTitle = shouldRetainRawPdf ? 'תוכנית / מסמך PDF מקורי' : 'תוכנית / מסמך ששותף';
            const cleanTitle = customBase || ((!isGeneratedDocName && rawFileName) ? rawFileName.replace(/\.pdf$/i, '') : defaultCleanTitle);
            const finalThumb = uploadedPages[0];

            const calculatedFileSize = shouldRetainRawPdf ? blobToUpload.size : (compressedSize > 0 ? compressedSize : blobToUpload.size);

            addDocument(selectedSpaceId, {
              shelfId: targetShelfId,
              folderId: effectiveFolderId || undefined,
              url: rawPdfDownloadUrl || finalThumb,
              rawPdfUrl: rawPdfDownloadUrl,
              thumbnailUrl: finalThumb,
              pages: uploadedPages.length > 0 ? uploadedPages : undefined,
              title: cleanTitle,
              type: shouldRetainRawPdf ? 'pdf' : 'document',
              addedBy: user?.id || 'me',
              storageTarget: effectiveTarget as 'cloud' | 'local' | 'gdrive',
              fileSize: calculatedFileSize
            });

            if (effectiveTarget === 'local') {
              try {
                await saveLocalDeviceFile(currentSpace?.title || 'General', `${cleanTitle}.webp`, cleanUri);
              } catch (err) {
                console.warn("Local save failed in SharedFileHandler:", err);
              }
            }
          } else {
            let webpPages: string[] = [];
            try {
              webpPages = [await downscaleBase64(cleanUri, 1500, 0.85)];
            } catch (err) {
              console.error('Downscale failed', err);
              webpPages = [cleanUri];
            }

            // Generate tiny ~12KB 360px WebP thumbnail in parallel with main image upload so Vault grid renders in <150ms!
            const thumbPromise = (async (): Promise<string | undefined> => {
              try {
                const tinyThumb = await createFastThumbnailBlob(webpPages[0] || cleanUri, 360, 0.72);
                if (tinyThumb) {
                  return await uploadBlobToStorage(
                    tinyThumb,
                    `vault/${selectedSpaceId}/thumb_${Date.now()}-${Math.random().toString(36).substring(7)}.webp`
                  );
                }
              } catch { /* fallback to publicUrl */ }
              return undefined;
            })();

            const mainUploadTask = (async () => {
              const results: string[] = [];
              for (let p = 0; p < webpPages.length; p++) {
                const pageUri = webpPages[p];
                const ext = pageUri.startsWith('data:image/webp') ? 'webp' : 'jpg';
                results.push(await uploadImageToStorage(
                  pageUri,
                  `vault/${selectedSpaceId}/${Date.now()}-${p}-${Math.random().toString(36).substring(7)}.${ext}`
                ));
                if (effectiveTarget === 'local') {
                  try {
                    await saveLocalDeviceFile(currentSpace?.title || 'General', `shared_${Date.now()}_${currentIdx}_${p + 1}.${ext}`, pageUri);
                  } catch (err) {
                    console.warn("Local save failed in SharedFileHandler:", err);
                  }
                }
              }
              return results;
            })();

            const [uploadedPages, uploadedThumbUrl] = await Promise.all([mainUploadTask, thumbPromise]);

            const publicUrl = uploadedPages[0];
            const docThumbnailUrl: string | undefined = uploadedThumbUrl || uploadedPages[0];
            const docPages: string[] | undefined = uploadedPages.length > 1 ? uploadedPages : undefined;

            const imageFileSize = webpPages[0]?.startsWith('data:')
              ? Math.round((webpPages[0].length * 3) / 4)
              : (correspondingBlob?.blob instanceof Blob ? correspondingBlob.blob.size : undefined);

            const customBase = getCustomBaseName(currentIdx - 1);
            addDocument(selectedSpaceId, {
              shelfId: targetShelfId,
              folderId: effectiveFolderId || undefined,
              url: publicUrl,
              thumbnailUrl: docThumbnailUrl,
              pages: docPages,
              title: customBase || 'מסמך ששותף',
              type: 'image',
              addedBy: user?.id || 'me',
              storageTarget: effectiveTarget as 'cloud' | 'local' | 'gdrive',
              fileSize: imageFileSize
            });
          }
        }

        const request = indexedDB.open('MySpaceDB', 1);
        request.onsuccess = (e: any) => {
          const db = e.target.result;
          const tx = db.transaction('sharedFiles', 'readwrite');
          tx.objectStore('sharedFiles').delete('latest_shared');
        };

        // Optimistic state in SpacesContext is ALREADY updated immediately; wait briefly (max 1.2s) for Firestore ACK
        // so the modal closes snappily without freezing on slow cellular round-trips!
        if (selectedSpaceId && waitForSpaceWrites) {
          await Promise.race([
            waitForSpaceWrites(selectedSpaceId),
            new Promise<void>((resolve) => setTimeout(resolve, 1200)),
          ]);
        }

        setIsProcessing(false);
        setIsModalOpen(false);
        setSharedFiles([]);
        clearAllShareStores();
        const targetUrl = `/space/${selectedSpaceId}?tab=documents${targetShelfId && targetShelfId !== '__new__' ? `&shelfId=${targetShelfId}` : ''}${effectiveFolderId ? `&folderId=${effectiveFolderId}` : ''}`;
        router.push(targetUrl);
        return;
      } else if (routeDestination === 'contract_ledger') {
        const targetLedger = spaceContractLedgers.find((l) => l.id === selectedContractLedgerId);
        if (!targetLedger) {
          setIsProcessing(false);
          alert('יש לבחור כרטיסיית הסכם / שכירות לפני השמירה.');
          return;
        }

        setUploadProgress({ current: 0, total: sharedFiles.length });
        let runningLedger: ContractLedger = {
          ...targetLedger,
          attachments: [...(targetLedger.attachments || [])],
        };
        const actorName = (user as any)?.name || (user as any)?.displayName || 'מנהל המרחב';

        for (let i = 0; i < sharedFiles.length; i++) {
          if (isCancelledRef.current) break;
          setUploadProgress({ current: i + 1, total: sharedFiles.length });
          const cleanUri = sharedFiles[i].replace(/^"|"$/g, '');
          const correspondingBlob = sharedBlobs[i];
          const rawName = correspondingBlob?.name || correspondingBlob?.blob?.name || `shared_${Date.now()}_${i + 1}`;
          const customBase = getCustomBaseName(i);
          const rawExtMatch = rawName.match(/(\.[a-z0-9]{2,5})$/i);
          const effectiveContractFileName = customBase
            ? `${customBase}${rawExtMatch ? rawExtMatch[1] : ''}`
            : rawName;

          let fileObj: File;
          if (correspondingBlob?.blob instanceof File && !customBase) {
            fileObj = correspondingBlob.blob;
          } else if (correspondingBlob?.blob instanceof Blob) {
            fileObj = new File([correspondingBlob.blob], effectiveContractFileName, {
              type: correspondingBlob.type || correspondingBlob.blob.type || 'application/octet-stream',
            });
          } else {
            const fetchedBlob = await fetch(cleanUri).then((r) => r.blob());
            const inferredExt = fetchedBlob.type.includes('pdf')
              ? 'pdf'
              : fetchedBlob.type.includes('video')
                ? 'mp4'
                : fetchedBlob.type.includes('image')
                  ? 'jpg'
                  : 'bin';
            const fallbackName = effectiveContractFileName.includes('.') ? effectiveContractFileName : `${effectiveContractFileName}.${inferredExt}`;
            fileObj = new File([fetchedBlob], fallbackName, {
              type: fetchedBlob.type || 'application/octet-stream',
            });
          }

          const createdAtt = await uploadAndAttachFileToContractLedger({
            spaceId: selectedSpaceId,
            ledger: runningLedger,
            file: fileObj,
            kind: contractAttachmentKind,
            uploadedBy: user?.id || 'me',
            uploadedByName: actorName,
            onStage: (stage) => setUploadStage(stage),
            onProgress: (pct) => setUploadPercent(pct),
          });
          runningLedger = {
            ...runningLedger,
            attachments: [createdAtt, ...(runningLedger.attachments || [])],
          };
        }

        try {
          const request = indexedDB.open('MySpaceDB', 1);
          request.onsuccess = (e: any) => {
            const db = e.target.result;
            const tx = db.transaction('sharedFiles', 'readwrite');
            tx.objectStore('sharedFiles').delete('latest_shared');
          };
        } catch {}

        setIsProcessing(false);
        setIsModalOpen(false);
        setSharedFiles([]);
        clearAllShareStores();
        router.push(
          `/space/${selectedSpaceId}?tab=finance&mode=contracts&ledgerId=${encodeURIComponent(targetLedger.id)}&contractTab=docs`
        );
        return;
      } else if (routeDestination === 'fileshare') {
        const currentSpace = activeSpaces.find((s: any) => s.id === selectedSpaceId);
        const existingItems: FileShareItem[] = Array.isArray(currentSpace?.fileShareItems)
          ? [...currentSpace.fileShareItems]
          : [];

        setUploadProgress({ current: 0, total: sharedFiles.length });
        let currentIdx = 0;
        const newFileItems: FileShareItem[] = [];

        for (const dataUri of sharedFiles) {
          currentIdx++;
          setUploadProgress({ current: currentIdx, total: sharedFiles.length });
          const cleanUri = dataUri.replace(/^"|"$/g, '');
          const correspondingBlob = sharedBlobs[currentIdx - 1];
          const rawName = correspondingBlob?.name || correspondingBlob?.blob?.name || '';
          const lowerName = rawName.toLowerCase();
          const lowerMimeFs = (correspondingBlob?.type || correspondingBlob?.blob?.type || '').toLowerCase();
          const isCad = /\.(dwg|dwfx|dwf|dxf)$/i.test(lowerName) || cleanUri.includes('dwfx') || cleanUri.includes('dwg') || cleanUri.includes('dxf');
          const isArchiveFs =
            /\.(zip|rar|7z)$/i.test(lowerName) ||
            lowerMimeFs.includes('zip') ||
            lowerMimeFs.includes('rar') ||
            lowerMimeFs.includes('7z');
          const isOffice =
            /\.(docx?|xlsx?|pptx?|csv|txt|rtf)$/i.test(lowerName) ||
            lowerMimeFs.includes('msword') ||
            lowerMimeFs.includes('wordprocessingml') ||
            lowerMimeFs.includes('ms-excel') ||
            lowerMimeFs.includes('spreadsheetml') ||
            lowerMimeFs.includes('ms-powerpoint') ||
            lowerMimeFs.includes('presentationml') ||
            lowerMimeFs.includes('rtf');

          const isPdf = !isCad && !isOffice && !isArchiveFs && Boolean(
            (correspondingBlob?.blob && (correspondingBlob.blob.type === 'application/pdf' || correspondingBlob.blob.name?.toLowerCase().endsWith('.pdf'))) ||
            correspondingBlob?.type === 'application/pdf' ||
            correspondingBlob?.name?.toLowerCase().endsWith('.pdf') ||
            cleanUri.toLowerCase().includes('.pdf') ||
            cleanUri.startsWith('data:application/pdf')
          );

          let fileUrl = '';
          let thumbUrl: string | undefined = undefined;
          let pagesArr: string[] | undefined = undefined;
          let calculatedSize = 0;
          let savedAsRawPdf = false;
          let assignedFileType: 'pdf' | 'image' | 'doc' | 'sheet' | 'video' | 'other' = 'image';
          const isVideoFs = isVideoFile(correspondingBlob?.blob || rawName || cleanUri, correspondingBlob?.type);

          if (isVideoFs) {
            const blobToUpload = (correspondingBlob?.blob instanceof Blob)
              ? correspondingBlob.blob
              : await fetch(cleanUri).then(r => r.blob()).catch(() => null);

            if (blobToUpload) {
              const vidRes = await uploadAndCompressVideo(blobToUpload, {
                targetFolder: 'fileshare',
                spaceId: selectedSpaceId,
                fileName: rawName || 'video.mp4',
                onStage: (stage) => setUploadStage(stage),
                onProgress: (pct) => setUploadPercent(pct),
              });
              fileUrl = vidRes.url;
              thumbUrl = vidRes.thumbnailUrl;
              calculatedSize = vidRes.compressedBytes;
            } else {
              fileUrl = cleanUri;
            }
            assignedFileType = 'video';
          } else if (isCad || isOffice || isArchiveFs) {
            // Direct native binary upload for CAD, Office and Archive files into FileShare
            const blobToUpload = (correspondingBlob?.blob instanceof Blob)
              ? correspondingBlob.blob
              : await fetch(cleanUri).then(r => r.blob()).catch(() => null);

            const extMatch = lowerName.match(/\.(dwg|dwfx|dwf|dxf|zip|rar|7z|docx?|xlsx?|pptx?|csv|txt|rtf)$/i);
            const fallbackMimeExtFs = lowerMimeFs.includes('wordprocessingml')
              ? 'docx'
              : lowerMimeFs.includes('msword')
                ? 'doc'
                : lowerMimeFs.includes('spreadsheetml')
                  ? 'xlsx'
                  : lowerMimeFs.includes('ms-excel')
                    ? 'xls'
                    : lowerMimeFs.includes('presentationml')
                      ? 'pptx'
                      : lowerMimeFs.includes('zip')
                        ? 'zip'
                        : lowerMimeFs.includes('rar')
                          ? 'rar'
                          : lowerMimeFs.includes('7z')
                            ? '7z'
                            : (isCad ? 'dwfx' : 'bin');
            const ext = extMatch ? extMatch[1].toLowerCase() : fallbackMimeExtFs;
            calculatedSize = blobToUpload ? blobToUpload.size : 0;
            if (blobToUpload) {
              fileUrl = await uploadBlobToStorage(
                blobToUpload,
                `fileshare/${selectedSpaceId}/${Date.now()}-${currentIdx}-${Math.random().toString(36).substring(7)}.${ext}`
              );
            } else {
              fileUrl = cleanUri;
            }
            assignedFileType = isOffice ? 'doc' : 'other';
          } else if (isPdf) {
            assignedFileType = 'pdf';
            const blobToUpload = (correspondingBlob?.blob instanceof Blob)
              ? correspondingBlob.blob
              : await fetch(cleanUri).then(r => r.blob()).catch(() => null);

            if (blobToUpload) {
              setUploadStage('🔍 בודק מבנה, וקטורים וחתימות ב-PDF...');
              setUploadPercent(0);
              const cacheKey = `${correspondingBlob?.name || cleanUri}_${blobToUpload.size}`;
              let buffer: ArrayBuffer;
              let analysis: Awaited<ReturnType<typeof analyzePdfStructure>>;
              const prePromise = preAnalyzedPdfRef.current.get(cacheKey);
              if (prePromise) {
                const pre = await prePromise;
                buffer = pre.buffer;
                analysis = pre.analysis;
              } else {
                buffer = await blobToUpload.arrayBuffer();
                analysis = await analyzePdfStructure(buffer);
              }
              const isOriginalSignedOrVector = isTrueOriginalPdf(analysis, blobToUpload.size);
              const isSinglePageBlueprint = (analysis.pageCount === 1 && blobToUpload.size > 2 * 1024 * 1024);
              const shouldRetainRawPdf = isOriginalSignedOrVector || isSinglePageBlueprint;

              if (shouldRetainRawPdf) {
                savedAsRawPdf = true;
                calculatedSize = blobToUpload.size;
                setUploadStage(`☁️ מעלה PDF מקורי לקיר השיתוף (${(blobToUpload.size / (1024 * 1024)).toFixed(1)} MB)...`);

                // Parallel: Upload Raw PDF (resumable with live %) + Page-1 Thumbnail ONLY (fixes slow extractPdfPages!)
                const rawUploadPromise = uploadBlobToStorage(
                  blobToUpload,
                  `fileshare/${selectedSpaceId}/${Date.now()}-${currentIdx}-${Math.random().toString(36).substring(7)}.pdf`,
                  (pct) => setUploadPercent(pct)
                );
                const thumbPromise = (async (): Promise<string | undefined> => {
                  try {
                    const thumbDataUrl = await generatePdfFirstPageThumbnail(blobToUpload, 800, 0.80);
                    if (thumbDataUrl) {
                      return await uploadImageToStorage(
                        thumbDataUrl,
                        `fileshare/${selectedSpaceId}/thumb_${Date.now()}-${currentIdx}.webp`
                      );
                    }
                  } catch (pdfThumbErr) {
                    console.warn('Failed generating PDF thumbnail for fileshare item:', pdfThumbErr);
                  }
                  return undefined;
                })();

                const [rawUrl, uploadedThumb] = await Promise.all([rawUploadPromise, thumbPromise]);
                fileUrl = rawUrl;
                thumbUrl = uploadedThumb;
                setUploadPercent(100);
                if (rawUrl) {
                  setCachedPdfBytes(rawUrl, new Uint8Array(buffer)).catch(() => {});
                }
              } else {
                // Wrapped Raster Scan: Convert all pages to optimized WebP!
                savedAsRawPdf = false;
                const webpPages = await extractPdfPages(blobToUpload, 2000, 0.85);
                if (webpPages && webpPages.length > 0) {
                  calculatedSize = webpPages.reduce((acc, p) => acc + dataUrlBytes(p), 0);
                  const uploadedPages: string[] = new Array(webpPages.length);
                  const CONCURRENCY_LIMIT = 3;
                  for (let i = 0; i < webpPages.length; i += CONCURRENCY_LIMIT) {
                    const chunk = webpPages.slice(i, i + CONCURRENCY_LIMIT);
                    const chunkResults = await Promise.all(
                      chunk.map((pageUri, idxInChunk) => {
                        const pageIndex = i + idxInChunk;
                        return uploadImageToStorage(
                          pageUri,
                          `fileshare/${selectedSpaceId}/${Date.now()}-${currentIdx}-p${pageIndex}-${Math.random().toString(36).substring(7)}.webp`
                        );
                      })
                    );
                    chunkResults.forEach((url, idxInChunk) => {
                      uploadedPages[i + idxInChunk] = url;
                    });
                  }
                  fileUrl = uploadedPages[0];
                  thumbUrl = uploadedPages[0];
                  pagesArr = uploadedPages;
                } else {
                  savedAsRawPdf = true;
                  calculatedSize = blobToUpload.size;
                  fileUrl = await uploadBlobToStorage(
                    blobToUpload,
                    `fileshare/${selectedSpaceId}/${Date.now()}-${currentIdx}-${Math.random().toString(36).substring(7)}.pdf`
                  );
                }
              }
            } else {
              fileUrl = cleanUri;
            }
          } else {
            // Image
            let compressedUri = cleanUri;
            try {
              compressedUri = await downscaleBase64(cleanUri, 1500, 0.85);
            } catch (err) {
              console.error('Downscale failed', err);
            }
            calculatedSize = compressedUri.startsWith('data:') ? Math.round((compressedUri.length * 3) / 4) : 0;
            const ext = compressedUri.startsWith('data:image/webp') ? 'webp' : 'jpg';
            fileUrl = await uploadImageToStorage(
              compressedUri,
              `fileshare/${selectedSpaceId}/${Date.now()}-${currentIdx}-${Math.random().toString(36).substring(7)}.${ext}`
            );
            thumbUrl = fileUrl;
          }

          const customBaseFs = getCustomBaseName(currentIdx - 1);
          const fallbackName = customBaseFs || rawName || (isCad ? `שרטוט_${currentIdx}.dwfx` : isOffice ? `מסמך_${currentIdx}.docx` : isArchiveFs ? `ארכיון_${currentIdx}.zip` : isPdf ? `מסמך ששותף ${currentIdx}` : `תמונה ששותפה ${currentIdx}`);
          const baseName = fallbackName.replace(/\.(dwg|dwfx|dwf|dxf|zip|rar|7z|docx?|xlsx?|pptx?|csv|txt|rtf|pdf|webp|jpg|jpeg|png)$/i, '');
          const directExtMatch = rawName.match(/\.(dwg|dwfx|dwf|dxf|zip|rar|7z|docx?|xlsx?|pptx?|csv|txt|rtf)$/i);
          const directExt = directExtMatch
            ? directExtMatch[0].toLowerCase()
            : isCad
              ? '.dwfx'
              : lowerMimeFs.includes('wordprocessingml')
                ? '.docx'
                : lowerMimeFs.includes('msword')
                  ? '.doc'
                  : lowerMimeFs.includes('spreadsheetml')
                    ? '.xlsx'
                    : lowerMimeFs.includes('zip')
                      ? '.zip'
                      : isArchiveFs
                        ? '.zip'
                        : '.docx';
          const finalFileName = (isCad || isOffice || isArchiveFs)
            ? (customBaseFs ? `${baseName}${directExt}` : (rawName || `${baseName}${directExt}`))
            : isPdf
              ? (savedAsRawPdf ? `${baseName}.pdf` : `${baseName}.webp`)
              : `${baseName}.webp`;

          newFileItems.push({
            id: `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            spaceId: selectedSpaceId,
            name: finalFileName,
            type: 'file',
            url: fileUrl,
            thumbnailUrl: thumbUrl,
            pages: pagesArr,
            fileType: assignedFileType,
            size: calculatedSize,
            parentId: selectedFolderId || null,
            createdAt: Date.now(),
            createdBy: user?.id || 'me',
            creatorName: user?.realName || user?.nickname || 'שותף',
            allowedPartners: [],
          });
        }

        if (newFileItems.length > 0 && typeof updateFileShareItems === 'function') {
          await updateFileShareItems(selectedSpaceId, [...existingItems, ...newFileItems]);
        }

        try {
          const request = indexedDB.open('MySpaceDB', 1);
          request.onsuccess = (e: any) => {
            const db = e.target.result;
            if (db.objectStoreNames.contains('sharedFiles')) {
              const tx = db.transaction('sharedFiles', 'readwrite');
              tx.objectStore('sharedFiles').delete('latest_shared');
            }
          };
        } catch (e) {}

        setIsModalOpen(false);
        setIsProcessing(false);
        setSharedFiles([]);
        clearAllShareStores();
        router.push('/space/' + selectedSpaceId);
        return;
      } else if (routeDestination === 'attach_existing') {
        // Prepare queue with converted WebP pages right away so OCR and thumbnail work immediately without raw PDF issues
        const queue: ScannedReceiptInput[] = [];
        for (let idx = 0; idx < sharedFiles.length; idx++) {
          const rawUri = sharedFiles[idx].replace(/^"|"$/g, '');
          const correspondingBlob = sharedBlobs[idx];
          const isPdf = Boolean(
            (correspondingBlob?.blob && (correspondingBlob.blob.type === 'application/pdf' || correspondingBlob.blob.name?.toLowerCase().endsWith('.pdf'))) ||
            correspondingBlob?.type === 'application/pdf' ||
            correspondingBlob?.name?.toLowerCase().endsWith('.pdf') ||
            rawUri.toLowerCase().includes('.pdf') ||
            rawUri.startsWith('data:application/pdf')
          );

          let webpPages: string[] | undefined = undefined;
          let rawPdfBlobToKeep: Blob | undefined = undefined;

          if (idx === 0 && sharedFiles.length === 1 && sharedAllPages && sharedAllPages.length > 1) {
            webpPages = sharedAllPages;
          } else if (isPdf) {
            try {
              const blobSource = (correspondingBlob?.blob instanceof Blob)
                ? correspondingBlob.blob
                : await fetch(rawUri).then(r => r.blob()).catch(() => null);

              if (blobSource) {
                webpPages = await extractPdfPages(blobSource, 1500, 0.85);
                const buffer = await blobSource.arrayBuffer();
                const analysis = await analyzePdfStructure(buffer);
                if (isTrueOriginalPdf(analysis, blobSource.size)) {
                  rawPdfBlobToKeep = blobSource;
                }
              }
            } catch (pdfErr) {
              console.warn('PDF extraction for attach_existing queue failed:', pdfErr);
            }
          }

          queue.push({
            url: (webpPages && webpPages.length > 0) ? webpPages[0] : rawUri,
            pages: (webpPages && webpPages.length > 1) ? webpPages : undefined,
            rawPdfBlob: rawPdfBlobToKeep
          });
        }

        const request = indexedDB.open('MySpaceDB', 1);
        request.onsuccess = (e: any) => {
          const db = e.target.result;
          if (db.objectStoreNames.contains('sharedFiles')) {
            const tx = db.transaction('sharedFiles', 'readwrite');
            tx.objectStore('sharedFiles').delete('latest_shared');
          }
        };

        setIsModalOpen(false);
        setIsProcessing(false);
        setSharedFiles([]);
        setAttachQueueState({ spaceId: selectedSpaceId, queue });
      } else {
        // Direct route: save primary and allPages for page-by-page review and OCR
        try {
          let convertedPrimary = sharedFiles[0];
          let convertedPages = sharedAllPages && sharedAllPages.length > 0 ? sharedAllPages : sharedFiles;
          let rawPdfBlobToKeep: Blob | undefined = undefined;

          // Check if the primary file is a PDF (Blob instance or data URI or filename)
          const correspondingBlob = sharedBlobs[0];
          const rawUri = (sharedFiles[0] || '').replace(/^"|"$/g, '');
          const isPdf = Boolean(
            (correspondingBlob?.blob && (correspondingBlob.blob.type === 'application/pdf' || correspondingBlob.blob.name?.toLowerCase().endsWith('.pdf'))) ||
            correspondingBlob?.type === 'application/pdf' ||
            correspondingBlob?.name?.toLowerCase().endsWith('.pdf') ||
            rawUri.toLowerCase().includes('.pdf') ||
            rawUri.startsWith('data:application/pdf') ||
            (correspondingBlob?.blob instanceof Blob && correspondingBlob.blob.type === 'application/pdf')
          );

          if (isPdf) {
            try {
              const blobSource = (correspondingBlob?.blob instanceof Blob)
                ? correspondingBlob.blob
                : await fetch(rawUri).then(r => r.blob()).catch(() => null);

              if (blobSource) {
                const extracted = await extractPdfPages(blobSource, 1500, 0.85);
                if (extracted && extracted.length > 0) {
                  convertedPrimary = extracted[0];
                  convertedPages = extracted;
                }
                const buffer = await blobSource.arrayBuffer();
                const analysis = await analyzePdfStructure(buffer);
                if (isTrueOriginalPdf(analysis, blobSource.size)) {
                  rawPdfBlobToKeep = blobSource;
                }
              }
            } catch (pdfErr) {
              console.warn('PDF extraction for direct route failed:', pdfErr);
            }
          }

          const pendingExpensePayload = {
            primary: convertedPrimary,
            allPages: convertedPages,
            files: convertedPages,
            rawPdfBlob: rawPdfBlobToKeep,
            spaceId: selectedSpaceId,
            skipOcr: routeDestination === 'direct_manual'
          };

          // 1. In-memory storage on window (0ms, no quota limits, passes raw Blob directly)
          if (typeof window !== 'undefined') {
            (window as any).__SMARTSHARE_PENDING_SHARED_EXPENSE__ = pendingExpensePayload;
          }

          // 2. Dedicated IndexedDB SmartShareSharedBlobsDB (handles Blobs without memory/quota limits)
          try {
            const blobDbReq = indexedDB.open('SmartShareSharedBlobsDB', 1);
            blobDbReq.onupgradeneeded = (e: any) => {
              if (!e.target.result.objectStoreNames.contains('blobs')) {
                e.target.result.createObjectStore('blobs');
              }
            };
            blobDbReq.onsuccess = (e: any) => {
              const db = e.target.result;
              if (db.objectStoreNames.contains('blobs')) {
                const tx = db.transaction('blobs', 'readwrite');
                tx.objectStore('blobs').put(pendingExpensePayload, 'pending_expense');
              }
            };
          } catch(e) {}

          // 3. Fallbacks to MySpaceDB and localStorage
          try {
            const dbReq = indexedDB.open('MySpaceDB', 1);
            dbReq.onupgradeneeded = (e: any) => {
              if (!e.target.result.objectStoreNames.contains('sharedFiles')) {
                e.target.result.createObjectStore('sharedFiles');
              }
            };
            dbReq.onsuccess = (e: any) => {
              const db = e.target.result;
              if (db.objectStoreNames.contains('sharedFiles')) {
                const tx = db.transaction('sharedFiles', 'readwrite');
                tx.objectStore('sharedFiles').put(pendingExpensePayload, 'latest_shared');
              }
            };
          } catch(e) {}

          try {
            localStorage.setItem('smartshare_latest_shared_backup', JSON.stringify({ primary: convertedPrimary, allPages: convertedPages, files: convertedPages }));
          } catch(e) {}

          // 4. Dispatch instant CustomEvent in case target space is already open
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('smartshare:trigger_shared_expense', { detail: pendingExpensePayload }));
          }
        } catch(e) {
          console.warn('Direct expense handover error:', e);
        }

        setIsModalOpen(false);
        setIsProcessing(false);
        router.push('/space/' + selectedSpaceId + '?addExpense=true&triggerOcr=true');
      }
    } catch (e: any) {
        console.error(e);
        alert('שגיאה מפורטת: ' + (e.message || e.toString()));
        setIsProcessing(false);
      }
  };

  return (
    <>
      {/* Instant HUD Banner when external share is receiving (<50ms feedback) */}
      {isReceivingShare && !isModalOpen && (
        <div style={{
          position: 'fixed',
          top: '16px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 100008,
          background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 100%)',
          color: '#ffffff',
          padding: '10px 20px',
          borderRadius: '30px',
          boxShadow: '0 10px 25px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.15)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          direction: 'rtl',
          fontSize: '0.9rem',
          fontWeight: 700,
          animation: 'pulse 1.5s infinite ease-in-out'
        }}>
          <span style={{ fontSize: '1.2rem' }}>📥</span>
          <span>קולט קובץ ששותף... אנא המתן רגע</span>
          <div style={{
            width: '14px',
            height: '14px',
            border: '2px solid rgba(255,255,255,0.3)',
            borderTopColor: '#38bdf8',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite'
          }} />
        </div>
      )}
      {/* Chrome Version Assistance Modal when Android Chrome drops share payload */}
      {showChromeUpdateModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.75)', zIndex: 100001,
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.25rem',
          backdropFilter: 'blur(4px)'
        }}>
          <div style={{
            background: '#ffffff', borderRadius: '20px', padding: '1.75rem',
            width: '100%', maxWidth: '420px', boxShadow: '0 20px 40px rgba(0,0,0,0.3)',
            direction: 'rtl', textAlign: 'center', border: '1px solid #e2e8f0'
          }}>
            <div style={{
              width: '56px', height: '56px', borderRadius: '50%', background: '#eff6ff',
              display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem auto',
              fontSize: '1.8rem'
            }}>
              🚀
            </div>

            <h3 style={{ margin: '0 0 0.5rem 0', color: '#1e293b', fontSize: '1.25rem', fontWeight: '800' }}>
              עדכון קל בדפדפן Chrome נדרש
            </h3>

            <p style={{ fontSize: '0.9rem', color: '#64748b', lineHeight: '1.5', margin: '0 0 1.25rem 0' }}>
              בגרסת ה-Chrome הנוכחית במכשיר שלך ישנה חסימת אבטחה של גוגל לשיתוף קבצים חיצוניים.
              <br /><br />
              <strong>גוגל כבר שחררה עדכון שפותר את זה!</strong> עדכן את כרום בלחיצה אחת, והשיתוף יעבוד מיד וחלק.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <a
                href="market://details?id=com.android.chrome"
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
                  padding: '0.85rem', borderRadius: '12px',
                  background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                  color: '#ffffff', fontWeight: 'bold', textDecoration: 'none',
                  fontSize: '0.95rem', boxShadow: '0 4px 12px rgba(37, 99, 235, 0.3)'
                }}
              >
                <span>🌐</span> עדכן את Google Chrome כעת
              </a>

              {/* Direct fallback to pick the shared file manually right now */}
              <label
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
                  padding: '0.85rem', borderRadius: '12px', border: '1px solid #cbd5e1',
                  background: '#f8fafc', color: '#334155', fontWeight: 'bold', cursor: 'pointer',
                  fontSize: '0.9rem'
                }}
              >
                <span>📂</span> בחר את הקובץ ידנית בינתיים
                <input
                  type="file"
                  multiple
                  accept="*/*,image/*,video/*,.mp4,.mov,.webm,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.zip,.rar,.7z,.dwg,.dxf,.dwf,.dwfx"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const fl = e.target.files;
                    if (fl && fl.length > 0) {
                      const filesArray = Array.from(fl);
                      const base64List = await Promise.all(filesArray.map((file) => {
                        return new Promise<string>((resolve) => {
                          const reader = new FileReader();
                          reader.onloadend = () => resolve(reader.result as string);
                          reader.readAsDataURL(file);
                        });
                      }));
                      setShowChromeUpdateModal(false);
                      processFoundFiles(base64List, 'MANUAL_FALLBACK');
                    }
                  }}
                />
              </label>

              <button
                onClick={() => setShowChromeUpdateModal(false)}
                style={{
                  background: 'transparent', border: 'none', color: '#94a3b8',
                  padding: '0.5rem', cursor: 'pointer', fontSize: '0.85rem', marginTop: '0.25rem'
                }}
              >
                הבנתי, סגור
              </button>
            </div>
          </div>
        </div>
      )}

      {isModalOpen && (
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.75)', zIndex: 100005,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem',
        backdropFilter: 'blur(6px)'
      }}>
        <div style={{
          background: '#ffffff', borderRadius: '24px', padding: '1.5rem',
          width: '100%', maxWidth: '420px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
          maxHeight: '92vh', overflowY: 'auto', border: '1px solid #f1f5f9', direction: 'rtl'
        }}>
          {/* Header Banner */}
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            background: 'linear-gradient(135deg, #4f46e5 0%, #3b82f6 100%)',
            color: '#fff', padding: '0.65rem 0.95rem', borderRadius: '14px',
            marginBottom: '1.25rem', boxShadow: '0 4px 14px rgba(79, 70, 229, 0.28)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span style={{ fontSize: '1.3rem' }}>📥</span>
              <div>
                <div style={{ fontSize: '0.9rem', fontWeight: '800', letterSpacing: '-0.01em' }}>
                  קליטת שיתוף <span style={{ fontSize: '0.72rem', opacity: 0.85, fontWeight: 'normal' }}>{APP_VERSION}</span>
                </div>
                <div style={{ fontSize: '0.74rem', opacity: 0.92 }}>
                  {routeDestination === 'personal' 
                    ? 'מחסן אישי פרטי (ללא OCR)' 
                    : (displayedSpaces.find((s:any) => s.id === selectedSpaceId)?.title || 'בחר פרויקט')}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.72rem', background: 'rgba(255,255,255,0.22)', padding: '0.25rem 0.55rem', borderRadius: '20px', fontWeight: '800' }}>
                {sharedAllPages && sharedAllPages.length > 1 ? `${sharedAllPages.length} עמודים` : `${sharedFiles.length} ${sharedFiles.length > 1 ? 'קבצים' : 'קובץ'}`}
              </span>
              <button
                type="button"
                onClick={handleCancelShare}
                title="סגור ללא שמירה"
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  borderRadius: '50%',
                  width: '28px',
                  height: '28px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: '0.9rem',
                  fontWeight: 'bold'
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Document Preview Thumbnails */}
          {sharedFiles.length > 0 && (
            <div style={{ 
              marginBottom: '1.25rem', borderRadius: '12px', height: '90px', 
              backgroundColor: '#f8fafc', border: '1px solid #e2e8f0',
              display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem', overflowX: 'auto' 
            }}>
              {sharedFiles.slice(0, 3).map((uri, idx) => {
                const blobItem = sharedBlobs[idx];
                const isVidThumb = isVideoFile(blobItem?.blob || blobItem?.name || uri, blobItem?.type);
                const isPdf = !isVidThumb && Boolean(
                  blobItem?.type === 'application/pdf' ||
                  blobItem?.blob?.type === 'application/pdf' ||
                  blobItem?.name?.toLowerCase().endsWith('.pdf') ||
                  uri.toLowerCase().includes('.pdf') ||
                  uri.startsWith('data:application/pdf')
                );
                const fileSize = blobItem?.blob?.size || blobItem?.size;
                const fileName = blobItem?.name || blobItem?.blob?.name || (isVidThumb ? 'סרטון וידאו' : 'קובץ PDF');
                if (isVidThumb) {
                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.55rem',
                        height: '72px',
                        padding: '0.35rem 0.65rem',
                        borderRadius: '10px',
                        background: '#fae8ff',
                        border: '1px solid #f0abfc',
                        flexShrink: 0,
                      }}
                    >
                      <video
                        src={uri}
                        muted
                        playsInline
                        preload="metadata"
                        style={{ height: '60px', width: '60px', objectFit: 'cover', borderRadius: '8px', background: '#000' }}
                      />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'right' }}>
                        <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#86198f' }}>🎬 סרטון וידאו</span>
                        <span style={{ fontSize: '0.7rem', color: '#6b21a8', maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fileName}</span>
                        {fileSize ? <span style={{ fontSize: '0.67rem', color: '#7e22ce', fontWeight: 700 }}>{(fileSize / (1024 * 1024)).toFixed(1)} MB (יידחס בענן)</span> : null}
                      </div>
                    </div>
                  );
                }
                return isPdf ? (
                  <div
                    key={idx}
                    onClick={() => setZoomedIndex(idx)}
                    style={{
                      height: '100%',
                      minWidth: '85px',
                      maxWidth: '120px',
                      flexShrink: 0,
                      borderRadius: '8px',
                      border: '1.5px solid #fca5a5',
                      background: 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '4px',
                      cursor: 'zoom-in',
                      boxShadow: '0 2px 4px rgba(239, 68, 68, 0.12)'
                    }}
                    title="לחץ לתצוגה מוגדלת"
                  >
                    <span style={{ fontSize: '1.4rem' }}>📄</span>
                    <span style={{ fontSize: '0.62rem', fontWeight: 900, color: '#b91c1c', marginTop: '2px' }}>
                      PDF
                    </span>
                    <span style={{ fontSize: '0.55rem', color: '#7f1d1d', maxWidth: '80px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {fileSize ? (fileSize / (1024 * 1024)).toFixed(1) + ' MB' : fileName}
                    </span>
                  </div>
                ) : (
                  <img 
                    key={idx} 
                    src={uri} 
                    alt="Preview" 
                    style={{ height: '100%', width: '70px', flexShrink: 0, objectFit: 'cover', cursor: 'zoom-in', borderRadius: '8px', border: '1px solid #cbd5e1' }} 
                    onClick={() => setZoomedIndex(idx)}
                  />
                );
              })}
              {sharedFiles.length > 3 && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', minWidth: '65px', backgroundColor: '#e2e8f0', borderRadius: '8px', fontWeight: '800', fontSize: '0.85rem', color: '#475569' }}>
                  +{sharedFiles.length - 3}
                </div>
              )}
              {sharedAllPages && sharedAllPages.length > 1 && (
                <div style={{ fontSize: '0.72rem', color: '#4f46e5', fontWeight: '700', padding: '0 0.4rem', whiteSpace: 'nowrap' }}>
                  מסמך מרובה עמודים ({sharedAllPages.length})
                </div>
              )}
            </div>
          )}

          {/* STEP 1: Top-Level Destination Switcher */}
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={{ fontSize: '0.82rem', fontWeight: '800', color: '#475569', marginBottom: '0.45rem', display: 'block' }}>
              לאן לשמור את הקובץ?
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', background: '#f1f5f9', padding: '0.25rem', borderRadius: '12px' }}>
              <button
                type="button"
                onClick={() => {
                  if (routeDestination === 'personal') {
                    if (spaceHasVault) setRouteDestination('vault');
                    else if (spaceHasFinance) setRouteDestination(sharedFiles.length > 1 ? 'inbox' : 'direct');
                  }
                }}
                style={{
                  padding: '0.65rem 0.5rem', borderRadius: '10px', border: 'none',
                  background: routeDestination !== 'personal' ? '#ffffff' : 'transparent',
                  color: routeDestination !== 'personal' ? '#1e293b' : '#64748b',
                  fontWeight: routeDestination !== 'personal' ? '800' : '600',
                  fontSize: '0.85rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem',
                  boxShadow: routeDestination !== 'personal' ? '0 2px 6px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>🏠</span> לפרויקט
              </button>
              <button
                type="button"
                onClick={() => setRouteDestination('personal')}
                style={{
                  padding: '0.65rem 0.5rem', borderRadius: '10px', border: 'none',
                  background: routeDestination === 'personal' ? '#ffffff' : 'transparent',
                  color: routeDestination === 'personal' ? '#1e293b' : '#64748b',
                  fontWeight: routeDestination === 'personal' ? '800' : '600',
                  fontSize: '0.85rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem',
                  boxShadow: routeDestination === 'personal' ? '0 2px 6px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>📥</span> למחסן אישי
              </button>
            </div>
          </div>

          {/* IF PERSONAL INBOX: Simple, Zero Clutter Info */}
          {routeDestination === 'personal' && (
            <div style={{ 
              background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '14px', 
              padding: '1rem', marginBottom: '1.25rem', textAlign: 'right' 
            }}>
              <div style={{ fontWeight: '800', color: '#1e293b', fontSize: '0.9rem', marginBottom: '0.25rem' }}>
                🔒 מחסן מיון אישי פרטי
              </div>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b', lineHeight: '1.45' }}>
                הקובץ יישמר במחסן האישי שלך בענן <strong>ללא סריקת OCR</strong>. רק אתה רואה אותו ותוכל למיין אותו בהמשך לכל פרויקט שתרצה.
              </p>
            </div>
          )}

          {/* IF PROJECT ROUTE: Space Selector + Clean Action Flow */}
          {routeDestination !== 'personal' && (
            <>
              {/* Space Picker */}
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ fontSize: '0.82rem', fontWeight: '800', color: '#475569', marginBottom: '0.45rem', display: 'block' }}>
                  בחר פרויקט (מרחב עבודה):
                </label>
                {activeSpaces.length > 5 && (
                  <input 
                    type="text" 
                    placeholder="חיפוש מהיר..." 
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '0.5rem 0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.85rem', marginBottom: '0.4rem' }}
                  />
                )}
                <select 
                  value={selectedSpaceId} 
                  onChange={e => setSelectedSpaceId(e.target.value)}
                  style={{ width: '100%', boxSizing: 'border-box', padding: '0.7rem 0.85rem', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.95rem', fontWeight: '700', backgroundColor: '#f8fafc', color: '#1e293b' }}
                >
                  {displayedSpaces.length === 0 && <option value="">לא נמצאו מרחבים תואמים</option>}
                  {displayedSpaces.map((s: any) => (
                    <option key={s.id} value={s.id}>{s.title}</option>
                  ))}
                </select>
              </div>

              {/* STEP 2: Clean 2-Level Categorized Destination Picker (Zero Clutter) */}
              {(() => {
                const isFinanceRoute =
                  routeDestination === 'direct' ||
                  routeDestination === 'direct_manual' ||
                  routeDestination === 'inbox' ||
                  routeDestination === 'attach_existing';

                const activeFinanceHint =
                  routeDestination === 'direct'
                    ? '🧾 פותח טופס הוצאה ומפעיל סריקת AI אוטומטית (ספק, סכום ומע״מ).'
                    : routeDestination === 'direct_manual'
                      ? '✍️ פותח טופס הוצאה ידני עם הקובץ מצורף — ללא סריקת OCR.'
                      : routeDestination === 'inbox'
                        ? '📥 שומר במחסן ההמתנה של הפרויקט לטיפול מאוחר יותר.'
                        : '🔗 מצליב מול הוצאה שכבר הוזנה ידנית בלי להוסיף כפילות.';

                const topCategories: Array<{
                  id: 'fileshare' | 'vault' | 'finance' | 'contract_ledger';
                  icon: string;
                  label: string;
                  active: boolean;
                  onClick: () => void;
                }> = [];

                if (spaceHasFileShare) {
                  topCategories.push({
                    id: 'fileshare',
                    icon: '📤',
                    label: 'קיר שיתוף',
                    active: routeDestination === 'fileshare',
                    onClick: () => setRouteDestination('fileshare'),
                  });
                }
                if (spaceHasVault) {
                  topCategories.push({
                    id: 'vault',
                    icon: '📁',
                    label: 'מדף מסמכים',
                    active: routeDestination === 'vault',
                    onClick: () => setRouteDestination('vault'),
                  });
                }
                if (spaceHasFinance) {
                  topCategories.push({
                    id: 'finance',
                    icon: '💰',
                    label: 'הוצאות',
                    active: isFinanceRoute,
                    onClick: () => {
                      if (!isFinanceRoute) {
                        setRouteDestination(sharedFiles.length > 1 ? 'inbox' : 'direct');
                      }
                    },
                  });
                }
                if (spaceHasContracts) {
                  topCategories.push({
                    id: 'contract_ledger',
                    icon: '📋',
                    label: 'כרטיסיית הסכם',
                    active: routeDestination === 'contract_ledger',
                    onClick: () => setRouteDestination('contract_ledger'),
                  });
                }

                return (
                  <div style={{ marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    <label style={{ fontSize: '0.82rem', fontWeight: 800, color: '#475569', display: 'block' }}>
                      לאן לשמור בפרויקט?
                    </label>

                    {/* Level 1: 3 Compact Top Category Tabs */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: `repeat(${Math.max(1, topCategories.length)}, minmax(0, 1fr))`,
                        gap: '0.4rem',
                      }}
                    >
                      {topCategories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={cat.onClick}
                          style={{
                            padding: '0.6rem 0.35rem',
                            borderRadius: '12px',
                            border: cat.active ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                            background: cat.active ? '#eef2ff' : '#ffffff',
                            color: cat.active ? '#3730a3' : '#334155',
                            fontWeight: cat.active ? 900 : 700,
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '3px',
                            boxShadow: cat.active ? '0 3px 10px rgba(79,70,229,0.14)' : 'none',
                          }}
                        >
                          <span style={{ fontSize: '1.1rem' }}>{cat.icon}</span>
                          <span>{cat.label}</span>
                        </button>
                      ))}
                    </div>

                    {/* Concise 1-line explanation for FileShare or Vault */}
                    {routeDestination === 'fileshare' && (
                      <div style={{ fontSize: '0.74rem', color: '#475569', background: '#f8fafc', padding: '0.45rem 0.65rem', borderRadius: '9px', border: '1px solid #e2e8f0' }}>
                        📤 שומר ישירות לתיקייה בתוך <strong>קיר השיתוף</strong> של המרחב (לצפייה ושיתוף עם לקוחות/שותפים).
                      </div>
                    )}
                    {routeDestination === 'vault' && (
                      <div style={{ fontSize: '0.74rem', color: '#475569', background: '#f8fafc', padding: '0.45rem 0.65rem', borderRadius: '9px', border: '1px solid #e2e8f0' }}>
                        📁 שומר מסמך / תוכנית / חוזה בתוך <strong>מדפי המסמכים</strong> של המרחב (ללא OCR).
                      </div>
                    )}

                    {/* Level 2: Contract Ledger & Slot Picker ONLY when Contract Ledger is selected */}
                    {spaceHasContracts && routeDestination === 'contract_ledger' && (
                      <div
                        style={{
                          background: '#f8fafc',
                          border: '1.5px solid #c7d2fe',
                          borderRadius: '14px',
                          padding: '0.65rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.55rem',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#312e81' }}>
                            1. בחר כרטיסיית הסכם / שכירות:
                          </label>
                          {spaceContractLedgers.length === 0 ? (
                            <div style={{ fontSize: '0.76rem', color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '10px', padding: '0.5rem 0.65rem', fontWeight: 700 }}>
                              אין עדיין כרטיסיות הסכם במרחב זה. פתח כרטיסייה ראשונה בטאב ״הוצאות ← ספקים, לקוחות ושכירות״.
                            </div>
                          ) : (
                            <select
                              value={selectedContractLedgerId}
                              onChange={(e) => setSelectedContractLedgerId(e.target.value)}
                              style={{
                                width: '100%',
                                padding: '0.55rem 0.65rem',
                                borderRadius: '10px',
                                border: '1.5px solid #818cf8',
                                background: '#ffffff',
                                color: '#0f172a',
                                fontWeight: 800,
                                fontSize: '0.84rem',
                              }}
                            >
                              {spaceContractLedgers.map((l) => (
                                <option key={l.id} value={l.id}>
                                  {l.profile === 'rental' ? '🏠' : l.profile === 'client' ? '💼' : '👷'} {l.title} — {l.counterpartyName}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#312e81' }}>
                            2. לאיזו משבצת בטאב ״הסכם/וידאו״ לשמור?
                          </label>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.38rem' }}>
                            <button
                              type="button"
                              onClick={() => setContractAttachmentKind('contract')}
                              style={{
                                padding: '0.55rem 0.3rem',
                                borderRadius: '10px',
                                border: contractAttachmentKind === 'contract' ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                                background: contractAttachmentKind === 'contract' ? '#eef2ff' : '#ffffff',
                                color: contractAttachmentKind === 'contract' ? '#3730a3' : '#334155',
                                fontWeight: 800,
                                fontSize: '0.74rem',
                                cursor: 'pointer',
                                lineHeight: 1.25,
                              }}
                            >
                              📄 הסכם / נספחים
                            </button>
                            <button
                              type="button"
                              onClick={() => setContractAttachmentKind('entry_video')}
                              style={{
                                padding: '0.55rem 0.3rem',
                                borderRadius: '10px',
                                border: contractAttachmentKind === 'entry_video' ? '2px solid #db2777' : '1px solid #cbd5e1',
                                background: contractAttachmentKind === 'entry_video' ? '#fdf2f8' : '#ffffff',
                                color: contractAttachmentKind === 'entry_video' ? '#9d174d' : '#334155',
                                fontWeight: 800,
                                fontSize: '0.74rem',
                                cursor: 'pointer',
                                lineHeight: 1.25,
                              }}
                            >
                              🎬 סרטונים (HD)
                            </button>
                            <button
                              type="button"
                              onClick={() => setContractAttachmentKind('check')}
                              style={{
                                padding: '0.55rem 0.3rem',
                                borderRadius: '10px',
                                border: contractAttachmentKind === 'check' ? '2px solid #0284c7' : '1px solid #cbd5e1',
                                background: contractAttachmentKind === 'check' ? '#f0f9ff' : '#ffffff',
                                color: contractAttachmentKind === 'check' ? '#0369a1' : '#334155',
                                fontWeight: 800,
                                fontSize: '0.74rem',
                                cursor: 'pointer',
                                lineHeight: 1.25,
                              }}
                            >
                              🧾 צ׳קים / מסמכים
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Level 2: Compact 2x2 Sub-Options ONLY when Finance is selected */}
                    {spaceHasFinance && isFinanceRoute && (
                      <div
                        style={{
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: '12px',
                          padding: '0.55rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.45rem',
                        }}
                      >
                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.38rem' }}>
                          <button
                            type="button"
                            disabled={sharedFiles.length > 1}
                            onClick={() => setRouteDestination('direct')}
                            style={{
                              padding: '0.5rem 0.4rem',
                              borderRadius: '10px',
                              border: routeDestination === 'direct' ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                              background: routeDestination === 'direct' ? '#eef2ff' : '#ffffff',
                              color: routeDestination === 'direct' ? '#3730a3' : '#334155',
                              fontWeight: 800,
                              fontSize: '0.76rem',
                              cursor: sharedFiles.length > 1 ? 'not-allowed' : 'pointer',
                              opacity: sharedFiles.length > 1 ? 0.55 : 1,
                            }}
                          >
                            🧾 סריקת AI
                          </button>

                          <button
                            type="button"
                            onClick={() => setRouteDestination('direct_manual')}
                            style={{
                              padding: '0.5rem 0.4rem',
                              borderRadius: '10px',
                              border: routeDestination === 'direct_manual' ? '2px solid #0284c7' : '1px solid #cbd5e1',
                              background: routeDestination === 'direct_manual' ? '#f0f9ff' : '#ffffff',
                              color: routeDestination === 'direct_manual' ? '#0369a1' : '#334155',
                              fontWeight: 800,
                              fontSize: '0.76rem',
                              cursor: 'pointer',
                            }}
                          >
                            ✍️ ידני (ללא OCR)
                          </button>

                          <button
                            type="button"
                            onClick={() => setRouteDestination('inbox')}
                            style={{
                              padding: '0.5rem 0.4rem',
                              borderRadius: '10px',
                              border: routeDestination === 'inbox' ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                              background: routeDestination === 'inbox' ? '#eef2ff' : '#ffffff',
                              color: routeDestination === 'inbox' ? '#3730a3' : '#334155',
                              fontWeight: 800,
                              fontSize: '0.76rem',
                              cursor: 'pointer',
                            }}
                          >
                            📥 מחסן המתנה
                          </button>

                          <button
                            type="button"
                            onClick={() => setRouteDestination('attach_existing')}
                            style={{
                              padding: '0.5rem 0.4rem',
                              borderRadius: '10px',
                              border: routeDestination === 'attach_existing' ? '2px solid #16a34a' : '1px solid #cbd5e1',
                              background: routeDestination === 'attach_existing' ? '#f0fdf4' : '#ffffff',
                              color: routeDestination === 'attach_existing' ? '#15803d' : '#334155',
                              fontWeight: 800,
                              fontSize: '0.76rem',
                              cursor: 'pointer',
                            }}
                          >
                            🔗 צרף לקיימת
                          </button>
                        </div>

                        <div style={{ fontSize: '0.72rem', color: '#475569', padding: '0 2px' }}>
                          {activeFinanceHint}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Sub-step A: Shelf/Folder Picker if Vault Selected */}
              {routeDestination === 'vault' && selectedSpaceId && (() => {
                const curSp = activeSpaces.find((s: any) => s.id === selectedSpaceId);
                const shelves = curSp?.shelves || [];
                const currentShelf = shelves.find((sh: any) => sh.id === selectedShelfId);
                const currentShelfName = currentShelf?.name || 'הנושא הנבחר';
                const availableFolders = (curSp?.documentFolders || []).filter((f: any) => !f.deletedAt && f.shelfId === selectedShelfId);
                
                return (
                  <div style={{ 
                    marginBottom: '1.25rem', 
                    background: '#ffffff', 
                    padding: '1rem', 
                    borderRadius: '16px', 
                    border: '1.5px solid #e2e8f0', 
                    boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    display: 'flex', 
                    flexDirection: 'column', 
                    gap: '1rem' 
                  }}>
                    {/* שלב 1: בחירת נושא */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: '800', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span>🗂️</span>
                          <span>1. לאיזה נושא לשמור את המסמך?</span>
                        </label>
                        {!isCreatingShelf && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsCreatingShelf(true);
                              setNewShelfName('');
                            }}
                            style={{
                              background: '#eff6ff',
                              color: '#2563eb',
                              border: '1px solid #bfdbfe',
                              borderRadius: '8px',
                              padding: '3px 10px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            ➕ נושא חדש
                          </button>
                        )}
                      </div>

                      {/* תצוגת יצירת נושא חדש מותאם אישית */}
                      {isCreatingShelf ? (
                        <div style={{ 
                          background: '#f0fdf4', 
                          padding: '0.75rem', 
                          borderRadius: '12px', 
                          border: '1.5px solid #86efac',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.5rem'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#15803d' }}>
                              ✨ פתיחת נושא (מדף) חדש במסמכים:
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setIsCreatingShelf(false);
                                setNewShelfName('');
                              }}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: '#64748b',
                                fontSize: '0.75rem',
                                cursor: 'pointer',
                                fontWeight: 600,
                                textDecoration: 'underline'
                              }}
                            >
                              ✕ ביטול
                            </button>
                          </div>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <input
                              type="text"
                              value={newShelfName}
                              onChange={e => setNewShelfName(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  if (newShelfName.trim() && selectedSpaceId) {
                                    const createdShelfId = addShelf(selectedSpaceId, {
                                      name: newShelfName.trim(),
                                      allowedPartners: []
                                    });
                                    if (createdShelfId) setSelectedShelfId(createdShelfId);
                                    setNewShelfName('');
                                    setIsCreatingShelf(false);
                                  }
                                }
                              }}
                              placeholder="לדוגמה: ביטוחים, חשבונות, חוזים..."
                              autoFocus
                              style={{
                                flex: 1,
                                padding: '0.55rem 0.75rem',
                                borderRadius: '10px',
                                border: '1.5px solid #16a34a',
                                fontSize: '0.88rem',
                                outline: 'none',
                                backgroundColor: '#ffffff'
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (newShelfName.trim() && selectedSpaceId) {
                                  const createdShelfId = addShelf(selectedSpaceId, {
                                    name: newShelfName.trim(),
                                    allowedPartners: []
                                  });
                                  if (createdShelfId) setSelectedShelfId(createdShelfId);
                                  setNewShelfName('');
                                  setIsCreatingShelf(false);
                                }
                              }}
                              disabled={!newShelfName.trim()}
                              style={{
                                background: newShelfName.trim() ? '#16a34a' : '#94a3b8',
                                color: '#fff',
                                border: 'none',
                                borderRadius: '10px',
                                padding: '0 14px',
                                fontWeight: 800,
                                cursor: newShelfName.trim() ? 'pointer' : 'not-allowed',
                                fontSize: '0.85rem',
                              }}
                            >
                              צור נושא
                            </button>
                          </div>
                        </div>
                      ) : (
                        <select 
                          value={selectedShelfId} 
                          onChange={e => {
                            const val = e.target.value;
                            if (val === '__new__') {
                              setIsCreatingShelf(true);
                              setNewShelfName('');
                            } else {
                              setSelectedShelfId(val);
                              setSelectedFolderId(null);
                              setIsCreatingFolder(false);
                              setNewFolderName('');
                            }
                          }}
                          style={{ 
                            width: '100%', 
                            boxSizing: 'border-box', 
                            padding: '0.7rem 0.85rem', 
                            borderRadius: '12px', 
                            border: '1.5px solid #cbd5e1', 
                            fontSize: '0.92rem', 
                            fontWeight: 600,
                            backgroundColor: '#f8fafc',
                            color: '#0f172a',
                            outline: 'none',
                            cursor: 'pointer'
                          }}
                        >
                          {shelves.map((sh: any) => (
                            <option key={sh.id} value={sh.id}>📂 {sh.name}</option>
                          ))}
                          <option value="__new__">➕ פתח נושא חדש...</option>
                        </select>
                      )}
                    </div>

                    {/* שלב 2: מיקום בתוך הנושא (תיקייה) */}
                    {selectedShelfId !== '__new__' && (
                      <div style={{ 
                        borderTop: '1px dashed #cbd5e1', 
                        paddingTop: '0.85rem' 
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                          <label style={{ fontSize: '0.82rem', fontWeight: '800', color: '#334155', display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <span>📁</span>
                            <span>2. תיקייה פנימית בתוך &quot;{currentShelfName}&quot;:</span>
                          </label>
                          {!isCreatingFolder && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsCreatingFolder(true);
                                setNewFolderName('');
                              }}
                              style={{
                                background: '#eff6ff',
                                color: '#2563eb',
                                border: '1px solid #bfdbfe',
                                borderRadius: '8px',
                                padding: '3px 10px',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              ➕ צור תיקייה חדשה
                            </button>
                          )}
                        </div>

                        {/* תצוגת יצירת תיקייה חדשה */}
                        {isCreatingFolder ? (
                          <div style={{ 
                            background: '#eff6ff', 
                            padding: '0.75rem', 
                            borderRadius: '12px', 
                            border: '1.5px solid #93c5fd',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.5rem'
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1d4ed8' }}>
                                {(() => {
                                  const parentFolderObj = selectedFolderId
                                    ? availableFolders.find((f: any) => f.id === selectedFolderId)
                                    : null;
                                  return parentFolderObj
                                    ? `✨ יצירת תת-תיקייה בתוך "${parentFolderObj.name}":`
                                    : `✨ יצירת תיקייה חדשה בתוך "${currentShelfName}":`;
                                })()}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsCreatingFolder(false);
                                  setNewFolderName('');
                                }}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: '#64748b',
                                  fontSize: '0.75rem',
                                  cursor: 'pointer',
                                  fontWeight: 600,
                                  textDecoration: 'underline'
                                }}
                              >
                                ✕ ביטול
                              </button>
                            </div>
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <input
                                type="text"
                                value={newFolderName}
                                onChange={e => setNewFolderName(e.target.value)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    if (newFolderName.trim() && selectedSpaceId && selectedShelfId) {
                                      const createdId = addDocumentFolder(selectedSpaceId, {
                                        name: newFolderName.trim(),
                                        shelfId: selectedShelfId,
                                        parentId: selectedFolderId || undefined,
                                        allowedPartners: []
                                      });
                                      if (createdId) setSelectedFolderId(createdId);
                                      setNewFolderName('');
                                      setIsCreatingFolder(false);
                                    }
                                  }
                                }}
                                placeholder="הקלד שם לתיקייה..."
                                autoFocus
                                style={{
                                  flex: 1,
                                  padding: '0.55rem 0.75rem',
                                  borderRadius: '10px',
                                  border: '1.5px solid #3b82f6',
                                  fontSize: '0.88rem',
                                  outline: 'none',
                                  backgroundColor: '#ffffff'
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (newFolderName.trim() && selectedSpaceId && selectedShelfId) {
                                    const createdId = addDocumentFolder(selectedSpaceId, {
                                      name: newFolderName.trim(),
                                      shelfId: selectedShelfId,
                                      parentId: selectedFolderId || undefined,
                                      allowedPartners: []
                                    });
                                    if (createdId) setSelectedFolderId(createdId);
                                    setNewFolderName('');
                                    setIsCreatingFolder(false);
                                  }
                                }}
                                disabled={!newFolderName.trim()}
                                style={{
                                  background: newFolderName.trim() ? '#2563eb' : '#94a3b8',
                                  color: '#fff',
                                  border: 'none',
                                  borderRadius: '10px',
                                  padding: '0 14px',
                                  fontWeight: 800,
                                  cursor: newFolderName.trim() ? 'pointer' : 'not-allowed',
                                  fontSize: '0.85rem',
                                }}
                              >
                                אשר
                              </button>
                            </div>
                            <div style={{ fontSize: '0.72rem', color: '#475569' }}>
                              💡 המסמך יישמר ישירות בתוך התיקייה החדשה שתיצור.
                            </div>
                          </div>
                        ) : (
                          /* תצוגת בחירה רגילה: אם אין תיקיות מציגים כרטיס נקי, אם יש מציגים בחירה ברורה */
                          availableFolders.length === 0 ? (
                            <div style={{ 
                              padding: '0.7rem 0.85rem', 
                              borderRadius: '10px', 
                              backgroundColor: '#f1f5f9', 
                              border: '1px solid #e2e8f0',
                              fontSize: '0.82rem',
                              color: '#475569',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between'
                            }}>
                              <span>📂 המסמך יישמר ישירות בתוך <strong>&quot;{currentShelfName}&quot;</strong></span>
                              <span style={{ fontSize: '0.72rem', color: '#64748b' }}>(ללא תיקייה פנימית)</span>
                            </div>
                          ) : (
                            <div>
                              <select 
                                value={selectedFolderId || ''} 
                                onChange={e => setSelectedFolderId(e.target.value || null)}
                                style={{ 
                                  width: '100%', 
                                  boxSizing: 'border-box', 
                                  padding: '0.65rem 0.75rem', 
                                  borderRadius: '10px', 
                                  border: '1.5px solid #cbd5e1', 
                                  fontSize: '0.88rem', 
                                  backgroundColor: '#ffffff',
                                  color: '#1e293b',
                                  fontWeight: 500
                                }}
                              >
                                <option value="">📂 ישירות בתוך &quot;{currentShelfName}&quot; (ללא תיקייה פנימית)</option>
                                {availableFolders.map((f: any) => {
                                  const chain: string[] = [f.name];
                                  let curParentId = f.parentId;
                                  let guard = 0;
                                  while (curParentId && guard < 6) {
                                    const p = availableFolders.find((x: any) => x.id === curParentId);
                                    if (!p) break;
                                    chain.unshift(p.name);
                                    curParentId = p.parentId;
                                    guard++;
                                  }
                                  return (
                                    <option key={f.id} value={f.id}>
                                      📁 {chain.join(' > ')}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Sub-step A2: Folder Picker if FileShare Selected */}
              {routeDestination === 'fileshare' && selectedSpaceId && (() => {
                const curSp = activeSpaces.find((s: any) => s.id === selectedSpaceId);
                const fileShareFolders = (curSp?.fileShareItems || []).filter((i: any) => i && i.type === 'folder' && !i.deletedAt);
                return (
                  <div style={{ marginBottom: '1.25rem', background: '#f8fafc', padding: '0.85rem', borderRadius: '12px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <label style={{ fontSize: '0.82rem', fontWeight: '800', color: '#334155' }}>
                          תיקיית יעד במרחב השיתוף:
                        </label>
                        <button
                          type="button"
                          onClick={() => setIsCreatingFolder(v => !v)}
                          style={{
                            background: isCreatingFolder ? '#fee2e2' : '#eff6ff',
                            color: isCreatingFolder ? '#dc2626' : '#2563eb',
                            border: isCreatingFolder ? '1px solid #fca5a5' : '1px solid #bfdbfe',
                            borderRadius: '7px',
                            padding: '2px 8px',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {isCreatingFolder ? '✕ ביטול' : '➕ תיקייה חדשה'}
                        </button>
                      </div>

                      {isCreatingFolder && (
                        <div style={{ display: 'flex', gap: '6px', marginBottom: '0.5rem' }}>
                          <input
                            type="text"
                            value={newFolderName}
                            onChange={e => setNewFolderName(e.target.value)}
                            onKeyDown={async e => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (newFolderName.trim() && selectedSpaceId && typeof updateFileShareItems === 'function') {
                                  const newFId = `folder_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
                                  const newFItem: FileShareItem = {
                                    id: newFId,
                                    spaceId: selectedSpaceId,
                                    name: newFolderName.trim(),
                                    type: 'folder',
                                    parentId: selectedFolderId || null,
                                    createdAt: Date.now(),
                                    createdBy: user?.id || 'user',
                                    creatorName: user?.realName || user?.nickname || 'שותף',
                                    allowedPartners: [],
                                  };
                                  const existing = Array.isArray(curSp?.fileShareItems) ? [...curSp.fileShareItems] : [];
                                  await updateFileShareItems(selectedSpaceId, [...existing, newFItem]);
                                  setSelectedFolderId(newFId);
                                  setNewFolderName('');
                                  setIsCreatingFolder(false);
                                }
                              }
                            }}
                            placeholder="שם תיקייה חדשה..."
                            autoFocus
                            style={{
                              flex: 1,
                              padding: '0.45rem 0.65rem',
                              borderRadius: '8px',
                              border: '1.5px solid #3b82f6',
                              fontSize: '0.84rem',
                              outline: 'none',
                            }}
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              if (newFolderName.trim() && selectedSpaceId && typeof updateFileShareItems === 'function') {
                                const newFId = `folder_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
                                const newFItem: FileShareItem = {
                                  id: newFId,
                                  spaceId: selectedSpaceId,
                                  name: newFolderName.trim(),
                                  type: 'folder',
                                  parentId: selectedFolderId || null,
                                  createdAt: Date.now(),
                                  createdBy: user?.id || 'user',
                                  creatorName: user?.realName || user?.nickname || 'שותף',
                                  allowedPartners: [],
                                };
                                const existing = Array.isArray(curSp?.fileShareItems) ? [...curSp.fileShareItems] : [];
                                await updateFileShareItems(selectedSpaceId, [...existing, newFItem]);
                                setSelectedFolderId(newFId);
                                setNewFolderName('');
                                setIsCreatingFolder(false);
                              }
                            }}
                            disabled={!newFolderName.trim()}
                            style={{
                              background: newFolderName.trim() ? '#2563eb' : '#94a3b8',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '8px',
                              padding: '0 12px',
                              fontWeight: 700,
                              cursor: newFolderName.trim() ? 'pointer' : 'not-allowed',
                              fontSize: '0.8rem',
                            }}
                          >
                            צור
                          </button>
                        </div>
                      )}

                      <select 
                        value={selectedFolderId || ''} 
                        onChange={e => setSelectedFolderId(e.target.value || null)}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '0.65rem 0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.9rem', backgroundColor: '#ffffff' }}
                      >
                        <option value="">📁 ראשי (ללא תיקייה)</option>
                        {fileShareFolders.map((f: any) => {
                          const parentF = f.parentId ? fileShareFolders.find((p: any) => p.id === f.parentId) : null;
                          return (
                            <option key={f.id} value={f.id}>
                              📁 {parentF ? parentF.name + ' > ' : ''}{f.name}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>
                );
              })()}
            </>
          )}

          {/* Live Selected Path Preview + Interactive Folder Tree Explorer Trigger (Vault & FileShare) */}
          {(routeDestination === 'vault' || routeDestination === 'fileshare') && selectedSpaceId && (() => {
            const curSp = spaces.find((s: any) => s.id === selectedSpaceId);
            if (!curSp) return null;

            const isVault = routeDestination === 'vault';
            const treeNodes: FolderTreeNode[] = [];
            let pathParts: string[] = [curSp.title || 'פרויקט'];

            if (isVault) {
              const activeShelves = (curSp.shelves || []).filter((s: any) => !s.deletedAt);
              const activeFolders = (curSp.documentFolders || []).filter((f: any) => !f.deletedAt);
              const activeDocs = (curSp.documents || []).filter((d: any) => !d.deletedAt);

              activeShelves.forEach((sh: any) => {
                treeNodes.push({
                  id: sh.id,
                  name: sh.name,
                  parentId: null,
                  shelfId: sh.id,
                  isShelf: true,
                  itemCount: activeDocs.filter((d: any) => d.shelfId === sh.id && !d.folderId).length,
                });
              });
              activeFolders.forEach((f: any) => {
                treeNodes.push({
                  id: f.id,
                  name: f.name,
                  parentId: f.parentId || f.shelfId || null,
                  shelfId: f.shelfId,
                  isShelf: false,
                  itemCount: activeDocs.filter((d: any) => d.folderId === f.id).length,
                });
              });

              const curShelf = activeShelves.find((s: any) => s.id === selectedShelfId) || activeShelves[0];
              if (curShelf) pathParts.push(curShelf.name);
              if (selectedFolderId) {
                const chain: string[] = [];
                let curr = activeFolders.find((f: any) => f.id === selectedFolderId);
                const guard = new Set<string>();
                while (curr && !guard.has(curr.id)) {
                  guard.add(curr.id);
                  chain.unshift(curr.name);
                  curr = curr.parentId ? activeFolders.find((p: any) => p.id === curr.parentId) : null;
                }
                pathParts.push(...chain);
              }
            } else {
              const allFsItems: any[] = (curSp.fileShareItems || []).filter((i: any) => !i.deletedAt);
              const fsFolders = allFsItems.filter((i: any) => i.type === 'folder');
              fsFolders.forEach((f: any) => {
                treeNodes.push({
                  id: f.id,
                  name: f.name,
                  parentId: f.parentId || null,
                  isShelf: false,
                  itemCount: allFsItems.filter((c: any) => c.parentId === f.id && c.type === 'file').length,
                });
              });

              pathParts.push('קיר שיתוף');
              if (selectedFolderId) {
                const chain: string[] = [];
                let curr = fsFolders.find((f: any) => f.id === selectedFolderId);
                const guard = new Set<string>();
                while (curr && !guard.has(curr.id)) {
                  guard.add(curr.id);
                  chain.unshift(curr.name);
                  curr = curr.parentId ? fsFolders.find((p: any) => p.id === curr.parentId) : null;
                }
                pathParts.push(...chain);
              } else {
                pathParts.push('רמה ראשית');
              }
            }

            return (
              <>
                <div
                  style={{
                    marginTop: '0.75rem',
                    padding: '0.6rem 0.75rem',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #f8fafc, #eef2ff)',
                    border: '1px solid #c7d2fe',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1, minWidth: '170px', fontSize: '0.75rem', color: '#312e81', fontWeight: 700, lineHeight: 1.4 }}>
                    <span style={{ opacity: 0.75 }}>📍 מסלול: </span>
                    <strong>{pathParts.join(' ← ')}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsTreeExplorerOpen(true)}
                    style={{
                      padding: '0.4rem 0.72rem',
                      borderRadius: '9px',
                      border: '1px solid #818cf8',
                      background: '#ffffff',
                      color: '#3730a3',
                      fontWeight: 800,
                      fontSize: '0.76rem',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      boxShadow: '0 2px 6px rgba(79,70,229,0.12)',
                    }}
                  >
                    🌳 עץ תיקיות
                  </button>
                </div>

                <FolderTreeExplorerModal
                  isOpen={isTreeExplorerOpen}
                  title={isVault ? 'עץ תיקיות — מדף מסמכים' : 'עץ תיקיות — קיר שיתוף'}
                  spaceTitle={curSp.title || 'פרויקט'}
                  mode={isVault ? 'vault' : 'fileshare'}
                  nodes={treeNodes}
                  selectedShelfId={
                    isVault
                      ? (selectedShelfId || (curSp.shelves || []).filter((s: any) => !s.deletedAt)[0]?.id || '')
                      : ''
                  }
                  selectedFolderId={selectedFolderId}
                  onSelect={(nextShelfId, nextFolderId) => {
                    if (isVault && nextShelfId) {
                      setSelectedShelfId(nextShelfId);
                    }
                    setSelectedFolderId(nextFolderId);
                  }}
                  onClose={() => setIsTreeExplorerOpen(false)}
                />
              </>
            );
          })()}

          {/* Custom File Naming — placed directly above the Save button so it is ALWAYS visible right before saving! */}
          {sharedFiles.length > 0 && (routeDestination === 'vault' || routeDestination === 'fileshare' || routeDestination === 'contract_ledger') && (
            <div
              style={{
                marginTop: '0.9rem',
                padding: '0.72rem 0.82rem',
                borderRadius: '14px',
                background: 'linear-gradient(135deg, #f8fafc, #eff6ff)',
                border: '1.5px solid #93c5fd',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#1e3a8a', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span>✏️ {sharedFiles.length > 1 ? `תן שם לקבצים לפני שמירה (${sharedFiles.length})` : 'תן שם לקובץ לפני שמירה'}</span>
                <span style={{ fontSize: '0.67rem', fontWeight: 700, color: '#3b82f6' }}>אופציונלי</span>
              </label>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem',
                  maxHeight: sharedFiles.length > 2 ? '138px' : 'none',
                  overflowY: sharedFiles.length > 2 ? 'auto' : 'visible',
                }}
              >
                {sharedFiles.map((_, idx) => {
                  const val = customFileNames[idx] || '';
                  return (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      {sharedFiles.length > 1 && (
                        <span
                          style={{
                            minWidth: '24px',
                            height: '24px',
                            borderRadius: '8px',
                            background: '#dbeafe',
                            color: '#1d4ed8',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {idx + 1}
                        </span>
                      )}
                      <div style={{ position: 'relative', flex: 1 }}>
                        <input
                          type="text"
                          value={val}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setCustomFileNames((prev) => {
                              const copy = [...prev];
                              while (copy.length < sharedFiles.length) copy.push('');
                              copy[idx] = nextVal;
                              return copy;
                            });
                          }}
                          placeholder={
                            sharedFiles.length > 1
                              ? `שם לקובץ #${idx + 1} (למשל: הצעת גבס, תוכנית חשמל...)`
                              : 'הקלד שם לקובץ (למשל: הצעת מחיר גבס, חוזה...)'
                          }
                          style={{
                            width: '100%',
                            boxSizing: 'border-box',
                            padding: val ? '0.56rem 0.74rem 0.56rem 2rem' : '0.56rem 0.74rem',
                            borderRadius: '11px',
                            border: val.trim() ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                            background: '#ffffff',
                            fontSize: '0.86rem',
                            fontWeight: 700,
                            color: '#0f172a',
                            outline: 'none',
                          }}
                        />
                        {val && (
                          <button
                            type="button"
                            onClick={() =>
                              setCustomFileNames((prev) => {
                                const copy = [...prev];
                                copy[idx] = '';
                                return copy;
                              })
                            }
                            aria-label="נקה שם"
                            style={{
                              position: 'absolute',
                              left: '8px',
                              top: '50%',
                              transform: 'translateY(-50%)',
                              width: '20px',
                              height: '20px',
                              borderRadius: '999px',
                              border: 'none',
                              background: '#e2e8f0',
                              color: '#475569',
                              fontSize: '0.7rem',
                              fontWeight: 900,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Cloud Upload Progress Bar with Flashing Cloud (Rule 21: bytesTransferred / totalBytes) */}
          {isProcessing && (
            <div
              style={{
                marginTop: '1rem',
                padding: '0.75rem 0.85rem',
                borderRadius: '14px',
                background: 'linear-gradient(135deg, #eef2ff, #eff6ff)',
                border: '1.5px solid #c7d2fe',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 800, color: '#1e3a8a' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span style={{ display: 'inline-block', animation: 'pulse 1.1s ease-in-out infinite' }}>☁️</span>
                  <span>{uploadStage || 'מעביר נתונים לענן...'}</span>
                </span>
                <span style={{ fontVariantNumeric: 'tabular-nums', color: '#4338ca', fontWeight: 900 }}>
                  {uploadPercent !== null ? `${uploadPercent}%` : '...'}
                </span>
              </div>
              <div style={{ width: '100%', height: '8px', borderRadius: '999px', background: '#dbeafe', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${uploadPercent !== null ? Math.max(4, uploadPercent) : 15}%`,
                    height: '100%',
                    borderRadius: '999px',
                    background: 'linear-gradient(90deg, #4f46e5, #06b6d4)',
                    transition: 'width 0.2s ease-out',
                  }}
                />
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '0.65rem', marginTop: '1.25rem' }}>
            <button 
              type="button"
              onClick={handleCancelShare}
              style={{ flex: 1, padding: '0.8rem', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: '800', fontSize: '0.9rem', cursor: 'pointer' }}
            >
              ביטול
            </button>
            <button 
              type="button"
              onClick={handleProcess}
              disabled={
                (routeDestination !== 'personal' && !selectedSpaceId) ||
                (routeDestination === 'contract_ledger' && !selectedContractLedgerId) ||
                isProcessing
              }
              style={{ 
                flex: 2, padding: '0.8rem', borderRadius: '12px', border: 'none', 
                background: 'linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)', 
                color: '#fff', fontWeight: '800', fontSize: '0.9rem', 
                cursor: isProcessing ? 'not-allowed' : 'pointer', 
                opacity:
                  (routeDestination !== 'personal' && !selectedSpaceId) ||
                  (routeDestination === 'contract_ledger' && !selectedContractLedgerId) ||
                  isProcessing
                    ? 0.6
                    : 1,
                boxShadow: '0 4px 12px rgba(79, 70, 229, 0.35)'
              }}
            >
              {isProcessing 
                ? 'מעביר נתונים...' 
                : routeDestination === 'personal'
                  ? '📥 שמור במחסן האישי'
                  : routeDestination === 'contract_ledger'
                    ? '📋 שמור בכרטיסיית ההסכם'
                    : routeDestination === 'vault'
                    ? '🗂️ שמור במדף המסמכים'
                    : routeDestination === 'fileshare'
                      ? '📁 שמור במרחב השיתוף'
                      : routeDestination === 'inbox'
                      ? '📥 העבר למחסן ההמתנה'
                      : routeDestination === 'attach_existing'
                        ? '🔗 אתר הוצאה וצרף חשבונית'
                        : routeDestination === 'direct_manual'
                          ? '✍️ פתח טופס ידני (ללא OCR)'
                          : '🧾 פתח והפעל סריקה ⚡'}
            </button>
          </div>
        </div>
      </div>
      )}

      {attachQueueState && (() => {
        const targetSpace = activeSpaces.find((s: any) => s.id === attachQueueState.spaceId);
        if (!targetSpace) return null;
        return (
          <InvoiceAttachMatchModal
            space={targetSpace}
            receiptQueue={attachQueueState.queue}
            onClose={() => {
              const sid = attachQueueState.spaceId;
              setAttachQueueState(null);
              router.push('/space/' + sid + '?tab=transactions');
            }}
            onFallbackToNewExpense={(receipt) => {
              const sid = attachQueueState.spaceId;
              setAttachQueueState(null);
              const fallbackPayload = {
                primary: receipt.url,
                allPages: receipt.pages || [receipt.url],
                files: [receipt.url],
                rawPdfBlob: receipt.rawPdfBlob,
                spaceId: sid
              };
              if (typeof window !== 'undefined') {
                (window as any).__SMARTSHARE_PENDING_SHARED_EXPENSE__ = fallbackPayload;
                window.dispatchEvent(new CustomEvent('smartshare:trigger_shared_expense', { detail: fallbackPayload }));
              }
              try {
                const blobDbReq = indexedDB.open('SmartShareSharedBlobsDB', 1);
                blobDbReq.onsuccess = (e: any) => {
                  const db = e.target.result;
                  if (db.objectStoreNames.contains('blobs')) {
                    const tx = db.transaction('blobs', 'readwrite');
                    tx.objectStore('blobs').put(fallbackPayload, 'pending_expense');
                  }
                };
              } catch(e) {}
              try {
                const dbReq = indexedDB.open('MySpaceDB', 1);
                dbReq.onupgradeneeded = (e: any) => {
                  if (!e.target.result.objectStoreNames.contains('sharedFiles')) {
                    e.target.result.createObjectStore('sharedFiles');
                  }
                };
                dbReq.onsuccess = (e: any) => {
                  const db = e.target.result;
                  if (db.objectStoreNames.contains('sharedFiles')) {
                    const tx = db.transaction('sharedFiles', 'readwrite');
                    tx.objectStore('sharedFiles').put(fallbackPayload, 'latest_shared');
                  }
                };
              } catch {}
              router.push('/space/' + sid + '?addExpense=true&triggerOcr=true&payerId=' + (user?.id || 'me'));
            }}
          />
        );
      })()}

      {zoomedIndex !== null && (
        <div 
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#090d16', zIndex: 100010, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem' }}
          onTouchStart={e => setTouchStartX(e.changedTouches[0].screenX)}
          onTouchEnd={e => {
            const touchEndX = e.changedTouches[0].screenX;
            if (touchStartX - touchEndX > 50 && zoomedIndex < sharedFiles.length - 1) setZoomedIndex(zoomedIndex + 1);
            if (touchEndX - touchStartX > 50 && zoomedIndex > 0) setZoomedIndex(zoomedIndex - 1);
          }}
        >
          {/* Clean Top Bar: Title + File Counter (only when >1 files) + Close Button */}
          <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.25rem 0.5rem', direction: 'rtl', zIndex: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
              <span style={{ color: '#f8fafc', fontSize: '0.92rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '220px' }}>
                {sharedBlobs[zoomedIndex]?.name || 'תצוגת מסמך'}
              </span>
              {sharedFiles.length > 1 && (
                <span style={{ background: 'rgba(255,255,255,0.14)', color: '#cbd5e1', padding: '2px 8px', borderRadius: '10px', fontSize: '0.72rem', fontWeight: 700 }}>
                  קובץ {zoomedIndex + 1} מתוך {sharedFiles.length}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setZoomedIndex(null)}
              style={{
                background: 'rgba(255,255,255,0.14)',
                border: '1px solid rgba(255,255,255,0.22)',
                color: '#ffffff',
                borderRadius: '20px',
                padding: '5px 14px',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px'
              }}
            >
              <span>✕</span>
              <span>סגור</span>
            </button>
          </div>

          <div style={{ position: 'relative', width: '100%', flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {(() => {
              const isPdf = Boolean(
                (zoomedIndex !== null && sharedBlobs[zoomedIndex]?.type === 'application/pdf') ||
                (zoomedIndex !== null && sharedBlobs[zoomedIndex]?.blob?.type === 'application/pdf') ||
                (zoomedIndex !== null && sharedBlobs[zoomedIndex]?.name?.toLowerCase().endsWith('.pdf')) ||
                sharedFiles[zoomedIndex]?.toLowerCase().includes('.pdf') ||
                sharedFiles[zoomedIndex]?.startsWith('data:application/pdf')
              );
              if (isPdf) {
                return (
                  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <DynamicPdfScrollPreview
                      url={sharedFiles[zoomedIndex]}
                      title={sharedBlobs[zoomedIndex]?.name || 'תצוגת מסמך'}
                    />
                  </div>
                );
              }
              return (
                <img src={sharedFiles[zoomedIndex]} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: '8px' }} />
              );
            })()}
            {zoomedIndex > 0 && (
              <div onClick={(e) => { e.stopPropagation(); setZoomedIndex(zoomedIndex - 1); }} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'rgba(0,0,0,0.6)', padding: '1rem', borderRadius: '50%', cursor: 'pointer', color: 'white', fontSize: '1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10 }}>
                &gt;
              </div>
            )}
            {zoomedIndex < sharedFiles.length - 1 && (
              <div onClick={(e) => { e.stopPropagation(); setZoomedIndex(zoomedIndex + 1); }} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', background: 'rgba(0,0,0,0.6)', padding: '1rem', borderRadius: '50%', cursor: 'pointer', color: 'white', fontSize: '1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10 }}>
                &lt;
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
