/**
 * Shared document utilities for SmartShare
 * Follows Rule 2 & 4 (DRY Principle - Single Source of Truth)
 */

import { jsPDF } from 'jspdf';
import { getCachedPdfBytes, setCachedPdfBytes } from './imageOptimizer';

export interface ExportPdfOptions {
  format?: 'scroll' | 'pages';
  includeNumbers?: boolean;
}

/**
 * Loads an image from any source (WebP, PNG, remote Firebase URL, or DataURL)
 * and converts it to a standard, clean, 100% valid JPEG DataURL.
 * This solves the jsPDF WebP incompatibility where WebP URLs produce blank pages.
 */
async function loadAndConvertImageToJpeg(url: string): Promise<{ dataUrl: string; width: number; height: number }> {
  // If already a valid JPEG Data URL, parse dimensions and return directly
  if (url.startsWith('data:image/jpeg') || url.startsWith('data:image/jpg')) {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    return { dataUrl: url, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height };
  }

  // Fetch as Blob (with Edge proxy fallback) to prevent cross-origin CORS/tainting issues on Firebase Storage
  let blob: Blob | null = null;
  try {
    blob = await fetchBlobWithProxyFallback(url);
  } catch (err) {
    console.warn('Fetch blob for PDF image conversion failed, trying direct URL', err);
  }

  // 1. Hardware-accelerated decoding using Chromium/Blink native createImageBitmap if available
  if (blob && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      const w = bitmap.width;
      const h = bitmap.height;

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(bitmap, 0, 0, w, h);
        bitmap.close(); // Release GPU texture memory
        // High fidelity uncompressed JPEG (0.95) to preserve fine lines, text and drawings
        const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.95);
        return { dataUrl: jpegDataUrl, width: w, height: h };
      }
    } catch (bitmapErr) {
      console.warn('createImageBitmap failed, falling back to Image element', bitmapErr);
    }
  }

  // 2. Fallback via Image element and DataURL
  let safeSrc = url;
  if (blob) {
    safeSrc = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('Failed to load image for PDF conversion'));
    i.src = safeSrc;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context not available for PDF export');
  }

  // Solid white background to prevent black or transparent regions in PDF
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  // High fidelity uncompressed JPEG (0.95) to preserve fine lines, text and drawings
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.95);
  return { dataUrl: jpegDataUrl, width: w, height: h };
}

/**
 * Sanitizes a document title to create a safe, 100% compliant file name for Android & iOS sharing.
 * Crucial fix: Strips leading and trailing dots, prevents consecutive dots ('..' path traversal crash in Android FileProvider),
 * removes illegal characters, and ensures a single valid extension.
 */
export function getSafeShareFileName(rawTitle?: string, ext: 'pdf' | 'jpg' | 'webp' = 'pdf'): string {
  if (!rawTitle) return `document_${Date.now()}.${ext}`;
  // 1. Remove existing known extensions
  let base = rawTitle.replace(/\.(pdf|jpe?g|webp|png)$/i, '').trim();
  // 2. Strip ALL leading and trailing dots, spaces, underscores, dashes
  base = base.replace(/^[\s._-]+/, '').replace(/[\s._-]+$/, '');
  // 3. Replace any sequence of dots with an underscore (CRITICAL: prevents Android FileProvider '..' crash)
  base = base.replace(/\.+/g, '_');
  // 4. Replace invalid filesystem/URI characters
  base = base.replace(/[/\\?%*:|"<>#]/g, '_').trim();
  // 5. Clean up any trailing underscores or dashes
  base = base.replace(/[._-]+$/, '');
  // 6. Fallback if empty
  if (!base) base = `doc_${Date.now()}`;
  return `${base}.${ext}`;
}

const A4_PT_WIDTH = 595.28;
const A4_PT_HEIGHT = 841.89;

/**
 * Helper to slice an ultra-tall scroll image (receipt) into sequential A4 aspect-ratio slices.
 * This is the exact algorithm used by CamScanner / Adobe Scan to make tall receipts readable, printable,
 * and ensure Page 1 produces a crisp thumbnail in WhatsApp.
 */
async function sliceTallImageIntoA4Slices(imgData: { dataUrl: string; width: number; height: number }): Promise<Array<{ dataUrl: string; width: number; height: number }>> {
  const W = imgData.width;
  const H = imgData.height;
  const a4Ratio = A4_PT_HEIGHT / A4_PT_WIDTH; // ~1.4143
  const targetSliceH = Math.round(W * a4Ratio);

  // If not significantly taller than A4, keep as 1 slice
  if (H <= targetSliceH * 1.25) {
    return [imgData];
  }

  const numSlices = Math.ceil(H / targetSliceH);
  const slices: Array<{ dataUrl: string; width: number; height: number }> = [];

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = imgData.dataUrl;
  });

  for (let i = 0; i < numSlices; i++) {
    const currentY = i * targetSliceH;
    const currentSliceH = Math.min(targetSliceH, H - currentY);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = targetSliceH;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, targetSliceH);
    ctx.drawImage(img, 0, currentY, W, currentSliceH, 0, 0, W, currentSliceH);

    slices.push({
      dataUrl: canvas.toDataURL('image/jpeg', 0.95),
      width: W,
      height: targetSliceH
    });
  }

  return slices.length > 0 ? slices : [imgData];
}

