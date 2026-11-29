'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { db, uploadBlobToStorage, uploadImageToStorage } from '@/lib/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { useAuth } from '@/app/context/AuthContext';
import { useSpaces } from '@/app/context/SpacesContext';
import { useChat } from '@/app/context/ChatContext';
import { compressImage, analyzePdfStructure, isTrueOriginalPdf, convertPdfToOptimizedImage, generatePdfFirstPageThumbnail, extractPdfPages, dataUrlBytes } from '@/utils/imageOptimizer';
import { FileShareItem, formatFileSize, ShareLinkConfig, revokePublicShare, FolderPartnerPermission, sanitizeFirestoreData, syncPublicFolderShares } from '@/utils/fileShareUtils';
import { FileShareItemCard } from './FileShareItemCard';
import { IncomingSenderCardBanner } from './IncomingSenderCardBanner';
import { CreateShareLinkModal } from './CreateShareLinkModal';
import { GuestMessagesInboxModal, GuestInboxThread } from './GuestMessagesInboxModal';
import { ShareHubModal } from './ShareHubModal';
import { ImportExistingFileModal } from './ImportExistingFileModal';
import UniversalViewerModal from '@/components/common/ViewerEngine/UniversalViewerModal';
import { canAccessItem } from '@/utils/permissionUtils';
import VersionBadge from '@/components/common/VersionBadge';
import BatchActionToolbar, { BatchToolbarAction } from '@/components/common/BatchActionToolbar';
import {
  VaultTransferClipboardBar,
  VaultContextMenuPopover,
  VaultClipboardState,
  VaultContextMenuState,
} from '@/components/widgets/Vault/VaultTransferClipboard';
import { useGlobalTransferClipboard } from '@/utils/globalTransferClipboard';
import GlobalRecycleBinModal, { TrashItem } from '@/components/common/GlobalRecycleBinModal';
import ConfirmModal from '@/components/common/ConfirmModal';
import { PartnersInviteModal } from '@/components/widgets/Partners/PartnersInviteModal';
import { useAssistant } from '@/components/common/AssistantEngine/AssistantContext';
import { useHardwareBack, useHardwareBackStep } from '@/hooks/useHardwareBack';
import { useActionHistory } from '@/hooks/useActionHistory';
import { UndoRedoBar } from '@/components/common/UndoRedoBar';

interface FileShareWidgetProps {
  space: any;
  hasPartners?: boolean;
  hasScanner?: boolean;
  activePartnersCount?: number;
  onOpenScanner?: () => void;
  onBackToSpace?: () => void;
  onOpenPartners?: () => void;
}

