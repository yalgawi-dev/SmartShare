'use client';

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { AuditRecord, SpaceDocument } from '../app/context/SpacesContext';

export const DEFAULT_DOCUMENTS_SUBCOLLECTION_LIMIT = 250;
export const DEFAULT_AUDIT_LOGS_SUBCOLLECTION_LIMIT = 80;

const BATCH_CHUNK_SIZE = 350;

/**
 * Strips undefined values recursively so Firestore setDoc/writeBatch never throws
 * on optional fields (e.g. `deletedAt?: string`).
 */
function sanitizeSubDoc(obj: any): any {
  if (obj === undefined) return null;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeSubDoc);
  const out: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    if (obj[key] !== undefined) {
      out[key] = sanitizeSubDoc(obj[key]);
    }
  }
  return out;
}

/**
 * Normalizes legacy document shape (Rule 20: open by default `allowedPartners: []`).
 */
export function normalizeSpaceDocument(raw: any, fallbackId?: string): SpaceDocument {
  const id = String(raw?.id || fallbackId || '');
  const clean: any = {
    ...raw,
    id,
    allowedPartners: Array.isArray(raw?.allowedPartners) ? raw.allowedPartners : [],
    createdAt: raw?.createdAt || new Date().toISOString(),
  };
  if (clean.deletedAt === null || clean.deletedAt === '') {
    delete clean.deletedAt;
  }
  return clean as SpaceDocument;
}

/**
 * Zero-Downtime Dual-Read Merger for Space Documents:
 * Merges `spaces/{spaceId}/documents` subcollection docs with any unmigrated legacy
 * `space.documents[]` root-array items.
 * - Subcollection ALWAYS wins on ID collision (latest source of truth).
 * - `deletedIds` prevents any flicker when permanently deleting a doc that hasn't finished stripping from legacy root.
 * - Sorted newest-first (`createdAt` desc).
 */
export function mergeDocumentsDualRead(
  subDocs: SpaceDocument[] | undefined,
  legacyDocs: SpaceDocument[] | undefined,
  deletedIds?: Set<string>
): SpaceDocument[] {
  const byId = new Map<string, SpaceDocument>();

  if (Array.isArray(legacyDocs)) {
    for (const d of legacyDocs) {
      if (!d?.id) continue;
      if (deletedIds?.has(d.id)) continue;
      byId.set(d.id, normalizeSpaceDocument(d));
    }
  }

  if (Array.isArray(subDocs)) {
    for (const d of subDocs) {
      if (!d?.id) continue;
      if (deletedIds?.has(d.id)) continue;
      byId.set(d.id, normalizeSpaceDocument(d));
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    const ta = a.createdAt || '';
    const tb = b.createdAt || '';
    return tb.localeCompare(ta);
  });
}

/**
 * Zero-Downtime Dual-Read Merger for Audit Logs:
 * Merges `spaces/{spaceId}/auditLogs` with any legacy `space.auditLogs[]` root items.
 * Sorted newest-first (`timestamp` desc).
 */
export function mergeAuditLogsDualRead(
  subLogs: AuditRecord[] | undefined,
  legacyLogs: AuditRecord[] | undefined
): AuditRecord[] {
  const byId = new Map<string, AuditRecord>();

  if (Array.isArray(legacyLogs)) {
    for (const log of legacyLogs) {
      if (!log?.id) continue;
      byId.set(log.id, log);
    }
  }

  if (Array.isArray(subLogs)) {
    for (const log of subLogs) {
      if (!log?.id) continue;
      byId.set(log.id, log);
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    const ta = a.timestamp || '';
    const tb = b.timestamp || '';
    return tb.localeCompare(ta);
  });
}

/**
 * Subscribes to `spaces/{spaceId}/documents` ordered newest-first with bounded limit.
 * MUST ONLY be called for the actively viewed space (never on Home `/` or `/calendar`!).
 */
export function subscribeSpaceDocumentsSubcollection(
  spaceId: string,
  onUpdate: (docs: SpaceDocument[]) => void,
  pageLimit = DEFAULT_DOCUMENTS_SUBCOLLECTION_LIMIT,
  onError?: (err: any) => void
): Unsubscribe {
  const colRef = collection(db, 'spaces', spaceId, 'documents');
  const q = query(colRef, orderBy('createdAt', 'desc'), limit(pageLimit));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => normalizeSpaceDocument(d.data(), d.id));
      onUpdate(items);
    },
    (err) => {
      console.warn('[spaceSubcollections] documents listener warning:', spaceId, err);
      onError?.(err);
    }
  );
}