/**
 * Single Source of Truth for converting images to a standard ISO 32000 A4 PDF Blob.
 * Conforms to Rule 2 & 4 (DRY) and Rule 5 (Root Cause Analysis - True PDF Standard).
 * Formats every page onto Standard A4 (595.28 x 841.89 pt) so mobile OSs and WhatsApp
 * can reliably rasterize page 0 into a crisp thumbnail without memory exhaustion.
 */
export async function convertImagesToPdfBlob(
  imageUrls: string[],
  options: ExportPdfOptions = { format: 'pages', includeNumbers: false }
): Promise<Blob> {
  if (!imageUrls || imageUrls.length === 0) {
    throw new Error('No images provided for PDF conversion');
  }

  const requestedFormat = options.format || 'pages';
  const includeNumbers = options.includeNumbers || false;

  // 1. Load and convert all images to guaranteed high-res JPEG DataURLs
  const rawLoadedImages = await Promise.all(
    imageUrls.map(url => loadAndConvertImageToJpeg(url))
  );

  // 2. Prepare pages
  if (requestedFormat === 'scroll' && rawLoadedImages.length > 1) {
    // True Continuous Scroll PDF: ONE single tall PDF page with all scanned pages stitched vertically (zero page breaks!)
    const scaledHeights = rawLoadedImages.map((item) =>
      Math.max(10, Math.round(A4_PT_WIDTH * (item.height / item.width)))
    );
    const totalScrollHeight = scaledHeights.reduce((sum, h) => sum + h, 0);
    const pdf = new jsPDF({
      orientation: 'p',
      unit: 'pt',
      format: [A4_PT_WIDTH, totalScrollHeight],
    });
    let cursorY = 0;
    for (let i = 0; i < rawLoadedImages.length; i++) {
      const item = rawLoadedImages[i];
      const h = scaledHeights[i];
      pdf.addImage(item.dataUrl, 'JPEG', 0, cursorY, A4_PT_WIDTH, h);
      if (includeNumbers) {
        const textCanvas = document.createElement('canvas');
        textCanvas.width = 300;
        textCanvas.height = 100;
        const ctx = textCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = 'rgba(0,0,0,0.7)';
          ctx.fillRect(0, 0, 300, 100);
          ctx.fillStyle = '#FFD700';
          ctx.font = 'bold 72px Arial';
          ctx.fillText('עמוד ' + (i + 1), 40, 72);
          const numImgUrl = textCanvas.toDataURL('image/png');
          pdf.addImage(numImgUrl, 'PNG', 15, cursorY + 15, 75, 25);
        }
      }
      cursorY += h;
    }
    return pdf.output('blob');
  }

  let pagesToRender: Array<{ dataUrl: string; width: number; height: number }> = [];
  if (requestedFormat === 'pages') {
    for (const item of rawLoadedImages) {
      // True mega scrolls (ratio > 3.0) are sliced into sequential A4 pages
      // Standard documents, parking tickets, and regular receipts (ratio <= 3.0) fit completely onto a single A4 page
      if (item.height / item.width > 3.0) {
        const slices = await sliceTallImageIntoA4Slices(item);
        pagesToRender.push(...slices);
      } else {
        pagesToRender.push(item);
      }
    }
  } else {
    // Single-page scroll/receipt
    pagesToRender = rawLoadedImages;
  }

  // 3. Build standard A4 PDF document (each page clearly separated on its own A4 sheet)
  let pdf: any = null;
  const A4_MARGIN_PT = 14;

  for (let i = 0; i < pagesToRender.length; i++) {
    const item = pagesToRender[i];
    const isLandscape = item.width > item.height;
    const pageW = isLandscape ? A4_PT_HEIGHT : A4_PT_WIDTH;
    const pageH = isLandscape ? A4_PT_WIDTH : A4_PT_HEIGHT;
    const orientation = isLandscape ? 'l' : 'p';

    if (!pdf) {
      pdf = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
    } else {
      pdf.addPage('a4', orientation);
    }

    let renderW: number;
    let renderH: number;
    let posX: number;
    let posY: number;

    if (requestedFormat === 'scroll') {
      // Single tall receipt/scroll: match exact aspect ratio with zero letterboxing
      const targetPageH = Math.round(pageW * (item.height / item.width));
      if (Math.abs(targetPageH - pageH) > 20) {
        pdf.deletePage(i + 1);
        pdf.addPage([pageW, targetPageH], orientation);
        renderW = pageW;
        renderH = targetPageH;
        posX = 0;
        posY = 0;
      } else {
        renderW = pageW;
        renderH = pageH;
        posX = 0;
        posY = 0;
      }
    } else {
      // Standard separate A4 pages: clean 14pt margin keeps every page visually distinct (never bleeds like a scroll!)
      const availW = pageW - A4_MARGIN_PT * 2;
      const availH = pageH - A4_MARGIN_PT * 2;
      const scale = Math.min(availW / item.width, availH / item.height);
      renderW = Math.round(item.width * scale);
      renderH = Math.round(item.height * scale);
      posX = Math.round((pageW - renderW) / 2);
      posY = Math.round((pageH - renderH) / 2);
    }

    pdf.addImage(item.dataUrl, 'JPEG', posX, posY, renderW, renderH);

    if (includeNumbers && pagesToRender.length > 1) {
      const textCanvas = document.createElement('canvas');
      textCanvas.width = 300;
      textCanvas.height = 100;
      const ctx = textCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(0, 0, 300, 100);
        ctx.fillStyle = '#FFD700';
        ctx.font = 'bold 72px Arial';
        ctx.fillText('עמוד ' + (i + 1), 40, 72);
        const numImgUrl = textCanvas.toDataURL('image/png');
        pdf.addImage(numImgUrl, 'PNG', 15, 15, 75, 25);
      }
    }
  }

  return pdf.output('blob');
}

