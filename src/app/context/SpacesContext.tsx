'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { AVAILABLE_FEATURES } from '../data/features';
import { isAuthenticPartnerName, calculateCurrentSharesSnapshot } from '../../utils/partnerUtils';
import { useAuth } from './AuthContext';
import { logFinanceEventToSpaceCalendar } from '@/services/calendarLedgerBridge';
import { auth, db } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { triggerPushNotification } from '@/utils/notifications';
import { collection, doc, onSnapshot, setDoc, deleteDoc, updateDoc, addDoc, getDocs, runTransaction, query, where, limit } from 'firebase/firestore';
import {
  appendSpaceAuditLogSubcollection,
  batchDeleteSpaceDocumentsSubcollection,
  batchUpsertSpaceDocumentsSubcollection,
  deleteSpaceDocumentSubcollection,
  fetchSpaceDocumentsSubcollectionOnce,
  mergeAuditLogsDualRead,
  mergeDocumentsDualRead,
  migrateLegacySpaceSubcollections,
  patchSpaceDocumentSubcollection,
  subscribeSpaceAuditLogsSubcollection,
  subscribeSpaceDocumentsSubcollection,
  upsertSpaceDocumentSubcollection,
} from '@/services/spaceSubcollectionsService';

/**
 * Single Source of Truth: computes the flat `memberIds` index array on every Space document
 * so Firestore server-side queries (`where('memberIds', 'array-contains', uid)`) and
 * Firestore Security Rules only ever transmit a user's OWN spaces!
 */
export function computeSpaceMemberIds(space: any): string[] {
  const ids = new Set<string>();
  if (space?.creatorId && typeof space.creatorId === 'string') {
    ids.add(space.creatorId);
  }
  if (Array.isArray(space?.members)) {
    space.members.forEach((m: any) => {
      if (m?.userId && typeof m.userId === 'string' && m.status !== 'removed') {
        ids.add(m.userId);
      }
    });
  }
  if (Array.isArray(space?.pendingInvites)) {
    space.pendingInvites.forEach((inv: any) => {
      if (inv?.targetUserId && typeof inv.targetUserId === 'string') {
        ids.add(inv.targetUserId);
      }
    });
  }
  return Array.from(ids);
}

export type FeatureId = string;
export type InvoiceStatus = 'approved' | 'pending' | 'dispute' | 'missing';


export interface InboxItem {
  id: string;
  imageUrl: string;
  status: 'processing' | 'ready' | 'irrelevant' | 'error' | 'duplicate' | 'pending';
  ocrData?: any;
  createdAt: string;
  uploadedBy: string;
  suggestedPayerId?: string;
}

export interface InvoiceDeletionRequest {
  requestedBy: string;
  requestedById: string;
  requestedAt: string;
  reason?: string;
  approversNeeded: string[];
  approversAgreed: string[];
  status: 'pending' | 'rejected' | 'approved';
}

export interface InvoiceSupportingDoc {
  id: string;
  url: string;
  title: string;
  kind?: 'bank_transfer' | 'delivery_note' | 'other';
  mimeType?: string;
  uploadedAt: string;
  uploadedBy?: string;
}

export interface Invoice {
  isActive?: boolean;
  isStoreCredit?: boolean;
  excludedMembers?: string[];
  deletionRequest?: InvoiceDeletionRequest;
  createdAt?: string;
  id: string;
  amount: number | null;
  supplier: string | null;
  payerName: string | null;
  date: string;
  status: InvoiceStatus;
  note: string;
  approvalsNeeded: number;
  approvalsReceived: number;
  approvedBy?: string[];
  vatRate: number; 
  /** When true, expense has NO VAT component (e.g. מס שבח, מס רכישה, היטל השבחה). Amount is full net expense. */
  isNoVat?: boolean;
  category: string; 
  hasAttachment: boolean; 
  attachmentUrl?: string;
  payerId?: string;
  /** Multi-payer split mapping: userId -> exact amount (₪) paid by that partner for this invoice */
  payerSplits?: Record<string, number>;
  /** Payer split mode metadata ('single' | 'all_by_shares' | 'custom_split') */
  payerSplitMode?: 'single' | 'all_by_shares' | 'custom_split';
  vatNumber?: string;
    documentType?: string;
  invoiceNumber?: string;
  sharesSnapshot?: Record<string, number>;
  /** Idempotent rollup link back to a Contract Sub-Ledger payment (ADR-020) */
  linkedContractLedgerId?: string;
  linkedContractPaymentId?: string;
  /** All pages of a multi-page attachment (attachmentUrl is always the first page). */
  attachmentPages?: string[];
  /** Optional raw original PDF URL (preserved for digitally signed or vector original invoices) */
  rawPdfUrl?: string;
  /** Non-accounting supporting attachments (e.g. bank transfer confirmation, delivery note).
   * Strictly excluded from calculations, Excel/ZIP exports, and NEVER clears the missing-invoice warning! */
  supportingDocs?: InvoiceSupportingDoc[];
  /** Amount before the last invoice-driven correction (a single number – no files are kept, to save storage). */
  previousAmount?: number | null;
  ocrData?: any;
  isOcrMismatched?: boolean;
}

export interface AttachFilePayload {
  /** First page / single file (already uploaded, e.g. WebP url). */
  url: string;
  /** All pages when the file has more than one. */
  pages?: string[];
  /** Optional raw original PDF URL (preserved for digitally signed or vector original invoices) */
  rawPdfUrl?: string;
  /** Non-accounting supporting attachments (e.g. bank transfer confirmation, delivery note).
   * Strictly excluded from calculations, Excel/ZIP exports, and NEVER clears the missing-invoice warning! */
  supportingDocs?: InvoiceSupportingDoc[];
  /** Optional correction of the expense amount to the invoice amount. */
  newAmount?: number | null;
}

export interface Comment {
  id: string;
  authorName: string;
  avatarUrl?: string;
  text: string;
  timestamp: string;
}

export interface MediaItem {
  id: string;
  type: 'photo' | 'video' | 'message';
  url?: string;
  thumbnailUrl?: string;
  avatarUrl?: string; 
  authorStatus?: string; 
  content?: string;
  authorName: string;
  authorId?: string;
  timestamp: string;
  likes: number;
  comments?: Comment[];
  fontFamily?: string;
  backgroundColor?: string;
  rotation?: number;
  isCard?: boolean;
  stickerId?: string;
  stickerPosition?: string;
  signatureUrl?: string;
  
  // Canvas Editor Properties
  x?: number;
  y?: number;
  scale?: number;
  width?: number;
  height?: number;
  pageIndex?: number;
  zIndex?: number;

  slotIndex?: number;
  attachedPhotoUrl?: string;
}


export interface DocumentShelf {
  id: string;
  name: string;
  allowedPartners: string[]; // empty means public
  createdAt: string;
  coverImage?: string;
  logoUrl?: string;
  icon?: string;
  highlightColor?: string;
  deletedAt?: string;
  ownerId?: string;
  createdBy?: string;
}

export interface ShelfEventComment {
  id: string;
  userId: string;
  text: string;
  createdAt: string;
}

export interface ShelfEvent {
  id: string;
  shelfId: string;
  title: string;
  description: string;
  eventDate: string; // Contextual date
  createdAt: string;
  createdBy: string;
  documentIds: string[];
  comments: ShelfEventComment[];
  tasks?: { id: string; text: string; isCompleted: boolean; documentId?: string; completedAt?: string }[];
}

export interface DocumentFolder {
  id: string;
  shelfId: string;
  parentId?: string | null;
  name: string;
  stationId?: string | null;
  propertyId?: string | null;
  propertyName?: string;
  allowedPartners?: string[];
  createdAt: string;
  deletedAt?: string;
  ownerId?: string;
  createdBy?: string;
}

export interface SpaceDocument {
  id: string;
  shelfId: string;
  folderId?: string | null;
  propertyId?: string | null;
  propertyName?: string;
  partitionName?: string;
  url: string;
  title: string;
  type: 'document' | 'image' | 'pdf' | 'video';
  addedBy: string;
  addedByName?: string;
  createdAt: string;
  thumbnailUrl?: string;
  pages?: string[];
  storageTarget?: 'cloud' | 'local' | 'gdrive';
  rawPdfUrl?: string;
  deletedAt?: string;
  note?: string;
  fileSize?: number;
  isFavorite?: boolean;
  docNumber?: number;
  linkedDocIds?: string[];
  linkType?: 'payment' | 'related' | 'appendix';
  linkedShelfIds?: string[];
  dHash?: string;
  readBy?: string[];
  allowedPartners?: string[];
  ownerId?: string;
}

export interface TargetedAnnouncementItem {
  id: string;
  text: string;
  enabled: boolean;
  author: string;
  creatorId?: string;
  targetUserIds: string[];
  targetUserNames: string[];
  expiresAt?: string | null;
  durationHours?: number | null;
  showOnce?: boolean;
  createdAt: string;
}

export interface GlobalAnnouncement {
  announcementText?: string;
  announcementEnabled?: boolean;
  announcementId?: string;
  announcementAuthor?: string;
  announcementCreatorId?: string;
  announcementExpiresAt?: string | null;
  announcementDurationHours?: number | null;
  announcementShowOnce?: boolean;
  announcementTargetUserIds?: string[];
  announcementTargetUserNames?: string[];
  targetedAnnouncements?: TargetedAnnouncementItem[];
}

export interface BusinessCardSettings {
  businessName?: string;
  slogan?: string;
  phone?: string;
  whatsapp?: string;
  websiteUrl?: string;
  portfolioUrl?: string;
  portfolioDescription?: string;
  logoUrl?: string;
}

export interface SpaceSettings {
  isManagedMode?: boolean;
  isCustomShare?: boolean;
  customCategories?: string[];
  defaultVatRate: number;
  allowPartnersToEditWall: boolean;
  mySharePercentage?: number;
  showVaultTimeline?: boolean;
  sharedExpensesOnly?: boolean;
  disableSettlements?: boolean;
  monthlyRollingDefault?: boolean;
  /** Enables the decoupled Vendors, Clients & Rental Sub-Ledgers tab inside Finance (OFF by default) */
  enableContractLedgers?: boolean;
  /** Role preset for the `rental` template ('landlord' = income/multi-unit, 'tenant' = expense/single-home) */
  rentalRole?: 'landlord' | 'tenant';
  announcementText?: string;
  announcementEnabled?: boolean;
  announcementId?: string;
  announcementAuthor?: string;
  announcementCreatorId?: string;
  announcementExpiresAt?: string | null;
  announcementDurationHours?: number | null;
  announcementShowOnce?: boolean;
  targetedAnnouncements?: TargetedAnnouncementItem[];
  businessCard?: BusinessCardSettings;
}

export interface SpaceMessage {
  id: string;
  senderId: string;
  text: string;
  createdAt: string;
  readBy: string[];
}

export interface SpaceConversation {
  id: string;
  type: 'group' | 'p2p';
  participants: string[];
  messages: SpaceMessage[];
}

export interface SpaceMember {
  messages?: any[];
  disputeResolved?: boolean;
  status?: any;
  disputeMessage?: string;
  userId: string;
  name: string; 
  canUpload: boolean;
  canDelete: boolean;
  canEdit: boolean;
  canEditShares?: boolean;
  canAddPlugins?: boolean;
  canEditSettings?: boolean;
  canInvitePartners?: boolean;
  localAvatarUrl?: string; 
  useNickname?: boolean; 
  sharePercentage?: number;
  isActive?: boolean;
  welcomed?: boolean;
  joinedAt?: string;
  createdAt?: string;
  isRetroactive?: boolean;
  role?: 'creator' | 'admin' | 'partner';
  shareChangeRequest?: { proposedShare: number; creatorShare: number; timestamp: string; };

  extensionMessage?: string;
}


export interface AuditRecord {
  id: string;
  timestamp: string;
  actionType: 'MEMBER_LEFT' | 'MEMBER_REMOVED' | 'SHARES_UPDATED' | 'AUTO_BALANCE' | 'EDIT_INVOICE' | 'DELETE_INVOICE' | 'OTHER' | 'SYSTEM_ALERT';
  performedBy: string; // userId of who performed the action
  details: string; // Human readable explanation
  invoiceId?: string;
}

export interface PendingGroupMember {
  id: string; // userId or guest token
  name: string;
  phone?: string;
  avatarUrl?: string;
  requestedAt: string;
  inviterName?: string;
  inviterId?: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface Space {
  creatorId?: string;
  createdBy?: string;
  createdAt?: string;
  pendingInvites?: any[];
  pendingGroupMembers?: PendingGroupMember[];
  conversations?: SpaceConversation[];
  inboxItems?: any[];
  inbox?: any[];
  id: string;
  title: string;
  description: string;
  icon: string;
  updatedAt: string;
  features: FeatureId[];
  settings: SpaceSettings;
  invoices: Invoice[];
  documents?: SpaceDocument[];
  /** Lightweight metadata kept on root space doc while documents live in `spaces/{id}/documents` subcollection */
  docCount?: number;
  lastDocumentAt?: string;
  lastDocumentBy?: string;
  subcollectionsMigratedV1?: boolean;
  documentFolders?: DocumentFolder[];
  shelves?: DocumentShelf[];
  shelfEvents?: ShelfEvent[];
  mediaItems: MediaItem[];
  fileShareItems?: any[];
  /** Hidden from Home project cards; serves as the user's personal general sharing folder inside /shares */
  isPersonalShareHub?: boolean;
  members: SpaceMember[];
  auditLogs?: AuditRecord[];
  date?: string;
  coverImage?: string;
  logoUrl?: string;
  albumSize?: 'A3-landscape' | 'A4-landscape' | 'A4-portrait' | 'square';
  albumAtmospherePhotos?: string[];
  status?: 'active' | 'pending_deletion';
  deletionScheduledFor?: string;
  deletedBy?: string;
  deletedByName?: string;
  deletedAt?: string;
}

interface SpacesContextType {
  requestGroupJoin: (spaceId: string, member: { id: string; name: string; phone?: string; avatarUrl?: string; inviterName?: string; inviterId?: string }) => Promise<void>;
  approveGroupMember: (spaceId: string, memberId: string) => Promise<void>;
  rejectGroupMember: (spaceId: string, memberId: string) => Promise<void>;
  approveAllGroupMembers: (spaceId: string) => Promise<void>;
  migrateGuestToRealUser: (spaceId: string, userId: string, realUid: string, realName: string) => void;

  setExtensionMessage?: any;
  sendConversationMessage?: any;
  markConversationRead?: any;
    personalInbox: any[];
    setPersonalInbox: React.Dispatch<React.SetStateAction<any[]>>;
  fetchPersonalInbox: () => Promise<void>;
  addToPersonalInbox: (item: any) => Promise<string>;
  removeFromPersonalInbox: (itemId: string) => Promise<void>;
  updatePersonalInboxItem: (itemId: string, updates: any) => Promise<void>;

  updateSharesBulk: (spaceId: string, myShare: number, partnerShares: Record<string, number>, scope?: 'from_now_on' | 'retroactive') => void;
  approveShareChange: (spaceId: string, userId: string) => void;
  rejectShareChange: (spaceId: string, userId: string) => void;
  approveExtension: (spaceId: string, memberId: string) => void;
  spaces: Space[];
  addSpace: (space: Omit<Space, 'id' | 'updatedAt' | 'settings' | 'invoices' | 'mediaItems' | 'date' | 'coverImage'>) => Promise<string>;
  deleteSpace: (spaceId: string) => void;
  permanentlyDeleteSpace: (spaceId: string) => Promise<void>;
  restoreSpace: (spaceId: string) => void;
  updateSpaceTitle: (spaceId: string, newTitle: string) => void;
  updateSpaceDate: (spaceId: string, newDate: string) => void;
  updateSpaceCover: (spaceId: string, newCoverUrl: string) => void;
  updateSpaceLogo: (spaceId: string, newLogoUrl: string) => void;
  updateSpaceIcon: (spaceId: string, newIcon: string) => void;
  toggleFeature: (spaceId: string, featureId: FeatureId, performedBy?: string) => void;
  updateSpaceSettings: (spaceId: string, newSettings: Partial<SpaceSettings>) => void;
  updateFileShareItems: (spaceId: string, items: any[]) => Promise<boolean>;
  updateInvoice: (spaceId: string, invoiceId: string, updates: Partial<Invoice>, performedBy?: string, actionDetail?: string) => void;
  attachFileToInvoice: (spaceId: string, invoiceId: string, payload: AttachFilePayload, performer: { id: string; name: string }) => void;

  addInvoice: (spaceId: string, invoice: Omit<Invoice, 'id'>) => void;
  approveAndRouteInvoice: (spaceId: string, invoice: Omit<Invoice, 'id'>, inboxItemId: string) => Promise<boolean>;
  addInboxItems: (spaceId: string, items: Omit<InboxItem, 'id' | 'createdAt'>[]) => void;
  updateInboxItem: (spaceId: string, itemId: string, updates: Partial<InboxItem>) => void;
  removeInboxItem: (spaceId: string, itemId: string) => void;

