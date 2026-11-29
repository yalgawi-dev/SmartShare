'use client';

export interface ActiveUploadItem {
  id: string;
  fileName: string;
  percent: number;
  bytesTransferred: number;
  totalBytes: number;
  status: 'uploading' | 'done' | 'error';
  startedAt: number;
}

type UploadListener = (items: ActiveUploadItem[]) => void;

const activeUploads = new Map<string, ActiveUploadItem>();
const listeners = new Set<UploadListener>();
let seq = 0;

function emit() {
  const snapshot = Array.from(activeUploads.values()).sort((a, b) => a.startedAt - b.startedAt);
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeGlobalUploads(listener: UploadListener): () => void {
  listeners.add(listener);
  listener(Array.from(activeUploads.values()));
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Derive a clean human-readable filename from a Storage path when no explicit displayName was passed.
 */
function inferDisplayNameFromPath(path: string): string {
  const clean = (path || '').split('/').pop() || 'קובץ';
  const extMatch = clean.match(/\.([a-z0-9]{2,5})$/i);
  const ext = extMatch ? extMatch[1].toUpperCase() : '';
  if (path.includes('documents/') || path.includes('vault/')) return ext ? `מסמך (${ext})` : 'מסמך';
  if (path.includes('fileshare/')) return ext ? `קובץ שיתוף (${ext})` : 'קובץ שיתוף';
  if (path.includes('invoices/') || path.includes('receipts/')) return 'חשבונית / קבלה';
  if (path.includes('gallery/') || path.includes('media/')) return 'תמונה / מדיה';
  if (path.includes('chat/')) return 'קובץ בצ׳אט';
  if (path.includes('logos/') || path.includes('avatars/')) return 'תמונת פרופיל / לוגו';
  return ext ? `קובץ (${ext})` : 'קובץ';
}

export function startGlobalUpload(path: string, totalBytes: number, displayName?: string): string {
  // Skip tiny internal background thumbnails so the dock stays calm and focused on real user files
  const isInternalThumb = /\/thumb_/i.test(path) && totalBytes > 0 && totalBytes < 180 * 1024;
  if (isInternalThumb) return '';

  const id = `upl_${Date.now()}_${++seq}`;
  const cleanName = (displayName || '').trim() || inferDisplayNameFromPath(path);
  activeUploads.set(id, {
    id,
    fileName: cleanName,
    percent: 0,
    bytesTransferred: 0,
    totalBytes: Math.max(0, totalBytes || 0),
    status: 'uploading',
    startedAt: Date.now(),
  });
  emit();
  return id;
}

export function updateGlobalUpload(
  id: string,
  bytesTransferred: number,
  totalBytes: number
): void {
  if (!id) return;
  const item = activeUploads.get(id);
  if (!item) return;
  const safeTotal = Math.max(totalBytes || item.totalBytes || 1, 1);
  // Cap at 99% until Firebase Storage confirms final completion & downloadURL (Rule 9 & Rule 21)
  const rawPct = Math.round((bytesTransferred / safeTotal) * 100);
  const percent = Math.min(99, Math.max(0, rawPct));
  activeUploads.set(id, {
    ...item,
    bytesTransferred,
    totalBytes: safeTotal,
    percent,
  });
  emit();
}

export function finishGlobalUpload(id: string): void {
  if (!id) return;
  const item = activeUploads.get(id);
  if (!item) return;
  activeUploads.set(id, {
    ...item,
    percent: 100,
    bytesTransferred: item.totalBytes || item.bytesTransferred,
    status: 'done',
  });
  emit();
  setTimeout(() => {
    activeUploads.delete(id);
    emit();
  }, 1600);
}

export function failGlobalUpload(id: string): void {
  if (!id) return;
  const item = activeUploads.get(id);
  if (!item) return;
  activeUploads.set(id, {
    ...item,
    status: 'error',
  });
  emit();
  setTimeout(() => {
    activeUploads.delete(id);
    emit();
  }, 3200);
}