/**
 * Loads an image from any source (WebP, PNG, remote URL, DataURL) and returns a guaranteed JPEG Blob.
 * In WhatsApp mobile, image/jpeg files are recognized as photos and displayed completely OPEN in the chat!
 */
export async function convertImageToJpegBlob(url: string): Promise<Blob> {
  const converted = await loadAndConvertImageToJpeg(url);
  const res = await fetch(converted.dataUrl);
  return await res.blob();
}

/**
 * Stitches multiple page images into a single continuous vertical JPEG image.
 * When shared to WhatsApp, it appears as an open, readable scroll directly inside the chat!
 */
export async function convertImagesToScrollJpegBlob(imageUrls: string[]): Promise<Blob> {
  if (!imageUrls || imageUrls.length === 0) {
    throw new Error('No images provided for scroll creation');
  }

  // Load and convert all images to guaranteed JPEG DataURLs
  const loadedImages = await Promise.all(
    imageUrls.map(url => loadAndConvertImageToJpeg(url))
  );

  const maxWidth = Math.max(...loadedImages.map(img => img.width));
  const scaledHeights = loadedImages.map(img => (maxWidth / img.width) * img.height);
  const totalHeight = scaledHeights.reduce((sum, h) => sum + h, 0);

  // Guard against browser canvas max texture limits (typically 16,384px)
  let finalWidth = maxWidth;
  let finalHeight = totalHeight;
  let scaleDown = 1.0;
  if (totalHeight > 16000) {
    scaleDown = 16000 / totalHeight;
    finalHeight = 16000;
    finalWidth = Math.round(maxWidth * scaleDown);
  }

  const canvas = document.createElement('canvas');
  canvas.width = finalWidth;
  canvas.height = finalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context not available for scroll export');
  }

  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, finalWidth, finalHeight);

  let currentY = 0;
  for (let i = 0; i < loadedImages.length; i++) {
    const imgData = loadedImages[i];
    const scaledH = scaledHeights[i] * scaleDown;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = imgData.dataUrl;
    });

    ctx.drawImage(img, 0, currentY, finalWidth, scaledH);
    currentY += scaledH;
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to create scroll JPEG blob'));
      },
      'image/jpeg',
      0.92
    );
  });
}

export type ShareMode = 'open_image' | 'open_scroll' | 'open_album' | 'pdf_pages' | 'pdf_scroll';

export type ShareFailureStage = 'download' | 'convert' | 'canShare' | 'nativeShare';

export interface ShareProgressInfo {
  loadedBytes: number;
  totalBytes: number;
  percent: number | null;
  source: 'cache' | 'direct' | 'edge-proxy';
}