/**
 * One-shot fetch of a space's subcollection documents (e.g. for cross-space exports or AI queries).
 */
export async function fetchSpaceDocumentsSubcollectionOnce(
  spaceId: string,
  pageLimit = DEFAULT_DOCUMENTS_SUBCOLLECTION_LIMIT
): Promise<SpaceDocument[]> {
  try {
    const colRef = collection(db, 'spaces', spaceId, 'documents');
    const q = query(colRef, orderBy('createdAt', 'desc'), limit(pageLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => normalizeSpaceDocument(d.data(), d.id));
  } catch (err) {
    console.warn('[spaceSubcollections] fetchOnce warning:', spaceId, err);
    return [];
  }
}

/**
 * Upserts a single SpaceDocument into `spaces/{spaceId}/documents/{doc.id}`.
 * Completely eliminates Firestore 1MB root-document bloat!
 */
export async function upsertSpaceDocumentSubcollection(
  spaceId: string,
  docItem: SpaceDocument
): Promise<void> {
  const ref = doc(db, 'spaces', spaceId, 'documents', docItem.id);
  const payload = sanitizeSubDoc(normalizeSpaceDocument(docItem));
  await setDoc(ref, payload, { merge: true });
}

/**
 * Patches a document in `spaces/{spaceId}/documents/{docId}`.
 * If `fullBaseDoc` is provided (e.g. promoting a legacy doc on edit), writes the complete merged doc
 * so the subcollection copy is immediately self-contained.
 */
export async function patchSpaceDocumentSubcollection(
  spaceId: string,
  docId: string,
  updates: Partial<SpaceDocument>,
  options?: { clearDeletedAt?: boolean; fullBaseDoc?: SpaceDocument }
): Promise<void> {
  const ref = doc(db, 'spaces', spaceId, 'documents', docId);
  const baseObj = options?.fullBaseDoc
    ? { ...normalizeSpaceDocument(options.fullBaseDoc), ...updates, id: docId }
    : { ...updates, id: docId };

  const payload = sanitizeSubDoc(baseObj);
  if (options?.clearDeletedAt) {
    delete payload.deletedAt;
    await setDoc(ref, { ...payload, deletedAt: deleteField() }, { merge: true });
    return;
  }
  await setDoc(ref, payload, { merge: true });
}

/**
 * Permanently deletes a single document from `spaces/{spaceId}/documents/{docId}`.
 */
export async function deleteSpaceDocumentSubcollection(
  spaceId: string,
  docId: string
): Promise<void> {
  const ref = doc(db, 'spaces', spaceId, 'documents', docId);
  await deleteDoc(ref);
}

/**
 * Batch-upserts multiple documents into `spaces/{spaceId}/documents` in safe <=350-op chunks.
 */
export async function batchUpsertSpaceDocumentsSubcollection(
  spaceId: string,
  docs: SpaceDocument[]
): Promise<void> {
  if (!docs || docs.length === 0) return;
  for (let i = 0; i < docs.length; i += BATCH_CHUNK_SIZE) {
    const chunk = docs.slice(i, i + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const d of chunk) {
      if (!d?.id) continue;
      const ref = doc(db, 'spaces', spaceId, 'documents', d.id);
      batch.set(ref, sanitizeSubDoc(normalizeSpaceDocument(d)), { merge: true });
    }
    await batch.commit();
  }
}

/**
 * Batch-deletes multiple documents from `spaces/{spaceId}/documents` in safe <=350-op chunks.
 */
export async function batchDeleteSpaceDocumentsSubcollection(
  spaceId: string,
  docIds: string[]
): Promise<void> {
  if (!docIds || docIds.length === 0) return;
  for (let i = 0; i < docIds.length; i += BATCH_CHUNK_SIZE) {
    const chunk = docIds.slice(i, i + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const id of chunk) {
      if (!id) continue;
      const ref = doc(db, 'spaces', spaceId, 'documents', id);
      batch.delete(ref);
    }
    await batch.commit();
  }
}

/**
 * Subscribes to `spaces/{spaceId}/auditLogs` ordered newest-first with bounded limit.
 */
export function subscribeSpaceAuditLogsSubcollection(
  spaceId: string,
  onUpdate: (logs: AuditRecord[]) => void,
  maxLogs = DEFAULT_AUDIT_LOGS_SUBCOLLECTION_LIMIT,
  onError?: (err: any) => void
): Unsubscribe {
  const colRef = collection(db, 'spaces', spaceId, 'auditLogs');
  const q = query(colRef, orderBy('timestamp', 'desc'), limit(maxLogs));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AuditRecord));
      onUpdate(items);
    },
    (err) => {
      console.warn('[spaceSubcollections] auditLogs listener warning:', spaceId, err);
      onError?.(err);
    }
  );
}