  addMediaItem: (spaceId: string, item: Omit<MediaItem, 'id' | 'timestamp' | 'likes'>) => void;
  updateMediaItem: (spaceId: string, mediaId: string, updates: Partial<MediaItem>) => void;
  addDocument: (spaceId: string, doc: Omit<SpaceDocument, 'id' | 'createdAt'>) => string;
  waitForSpaceWrites: (spaceId: string) => Promise<void>;
  addDocumentAndLinkToEvent: (spaceId: string, doc: Omit<SpaceDocument, 'id' | 'createdAt'>, eventId: string) => string;
  updateDocument: (spaceId: string, docId: string, updates: Partial<SpaceDocument>) => void;
  mergeDocuments: (spaceId: string, primaryDocId: string, primaryUpdates: Partial<SpaceDocument>, secondaryDocIds: string[]) => void;
  removeDocument: (spaceId: string, docId: string) => void;
  restoreDocument: (spaceId: string, docId: string) => void;
  permanentlyDeleteDocument: (spaceId: string, docId: string) => void;
  addDocumentFolder: (spaceId: string, folder: Omit<DocumentFolder, 'id' | 'createdAt'>) => string;
  updateDocumentFolder: (spaceId: string, folderId: string, updates: Partial<DocumentFolder>) => void;
  removeDocumentFolder: (spaceId: string, folderId: string) => void;
  restoreDocumentFolder: (spaceId: string, folderId: string) => void;
  permanentlyDeleteDocumentFolder: (spaceId: string, folderId: string) => void;
  moveDocumentFolder: (spaceId: string, folderId: string, targetShelfId: string, targetParentFolderId?: string | null) => void;
  exportDocumentFolderToSpace: (
    sourceSpaceId: string,
    folderId: string,
    targetSpaceId: string,
    targetShelfId?: string | null,
    targetParentFolderId?: string | null,
    actionType?: 'copy' | 'move'
  ) => Promise<void>;
  exportShelfToSpace: (
    sourceSpaceId: string,
    shelfId: string,
    targetSpaceId: string,
    actionType?: 'copy' | 'move'
  ) => Promise<void>;
  addShelf: (spaceId: string, shelf: Omit<DocumentShelf, 'id' | 'createdAt'>) => string;
  updateShelf: (spaceId: string, shelfId: string, updates: Partial<DocumentShelf>) => void;
  removeShelf: (spaceId: string, shelfId: string) => void;
  restoreShelf: (spaceId: string, shelfId: string) => void;
  permanentlyDeleteShelf: (spaceId: string, shelfId: string) => void;
  addShelfEvent: (spaceId: string, event: Omit<ShelfEvent, 'id' | 'createdAt' | 'createdBy' | 'comments'>) => void;
  updateShelfEvent: (spaceId: string, eventId: string, updates: Partial<ShelfEvent>) => void;
  removeShelfEvent: (spaceId: string, eventId: string) => void;
  addShelfEventComment: (spaceId: string, eventId: string, text: string) => void;
  removeShelfEventComment: (spaceId: string, eventId: string, commentId: string) => void;
  removeMediaItem: (spaceId: string, mediaId: string) => void;
  likeMediaItem: (spaceId: string, mediaId: string) => void;
  addComment: (spaceId: string, mediaId: string, comment: Omit<Comment, 'id' | 'timestamp'>) => void;
  deleteComment: (spaceId: string, mediaId: string, commentId: string) => void;
  updateMemberPermissions: (spaceId: string, userId: string, permissions: Partial<SpaceMember>) => void;
  updateMemberStatus: (spaceId: string, userId: string, status: 'active' | 'pending' | 'disputed', message?: string) => void;
  updateMemberRole: (spaceId: string, userId: string, role: 'admin' | 'partner') => void;
  removeMember: (spaceId: string, userId: string, performedBy: string, forceHardDelete?: boolean) => void;
  reactivateMember: (spaceId: string, userId: string, performedBy: string) => void;
  autoBalanceShares: (spaceId: string, performedBy: string) => void;
  devResetSpace: (spaceId: string, currentUserId: string) => void;
  addAuditLog: (spaceId: string, log: Omit<AuditRecord, 'id' | 'timestamp'>) => void;
  joinSpace: (spaceId: string, userId: string, name: string) => void;
  getRoleForSpace: (spaceId: string) => 'creator' | 'admin' | 'partner' | 'none';
  getTokenForSpace: (spaceId: string) => string | null;
  finalizeGuestJoin: (
    spaceId: string, 
    name: string, 
    isRetroactive: boolean, 
    userId: string, 
    inviteToken?: string,
    customShare?: number,
    sharesPlan?: { creator: number; partners?: Record<string, number> }
  ) => void;
  declinePendingInvite: (spaceId: string, token: string) => void;
  createPendingInvite: (spaceId: string, inviteData: {
    token: string;
    name?: string;
    isRetroactive: boolean;
    guestShare: number;
    creatorShare: number;
    partnerShares?: Record<string, number>;
    targetUserId?: string;
  }) => void;
  updateAlbumSettings: (spaceId: string, size: 'A3-landscape' | 'A4-landscape' | 'A4-portrait' | 'square', newPhotos: string[]) => void;
  updateAtmospherePhoto: (spaceId: string, index: number, newUrl: string) => void;
  moveMediaItem: (spaceId: string, mediaId: string, newPageNumber: number, newSlotIndex: number) => void;
  togglePendingInviteRetroactive: (spaceId: string, token: string, isRetroactive: boolean) => void;
  updatePendingInviteShare: (spaceId: string, token: string, sharePercentage: number) => void;
  toggleMemberRetroactive: (spaceId: string, userId: string, isRetroactive: boolean) => void;
  requestInvoiceDeletion: (spaceId: string, invoiceId: string, requestedBy: string, requestedById: string, reason?: string) => Promise<boolean>;
  respondToInvoiceDeletionRequest: (spaceId: string, invoiceId: string, approverId: string, approved: boolean, reason?: string) => Promise<void>;
  globalAnnouncement: GlobalAnnouncement;
  updateGlobalAnnouncement: (updates: Partial<GlobalAnnouncement>) => Promise<void>;
  isLoaded: boolean;
}

const defaultSettings: SpaceSettings = {
  defaultVatRate: 18, 
  allowPartnersToEditWall: false,
};

const initialSpaces: Space[] = [
  {
    id: '1',
    title: 'גולדה',
    description: 'מרחב מבוסס על תבנית ניהול הוצאות / התחשבנויות',
    icon: '💰',
    updatedAt: '\u05e2\u05d5\u05d3\u05db\u05df \u05e2\u05db\u05e9\u05d9\u05d5',
    features: ['finance', 'scanner', 'partners'],
    settings: defaultSettings,
    invoices: [],
    mediaItems: [],
    members: [],
  },
];

const SpacesContext = createContext<SpacesContextType | undefined>(undefined);

export function SpacesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname();
  const [firebaseAuthUid, setFirebaseAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseAuthUid(fbUser?.uid || null);
    });
    return () => unsub();
  }, []);
  const [spacesBase, setSpacesBase] = useState<Omit<Space, 'mediaItems'>[]>([]);
  const spacesBaseRef = useRef<Omit<Space, 'mediaItems'>[]>([]);
  // Keep ref strictly synced during renders for outside reads if needed
  spacesBaseRef.current = spacesBase;
  const [mediaItemsBySpace, setMediaItemsBySpace] = useState<Record<string, MediaItem[]>>({});
  // Zero-Downtime Subcollections state (`spaces/{id}/documents` & `spaces/{id}/auditLogs`)
  const [subDocumentsBySpace, setSubDocumentsBySpace] = useState<Record<string, SpaceDocument[]>>({});
  const subDocumentsBySpaceRef = useRef<Record<string, SpaceDocument[]>>({});
  subDocumentsBySpaceRef.current = subDocumentsBySpace;
  const [subAuditLogsBySpace, setSubAuditLogsBySpace] = useState<Record<string, AuditRecord[]>>({});
  const deletedSubDocIdsRef = useRef<Record<string, Set<string>>>({});
  const [isLoaded, setIsLoaded] = useState(false);
  const [personalInbox, setPersonalInbox] = useState<any[]>([]);
  const [globalAnnouncement, setGlobalAnnouncement] = useState<GlobalAnnouncement>({});
  const mediaUnsubscribes = useRef<Record<string, () => void>>({});
  const docsUnsubscribes = useRef<Record<string, () => void>>({});
  const auditUnsubscribes = useRef<Record<string, () => void>>({});
  // Per-space write queue + active mutation list to prevent stale onSnapshot rollbacks during rapid sequential updates (e.g. scan -> fileSize measure -> move folder)
  const spaceWriteQueueRef = useRef<Record<string, Promise<any>>>({});
  const pendingSpaceMutationsRef = useRef<Record<string, Array<{ id: string; mutator: (space: Omit<Space, 'mediaItems'>) => Omit<Space, 'mediaItems'> }>>>({});

  const getMergedDocsForSpace = (spaceId: string): SpaceDocument[] => {
    const baseSpace = spacesBaseRef.current.find((s) => s.id === spaceId);
    return mergeDocumentsDualRead(
      subDocumentsBySpaceRef.current[spaceId],
      baseSpace?.documents,
      deletedSubDocIdsRef.current[spaceId]
    );
  };

  const enqueueSubcollectionWrite = (spaceId: string, task: () => Promise<void>): Promise<void> => {
    const prev = spaceWriteQueueRef.current[spaceId] || Promise.resolve();
    const next = prev.then(
      () => task().catch((err) => console.warn('[SpacesContext] Subcollection write warning:', spaceId, err)),
      () => task().catch((err) => console.warn('[SpacesContext] Subcollection write warning:', spaceId, err))
    );
    spaceWriteQueueRef.current[spaceId] = next;
    return next;
  };

  const recentAuditFingerprintsRef = useRef<Map<string, number>>(new Map());
  const writeAuditLogSubcollection = (spaceId: string, log: AuditRecord) => {
    const fp = `${spaceId}|${log.actionType}|${log.performedBy}|${log.details}`;
    const now = Date.now();
    const lastTs = recentAuditFingerprintsRef.current.get(fp) || 0;
    // Deduplicate optimistic + transaction replay within 2.5s so each user action writes exactly 1 audit doc
    if (now - lastTs < 2500) return;
    recentAuditFingerprintsRef.current.set(fp, now);

    setSubAuditLogsBySpace((prev) => {
      const existing = prev[spaceId] || [];
      if (existing.some((l) => l.id === log.id)) return prev;
      return { ...prev, [spaceId]: [log, ...existing] };
    });
    appendSpaceAuditLogSubcollection(spaceId, log).catch((err) => {
      console.warn('[SpacesContext] auditLog subcollection write warning:', spaceId, err);
    });
  };

  const updateGlobalAnnouncement = async (updates: Partial<GlobalAnnouncement>) => {
    setGlobalAnnouncement(prev => {
      const next = { ...prev, ...updates };
      setDoc(doc(db, 'spaces', '__global_announcement__'), next, { merge: true }).catch(console.error);
      return next;
    });
  };

  const getTokenForSpace = (spaceId: string): string | null => {
    if (user && user.spaceKeys && user.spaceKeys[spaceId]) {
      return user.spaceKeys[spaceId].token || null;
    }
    if (typeof window !== 'undefined') {
      try {
        const localKeys = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
        if (localKeys[spaceId]) return localKeys[spaceId].token || null;
      } catch(e) {}
    }
    return null;
  };

  const getRoleForSpace = (spaceId: string): 'creator' | 'admin' | 'partner' | 'none' => {
    const space = spacesBase.find(s => s.id === spaceId);

    // 1. Check if user is the direct creator
    if (user?.id && space?.creatorId && user.id === space.creatorId) {
      return 'creator';
    }

    // 2. Check if user has explicit 'admin' role in space.members
    if (user?.id && space?.members) {
      const currentMember = space.members.find((m: any) => m.userId === user.id && m.isActive !== false);
      if (currentMember?.role === 'admin') {
        return 'admin';
      }
      if (currentMember?.role === 'creator') {
        return 'creator';
      }
    }

    // 3. Check Auth Context (Single Source of Truth in Firestore)
    if (user && user.spaceKeys && user.spaceKeys[spaceId]) {
      return user.spaceKeys[spaceId].role as any;
    }

    // 4. Check Local Storage (Fallback for pre-sync / anonymous users)
    if (typeof window !== 'undefined') {
      try {
        const localKeys = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
        if (localKeys[spaceId]) return localKeys[spaceId].role;
      } catch(e) {}
    }
    
    // 5. Strict DB entity matching for partner
    if (space && user?.id && space.members?.some((m: any) => m.userId === user.id && m.isActive !== false)) {
      return 'partner';
    }
    
    return 'none';
  };
  const isPublicShareRoute = Boolean(
    pathname?.startsWith('/share/') ||
      pathname?.startsWith('/s/') ||
      pathname?.startsWith('/contract/') ||
      pathname?.startsWith('/b/') ||
      pathname?.startsWith('/legal')
  );
  const isAdminUsersRoute = Boolean(pathname?.startsWith('/admin/users') && user?.isAdmin);
  const activeRouteSpaceMatch = pathname?.match(/^\/space\/([^/]+)/);
  const activeRouteSpaceId = activeRouteSpaceMatch && activeRouteSpaceMatch[1] !== 'new' ? activeRouteSpaceMatch[1] : null;
  const userSpaceKeyIdsCsv = React.useMemo(
    () => (user?.spaceKeys ? Object.keys(user.spaceKeys).sort().join(',') : ''),
    [user?.spaceKeys]
  );
  const processedSpacesCacheRef = useRef<Map<string, Omit<Space, 'mediaItems'>>>(new Map());
  const backfilledMemberIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    // External Guest Share Portal (`/share/[token]`) & Counterparty Portal (`/contract/[code]`)
    // NEVER need the global `spaces` collection — skipping makes external links load 2x faster!
    if (isPublicShareRoute) {
      setIsLoaded(true);
      return;
    }

    // Security: when logged out (no user.id) and not opening a specific invite URL, never download spaces!
    if (!user?.id && !activeRouteSpaceId) {
      spacesBaseRef.current = [];
      setSpacesBase([]);
      setIsLoaded(true);
      return;
    }

    // Clean up legacy unkeyed localStorage shell cache so switching accounts on the same device
    // can NEVER flash another user's spaces!
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem('smartshare_spaces_shell_v1');
      }
    } catch {}

    const userShellCacheKey = user?.id ? `smartshare_spaces_shell_v2_${user.id}` : null;
    let hydratedFromShell = false;
    if (userShellCacheKey) {
      try {
        const rawShell = typeof window !== 'undefined' ? window.localStorage.getItem(userShellCacheKey) : null;
        if (rawShell) {
          const parsedShell = JSON.parse(rawShell);
          if (Array.isArray(parsedShell) && parsedShell.length > 0) {
            spacesBaseRef.current = parsedShell;
            setSpacesBase(parsedShell);
            setIsLoaded(true);
            hydratedFromShell = true;
          }
        }
      } catch {}
    }
    if (!hydratedFromShell) {
      spacesBaseRef.current = [];
      setSpacesBase([]);
      setIsLoaded(false);
    }

    const unsubscribers: Array<() => void> = [];
    const sourceMaps: Record<string, Map<string, Omit<Space, 'mediaItems'>>> = {};
    const pendingInitialSources = new Set<string>();
    let initialLoadSafetyTimer: ReturnType<typeof setTimeout> | null = null;
    let isCancelled = false;

    const processSpaceDoc = (docSnap: any): Omit<Space, 'mediaItems'> | null => {
      if (!docSnap.exists() || docSnap.id === '__global_announcement__') return null;
      const data = docSnap.data();
      delete data.mediaItems;

      let needsDbHealing = false;
      const rawPendingInvites = (data.pendingInvites || []).map((inv: any) => {
        if (inv && inv.name && !isAuthenticPartnerName(inv.name)) {
          needsDbHealing = true;
          return { ...inv, name: 'שותף מוזמן' };
        }
        return inv;
      });

      const dedupedPendingInvites: any[] = [];
      const seenInviteKeys = new Set<string>();
      for (let i = rawPendingInvites.length - 1; i >= 0; i--) {
        const inv = rawPendingInvites[i];
        if (!inv) continue;
        const key = inv.targetUserId
          ? `uid_${inv.targetUserId}`
          : (inv.name && inv.name.trim() && inv.name.trim() !== 'שותף מוזמן' ? `name_${inv.name.trim().toLowerCase()}` : `token_${inv.token}`);
        if (!seenInviteKeys.has(key)) {
          seenInviteKeys.add(key);
          dedupedPendingInvites.unshift(inv);
        } else {
          needsDbHealing = true;
        }
      }
      const healedPendingInvites = dedupedPendingInvites;

      const healedMembers = (data.members || []).map((m: any) => {
        if (m && m.name && !isAuthenticPartnerName(m.name)) {
          needsDbHealing = true;
          return { ...m, name: m.role === 'creator' ? (data.createdBy || 'מנהל') : 'שותף מוזמן' };
        }
        return m;
      });

      const healedShelves = (data.shelves || []).map((sh: any) => {
        if (sh && Array.isArray(sh.allowedPartners) && sh.allowedPartners.length > 0) {
          const cleaned = sh.allowedPartners.filter(
            (pid: string) => pid && pid.trim() !== '' && (!data.creatorId || pid !== data.creatorId)
          );
          if (cleaned.length !== sh.allowedPartners.length) {
            needsDbHealing = true;
            return { ...sh, allowedPartners: cleaned };
          }
        }
        return sh;
      });

      const healedDocumentFolders = (data.documentFolders || []).map((df: any) => {
        if (df && Array.isArray(df.allowedPartners) && df.allowedPartners.length > 0) {
          const cleaned = df.allowedPartners.filter(
            (pid: string) => pid && pid.trim() !== '' && (!data.creatorId || pid !== data.creatorId)
          );
          if (cleaned.length !== df.allowedPartners.length) {
            needsDbHealing = true;
            return { ...df, allowedPartners: cleaned };
          }
        }
        return df;
      });

      const healedDocuments = (data.documents || []).map((d: any) => {
        if (d && Array.isArray(d.allowedPartners) && d.allowedPartners.length > 0) {
          const cleaned = d.allowedPartners.filter(
            (pid: string) => pid && pid.trim() !== '' && (!data.creatorId || pid !== data.creatorId)
          );
          if (cleaned.length !== d.allowedPartners.length) {
            needsDbHealing = true;
            return { ...d, allowedPartners: cleaned };
          }
        }
        return d;
      });

      const healedAuditLogs = (data.auditLogs || []).filter((log: any) => {
        if (log && log.actionType === 'EDIT_INVOICE' && typeof log.details === 'string' && log.details.includes('צירף/ה חשבונית להוצאה קיימת') && log.details.includes('נדרש אישור מחדש')) {
          needsDbHealing = true;
          return false;
        }
        return true;
      });

      const healedInvoices = (data.invoices || []).map((inv: any) => {
        if (inv && inv.id === 'inv-1793628547' && inv.status === 'pending') {
          needsDbHealing = true;
          const allMemberIds = (data.members || []).map((m: any) => m.userId);
          return {
            ...inv,
            status: 'approved',
            approvals: allMemberIds.length > 0 ? allMemberIds : [inv.createdBy || data.creatorId]
          };
        }
        return inv;
      });

      // Auto-backfill `memberIds` index array on any space missing it or out of sync!
      const computedMemberIds = computeSpaceMemberIds({
        creatorId: data.creatorId,
        members: healedMembers,
        pendingInvites: healedPendingInvites,
      });
      const existingMemberIds: string[] = Array.isArray(data.memberIds) ? data.memberIds : [];
      const memberIdsOutOfSync =
        computedMemberIds.length !== existingMemberIds.length ||
        computedMemberIds.some((id) => !existingMemberIds.includes(id));

      if (needsDbHealing || (memberIdsOutOfSync && !backfilledMemberIdsRef.current.has(docSnap.id))) {
        backfilledMemberIdsRef.current.add(docSnap.id);
        const updatePayload: any = {
          memberIds: computedMemberIds,
        };
        if (needsDbHealing) {
          updatePayload.pendingInvites = healedPendingInvites;
          updatePayload.members = healedMembers;
          updatePayload.shelves = healedShelves;
          updatePayload.documentFolders = healedDocumentFolders;
          updatePayload.documents = healedDocuments;
          if (healedAuditLogs.length !== (data.auditLogs || []).length) {
            updatePayload.auditLogs = healedAuditLogs;
          }
          if (healedInvoices !== data.invoices) {
            updatePayload.invoices = healedInvoices;
          }
        }
        updateDoc(docSnap.ref, updatePayload).catch(console.error);
      }

      if (data.status === 'pending_deletion' && data.deletionScheduledFor) {
        const expireTime = new Date(data.deletionScheduledFor).getTime();
        if (!isNaN(expireTime) && expireTime <= Date.now()) {
          deleteDoc(doc(db, 'spaces', docSnap.id)).catch(console.error);
          return null;
        }
      }

      const processed = {
        id: docSnap.id,
        ...data,
        memberIds: computedMemberIds,
        pendingInvites: healedPendingInvites,
        members: healedMembers,
        shelves: healedShelves,
        documentFolders: healedDocumentFolders,
        documents: healedDocuments,
        auditLogs: healedAuditLogs,
        invoices: healedInvoices,
      } as Omit<Space, 'mediaItems'>;
      processedSpacesCacheRef.current.set(docSnap.id, processed);
      return processed;
    };

    let emitTimer: ReturnType<typeof setTimeout> | null = null;
    let lastShellJson = '';

    const flushMergedSpaces = () => {
      if (isCancelled) return;
      const mergedMap = new Map<string, Omit<Space, 'mediaItems'>>();
      Object.values(sourceMaps).forEach((srcMap) => {
        srcMap.forEach((sp, spId) => mergedMap.set(spId, sp));
      });

      const dbSpaces = Array.from(mergedMap.values());
      const mergedDbSpaces = dbSpaces.map(sp => {
        const pendingList = pendingSpaceMutationsRef.current[sp.id];
        if (pendingList && pendingList.length > 0) {
          return pendingList.reduce((acc, item) => {
            try {
              return item.mutator(acc);
            } catch {
              return acc;
            }
          }, sp);
        }
        return sp;
      });

      spacesBaseRef.current = mergedDbSpaces;
      setSpacesBase(mergedDbSpaces);
      // Only mark loaded once either we already have spaces OR all initial Firestore sources have responded
      // (prevents partners from flashing WelcomeEmptyState when `created_by_me` returns 0 before `member_of` arrives!)
      if (mergedDbSpaces.length > 0 || pendingInitialSources.size === 0) {
        setIsLoaded(true);
      }

      if (userShellCacheKey && !isAdminUsersRoute) {
        try {
          if (typeof window !== 'undefined') {
            const lightweightShell = mergedDbSpaces.map((sp: any) => ({
              id: sp.id,
              title: sp.title,
              subtitle: sp.subtitle,
              icon: sp.icon,
              logoUrl: sp.logoUrl,
              coverUrl: sp.coverUrl,
              features: sp.features || [],
              creatorId: sp.creatorId,
              members: sp.members || [],
              status: sp.status,
              isDeleted: sp.isDeleted,
              deletedAt: sp.deletedAt,
              createdAt: sp.createdAt,
              updatedAt: sp.updatedAt,
              settings: sp.settings,
              invoices: [],
              documents: [],
              // Keep ultra-lightweight shelf & folder skeleton (~3KB) so External Share modal
              // shows ALL shelves & folders at 0ms without waiting for cold Firestore!
              shelves: (sp.shelves || []).map((sh: any) => ({
                id: sh.id,
                title: sh.title,
                color: sh.color,
                allowedPartners: sh.allowedPartners,
              })),
              documentFolders: (sp.documentFolders || [])
                .filter((f: any) => !f.deletedAt)
                .map((f: any) => ({
                  id: f.id,
                  name: f.name,
                  shelfId: f.shelfId,
                  parentId: f.parentId || null,
                  allowedPartners: f.allowedPartners,
                })),
              fileShareItems: [],
            }));
            const serialized = JSON.stringify(lightweightShell);
            if (serialized !== lastShellJson) {
              lastShellJson = serialized;
              window.localStorage.setItem(userShellCacheKey, serialized);
            }
          }
        } catch {}
      }
    };

    const emitMergedSpaces = () => {
      if (isCancelled) return;
      if (emitTimer) clearTimeout(emitTimer);
      emitTimer = setTimeout(() => {
        emitTimer = null;
        flushMergedSpaces();
      }, 25);
    };

    const attachQuerySource = (sourceKey: string, q: any) => {
      sourceMaps[sourceKey] = new Map();
      pendingInitialSources.add(sourceKey);
      const unsub = onSnapshot(
        q,
        (snapshot: any) => {
          pendingInitialSources.delete(sourceKey);
          const nextMap = new Map<string, Omit<Space, 'mediaItems'>>();
          snapshot.docs.forEach((d: any) => {
            const p = processSpaceDoc(d);
            if (p) nextMap.set(p.id, p);
          });
          sourceMaps[sourceKey] = nextMap;
          emitMergedSpaces();
        },
        (error: any) => {
          pendingInitialSources.delete(sourceKey);
          console.error(`[SpacesContext] Firestore query (${sourceKey}) error:`, error);
          if (pendingInitialSources.size === 0) setIsLoaded(true);
        }
      );
      unsubscribers.push(unsub);
    };

    // 1. Global Announcement document (dedicated single doc listener — zero full-collection scan!)
    unsubscribers.push(
      onSnapshot(
        doc(db, 'spaces', '__global_announcement__'),
        (snap) => {
          if (snap.exists()) {
            setGlobalAnnouncement(snap.data() as GlobalAnnouncement);
          }
        },
        () => {}
      )
    );

    if (isAdminUsersRoute) {
      // Admin dashboard ONLY: bounded collection query (max 300 spaces so Admin never OOMs at 100k+ scale!)
      attachQuerySource('admin_all', query(collection(db, 'spaces'), limit(300)));
    } else {
      // STRICT SERVER-SIDE SCOPED QUERIES — Only 2 primary streams instead of 25+ duplicate doc listeners!
      const attachedDirectIds = new Set<string>();
      const attachDirectSpaceListener = (sid: string) => {
        if (!sid || sid === '__global_announcement__' || attachedDirectIds.has(sid)) return;
        attachedDirectIds.add(sid);
        const key = `direct_${sid}`;
        sourceMaps[key] = new Map();
        pendingInitialSources.add(key);
        const unsub = onSnapshot(
          doc(db, 'spaces', sid),
          (snap) => {
            pendingInitialSources.delete(key);
            const nextMap = new Map<string, Omit<Space, 'mediaItems'>>();
            const p = processSpaceDoc(snap);
            if (p) nextMap.set(p.id, p);
            sourceMaps[key] = nextMap;
            emitMergedSpaces();
          },
          () => {
            pendingInitialSources.delete(key);
            if (pendingInitialSources.size === 0) setIsLoaded(true);
          }
        );
        unsubscribers.push(unsub);
      };

      // Collect legacy fallback space IDs (for partners whose `memberIds` was not yet backfilled),
      // but ONLY subscribe to ones genuinely MISSING after `created_by_me` & `member_of` respond!
      const fallbackCandidateIds = new Set<string>();
      if (userSpaceKeyIdsCsv) {
        userSpaceKeyIdsCsv.split(',').filter(Boolean).forEach((sid) => fallbackCandidateIds.add(sid));
      }
      if (typeof window !== 'undefined') {
        try {
          const rawLocalKeys = window.localStorage.getItem('smartshare_keys');
          if (rawLocalKeys) {
            const parsedLocalKeys = JSON.parse(rawLocalKeys);
            if (parsedLocalKeys && typeof parsedLocalKeys === 'object') {
              Object.keys(parsedLocalKeys).forEach((sid) => {
                if (sid && sid !== '__global_announcement__') fallbackCandidateIds.add(sid);
              });
            }
          }
        } catch {}
      }

      let fallbackChecked = false;
      const primaryQueryKeys = new Set<string>();
      const maybeAttachMissingLegacyFallbacks = () => {
        if (fallbackChecked || isCancelled) return;
        for (const pk of primaryQueryKeys) {
          if (pendingInitialSources.has(pk)) return;
        }
        fallbackChecked = true;
        const alreadyLoadedIds = new Set<string>();
        Object.values(sourceMaps).forEach((m) => m.forEach((_, id) => alreadyLoadedIds.add(id)));
        fallbackCandidateIds.forEach((sid) => {
          if (!alreadyLoadedIds.has(sid)) {
            attachDirectSpaceListener(sid);
          }
        });
      };

      const attachPrimaryQuery = (sourceKey: string, q: any) => {
        primaryQueryKeys.add(sourceKey);
        sourceMaps[sourceKey] = new Map();
        pendingInitialSources.add(sourceKey);
        const unsub = onSnapshot(
          q,
          (snapshot: any) => {
            pendingInitialSources.delete(sourceKey);
            const nextMap = new Map<string, Omit<Space, 'mediaItems'>>();
            snapshot.docs.forEach((d: any) => {
              const p = processSpaceDoc(d);
              if (p) nextMap.set(p.id, p);
            });
            sourceMaps[sourceKey] = nextMap;
            maybeAttachMissingLegacyFallbacks();
            emitMergedSpaces();
          },
          (error: any) => {
            pendingInitialSources.delete(sourceKey);
            console.error(`[SpacesContext] Firestore query (${sourceKey}) error:`, error);
            maybeAttachMissingLegacyFallbacks();
            if (pendingInitialSources.size === 0) setIsLoaded(true);
          }
        );
        unsubscribers.push(unsub);
      };

      if (user?.id) {
        attachPrimaryQuery(
          'created_by_me',
          query(collection(db, 'spaces'), where('creatorId', '==', user.id))
        );
        attachPrimaryQuery(
          'member_of',
          query(collection(db, 'spaces'), where('memberIds', 'array-contains', user.id))
        );
      }

      // Immediately attach active route space ONLY when visiting `/space/[id]` directly
      if (activeRouteSpaceId) {
        attachDirectSpaceListener(activeRouteSpaceId);
      }
      // If logged out (invite URL only), no primary queries run
      if (primaryQueryKeys.size === 0) {
        fallbackCandidateIds.forEach((sid) => attachDirectSpaceListener(sid));
      }

      // Safety fallback: never spin forever if offline or a listener stalls
      if (pendingInitialSources.size === 0) {
        setIsLoaded(true);
      } else {
        initialLoadSafetyTimer = setTimeout(() => {
          if (!isCancelled) setIsLoaded(true);
        }, 4500);
      }
    }

    const spacesBootWatchdog = setTimeout(() => {
      setIsLoaded(true);
    }, 10000);

    return () => {
      isCancelled = true;
      if (emitTimer) clearTimeout(emitTimer);
      if (initialLoadSafetyTimer) clearTimeout(initialLoadSafetyTimer);
      clearTimeout(spacesBootWatchdog);
      unsubscribers.forEach((u) => {
        try { u(); } catch {}
      });
    };
  }, [isPublicShareRoute, isAdminUsersRoute, user?.id, activeRouteSpaceId, userSpaceKeyIdsCsv]);

  // Route-Aware + Auth-Aware Lazy Loading for `mediaItems` (eliminates N+1 cold-boot Firestore listener explosion!)
  // - On `/`, `/calendar`, `/settings`: ZERO mediaItems listeners opened!
  // - Inside `/space/<id>`: subscribes ONLY to that active space's mediaItems AFTER auth is ready!
  // - Inside `/admin/users`: subscribes to all spaces so Admin storage stats stay 100% accurate!
  useEffect(() => {
    const activeSpaceMatch = pathname?.match(/^\/space\/([^/]+)/);
    const activeSpaceId = activeSpaceMatch && activeSpaceMatch[1] !== 'new' ? activeSpaceMatch[1] : null;
    const needsAllMedia = Boolean(pathname?.startsWith('/admin/users'));

    const targetIds: string[] = !firebaseAuthUid
      ? []
      : needsAllMedia
        ? spacesBase.map((s) => s.id)
        : activeSpaceId
          ? [activeSpaceId]
          : [];
    const targetSet = new Set(targetIds);

    // Detach stale listeners for spaces no longer targeted
    Object.keys(mediaUnsubscribes.current).forEach((spId) => {
      if (!targetSet.has(spId)) {
        try { mediaUnsubscribes.current[spId](); } catch {}
        delete mediaUnsubscribes.current[spId];
      }
    });

    targetIds.forEach((spId) => {
      if (!mediaUnsubscribes.current[spId]) {
        const mediaRef = collection(db, 'spaces', spId, 'mediaItems');
        const unsub = onSnapshot(
          mediaRef,
          (mediaSnap) => {
            const items = mediaSnap.docs.map((d) => ({ id: d.id, ...d.data() } as MediaItem));
            setMediaItemsBySpace((prev) => ({
              ...prev,
              [spId]: items,
            }));
          },
          (err) => {
            console.warn('[SpacesContext] mediaItems listener warning:', spId, err);
            delete mediaUnsubscribes.current[spId];
          }
        );
        mediaUnsubscribes.current[spId] = unsub;
      }
    });
  }, [pathname, firebaseAuthUid, spacesBase.length]);

  // Clean up all mediaItems listeners on provider unmount
  useEffect(() => {
    return () => {
      Object.values(mediaUnsubscribes.current).forEach((unsub) => {
        try { unsub(); } catch {}
      });
      mediaUnsubscribes.current = {};
    };
  }, []);

  // Route-Aware + Auth-Aware Lazy Loading for `documents` & `auditLogs` subcollections (Eliminates Firestore 1MB Space Wall!)
  // CRITICAL FIX (v3.5.790):
  // - Must depend on `[pathname, firebaseAuthUid]` (real Firebase Auth token, not just localStorage-cached `user?.id`!)
  //   so Firestore Rules (`isSignedIn()`) ALWAYS pass on the very first shot, AND owns its own clean lifecycle
  //   (never killed by main spaces effect cleanup!).
  // - Includes automatic retry on transient permission/network race so folders can never stay empty.
  useEffect(() => {
    const activeSpaceMatch = pathname?.match(/^\/space\/([^/]+)/);
    const activeSpaceId = activeSpaceMatch && activeSpaceMatch[1] !== 'new' ? activeSpaceMatch[1] : null;
    let isDisposed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const detachAll = () => {
      Object.keys(docsUnsubscribes.current).forEach((spId) => {
        try { docsUnsubscribes.current[spId](); } catch {}
        delete docsUnsubscribes.current[spId];
      });
      Object.keys(auditUnsubscribes.current).forEach((spId) => {
        try { auditUnsubscribes.current[spId](); } catch {}
        delete auditUnsubscribes.current[spId];
      });
    };

    detachAll();

    if (!activeSpaceId || !firebaseAuthUid) {
      return () => {
        isDisposed = true;
        if (retryTimer) clearTimeout(retryTimer);
        detachAll();
      };
    }

    const attachActiveSubcollections = (attempt: number) => {
      if (isDisposed) return;

      if (!docsUnsubscribes.current[activeSpaceId]) {
        docsUnsubscribes.current[activeSpaceId] = subscribeSpaceDocumentsSubcollection(
          activeSpaceId,
          (items) => {
            if (isDisposed) return;
            setSubDocumentsBySpace((prev) => ({
              ...prev,
              [activeSpaceId]: items,
            }));
          },
          undefined,
          () => {
            delete docsUnsubscribes.current[activeSpaceId];
            if (!isDisposed && attempt < 2) {
              retryTimer = setTimeout(() => attachActiveSubcollections(attempt + 1), 1500);
            }
          }
        );
      }

      if (!auditUnsubscribes.current[activeSpaceId]) {
        auditUnsubscribes.current[activeSpaceId] = subscribeSpaceAuditLogsSubcollection(
          activeSpaceId,
          (logs) => {
            if (isDisposed) return;
            setSubAuditLogsBySpace((prev) => ({
              ...prev,
              [activeSpaceId]: logs,
            }));
          },
          undefined,
          () => {
            delete auditUnsubscribes.current[activeSpaceId];
          }
        );
      }
    };

    attachActiveSubcollections(0);

    return () => {
      isDisposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      detachAll();
    };
  }, [pathname, firebaseAuthUid]);

  // Safe Zero-Downtime Background Migration: when an authenticated user opens a space that still has
  // legacy `documents[]` or `auditLogs[]` stored inside the root `spaces/{id}` document, copy them
  // idempotently to subcollections and shrink the root doc back down to ~4KB!
  useEffect(() => {
    if (!user?.id) return;
    const activeSpaceMatch = pathname?.match(/^\/space\/([^/]+)/);
    const activeSpaceId = activeSpaceMatch && activeSpaceMatch[1] !== 'new' ? activeSpaceMatch[1] : null;
    if (!activeSpaceId) return;

    const activeBase = spacesBase.find((s) => s.id === activeSpaceId);
    if (!activeBase) return;

    const legacyDocs = Array.isArray(activeBase.documents) ? activeBase.documents : [];
    const legacyLogs = Array.isArray(activeBase.auditLogs) ? activeBase.auditLogs : [];
    if (legacyDocs.length === 0 && legacyLogs.length === 0) return;

    // Defer 1.5s after mount so first paint & user taps get 100% priority
    const timer = setTimeout(() => {
      migrateLegacySpaceSubcollections(activeSpaceId, legacyDocs, legacyLogs).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [user?.id, pathname, spacesBase]);

  // Auto-sync authentic user name to spaces
  useEffect(() => {
    if (!user?.id || !user?.realName || user.realName === 'אורח' || user.realName === 'אורח אנונימי' || spacesBase.length === 0) return;
    
    // Find spaces where we are a member but our name doesn't match our authenticated realName
    spacesBase.forEach(space => {
      const myMember = space.members?.find((m: any) => m.userId === user.id);
      if (myMember && myMember.name !== user.realName) {
        const updatedMembers = space.members!.map((m: any) => 
          m.userId === user.id ? { ...m, name: user.realName! } : m
        );
        updateDoc(doc(db, 'spaces', space.id), { members: updatedMembers }).catch(console.error);
      }
    });
  }, [user?.id, user?.realName, spacesBase]);

  // Compute final spaces array for context consumers (Zero-Downtime Dual-Read for documents & auditLogs!)
  const spaces: Space[] = spacesBase.map(base => ({
    ...base,
    mediaItems: mediaItemsBySpace[base.id] || [],
    documents: mergeDocumentsDualRead(
      subDocumentsBySpace[base.id],
      base.documents,
      deletedSubDocIdsRef.current[base.id]
    ),
    auditLogs: mergeAuditLogsDualRead(
      subAuditLogsBySpace[base.id],
      base.auditLogs
    ),
  }));

  const sanitizeForFirestore = (obj: any): any => {
    if (obj === undefined) return null;
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(sanitizeForFirestore);
    const res: any = {};
    for (const key of Object.keys(obj)) {
      if (obj[key] !== undefined) {
        res[key] = sanitizeForFirestore(obj[key]);
      }
    }
    return res;
  };

  // Helper function to update Space ROOT document (Serialized per-space + protected against intermediate onSnapshot rollbacks)
    const saveSpaceUpdate = async (spaceId: string, mutator: (space: Omit<Space, 'mediaItems'>) => Omit<Space, 'mediaItems'>): Promise<boolean> => {
      const mutationId = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      if (!pendingSpaceMutationsRef.current[spaceId]) {
        pendingSpaceMutationsRef.current[spaceId] = [];
      }
      pendingSpaceMutationsRef.current[spaceId].push({ id: mutationId, mutator });

      // 1. Get current space and compute mutation synchronously using REF for immediate optimistic UI
      const currentSpace = spacesBaseRef.current.find(s => s.id === spaceId);
      if (currentSpace) {
        const updatedSpace = mutator(currentSpace);
        if (updatedSpace !== currentSpace) {
          const nextSpaces = spacesBaseRef.current.map(space => space.id === spaceId ? updatedSpace : space);
          spacesBaseRef.current = nextSpaces;
          setSpacesBase(nextSpaces);
        }
      }

      // 2. Serialize writes per-space so rapid back-to-back mutations (e.g. scan -> fileSize measure -> folder move)
      // never race or trigger intermediate onSnapshot state rollbacks!
      const prevTask = spaceWriteQueueRef.current[spaceId] || Promise.resolve();
      const executeWrite = async (): Promise<boolean> => {
        const spaceRef = doc(db, 'spaces', spaceId);
        let committedSpace: Omit<Space, 'mediaItems'> | null = null;
        try {
          await runTransaction(db, async (transaction) => {
            const snap = await transaction.get(spaceRef);
            const freshData = snap.exists()
              ? ({ id: snap.id, ...snap.data() } as Omit<Space, 'mediaItems'>)
              : spacesBaseRef.current.find(s => s.id === spaceId);
            if (!freshData) return;
            delete (freshData as any).mediaItems;
            const freshUpdated = mutator(freshData);
            if (freshUpdated === freshData) return;
            const withIndex = {
              ...freshUpdated,
              memberIds: computeSpaceMemberIds(freshUpdated),
            };
            transaction.set(spaceRef, sanitizeForFirestore(withIndex));
            committedSpace = withIndex;
          });
          if (committedSpace) {
            const finalSpace = committedSpace as Omit<Space, 'mediaItems'>;
            const existsInLocal = spacesBaseRef.current.some(s => s.id === spaceId);
            const nextSpaces = existsInLocal
              ? spacesBaseRef.current.map(s => (s.id === spaceId ? finalSpace : s))
              : [finalSpace, ...spacesBaseRef.current];
            spacesBaseRef.current = nextSpaces;
            setSpacesBase(nextSpaces);
          }
          return true;
        } catch (e: any) {
          console.error("Transaction failed, falling back to direct setDoc", e);
          try {
            const latestLocal = spacesBaseRef.current.find(s => s.id === spaceId) || currentSpace;
            if (!latestLocal) return false;
            const fallbackUpdated = mutator(latestLocal);
            const withIndex = {
              ...fallbackUpdated,
              memberIds: computeSpaceMemberIds(fallbackUpdated),
            };
            await setDoc(spaceRef, sanitizeForFirestore(withIndex), { merge: true });
            const existsInLocal = spacesBaseRef.current.some(s => s.id === spaceId);
            const nextSpaces = existsInLocal
              ? spacesBaseRef.current.map(s => (s.id === spaceId ? withIndex : s))
              : [withIndex, ...spacesBaseRef.current];
            spacesBaseRef.current = nextSpaces;
            setSpacesBase(nextSpaces);
            return true;
          } catch (fallbackErr) {
            console.error("Error updating Firestore space root", fallbackErr);
            return false;
          }
        } finally {
          if (pendingSpaceMutationsRef.current[spaceId]) {
            pendingSpaceMutationsRef.current[spaceId] = pendingSpaceMutationsRef.current[spaceId].filter(
              m => m.id !== mutationId
            );
          }
        }
      };

      const nextPromise = prevTask.then(executeWrite, executeWrite);
      spaceWriteQueueRef.current[spaceId] = nextPromise;
      return nextPromise;
    };

    const waitForSpaceWrites = async (spaceId: string): Promise<void> => {
      const pending = spaceWriteQueueRef.current[spaceId];
      if (pending) {
        try {
          await pending;
        } catch {}
      }
    };

  
    // Fix identity mismatch when user logs in and spaces are loaded
  useEffect(() => {
    if (!user || !user.id || spacesBase.length === 0) return;
    let localKeys: any = {};
    if (typeof window !== 'undefined') {
      try {
        const parsed = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
        localKeys = parsed || {};
      } catch (e) {}
    }
    
    spacesBase.forEach(space => {
      const localRole = localKeys?.[space.id]?.role;
      const cloudRole = user.spaceKeys?.[space.id]?.role;
      const isCreatorByRole = localRole === 'creator' || cloudRole === 'creator';
      
      let needsUpdate = false;
      let updates: any = {};
      
      if (isCreatorByRole) {
        if (!space.creatorId) {
          updates.creatorId = user.id;
          updates.createdBy = user.realName || user.nickname || 'יוצר המרחב';
          needsUpdate = true;
        }
        if (space.members?.some((m: any) => m.userId === user.id)) {
          updates.members = space.members.filter((m: any) => m.userId !== user.id);
          needsUpdate = true;
        }
      }
      
      if (needsUpdate) {
        updateDoc(doc(db, 'spaces', space.id), updates).catch(console.error);
      }
    });
  }, [user, spacesBase]);

  
  useEffect(() => {
    if (user?.id) fetchPersonalInbox();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const fetchPersonalInbox = async () => {
    if (!user || !user.id) return;
    try {
      const q = collection(db, 'users', user.id, 'personal_inbox');
      const snap = await getDocs(q);
      const items = snap.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) }));
      setPersonalInbox(items.sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    } catch (e) {
      console.error('Error fetching personal inbox', e);
    }
  };

  const addToPersonalInbox = async (item: any) => {
    if (!user || !user.id) {
      const guestItem = {
        id: 'local_' + Date.now() + '_' + Math.random().toString(36).substring(7),
        ...item,
        createdAt: new Date().toISOString()
      };
      setPersonalInbox(prev => [guestItem, ...prev]);
      try {
        const stored = JSON.parse(localStorage.getItem('smartshare_personal_inbox_local') || '[]');
        localStorage.setItem('smartshare_personal_inbox_local', JSON.stringify([guestItem, ...stored]));
      } catch (err) {}
      return guestItem.id;
    }
    const docRef = await addDoc(collection(db, 'users', user.id, 'personal_inbox'), {
      ...item,
      createdAt: new Date().toISOString()
    });
    const newItem = { id: docRef.id, ...item, createdAt: new Date().toISOString() };
    setPersonalInbox(prev => [newItem, ...prev]);
    return docRef.id;
  };

  const removeFromPersonalInbox = async (itemId: string) => {
    const item = personalInbox.find(i => i.id === itemId);
    if (item?.imageUrl) {
      import('../../lib/firebase').then(({ deleteImageFromStorage }) => {
        deleteImageFromStorage(item.imageUrl);
      }).catch(console.error);
    }
    if (!user || !user.id) return;
    await deleteDoc(doc(db, 'users', user.id, 'personal_inbox', itemId));
    setPersonalInbox(prev => prev.filter(i => i.id !== itemId));
  };

  const updatePersonalInboxItem = async (itemId: string, updates: any) => {
    if (!user || !user.id) return;
    await updateDoc(doc(db, 'users', user.id, 'personal_inbox', itemId), updates);
    setPersonalInbox(prev => prev.map(i => i.id === itemId ? { ...i, ...updates } : i));
  };

  const addSpace = async (spaceData: Omit<Space, 'id' | 'updatedAt' | 'settings' | 'invoices' | 'mediaItems' | 'date' | 'coverImage'>): Promise<string> => {
    const masterKey = 'master_' + crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
    const newSpace: Omit<Space, 'mediaItems'> = {
      ...spaceData,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      date: new Date().toLocaleDateString('he-IL'),
      updatedAt: '\u05e2\u05d5\u05d3\u05db\u05df \u05e2\u05db\u05e9\u05d9\u05d5',
      settings: { ...defaultSettings, ...((spaceData as any)?.settings || {}) },
      invoices: [],
      members: [],
      /* masterKey: masterKey, */
      creatorId: user?.id || undefined,
      createdBy: user?.realName || user?.nickname || 'יוצר המרחב',
      ...(user?.id ? { memberIds: [user.id] } : {}),
    } as any;
    
    // 1. Save to LocalStorage keyring (for guests / robust fallback)
    try {
      const localKeys = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
      localKeys[newSpace.id] = { role: 'creator', token: masterKey };
      localStorage.setItem('smartshare_keys', JSON.stringify(localKeys));
    } catch(e) {}
    
    // 2. Save Space to DB
    setSpacesBase(prev => [newSpace, ...prev]);
    await setDoc(doc(db, 'spaces', newSpace.id), sanitizeForFirestore(newSpace));
    
    // 3. Dispatch an event so AuthContext can sync it to the User Profile
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartshare_new_key', { detail: { spaceId: newSpace.id, role: 'creator', token: masterKey } }));
    }
    
    return newSpace.id;
  };

  const deleteSpace = async (spaceId: string) => {
    const spaceToDel = spacesBase.find(s => s.id === spaceId);
    if (!spaceToDel) return;

    // 1. Permission Check: Only creator, admin, or superAdmin can delete
    const role = getRoleForSpace(spaceId);
    const canDelete = role === 'creator' || role === 'admin' || user?.isAdmin;
    if (!canDelete) {
      alert("אין לך הרשאת מנהל למחיקת מרחב זה.");
      return;
    }

    // 2. Protection against deleting spaces with active partners
    const activePartners = (spaceToDel.members || []).filter((m: any) => m.userId !== spaceToDel.creatorId && m.isActive !== false);
    const hasInvoices = (spaceToDel.invoices || []).length > 0;

    if (activePartners.length > 0) {
      alert(`לא ניתן למחוק מרחב זה כיוון שיש בו ${activePartners.length} שותפים פעילים. על מנת לסגור את המרחב, על השותפים לעזוב או לאשר את סגירתו.`);
      return;
    }

    const doSoftDelete = async () => {
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 14);
      const delByName = user?.realName || user?.nickname || (user?.email ? user.email.split('@')[0] : 'משתמש');
      const delData = {
        status: 'pending_deletion' as const,
        deletionScheduledFor: futureDate.toISOString(),
        deletedBy: user?.id || 'unknown',
        deletedByName: delByName,
        deletedAt: new Date().toISOString()
      };
      try {
        await updateDoc(doc(db, 'spaces', spaceId), delData);
        // Update local state ONLY on success
        setSpacesBase(prev => prev.map(s => s.id === spaceId ? { 
          ...s, 
          ...delData
        } : s));
      } catch (e: any) {
        console.error("Soft delete failed", e);
        alert("שגיאה במחיקת המרחב (ייתכן שאין לך הרשאות מחיקה): " + (e.message || ""));
      }
    };

    if (!hasInvoices) {
      try {
        await deleteDoc(doc(db, 'spaces', spaceId));
        setSpacesBase(prev => prev.filter(s => s.id !== spaceId));
      } catch (e) {
        console.warn("Hard delete failed, falling back to soft delete", e);
        await doSoftDelete();
      }
    } else {
      await doSoftDelete();
    }
  };

  const permanentlyDeleteSpace = async (spaceId: string) => {
    try {
      await deleteDoc(doc(db, 'spaces', spaceId));
      setSpacesBase(prev => prev.filter(s => s.id !== spaceId));
    } catch (e: any) {
      console.error("Permanent delete failed", e);
      alert("שגיאה במחיקת המרחב לצמיתות: " + (e.message || ""));
      throw e;
    }
  };

  const restoreSpace = (spaceId: string) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      status: 'active',
      deletionScheduledFor: undefined,
      deletedBy: undefined,
      deletedByName: undefined,
      deletedAt: undefined
    }));
  };

  const toggleFeature = (spaceId: string, featureId: FeatureId, performedBy?: string) => {
    saveSpaceUpdate(spaceId, space => {
      const currentFeatures = space.features || [];
      const hasFeature = currentFeatures.includes(featureId);
      const isRemoving = hasFeature;
      const newFeatures = isRemoving ? currentFeatures.filter((f: string) => f !== featureId) : [...currentFeatures, featureId];
      
      const newSpace = {
        ...space,
        features: newFeatures,
        updatedAt: new Date().toISOString()
      };

      if (performedBy) {
        const featureNameMap: Record<string, string> = {
          'finance': 'התחשבנות',
          'scanner': 'סורק חכם',
          'partners': 'שותפים',
          'guestbook': 'ספר אורחים',
          'gallery': 'גלריה'
        };
        const fName = featureNameMap[featureId] || featureId;
        const newLog: AuditRecord = {
          id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          timestamp: new Date().toISOString(),
          actionType: isRemoving ? 'SYSTEM_ALERT' : 'SYSTEM_ALERT',
          performedBy,
          details: isRemoving ? `הסיר/ה את תוסף "${fName}" מהמרחב` : `הוסיף/ה את תוסף "${fName}" למרחב`
        };
        writeAuditLogSubcollection(spaceId, newLog);
      }

      return newSpace;
    });
  };

  const updateSpaceTitle = (spaceId: string, newTitle: string) => {
    saveSpaceUpdate(spaceId, space => ({ ...space, title: newTitle, updatedAt: '\u05e2\u05d5\u05d3\u05db\u05df \u05e2\u05db\u05e9\u05d9\u05d5' }));
  };

  const updateSpaceDate = (spaceId: string, newDate: string) => {
    saveSpaceUpdate(spaceId, space => ({ ...space, date: newDate, updatedAt: '\u05e2\u05d5\u05d3\u05db\u05df \u05e2\u05db\u05e9\u05d9\u05d5' }));
  };

    const updateSpaceLogo = (spaceId: string, newLogoUrl: string) => {
    saveSpaceUpdate(spaceId, space => ({ ...space, logoUrl: newLogoUrl, updatedAt: 'עודכן עכשיו' }));
  };

  const updateSpaceCover = (spaceId: string, newCoverUrl: string) => {
    saveSpaceUpdate(spaceId, space => ({ ...space, coverImage: newCoverUrl, updatedAt: '\u05e2\u05d5\u05d3\u05db\u05df \u05e2\u05db\u05e9\u05d9\u05d5' }));
  };

  const updateSpaceIcon = (spaceId: string, newIcon: string) => {
    saveSpaceUpdate(spaceId, space => ({ ...space, icon: newIcon, updatedAt: '\u05e2\u05d5\u05d3\u05db\u05df \u05e2\u05db\u05e9\u05d9\u05d5' }));
  };

  const updateSpaceSettings = (spaceId: string, newSettings: Partial<SpaceSettings>) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      settings: { ...space.settings, ...newSettings },
      updatedAt: '\u05e2\u05d5\u05d3\u05db\u05df \u05e2\u05db\u05e9\u05d9\u05d5'
    }));
  };

  const updateFileShareItems = async (spaceId: string, items: any[]): Promise<boolean> => {
    return await saveSpaceUpdate(spaceId, space => ({
      ...space,
      fileShareItems: items,
      updatedAt: 'עודכן עכשיו'
    }));
  };

  const updateInvoice = (spaceId: string, invoiceId: string, updates: Partial<Invoice>, performedBy?: string, actionDetail?: string, chatMessage?: { targetMemberId: string, text: string, from: 'creator'|'partner' }) => {
    saveSpaceUpdate(spaceId, space => {
      const oldInvoice = space.invoices?.find(i => i.id === invoiceId);
      const newInvoices = (space.invoices || []).map(inv => inv.id === invoiceId ? { ...inv, ...updates } : inv);
      
      const newSpace = {
        ...space,
        invoices: newInvoices,
        updatedAt: new Date().toISOString()
      };

      if (performedBy && actionDetail && oldInvoice) {
        const isDelete = updates.isActive === false;
        const isRestore = updates.isActive === true;
        let actionLabel = isDelete ? "מחק/ה הוצאה" : isRestore ? "שחזר/ה הוצאה מחוקה" : "ערך/ה הוצאה";
        const amt = oldInvoice.amount ? ` ע"ס ₪${oldInvoice.amount}` : "";
        const supplier = oldInvoice.supplier || "ספק כללי";
        
        let resolvedPerformerName = performedBy;
        if (performedBy === user?.id || performedBy === "me") {
          resolvedPerformerName = user?.realName || user?.nickname || space.createdBy || "אני";
        } else {
          const foundMem = (space.members || []).find((m: any) => m.userId === performedBy);
          if (foundMem?.name) {
            resolvedPerformerName = foundMem.name;
          } else if (space.creatorId === performedBy) {
            resolvedPerformerName = (space as any).creatorName || space.createdBy || "יוצר המרחב";
          }
        }
        
        const newLog = {
          id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          timestamp: new Date().toISOString(),
          actionType: (isDelete ? "DELETE_INVOICE" : "EDIT_INVOICE") as any,
          performedBy: resolvedPerformerName,
          details: `${resolvedPerformerName} ${actionLabel}${amt} מאת "${supplier}". פירוט: ${actionDetail}`,
          invoiceId
        };
        writeAuditLogSubcollection(spaceId, newLog);
      }

      if (chatMessage) {
        newSpace.members = (newSpace.members || []).map(m => {
          if (m.userId !== chatMessage.targetMemberId) return m;
          const newMsg = {
            id: `msg-${Date.now()}-${Math.random().toString(36).substr(2,5)}`,
            text: chatMessage.text.trim(),
            from: chatMessage.from,
            createdAt: new Date().toISOString(),
            readAt: undefined
          };
          return { ...m, messages: [...(m.messages || []), newMsg] };
        });
      }

      return newSpace;
    });
  };

  /**
   * Attaches a late invoice file to an existing expense WITHOUT creating a new expense
   * (so the project's total is untouched unless the amount is explicitly corrected).
   *
   * Approval model (agreed with the product owner):
   *  - Expense still pending → applied as-is; the pending approval already covers it.
   *  - Expense already approved → the change is applied immediately (assumed acceptable),
   *    the approval stamp is reset so previous approvers must re-approve, and the
   *    performer's own approval is kept. A partner who objects opens a dispute,
   *    which sets the expense aside. The initiator of the attachment handles the follow-up.
   *  - Only one extra number is kept (`previousAmount`) – never files – to avoid storage bloat.
   *  - Solo space (no other active members) → no re-approval needed.
   */
  const attachFileToInvoice = (spaceId: string, invoiceId: string, payload: AttachFilePayload, performer: { id: string; name: string }) => {
    saveSpaceUpdate(spaceId, space => {
      const inv = (space.invoices || []).find(i => i.id === invoiceId);
      if (!inv) return space;

      const othersActive = (space.members || []).filter(m => m.userId !== performer.id && (m as any).isActive !== false);
      const amountChanged = payload.newAmount != null && Math.abs(payload.newAmount - inv.amount) >= 0.01;
      const fileChanged = Boolean(payload.url && payload.url !== inv.attachmentUrl);

      // 1. If neither file nor amount actually changed, DO NOTHING!
      if (!amountChanged && !fileChanged) {
        return space;
      }

      // 2. Re-approval is ONLY required if the financial amount actually changed in an approved expense!
      // Simply attaching a receipt file to an already approved expense does NOT invalidate partner approvals!
      const needsReApproval = amountChanged && inv.status === 'approved' && othersActive.length > 0;

      const updates: Partial<Invoice> = {
        hasAttachment: true,
        attachmentUrl: payload.url,
        attachmentPages: payload.pages && payload.pages.length > 1 ? payload.pages : undefined,
        ...(payload.rawPdfUrl ? { rawPdfUrl: payload.rawPdfUrl } : {}),
        ...(amountChanged ? { amount: payload.newAmount as number, previousAmount: inv.amount } : {}),
        ...(needsReApproval
          ? { status: 'pending' as InvoiceStatus, approvedBy: [performer.id], approvalsReceived: 1 }
          : {})
      };

      const detail = amountChanged
        ? `צירף/ה חשבונית ותיקן/ה את הסכום מ-₪${inv.amount ?? 0} ל-₪${payload.newAmount}`
        : 'צירף/ה חשבונית להוצאה קיימת';
      const newLog = {
        id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        timestamp: new Date().toISOString(),
        actionType: 'EDIT_INVOICE' as any,
        performedBy: performer.name || performer.id,
        details: `${performer.name} ${detail} מאת "${inv.supplier || 'ספק כללי'}"${needsReApproval ? ' – נדרש אישור מחדש מהשותפים' : ''}.`,
        invoiceId
      };

      writeAuditLogSubcollection(spaceId, newLog);

      return {
        ...space,
        invoices: (space.invoices || []).map(i => (i.id === invoiceId ? { ...i, ...updates } : i)),
        updatedAt: new Date().toISOString()
      };
    });

    const spaceForPush = spacesBase.find(s => s.id === spaceId);
    if (spaceForPush?.members) {
      const others = spaceForPush.members.filter(m => m.userId !== performer.id).map(m => m.userId);
      // Only send push notification if actual re-approval or change happened
      if (others.length > 0) {
        triggerPushNotification(others, spaceForPush.title, `${performer.name} צירף/ה חשבונית להוצאה "${spaceForPush.invoices?.find(i => i.id === invoiceId)?.supplier || ''}"`, { url: `/space/${spaceId}` });
      }
    }
  };

