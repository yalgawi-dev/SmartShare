'use client';

import { uploadBlobToStorage } from '@/lib/firebase';
import { recordVideoCompressionTelemetry } from '@/services/cloudQuotaTelemetry';

export const VIDEO_COMPRESSOR_URL =
  process.env.NEXT_PUBLIC_VIDEO_COMPRESSOR_URL ||
  'https://us-central1-myspace-da215.cloudfunctions.net/compressVideo';

export const MAX_RAW_VIDEO_BYTES = 250 * 1024 * 1024; // 250MB raw cap (compresses down to ~20-40MB)

export interface CompressedVideoResult {
  url: string;
  thumbnailUrl?: string;
  originalBytes: number;
  compressedBytes: number;
  savingsPercent: number;
  usedCompression: boolean;
}

export function isVideoFile(
  fileOrName?: File | Blob | string | null,
  mimeType?: string
): boolean {
  if (mimeType && mimeType.toLowerCase().startsWith('video/')) return true;
  if (!fileOrName) return false;

  if (typeof fileOrName !== 'string') {
    if (fileOrName.type && fileOrName.type.toLowerCase().startsWith('video/')) return true;
    const name = 'name' in fileOrName && typeof fileOrName.name === 'string' ? fileOrName.name : '';
    return /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i.test(name);
  }

  const lower = fileOrName.toLowerCase().split('?')[0];
  if (lower.startsWith('data:video/')) return true;
  return /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i.test(lower);
}

function getSafeVideoExt(file: Blob | File, fallbackName?: string): string {
  const name =
    fallbackName || ('name' in file && typeof file.name === 'string' ? file.name : '');
  const extMatch = name.toLowerCase().match(/\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/);
  if (extMatch) return extMatch[1];
  const type = (file.type || '').toLowerCase();
  if (type.includes('quicktime')) return 'mov';
  if (type.includes('webm')) return 'webm';
  return 'mp4';
}

/**
 * Single Source of Truth (Rule 4 DRY, Rule 21 Zero Base64) for video upload & Firebase Cloud FFmpeg compression.
 *
 * 1. Streams the native binary File/Blob directly to `videos/raw/...` with real-time resumable progress.
 * 2. Calls the Firebase Cloud Function `compressVideo` (H.264 CRF 24, max 1280px, +faststart) which:
 *    - shrinks the video by ~70%-85% with imperceptible quality loss on mobile/desktop,
 *    - extracts a lightweight JPEG thumbnail for instant gallery/vault previews,
 *    - deletes the heavy raw file from Storage immediately.
 * 3. Falls back safely to the uploaded raw URL if the cloud transcoder is temporarily unreachable.
 */
export async function uploadAndCompressVideo(
  file: Blob | File,
  options: {
    targetFolder: 'spaces/gallery' | 'spaces/media' | 'fileshare' | 'vault';
    spaceId?: string;
    fileName?: string;
    onStage?: (stage: string) => void;
    onProgress?: (percent: number) => void;
  }
): Promise<CompressedVideoResult> {
  if (file.size > MAX_RAW_VIDEO_BYTES) {
    throw new Error('הסרטון גדול מ-250MB. אנא בחר סרטון קצר יותר.');
  }

  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const ext = getSafeVideoExt(file, options.fileName);
  const rawPath = `videos/raw/${stamp}.${ext}`;

  const folderPrefix = options.spaceId
    ? `${options.targetFolder}/${options.spaceId}`
    : options.targetFolder;
  const targetPath = `${folderPrefix}/${stamp}.mp4`;
  const thumbPath = `${folderPrefix}/thumb_${stamp}.jpg`;

  const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
  options.onStage?.(`☁️ מעלה סרטון לענן (${sizeMb} MB)...`);
  options.onProgress?.(0);

  const rawUrl = await uploadBlobToStorage(
    file,
    rawPath,
    (pct) => {
      // Reserve 0%-80% for raw upload, 80%-100% for cloud FFmpeg compression
      options.onProgress?.(Math.min(80, Math.round(pct * 0.8)));
    },
    options.fileName || ('name' in file ? file.name : 'video.mp4')
  );

  options.onStage?.('🎬 דוחס סרטון בענן Firebase לחיסכון בנפח (איכות HD)...');
  options.onProgress?.(85);

  try {
    const compressStartedAt = Date.now();
    const response = await fetch(VIDEO_COMPRESSOR_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawPath,
        targetPath,
        thumbPath,
        maxDimension: 1280,
        crf: 24,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`compressVideo HTTP ${response.status}: ${errText}`);
    }

    const data = await response.json();
    options.onProgress?.(100);

    if (data?.compressedUrl) {
      const origBytes = Number(data.originalBytes) || file.size;
      const compBytes = Number(data.compressedBytes) || file.size;
      void recordVideoCompressionTelemetry({
        originalBytes: origBytes,
        compressedBytes: compBytes,
        durationMs: Date.now() - compressStartedAt,
      });
      const savedMb = (compBytes / (1024 * 1024)).toFixed(1);
      const pct = Number(data.savingsPercent) || 0;
      options.onStage?.(
        pct > 0
          ? `✅ הסרטון נדחס בהצלחה (${savedMb} MB — חיסכון של ${pct}%!)`
          : `✅ הסרטון מוכן (${savedMb} MB)`
      );
      return {
        url: data.compressedUrl,
        thumbnailUrl: data.thumbnailUrl,
        originalBytes: origBytes,
        compressedBytes: compBytes,
        savingsPercent: pct,
        usedCompression: true,
      };
    }
  } catch (err) {
    console.warn('[videoUploadService] Cloud compression fallback to raw video:', err);
  }

  options.onProgress?.(100);
  options.onStage?.('☁️ הסרטון הועלה לענן');
  return {
    url: rawUrl,
    originalBytes: file.size,
    compressedBytes: file.size,
    savingsPercent: 0,
    usedCompression: false,
  };
}