export class ShareDocumentError extends Error {
  stage: ShareFailureStage;
  originalName?: string;
  preparedFiles?: File[];
  isGestureExpired?: boolean;

  constructor(
    message: string,
    opts: {
      stage: ShareFailureStage;
      originalName?: string;
      preparedFiles?: File[];
      isGestureExpired?: boolean;
    }
  ) {
    super(message);
    this.name = 'ShareDocumentError';
    this.stage = opts.stage;
    this.originalName = opts.originalName;
    this.preparedFiles = opts.preparedFiles;
    this.isGestureExpired = opts.isGestureExpired;
  }
}

export interface ShareOptions {
  mode?: ShareMode;
  asPdf?: boolean;
  docType?: string;
  rawPdfUrl?: string;
  pages?: string[];
  pdfOptions?: ExportPdfOptions;
  preloadedFiles?: File[];
  onProgress?: (info: ShareProgressInfo) => void;
  onReady?: () => void;
  onFileGenerated?: (file: File) => void;
}

async function readResponseAsBlobWithProgress(
  res: Response,
  source: 'direct' | 'edge-proxy',
  onProgress?: (info: ShareProgressInfo) => void
): Promise<Blob> {
  const contentType = res.headers.get('content-type') || '';
  const totalBytes = Number(res.headers.get('content-length') || 0);

  if (!res.body || !onProgress) {
    const blob = await res.blob();
    if (onProgress) {
      onProgress({ loadedBytes: blob.size, totalBytes: totalBytes || blob.size, percent: 100, source });
    }
    return blob;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      chunks.push(value);
      loadedBytes += value.byteLength;
      onProgress({
        loadedBytes,
        totalBytes,
        percent: totalBytes > 0 ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100)) : null,
        source,
      });
    }
  }

  onProgress({ loadedBytes, totalBytes: totalBytes || loadedBytes, percent: 100, source });
  return new Blob(chunks as BlobPart[], { type: contentType || 'application/octet-stream' });
}

export async function fetchBlobWithProxyFallback(
  url: string,
  options?: {
    expectPdf?: boolean;
    signal?: AbortSignal;
    onProgress?: (info: ShareProgressInfo) => void;
  }
): Promise<Blob> {
  if (!url) throw new Error('Missing file URL');
  const expectPdf = Boolean(options?.expectPdf || url.toLowerCase().includes('.pdf'));

  // 1. Instant 0ms local RAM / IndexedDB PDF cache check (avoids re-downloading 18MB+ PDFs already opened!)
  if (expectPdf && typeof window !== 'undefined') {
    try {
      const memCache: Map<string, Uint8Array> | undefined = (window as any).__smartshare_pdf_bytes_cache;
      const memBytes = memCache?.get(url);
      if (memBytes && memBytes.byteLength > 0) {
        options?.onProgress?.({
          loadedBytes: memBytes.byteLength,
          totalBytes: memBytes.byteLength,
          percent: 100,
          source: 'cache',
        });
        return new Blob([memBytes as BlobPart], { type: 'application/pdf' });
      }
      const idbBytes = await getCachedPdfBytes(url);
      if (idbBytes && idbBytes.byteLength > 0) {
        if (memCache) memCache.set(url, idbBytes);
        options?.onProgress?.({
          loadedBytes: idbBytes.byteLength,
          totalBytes: idbBytes.byteLength,
          percent: 100,
          source: 'cache',
        });
        return new Blob([idbBytes as BlobPart], { type: 'application/pdf' });
      }
    } catch {
      // Non-fatal: continue to network fetch
    }
  }

  const persistPdfIfNeeded = (blob: Blob) => {
    if (!expectPdf || typeof window === 'undefined' || blob.size === 0) return;
    blob.arrayBuffer().then((ab) => {
      const u8 = new Uint8Array(ab);
      const memCache: Map<string, Uint8Array> = (window as any).__smartshare_pdf_bytes_cache || new Map();
      (window as any).__smartshare_pdf_bytes_cache = memCache;
      memCache.set(url, u8);
      setCachedPdfBytes(url, u8).catch(() => {});
    }).catch(() => {});
  };

  // 2. For Firebase Storage URLs without CORS, go directly to our zero-buffer Edge proxy to save a failed CORS round-trip
  const isFirebaseStorage = /^https:\/\/firebasestorage\.googleapis\.com\//i.test(url);
  if (!isFirebaseStorage) {
    try {
      const res = await fetch(url, { signal: options?.signal });
      if (res.ok) {
        const blob = await readResponseAsBlobWithProgress(res, 'direct', options?.onProgress);
        persistPdfIfNeeded(blob);
        return blob;
      }
    } catch (directErr: any) {
      if (directErr?.name === 'AbortError') throw directErr;
      // Fall through to Edge proxy on CORS / transient mobile drop
    }
  }

  // 3. Edge zero-buffer streaming proxy (fast closest-POP stream, zero 4.5MB limit, zero CORS block)
  if (/^https?:\/\//i.test(url)) {
    const proxyRes = await fetch(`/api/pdf-proxy?url=${encodeURIComponent(url)}`, { signal: options?.signal });
    if (proxyRes.ok) {
      const blob = await readResponseAsBlobWithProgress(proxyRes, 'edge-proxy', options?.onProgress);
      persistPdfIfNeeded(blob);
      return blob;
    }
    throw new Error(`HTTP ${proxyRes.status}`);
  }

  // 4. Last fallback for blob: / data: local URLs
  const localRes = await fetch(url, { signal: options?.signal });
  if (localRes.ok) return await localRes.blob();
  throw new Error('Failed to fetch document blob');
}