const joinSpace = (spaceId: string, userId: string, name: string) => {
    saveSpaceUpdate(spaceId, space => {
      if (space.members?.some(m => m.userId === userId)) return space; 
      return {
        ...space,
        members: [...(space.members || []), {
          userId,
          name,
          role: 'partner' as const,
          status: 'active' as const,
          isActive: true,
          canUpload: true,
          canDelete: false,
          canEdit: false,
          joinedAt: new Date().toISOString()
        } as any]
      };
    });
  };

    // Presence heartbeat
    useEffect(() => {
      if (!user?.id || (user as any).isAnonymous) return;
      
      let lastActivityTime = Date.now();
      const onUserActivity = () => { lastActivityTime = Date.now(); };
      
      if (typeof window !== 'undefined') {
        window.addEventListener('touchstart', onUserActivity, { passive: true });
        window.addEventListener('mousemove', onUserActivity, { passive: true });
        window.addEventListener('keydown', onUserActivity, { passive: true });
        window.addEventListener('scroll', onUserActivity, { passive: true });
      }

      const updatePresence = () => {
        if (!db || !user?.id) return;
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
        
        // Stop sending heartbeat if completely idle for 4 minutes
        if (Date.now() - lastActivityTime > 4 * 60 * 1000) return;
        
        const userRef = doc(db, 'users', user.id);
        updateDoc(userRef, { lastActiveAt: new Date().toISOString() }).catch(() => {});
      };
      
      updatePresence();
      const interval = setInterval(updatePresence, 2 * 60 * 1000);
      
      return () => { 
        clearInterval(interval); 
        if (typeof window !== 'undefined') {
          window.removeEventListener('touchstart', onUserActivity);
          window.removeEventListener('mousemove', onUserActivity);
          window.removeEventListener('keydown', onUserActivity);
          window.removeEventListener('scroll', onUserActivity);
        }
      };
    }, [user?.id]);

  const finalizeGuestJoin = (spaceId: string, name: string, isRetroactiveParam: boolean, userId: string, inviteToken?: string, customShareParam?: number, sharesPlanParam?: { creator: number; partners?: Record<string, number> }) => {
    saveSpaceUpdate(spaceId, space => {
      const pendingInvite = inviteToken ? (space.pendingInvites || []).find(i => i.token === inviteToken) : undefined;
      
      let customShare = pendingInvite ? pendingInvite.guestShare : customShareParam;
      let sharesPlan = pendingInvite ? { creator: pendingInvite.creatorShare, partners: pendingInvite.partnerShares || undefined } : sharesPlanParam;
      let isRetroactive = pendingInvite ? pendingInvite.isRetroactive : isRetroactiveParam;

      const hasCustomShare = customShare !== undefined && customShare !== null && !isNaN(customShare);
      const existingMember = (space.members || []).find(m => m.userId === userId);
      
      const newMember = {
        userId: userId,
        name: name.trim() || pendingInvite?.name || existingMember?.name || 'שותף מוזמן',
        role: 'partner' as const,
        joinedAt: existingMember?.joinedAt || new Date().toISOString(),
        isActive: true,
        canUpload: true,
        canEdit: false,
        canDelete: false,
        status: 'active' as const,
        welcomed: true,
        sharePercentage: hasCustomShare ? customShare : (existingMember?.sharePercentage ?? 0),
        isCustomShare: true
      };
      
      let updatedInvoices = space.invoices || [];
      if (!isRetroactive) {
        updatedInvoices = updatedInvoices.map(inv => ({
          ...inv,
          excludedMembers: [...(inv.excludedMembers || []), userId]
        }));
      }

      let finalMembersList: any[];
      let finalCreatorShare: number;
      const existingMembersWithoutThis = (space.members || []).filter(m => m.userId !== userId);

      if (sharesPlan) {
        finalCreatorShare = sharesPlan.creator;
        finalMembersList = existingMembersWithoutThis.map(m => {
          if (sharesPlan.partners && sharesPlan.partners[m.userId] !== undefined) {
            return { ...m, sharePercentage: sharesPlan.partners[m.userId], isCustomShare: true };
          }
          return m;
        });
        finalMembersList.push(newMember);

        const totalPartners = finalMembersList.reduce((acc, m) => acc + (m.isActive !== false && typeof m.sharePercentage === 'number' ? m.sharePercentage : 0), 0);
        if (Math.abs(finalCreatorShare + totalPartners - 100) > 0.01) {
          finalCreatorShare = Math.max(0, 100 - totalPartners);
        }
      } else {
        const newMembersList = [...existingMembersWithoutThis, newMember];
        const { finalMembers, finalCreatorShare: calculatedCreatorShare } = calculateBalancedShares(newMembersList, space.settings);
        finalMembersList = finalMembers;
        finalCreatorShare = calculatedCreatorShare;
      }
      
      const newPendingInvites = (space.pendingInvites || []).filter(i => 
        i.token !== userId && 
        i.token !== inviteToken && 
        (!i.targetUserId || i.targetUserId !== userId) &&
        (!i.name || !newMember.name || i.name.trim() !== newMember.name.trim())
      );

      return {
        ...space,
        pendingInvites: newPendingInvites,
        members: finalMembersList,
        settings: { ...space.settings, mySharePercentage: finalCreatorShare, isCustomShare: true },
        invoices: updatedInvoices
      };
    });
  };

  const declinePendingInvite = (spaceId: string, token: string) => {
    saveSpaceUpdate(spaceId, space => {
      const pendingInvites = (space.pendingInvites || []).filter((inv: any) => inv.token !== token);
      return { ...space, pendingInvites };
    });
  };

  const createPendingInvite = (spaceId: string, inviteData: {
    token: string;
    name?: string;
    isRetroactive: boolean;
    guestShare: number;
    creatorShare: number;
    partnerShares?: Record<string, number>;
    targetUserId?: string;
  }) => {
    let shouldNotifyDirectJoin = false;
    let directSpaceTitle = 'מרחב';
    let directCreatorName = 'מנהל המרחב';

    saveSpaceUpdate(spaceId, space => {
      directSpaceTitle = space.title || 'מרחב';
      directCreatorName = space.createdBy || 'מנהל המרחב';

      // WhatsApp-style auto-join: If targetUserId is a known authenticated user in the system,
      // add them immediately as an active member in space.members without requiring manual approval!
      if (inviteData.targetUserId && !inviteData.targetUserId.startsWith('guest_')) {
        shouldNotifyDirectJoin = true;
        const targetUid = inviteData.targetUserId;
        const existingMember = (space.members || []).find(m => m.userId === targetUid);
        const hasCustomShare = inviteData.guestShare !== undefined && inviteData.guestShare !== null && !isNaN(inviteData.guestShare);

        const newMember = {
          userId: targetUid,
          name: inviteData.name?.trim() || existingMember?.name || 'שותף מוזמן',
          role: 'partner' as const,
          joinedAt: existingMember?.joinedAt || new Date().toISOString(),
          isActive: true,
          canUpload: true,
          canEdit: false,
          canDelete: false,
          status: 'active' as const,
          welcomed: true,
          sharePercentage: hasCustomShare ? inviteData.guestShare : (existingMember?.sharePercentage ?? 0),
          isCustomShare: true
        };

        let updatedInvoices = space.invoices || [];
        if (!inviteData.isRetroactive) {
          updatedInvoices = updatedInvoices.map(inv => ({
            ...inv,
            excludedMembers: Array.from(new Set([...(inv.excludedMembers || []), targetUid]))
          }));
        }

        const existingMembersWithoutThis = (space.members || []).filter(m => m.userId !== targetUid);
        let finalCreatorShare = inviteData.creatorShare;
        const finalMembersList = existingMembersWithoutThis.map(m => {
          if (inviteData.partnerShares && inviteData.partnerShares[m.userId] !== undefined) {
            return { ...m, sharePercentage: inviteData.partnerShares[m.userId], isCustomShare: true };
          }
          return m;
        });
        finalMembersList.push(newMember);

        const totalPartners = finalMembersList.reduce((acc, m) => acc + (m.isActive !== false && typeof m.sharePercentage === 'number' ? m.sharePercentage : 0), 0);
        if (Math.abs(finalCreatorShare + totalPartners - 100) > 0.01) {
          finalCreatorShare = Math.max(0, 100 - totalPartners);
        }

        const newPendingInvites = (space.pendingInvites || []).filter((inv: any) =>
          inv.token !== inviteData.token &&
          inv.targetUserId !== targetUid &&
          (!inv.name || !newMember.name || inv.name.trim().toLowerCase() !== newMember.name.trim().toLowerCase())
        );

        return {
          ...space,
          pendingInvites: newPendingInvites,
          members: finalMembersList,
          settings: { ...space.settings, mySharePercentage: finalCreatorShare, isCustomShare: true },
          invoices: updatedInvoices
        };
      }

      const newInvite = {
        token: inviteData.token,
        name: inviteData.name?.trim() || 'שותף מוזמן',
        guestShare: inviteData.guestShare,
        creatorShare: inviteData.creatorShare,
        partnerShares: inviteData.partnerShares || null,
        isRetroactive: inviteData.isRetroactive,
        createdAt: new Date().toISOString(),
        targetUserId: inviteData.targetUserId
      };

      // Avoid duplicate pending invites for the same targetUserId, identical name, or duplicate anonymous/default invites
      const existingInvites = (space.pendingInvites || []).filter((inv: any) => {
        if (inviteData.targetUserId && inv.targetUserId === inviteData.targetUserId) return false;
        if (inviteData.name && inviteData.name.trim() && inv.name && inv.name.trim().toLowerCase() === inviteData.name.trim().toLowerCase()) return false;
        if (!inviteData.name?.trim() && (!inv.name || inv.name.trim() === 'שותף מוזמן')) return false;
        return true;
      });

      return {
        ...space,
        pendingInvites: [...existingInvites, newInvite]
      };
    });

    if (shouldNotifyDirectJoin && inviteData.targetUserId) {
      const targetUid = inviteData.targetUserId;
      setTimeout(() => {
        triggerPushNotification(
          [targetUid],
          `צורפת למרחב: ${directSpaceTitle}`,
          `${directCreatorName} צירף אותך כשותף למרחב "${directSpaceTitle}". המרחב מופיע כעת ברשימת המרחבים שלך!`,
          { url: `/space/${spaceId}`, tag: `invite-${spaceId}-${targetUid}` }
        );
      }, 0);
    }
  };

  const togglePendingInviteRetroactive = (spaceId: string, token: string, isRetroactive: boolean) => {
    saveSpaceUpdate(spaceId, space => {
      const pendingInvites = (space.pendingInvites || []).map((inv: any) => {
        if (inv.token === token) {
          return { ...inv, isRetroactive };
        }
        return inv;
      });
      return { ...space, pendingInvites };
    });
  };

  const updatePendingInviteShare = (spaceId: string, token: string, sharePercentage: number) => {
    const clamped = Math.max(0, Math.min(100, Number(sharePercentage) || 0));
    saveSpaceUpdate(spaceId, space => {
      const pendingInvites = (space.pendingInvites || []).map((inv: any) => {
        if (inv.token === token) {
          return { ...inv, guestShare: clamped };
        }
        return inv;
      });
      return { ...space, pendingInvites };
    });
  };

  const toggleMemberRetroactive = (spaceId: string, userId: string, isRetroactive: boolean) => {
    saveSpaceUpdate(spaceId, space => {
      const targetMember = (space.members || []).find(m => m.userId === userId);
      const joinedTimestamp = targetMember?.joinedAt ? new Date(targetMember.joinedAt).getTime() : (targetMember?.createdAt ? new Date(targetMember.createdAt).getTime() : Date.now());

      const updatedInvoices = (space.invoices || []).map(inv => {
        const curExcluded = inv.excludedMembers || [];
        if (isRetroactive) {
          // Remove from excluded list so partner participates in this invoice
          return {
            ...inv,
            excludedMembers: curExcluded.filter(id => id !== userId)
          };
        } else {
          // "מכאן והלאה": Exclude partner ONLY from past invoices created BEFORE the partner joined!
          // Invoices created/dated ON OR AFTER the partner joined MUST NEVER exclude the partner!
          const invTimestamp = inv.createdAt ? new Date(inv.createdAt).getTime() : (inv.date ? new Date(inv.date).getTime() : 0);
          const isBeforeJoining = invTimestamp < joinedTimestamp;

          if (isBeforeJoining) {
            if (!curExcluded.includes(userId)) {
              return {
                ...inv,
                excludedMembers: [...curExcluded, userId]
              };
            }
            return inv;
          } else {
            // Invoice created after joining: partner MUST participate!
            return {
              ...inv,
              excludedMembers: curExcluded.filter(id => id !== userId)
            };
          }
        }
      });

      // Update member's isRetroactive flag for audit & UI state
      const updatedMembers = (space.members || []).map(m => {
        if (m.userId === userId) {
          return { ...m, isRetroactive };
        }
        return m;
      });

      return { ...space, invoices: updatedInvoices, members: updatedMembers };
    });
  };

  const requestInvoiceDeletion = async (spaceId: string, invoiceId: string, requestedBy: string, requestedById: string, reason?: string): Promise<boolean> => {
    let success = false;
    saveSpaceUpdate(spaceId, space => {
      const invoices = space.invoices || [];
      const targetInvoice = invoices.find(inv => inv.id === invoiceId);
      if (!targetInvoice) return space;

      // Approvers needed are all who approved this invoice, excluding the person making the request
      const existingApprovers = targetInvoice.approvedBy || [];
      const approversNeeded = existingApprovers.filter(id => id !== requestedById);

      // If no other approvers are needed, we can soft-delete directly!
      if (approversNeeded.length === 0) {
        success = true;
        return {
          ...space,
          invoices: invoices.map(inv => inv.id === invoiceId ? { ...inv, isActive: false } : inv)
        };
      }

      const deletionRequest: InvoiceDeletionRequest = {
        requestedBy,
        requestedById,
        requestedAt: new Date().toISOString(),
        reason: reason || 'בקשת מחיקה מהמרחב',
        approversNeeded,
        approversAgreed: [],
        status: 'pending'
      };

      success = true;
      return {
        ...space,
        invoices: invoices.map(inv => inv.id === invoiceId ? { ...inv, deletionRequest } : inv)
      };
    });
    return success;
  };

  const respondToInvoiceDeletionRequest = async (spaceId: string, invoiceId: string, approverId: string, approved: boolean, reason?: string): Promise<void> => {
    saveSpaceUpdate(spaceId, space => {
      const invoices = space.invoices || [];
      const targetInvoice = invoices.find(inv => inv.id === invoiceId);
      if (!targetInvoice || !targetInvoice.deletionRequest) return space;

      const req = targetInvoice.deletionRequest;
      if (!approved) {
        // Request rejected
        return {
          ...space,
          invoices: invoices.map(inv => {
            if (inv.id !== invoiceId) return inv;
            return {
              ...inv,
              deletionRequest: {
                ...req,
                status: 'rejected' as const,
                reason: reason ? `נדחה: ${reason}` : 'בקשת המחיקה נדחתה על ידי שותף מאשר'
              }
            };
          })
        };
      }

      // Approved by this partner
      const newAgreed = Array.from(new Set([...(req.approversAgreed || []), approverId]));
      const allAgreed = req.approversNeeded.every(id => newAgreed.includes(id));

      if (allAgreed) {
        // Archive invoice completely
        return {
          ...space,
          invoices: invoices.map(inv => {
            if (inv.id !== invoiceId) return inv;
            return {
              ...inv,
              isActive: false,
              deletionRequest: {
                ...req,
                approversAgreed: newAgreed,
                status: 'approved' as const
              }
            };
          })
        };
      } else {
        // Partial agreement
        return {
          ...space,
          invoices: invoices.map(inv => {
            if (inv.id !== invoiceId) return inv;
            return {
              ...inv,
              deletionRequest: {
                ...req,
                approversAgreed: newAgreed
              }
            };
          })
        };
      }
    });
  };

  
  const requestGroupJoin = async (spaceId: string, member: { id: string; name: string; phone?: string; avatarUrl?: string; inviterName?: string; inviterId?: string }) => {
    saveSpaceUpdate(spaceId, space => {
      const existingPending = space.pendingGroupMembers || [];
      if (existingPending.some(p => p.id === member.id)) {
        return space;
      }
      const newPending: PendingGroupMember = {
        id: member.id,
        name: member.name,
        phone: member.phone,
        avatarUrl: member.avatarUrl,
        requestedAt: new Date().toISOString(),
        inviterName: member.inviterName,
        inviterId: member.inviterId,
        status: 'pending'
      };

      // Notify space creator / admin via push notification
      const adminId = space.creatorId || space.createdBy;
      if (adminId) {
        triggerPushNotification(
          [adminId],
          `בקשת הצטרפות למרחב "${space.title}"`,
          `${member.name} מבקש/ת להצטרף למרחב דרך קישור קבוצתי. אשר את כניסתו/ה.`
        );
      }

      return {
        ...space,
        pendingGroupMembers: [...existingPending, newPending]
      };
    });
  };

  const approveGroupMember = async (spaceId: string, memberId: string) => {
    saveSpaceUpdate(spaceId, space => {
      const pendingList = space.pendingGroupMembers || [];
      const pendingMember = pendingList.find(p => p.id === memberId);
      if (!pendingMember) return space;

      const remainingPending = pendingList.filter(p => p.id !== memberId);
      const existingMembers = space.members || [];
      const alreadyMember = existingMembers.find(m => m.userId === memberId);

      let finalMembersList: SpaceMember[];
      if (alreadyMember) {
        finalMembersList = existingMembers.map(m => m.userId === memberId ? { ...m, isActive: true, status: 'active' as const, welcomed: true } : m);
      } else {
        const newMember: SpaceMember = {
          userId: memberId,
          name: pendingMember.name,
          role: 'partner',
          joinedAt: new Date().toISOString(),
          isActive: true,
          canUpload: true,
          canEdit: false,
          canDelete: false,
          status: 'active' as const,
          welcomed: true,
          sharePercentage: 0,
          localAvatarUrl: pendingMember.avatarUrl
        };
        finalMembersList = [...existingMembers, newMember];
      }

      // Notify approved member and all active space members
      const allRecipientIds = [memberId, ...existingMembers.map(m => m.userId), space.creatorId || ''].filter(Boolean);
      triggerPushNotification(
        allRecipientIds,
        `הצטרפות אושרה במרחב "${space.title}"`,
        `${pendingMember.name} אושר/ה והצטרף/ה בהצלחה למרחב!`
      );

      return {
        ...space,
        pendingGroupMembers: remainingPending,
        members: finalMembersList
      };
    });
  };

  const rejectGroupMember = async (spaceId: string, memberId: string) => {
    saveSpaceUpdate(spaceId, space => {
      const pendingList = space.pendingGroupMembers || [];
      return {
        ...space,
        pendingGroupMembers: pendingList.filter(p => p.id !== memberId)
      };
    });
  };

  const approveAllGroupMembers = async (spaceId: string) => {
    saveSpaceUpdate(spaceId, space => {
      const pendingList = space.pendingGroupMembers || [];
      if (pendingList.length === 0) return space;

      const existingMembers = [...(space.members || [])];
      pendingList.forEach(pending => {
        const idx = existingMembers.findIndex(m => m.userId === pending.id);
        if (idx >= 0) {
          existingMembers[idx] = { ...existingMembers[idx], isActive: true, status: 'active' as const, welcomed: true };
        } else {
          existingMembers.push({
            userId: pending.id,
            name: pending.name,
            role: 'partner',
            joinedAt: new Date().toISOString(),
            isActive: true,
            canUpload: true,
            canEdit: false,
            canDelete: false,
            status: 'active' as const,
            welcomed: true,
            sharePercentage: 0,
            localAvatarUrl: pending.avatarUrl
          });
        }
      });

      const allRecipientIds = [...existingMembers.map(m => m.userId), space.creatorId || ''].filter(Boolean);
      triggerPushNotification(
        allRecipientIds,
        `חברים חדשים אושרו במרחב "${space.title}"`,
        `${pendingList.length} משתתפים חדשים אושרו והצטרפו למרחב!`
      );

      return {
        ...space,
        pendingGroupMembers: [],
        members: existingMembers
      };
    });
  };

  const updateMemberRole = (spaceId: string, userId: string, role: 'admin' | 'partner') => {

    saveSpaceUpdate(spaceId, space => ({
      ...space,
      members: (space.members || []).map(m => m.userId === userId ? { ...m, role } : m)
    }));
  };

  const updateMemberStatus = (spaceId: string, userId: string, status: 'active' | 'pending' | 'disputed', message?: string) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      members: (space.members || []).map(m => {
        if (m.userId === userId) {
          const isResolving = m.status === 'disputed' && status === 'pending';
          return { 
            ...m, 
            status, 
            disputeMessage: message || m.disputeMessage,
            disputeResolved: isResolving ? true : m.disputeResolved
          };
        }
        return m;
      })
    }));
  };

  const migrateGuestToRealUser = (spaceId: string, userId: string, realUid: string, realName: string) => {
    saveSpaceUpdate(spaceId, space => {
      // Replace member token with real ID and set to active
      const updatedMembers = (space.members || []).map(m => 
        m.userId === userId ? { ...m, userId: realUid, name: realName, status: 'active' as const, disputeMessage: '' } : m
      );
      
      // Update any invoices that had the shadow token in excludedMembers
      const updatedInvoices = (space.invoices || []).map(inv => ({
        ...inv,
        excludedMembers: (inv.excludedMembers || []).map(id => id === userId ? realUid : id)
      }));
      
      return { ...space, members: updatedMembers as any, invoices: updatedInvoices };
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartshare_new_key', { 
        detail: { spaceId, role: 'partner', token: realUid } 
      }));
    }
  };

  
  const approveShareChange = (spaceId: string, userId: string) => {
    saveSpaceUpdate(spaceId, space => {
      const member = (space.members || []).find(m => m.userId === userId);
      if (!member || !member.shareChangeRequest) return space;
      
      const { proposedShare, creatorShare } = member.shareChangeRequest;
      const newMembers = (space.members || []).map(m => {
        if (m.userId === userId) {
          const mCopy = { ...m, sharePercentage: proposedShare };
          delete mCopy.shareChangeRequest;
          return mCopy;
        }
        return m;
      });
      return {
        ...space,
        members: newMembers,
        settings: {
          ...space.settings,
          mySharePercentage: creatorShare,
          isCustomShare: true
        }
      };
    });
  };

  const rejectShareChange = (spaceId: string, userId: string) => {
    saveSpaceUpdate(spaceId, space => {
      const newMembers = (space.members || []).map(m => {
        if (m.userId === userId && m.shareChangeRequest) {
          const mCopy = { ...m };
          delete mCopy.shareChangeRequest;
          return mCopy;
        }
        return m;
      });
      return {
        ...space,
        members: newMembers
      };
    });
  };

  const updateSharesBulk = (spaceId: string, myShare: number, partnerShares: Record<string, number>, scope: 'from_now_on' | 'retroactive' = 'from_now_on') => {
    let affectedPartnerNotifications: { userId: string; name: string; oldShare: number; newShare: number }[] = [];
    let currentSpaceTitle = '';

    saveSpaceUpdate(spaceId, space => {
      currentSpaceTitle = space.title || 'מרחב';
      // 1. Calculate the active shares snapshot before this change
      const previousSharesSnapshot = calculateCurrentSharesSnapshot(space);

      const newMembers = (space.members || []).map(m => {
        if (partnerShares[m.userId] !== undefined) {
          const newShare = partnerShares[m.userId];
          const oldShare = typeof m.sharePercentage === 'number' ? m.sharePercentage : (previousSharesSnapshot[m.userId] ?? newShare);
          
          if (oldShare !== newShare) {
            affectedPartnerNotifications.push({
              userId: m.userId,
              name: m.name,
              oldShare,
              newShare
            });
          }

          let newStatus = m.status;
          let newJoinedAt = m.joinedAt;
          let isResolving = false;
          if (m.status === 'disputed') {
            newStatus = 'pending';
            newJoinedAt = new Date().toISOString(); // Reset timer
            isResolving = true;
          }
          
          const mCopy = { 
            ...m, 
            sharePercentage: newShare, 
            isCustomShare: true,
            status: newStatus,
            joinedAt: newJoinedAt,
            disputeResolved: isResolving ? true : m.disputeResolved
          };
          delete (mCopy as any).shareChangeRequest;
          return mCopy;
        }
        return m;
      });

      // 2. Compute updated invoices according to chosen scope
      let updatedInvoices = space.invoices || [];
      if (scope === 'from_now_on') {
        // LOCK past invoices to previous snapshot if they don't already have one locked!
        // This ensures past invoices will NEVER be affected by this or future changes!
        updatedInvoices = updatedInvoices.map(inv => {
          if (!inv.sharesSnapshot) {
            return {
              ...inv,
              sharesSnapshot: previousSharesSnapshot
            };
          }
          return inv;
        });
      } else if (scope === 'retroactive') {
        // Retroactive: update or clear snapshots on all past invoices so they recalculate to new rates!
        const nextSnapshot: Record<string, number> = {
          [space.creatorId || space.createdBy || 'creator']: myShare,
          ...partnerShares
        };
        updatedInvoices = updatedInvoices.map(inv => ({
          ...inv,
          sharesSnapshot: nextSnapshot
        }));
      }

      // Add audit log record
      const auditLogItem = {
        id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        timestamp: new Date().toISOString(),
        actionType: 'SHARES_UPDATED' as any,
        performedBy: space.createdBy || 'מנהל המרחב',
        details: `המנהל עדכן את חלוקת האחוזים במרחב (מנהל: ${myShare}%, תחולה: ${scope === 'retroactive' ? 'רטרואקטיבית' : 'מעכשיו והלאה'})`
      };

      writeAuditLogSubcollection(spaceId, auditLogItem);

      return {
        ...space,
        members: newMembers,
        invoices: updatedInvoices,
        settings: { 
          ...space.settings, 
          mySharePercentage: myShare, 
          isCustomShare: true 
        }
      };
    });

    // 3. Send Push Notifications to partners whose shares were modified
    if (affectedPartnerNotifications.length > 0) {
      setTimeout(() => {
        affectedPartnerNotifications.forEach(p => {
          const title = `עדכון אחוזים: ${currentSpaceTitle}`;
          const scopeText = scope === 'retroactive' ? '(תחולה רטרואקטיבית)' : '(מעכשיו והלאה)';
          const body = `מנהל המרחב עדכן את חלקך בהוצאות מ-${p.oldShare}% ל-${p.newShare}% ${scopeText}.`;
          triggerPushNotification([p.userId], title, body, { url: `/space/${spaceId}` });
        });
      }, 0);
    }
  };

