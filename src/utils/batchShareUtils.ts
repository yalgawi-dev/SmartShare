/**
 * DRY Native Binary Multi-Document Share Engine (Zero Base64 — Rule 21).
 * Supports ALL Vault formats: Images (WEBP/JPG/PNG), PDF, CAD (DWF/DWFX/DWG/DXF), Office (DOCX/XLSX/PPTX), Video/Audio/ZIP.
 * Fixes Android WhatsApp "לא ניתן לשלוח הודעה ללא תוכן" caused by:
 * 1. Direct cross-origin fetch failures on Firebase Storage URLs (falls back to /api/pdf-proxy)
 * 2. WebP bytes mislabeled as `image/jpeg` (.jpg)
 * 3. Mixed `image/*` + `application/pdf` in a single Android `ACTION_SEND_MULTIPLE` intent
 *    -> Automatically converts images in an Image+PDF batch to clean 1-page PDFs so all shared files are
 *       homogeneous `application/pdf`, accepted 100% by WhatsApp Android & iOS!
 * 4. Non-standard CAD/Office MIME types (e.g. `.dwf`) rejected by `navigator.canShare`
 *    -> Automatically falls back to `application/octet-stream` while preserving the exact `.dwf` extension!
 */

export interface ShareableDocInput {
  url: string;
  title?: string;
  type?: string;
}

type DocKind = 'pdf' | 'image' | 'other';

const KNOWN_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'heic', 'heif', 'avif']);
const KNOWN_OTHER_MIME: Record<string, string> = {
  dwf: 'model/vnd.dwf',
  dwfx: 'model/vnd.dwfx+xps',
  dwg: 'application/acad',
  dxf: 'application/dxf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain',
  zip: 'application/zip',
  rar: 'application/x-rar-compressed',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
};

function extractExtension(url?: string, title?: string): string {
  const tryStr = (raw?: string) => {
    if (!raw) return '';
    try {
      const clean = decodeURIComponent(raw.split('?')[0].split('#')[0]);
      const match = clean.match(/\.([a-zA-Z0-9]{2,6})$/);
      return match ? match[1].toLowerCase() : '';
    } catch {
      const match = raw.split('?')[0].match(/\.([a-zA-Z0-9]{2,6})$/);
      return match ? match[1].toLowerCase() : '';
    }
  };
  return tryStr(url) || tryStr(title) || '';
}

function classifyDocument(doc: ShareableDocInput, blob: Blob): { kind: DocKind; ext: string; mime: string } {
  const ext = extractExtension(doc.url, doc.title);
  const blobMime = (blob.type || '').toLowerCase();

  if (blobMime === 'application/pdf' || doc.type === 'pdf' || ext === 'pdf') {
    return { kind: 'pdf', ext: 'pdf', mime: 'application/pdf' };
  }

  if (
    blobMime.startsWith('image/') ||
    KNOWN_IMAGE_EXTS.has(ext) ||
    (doc.type === 'image' && !KNOWN_OTHER_MIME[ext])
  ) {
    return { kind: 'image', ext: ext || 'webp', mime: blobMime || 'image/webp' };
  }

  const finalExt = ext || 'bin';
  const finalMime =
    (blobMime && blobMime !== 'application/octet-stream' ? blobMime : '') ||
    KNOWN_OTHER_MIME[finalExt] ||
    'application/octet-stream';

  return { kind: 'other', ext: finalExt, mime: finalMime };
}

/** Fetches a document as a genuine binary Blob, automatically falling back to /api/pdf-proxy if CORS blocks direct fetch. */
export async function fetchDocumentBinaryBlob(url: string): Promise<Blob> {
  try {
    const directRes = await fetch(url);
    if (directRes.ok) {
      const b = await directRes.blob();
      if (b.size > 0) return b;
    }
  } catch {
    // Fall through to server proxy
  }

  if (url.startsWith('http://') || url.startsWith('https://')) {
    const proxyRes = await fetch(`/api/pdf-proxy?url=${encodeURIComponent(url)}`);
    if (!proxyRes.ok) {
      throw new Error(`Proxy fetch failed (${proxyRes.status})`);
    }
    const b = await proxyRes.blob();
    if (b.size > 0) return b;
  }

  throw new Error('Empty or unreachable document blob');
}

/** Converts any browser-decodable image Blob (WebP / PNG / JPEG) into genuine JPEG binary bytes + dimensions (Zero Base64). */
async function convertImageBlobToJpeg(
  blob: Blob
): Promise<{ blob: Blob; width: number; height: number }> {
  const objUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objUrl;
    });

    const width = img.naturalWidth || img.width || 1200;
    const height = img.naturalHeight || img.height || 1600;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b && b.size > 0 ? resolve(b) : reject(new Error('JPEG encoding failed'))),
        'image/jpeg',
        0.92
      );
    });

    return { blob: jpegBlob, width, height };
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