/**
 * Appends a single AuditRecord to `spaces/{spaceId}/auditLogs/{log.id}`.
 */
export async function appendSpaceAuditLogSubcollection(
  spaceId: string,
  log: AuditRecord
): Promise<void> {
  const safeId = log.id || `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const ref = doc(db, 'spaces', spaceId, 'auditLogs', safeId);
  await setDoc(ref, sanitizeSubDoc({ ...log, id: safeId }), { merge: true });
}

// Module-level guard so a space is migrated at most once per browser session
const inFlightOrDoneMigrations = new Set<string>();

/**
 * Zero-Downtime Automatic Root-Doc Shrinker (Idempotent Background Migration):
 * 1. Copies every legacy item from root `spaces/{spaceId}.documents[]` and `.auditLogs[]`
 *    into `spaces/{spaceId}/documents/{id}` and `spaces/{spaceId}/auditLogs/{id}` using
 *    deterministic IDs (`{ merge: true }`).
 * 2. ONLY AFTER every batch commits cleanly to Firestore, strips `documents: []` and `auditLogs: []`
 *    from the root `spaces/{spaceId}` doc and records `subcollectionsMigratedV1: true` + `docCount`.
 *
 * Guarantees ZERO data loss even if the browser closes mid-migration (Dual-Read keeps everything visible!).
 */
export async function migrateLegacySpaceSubcollections(
  spaceId: string,
  legacyDocs: SpaceDocument[],
  legacyLogs: AuditRecord[]
): Promise<boolean> {
  if (!spaceId) return false;
  if (inFlightOrDoneMigrations.has(spaceId)) return false;

  const validDocs = (legacyDocs || []).filter((d) => Boolean(d?.id));
  const validLogs = (legacyLogs || []).filter((l) => Boolean(l?.id));
  if (validDocs.length === 0 && validLogs.length === 0) return false;

  inFlightOrDoneMigrations.add(spaceId);
  try {
    // 1. Copy all legacy documents in safe <=350-op batches
    if (validDocs.length > 0) {
      await batchUpsertSpaceDocumentsSubcollection(spaceId, validDocs);
    }

    // 2. Copy all legacy audit logs in safe <=350-op batches
    if (validLogs.length > 0) {
      for (let i = 0; i < validLogs.length; i += BATCH_CHUNK_SIZE) {
        const chunk = validLogs.slice(i, i + BATCH_CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const l of chunk) {
          const ref = doc(db, 'spaces', spaceId, 'auditLogs', l.id);
          batch.set(ref, sanitizeSubDoc(l), { merge: true });
        }
        await batch.commit();
      }
    }

    // 3. ONLY AFTER subcollection commits succeed, shrink the root space doc!
    const activeDocCount = validDocs.filter((d) => !d.deletedAt).length;
    await updateDoc(doc(db, 'spaces', spaceId), {
      documents: [],
      auditLogs: [],
      subcollectionsMigratedV1: true,
      docCount: activeDocCount,
    });

    console.info(
      `[spaceSubcollections] Migrated space ${spaceId}: ${validDocs.length} docs, ${validLogs.length} auditLogs -> subcollections (root doc shrunk!)`
    );
    return true;
  } catch (err) {
    // Allow retry on next session if offline/transient error
    inFlightOrDoneMigrations.delete(spaceId);
    console.warn('[spaceSubcollections] Background migration deferred:', spaceId, err);
    return false;
  }
}