const updateMemberPermissions = (spaceId: string, userId: string, permissions: Partial<SpaceMember>) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      members: (space.members || []).map(m => m.userId === userId ? { ...m, ...permissions } : m)
    }));
  };

  // Operational Messages (2-way private creator - partner)
    const sendConversationMessage = (spaceId: string, conversationId: string, senderId: string, text: string) => {
    saveSpaceUpdate(spaceId, space => {
      const convos = space.conversations || [];
      let convo = convos.find(c => c.id === conversationId);
      if (!convo) {
        const participants = conversationId === 'group' ? ['group'] : conversationId.split('_');
        convo = { id: conversationId, type: conversationId === 'group' ? 'group' : 'p2p', participants, messages: [] };
        convos.push(convo);
      }
      const newMsg = { id: 'msg-' + Date.now() + '-' + Math.random().toString(36).substr(2,5), senderId, text: text.trim(), createdAt: new Date().toISOString(), readBy: [senderId] };
      const updatedConvos = [...convos.filter(c => c.id !== conversationId), { ...convo, messages: [...convo.messages, newMsg] }];
      
      setTimeout(() => {
        const isGuestChat = conversationId.startsWith('guest_');
        const title = isGuestChat
          ? "💬 הודעה חדשה מלקוח/אורח: " + (space.title || 'מרחב')
          : conversationId === 'group'
            ? "הודעה חדשה בקבוצה: " + (space.title || 'מרחב')
            : "הודעה חדשה בפרטי: " + (space.title || 'מרחב');
        const senderName =
          senderId === space.creatorId
            ? (space.createdBy || 'מנהל')
            : (space.members?.find((m: any) => m.userId === senderId)?.name || (isGuestChat ? 'אורח מקישור שיתוף' : 'שותף'));
        const body = senderName + ": " + text.trim();
        let otherUserIds: string[] = [];
        if (conversationId === 'group') {
          otherUserIds = [space.creatorId, ...(space.members || []).map((m: any) => m.userId)].filter(id => id && id !== senderId);
        } else if (isGuestChat) {
          // Guest-to-Owner chat: ALWAYS notify space creator and admins!
          const adminIds = (space.members || [])
            .filter((m: any) => m.role === 'admin' && m.userId)
            .map((m: any) => m.userId);
          otherUserIds = Array.from(new Set([space.creatorId, ...adminIds])).filter(id => id && id !== senderId);
        } else {
          otherUserIds = conversationId.split('_').filter(id => id && id !== senderId);
        }
        if (otherUserIds.length > 0) {
          triggerPushNotification(otherUserIds, title, body, { url: `/space/${spaceId}?chat=${encodeURIComponent(conversationId)}`, tag: 'chat-' + spaceId + '-' + conversationId });
        }
      }, 0);

      return { ...space, conversations: updatedConvos };
    });
  };

  const markConversationRead = (spaceId: string, conversationId: string, readerId: string, alternateReaderId?: string) => {
    if (!spaceId || !conversationId || !readerId) return;
    saveSpaceUpdate(spaceId, space => {
      const convos = space.conversations || [];
      const readers = [readerId, alternateReaderId].filter(Boolean) as string[];
      if (readers.length === 0) return space;

      let convosChanged = false;
      const updatedConvos = convos.map(c => {
        if (c.id !== conversationId) return c;
        let messagesChanged = false;
        const newMessages = (c.messages || []).map(msg => {
          // Rule: Never mark author's own sent message with their own reader ID as "read by recipient"
          const anyMsg = msg as any;
          const isMsgFromCurrentReader = readers.includes(msg.senderId) || 
            (readerId === space.creatorId && (msg.senderId === space.createdBy || msg.senderId === 'me' || anyMsg.from === 'creator'));
          if (isMsgFromCurrentReader) {
            return msg;
          }
          const missing = readers.filter(r => !msg.readBy || !msg.readBy.includes(r));
          if (missing.length > 0) {
            messagesChanged = true;
            return { ...msg, readBy: [...(msg.readBy || []), ...missing] };
          }
          return msg;
        });
        if (messagesChanged) {
          convosChanged = true;
          return { ...c, messages: newMessages };
        }
        return c;
      });
      
      let updatedMembers = space.members;
      let membersChanged = false;
      if (conversationId !== 'group' && space.members) {
        const isCreator = Boolean(space.creatorId && readerId === space.creatorId);
        const otherUserId = conversationId.split('_').find(id => id !== readerId && id !== alternateReaderId);
        if (otherUserId) {
          updatedMembers = space.members.map(m => {
            const targetMemberId = isCreator ? otherUserId : readerId;
            if (m.userId !== targetMemberId && m.userId !== alternateReaderId) return m;
            
            if (!m.messages) return m;
            let changed = false;
            const newMsgs = Object.values(m.messages).map((msg: any) => {
               if (msg.readAt) return msg;
               if (isCreator && msg.from === 'partner') { changed = true; return { ...msg, readAt: new Date().toISOString() }; }
               if (!isCreator && msg.from === 'creator') { changed = true; return { ...msg, readAt: new Date().toISOString() }; }
               return msg;
            });
            
            if (changed) {
              membersChanged = true;
              const returnMsgs = Array.isArray(m.messages) ? newMsgs : newMsgs.reduce((acc, msg) => ({ ...acc, [msg.id]: msg }), {});
              return { ...m, messages: returnMsgs };
            }
            return m;
          });
        }
      }

      if (!convosChanged && !membersChanged) {
        return space;
      }

      return {
        ...space,
        conversations: convosChanged ? updatedConvos : space.conversations,
        members: membersChanged ? updatedMembers : space.members
      };
    });
  };

  const approveExtension = (spaceId: string, memberId: string) => {
    saveSpaceUpdate(spaceId, space => {
      triggerPushNotification([memberId], space.title, 'מנהל הקבוצה אישר את בקשת ההצטרפות שלך! יש לך כעת 24 שעות להיכנס.', { url: `/space/${spaceId}` });
      return {
        ...space,
        members: (space.members || []).map(m => {
          if (m.userId !== memberId) return m;
          return { ...m, status: 'pending' as const, joinedAt: new Date().toISOString(), extensionMessage: '' };
        })
      };
    });
  };

  const setExtensionMessage = (spaceId: string, memberId: string, message: string) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      members: (space.members || []).map(m =>
        m.userId === memberId ? { ...m, extensionMessage: message } : m
      )
    }));
  };


  const addAuditLog = (spaceId: string, log: Omit<AuditRecord, 'id' | 'timestamp'>) => {
    const newLog: AuditRecord = {
      ...log,
      id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString()
    };
    writeAuditLogSubcollection(spaceId, newLog);
  };

  const devResetSpace = (spaceId: string, currentUserId: string) => {
    saveSpaceUpdate(spaceId, space => {
      const newMembers = space.members?.filter(m => m.userId === currentUserId) || [];
      return {
        ...space,
        invoices: [],
        members: newMembers,
        updatedAt: '\u05e2\u05d5\u05d3\u05db\u05df \u05e2\u05db\u05e9\u05d9\u05d5'
      };
    });
  };

  