/** Wraps a single image Blob into a genuine 1-page PDF Blob using Uint8Array (Zero Base64). */
async function convertImageBlobToPdfBlob(blob: Blob): Promise<Blob> {
  const { blob: jpegBlob, width, height } = await convertImageBlobToJpeg(blob);
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  const { jsPDF } = await import('jspdf');
  const orientation = width > height ? 'landscape' : 'portrait';
  const pdf = new jsPDF({
    orientation,
    unit: 'pt',
    format: [width, height],
  });
  pdf.addImage(jpegBytes, 'JPEG', 0, 0, width, height);
  return pdf.output('blob');
}

function sanitizeFileName(raw: string, fallback: string): string {
  const cleaned = (raw || fallback)
    .replace(/\.(pdf|jpg|jpeg|png|webp|dwf|dwfx|dwg|dxf|docx|doc|xlsx|xls|pptx|ppt|zip|mp4|mp3)$/i, '')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .trim();
  return cleaned || fallback;
}

/**
 * Prepares an array of genuine `File` objects ready for `navigator.share({ files })` on Android & iOS:
 * - All PDFs -> native `.pdf` (`application/pdf`)
 * - All Images -> genuine `.jpg` (`image/jpeg`, never mislabeled WebP bytes!)
 * - Mixed PDF + Images -> images wrapped cleanly into 1-page `.pdf` so WhatsApp receives homogeneous `application/pdf` files!
 * - CAD (`DWF`, `DWFX`, `DWG`, `DXF`), Office (`DOCX`, `XLSX`, `PPTX`), Video/Audio/ZIP -> preserved in exact native format & extension!
 * - Also computes a safe `application/octet-stream` fallback array when `navigator.canShare` rejects obscure MIME types like `model/vnd.dwf`.
 */
export async function prepareDocumentsForNativeShare(
  docs: ShareableDocInput[]
): Promise<{
  files: File[];
  octetStreamFallbackFiles: File[];
  convertedImagesToPdf: boolean;
  failedCount: number;
}> {
  const loaded: Array<{
    doc: ShareableDocInput;
    blob: Blob;
    kind: DocKind;
    ext: string;
    mime: string;
    index: number;
  }> = [];
  let failedCount = 0;

  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i];
    try {
      const blob = await fetchDocumentBinaryBlob(doc.url);
      const { kind, ext, mime } = classifyDocument(doc, blob);
      loaded.push({ doc, blob, kind, ext, mime, index: i });
    } catch (err) {
      console.error('[batchShareUtils] Failed to fetch doc:', doc.title, err);
      failedCount++;
    }
  }

  if (loaded.length === 0) {
    return { files: [], octetStreamFallbackFiles: [], convertedImagesToPdf: false, failedCount };
  }

  const hasPdf = loaded.some((item) => item.kind === 'pdf');
  const hasImage = loaded.some((item) => item.kind === 'image');
  const hasOther = loaded.some((item) => item.kind === 'other');
  // Convert images to PDF whenever mixed with PDFs or other document files (e.g. DWF + WEBP -> DWF + PDF!)
  const convertImagesToPdf = hasImage && (hasPdf || hasOther);

  const files: File[] = [];
  const octetStreamFallbackFiles: File[] = [];

  for (const item of loaded) {
    const baseName = sanitizeFileName(item.doc.title || '', `document_${item.index + 1}`);
    try {
      if (item.kind === 'pdf') {
        const f = new File([item.blob], `${baseName}.pdf`, { type: 'application/pdf' });
        files.push(f);
        octetStreamFallbackFiles.push(f);
      } else if (item.kind === 'image') {
        if (convertImagesToPdf) {
          const pdfBlob = await convertImageBlobToPdfBlob(item.blob);
          const f = new File([pdfBlob], `${baseName}.pdf`, { type: 'application/pdf' });
          files.push(f);
          octetStreamFallbackFiles.push(f);
        } else {
          const { blob: jpegBlob } = await convertImageBlobToJpeg(item.blob);
          const f = new File([jpegBlob], `${baseName}.jpg`, { type: 'image/jpeg' });
          files.push(f);
          octetStreamFallbackFiles.push(f);
        }
      } else {
        // CAD (DWF/DWFX/DWG/DXF), Office, Audio/Video, ZIP -> keep exact native binary bytes & extension!
        const nativeFile = new File([item.blob], `${baseName}.${item.ext}`, { type: item.mime });
        const safeFallback = new File([item.blob], `${baseName}.${item.ext}`, {
          type: 'application/octet-stream',
        });
        files.push(nativeFile);
        octetStreamFallbackFiles.push(safeFallback);
      }
    } catch (err) {
      console.error('[batchShareUtils] Conversion failed, falling back to raw blob:', item.doc.title, err);
      const rawFile = new File([item.blob], `${baseName}.${item.ext}`, {
        type: item.mime || 'application/octet-stream',
      });
      files.push(rawFile);
      octetStreamFallbackFiles.push(
        new File([item.blob], `${baseName}.${item.ext}`, { type: 'application/octet-stream' })
      );
    }
  }

  return { files, octetStreamFallbackFiles, convertedImagesToPdf: convertImagesToPdf, failedCount };
}