export function FileShareWidget({
  space,
  hasPartners = false,
  hasScanner = false,
  activePartnersCount = 0,
  onOpenScanner,
  onBackToSpace,
  onOpenPartners
}: FileShareWidgetProps) {
  const { user } = useAuth();
  const { spaces, updateFileShareItems, getRoleForSpace, getTokenForSpace, markConversationRead } = useSpaces() as any;
  const { openChat } = useChat();
  const { updateScreenContext } = useAssistant();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [activeWallTab, setActiveWallTab] = useState<'my_files' | 'incoming_submissions'>('my_files');
  const [isGuestInboxOpen, setIsGuestInboxOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeShareItem, setActiveShareItem] = useState<FileShareItem | null>(null);
  const [previewState, setPreviewState] = useState<{ docs: any[]; index: number } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  
  // Folder creation prompt modal state
  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Floating save feedback toast
  const [saveFeedbackToast, setSaveFeedbackToast] = useState<string | null>(null);

  useEffect(() => {
    const handleSavedEvent = (e: any) => {
      const msg = e.detail?.message || 'הגדרות השיתוף נשמרו בהצלחה!';
      setSaveFeedbackToast(msg);
      setTimeout(() => setSaveFeedbackToast(null), 3000);
    };
    window.addEventListener('smartshare:fileshare_saved', handleSavedEvent);
    return () => window.removeEventListener('smartshare:fileshare_saved', handleSavedEvent);
  }, []);

  // Import existing file modal state
  const [showImportModal, setShowImportModal] = useState(false);

  // Partner Permission Modal state
  const [privacyItem, setPrivacyItem] = useState<FileShareItem | null>(null);
  const [selectedAllowedPartners, setSelectedAllowedPartners] = useState<string[]>([]);
  const [folderPartnersConfig, setFolderPartnersConfig] = useState<FolderPartnerPermission[]>([]);

  // Unified Global Cut/Copy/Paste Clipboard & Context Menu (DRY Single Source of Truth — identical to Vault, works across ALL spaces!)
  const [isMultiSelect, setIsMultiSelect] = useState(false);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const { clipboard, setClipboard, clearClipboard } = useGlobalTransferClipboard();
  const [contextMenu, setContextMenu] = useState<VaultContextMenuState | null>(null);
  const canvasLongPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actionHistory = useActionHistory({ maxDepth: 20 });
  const [batchDeleteConfirm, setBatchDeleteConfirm] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteModalScopeFolder, setInviteModalScopeFolder] = useState<FileShareItem | null>(null);
  const [showRecycleBin, setShowRecycleBin] = useState(false);
  const [showShareHub, setShowShareHub] = useState(false);

  // Android/Galaxy & iOS 1-Step Hardware Back Navigation for FileShare sub-tabs, nested folders & modals
  useHardwareBack(
    activeWallTab === 'incoming_submissions',
    () => {
      setCurrentFolderId(null);
      setActiveWallTab('my_files');
    },
    'fileshare-incoming-tab'
  );
  useHardwareBackStep(
    currentFolderId,
    () => {
      if (!currentFolderId) return;
      const cur = (Array.isArray(space?.fileShareItems) ? space.fileShareItems : []).find((i: any) => i.id === currentFolderId);
      setCurrentFolderId(cur?.parentId || null);
    },
    'fileshare-folder'
  );
  useHardwareBack(isGuestInboxOpen, () => setIsGuestInboxOpen(false), 'fileshare-guest-inbox');
  useHardwareBack(isMultiSelect, () => { setIsMultiSelect(false); setSelectedItemIds([]); }, 'fileshare-multiselect');
  useHardwareBack(showNewFolderModal, () => setShowNewFolderModal(false), 'fileshare-new-folder');
  useHardwareBack(showImportModal, () => setShowImportModal(false), 'fileshare-import');
  useHardwareBack(Boolean(privacyItem), () => setPrivacyItem(null), 'fileshare-privacy');
  useHardwareBack(Boolean(contextMenu), () => setContextMenu(null), 'fileshare-context-menu');
  useHardwareBack(showRecycleBin, () => setShowRecycleBin(false), 'fileshare-recycle');
  useHardwareBack(showInviteModal, () => { setShowInviteModal(false); setInviteModalScopeFolder(null); }, 'fileshare-invite');
  useHardwareBack(Boolean(activeShareItem), () => setActiveShareItem(null), 'fileshare-share-modal');
  useHardwareBack(showShareHub, () => setShowShareHub(false), 'fileshare-share-hub');

  // View Mode: grid_medium (125px) / grid_large (175px) / list (Table)
  const [viewMode, setViewMode] = useState<'grid_medium' | 'grid_large' | 'list'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('smartshare_fileshare_view_mode');
      if (saved === 'list' || saved === 'grid_medium' || saved === 'grid_large') return saved;
    }
    return 'grid_medium';
  });
  const [showViewDropdown, setShowViewDropdown] = useState(false);

  const handleSetViewMode = (mode: 'grid_medium' | 'grid_large' | 'list') => {
    setViewMode(mode);
    setShowViewDropdown(false);
    if (typeof window !== 'undefined') {
      localStorage.setItem('smartshare_fileshare_view_mode', mode);
    }
  };

  // raw items from space
  const allItems: FileShareItem[] = useMemo(() => {
    return Array.isArray(space?.fileShareItems) ? space.fileShareItems : [];
  }, [space?.fileShareItems]);

  // Active items (not deleted)
  const activeItems = useMemo(() => {
    return allItems.filter(i => !i.deletedAt);
  }, [allItems]);

  // Deleted items in recycle bin (deleted within 12 hours)
  const deletedItems = useMemo(() => {
    return allItems.filter(i => !!i.deletedAt);
  }, [allItems]);

  // Auto purge items older than 12 hours (Rule: 12-hour recycle bin auto-cleanup)
  useEffect(() => {
    const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
    const now = Date.now();
    const expired = deletedItems.filter(i => i.deletedAt && (now - new Date(i.deletedAt).getTime()) > TWELVE_HOURS_MS);
    if (expired.length > 0) {
      const expiredIds = new Set(expired.map(i => i.id));
      // Revoke any public links
      expired.forEach(i => {
        if (i.shareLink?.token) revokePublicShare(i.shareLink.token);
      });
      const remaining = allItems.filter(i => !expiredIds.has(i.id));
      saveItems(remaining);
    }
  }, [deletedItems, allItems]);

  const isCreator = space.creatorId === user?.id || (user?.email && space.creatorEmail === user.email);
  const currentUserId = user?.id || '';

  const rawRole = getRoleForSpace ? getRoleForSpace(space.id) : (isCreator ? 'creator' : 'partner');
  const spaceRole: 'creator' | 'admin' | 'partner' = (rawRole === 'none' ? 'partner' : rawRole) || 'partner';
  const partnerToken = getTokenForSpace ? getTokenForSpace(space.id) : null;
  const isManaged = Boolean(space.settings?.isManagedMode);

  // Check if current user is folder admin or creator for current folder
  const currentFolderItem = useMemo(() => {
    if (!currentFolderId) return null;
    return activeItems.find(i => i.id === currentFolderId && i.type === 'folder') || null;
  }, [currentFolderId, activeItems]);

  const isCurrentFolderAdmin = useMemo(() => {
    if (isCreator) return true;
    if (!currentFolderItem) return true; // root level
    if (currentFolderItem.createdBy === currentUserId) return true;
    if (Array.isArray(currentFolderItem.folderPartners)) {
      const p = currentFolderItem.folderPartners.find(fp => fp.partnerId === currentUserId || (partnerToken && fp.partnerId === partnerToken));
      if (p && p.role === 'admin') return true;
    }
    return false;
  }, [isCreator, currentFolderItem, currentUserId, partnerToken]);

  // Synchronize dynamic screen context to Global Assistant Engine
  useEffect(() => {
    updateScreenContext({
      spaceId: space.id,
      spaceTitle: space.title,
      currentFolderId,
      currentFolderName: currentFolderItem?.name,
      activeWidget: 'fileshare',
      activeModal: activeShareItem ? 'share' : privacyItem ? 'privacy' : null,
      userRole: spaceRole
    });
  }, [space.id, space.title, currentFolderId, currentFolderItem?.name, activeShareItem, privacyItem, spaceRole, updateScreenContext]);

  // Listen to floating dock events (Rule DRY / Single Source of Action)
  useEffect(() => {
    const handleAddFolder = () => {
      setNewFolderName('');
      setShowNewFolderModal(true);
    };
    const handleUpload = () => {
      fileInputRef.current?.click();
    };
    const handleImport = () => {
      setShowImportModal(true);
    };

    const handleScannedDoc = async (e: any) => {
      const { url, allPages } = e.detail || {};
      if (!url && (!Array.isArray(allPages) || allPages.length === 0)) return;
      const pagesToUpload: string[] = Array.isArray(allPages) && allPages.length > 0 ? allPages : [url];
      setIsUploading(true);
      setUploadProgress('שומר סריקה בתיקייה...');
      try {
        let totalSize = 0;
        const uploadedPages = await Promise.all(
          pagesToUpload.map(async (pageUri, idx) => {
            if (pageUri.startsWith('data:')) {
              totalSize += Math.round((pageUri.length * 3) / 4);
              const ext = pageUri.startsWith('data:application/pdf') ? 'pdf' : (pageUri.startsWith('data:image/webp') ? 'webp' : 'jpg');
              const storagePath = `spaces/${space.id}/fileshare/scan_${Date.now()}_p${idx}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
              return await uploadImageToStorage(pageUri, storagePath);
            }
            return pageUri;
          })
        );
        const nowStr = new Date().toLocaleDateString('he-IL');
        const newItem: FileShareItem = {
          id: `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          spaceId: space.id,
          name: uploadedPages.length > 1 ? `מסמך סרוק (${uploadedPages.length} עמ') - ${nowStr}.webp` : `מסמך סרוק - ${nowStr}.webp`,
          type: 'file',
          parentId: currentFolderId,
          url: uploadedPages[0],
          thumbnailUrl: uploadedPages[0],
          pages: uploadedPages,
          fileType: 'image',
          size: totalSize || 120000,
          createdAt: Date.now(),
          createdBy: currentUserId,
          creatorName: user?.realName || user?.nickname || 'שותף',
          allowedPartners: []
        };
        await saveItems([...allItems, newItem]);
        setSaveFeedbackToast('המסמך הסרוק נשמר בהצלחה בתיקייה!');
        setTimeout(() => setSaveFeedbackToast(null), 3000);
      } catch (err) {
        console.error('Failed saving scanned document to FileShare folder:', err);
      } finally {
        setIsUploading(false);
        setUploadProgress('');
      }
    };

    window.addEventListener('smartshare:add_folder', handleAddFolder);
    window.addEventListener('smartshare:fileshare_add_folder', handleAddFolder);
    window.addEventListener('smartshare:fileshare_upload', handleUpload);
    window.addEventListener('smartshare:fileshare_import', handleImport);
    window.addEventListener('smartshare:fileshare_save_scan', handleScannedDoc);

    const handleBackStep = (e: any) => {
      if (currentFolderId) {
        const parent = activeItems.find(i => i.id === currentFolderId && i.type === 'folder');
        setCurrentFolderId(parent?.parentId || null);
        if (e?.detail) e.detail.handled = true;
      }
    };
    window.addEventListener('smartshare:navigate_back_one_step', handleBackStep);

    const handleOpenShareHub = () => setShowShareHub(true);
    const handleOpenGuestInbox = () => setIsGuestInboxOpen(true);
    const handleSwitchMyFiles = () => {
      setCurrentFolderId(null);
      setActiveWallTab('my_files');
    };
    window.addEventListener('smartshare:fileshare_open_share_hub', handleOpenShareHub);
    window.addEventListener('smartshare:fileshare_open_guest_inbox', handleOpenGuestInbox);
    window.addEventListener('smartshare:fileshare_switch_my_files', handleSwitchMyFiles);

    return () => {
      window.removeEventListener('smartshare:add_folder', handleAddFolder);
      window.removeEventListener('smartshare:fileshare_add_folder', handleAddFolder);
      window.removeEventListener('smartshare:fileshare_upload', handleUpload);
      window.removeEventListener('smartshare:fileshare_import', handleImport);
      window.removeEventListener('smartshare:fileshare_save_scan', handleScannedDoc);
      window.removeEventListener('smartshare:navigate_back_one_step', handleBackStep);
      window.removeEventListener('smartshare:fileshare_open_share_hub', handleOpenShareHub);
      window.removeEventListener('smartshare:fileshare_open_guest_inbox', handleOpenGuestInbox);
      window.removeEventListener('smartshare:fileshare_switch_my_files', handleSwitchMyFiles);
    };
  }, [currentFolderId, activeItems, allItems, space.id, currentUserId, user]);

  // Breadcrumbs path computation
  const breadcrumbTrail = useMemo(() => {
    const trail: { id: string | null; name: string }[] = [{ id: null, name: 'ראשי' }];
    let currId = currentFolderId;
    const visited = new Set<string>();

    const path: { id: string | null; name: string }[] = [];
    while (currId && !visited.has(currId)) {
      visited.add(currId);
      const parentFolder = activeItems.find(i => i.id === currId && i.type === 'folder');
      if (parentFolder) {
        path.unshift({ id: parentFolder.id, name: parentFolder.name });
        currId = parentFolder.parentId;
      } else {
        break;
      }
    }
    return [...trail, ...path];
  }, [currentFolderId, activeItems]);

  // Notify floating action bar when entering / exiting subfolders (Rule DRY: Uniform Back button)
  useEffect(() => {
    if (currentFolderId) {
      window.dispatchEvent(new CustomEvent('smartshare:fileshare_folder_entered'));
    } else {
      window.dispatchEvent(new CustomEvent('smartshare:fileshare_folder_exited'));
    }
  }, [currentFolderId]);
  // Detect if this partner has an explicit folder whitelist assigned anywhere in this space
  const partnerHasExplicitWhitelist = useMemo(() => {
    if (spaceRole === 'creator' || spaceRole === 'admin') return false;
    const uid = currentUserId;
    const ptok = partnerToken;
    if (!uid && !ptok) return false;

    // Check if partner is explicitly named in allowedPartners or folderPartners of any folder
    return activeItems.some(i => {
      const allowed = Array.isArray(i.allowedPartners) ? i.allowedPartners : [];
      const inAllowed = (uid && allowed.includes(uid)) || (ptok && allowed.includes(ptok));
      const fps = Array.isArray(i.folderPartners) ? i.folderPartners : [];
      const inFps = fps.some(fp => (uid && fp.partnerId === uid) || (ptok && fp.partnerId === ptok));
      return inAllowed || inFps;
    });
  }, [spaceRole, currentUserId, partnerToken, activeItems]);

  const visibleItems = useMemo(() => {
    return activeItems.filter(item => {
      // 1. Must match current folder
      if (item.parentId !== currentFolderId) return false;

      // 2. Permission check (Rule 20: default open to all members, unless restricted)
      // Check folderPartners explicit mapping first
      const hasFolderPartnerAccess = Array.isArray(item.folderPartners) && item.folderPartners.some(
        fp => (currentUserId && fp.partnerId === currentUserId) || (partnerToken && fp.partnerId === partnerToken)
      );

      if (!canAccessItem({
        spaceRole,
        userId: currentUserId,
        partnerToken,
        creatorId: space.creatorId,
        isManagedMode: isManaged,
        ownerId: item.createdBy,
        allowedPartners: item.allowedPartners,
        partnerHasExplicitWhitelist
      }) && !hasFolderPartnerAccess) {
        return false;
      }

      // 3. Search query check
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return item.name.toLowerCase().includes(q);
      }

      return true;
    });
  }, [allItems, currentFolderId, spaceRole, currentUserId, partnerToken, space.creatorId, isManaged, partnerHasExplicitWhitelist, searchQuery]);

  // Helper to cleanly separate external guest/contractor submissions & quotes from the owner's own folders!
  const isIncomingSubmissionFolder = (item: FileShareItem): boolean =>
    item.type === 'folder' &&
    (item.id.startsWith('sub_folder_') ||
      item.id.startsWith('folder_sub_') ||
      (item.name || '').startsWith('📥 ') ||
      (item.createdBy || '').startsWith('guest_'));

  const isInsideIncomingContext =
    (!currentFolderId && activeWallTab === 'incoming_submissions') ||
    Boolean(currentFolderItem && isIncomingSubmissionFolder(currentFolderItem));

  // Broadcast FileShare sub-tab context to the FloatingActionBar so bottom actions adapt cleanly!
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('smartshare:fileshare_subtab', {
        detail: { isIncoming: isInsideIncomingContext },
      })
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent('smartshare:fileshare_subtab', { detail: { isIncoming: false } })
      );
    };
  }, [isInsideIncomingContext]);

  const incomingRootFolders = useMemo(
    () => activeItems.filter((i) => !i.parentId && isIncomingSubmissionFolder(i)),
    [activeItems]
  );

  const incomingTotalFilesCount = useMemo(() => {
    const incomingFolderIds = new Set(incomingRootFolders.map((f) => f.id));
    return activeItems.filter((i) => i.type === 'file' && i.parentId && incomingFolderIds.has(i.parentId)).length;
  }, [activeItems, incomingRootFolders]);

  // Split into folders and files (strictly separated at root by activeWallTab: My Files vs Incoming Quotes/Submissions!)
  const folders = useMemo(() => {
    const allFolders = visibleItems.filter((i) => i.type === 'folder');
    if (currentFolderId) return allFolders;
    if (activeWallTab === 'incoming_submissions') {
      return allFolders.filter(isIncomingSubmissionFolder);
    }
    return allFolders.filter((f) => !isIncomingSubmissionFolder(f));
  }, [visibleItems, currentFolderId, activeWallTab]);

  const files = useMemo(() => {
    if (!currentFolderId && activeWallTab === 'incoming_submissions') return [];
    return visibleItems.filter((i) => i.type === 'file');
  }, [visibleItems, currentFolderId, activeWallTab]);
  const totalItemsInFolder = folders.length + files.length;

  // Save updated items list to Firestore
  
  // Toggle selection for single item
  const handleToggleSelectItem = (item: FileShareItem) => {
    setSelectedItemIds(prev =>
      prev.includes(item.id) ? prev.filter(id => id !== item.id) : [...prev, item.id]
    );
  };

  // Unified Cut/Copy/Paste Paste Handler (Single Source of Truth — supports BOTH same-space AND cross-space!)
  const handlePasteClipboard = async (targetFolderId: string | null) => {
    if (!clipboard || clipboard.itemIds.length === 0) return;

    if (clipboard.sourceEngine === 'vault') {
      setSaveFeedbackToast('הפריט נגזר/הועתק ממדף המסמכים — הדבק אותו במדף המסמכים (במרחב זה או במרחב אחר).');
      setTimeout(() => setSaveFeedbackToast(null), 3500);
      return;
    }

    const movingIds = new Set(clipboard.itemIds);

    // Cross-Space FileShare transfer (Space A -> Space B!)
    if (clipboard.sourceSpaceId && clipboard.sourceSpaceId !== space.id) {
      const sourceSpace = Array.isArray(spaces)
        ? spaces.find((s: any) => s.id === clipboard.sourceSpaceId)
        : null;
      const sourceAllItems: FileShareItem[] = Array.isArray(sourceSpace?.fileShareItems)
        ? sourceSpace.fileShareItems
        : [];
      const collected: FileShareItem[] = [];
      const visited = new Set<string>();
      const collectSubtree = (item: FileShareItem) => {
        if (visited.has(item.id)) return;
        visited.add(item.id);
        collected.push(item);
        if (item.type === 'folder') {
          sourceAllItems
            .filter(child => !child.deletedAt && child.parentId === item.id)
            .forEach(collectSubtree);
        }
      };
      sourceAllItems.filter(i => movingIds.has(i.id)).forEach(collectSubtree);
      if (collected.length === 0) {
        clearClipboard();
        return;
      }

      const idMap: Record<string, string> = {};
      const now = Date.now();
      collected.forEach((item, idx) => {
        idMap[item.id] = `item_${now}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
      });

      const transferredItems: FileShareItem[] = collected.map((item) => {
        const isRootSelected = movingIds.has(item.id);
        return {
          ...item,
          id: idMap[item.id],
          spaceId: space.id,
          parentId: isRootSelected ? targetFolderId : (item.parentId && idMap[item.parentId] ? idMap[item.parentId] : targetFolderId),
          createdAt: now,
        };
      });

      await saveItems([...allItems, ...transferredItems]);
      if (clipboard.mode === 'cut' && updateFileShareItems) {
        const remainingSource = sourceAllItems.filter(i => !visited.has(i.id));
        await updateFileShareItems(clipboard.sourceSpaceId, remainingSource);
      }
      setSaveFeedbackToast(
        clipboard.mode === 'copy'
          ? `📋 "${clipboard.label}" שוכפל למרחב זה בהצלחה!`
          : `✂️ "${clipboard.label}" הועבר למרחב זה בהצלחה!`
      );
      setTimeout(() => setSaveFeedbackToast(null), 3500);
      clearClipboard();
      setSelectedItemIds([]);
      setIsMultiSelect(false);
      return;
    }

    // Prevent circular folder nesting when cutting folders in same space
    if (clipboard.mode === 'cut' && targetFolderId) {
      const getDescendantIds = (pid: string): string[] => {
        const direct = allItems.filter(i => i.type === 'folder' && i.parentId === pid).map(i => i.id);
        return direct.reduce<string[]>((acc, subId) => [...acc, subId, ...getDescendantIds(subId)], []);
      };
      const forbidden = new Set<string>(clipboard.itemIds);
      clipboard.itemIds.forEach(id => getDescendantIds(id).forEach(d => forbidden.add(d)));
      if (forbidden.has(targetFolderId)) {
        alert('לא ניתן להעביר תיקייה לתוך עצמה או לתוך תת-תיקייה שלה.');
        return;
      }
    }

    const beforeSnapshot = [...allItems];
    let afterSnapshot: FileShareItem[] = beforeSnapshot;

    if (clipboard.mode === 'copy') {
      // Recursively collect entire subtree (selected folders + all descendant subfolders & files)
      const collected: FileShareItem[] = [];
      const visited = new Set<string>();
      const collectSubtree = (item: FileShareItem) => {
        if (visited.has(item.id)) return;
        visited.add(item.id);
        collected.push(item);
        if (item.type === 'folder') {
          allItems
            .filter(child => !child.deletedAt && child.parentId === item.id)
            .forEach(collectSubtree);
        }
      };
      allItems.filter(i => movingIds.has(i.id)).forEach(collectSubtree);

      const idMap: Record<string, string> = {};
      const now = Date.now();
      collected.forEach((item, idx) => {
        idMap[item.id] = `item_${now}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
      });

      const newClonedItems: FileShareItem[] = collected.map((item) => {
        const isRootSelected = movingIds.has(item.id);
        return {
          ...item,
          id: idMap[item.id],
          name: isRootSelected ? `${item.name} (עותק)` : item.name,
          parentId: isRootSelected ? targetFolderId : (item.parentId && idMap[item.parentId] ? idMap[item.parentId] : targetFolderId),
          createdAt: now,
        };
      });
      afterSnapshot = [...allItems, ...newClonedItems];
      await saveItems(afterSnapshot);
    } else {
      afterSnapshot = allItems.map(i => (movingIds.has(i.id) ? { ...i, parentId: targetFolderId } : i));
      await saveItems(afterSnapshot);
    }

    actionHistory.pushStep({
      label: clipboard.mode === 'copy' ? `העתקת "${clipboard.label}"` : `העברת "${clipboard.label}"`,
      undo: () => saveItems(beforeSnapshot),
      redo: () => saveItems(afterSnapshot),
    });

    clearClipboard();
    setSelectedItemIds([]);
    setIsMultiSelect(false);
  };

  const startCanvasPasteLongPress = (e: React.TouchEvent) => {
    if (!clipboard) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, [data-fileshare-card="true"]')) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    const x = touch.clientX;
    const y = touch.clientY;
    if (canvasLongPressTimerRef.current) clearTimeout(canvasLongPressTimerRef.current);
    canvasLongPressTimerRef.current = setTimeout(() => {
      setContextMenu({
        itemType: 'canvas',
        id: currentFolderId || 'root',
        title: currentFolderItem?.name || 'קיר השיתוף (ראשי)',
        x,
        y,
      });
      try {
        if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(40);
      } catch {}
    }, 450);
  };

  const cancelCanvasPasteLongPress = () => {
    if (canvasLongPressTimerRef.current) {
      clearTimeout(canvasLongPressTimerRef.current);
      canvasLongPressTimerRef.current = null;
    }
  };

  // Confirm batch delete items (Move to Recycle Bin for 12 hours)
  const handleConfirmBatchDelete = async () => {
    const deletingIds = new Set(selectedItemIds);
    // Recursively collect all children if any selected item is a folder
    let addedMore = true;
    while (addedMore) {
      addedMore = false;
      allItems.forEach(i => {
        if (i.parentId && deletingIds.has(i.parentId) && !deletingIds.has(i.id)) {
          deletingIds.add(i.id);
          addedMore = true;
        }
      });
    }

    const beforeSnapshot = [...allItems];
    const nowIso = new Date().toISOString();
    const next = allItems.map(i => {
      if (deletingIds.has(i.id)) {
        return { ...i, deletedAt: nowIso };
      }
      return i;
    });

    await saveItems(next);
    actionHistory.pushStep({
      label: `מחיקת ${selectedItemIds.length} פריטים`,
      undo: () => saveItems(beforeSnapshot),
      redo: () => saveItems(next),
    });
    setSelectedItemIds([]);
    setIsMultiSelect(false);
    setBatchDeleteConfirm(false);
  };

  const saveItems = async (updatedItems: FileShareItem[]) => {
    try {
      if (updateFileShareItems && space?.id) {
        await updateFileShareItems(space.id, updatedItems);
      } else {
        const spaceRef = doc(db, 'spaces', space.id);
        await updateDoc(spaceRef, sanitizeFirestoreData({ fileShareItems: updatedItems }));
      }

      // Automatically sync public shares if files inside a shared folder were added/modified
      if (currentFolderId && space?.id) {
        syncPublicFolderShares(space.id, currentFolderId, updatedItems);
      }
    } catch (err) {
      console.error('Failed to update file share items:', err);
      alert('שגיאה בשמירת הנתונים. אנא נסה שוב.');
    }
  };

  // Create new folder
  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    const newFolder: FileShareItem = {
      id: `folder_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      spaceId: space.id,
      name: newFolderName.trim(),
      type: 'folder',
      parentId: currentFolderId,
      createdAt: Date.now(),
      createdBy: currentUserId,
      creatorName: user?.realName || user?.nickname || 'שותף',
      allowedPartners: []
    };

    const next = [...allItems, newFolder];
    await saveItems(next);
    setNewFolderName('');
    setShowNewFolderModal(false);
  };

  // Handle direct file uploads (images, PDFs, documents)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.target.files;
    if (!selectedFiles || selectedFiles.length === 0) return;

    setIsUploading(true);
    setUploadProgress(`מעלה ${selectedFiles.length} קבצים...`);

    const newUploadedItems: FileShareItem[] = [];

    try {
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        setUploadProgress(`מעלה קובץ ${i + 1} מתוך ${selectedFiles.length}: ${file.name}`);

        const fileExt = file.name.split('.').pop()?.toLowerCase() || '';
        let fileType: 'pdf' | 'image' | 'doc' | 'sheet' | 'other' = 'other';
        if (fileExt === 'pdf' || file.type.includes('pdf')) fileType = 'pdf';
        else if (['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(fileExt) || file.type.includes('image')) fileType = 'image';
        else if (['xls', 'xlsx', 'csv'].includes(fileExt)) fileType = 'sheet';
        else if (['doc', 'docx', 'txt'].includes(fileExt)) fileType = 'doc';

        if (fileType === 'image') {
          // ADR: Convert raw JPG/PNG/HEIC to ultra-light, crisp WebP (Single Source of Truth)
          const webpDataUrl = await compressImage(file, 1800, 1800, 0.85);
          const baseName = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
          const webpFileName = `${baseName}.webp`;
          const storagePath = `spaces/${space.id}/fileshare/${Date.now()}_${webpFileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          const downloadUrl = await uploadImageToStorage(webpDataUrl, storagePath);
          const approxSize = Math.round((webpDataUrl.length * 3) / 4);

          const newItem: FileShareItem = {
            id: `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            spaceId: space.id,
            name: webpFileName,
            type: 'file',
            parentId: currentFolderId,
            url: downloadUrl,
            thumbnailUrl: downloadUrl,
            fileType: 'image',
            size: approxSize,
            createdAt: Date.now(),
            createdBy: currentUserId,
            creatorName: user?.realName || user?.nickname || 'שותף',
            allowedPartners: []
          };
          newUploadedItems.push(newItem);
        } else if (fileType === 'pdf') {
          // ADR Dual-Check: Analyze PDF structure to distinguish True Original from Wrapped Raster Scan
          const arrayBuffer = await file.arrayBuffer();
          const analysis = await analyzePdfStructure(arrayBuffer);
          const isOriginal = isTrueOriginalPdf(analysis, file.size);

          if (isOriginal) {
            // 1. True Original PDF (Digital signature or lightweight vector): retain raw PDF blob
            const storagePath = `spaces/${space.id}/fileshare/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
            const downloadUrl = await uploadBlobToStorage(file, storagePath);

            // Generate lightweight WebP preview thumbnail for the first page
            let previewThumbUrl: string | undefined = undefined;
            try {
              previewThumbUrl = await generatePdfFirstPageThumbnail(downloadUrl, 800, 0.75);
            } catch (_) {}

            const newItem: FileShareItem = {
              id: `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              spaceId: space.id,
              name: file.name,
              type: 'file',
              parentId: currentFolderId,
              url: downloadUrl,
              thumbnailUrl: previewThumbUrl,
              fileType: 'pdf',
              size: file.size,
              createdAt: Date.now(),
              createdBy: currentUserId,
              creatorName: user?.realName || user?.nickname || 'שותף',
              allowedPartners: []
            };
            newUploadedItems.push(newItem);
          } else {
            // 2. Wrapped Raster Scan (Heavy photos/scans wrapped as PDF without signatures):
            // ADR rule: Compress all pages to optimized WebP pages for massive 80%+ savings and instant 60fps viewing
            const baseName = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
            const webpFileName = `${baseName}.webp`;

            const webpPages = await extractPdfPages(file, 2400, 0.90);
            const approxSize = webpPages.reduce((acc, p) => acc + dataUrlBytes(p), 0);

            const uploadedPages = await Promise.all(
              webpPages.map((pageUri, p) =>
                uploadImageToStorage(
                  pageUri,
                  `spaces/${space.id}/fileshare/${Date.now()}_p${p}_${webpFileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`
                )
              )
            );
            const downloadUrl = uploadedPages[0] || '';

            const newItem: FileShareItem = {
              id: `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              spaceId: space.id,
              name: webpFileName,
              type: 'file',
              parentId: currentFolderId,
              url: downloadUrl,
              thumbnailUrl: downloadUrl,
              pages: uploadedPages,
              fileType: 'image',
              size: approxSize,
              createdAt: Date.now(),
              createdBy: currentUserId,
              creatorName: user?.realName || user?.nickname || 'שותף',
              allowedPartners: []
            };
            newUploadedItems.push(newItem);
          }
        } else {
          // Sheets, docs, etc.: preserve exact original binary fidelity
          const storagePath = `spaces/${space.id}/fileshare/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          const downloadUrl = await uploadBlobToStorage(file, storagePath);

          const newItem: FileShareItem = {
            id: `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            spaceId: space.id,
            name: file.name,
            type: 'file',
            parentId: currentFolderId,
            url: downloadUrl,
            thumbnailUrl: undefined,
            fileType,
            size: file.size,
            createdAt: Date.now(),
            createdBy: currentUserId,
            creatorName: user?.realName || user?.nickname || 'שותף',
            allowedPartners: []
          };
          newUploadedItems.push(newItem);
        }
      }

      await saveItems([...allItems, ...newUploadedItems]);
    } catch (err) {
      console.error('Error during file upload:', err);
      alert('חלק מהקבצים לא עלו בהצלחה. אנא נסה שוב.');
    } finally {
      setIsUploading(false);
      setUploadProgress('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Rename item (file or folder)
  const handleRenameItem = async (item: FileShareItem, newName: string) => {
    if (!newName.trim() || newName.trim() === item.name) return;
    const beforeSnapshot = [...allItems];
    const next = allItems.map(i => (i.id === item.id ? { ...i, name: newName.trim() } : i));
    await saveItems(next);
    actionHistory.pushStep({
      label: `שינוי שם ל-"${newName.trim()}"`,
      undo: () => saveItems(beforeSnapshot),
      redo: () => saveItems(next),
    });
  };

  // Delete item (Move to Recycle Bin for 12 hours)
  const handleDeleteItem = async (item: FileShareItem) => {
    const isFolder = item.type === 'folder';
    const confirmMsg = isFolder
      ? `האם להעביר את התיקייה "${item.name}" וכל תכולתה לסל האשפה? (נשמרת למשך 12 שעות)`
      : `האם להעביר את הקובץ "${item.name}" לסל האשפה? (נשמר למשך 12 שעות)`;

    if (!confirm(confirmMsg)) return;

    const nowIso = new Date().toISOString();

    if (isFolder) {
      // Recursively mark folder and all children as deletedAt
      const toDeleteIds = new Set<string>([item.id]);
      let addedMore = true;
      while (addedMore) {
        addedMore = false;
        allItems.forEach(i => {
          if (i.parentId && toDeleteIds.has(i.parentId) && !toDeleteIds.has(i.id)) {
            toDeleteIds.add(i.id);
            addedMore = true;
          }
        });
      }
      const next = allItems.map(i => (toDeleteIds.has(i.id) ? { ...i, deletedAt: nowIso } : i));
      await saveItems(next);
    } else {
      const next = allItems.map(i => (i.id === item.id ? { ...i, deletedAt: nowIso } : i));
      await saveItems(next);
    }
  };

  // Restore item from recycle bin
  const handleRestoreItem = async (item: TrashItem) => {
    const next = allItems.map(i => {
      if (i.id === item.id) {
        const copy = { ...i };
        delete copy.deletedAt;
        return copy;
      }
      return i;
    });
    await saveItems(next);
  };

  // Permanently delete item
  const handlePermanentDeleteItem = async (item: TrashItem) => {
    if (!confirm(`האם אתה בטוח שברצונך למחוק לצמיתות את "${item.name}"? לא ניתן יהיה לשחזר אותו.`)) return;

    if (item.rawItem?.shareLink?.token) {
      await revokePublicShare(item.rawItem.shareLink.token);
    }

    const toDeleteIds = new Set<string>([item.id]);
    let addedMore = true;
    while (addedMore) {
      addedMore = false;
      allItems.forEach(i => {
        if (i.parentId && toDeleteIds.has(i.parentId) && !toDeleteIds.has(i.id)) {
          toDeleteIds.add(i.id);
          if (i.shareLink?.token) revokePublicShare(i.shareLink.token);
          addedMore = true;
        }
      });
    }

    const next = allItems.filter(i => !toDeleteIds.has(i.id));
    await saveItems(next);
  };

  // Toggle Favorite for single item (File or Folder)
  const handleToggleFavorite = async (item: FileShareItem) => {
    const next = allItems.map(i => {
      if (i.id === item.id) {
        return { ...i, isFavorite: !i.isFavorite };
      }
      return i;
    });
    await saveItems(next);
  };

  // Edit single item in scanner
  const handleEditInScanner = (item: FileShareItem) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartshare:open_scanner_for_doc', {
        detail: {
          doc: {
            id: item.id,
            title: item.name,
            url: item.url,
            pages: item.pages && item.pages.length > 0 ? item.pages : (item.url ? [item.url] : [])
          },
          itemType: 'fileshare'
        }
      }));
    }
  };

  // Open item (Folder: navigate down. File: open universal viewer)
  const handleOpenItem = (item: FileShareItem) => {
    if (item.type === 'folder') {
      setCurrentFolderId(item.id);
      setSearchQuery('');
    } else if (item.url) {
      // Find all files in current view to allow swiping/prev/next
      const fileDocs = files.map(f => ({
        id: f.id,
        url: f.url || '',
        rawPdfUrl: f.rawPdfUrl || (f.fileType === 'pdf' || f.url?.toLowerCase().includes('.pdf') ? f.url : undefined),
        title: f.name,
        type: f.fileType || 'other',
        pages: f.pages || (f.url ? [f.url] : [])
      }));
      const idx = fileDocs.findIndex(d => d.id === item.id);
      setPreviewState({ docs: fileDocs, index: idx >= 0 ? idx : 0 });
    }
  };

  // Save public share link configuration
  const handleSaveShareLink = async (updatedLinkConfig?: ShareLinkConfig) => {
    if (!activeShareItem) return;
    const exists = allItems.some(i => i.id === activeShareItem.id);
    let next: FileShareItem[];
    if (exists) {
      next = allItems.map(i => {
        if (i.id === activeShareItem.id) {
          return {
            ...i,
            shareLink: updatedLinkConfig
          };
        }
        return i;
      });
    } else {
      // If synthetic item (such as root wall: wall_${space.id}), append it to allItems!
      next = [...allItems, { ...activeShareItem, shareLink: updatedLinkConfig }];
    }
    // Update local activeShareItem state as well so re-opening modal reflects changes immediately
    setActiveShareItem(prev => (prev && prev.id === activeShareItem.id ? { ...prev, shareLink: updatedLinkConfig } : prev));
    await saveItems(next);
  };

  // Save partner permissions
  const handleSavePrivacy = async () => {
    if (!privacyItem) return;
    const next = allItems.map(i => {
      if (i.id === privacyItem.id) {
        return {
          ...i,
          allowedPartners: selectedAllowedPartners,
          folderPartners: privacyItem.type === 'folder' ? folderPartnersConfig : undefined
        };
      }
      return i;
    });
    await saveItems(next);
    setPrivacyItem(null);
  };

  // Folder files for sharing an entire folder
  const currentFolderContainedFiles = useMemo(() => {
    if (!activeShareItem || activeShareItem.type !== 'folder') return undefined;
    // If sharing the root wall, the direct files are those with parentId === null
    if (activeShareItem.id === `wall_${space.id}` || activeShareItem.id === '__root_wall__') {
      return allItems.filter(i => !i.parentId && i.type === 'file' && !i.deletedAt);
    }
    return allItems.filter(i => i.parentId === activeShareItem.id && i.type === 'file' && !i.deletedAt);
  }, [activeShareItem, allItems, space.id]);

  const activePartners = Array.isArray(space?.members) ? space.members.filter((m: any) => m.status === 'active' || m.role === 'partner' || m.role === 'creator') : [];

  return (
    <div style={{
      background: 'var(--bg-main, #f8fafc)',
      borderRadius: '24px',
      border: '1.5px solid var(--border-light, #e2e8f0)',
      padding: '1.25rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '1rem',
      boxShadow: 'var(--shadow-sm)',
      direction: 'rtl'
    }}>
      {/* 1. WIDGET HEADER */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #4f46e5, #06b6d4)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.3rem',
            boxShadow: '0 4px 12px rgba(79, 70, 229, 0.25)'
          }}>
            📤
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.12rem', color: 'var(--text-primary)', fontWeight: 900 }}>
                שיתוף קבצים
              </h2>
              <VersionBadge />
            </div>
          </div>
        </div>

        {/* Global Stats Counter, View Switcher & Recycle Bin */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          {/* View Mode Switcher (List / Medium Grid / Large Grid) - Shown only when there are items */}
          {totalItemsInFolder > 0 && (
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setShowViewDropdown(!showViewDropdown)}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#334155',
                  padding: '4px 10px',
                  borderRadius: '10px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  boxShadow: showViewDropdown ? '0 2px 6px rgba(59,130,246,0.15)' : 'none',
                  transition: 'all 0.15s ease'
                }}
                title="שינוי תצוגת פריסה (רשימה / בינוני / גדול)"
              >
                <span style={{ fontSize: '0.9rem' }}>
                  {viewMode === 'list' ? '☰' : viewMode === 'grid_large' ? '☷' : '▦'}
                </span>
                <span>
                  {viewMode === 'list' ? 'רשימה' : viewMode === 'grid_large' ? 'גדול' : 'בינוני'}
                </span>
                <span style={{ fontSize: '0.65rem', opacity: 0.65 }}>▾</span>
              </button>

              {showViewDropdown && (
                <>
                  <div onClick={() => setShowViewDropdown(false)} style={{ position: 'fixed', inset: 0, zIndex: 9998 }} />
                  <div style={{
                    position: 'absolute',
                    top: 'calc(100% + 4px)',
                    left: 0,
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '12px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                    padding: '4px',
                    zIndex: 9999,
                    minWidth: '120px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                    animation: 'fadeIn 0.15s ease-out'
                  }}>
                    <button
                      type="button"
                      onClick={() => handleSetViewMode('list')}
                      style={{
                        border: 'none',
                        background: viewMode === 'list' ? '#eff6ff' : 'transparent',
                        color: viewMode === 'list' ? '#1d4ed8' : '#334155',
                        fontWeight: viewMode === 'list' ? 800 : 500,
                        borderRadius: '8px',
                        padding: '6px 10px',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        textAlign: 'right',
                        width: '100%'
                      }}
                    >
                      <span style={{ fontSize: '0.95rem' }}>☰</span>
                      <span>רשימה</span>
                      {viewMode === 'list' && <span style={{ marginRight: 'auto', color: '#3b82f6', fontWeight: 900 }}>✓</span>}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetViewMode('grid_medium')}
                      style={{
                        border: 'none',
                        background: viewMode === 'grid_medium' ? '#eff6ff' : 'transparent',
                        color: viewMode === 'grid_medium' ? '#1d4ed8' : '#334155',
                        fontWeight: viewMode === 'grid_medium' ? 800 : 500,
                        borderRadius: '8px',
                        padding: '6px 10px',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        textAlign: 'right',
                        width: '100%'
                      }}
                    >
                      <span style={{ fontSize: '0.95rem' }}>▦</span>
                      <span>בינוני</span>
                      {viewMode === 'grid_medium' && <span style={{ marginRight: 'auto', color: '#3b82f6', fontWeight: 900 }}>✓</span>}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetViewMode('grid_large')}
                      style={{
                        border: 'none',
                        background: viewMode === 'grid_large' ? '#eff6ff' : 'transparent',
                        color: viewMode === 'grid_large' ? '#1d4ed8' : '#334155',
                        fontWeight: viewMode === 'grid_large' ? 800 : 500,
                        borderRadius: '8px',
                        padding: '6px 10px',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        textAlign: 'right',
                        width: '100%'
                      }}
                    >
                      <span style={{ fontSize: '0.95rem' }}>☷</span>
                      <span>גדול</span>
                      {viewMode === 'grid_large' && <span style={{ marginRight: 'auto', color: '#3b82f6', fontWeight: 900 }}>✓</span>}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {deletedItems.length > 0 && (
            <button
              type="button"
              onClick={() => setShowRecycleBin(true)}
              style={{
                padding: '0.35rem 0.6rem',
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '10px',
                color: '#ef4444',
                fontWeight: 'bold',
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.25rem',
                whiteSpace: 'nowrap'
              }}
              title="סל אשפה (קבצים ותיקיות שנמחקו ב-12 השעות האחרונות)"
            >
              <span>🗑️</span>
              <span>{deletedItems.length}</span>
            </button>
          )}

          {totalItemsInFolder > 0 && (
            <span style={{ fontSize: '0.74rem', background: 'var(--bg-card, #ffffff)', border: '1px solid var(--border-light)', padding: '4px 9px', borderRadius: '10px', color: 'var(--text-secondary)', fontWeight: 700, whiteSpace: 'nowrap' }}>
              {folders.length} תיקיות • {files.length} קבצים
            </span>
          )}

          {(hasPartners || isCreator) && !isInsideIncomingContext && (
            <button
              type="button"
              onClick={() => {
                if (onOpenPartners && activePartnersCount > 0 && !currentFolderItem) {
                  onOpenPartners();
                } else {
                  setInviteModalScopeFolder(currentFolderItem);
                  setShowInviteModal(true);
                }
              }}
              style={{
                background: '#ffffff',
                color: '#334155',
                border: '1px solid #cbd5e1',
                padding: '4px 10px',
                borderRadius: '10px',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.3rem',
                whiteSpace: 'nowrap'
              }}
              title="ניהול שותפים / הזמנת שותף"
            >
              <span>👥</span>
              <span>שותפים</span>
              {activePartnersCount > 0 && (
                <span style={{
                  background: '#eff6ff',
                  color: 'var(--primary, #4f46e5)',
                  borderRadius: '999px',
                  padding: '0 5px',
                  fontSize: '0.68rem',
                  fontWeight: 800
                }}>
                  {activePartnersCount}
                </span>
              )}
            </button>
          )}

          {/* Share Entire Wall / Project Link (hidden on incoming guest submissions/quotes tab & folders!) */}
          {allItems.length > 0 && !isInsideIncomingContext && (
            <button
              type="button"
              onClick={() => {
                // If inside a folder, share that folder. If on root wall, share root project/wall
                if (currentFolderItem) {
                  setActiveShareItem(currentFolderItem);
                } else {
                  // Find or create synthetic root wall item for public sharing
                  const rootFolder: FileShareItem = (allItems.find(i => i.id === '__root_wall__' || i.id === `wall_${space.id}`) as FileShareItem) || {
                    id: `wall_${space.id}`,
                    spaceId: space.id,
                    name: space.title || 'שיתוף כל הקיר',
                    type: 'folder',
                    parentId: null,
                    createdAt: Date.now(),
                    createdBy: currentUserId,
                    creatorName: user?.realName || user?.nickname || 'שותף',
                    allowedPartners: []
                  };
                  setActiveShareItem(rootFolder);
                }
              }}
              style={{
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                color: '#ffffff',
                border: 'none',
                padding: '4px 10px',
                borderRadius: '10px',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.3rem',
                whiteSpace: 'nowrap',
                boxShadow: '0 2px 6px rgba(16, 185, 129, 0.28)'
              }}
              title={currentFolderItem ? `שתף את התיקייה "${currentFolderItem.name}" עם אנשים` : 'צור או נהל קישור שיתוף חיצוני לכל הקיר / פרויקט'}
            >
              <span>👥</span>
              <span style={{ maxWidth: '170px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {currentFolderItem ? `שתף את "${currentFolderItem.name}"` : 'שתף קיר עם אנשים'}
              </span>
            </button>
          )}

          {/* Context-Aware Share & Recipients Button:
              - On Root wall: shows Global Share Hub ("כל השיתופים" + total count across wall)
              - Inside a specific folder: shows ONLY recipients shared on this folder/its children (never a misleading global count!) */}
          {!isMultiSelect && !isInsideIncomingContext && (() => {
            if (!currentFolderItem) {
              const totalRecipients = (activeItems || []).reduce(
                (acc: number, it: any) => acc + (it?.shareLink?.recipients?.length || 0),
                0
              );
              return (
                <button
                  type="button"
                  onClick={() => setShowShareHub(true)}
                  style={{
                    background: 'rgba(79, 70, 229, 0.1)',
                    color: '#3730a3',
                    border: '1px solid rgba(79, 70, 229, 0.28)',
                    padding: '4px 10px',
                    borderRadius: '10px',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    whiteSpace: 'nowrap'
                  }}
                  title="מרכז שיתופים כללי של כל הקיר, נמענים, ספר כתובות קבוע וקבוצות"
                >
                  <span>🔗</span>
                  <span>כל השיתופים</span>
                  {totalRecipients > 0 && (
                    <span style={{
                      background: '#4f46e5',
                      color: '#ffffff',
                      borderRadius: '999px',
                      padding: '0 5px',
                      fontSize: '0.68rem',
                      fontWeight: 900
                    }}>
                      {totalRecipients}
                    </span>
                  )}
                </button>
              );
            }

            // Inside a specific folder: count recipients on this folder + descendants only
            const descendantIds = new Set<string>([currentFolderItem.id]);
            let added = true;
            while (added) {
              added = false;
              for (const it of activeItems || []) {
                if (it.parentId && descendantIds.has(it.parentId) && !descendantIds.has(it.id)) {
                  descendantIds.add(it.id);
                  added = true;
                }
              }
            }
            const folderRecipientsCount = (activeItems || [])
              .filter((it: any) => descendantIds.has(it.id))
              .reduce((acc: number, it: any) => acc + (it?.shareLink?.recipients?.length || 0), 0);

            if (folderRecipientsCount === 0) return null;

            return (
              <button
                type="button"
                onClick={() => setActiveShareItem(currentFolderItem)}
                style={{
                  background: 'rgba(79, 70, 229, 0.1)',
                  color: '#3730a3',
                  border: '1px solid rgba(79, 70, 229, 0.28)',
                  padding: '4px 10px',
                  borderRadius: '10px',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  whiteSpace: 'nowrap'
                }}
                title={`נמענים משותפים בתיקייה "${currentFolderItem.name}"`}
              >
                <span>🔗</span>
                <span>משותפים כאן</span>
                <span style={{
                  background: '#4f46e5',
                  color: '#ffffff',
                  borderRadius: '999px',
                  padding: '0 5px',
                  fontSize: '0.68rem',
                  fontWeight: 900
                }}>
                  {folderRecipientsCount}
                </span>
              </button>
            );
          })()}

          {/* Compact Guest Messages Inbox Button (moved to Floating Bar when inside Incoming Submissions tab!) */}
          {!isMultiSelect && !isInsideIncomingContext && (() => {
            const guestConvos = (space?.conversations || []).filter(
              (c: any) => typeof c?.id === 'string' && c.id.startsWith('guest_') && Array.isArray(c.messages) && c.messages.length > 0
            );
            if (guestConvos.length === 0) return null;
            const myToken = typeof getTokenForSpace === 'function' && space?.id ? getTokenForSpace(space.id) : null;
            const teamIds = new Set([user?.id, space?.creatorId, space?.createdBy, myToken, 'me', 'creator'].filter(Boolean));
            const totalUnread = guestConvos.reduce((sum: number, convo: any) => {
              const unread = (convo.messages || []).filter((m: any) => {
                if (teamIds.has(m.senderId) || m.from === 'creator') return false;
                if (m.readAt) return false;
                if (Array.isArray(m.readBy) && m.readBy.some((rid: string) => rid && (teamIds.has(rid) || !String(rid).startsWith('guest_')))) {
                  return false;
                }
                return true;
              }).length;
              return sum + unread;
            }, 0);

            return (
              <button
                type="button"
                onClick={() => setIsGuestInboxOpen(true)}
                style={{
                  position: 'relative',
                  background: totalUnread > 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(15, 23, 42, 0.06)',
                  color: totalUnread > 0 ? '#065f46' : '#334155',
                  border: totalUnread > 0 ? '1.5px solid #10b981' : '1px solid rgba(15, 23, 42, 0.15)',
                  padding: '4px 10px',
                  borderRadius: '10px',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.32rem',
                  whiteSpace: 'nowrap',
                }}
                title="תיבת הודעות מאורחי קישורי שיתוף"
              >
                <span>💬</span>
                <span>הודעות</span>
                {totalUnread > 0 && (
                  <span
                    style={{
                      background: '#ef4444',
                      color: '#ffffff',
                      borderRadius: '999px',
                      padding: '0 6px',
                      minWidth: '18px',
                      height: '18px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.68rem',
                      fontWeight: 900,
                      boxShadow: '0 2px 6px rgba(239,68,68,0.4)',
                    }}
                  >
                    {totalUnread}
                  </span>
                )}
              </button>
            );
          })()}

          {/* Word-style Undo / Redo Bar (appears automatically after any move/copy/rename/delete) */}
          <UndoRedoBar
            canUndo={actionHistory.canUndo}
            canRedo={actionHistory.canRedo}
            lastUndoLabel={actionHistory.lastUndoLabel}
            lastRedoLabel={actionHistory.lastRedoLabel}
            isApplying={actionHistory.isApplying}
            onUndo={actionHistory.undo}
            onRedo={actionHistory.redo}
          />
        </div>
      </div>

      {/* UNIFIED STICKY CUT/COPY/PASTE CLIPBOARD BAR (DRY Single Source of Truth) */}
      <VaultTransferClipboardBar
        clipboard={clipboard}
        currentLocationLabel={currentFolderItem?.name || 'קיר השיתוף (רמה ראשית)'}
        onPasteHere={() => handlePasteClipboard(currentFolderId)}
        onCancel={() => clearClipboard()}
      />

      {/* 2. BREADCRUMBS BAR (Shown when navigating inside folders) */}
      {breadcrumbTrail.length > 1 && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.45rem',
          background: 'rgba(99, 102, 241, 0.06)',
          padding: '0.5rem 0.85rem',
          borderRadius: '12px',
          border: '1px solid rgba(99, 102, 241, 0.18)',
          fontSize: '0.84rem',
          overflowX: 'auto',
          whiteSpace: 'nowrap',
          direction: 'rtl'
        }}>
          {breadcrumbTrail.map((crumb, idx) => {
            const isLast = idx === breadcrumbTrail.length - 1;

            return (
              <React.Fragment key={crumb.id || 'root'}>
                {idx > 0 && <span style={{ color: 'var(--text-secondary)' }}>/</span>}
                <span
                  onClick={() => !isLast && setCurrentFolderId(crumb.id)}
                  style={{
                    color: isLast ? 'var(--text-primary)' : 'var(--primary)',
                    fontWeight: isLast ? 800 : 600,
                    cursor: isLast ? 'default' : 'pointer',
                    textDecoration: isLast ? 'none' : 'underline',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    flexShrink: 0
                  }}
                >
                  <span>{crumb.id === null ? '🏠 ראשי' : `📁 ${crumb.name}`}</span>
                </span>
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* MULTI-SELECT FLOATING ACTION BAR */}
      {isMultiSelect && (() => {
        const currentItemIds = visibleItems.map(i => i.id);
        const isAllSelected = currentItemIds.length > 0 && currentItemIds.every(id => selectedItemIds.includes(id));

        const actions: BatchToolbarAction[] = [];

        // Single or Multi edit/merge in scanner
        if (hasScanner) {
          if (selectedItemIds.length === 1) {
            const targetItem = allItems.find(i => i.id === selectedItemIds[0]);
            if (targetItem && targetItem.type === 'file') {
              actions.push({
                id: 'edit',
                label: 'עריכה',
                icon: '✂️',
                variant: 'primary',
                title: 'עריכה ופילטור הקובץ בסורק',
                onClick: () => {
                  setIsMultiSelect(false);
                  setSelectedItemIds([]);
                  handleEditInScanner(targetItem);
                }
              });
            }
          } else if (selectedItemIds.length > 1) {
            const selectedFiles = selectedItemIds
              .map(id => allItems.find(i => i.id === id))
              .filter(i => i && i.type === 'file') as FileShareItem[];

            if (selectedFiles.length > 1) {
              actions.push({
                id: 'merge',
                label: 'איחוד',
                icon: '📜',
                variant: 'primary',
                title: 'איחוד הקבצים הנבחרים בסורק',
                onClick: () => {
                  setIsMultiSelect(false);
                  setSelectedItemIds([]);
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('smartshare:open_scanner_for_doc', {
                      detail: {
                        docs: selectedFiles.map(f => ({
                          id: f.id,
                          title: f.name,
                          url: f.url,
                          pages: f.pages && f.pages.length > 0 ? f.pages : (f.url ? [f.url] : [])
                        })),
                        itemType: 'fileshare'
                      }
                    }));
                  }
                }
              });
            }
          }
        }

        actions.push({
          id: 'cut',
          label: 'גזור',
          icon: '✂️',
          variant: 'info',
          title: 'גזור פריטים נבחרים להעברה לתיקייה אחרת',
          onClick: () => {
            const firstSelected = allItems.find(i => selectedItemIds.includes(i.id));
            setClipboard({
              mode: 'cut',
              sourceEngine: 'fileshare',
              sourceSpaceId: space.id,
              sourceSpaceTitle: space.title,
              itemType: firstSelected?.type === 'folder' ? 'folder' : 'document',
              itemIds: [...selectedItemIds],
              label: selectedItemIds.length === 1 ? (firstSelected?.name || 'פריט') : `${selectedItemIds.length} פריטים`,
              sourceFolderId: currentFolderId,
            });
            setIsMultiSelect(false);
            setSelectedItemIds([]);
          }
        });

        actions.push({
          id: 'copy',
          label: 'העתק',
          icon: '📋',
          variant: 'info',
          title: 'העתק פריטים נבחרים לשכפול בתיקייה אחרת',
          onClick: () => {
            const firstSelected = allItems.find(i => selectedItemIds.includes(i.id));
            setClipboard({
              mode: 'copy',
              sourceEngine: 'fileshare',
              sourceSpaceId: space.id,
              sourceSpaceTitle: space.title,
              itemType: firstSelected?.type === 'folder' ? 'folder' : 'document',
              itemIds: [...selectedItemIds],
              label: selectedItemIds.length === 1 ? (firstSelected?.name || 'פריט') : `${selectedItemIds.length} פריטים`,
              sourceFolderId: currentFolderId,
            });
            setIsMultiSelect(false);
            setSelectedItemIds([]);
          }
        });

        actions.push({
          id: 'delete',
          label: 'מחק',
          icon: '🗑️',
          variant: 'danger',
          title: 'מחק פריטים נבחרים',
          onClick: () => setBatchDeleteConfirm(true)
        });

        return (
          <BatchActionToolbar
            selectedCount={selectedItemIds.length}
            totalCount={currentItemIds.length}
            isAllSelected={isAllSelected}
            onToggleSelectAll={() => {
              if (isAllSelected) {
                setSelectedItemIds(prev => prev.filter(id => !currentItemIds.includes(id)));
              } else {
                setSelectedItemIds(prev => Array.from(new Set([...prev, ...currentItemIds])));
              }
            }}
            onCancel={() => {
              setIsMultiSelect(false);
              setSelectedItemIds([]);
            }}
            actions={actions}
            topPosition="70px"
          />
        );
      })()}

      {/* 2.5. GUEST MESSAGES INBOX MODAL (Opened from compact 💬 הודעות toolbar button) */}
      {isGuestInboxOpen && (() => {
        const guestConvos = (space?.conversations || []).filter(
          (c: any) => typeof c?.id === 'string' && c.id.startsWith('guest_') && Array.isArray(c.messages) && c.messages.length > 0
        );
        const myToken = typeof getTokenForSpace === 'function' && space?.id ? getTokenForSpace(space.id) : null;
        const teamIds = new Set([user?.id, space?.creatorId, space?.createdBy, myToken, 'me', 'creator'].filter(Boolean));

        const threads: GuestInboxThread[] = guestConvos.map((convo: any) => {
          const guestToken = convo.id.replace('guest_', '');
          let guestName = 'אורח מקישור';
          let guestPhone: string | undefined;
          let itemName: string | undefined;
          let shareToken: string | undefined;

          for (const it of allItems) {
            const found = (it.shareLink?.recipients || []).find(
              (r: any) => r.token === guestToken || r.id === guestToken || r.chatChannelId === convo.id
            );
            if (found) {
              guestName = found.recipientName || guestName;
              guestPhone = found.phone;
              itemName = it.name;
              shareToken = found.token || it.shareLink?.token;
              break;
            }
            if (it.shareLink?.token === guestToken && it.name) {
              guestName = `אורח ב-${it.name}`;
              itemName = it.name;
              shareToken = it.shareLink?.token;
            }
          }

          const unreadCount = (convo.messages || []).filter((m: any) => {
            if (teamIds.has(m.senderId) || m.from === 'creator') return false;
            if (m.readAt) return false;
            if (Array.isArray(m.readBy) && m.readBy.some((rid: string) => rid && (teamIds.has(rid) || !String(rid).startsWith('guest_')))) {
              return false;
            }
            return true;
          }).length;

          const lastMsg = convo.messages[convo.messages.length - 1];
          const lastAt = lastMsg?.createdAt ? new Date(lastMsg.createdAt).getTime() : 0;

          return {
            convoId: convo.id,
            guestName,
            guestPhone,
            itemName,
            shareToken,
            unreadCount,
            lastMessageText: lastMsg?.text ? String(lastMsg.text) : '',
            lastMessageAt: Number.isFinite(lastAt) ? lastAt : 0,
            totalMessages: convo.messages.length,
          };
        });

        return (
          <GuestMessagesInboxModal
            isOpen={isGuestInboxOpen}
            threads={threads}
            onClose={() => setIsGuestInboxOpen(false)}
            onSelectThread={(convoId) => {
              const readerId = user?.id || space?.creatorId || myToken;
              if (readerId && space?.id && typeof markConversationRead === 'function') {
                markConversationRead(space.id, convoId, readerId);
              }
              setIsGuestInboxOpen(false);
              openChat(convoId);
            }}
          />
        );
      })()}

      {/* 2.5 DEDICATED 2-TAB SEPARATION: Owner's Shared Files vs Incoming Guest Submissions / Price Quotes */}
      {!currentFolderId && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '0.35rem',
            padding: '0.28rem',
            background: '#e2e8f0',
            borderRadius: '14px',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setActiveWallTab('my_files');
              setCurrentFolderId(null);
            }}
            style={{
              border: 'none',
              borderRadius: '11px',
              padding: '0.52rem 0.5rem',
              fontSize: '0.8rem',
              fontWeight: 900,
              cursor: 'pointer',
              background: activeWallTab === 'my_files' ? '#ffffff' : 'transparent',
              color: activeWallTab === 'my_files' ? '#0f172a' : '#475569',
              boxShadow: activeWallTab === 'my_files' ? '0 2px 8px rgba(15,23,42,0.08)' : 'none',
              transition: 'all 0.15s',
            }}
          >
            📂 הקבצים שלי
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveWallTab('incoming_submissions');
              setCurrentFolderId(null);
            }}
            style={{
              border: 'none',
              borderRadius: '11px',
              padding: '0.52rem 0.5rem',
              fontSize: '0.8rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.35rem',
              background: activeWallTab === 'incoming_submissions' ? '#ffffff' : 'transparent',
              color: activeWallTab === 'incoming_submissions' ? '#4338ca' : '#475569',
              boxShadow: activeWallTab === 'incoming_submissions' ? '0 2px 8px rgba(79,70,229,0.14)' : 'none',
              transition: 'all 0.15s',
            }}
          >
            <span>📥 הצעות והגשות</span>
            {(incomingTotalFilesCount > 0 || incomingRootFolders.length > 0) && (
              <span
                style={{
                  background: activeWallTab === 'incoming_submissions' ? '#4f46e5' : '#ef4444',
                  color: '#ffffff',
                  fontSize: '0.68rem',
                  fontWeight: 900,
                  padding: '1px 6px',
                  borderRadius: '999px',
                  lineHeight: 1.3,
                }}
              >
                {incomingTotalFilesCount || incomingRootFolders.length}
              </span>
            )}
          </button>
        </div>
      )}

      {/* 2.6 SENDER BUSINESS CARD BANNER (Shown inside any incoming guest/contractor submission folder!) */}
      {currentFolderItem && isIncomingSubmissionFolder(currentFolderItem) && (
        <IncomingSenderCardBanner
          folder={currentFolderItem}
          allItems={allItems}
          filesCount={files.length}
          onOpenChat={(channelId) => openChat(channelId)}
        />
      )}

      {/* 3. SEARCH BAR & HIDDEN UPLOAD INPUT (Shown only when there are at least 3 items to avoid clutter when empty/minimal) */}
      <input 
        ref={fileInputRef}
        type="file" 
        multiple 
        accept="*/*,image/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.dwg,.dxf,.dwf,.dwfx"
        onChange={handleFileUpload} 
        style={{ display: 'none' }}
      />

      {(totalItemsInFolder >= 3 || searchQuery.trim().length > 0) && (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', width: '100%' }}>
          {/* Search input */}
          <div style={{ flex: 1, width: '100%' }}>
            <input
              type="text"
              placeholder="🔍 חפש קובץ או תיקייה..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '0.65rem 0.85rem',
                borderRadius: '12px',
                border: '1px solid var(--border-light)',
                background: 'var(--bg-card, #ffffff)',
                fontSize: '0.85rem',
                color: 'var(--text-primary)',
                boxSizing: 'border-box'
              }}
            />
          </div>
        </div>
      )}

      {/* Uploading Status Banner */}
      {isUploading && (
        <div style={{
          background: 'rgba(99, 102, 241, 0.1)',
          border: '1px solid var(--primary)',
          color: 'var(--primary)',
          padding: '0.65rem 1rem',
          borderRadius: '12px',
          fontSize: '0.82rem',
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem'
        }}>
          <span>⏳</span>
          <span>{uploadProgress || 'מעלה נתונים לענן מאובטח...'}</span>
        </div>
      )}

      {/* 4. ITEMS LIST (FOLDERS & FILES ACCORDING TO VIEW MODE) */}
      <div
        onTouchStart={startCanvasPasteLongPress}
        onTouchMove={cancelCanvasPasteLongPress}
        onTouchEnd={cancelCanvasPasteLongPress}
        onContextMenu={(e) => {
          if (!clipboard) return;
          const target = e.target as HTMLElement | null;
          if (target?.closest('button, a, input')) return;
          e.preventDefault();
          setContextMenu({
            itemType: 'canvas',
            id: currentFolderId || 'root',
            title: currentFolderItem?.name || 'קיר השיתוף (ראשי)',
            x: e.clientX,
            y: e.clientY,
          });
        }}
        style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minHeight: clipboard ? '240px' : undefined }}
      >
        {/* Table Header when in List View */}
        {viewMode === 'list' && (folders.length > 0 || files.length > 0) && (
          <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', paddingBottom: '2px' }}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: isMultiSelect ? '26px 36px 30px 38px minmax(130px, 1fr) 95px 125px' : '36px 30px 38px minmax(130px, 1fr) 95px 125px',
              minWidth: isMultiSelect ? '475px' : '445px',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.35rem 0.6rem',
              background: '#f1f5f9',
              borderRadius: '8px',
              fontSize: '0.72rem',
              fontWeight: 800,
              color: '#475569'
            }}>
              {isMultiSelect && <span style={{ textAlign: 'center' }}>בחר</span>}
              <span style={{ textAlign: 'center' }}>מס'</span>
              <span style={{ textAlign: 'center' }} title="מועדף / רלוונטי">⭐</span>
              <span>תצוגה</span>
              <span>שם הפריט</span>
              <span style={{ textAlign: 'right' }}>תאריך / משקל</span>
              <span style={{ textAlign: 'center' }}>פעולות</span>
            </div>
          </div>
        )}

        {/* FOLDERS SECTION */}
        {folders.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#64748b', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span>📁</span>
              <span>תיקיות ({folders.length}):</span>
            </div>

            <div style={{
              display: viewMode === 'list' ? 'flex' : 'grid',
              flexDirection: viewMode === 'list' ? 'column' : undefined,
              gridTemplateColumns: viewMode === 'grid_large' 
                ? 'repeat(auto-fill, minmax(175px, 1fr))' 
                : (viewMode === 'grid_medium' ? 'repeat(auto-fill, minmax(125px, 1fr))' : undefined),
              gap: '0.75rem'
            }}>
              {folders.map(folder => {
                const subItemCount = allItems.filter(i => i.parentId === folder.id && !i.deletedAt).length;
                return (
                  <FileShareItemCard
                    key={folder.id}
                    item={folder}
                    viewMode={viewMode}
                    containedItemCount={subItemCount}
                    onOpen={handleOpenItem}
                    onManageLink={item => setActiveShareItem(item)}
                    onManagePermissions={item => {
                      setPrivacyItem(item);
                      setSelectedAllowedPartners(item.allowedPartners || []);
                      setFolderPartnersConfig(item.folderPartners || []);
                    }}
                    onRename={handleRenameItem}
                    onDelete={handleDeleteItem}
                    onToggleFavorite={handleToggleFavorite}
                    isMultiSelect={isMultiSelect}
                    isSelected={selectedItemIds.includes(folder.id)}
                    isCut={clipboard?.mode === 'cut' && clipboard.sourceEngine === 'fileshare' && clipboard.sourceSpaceId === space.id && clipboard.itemIds.includes(folder.id)}
                    onToggleSelect={handleToggleSelectItem}
                    onContextMenuAction={(item, x, y) => {
                      setContextMenu({
                        itemType: 'folder',
                        id: item.id,
                        title: item.name,
                        x,
                        y,
                      });
                    }}
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* FILES SECTION */}
        {files.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {folders.length > 0 && (
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#64748b', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span>📄</span>
                <span>קבצים ({files.length}):</span>
              </div>
            )}

            <div style={{
              display: viewMode === 'list' ? 'flex' : 'grid',
              flexDirection: viewMode === 'list' ? 'column' : undefined,
              gridTemplateColumns: viewMode === 'grid_large' 
                ? 'repeat(auto-fill, minmax(175px, 1fr))' 
                : (viewMode === 'grid_medium' ? 'repeat(auto-fill, minmax(125px, 1fr))' : undefined),
              gap: '0.75rem'
            }}>
              {files.map((file, idx) => (
                <FileShareItemCard
                  key={file.id}
                  item={file}
                  itemIndex={idx}
                  viewMode={viewMode}
                  onOpen={handleOpenItem}
                  onManageLink={item => setActiveShareItem(item)}
                  onManagePermissions={item => {
                    setPrivacyItem(item);
                    setSelectedAllowedPartners(item.allowedPartners || []);
                    setFolderPartnersConfig(item.folderPartners || []);
                  }}
                  onRename={handleRenameItem}
                  onDelete={handleDeleteItem}
                  onToggleFavorite={handleToggleFavorite}
                  onEditInScanner={handleEditInScanner}
                  hasScanner={hasScanner}
                  isMultiSelect={isMultiSelect}
                  isSelected={selectedItemIds.includes(file.id)}
                  isCut={clipboard?.mode === 'cut' && clipboard.sourceEngine === 'fileshare' && clipboard.sourceSpaceId === space.id && clipboard.itemIds.includes(file.id)}
                  onToggleSelect={handleToggleSelectItem}
                  onContextMenuAction={(item, x, y) => {
                    setContextMenu({
                      itemType: 'document',
                      id: item.id,
                      title: item.name,
                      x,
                      y,
                    });
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {/* EMPTY STATE */}
        {folders.length === 0 && files.length === 0 && !isUploading && (
          <div style={{
            background: 'linear-gradient(180deg, var(--bg-card, #ffffff) 0%, rgba(248, 250, 252, 0.85) 100%)',
            borderRadius: '20px',
            border: '2px dashed var(--border-light, #cbd5e1)',
            padding: '2.5rem 1.25rem',
            textAlign: 'center',
            color: 'var(--text-secondary)',
            boxShadow: '0 4px 16px rgba(0,0,0,0.03)'
          }}>
            <div style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              background: '#eff6ff',
              border: '2px solid #dbeafe',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '2rem',
              margin: '0 auto 1rem auto',
              boxShadow: '0 4px 12px rgba(59, 130, 246, 0.12)'
            }}>
              📂
            </div>

            <h3 style={{ margin: '0 0 0.4rem 0', fontSize: '1.1rem', fontWeight: 900, color: 'var(--text-primary)' }}>
              מרכז שיתוף הקבצים ריק כרגע
            </h3>

            <p style={{ margin: '0 auto 1.25rem auto', maxWidth: '380px', fontSize: '0.85rem', lineHeight: '1.5', color: '#64748b' }}>
              כאן אתה יכול לרכז מסמכים, תיקיות וקבצים שתרצה לשתף בצורה מאובטחת מקיר אחד – עם שותפי המרחב או באמצעות קישורים חיצוניים.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', justifyContent: 'center', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  background: 'var(--primary, #4f46e5)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '12px',
                  padding: '0.6rem 1.15rem',
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  boxShadow: '0 2px 8px rgba(79, 70, 229, 0.25)',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>📤</span> העלה קבצים לכאן
              </button>

              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                style={{
                  background: 'rgba(99, 102, 241, 0.08)',
                  color: 'var(--primary, #4f46e5)',
                  border: '1.5px solid var(--primary, #4f46e5)',
                  borderRadius: '12px',
                  padding: '0.55rem 1rem',
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>📥</span> ייבא קובץ קיים ממרחב
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 5. CREATE / EDIT PUBLIC SHARE LINK MODAL */}
      <CreateShareLinkModal
        isOpen={Boolean(activeShareItem)}
        item={activeShareItem ? (allItems.find(i => i.id === activeShareItem.id) || activeShareItem) : null}
        space={space}
        spaceTitle={space.title || 'המרחב שלי'}
        folderFiles={currentFolderContainedFiles}
        allSpaceFolders={activeItems.filter(i => i.type === 'folder').map(f => ({ id: f.id, name: f.name, parentId: f.parentId }))}
        allSpaceFiles={activeItems.filter(i => i.type === 'file')}
        spaceLogoUrl={space.features?.includes('business_card') ? space.logoUrl : undefined}
        businessCard={space.features?.includes('business_card') ? space.settings?.businessCard : undefined}
        onClose={() => setActiveShareItem(null)}
        onSaved={handleSaveShareLink}
      />

      {/* 6. GLOBAL PRIVACY & ACCESS MODAL (Rule 20) */}
      {privacyItem && (
        <div 
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(8px)',
            zIndex: 100000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            direction: 'rtl'
          }}
          onClick={() => setPrivacyItem(null)}
        >
          <div 
            style={{
              background: 'var(--bg-card, #ffffff)',
              width: '100%',
              maxWidth: '440px',
              borderRadius: '24px',
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                🔒 הגדרת הרשאות ופרטיות (גלובאלי)
              </h3>
              <button 
                type="button" 
                onClick={() => setPrivacyItem(null)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '1.1rem' }}
              >
                ✕
              </button>
            </div>

            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              קבע מי יכול לצפות בפריט: <strong>{privacyItem.name}</strong>
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxHeight: '360px', overflowY: 'auto' }}>
              {/* Option 1: 🌐 Open to everyone in space (Rule 20 default) */}
              <label style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                padding: '0.7rem 0.85rem',
                background: selectedAllowedPartners.length === 0 ? 'rgba(99, 102, 241, 0.1)' : 'var(--bg-main)',
                border: selectedAllowedPartners.length === 0 ? '1.5px solid var(--primary)' : '1px solid transparent',
                borderRadius: '12px',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.84rem'
              }}>
                <input 
                  type="radio"
                  name="privacyScope"
                  checked={selectedAllowedPartners.length === 0}
                  onChange={() => {
                    setSelectedAllowedPartners([]);
                    setFolderPartnersConfig([]);
                  }}
                  style={{ accentColor: 'var(--primary)' }}
                />
                <div>
                  <div style={{ color: 'var(--text-primary)' }}>🌐 פתוח לכל חברי המרחב (ברירת מחדל)</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 500 }}>כל מי שיש לו גישה למרחב יכול לצפות בפריט זה</div>
                </div>
              </label>

              {/* Option 2: 👤 Solo / Only Me */}
              <label style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                padding: '0.7rem 0.85rem',
                background: selectedAllowedPartners.includes('__only_me__') ? 'rgba(99, 102, 241, 0.1)' : 'var(--bg-main)',
                border: selectedAllowedPartners.includes('__only_me__') ? '1.5px solid var(--primary)' : '1px solid transparent',
                borderRadius: '12px',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.84rem'
              }}>
                <input 
                  type="radio"
                  name="privacyScope"
                  checked={selectedAllowedPartners.includes('__only_me__')}
                  onChange={() => {
                    setSelectedAllowedPartners(['__only_me__']);
                    setFolderPartnersConfig([]);
                  }}
                  style={{ accentColor: 'var(--primary)' }}
                />
                <div>
                  <div style={{ color: 'var(--text-primary)' }}>👤 פרויקט סולו (רק לעצמי - פרטי לחלוטין)</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 500 }}>רק אתה כמנהל המרחב תוכל לצפות ולנהל פריט זה</div>
                </div>
              </label>

              {/* Option 3: 🛡️ Admins Only */}
              <label style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                padding: '0.7rem 0.85rem',
                background: selectedAllowedPartners.includes('__creator_vault_secret__') ? 'rgba(99, 102, 241, 0.1)' : 'var(--bg-main)',
                border: selectedAllowedPartners.includes('__creator_vault_secret__') ? '1.5px solid var(--primary)' : '1px solid transparent',
                borderRadius: '12px',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.84rem'
              }}>
                <input 
                  type="radio"
                  name="privacyScope"
                  checked={selectedAllowedPartners.includes('__creator_vault_secret__')}
                  onChange={() => {
                    setSelectedAllowedPartners(['__creator_vault_secret__']);
                    setFolderPartnersConfig([]);
                  }}
                  style={{ accentColor: 'var(--primary)' }}
                />
                <div>
                  <div style={{ color: 'var(--text-primary)' }}>🛡️ מנהלי המרחב בלבד</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 500 }}>גישה ליוצר ומנהלי המרחב בלבד</div>
                </div>
              </label>

              {/* Option 4: Specific Members / Project Partners (Dedicated Local Role & Permissions) */}
              {activePartners.length > 0 && (
                <div style={{ marginTop: '0.4rem', borderTop: '1px solid var(--border-light)', paddingTop: '0.5rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                    👥 שיוך שותפים ייעודיים {privacyItem?.type === 'folder' ? 'לפרויקט / תיקייה זו' : 'לפריט זה'}:
                  </div>
                  <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.72rem', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                    תוכל להגדיר שותף ספציפי כספק, לקוח או שותף כללי, ולקבוע אם יש לו הרשאת ניהול מקומית בתיקייה או הרשאת צפייה בלבד.
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    {activePartners.map((m: any) => {
                      const partnerId = m.userId || m.id;
                      const isChecked = selectedAllowedPartners.includes(partnerId);
                      const currentPartnerConfig = folderPartnersConfig.find(fp => fp.partnerId === partnerId) || {
                        partnerId,
                        role: 'admin' as const,
                        partnerType: 'general' as const
                      };

                      return (
                        <div
                          key={partnerId}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.35rem',
                            padding: '0.55rem 0.75rem',
                            background: isChecked ? 'rgba(99, 102, 241, 0.08)' : 'var(--bg-main, #f8fafc)',
                            border: isChecked ? '1.5px solid var(--primary, #4f46e5)' : '1px solid var(--border-light, #e2e8f0)',
                            borderRadius: '12px',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <label 
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              cursor: 'pointer',
                              fontSize: '0.82rem',
                              color: 'var(--text-primary)',
                              fontWeight: isChecked ? 800 : 600
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <input 
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  if (isChecked) {
                                    setSelectedAllowedPartners(prev => prev.filter(id => id !== partnerId));
                                    setFolderPartnersConfig(prev => prev.filter(fp => fp.partnerId !== partnerId));
                                  } else {
                                    setSelectedAllowedPartners(prev => [
                                      ...prev.filter(id => id !== '__only_me__' && id !== '__creator_vault_secret__'),
                                      partnerId
                                    ]);
                                    setFolderPartnersConfig(prev => [
                                      ...prev.filter(fp => fp.partnerId !== partnerId),
                                      {
                                        partnerId,
                                        name: m.name || m.email,
                                        role: 'admin',
                                        partnerType: 'general',
                                        assignedAt: Date.now()
                                      }
                                    ]);
                                  }
                                }}
                                style={{ accentColor: 'var(--primary)' }}
                              />
                              <span>{m.name || m.email || 'חבר מרחב'} {m.role === 'creator' ? '(יוצר המרחב)' : ''}</span>
                            </div>
                            {isChecked && (
                              <span style={{ fontSize: '0.68rem', color: '#4f46e5', fontWeight: 800, background: '#eff6ff', padding: '1px 6px', borderRadius: '4px' }}>
                                מורשה ✓
                              </span>
                            )}
                          </label>

                          {/* Role & Partner Type Controls (Shown when partner is checked and item is a folder) */}
                          {isChecked && privacyItem?.type === 'folder' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.2rem', paddingTop: '0.35rem', borderTop: '1px dashed #cbd5e1', flexWrap: 'wrap' }}>
                              {/* Partner Type: Client / Provider / General */}
                              <div style={{ display: 'flex', gap: '0.2rem', alignItems: 'center' }}>
                                <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>תפקיד:</span>
                                {(
                                  [
                                    { id: 'client', label: '👤 לקוח' },
                                    { id: 'provider', label: '🛠️ ספק' },
                                    { id: 'general', label: '🤝 שותף' }
                                  ] as const
                                ).map(t => (
                                  <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => {
                                      setFolderPartnersConfig(prev => {
                                        const exists = prev.find(fp => fp.partnerId === partnerId);
                                        if (exists) {
                                          return prev.map(fp => fp.partnerId === partnerId ? { ...fp, partnerType: t.id } : fp);
                                        }
                                        return [...prev, { partnerId, name: m.name, role: 'admin', partnerType: t.id, assignedAt: Date.now() }];
                                      });
                                    }}
                                    style={{
                                      padding: '2px 5px',
                                      borderRadius: '6px',
                                      fontSize: '0.68rem',
                                      fontWeight: currentPartnerConfig.partnerType === t.id ? 800 : 500,
                                      border: currentPartnerConfig.partnerType === t.id ? '1px solid #4f46e5' : '1px solid #e2e8f0',
                                      background: currentPartnerConfig.partnerType === t.id ? '#4f46e5' : '#ffffff',
                                      color: currentPartnerConfig.partnerType === t.id ? '#ffffff' : '#475569',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    {t.label}
                                  </button>
                                ))}
                              </div>

                              {/* Local Access Permission: Admin vs Viewer */}
                              <div style={{ display: 'flex', gap: '0.2rem', alignItems: 'center', marginRight: 'auto' }}>
                                <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>הרשאה:</span>
                                {(
                                  [
                                    { id: 'admin', label: '⚡ מנהל תיקייה' },
                                    { id: 'viewer', label: '👁️ צפייה בלבד' }
                                  ] as const
                                ).map(p => (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => {
                                      setFolderPartnersConfig(prev => {
                                        const exists = prev.find(fp => fp.partnerId === partnerId);
                                        if (exists) {
                                          return prev.map(fp => fp.partnerId === partnerId ? { ...fp, role: p.id } : fp);
                                        }
                                        return [...prev, { partnerId, name: m.name, role: p.id, partnerType: 'general', assignedAt: Date.now() }];
                                      });
                                    }}
                                    style={{
                                      padding: '2px 6px',
                                      borderRadius: '6px',
                                      fontSize: '0.68rem',
                                      fontWeight: currentPartnerConfig.role === p.id ? 800 : 500,
                                      border: currentPartnerConfig.role === p.id ? '1px solid #059669' : '1px solid #e2e8f0',
                                      background: currentPartnerConfig.role === p.id ? '#ecfdf5' : '#ffffff',
                                      color: currentPartnerConfig.role === p.id ? '#059669' : '#475569',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    {p.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick Invite New Partner via System Module */}
              <div style={{ marginTop: '0.4rem', borderTop: '1px dashed var(--border-light)', paddingTop: '0.6rem' }}>
                <button
                  type="button"
                  onClick={() => {
                    const currentItem = privacyItem;
                    setPrivacyItem(null);
                    setInviteModalScopeFolder(currentItem);
                    setShowInviteModal(true);
                  }}
                  style={{
                    width: '100%',
                    padding: '0.65rem',
                    borderRadius: '12px',
                    border: '1.5px dashed var(--primary)',
                    background: 'rgba(99, 102, 241, 0.05)',
                    color: 'var(--primary)',
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem',
                    transition: 'all 0.2s'
                  }}
                >
                  <span>👥➕</span>
                  <span>הזמן שותף חדש {privacyItem?.type === 'folder' ? 'לתיקייה זו' : 'למרחב'} (תוסף שותפים)</span>
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setPrivacyItem(null)}
                style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', border: '1px solid var(--border-light)', background: 'transparent', cursor: 'pointer', fontWeight: 700 }}
              >
                ביטול
              </button>
              <button
                type="button"
                onClick={handleSavePrivacy}
                style={{ flex: 1.5, padding: '0.75rem', borderRadius: '12px', border: 'none', background: 'var(--primary)', color: '#ffffff', cursor: 'pointer', fontWeight: 800 }}
              >
                שמור הרשאות
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UNIFIED WINDOWS / DRIVE LONG-PRESS CONTEXT MENU (DRY Single Source of Truth) */}
      <VaultContextMenuPopover
        menu={contextMenu}
        clipboard={clipboard}
        onClose={() => setContextMenu(null)}
        onCut={() => {
          if (!contextMenu || contextMenu.itemType === 'canvas') return;
          setClipboard({
            mode: 'cut',
            sourceEngine: 'fileshare',
            sourceSpaceId: space.id,
            sourceSpaceTitle: space.title,
            itemType: contextMenu.itemType,
            itemIds: [contextMenu.id],
            label: contextMenu.title,
            sourceFolderId: currentFolderId,
          });
        }}
        onCopy={() => {
          if (!contextMenu || contextMenu.itemType === 'canvas') return;
          setClipboard({
            mode: 'copy',
            sourceEngine: 'fileshare',
            sourceSpaceId: space.id,
            sourceSpaceTitle: space.title,
            itemType: contextMenu.itemType,
            itemIds: [contextMenu.id],
            label: contextMenu.title,
            sourceFolderId: currentFolderId,
          });
        }}
        onPasteIntoTarget={
          contextMenu?.itemType === 'canvas'
            ? () => handlePasteClipboard(currentFolderId)
            : contextMenu?.itemType === 'folder'
              ? () => handlePasteClipboard(contextMenu.id)
              : undefined
        }
        onCancelClipboard={() => clearClipboard()}
        onSelectMultiple={() => {
          if (!contextMenu || contextMenu.itemType === 'canvas') return;
          setIsMultiSelect(true);
          setSelectedItemIds((prev) => (prev.includes(contextMenu.id) ? prev : [...prev, contextMenu.id]));
        }}
        onDelete={() => {
          if (!contextMenu || contextMenu.itemType === 'canvas') return;
          const targetItem = allItems.find((i) => i.id === contextMenu.id);
          if (targetItem) handleDeleteItem(targetItem);
        }}
      />

      {/* BATCH DELETE CONFIRM MODAL */}
      <ConfirmModal
        isOpen={batchDeleteConfirm}
        title="מחיקת פריטים נבחרים"
        message={`האם אתה בטוח שברצונך למחוק ${selectedItemIds.length} פריטים נבחרים? פעולה זו תמחק גם את כל הקבצים שבתוך תיקיות שנבחרו.`}
        confirmText="מחק פריטים"
        onConfirm={handleConfirmBatchDelete}
        onClose={() => setBatchDeleteConfirm(false)}
      />

      {/* 7. NEW FOLDER MODAL */}
      {showNewFolderModal && (
        <div 
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(8px)',
            zIndex: 100000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            direction: 'rtl'
          }}
          onClick={() => setShowNewFolderModal(false)}
        >
          <div 
            style={{
              background: 'var(--bg-card, #ffffff)',
              width: '100%',
              maxWidth: '380px',
              borderRadius: '24px',
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem'
            }}
            onClick={e => e.stopPropagation()}
          >
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              📁 יצירת תיקייה חדשה
            </h3>

            <input
              type="text"
              placeholder="שם התיקייה..."
              autoFocus
              value={newFolderName}
              onChange={e => setNewFolderName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') handleCreateFolder();
              }}
              style={{
                width: '100%',
                padding: '0.65rem 0.85rem',
                borderRadius: '12px',
                border: '1.5px solid var(--primary)',
                fontSize: '0.9rem',
                color: 'var(--text-primary)',
                boxSizing: 'border-box'
              }}
            />

            <div style={{ display: 'flex', gap: '0.6rem' }}>
              <button
                type="button"
                onClick={() => setShowNewFolderModal(false)}
                style={{ flex: 1, padding: '0.75rem', borderRadius: '12px', border: '1px solid var(--border-light)', background: 'transparent', cursor: 'pointer', fontWeight: 700 }}
              >
                ביטול
              </button>
              <button
                type="button"
                onClick={handleCreateFolder}
                style={{ flex: 1.5, padding: '0.75rem', borderRadius: '12px', border: 'none', background: 'var(--primary)', color: '#ffffff', cursor: 'pointer', fontWeight: 800 }}
              >
                צור תיקייה
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. IMPORT EXISTING FILE MODAL (Zero Storage Duplication) */}
      <ImportExistingFileModal
        isOpen={showImportModal}
        currentSpaceId={space.id}
        currentFolderId={currentFolderId}
        onClose={() => setShowImportModal(false)}
        onImport={async (importedItem) => {
          const next = [...allItems, importedItem];
          await saveItems(next);
        }}
      />

      {/* 9. UNIVERSAL VIEWER FOR IN-APP PREVIEW */}
      {previewState && (
        <UniversalViewerModal
          docs={previewState.docs}
          initialIndex={previewState.index}
          onClose={() => setPreviewState(null)}
        />
      )}

      {/* 10. GLOBAL RECYCLE BIN MODAL (Single Source of Truth) */}
      {showRecycleBin && (
        <GlobalRecycleBinModal
          isOpen={showRecycleBin}
          onClose={() => setShowRecycleBin(false)}
          items={deletedItems.map(item => {
            const parentF = item.parentId ? allItems.find(p => p.id === item.parentId) : null;
            const origin = parentF ? `שיתוף קבצים / תיקיית "${parentF.name}"` : 'שיתוף קבצים / ראשי';
            return {
              id: item.id,
              name: item.name,
              type: item.type === 'folder' ? 'folder' : 'file',
              originLocation: origin,
              deletedAt: item.deletedAt,
              thumbnailUrl: item.thumbnailUrl,
              url: item.url,
              pages: item.pages,
              rawItem: item
            };
          })}
          onRestore={handleRestoreItem}
          onPermanentDelete={handlePermanentDeleteItem}
          onPreviewItem={(item) => {
            if (item.url) {
              setPreviewState({
                docs: [{
                  id: item.id,
                  url: item.url,
                  title: item.name,
                  pages: item.pages || [item.url]
                }],
                index: 0
              });
            }
          }}
        />
      )}
      {/* 11. PARTNERS INVITE MODAL (Reusing Global System Partner Module) */}
      {showInviteModal && (
        <PartnersInviteModal
          space={space}
          initialScopeFolder={inviteModalScopeFolder}
          onClose={() => {
            setShowInviteModal(false);
            setInviteModalScopeFolder(null);
          }}
        />
      )}

      {/* SHARE, RECIPIENTS & GROUPS HUB MODAL */}
      {showShareHub && (
        <ShareHubModal
          isOpen={showShareHub}
          onClose={() => setShowShareHub(false)}
          spaceTitle={space?.title || 'מרחב שיתוף'}
          items={activeItems || []}
          onOpenItemShare={(targetItem) => setActiveShareItem(targetItem)}
          onPreviewFile={(fileObj, contained) => {
            const list = (contained && contained.length > 0 ? contained : [fileObj]).map((f) => ({
              id: f.id,
              url: f.url || '',
              title: f.name,
              type: f.fileType || (f.url?.toLowerCase().includes('.pdf') ? 'pdf' : 'image'),
              thumbnailUrl: f.thumbnailUrl,
              pages: f.pages
            }));
            const idx = list.findIndex((d) => d.id === fileObj.id);
            setPreviewState({ docs: list, index: idx >= 0 ? idx : 0 });
          }}
        />
      )}

      {/* FLOATING ACTION FEEDBACK TOAST */}
      {saveFeedbackToast && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'linear-gradient(135deg, #10b981, #059669)',
          color: '#ffffff',
          padding: '0.75rem 1.4rem',
          borderRadius: '50px',
          boxShadow: '0 8px 24px rgba(16, 185, 129, 0.35)',
          zIndex: 100000,
          fontWeight: 800,
          fontSize: '0.88rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          direction: 'rtl',
          animation: 'fadeIn 0.2s ease-out'
        }}>
          <span>✓</span>
          <span>{saveFeedbackToast}</span>
        </div>
      )}
    </div>
  );
}