// ==========================================
// SMART SHARES BALANCING ENGINE
// ==========================================
const calculateBalancedShares = (members: any[], settings: any) => {
  const activeMembers = members.filter(m => m.isActive !== false);
  let unlockedCount = 0;
  let partnersLockedPercentage = 0;

  // First pass: sum up locked partners
  activeMembers.forEach(m => {
    if (m.isCustomShare) {
      partnersLockedPercentage += (m.sharePercentage || 0);
    } else {
      unlockedCount += 1;
    }
  });

  const isCreatorLocked = settings?.isCustomShare === true;
  let creatorLockedValue = settings?.mySharePercentage || 0;

  // If creator is locked, but partners take up too much, the creator MUST yield
  if (isCreatorLocked) {
    creatorLockedValue = Math.min(creatorLockedValue, Math.max(0, 100 - partnersLockedPercentage));
  } else {
    unlockedCount += 1;
  }

  const totalLocked = partnersLockedPercentage + (isCreatorLocked ? creatorLockedValue : 0);
  const remainingPercentage = Math.max(0, 100 - totalLocked);
  const defaultShare = unlockedCount > 0 ? (remainingPercentage / unlockedCount) : 0;

  // If there are no unlocked members left to absorb the remainder, the creator MUST absorb it to ensure 100% total
  let finalCreatorShare = isCreatorLocked ? creatorLockedValue : defaultShare;
  if (unlockedCount === 0 && remainingPercentage > 0) {
    finalCreatorShare += remainingPercentage;
  }

  const finalMembers = members.map(m => {
    if (m.isActive === false) return { ...m, sharePercentage: 0 };
    if (m.isCustomShare) return m;
    return { ...m, sharePercentage: defaultShare };
  });

  return { finalMembers, finalCreatorShare, defaultShare };
};