/**
 * Pre-fetches a native PDF into a ready-to-share `File` object in RAM (0ms from IndexedDB cache or streaming via Edge proxy).
 * Used by ShareChoiceModal so `navigator.share({ files })` runs synchronously inside the user's tap gesture!
 */
export async function preparePdfShareFile(
  url: string,
  title?: string,
  options?: { signal?: AbortSignal; onProgress?: (info: ShareProgressInfo) => void }
): Promise<File> {
  const blob = await fetchBlobWithProxyFallback(url, {
    expectPdf: true,
    signal: options?.signal,
    onProgress: options?.onProgress,
  });
  const fileName = getSafeShareFileName(title, 'pdf');
  return new File([blob], fileName, { type: 'application/pdf' });
}

/**
 * Universal Share Document - Single Source of Truth
 * - 'open_image': Guaranteed JPEG (.jpg) photo. Appears completely OPEN in WhatsApp chat!
 * - 'open_scroll': Stitched continuous JPEG (.jpg) photo. Appears completely OPEN in WhatsApp chat!
 * - 'open_album': Multiple JPEG (.jpg) photos. Appears as an open photo album in WhatsApp!
 * - 'pdf_pages' / 'pdf_scroll': Official PDF document attachment for printing and downloads.
 * - Large cloud PDFs: checks RAM/IndexedDB cache first, streams via Edge proxy with live progress,
 *   and wraps errors in a clean ShareDocumentError (never mutating native DOMException) with `preparedFiles`!
 */