const autoBalanceShares = (spaceId: string, performedBy: string) => {
    saveSpaceUpdate(spaceId, space => {
      const { finalMembers, finalCreatorShare, defaultShare } = calculateBalancedShares(space.members || [], space.settings);

      const newLog: AuditRecord = {
        id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        timestamp: new Date().toISOString(),
        actionType: 'AUTO_BALANCE',
        performedBy,
        details: `המערכת חילקה את האחוזים הנותרים שווה בשווה (${defaultShare.toFixed(1)}% לכל חלק).`
      };

      writeAuditLogSubcollection(spaceId, newLog);

      return {
        ...space,
        settings: { ...space.settings, mySharePercentage: finalCreatorShare },
        members: finalMembers
      };
    });
  };



  const removeMember = (spaceId: string, userId: string, performedBy: string, forceHardDelete: boolean = false) => {
    saveSpaceUpdate(spaceId, space => {
      const memberToRemove = space.members?.find(m => m.userId === userId);
      if (!memberToRemove) return space;

      // Check if member has any historical transactions in this space
      const hasHistory = (space.invoices || []).some(inv => 
        inv.payerId === userId || 
        (inv as any).targetId === userId || 
        (inv.approvedBy || []).includes(userId) ||
        (inv.excludedMembers || []).includes(userId)
      );

      let newMembers;
      let actionType: 'MEMBER_REMOVED' | 'MEMBER_LEFT' = 'MEMBER_REMOVED';
      let details = '';

      if (forceHardDelete || !hasHistory) {
        newMembers = space.members?.filter(m => m.userId !== userId) || [];
        details = `השותף ${memberToRemove.name} נמחק לצמיתות מהמרחב.`;
      } else {
        // Keep in historical balance records but inactivate with 0% future share
        newMembers = space.members?.map(m => m.userId === userId ? { ...m, isActive: false, sharePercentage: 0 } : m) || [];
        details = `השותף ${memberToRemove.name} סומן כלא פעיל (נשמר לצורך היסטוריית התחשבנות).`;
      }
      
      const newLog: AuditRecord = {
        id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        timestamp: new Date().toISOString(),
        actionType,
        performedBy,
        details
      };

      writeAuditLogSubcollection(spaceId, newLog);

      return {
        ...space,
        members: newMembers
      };
    });

    setTimeout(() => {
      autoBalanceShares(spaceId, performedBy);
    }, 100);
  };

  const reactivateMember = (spaceId: string, userId: string, performedBy: string) => {
    saveSpaceUpdate(spaceId, space => {
      const target = space.members?.find(m => m.userId === userId);
      if (!target) return space;

      const reactivatedList = (space.members || []).map(m =>
        m.userId === userId
          ? { ...m, isActive: true, status: 'active' as const, isCustomShare: false }
          : m
      );

      const { finalMembers, finalCreatorShare } = calculateBalancedShares(reactivatedList, {
        ...space.settings,
        isCustomShare: false,
      });

      const newLog: AuditRecord = {
        id: `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        timestamp: new Date().toISOString(),
        actionType: 'SHARES_UPDATED',
        performedBy,
        details: `השותף ${target.name} הוחזר לסטטוס פעיל במרחב ואחוזי השותפות אוזנו מחדש.`
      };

      writeAuditLogSubcollection(spaceId, newLog);

      return {
        ...space,
        members: finalMembers,
        settings: {
          ...space.settings,
          mySharePercentage: finalCreatorShare,
          isCustomShare: false,
        }
      };
    });
  };

  const updateAlbumSettings = (spaceId: string, size: 'A3-landscape' | 'A4-landscape' | 'A4-portrait' | 'square', newPhotos: string[]) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      albumSize: size,
      albumAtmospherePhotos: [...(space.albumAtmospherePhotos || []), ...newPhotos]
    }));
  };

  const updateAtmospherePhoto = (spaceId: string, index: number, newUrl: string) => {
    saveSpaceUpdate(spaceId, space => {
      const newPhotos = [...(space.albumAtmospherePhotos || [])];
      newPhotos[index] = newUrl;
      return { ...space, albumAtmospherePhotos: newPhotos };
    });
  };

  // --- SUBCOLLECTION MUTATORS (MediaItems / Greetings) ---


  // DRY Single Source of Truth: resolve all OTHER active registered user IDs in a Space (creator + active members, minus actor)
  const getOtherActiveSpaceUserIds = (
    space: Pick<Space, 'creatorId' | 'members'> | undefined,
    actorUserId?: string
  ): string[] => {
    if (!space) return [];
    const ids = new Set<string>();
    if (space.creatorId && !String(space.creatorId).startsWith('guest_')) {
      ids.add(space.creatorId);
    }
    (space.members || []).forEach((m) => {
      if (
        m?.userId &&
        m.isActive !== false &&
        m.status !== 'removed' &&
        !String(m.userId).startsWith('guest_')
      ) {
        ids.add(m.userId);
      }
    });
    if (actorUserId) ids.delete(actorUserId);
    return Array.from(ids);
  };

  const notifyNewInvoicePush = (
    spaceId: string,
    invoiceId: string,
    invoiceData: Omit<Invoice, 'id'>
  ) => {
    const space = spacesBase.find((s) => s.id === spaceId);
    if (!space) return;
    const otherUserIds = getOtherActiveSpaceUserIds(space, user?.id);
    if (otherUserIds.length === 0) return;

    const senderName = user?.realName || user?.nickname || 'שותף';
    const supplierLabel = String((invoiceData as any).supplier || invoiceData.category || 'הוצאה חדשה').trim();
    const amountLabel = Number(invoiceData.amount || 0).toLocaleString('he-IL');
    const title = space.title;
    const baseData = {
      url: `/space/${spaceId}?tab=transactions`,
      tag: `inv-${invoiceId}`,
    };

    const payerId = (invoiceData as any).payerId as string | undefined;
    const splitMode = (invoiceData as any).payerSplitMode as string | undefined;
    const approvedBy: string[] = Array.isArray((invoiceData as any).approvedBy)
      ? (invoiceData as any).approvedBy
      : [];
    const isSingleOtherPayer = Boolean(
      payerId &&
      payerId !== user?.id &&
      payerId !== 'me' &&
      splitMode !== 'all_by_shares' &&
      splitMode !== 'custom_split' &&
      otherUserIds.includes(payerId)
    );

    // 1. If the actor logged an expense paid by another partner, notify THAT payer cleanly (no redundant approval request)
    if (isSingleOtherPayer && payerId) {
      const payerBody = `${senderName} הכניס הוצאה שאתה שילמת: ${supplierLabel} — ₪${amountLabel} (אושר אוטומטית)`;
      void triggerPushNotification([payerId], title, payerBody, baseData);
    }

    const remainingUserIds = isSingleOtherPayer
      ? otherUserIds.filter((uid) => uid !== payerId)
      : otherUserIds;
    if (remainingUserIds.length === 0) return;

    const needsApprovalIds =
      invoiceData.status === 'pending'
        ? remainingUserIds.filter((uid) => !approvedBy.includes(uid))
        : [];
    const infoOnlyIds = remainingUserIds.filter((uid) => !needsApprovalIds.includes(uid));

    if (needsApprovalIds.length > 0) {
      const approvalBody = `${senderName} הוסיף הוצאה: ${supplierLabel} — ₪${amountLabel} (ממתין לאישורך)`;
      void triggerPushNotification(needsApprovalIds, title, approvalBody, baseData);
    }

    if (infoOnlyIds.length > 0) {
      const infoBody = `${senderName} הוסיף הוצאה: ${supplierLabel} — ₪${amountLabel}`;
      void triggerPushNotification(infoOnlyIds, title, infoBody, baseData);
    }
  };

  const approveAndRouteInvoice = async (spaceId: string, invoiceData: Omit<Invoice, 'id'>, inboxItemId: string): Promise<boolean> => {
    const newInvoiceId = `inv-${Date.now()}`;
    const ok = await saveSpaceUpdate(spaceId, space => {
      const activeShares = calculateCurrentSharesSnapshot(space);
      const newInvoice = {
        ...invoiceData,
        sharesSnapshot: invoiceData.sharesSnapshot || activeShares,
        id: newInvoiceId,
      };
      return {
        ...space,
        invoices: [newInvoice, ...(space.invoices || [])],
        inboxItems: (space.inboxItems || []).filter(item => item.id !== inboxItemId),
        updatedAt: new Date().toISOString()
      };
    });
    if (ok) {
      notifyNewInvoicePush(spaceId, newInvoiceId, invoiceData);
    }
    return ok;
  };

  const addInvoice = (spaceId: string, invoiceData: Omit<Invoice, 'id'>) => {
    const newInvoiceId = `inv-${Date.now()}`;
    saveSpaceUpdate(spaceId, space => {
      const activeShares = calculateCurrentSharesSnapshot(space);
      const newInvoiceWithSnapshot = {
        ...invoiceData,
        sharesSnapshot: invoiceData.sharesSnapshot || activeShares,
        id: newInvoiceId
      };
      return {
        ...space,
        invoices: [newInvoiceWithSnapshot, ...(space.invoices || [])],
        updatedAt: new Date().toISOString()
      };
    });

    const space = spacesBase.find(s => s.id === spaceId);
    const senderName = user?.realName || user?.nickname || 'שותף';
    notifyNewInvoicePush(spaceId, newInvoiceId, invoiceData);

    // ADR-018: Automatically log payment/expense into the Space's Smart Calendar with receipt link!
    if (space && Array.isArray(space.features) && space.features.includes('smart_calendar') && user?.id) {
      const receiptUrl =
        (invoiceData as any).fileUrl ||
        (invoiceData as any).imageUrl ||
        (Array.isArray((invoiceData as any).pages) && (invoiceData as any).pages[0]) ||
        undefined;
      void logFinanceEventToSpaceCalendar({
        spaceId,
        type: (invoiceData as any).type,
        title: (invoiceData as any).supplier || (invoiceData as any).vendor || (invoiceData as any).description || invoiceData.category || ((invoiceData as any).type === 'income' ? 'הכנסה' : 'הוצאה'),
        amount: Number(invoiceData.amount || 0),
        category: invoiceData.category,
        date: typeof invoiceData.date === 'string' ? invoiceData.date.slice(0, 10) : undefined,
        actorId: user.id,
        actorName: senderName,
        receiptUrl,
      });
    }
  };

  const addInboxItems = (spaceId: string, items: Omit<InboxItem, 'id' | 'createdAt'>[]) => {
    saveSpaceUpdate(spaceId, space => {
      const newItems = items.map((item, idx) => ({
        ...item,
        id: `inbox-${Date.now()}-${idx}`,
        createdAt: new Date().toISOString()
      }));
      return {
        ...space,
        inboxItems: [...newItems, ...(space.inboxItems || [])],
        updatedAt: '\u05e2\u05d5\u05d3\u05db\u05df \u05e2\u05db\u05e9\u05d9\u05d5'
      };
    });
  };

  const updateInboxItem = (spaceId: string, itemId: string, updates: Partial<InboxItem>) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      inboxItems: (space.inboxItems || []).map(item => item.id === itemId ? { ...item, ...updates } : item),
      updatedAt: '\u05e2\u05d5\u05d3\u05db\u05df \u05e2\u05db\u05e9\u05d9\u05d5'
    }));
  };

  const removeInboxItem = (spaceId: string, itemId: string) => {
    const space = spacesBase.find(s => s.id === spaceId);
    const item = space?.inboxItems?.find(i => i.id === itemId);
    if (item?.imageUrl) {
      import('../../lib/firebase').then(({ deleteImageFromStorage }) => {
        deleteImageFromStorage(item.imageUrl);
      }).catch(console.error);
    }
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      inboxItems: (space.inboxItems || []).filter(item => item.id !== itemId),
      updatedAt: '\u05e2\u05d5\u05d3\u05db\u05df \u05e2\u05db\u05e9\u05d9\u05d5'
    }));
  };

  
  const addDocument = (spaceId: string, doc: Omit<SpaceDocument, 'id' | 'createdAt'>) => {
    const docId = `doc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const nowIso = new Date().toISOString();
    const cleanAllowed = Array.isArray(doc.allowedPartners) ? doc.allowedPartners : [];
    const baseSpace = spacesBaseRef.current.find(s => s.id === spaceId);

    // Resolve inherited stationId from folder hierarchy (direct folder or ancestor folder)
    let inheritedStationId: string | null = null;
    let currFId = doc.folderId || null;
    const visited = new Set<string>();
    while (currFId && !visited.has(currFId)) {
      visited.add(currFId);
      const f = (baseSpace?.documentFolders || []).find(fl => fl.id === currFId);
      if (f?.stationId) {
        inheritedStationId = f.stationId;
        break;
      }
      currFId = f?.parentId || null;
    }

    const newDoc: SpaceDocument = {
      ...doc,
      allowedPartners: cleanAllowed,
      id: docId,
      createdAt: nowIso
    };

    // 1. Instant 0ms optimistic update in subcollection memory cache
    setSubDocumentsBySpace(prev => {
      const existing = prev[spaceId] || [];
      if (existing.some(d => d.id === docId)) return prev;
      return { ...prev, [spaceId]: [newDoc, ...existing] };
    });

    // 2. Write document to `spaces/{spaceId}/documents/{docId}` subcollection (NEVER bloats root 1MB doc!)
    enqueueSubcollectionWrite(spaceId, () => upsertSpaceDocumentSubcollection(spaceId, newDoc));

    // 3. Update ONLY lightweight metadata (+ timeline station link if applicable) on root space doc
    const nextActiveCount = getMergedDocsForSpace(spaceId).filter(d => !d.deletedAt && d.id !== docId).length + 1;
    saveSpaceUpdate(spaceId, space => {
      const updatedEvents = inheritedStationId
        ? (space.shelfEvents || []).map(ev => {
            if (ev.id === inheritedStationId) {
              const currentDocIds = ev.documentIds || [];
              return {
                ...ev,
                documentIds: currentDocIds.includes(docId) ? currentDocIds : [...currentDocIds, docId]
              };
            }
            return ev;
          })
        : space.shelfEvents;

      return {
        ...space,
        docCount: nextActiveCount,
        lastDocumentAt: nowIso,
        lastDocumentBy: (doc as any).addedBy || user?.id || '',
        shelfEvents: updatedEvents
      };
    });

    // Notify other space members via PUSH notification (Real-time PUSH for new documents)
    const targetSpace = spacesBase.find(s => s.id === spaceId);
    if (targetSpace && targetSpace.members) {
      const uploaderName = (doc as any).addedByName || user?.nickname || user?.realName || 'שותף';
      const docTitle = doc.title || 'מסמך חדש';
      const title = `${targetSpace.title} 📄`;
      const body = `${uploaderName} העלה מסמך חדש: "${docTitle}"`;
      const otherUserIds = targetSpace.members
        .filter(m => m.userId !== user?.id && (!cleanAllowed.length || cleanAllowed.includes(m.userId)))
        .map(m => m.userId);
      if (otherUserIds.length > 0) {
        triggerPushNotification(otherUserIds, title, body, { url: `/space/${spaceId}` });
      }
    }

    return docId;
  };

  const addDocumentAndLinkToEvent = (spaceId: string, doc: Omit<SpaceDocument, 'id' | 'createdAt'>, eventId: string) => {
    const docId = `doc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const nowIso = new Date().toISOString();
    const cleanEventId = String(eventId || '').trim();
    const cleanAllowed = Array.isArray(doc.allowedPartners) ? doc.allowedPartners : [];
    const baseSpace = spacesBaseRef.current.find(s => s.id === spaceId);
    const targetEvent = (baseSpace?.shelfEvents || []).find(ev => ev.id === cleanEventId);
    const alignedShelfId = targetEvent?.shelfId || doc.shelfId;

    const newDoc: SpaceDocument = {
      ...doc,
      allowedPartners: cleanAllowed,
      shelfId: alignedShelfId,
      id: docId,
      createdAt: nowIso
    };

    // 1. Instant 0ms optimistic update in subcollection state
    setSubDocumentsBySpace(prev => {
      const existing = prev[spaceId] || [];
      if (existing.some(d => d.id === docId)) return prev;
      return { ...prev, [spaceId]: [newDoc, ...existing] };
    });

    // 2. Persist document into `spaces/{spaceId}/documents/{docId}` subcollection
    enqueueSubcollectionWrite(spaceId, () => upsertSpaceDocumentSubcollection(spaceId, newDoc));

    // 3. Link docId to shelfEvent & update lightweight count metadata on root doc
    const nextActiveCount = getMergedDocsForSpace(spaceId).filter(d => !d.deletedAt && d.id !== docId).length + 1;
    saveSpaceUpdate(spaceId, space => {
      const updatedEvents = (space.shelfEvents || []).map(ev => {
        if (ev.id === cleanEventId) {
          const currentDocIds = ev.documentIds || [];
          return {
            ...ev,
            documentIds: currentDocIds.includes(docId) ? currentDocIds : [...currentDocIds, docId]
          };
        }
        return ev;
      });

      return {
        ...space,
        docCount: nextActiveCount,
        lastDocumentAt: nowIso,
        lastDocumentBy: (doc as any).addedBy || user?.id || '',
        shelfEvents: updatedEvents
      };
    });

    // Notify other space members via PUSH notification (Real-time PUSH for new documents linked to timeline)
    const targetSpace = spacesBase.find(s => s.id === spaceId);
    if (targetSpace && targetSpace.members) {
      const uploaderName = (doc as any).addedByName || user?.nickname || user?.realName || 'שותף';
      const docTitle = doc.title || 'מסמך חדש';
      const title = `${targetSpace.title} 📄`;
      const body = `${uploaderName} העלה מסמך חדש לציר הזמן: "${docTitle}"`;
      const otherUserIds = targetSpace.members
        .filter(m => m.userId !== user?.id && (!cleanAllowed.length || cleanAllowed.includes(m.userId)))
        .map(m => m.userId);
      if (otherUserIds.length > 0) {
        triggerPushNotification(otherUserIds, title, body, { url: `/space/${spaceId}` });
      }
    }

    return docId;
  };

  const updateDocument = (spaceId: string, docId: string, updates: Partial<SpaceDocument>) => {
    const existingDoc = getMergedDocsForSpace(spaceId).find(d => d.id === docId);
    const mergedDoc: SpaceDocument | undefined = existingDoc ? { ...existingDoc, ...updates } : undefined;

    setSubDocumentsBySpace(prev => {
      const list = prev[spaceId] || [];
      const existsInSub = list.some(d => d.id === docId);
      if (existsInSub) {
        return { ...prev, [spaceId]: list.map(d => d.id === docId ? { ...d, ...updates } : d) };
      }
      return mergedDoc ? { ...prev, [spaceId]: [mergedDoc, ...list] } : prev;
    });

    enqueueSubcollectionWrite(spaceId, () =>
      patchSpaceDocumentSubcollection(spaceId, docId, updates, { fullBaseDoc: existingDoc })
    );
  };

  const mergeDocuments = (spaceId: string, primaryDocId: string, primaryUpdates: Partial<SpaceDocument>, secondaryDocIds: string[]) => {
    const secSet = new Set(secondaryDocIds);
    const nowIso = new Date().toISOString();
    const allDocs = getMergedDocsForSpace(spaceId);
    const docsToUpsert: SpaceDocument[] = [];

    allDocs.forEach(d => {
      if (d.id === primaryDocId) {
        docsToUpsert.push({ ...d, ...primaryUpdates });
      } else if (secSet.has(d.id)) {
        docsToUpsert.push({ ...d, deletedAt: nowIso });
      }
    });

    if (docsToUpsert.length > 0) {
      const byId = new Map(docsToUpsert.map(d => [d.id, d]));
      setSubDocumentsBySpace(prev => {
        const list = prev[spaceId] || [];
        const updated = list.map(d => byId.get(d.id) || d);
        const existingIds = new Set(updated.map(d => d.id));
        const promoted = docsToUpsert.filter(d => !existingIds.has(d.id));
        return { ...prev, [spaceId]: [...promoted, ...updated] };
      });
      enqueueSubcollectionWrite(spaceId, () => batchUpsertSpaceDocumentsSubcollection(spaceId, docsToUpsert));
    }
  };

  const removeDocument = (spaceId: string, docId: string) => {
    // Soft delete: move to recycle bin
    const deletedAt = new Date().toISOString();
    const existingDoc = getMergedDocsForSpace(spaceId).find(d => d.id === docId);

    setSubDocumentsBySpace(prev => {
      const list = prev[spaceId] || [];
      const existsInSub = list.some(d => d.id === docId);
      if (existsInSub) {
        return { ...prev, [spaceId]: list.map(d => d.id === docId ? { ...d, deletedAt } : d) };
      }
      return existingDoc ? { ...prev, [spaceId]: [{ ...existingDoc, deletedAt }, ...list] } : prev;
    });

    enqueueSubcollectionWrite(spaceId, () =>
      patchSpaceDocumentSubcollection(spaceId, docId, { deletedAt }, { fullBaseDoc: existingDoc })
    );
  };

  const restoreDocument = (spaceId: string, docId: string) => {
    const existingDoc = getMergedDocsForSpace(spaceId).find(d => d.id === docId);

    setSubDocumentsBySpace(prev => {
      const list = prev[spaceId] || [];
      const existsInSub = list.some(d => d.id === docId);
      if (existsInSub) {
        return {
          ...prev,
          [spaceId]: list.map(d => {
            if (d.id !== docId) return d;
            const copy = { ...d };
            delete copy.deletedAt;
            return copy;
          })
        };
      }
      if (existingDoc) {
        const copy = { ...existingDoc };
        delete copy.deletedAt;
        return { ...prev, [spaceId]: [copy, ...list] };
      }
      return prev;
    });

    enqueueSubcollectionWrite(spaceId, () =>
      patchSpaceDocumentSubcollection(spaceId, docId, {}, { clearDeletedAt: true, fullBaseDoc: existingDoc })
    );
  };

  const permanentlyDeleteDocument = (spaceId: string, docId: string) => {
    if (!deletedSubDocIdsRef.current[spaceId]) {
      deletedSubDocIdsRef.current[spaceId] = new Set();
    }
    deletedSubDocIdsRef.current[spaceId].add(docId);

    setSubDocumentsBySpace(prev => ({
      ...prev,
      [spaceId]: (prev[spaceId] || []).filter(d => d.id !== docId)
    }));

    enqueueSubcollectionWrite(spaceId, () => deleteSpaceDocumentSubcollection(spaceId, docId));

    // Also strip from legacy root array if this space hasn't been migrated yet so it can NEVER resurrect
    const baseSpace = spacesBaseRef.current.find(s => s.id === spaceId);
    if (baseSpace?.documents?.some(d => d.id === docId)) {
      saveSpaceUpdate(spaceId, space => ({
        ...space,
        documents: (space.documents || []).filter(d => d.id !== docId)
      }));
    }
  };

  const addDocumentFolder = (spaceId: string, folder: Omit<DocumentFolder, 'id' | 'createdAt'>) => {
    const folderId = `folder-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const cleanAllowed = Array.isArray(folder.allowedPartners) ? folder.allowedPartners : [];
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      documentFolders: [...(space.documentFolders || []), { ...folder, allowedPartners: cleanAllowed, id: folderId, createdAt: new Date().toISOString() }]
    }));
    return folderId;
  };

  const updateDocumentFolder = (spaceId: string, folderId: string, updates: Partial<DocumentFolder>) => {
    saveSpaceUpdate(spaceId, space => {
      const updatedFolders = (space.documentFolders || []).map(f => f.id === folderId ? { ...f, ...updates } : f);
      
      // If folder's stationId was updated, propagate/inherit to all documents inside this folder
      let updatedEvents = space.shelfEvents || [];
      if ('stationId' in updates) {
        const newStationId = updates.stationId;
        
        // Find all documents in this folder or subfolders
        const getSubfolderIds = (parentId: string): string[] => {
          const direct = updatedFolders.filter(f => f.parentId === parentId && !f.deletedAt).map(f => f.id);
          let all = [...direct];
          direct.forEach(subId => {
            all = [...all, ...getSubfolderIds(subId)];
          });
          return all;
        };
        const allTargetFolderIds = [folderId, ...getSubfolderIds(folderId)];
        const docsInHierarchy = getMergedDocsForSpace(spaceId).filter(d => d.folderId && allTargetFolderIds.includes(d.folderId));
        const docIdsToLink = docsInHierarchy.map(d => d.id);
        
        if (docIdsToLink.length > 0) {
          updatedEvents = updatedEvents.map(ev => {
            // Remove docs from other stations in the same shelf
            const filteredDocIds = (ev.documentIds || []).filter(id => !docIdsToLink.includes(id));
            if (newStationId && ev.id === newStationId) {
              const combined = Array.from(new Set([...filteredDocIds, ...docIdsToLink]));
              return { ...ev, documentIds: combined };
            }
            return { ...ev, documentIds: filteredDocIds };
          });
        }
      }

      return {
        ...space,
        documentFolders: updatedFolders,
        shelfEvents: updatedEvents
      };
    });
  };

  const removeDocumentFolder = (spaceId: string, folderId: string) => {
    // Soft delete: move to recycle bin
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      documentFolders: (space.documentFolders || []).map(f => f.id === folderId ? { ...f, deletedAt: new Date().toISOString() } : f)
    }));
  };

  const restoreDocumentFolder = (spaceId: string, folderId: string) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      documentFolders: (space.documentFolders || []).map(f => {
        if (f.id !== folderId) return f;
        const copy = { ...f };
        delete copy.deletedAt;
        return copy;
      })
    }));
  };

  const permanentlyDeleteDocumentFolder = (spaceId: string, folderId: string) => {
    const baseSpace = spacesBaseRef.current.find(s => s.id === spaceId);
    const getSubfolderIdsFrom = (folders: DocumentFolder[], parentId: string): string[] => {
      const direct = folders.filter(f => f.parentId === parentId).map(f => f.id);
      let all = [...direct];
      direct.forEach(subId => {
        all = [...all, ...getSubfolderIdsFrom(folders, subId)];
      });
      return all;
    };
    const allDeletedIdsNow = [folderId, ...getSubfolderIdsFrom(baseSpace?.documentFolders || [], folderId)];
    const affectedDocs = getMergedDocsForSpace(spaceId)
      .filter(d => d.folderId && allDeletedIdsNow.includes(d.folderId))
      .map(d => ({ ...d, folderId: null }));

    if (affectedDocs.length > 0) {
      const byId = new Map(affectedDocs.map(d => [d.id, d]));
      setSubDocumentsBySpace(prev => ({
        ...prev,
        [spaceId]: (prev[spaceId] || []).map(d => byId.get(d.id) || d)
      }));
      enqueueSubcollectionWrite(spaceId, () => batchUpsertSpaceDocumentsSubcollection(spaceId, affectedDocs));
    }

    saveSpaceUpdate(spaceId, space => {
      const allDeletedFolderIds = [folderId, ...getSubfolderIdsFrom(space.documentFolders || [], folderId)];

      return {
        ...space,
        documentFolders: (space.documentFolders || []).filter(f => !allDeletedFolderIds.includes(f.id)),
        // Also update any unmigrated legacy root documents
        documents: (space.documents || []).map(d => d.folderId && allDeletedFolderIds.includes(d.folderId) ? { ...d, folderId: null } : d)
      };
    });
  };

  const moveDocumentFolder = (spaceId: string, folderId: string, targetShelfId: string, targetParentFolderId?: string | null) => {
    const baseSpace = spacesBaseRef.current.find(s => s.id === spaceId);
    const getSubfolderIdsFrom = (folders: DocumentFolder[], parentId: string): string[] => {
      const direct = folders.filter(f => f.parentId === parentId && !f.deletedAt).map(f => f.id);
      let all = [...direct];
      direct.forEach(subId => {
        all = [...all, ...getSubfolderIdsFrom(folders, subId)];
      });
      return all;
    };
    const allTargetIdsNow = [folderId, ...getSubfolderIdsFrom(baseSpace?.documentFolders || [], folderId)];
    const docsToMove = getMergedDocsForSpace(spaceId)
      .filter(d => d.folderId && allTargetIdsNow.includes(d.folderId))
      .map(d => ({ ...d, shelfId: targetShelfId }));

    if (docsToMove.length > 0) {
      const byId = new Map(docsToMove.map(d => [d.id, d]));
      setSubDocumentsBySpace(prev => ({
        ...prev,
        [spaceId]: (prev[spaceId] || []).map(d => byId.get(d.id) || d)
      }));
      enqueueSubcollectionWrite(spaceId, () => batchUpsertSpaceDocumentsSubcollection(spaceId, docsToMove));
    }

    saveSpaceUpdate(spaceId, space => {
      const allTargetFolderIds = [folderId, ...getSubfolderIdsFrom(space.documentFolders || [], folderId)];

      // 1. Update folders: target folder gets new shelfId + new parentId; descendant folders get new shelfId
      const updatedFolders = (space.documentFolders || []).map(f => {
        if (f.id === folderId) {
          return {
            ...f,
            shelfId: targetShelfId,
            parentId: targetParentFolderId !== undefined ? targetParentFolderId : null
          };
        }
        if (allTargetFolderIds.includes(f.id)) {
          return {
            ...f,
            shelfId: targetShelfId
          };
        }
        return f;
      });

      // 2. Also update any unmigrated legacy root documents
      const updatedDocs = (space.documents || []).map(d => {
        if (d.folderId && allTargetFolderIds.includes(d.folderId)) {
          return {
            ...d,
            shelfId: targetShelfId
          };
        }
        return d;
      });

      // 3. Update any shelfEvent linked to the moving folder or its descendant subfolders
      const allMovedFolders = (space.documentFolders || []).filter(f => allTargetFolderIds.includes(f.id));
      const stationIdsToMove = allMovedFolders.map(f => f.stationId).filter(Boolean) as string[];

      const updatedShelfEvents = stationIdsToMove.length > 0 
        ? (space.shelfEvents || []).map(e => stationIdsToMove.includes(e.id) ? { ...e, shelfId: targetShelfId } : e)
        : space.shelfEvents;

      return {
        ...space,
        documentFolders: updatedFolders,
        documents: updatedDocs,
        shelfEvents: updatedShelfEvents
      };
    });
  };

  /**
   * Recursively exports (copies or moves) an entire folder tree and all its documents
   * from a source space to a target space (Single Source of Truth across Spaces).
   */
  const exportDocumentFolderToSpace = async (
    sourceSpaceId: string,
    folderId: string,
    targetSpaceId: string,
    targetShelfId?: string | null,
    targetParentFolderId?: string | null,
    actionType: 'copy' | 'move' = 'copy'
  ): Promise<void> => {
    const sourceSpace = spaces.find(s => s.id === sourceSpaceId);
    const targetSpace = spaces.find(s => s.id === targetSpaceId);
    if (!sourceSpace || !targetSpace) {
      throw new Error('מרחב מקור או יעד אינו קיים');
    }

    const sourceFolders = sourceSpace.documentFolders || [];
    const rootFolder = sourceFolders.find(f => f.id === folderId);
    if (!rootFolder) {
      throw new Error('תיקיית המקור לא נמצאה');
    }

    // Determine target shelf in destination space
    const targetShelves = targetSpace.shelves || [];
    let effectiveTargetShelfId = targetShelfId;
    if (!effectiveTargetShelfId || effectiveTargetShelfId === '') {
      effectiveTargetShelfId = targetShelves.length > 0 ? targetShelves[0].id : 'general';
    }

    // 1. Gather all descendant subfolder objects recursively
    const getDescendants = (parentId: string): DocumentFolder[] => {
      const children = sourceFolders.filter(f => f.parentId === parentId && !f.deletedAt);
      let res = [...children];
      children.forEach(c => {
        res = [...res, ...getDescendants(c.id)];
      });
      return res;
    };
    const allSourceFolderList = [rootFolder, ...getDescendants(folderId)];
    const allSourceFolderIds = allSourceFolderList.map(f => f.id);

    // 2. Map old folder IDs to new folder IDs in target space
    const idMap: Record<string, string> = {};
    const newTargetFolders: DocumentFolder[] = [];

    allSourceFolderList.forEach((sf, idx) => {
      const newFId = `folder_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 7)}`;
      idMap[sf.id] = newFId;
    });

    allSourceFolderList.forEach(sf => {
      const isRoot = sf.id === folderId;
      const mappedParentId = isRoot
        ? (targetParentFolderId !== undefined ? targetParentFolderId : null)
        : (sf.parentId && idMap[sf.parentId] ? idMap[sf.parentId] : null);

      newTargetFolders.push({
        id: idMap[sf.id],
        name: sf.name,
        shelfId: effectiveTargetShelfId!,
        parentId: mappedParentId,
        stationId: sf.stationId || null,
        allowedPartners: [],
        createdAt: new Date().toISOString(),
      });
    });

    // 3. Gather and clone all documents belonging to these folders (subcollection + legacy dual-read!)
    const allSourceMergedDocs =
      subDocumentsBySpaceRef.current[sourceSpaceId] !== undefined
        ? getMergedDocsForSpace(sourceSpaceId)
        : mergeDocumentsDualRead(
            await fetchSpaceDocumentsSubcollectionOnce(sourceSpaceId),
            sourceSpace.documents
          );
    const sourceDocs = allSourceMergedDocs.filter(
      d => !d.deletedAt && d.folderId && allSourceFolderIds.includes(d.folderId)
    );
    const newTargetDocs: SpaceDocument[] = sourceDocs.map((doc, dIdx) => ({
      ...doc,
      id: `doc_${Date.now()}_${dIdx}_${Math.random().toString(36).substring(2, 7)}`,
      shelfId: effectiveTargetShelfId!,
      folderId: idMap[doc.folderId!] || null,
      allowedPartners: [],
      createdAt: new Date().toISOString(),
    }));

    // 4. Save folders to target root + cloned docs directly into target's `documents` subcollection!
    if (newTargetDocs.length > 0) {
      await batchUpsertSpaceDocumentsSubcollection(targetSpaceId, newTargetDocs);
      setSubDocumentsBySpace(prev => ({
        ...prev,
        [targetSpaceId]: [...newTargetDocs, ...(prev[targetSpaceId] || [])]
      }));
    }
    saveSpaceUpdate(targetSpaceId, sp => ({
      ...sp,
      documentFolders: [...(sp.documentFolders || []), ...newTargetFolders],
      docCount: (sp.docCount || 0) + newTargetDocs.length
    }));

    // 5. If action is 'move', delete the original folders & documents from source space
    if (actionType === 'move') {
      const movedDocIds = sourceDocs.map(d => d.id);
      if (movedDocIds.length > 0) {
        if (!deletedSubDocIdsRef.current[sourceSpaceId]) deletedSubDocIdsRef.current[sourceSpaceId] = new Set();
        movedDocIds.forEach(id => deletedSubDocIdsRef.current[sourceSpaceId].add(id));
        setSubDocumentsBySpace(prev => ({
          ...prev,
          [sourceSpaceId]: (prev[sourceSpaceId] || []).filter(d => !movedDocIds.includes(d.id))
        }));
        await batchDeleteSpaceDocumentsSubcollection(sourceSpaceId, movedDocIds);
      }
      saveSpaceUpdate(sourceSpaceId, sp => ({
        ...sp,
        documentFolders: (sp.documentFolders || []).filter(f => !allSourceFolderIds.includes(f.id)),
        documents: (sp.documents || []).filter(d => !d.folderId || !allSourceFolderIds.includes(d.folderId))
      }));
    }
  };

  const exportShelfToSpace = async (
    sourceSpaceId: string,
    shelfId: string,
    targetSpaceId: string,
    actionType: 'copy' | 'move' = 'copy'
  ): Promise<void> => {
    const sourceSpace = spaces.find(s => s.id === sourceSpaceId);
    const targetSpace = spaces.find(s => s.id === targetSpaceId);
    if (!sourceSpace || !targetSpace) {
      throw new Error('מרחב מקור או יעד אינו קיים');
    }

    const sourceShelf = (sourceSpace.shelves || []).find(s => s.id === shelfId);
    if (!sourceShelf) {
      throw new Error('נושא המקור (המדף) לא נמצא');
    }

    const newTargetShelfId = `shelf-${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const newTargetShelf: DocumentShelf = {
      ...sourceShelf,
      id: newTargetShelfId,
      allowedPartners: [],
      createdAt: new Date().toISOString(),
    };

    // Gather all folders belonging to this shelf
    const sourceFolders = (sourceSpace.documentFolders || []).filter(
      f => !f.deletedAt && f.shelfId === shelfId
    );
    const folderIdMap: Record<string, string> = {};
    sourceFolders.forEach((sf, idx) => {
      folderIdMap[sf.id] = `folder_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 7)}`;
    });

    const newTargetFolders: DocumentFolder[] = sourceFolders.map(sf => ({
      id: folderIdMap[sf.id],
      name: sf.name,
      shelfId: newTargetShelfId,
      parentId: sf.parentId && folderIdMap[sf.parentId] ? folderIdMap[sf.parentId] : null,
      stationId: sf.stationId || null,
      allowedPartners: [],
      createdAt: new Date().toISOString(),
    }));

    // Gather all documents belonging to this shelf (subcollection + legacy dual-read!)
    const allSourceMergedDocs =
      subDocumentsBySpaceRef.current[sourceSpaceId] !== undefined
        ? getMergedDocsForSpace(sourceSpaceId)
        : mergeDocumentsDualRead(
            await fetchSpaceDocumentsSubcollectionOnce(sourceSpaceId),
            sourceSpace.documents
          );
    const sourceDocs = allSourceMergedDocs.filter(
      d => !d.deletedAt && d.shelfId === shelfId
    );
    const newTargetDocs: SpaceDocument[] = sourceDocs.map((doc, dIdx) => ({
      ...doc,
      id: `doc_${Date.now()}_${dIdx}_${Math.random().toString(36).substring(2, 7)}`,
      shelfId: newTargetShelfId,
      folderId: doc.folderId && folderIdMap[doc.folderId] ? folderIdMap[doc.folderId] : null,
      allowedPartners: [],
      createdAt: new Date().toISOString(),
    }));

    // Save cloned docs directly into target's `documents` subcollection + shelf metadata to root
    if (newTargetDocs.length > 0) {
      await batchUpsertSpaceDocumentsSubcollection(targetSpaceId, newTargetDocs);
      setSubDocumentsBySpace(prev => ({
        ...prev,
        [targetSpaceId]: [...newTargetDocs, ...(prev[targetSpaceId] || [])]
      }));
    }
    saveSpaceUpdate(targetSpaceId, sp => ({
      ...sp,
      shelves: [...(sp.shelves || []), newTargetShelf],
      documentFolders: [...(sp.documentFolders || []), ...newTargetFolders],
      docCount: (sp.docCount || 0) + newTargetDocs.length
    }));

    // If 'move', remove from source space (subcollection + legacy root)
    if (actionType === 'move') {
      const sourceFolderIds = sourceFolders.map(f => f.id);
      const movedDocIds = sourceDocs.map(d => d.id);
      if (movedDocIds.length > 0) {
        if (!deletedSubDocIdsRef.current[sourceSpaceId]) deletedSubDocIdsRef.current[sourceSpaceId] = new Set();
        movedDocIds.forEach(id => deletedSubDocIdsRef.current[sourceSpaceId].add(id));
        setSubDocumentsBySpace(prev => ({
          ...prev,
          [sourceSpaceId]: (prev[sourceSpaceId] || []).filter(d => !movedDocIds.includes(d.id))
        }));
        await batchDeleteSpaceDocumentsSubcollection(sourceSpaceId, movedDocIds);
      }
      saveSpaceUpdate(sourceSpaceId, sp => ({
        ...sp,
        shelves: (sp.shelves || []).filter(s => s.id !== shelfId),
        documentFolders: (sp.documentFolders || []).filter(f => f.shelfId !== shelfId && !sourceFolderIds.includes(f.id)),
        documents: (sp.documents || []).filter(d => d.shelfId !== shelfId)
      }));
    }
  };

  const addShelf = (spaceId: string, shelf: Omit<DocumentShelf, 'id' | 'createdAt'>) => {
    const shelfId = `shelf-${Date.now()}`;
    const cleanAllowed = Array.isArray(shelf.allowedPartners) ? shelf.allowedPartners : [];
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      shelves: [...(space.shelves || []), { ...shelf, allowedPartners: cleanAllowed, id: shelfId, createdAt: new Date().toISOString() }]
    }));
    return shelfId;
  };

  const updateShelf = (spaceId: string, shelfId: string, updates: Partial<DocumentShelf>) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      shelves: (space.shelves || []).map(s => s.id === shelfId ? { ...s, ...updates } : s)
    }));
  };

  const removeShelf = (spaceId: string, shelfId: string) => {
    // Soft delete: move to recycle bin
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      shelves: (space.shelves || []).map(s => s.id === shelfId ? { ...s, deletedAt: new Date().toISOString() } : s)
    }));
  };

  const restoreShelf = (spaceId: string, shelfId: string) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      shelves: (space.shelves || []).map(s => {
        if (s.id !== shelfId) return s;
        const copy = { ...s };
        delete copy.deletedAt;
        return copy;
      })
    }));
  };

  const permanentlyDeleteShelf = (spaceId: string, shelfId: string) => {
    const shelfDocIds = getMergedDocsForSpace(spaceId)
      .filter(d => d.shelfId === shelfId)
      .map(d => d.id);
    if (shelfDocIds.length > 0) {
      if (!deletedSubDocIdsRef.current[spaceId]) deletedSubDocIdsRef.current[spaceId] = new Set();
      shelfDocIds.forEach(id => deletedSubDocIdsRef.current[spaceId].add(id));
      setSubDocumentsBySpace(prev => ({
        ...prev,
        [spaceId]: (prev[spaceId] || []).filter(d => d.shelfId !== shelfId)
      }));
      enqueueSubcollectionWrite(spaceId, () => batchDeleteSpaceDocumentsSubcollection(spaceId, shelfDocIds));
    }

    saveSpaceUpdate(spaceId, space => ({
      ...space,
      shelves: (space.shelves || []).filter(s => s.id !== shelfId),
      // Also delete any unmigrated legacy documents that belonged to this shelf
      documents: (space.documents || []).filter(d => d.shelfId !== shelfId)
    }));
  };

  const addShelfEvent = (spaceId: string, event: Omit<ShelfEvent, 'id' | 'createdAt' | 'createdBy' | 'comments'>) => {
    const newEvent: ShelfEvent = {
      ...event,
      id: Math.random().toString(36).substring(2, 9),
      createdAt: new Date().toISOString(),
      createdBy: user?.id || '',
      comments: []
    };
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      shelfEvents: [...(space.shelfEvents || []), newEvent]
    }));

    // Trigger push notification to other members about the new station
    try {
      const space = spacesBase.find(s => s.id === spaceId);
      if (space && space.members) {
        const creatorName = user?.realName || user?.nickname || 'שותף';
        const otherUserIds = space.members.filter(m => m.userId !== user?.id).map(m => m.userId);
        if (otherUserIds.length > 0) {
          const isFuture = newEvent.eventDate && newEvent.eventDate > new Date().toISOString().split('T')[0];
          const notifBody = isFuture
            ? `🔮 ${creatorName} קבע/ה אירוע עתידי לתאריך ${new Date(newEvent.eventDate).toLocaleDateString('he-IL')}: "${newEvent.title}"`
            : `📍 ${creatorName} הוסיף תחנה חדשה: "${newEvent.title}"`;
          triggerPushNotification(
            otherUserIds,
            space.title,
            notifBody,
            { url: `/space/${spaceId}` }
          );
        }
      }
    } catch (e) {
      console.warn('Failed to send push notification for new station', e);
    }
  };

  const updateShelfEvent = (spaceId: string, eventId: string, updates: Partial<ShelfEvent>) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      shelfEvents: (space.shelfEvents || []).map(e => e.id === eventId ? { ...e, ...updates } : e)
    }));
  };

  const removeShelfEvent = (spaceId: string, eventId: string) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      shelfEvents: (space.shelfEvents || []).filter(e => e.id !== eventId)
    }));
  };

  const addShelfEventComment = (spaceId: string, eventId: string, text: string) => {
    saveSpaceUpdate(spaceId, space => {
      let eventTitle = '';
      const newSpace = {
        ...space,
        shelfEvents: (space.shelfEvents || []).map(e => {
          if (e.id === eventId) {
            eventTitle = e.title;
            const newComment: ShelfEventComment = {
              id: Math.random().toString(36).substring(2, 9),
              userId: user?.id || '',
              text,
              createdAt: new Date().toISOString()
            };
            return { ...e, comments: [...(e.comments || []), newComment] };
          }
          return e;
        })
      };

      setTimeout(() => {
        const senderName = user?.realName || user?.nickname || 'שותף';
        const allIds = [space.creatorId, ...(space.members || []).map((m: any) => m.userId)];
        // Add anyone else who commented on this event (useful if guests don't have user.id)
        const event = space.shelfEvents?.find(e => e.id === eventId);
        if (event?.comments) {
           event.comments.forEach(c => allIds.push(c.userId));
        }
        
        const otherUserIds = Array.from(new Set(allIds)).filter(id => id && id !== user?.id);
        
        if (otherUserIds.length > 0) {
          const inboxItems = otherUserIds.map(uid => ({
            userId: uid,
            type: 'timeline_comment' as any,
            title: 'תגובה חדשה במסמכים',
            message: `${senderName} הגיב על "${eventTitle}": ${text}`,
            isRead: false,
            actionUrl: `/space/${spaceId}?tab=documents`
          }));
          
        }
      }, 0);

      return newSpace;
    });
  };

  const removeShelfEventComment = (spaceId: string, eventId: string, commentId: string) => {
    saveSpaceUpdate(spaceId, space => ({
      ...space,
      shelfEvents: (space.shelfEvents || []).map(e => {
        if (e.id === eventId) {
          return { ...e, comments: (e.comments || []).filter(c => c.id !== commentId) };
        }
        return e;
      })
    }));
  };

  const addMediaItem = (spaceId: string, item: Omit<MediaItem, 'id' | 'timestamp' | 'likes'>) => {
    const newItem: MediaItem = { 
      ...item, 
      id: Math.random().toString(36).substr(2, 9), 
      timestamp: new Date().toISOString(), 
      likes: 0 
    };
    
    // Optimistic UI update
    setMediaItemsBySpace(prev => ({
      ...prev,
      [spaceId]: [...(prev[spaceId] || []), newItem]
    }));

    // Save to Firestore subcollection
    setDoc(doc(db, 'spaces', spaceId, 'mediaItems', newItem.id), newItem).catch(console.error);
    
      // Trigger push notification if it's a message or photo
      if (item.type === 'message' || item.type === 'photo') {
        const space = spacesBase.find(s => s.id === spaceId);
        if (space && space.members) {
          const senderName = user?.nickname || user?.realName || 'שותף';
          const title = space.title;
          const body = item.type === 'message' ? `${senderName}: ${item.url}` : `${senderName} שיתף תמונה חדשה`; // url holds the message text for type='message'
          const otherUserIds = space.members.filter(m => m.userId !== user?.id).map(m => m.userId);
          triggerPushNotification(otherUserIds, title, body, { url: `/space/${spaceId}` });
        }
      }
  };

  const updateMediaItem = (spaceId: string, mediaId: string, updates: Partial<MediaItem>) => {
    // Optimistic update
    setMediaItemsBySpace(prev => ({
      ...prev,
      [spaceId]: (prev[spaceId] || []).map(item => item.id === mediaId ? { ...item, ...updates } : item)
    }));

    // Update Firestore subcollection
    updateDoc(doc(db, 'spaces', spaceId, 'mediaItems', mediaId), updates).catch(console.error);
  };

  const removeMediaItem = (spaceId: string, mediaId: string) => {
    const item = mediaItemsBySpace[spaceId]?.find(m => m.id === mediaId);
    if (item?.url) {
      import('../../lib/firebase').then(({ deleteImageFromStorage }) => {
        deleteImageFromStorage(item.url);
      }).catch(console.error);
    }
    setMediaItemsBySpace(prev => ({
      ...prev,
      [spaceId]: (prev[spaceId] || []).filter(item => item.id !== mediaId)
    }));

    deleteDoc(doc(db, 'spaces', spaceId, 'mediaItems', mediaId)).catch(console.error);
  };

  const likeMediaItem = (spaceId: string, mediaId: string) => {
    const spaceItems = mediaItemsBySpace[spaceId] || [];
    const itemToLike = spaceItems.find(i => i.id === mediaId);
    if (!itemToLike) return;

    const newLikes = (itemToLike.likes || 0) + 1;
    
    setMediaItemsBySpace(prev => ({
      ...prev,
      [spaceId]: prev[spaceId].map(item => item.id === mediaId ? { ...item, likes: newLikes } : item)
    }));

    updateDoc(doc(db, 'spaces', spaceId, 'mediaItems', mediaId), { likes: newLikes }).catch(console.error);
  };

  const addComment = (spaceId: string, mediaId: string, comment: Omit<Comment, 'id' | 'timestamp'>) => {
    const spaceItems = mediaItemsBySpace[spaceId] || [];
    const targetItem = spaceItems.find(i => i.id === mediaId);
    if (!targetItem) return;

    const newComment: Comment = { 
      ...comment, 
      id: Math.random().toString(36).substr(2, 9), 
      timestamp: new Date().toISOString() 
    };
    
    const updatedComments = [...(targetItem.comments || []), newComment];

    setMediaItemsBySpace(prev => ({
      ...prev,
      [spaceId]: prev[spaceId].map(item => {
        if (item.id === mediaId) {
          return { ...item, comments: updatedComments };
        }
        return item;
      })
    }));

    updateDoc(doc(db, 'spaces', spaceId, 'mediaItems', mediaId), { comments: updatedComments }).catch(console.error);
  };

  const deleteComment = (spaceId: string, mediaId: string, commentId: string) => {
    const spaceItems = mediaItemsBySpace[spaceId] || [];
    const targetItem = spaceItems.find(i => i.id === mediaId);
    if (!targetItem) return;

    const updatedComments = (targetItem.comments || []).filter(c => c.id !== commentId);

    setMediaItemsBySpace(prev => ({
      ...prev,
      [spaceId]: prev[spaceId].map(item => {
        if (item.id === mediaId) return { ...item, comments: updatedComments };
        return item;
      })
    }));

    updateDoc(doc(db, 'spaces', spaceId, 'mediaItems', mediaId), { comments: updatedComments }).catch(console.error);
  };

  const moveMediaItem = (spaceId: string, mediaId: string, newPageNumber: number, newSlotIndex: number) => {
    setMediaItemsBySpace(prev => ({
      ...prev,
      [spaceId]: (prev[spaceId] || []).map(media => {
        if (media.id !== mediaId) return media;
        return { ...media, pageNumber: newPageNumber, slotIndex: newSlotIndex }; 
      })
    }));

    updateDoc(doc(db, 'spaces', spaceId, 'mediaItems', mediaId), { 
      pageNumber: newPageNumber, 
      slotIndex: newSlotIndex 
    }).catch(console.error);
  };

  return (
    <SpacesContext.Provider value={{ spaces, getRoleForSpace, getTokenForSpace, addSpace, deleteSpace, permanentlyDeleteSpace, restoreSpace, updateSpaceTitle, updateSpaceDate, updateSpaceCover, updateSpaceLogo, updateSpaceIcon, toggleFeature, updateSpaceSettings, updateFileShareItems, updateInvoice, attachFileToInvoice, addInvoice, approveAndRouteInvoice, addInboxItems, updateInboxItem, removeInboxItem, addMediaItem, updateMediaItem, removeMediaItem, addDocument, waitForSpaceWrites, addDocumentAndLinkToEvent, updateDocument, mergeDocuments, removeDocument, restoreDocument, permanentlyDeleteDocument, addDocumentFolder, updateDocumentFolder, removeDocumentFolder, restoreDocumentFolder, permanentlyDeleteDocumentFolder, moveDocumentFolder, exportDocumentFolderToSpace, exportShelfToSpace, addShelf, updateShelf, removeShelf, restoreShelf, permanentlyDeleteShelf, addShelfEvent, updateShelfEvent, removeShelfEvent, addShelfEventComment, removeShelfEventComment, likeMediaItem, joinSpace, finalizeGuestJoin, declinePendingInvite, createPendingInvite, migrateGuestToRealUser,
      requestGroupJoin,
      approveGroupMember,
      rejectGroupMember,
      approveAllGroupMembers,
      updateMemberPermissions,
      sendConversationMessage,
        markConversationRead,
      
      approveExtension,
      setExtensionMessage, updateSharesBulk,
    approveShareChange,
    rejectShareChange,
        updateMemberStatus, updateMemberRole,
        
      addComment,
      deleteComment,
      removeMember,
      reactivateMember,
      autoBalanceShares,
      devResetSpace,
      addAuditLog,
      updateAlbumSettings,
      updateAtmospherePhoto,
      moveMediaItem,
      togglePendingInviteRetroactive,
      updatePendingInviteShare,
      toggleMemberRetroactive,
      requestInvoiceDeletion,
      respondToInvoiceDeletionRequest,
      globalAnnouncement,
      updateGlobalAnnouncement,
      isLoaded,
        personalInbox,
        setPersonalInbox,
        fetchPersonalInbox,
        addToPersonalInbox,
        removeFromPersonalInbox,
        updatePersonalInboxItem
      }}>
      {children}
    </SpacesContext.Provider>
  );
}

export function useSpaces() {
  const context = useContext(SpacesContext);
  if (context === undefined) {
    throw new Error('useSpaces must be used within a SpacesProvider');
  }
  return context;
}