export async function shareDocument(url: string, title?: string, options: ShareOptions = {}): Promise<void> {
  let filesToShare: File[] = Array.isArray(options.preloadedFiles) && options.preloadedFiles.length > 0
    ? options.preloadedFiles
    : [];

  try {
    if (filesToShare.length === 0) {
      const lowerUrl = (url || '').toLowerCase();
      const isPdf =
        options.docType === 'pdf' ||
        lowerUrl.includes('.pdf') ||
        lowerUrl.startsWith('data:application/pdf');
      const pages = options.pages && options.pages.length > 0 ? options.pages : [url];

      // Default mode: Standard ISO 32000 A4 PDF (with first-page preview)
      const mode: ShareMode = options.mode || (
        options.asPdf === false
          ? 'open_image'
          : (options.pdfOptions?.format === 'scroll' ? 'pdf_scroll' : 'pdf_pages')
      );

      try {
        if (mode === 'open_scroll') {
          const scrollBlob = await convertImagesToScrollJpegBlob(pages);
          const fileName = getSafeShareFileName(title, 'jpg');
          filesToShare = [new File([scrollBlob], fileName, { type: 'image/jpeg' })];
        } else if (mode === 'open_album') {
          const blobs = await Promise.all(pages.map(pUrl => convertImageToJpegBlob(pUrl)));
          filesToShare = blobs.map((b, idx) => new File([b], getSafeShareFileName(`${title || 'page'}_${idx + 1}`, 'jpg'), { type: 'image/jpeg' }));
        } else if (mode === 'open_image') {
          const targetUrl = pages[0] || url;
          if (!isPdf) {
            const jpegBlob = await convertImageToJpegBlob(targetUrl);
            const fileName = getSafeShareFileName(title, 'jpg');
            filesToShare = [new File([jpegBlob], fileName, { type: 'image/jpeg' })];
          } else {
            const blob = await fetchBlobWithProxyFallback(url, { expectPdf: true, onProgress: options.onProgress });
            const fileName = getSafeShareFileName(title, 'pdf');
            filesToShare = [new File([blob], fileName, { type: 'application/pdf' })];
          }
        } else if (mode === 'pdf_pages' || mode === 'pdf_scroll') {
          const fileName = getSafeShareFileName(title, 'pdf');
          if (!isPdf) {
            const pdfBlob = await convertImagesToPdfBlob(pages, { format: mode === 'pdf_scroll' ? 'scroll' : 'pages' });
            filesToShare = [new File([pdfBlob], fileName, { type: 'application/pdf' })];
          } else {
            const blob = await fetchBlobWithProxyFallback(url, { expectPdf: true, onProgress: options.onProgress });
            filesToShare = [new File([blob], fileName, { type: 'application/pdf' })];
          }
        }
      } catch (prepErr: any) {
        if (prepErr?.name === 'AbortError') return;
        throw new ShareDocumentError(prepErr?.message || 'Failed to prepare file for sharing', {
          stage: isPdf ? 'download' : 'convert',
          originalName: prepErr?.name,
        });
      }
    }

    if (options.onFileGenerated && filesToShare[0]) {
      options.onFileGenerated(filesToShare[0]);
    }

    // Close any loading dialog/modal immediately before opening the OS native share sheet
    if (options.onReady) {
      options.onReady();
    }

    if (filesToShare.length > 0 && typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: filesToShare })) {
      try {
        await navigator.share({ files: filesToShare, title: filesToShare[0].name });
        return;
      } catch (shareErr: any) {
        if (shareErr?.name === 'AbortError') return; // User dismissed share sheet
        const isGestureExpired =
          shareErr?.name === 'NotAllowedError' ||
          /user gesture|activation/i.test(String(shareErr?.message || ''));
        throw new ShareDocumentError(shareErr?.message || 'Native file share failed', {
          stage: 'nativeShare',
          originalName: shareErr?.name,
          preparedFiles: filesToShare,
          isGestureExpired,
        });
      }
    } else if (typeof navigator !== 'undefined' && navigator.share && url) {
      try {
        await navigator.share({ title: title || 'מסמך', url: url });
        return;
      } catch (shareErr: any) {
        if (shareErr?.name === 'AbortError') return;
        const isGestureExpired =
          shareErr?.name === 'NotAllowedError' ||
          /user gesture|activation/i.test(String(shareErr?.message || ''));
        throw new ShareDocumentError(shareErr?.message || 'Native URL share failed', {
          stage: 'canShare',
          originalName: shareErr?.name,
          preparedFiles: filesToShare,
          isGestureExpired,
        });
      }
    } else {
      throw new ShareDocumentError('התקן זה אינו תומך בשיתוף קבצים ישיר.', {
        stage: 'canShare',
        originalName: 'UnsupportedError',
        preparedFiles: filesToShare,
      });
    }
  } catch (e: any) {
    if (e?.name !== 'AbortError') {
      console.error('Error sharing document', e);
      if (e instanceof ShareDocumentError) {
        throw e;
      }
      throw new ShareDocumentError(e?.message || 'Share failed', {
        stage: filesToShare.length > 0 ? 'nativeShare' : 'download',
        originalName: e?.name,
        preparedFiles: filesToShare.length > 0 ? filesToShare : undefined,
        isGestureExpired: e?.name === 'NotAllowedError' || /user gesture|activation/i.test(String(e?.message || '')),
      });
    }
  }
}

/**
 * Universal Download Document - Single Source of Truth (ADR-024)
 * - Native non-image files (PDF, CAD DWG/DWF/DXF, Office DOCX/XLSX/PPTX, Video, ZIP/RAR/7Z):
 *   downloaded untouched in their exact original binary format (preserving digital signatures & layers).
 * - All WebP / raster scans / document photos (single OR multi-page):
 *   exported by default (`asPdf !== false`) as a single ISO 32000 A4 PDF containing ALL pages —
 *   NEVER exporting raw `.webp` files that break banks, municipalities, Office & legacy apps!
 * - If caller explicitly passes `asPdf: false` on a WebP image, converts to universal `.jpg`.
 */
export async function downloadDocument(url: string, title?: string, options: ShareOptions = {}): Promise<void> {
  const effectiveUrl = options.rawPdfUrl || url;
  try {
    const cleanBase = getSafeShareFileName(title, 'pdf').replace(/\.pdf$/i, '');
    const lowerUrl = (effectiveUrl || '').toLowerCase();
    const lowerTitle = (title || '').toLowerCase();
    const docType = (options.docType || '').toLowerCase();

    // 1. Native PDF (preserves original binary, vector text & digital signatures)
    const isNativePdf = Boolean(
      options.rawPdfUrl ||
      docType === 'pdf' ||
      lowerUrl.includes('.pdf') ||
      lowerUrl.startsWith('data:application/pdf')
    );

    // 2. Native non-image binary formats (CAD, Office, Archives, Video) — keep original extension untouched
    const nativeExtMatch =
      lowerUrl.match(/\.(dwg|dxf|dwfx|dwf|docx|doc|xlsx|xls|pptx|ppt|csv|txt|zip|rar|7z|mp4|mov|webm|m4v|3gp|mkv)(?:$|[?#])/i) ||
      lowerTitle.match(/\.(dwg|dxf|dwfx|dwf|docx|doc|xlsx|xls|pptx|ppt|csv|txt|zip|rar|7z|mp4|mov|webm|m4v|3gp|mkv)$/i);
    const isNativeNonImage = Boolean(
      nativeExtMatch ||
      ['cad', 'dwg', 'dxf', 'dwf', 'dwfx', 'video'].includes(docType) ||
      lowerUrl.startsWith('data:video/')
    );

    let blob: Blob;
    let ext: string;

    if (isNativePdf) {
      blob = await fetchBlobWithProxyFallback(effectiveUrl, { expectPdf: true, onProgress: options.onProgress });
      ext = 'pdf';
    } else if (isNativeNonImage) {
      blob = await fetchBlobWithProxyFallback(effectiveUrl, { expectPdf: false, onProgress: options.onProgress });
      ext = (nativeExtMatch?.[1] || (docType === 'video' ? 'mp4' : docType) || 'bin').toLowerCase();
    } else if (options.asPdf !== false) {
      // ADR-024 Option 2 Default: Every WebP / scanned document / photo downloads as a clean ISO A4 PDF
      // containing ALL pages (zero `.webp` exports, 100% compatibility across every OS/bank/portal!).
      const rawPages = Array.isArray(options.pages) && options.pages.length > 0 ? options.pages : [effectiveUrl];
      const imagePages = rawPages.filter((p) => Boolean(p) && !p.toLowerCase().includes('.pdf') && !p.startsWith('data:application/pdf'));
      const pagesToExport = imagePages.length > 0 ? imagePages : [effectiveUrl];
      blob = await convertImagesToPdfBlob(pagesToExport, options.pdfOptions || { format: 'pages' });
      ext = 'pdf';
    } else {
      // Explicit image download requested (`asPdf: false`): guarantee universal JPEG (never `.webp`)
      blob = await convertImageToJpegBlob(effectiveUrl);
      ext = 'jpg';
    }

    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `${cleanBase}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
  } catch (e) {
    console.error('Error downloading document, fallback direct open', e);
    const a = document.createElement('a');
    a.href = effectiveUrl;
    a.download = title || 'document';
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}

/**
 * Returns the best URL to view a PDF document in an iframe (legacy fallback for pre-existing PDFs).
 */
export function getDocumentPreviewUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  if (url.includes('.pdf')) {
    return `https://docs.google.com/viewer?url=${encodeURIComponent(url)}&embedded=true`;
  }
  return url;
}

/**
 * Formats file size in bytes to a human-readable string (e.g. 350 B, 1.2 KB, 4.5 MB)
 */
export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Cleans technical prefixes and suffixes from a document title for display and editing.
 * Removes:
 * - Technical dates in DD_MM_YYYY, DD-MM-YYYY, YYYY_MM_DD, or YYYY-MM-DD format (e.g., "23_09_2026 מיחזרה..." -> "מיחזרה...")
 * - File extensions (e.g., .pdf, .webp, .jpg, .dwg, etc.)
 * - Leading/trailing underscores, hyphens, and whitespace
 */
/**
 * Returns document format classification and styling metadata.
 * Accurately distinguishes CAD drawings (DWG, DXF, DWF, DWFX), PDF documents, WebP images, Office files, and general files.
 * Adheres to Rule 2 & 4 (DRY Principle - Single Source of Truth).
 */
export function getDocumentFormatInfo(doc: { url?: string; rawPdfUrl?: string; type?: string; title?: string; thumbnailUrl?: string }) {
  const url = (doc.url || '').toLowerCase();
  const title = (doc.title || '').toLowerCase();
  const rawPdfUrl = (doc.rawPdfUrl || '').toLowerCase();
  const type = (doc.type || '').toLowerCase();
  const thumb = (doc.thumbnailUrl || '').toLowerCase();

  const isVideo =
    type === 'video' ||
    /\.(mp4|mov|webm|m4v|3gp|mkv)($|\?)/i.test(url) ||
    /\.(mp4|mov|webm|m4v|3gp|mkv)$/i.test(title) ||
    url.startsWith('data:video/');

  if (isVideo) {
    return {
      category: 'video' as const,
      tag: 'VIDEO',
      badgeText: '🎬 וידאו',
      badgeBg: '#fae8ff',
      badgeColor: '#86198f',
      badgeBorder: '#f0abfc',
      overlayBg: 'rgba(134, 25, 143, 0.92)'
    };
  }

  const isCad = /\.(dwg|dxf|dwf|dwfx)($|\?)/i.test(url) ||
    /\.(dwg|dxf|dwf|dwfx)$/i.test(title) ||
    ['cad', 'dwg', 'dxf', 'dwf', 'dwfx'].includes(type);

  if (isCad) {
    let cadExt = 'CAD';
    const match = (url + ' ' + title).match(/\.(dwg|dxf|dwfx|dwf)/i);
    if (match) cadExt = match[1].toUpperCase();
    else if (type && type !== 'document') cadExt = type.toUpperCase();

    return {
      category: 'cad' as const,
      tag: cadExt,
      badgeText: `📐 ${cadExt}`,
      badgeBg: '#e0e7ff',
      badgeColor: '#4338ca',
      badgeBorder: '#c7d2fe',
      overlayBg: 'rgba(67, 56, 202, 0.92)'
    };
  }

  const isRawPdf = Boolean(rawPdfUrl || type === 'pdf' || url.includes('.pdf') || url.startsWith('data:application/pdf'));
  if (isRawPdf) {
    return {
      category: 'pdf' as const,
      tag: 'PDF',
      badgeText: '📄 PDF',
      badgeBg: '#fee2e2',
      badgeColor: '#b91c1c',
      badgeBorder: '#fca5a5',
      overlayBg: 'rgba(220, 38, 38, 0.92)'
    };
  }

  const isOffice = /\.(docx?|xlsx?|pptx?|csv|txt)($|\?)/i.test(url) || /\.(docx?|xlsx?|pptx?|csv|txt)$/i.test(title);
  if (isOffice) {
    const match = (url + ' ' + title).match(/\.(docx?|xlsx?|pptx?|csv|txt)/i);
    const officeExt = match ? match[1].toUpperCase() : 'DOC';
    return {
      category: 'office' as const,
      tag: officeExt,
      badgeText: `📊 ${officeExt}`,
      badgeBg: '#fef3c7',
      badgeColor: '#b45309',
      badgeBorder: '#fde68a',
      overlayBg: 'rgba(180, 83, 9, 0.92)'
    };
  }

  const isWebp = url.includes('.webp') || thumb.includes('.webp') || type === 'document' || type === 'image' || url.startsWith('data:image/webp');
  if (isWebp) {
    return {
      category: 'webp' as const,
      tag: 'WEBP',
      badgeText: '🖼️ WEBP',
      badgeBg: '#dbeafe',
      badgeColor: '#1d4ed8',
      badgeBorder: '#bfdbfe',
      overlayBg: 'rgba(37, 99, 235, 0.92)'
    };
  }

  return {
    category: 'file' as const,
    tag: 'FILE',
    badgeText: '📁 קובץ',
    badgeBg: '#f1f5f9',
    badgeColor: '#334155',
    badgeBorder: '#cbd5e1',
    overlayBg: 'rgba(15, 23, 42, 0.85)'
  };
}

export function cleanDisplayTitle(title?: string): string {
  if (!title) return '';
  let cleaned = title.trim();
  
  // 1. Strip date prefix: DD_MM_YYYY or DD-MM-YYYY or DD.MM.YYYY
  cleaned = cleaned.replace(/^(\d{1,2}[-_.]\d{1,2}[-_.]\d{2,4}[-_.\s]*)+/i, '');
  
  // 2. Strip date prefix: YYYY_MM_DD or YYYY-MM-DD or YYYY.MM.DD
  cleaned = cleaned.replace(/^(\d{4}[-_.]\d{1,2}[-_.]\d{1,2}[-_.\s]*)+/i, '');
  
  // 3. Strip common file extension suffixes
  cleaned = cleaned.replace(/\.(pdf|jpe?g|png|webp|dwg|dxf|dwf|dwfx|docx?|xlsx?)$/i, '');
  
  // 4. Strip leftover leading punctuation / separators
  cleaned = cleaned.replace(/^[-_.\s]+/, '').trim();
  
  return cleaned || title.trim();
}

