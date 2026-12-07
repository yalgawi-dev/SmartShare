/**
 * DRY Native Binary Multi-Document Share Engine (Zero Base64 — Rule 21).
 * Fixes Android WhatsApp "לא ניתן לשלוח הודעה ללא תוכן" caused by:
 * 1. Direct cross-origin fetch failures on Firebase Storage URLs (falls back to /api/pdf-proxy)
 * 2. WebP bytes mislabeled as `image/jpeg` (.jpg)
 * 3. Mixed MIME types (`image/*` + `application/pdf`) in a single Android `ACTION_SEND_MULTIPLE` intent
 *    -> Automatically converts images in a mixed batch to clean 1-page PDFs so all shared files are
 *       homogeneous `application/pdf`, accepted 100% by WhatsApp Android & iOS!
 */

export interface ShareableDocInput {
  url: string;
  title?: string;
  type?: string;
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
    .replace(/\.(pdf|jpg|jpeg|png|webp)$/i, '')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .trim();
  return cleaned || fallback;
}

/**
 * Prepares an array of genuine `File` objects ready for `navigator.share({ files })` on Android & iOS.
 * - All PDFs -> native `.pdf` (`application/pdf`)
 * - All Images -> genuine `.jpg` (`image/jpeg`, never mislabeled WebP bytes!)
 * - Mixed PDF + Images -> images wrapped cleanly into 1-page `.pdf` so WhatsApp receives homogeneous `application/pdf` files!
 */
export async function prepareDocumentsForNativeShare(
  docs: ShareableDocInput[]
): Promise<{ files: File[]; convertedImagesToPdf: boolean; failedCount: number }> {
  const loaded: Array<{
    doc: ShareableDocInput;
    blob: Blob;
    isPdf: boolean;
    index: number;
  }> = [];
  let failedCount = 0;

  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i];
    try {
      const blob = await fetchDocumentBinaryBlob(doc.url);
      const lowerUrl = (doc.url || '').toLowerCase();
      const isPdf =
        blob.type === 'application/pdf' ||
        doc.type === 'pdf' ||
        lowerUrl.includes('.pdf');
      loaded.push({ doc, blob, isPdf, index: i });
    } catch (err) {
      console.error('[batchShareUtils] Failed to fetch doc:', doc.title, err);
      failedCount++;
    }
  }

  if (loaded.length === 0) {
    return { files: [], convertedImagesToPdf: false, failedCount };
  }

  const hasPdf = loaded.some((item) => item.isPdf);
  const hasImage = loaded.some((item) => !item.isPdf);
  const isMixedBatch = hasPdf && hasImage;

  const files: File[] = [];
  for (const item of loaded) {
    const baseName = sanitizeFileName(item.doc.title || '', `document_${item.index + 1}`);
    try {
      if (item.isPdf) {
        files.push(new File([item.blob], `${baseName}.pdf`, { type: 'application/pdf' }));
      } else if (isMixedBatch) {
        // Mixed PDF + Image batch -> wrap image in a 1-page PDF so Android WhatsApp accepts ALL files cleanly!
        const pdfBlob = await convertImageBlobToPdfBlob(item.blob);
        files.push(new File([pdfBlob], `${baseName}.pdf`, { type: 'application/pdf' }));
      } else {
        // All-images batch -> encode genuine JPEG bytes so WhatsApp never rejects mislabeled WebP bytes!
        const { blob: jpegBlob } = await convertImageBlobToJpeg(item.blob);
        files.push(new File([jpegBlob], `${baseName}.jpg`, { type: 'image/jpeg' }));
      }
    } catch (err) {
      console.error('[batchShareUtils] Conversion failed, falling back to raw blob:', item.doc.title, err);
      const fallbackMime = item.blob.type || (item.isPdf ? 'application/pdf' : 'image/webp');
      const fallbackExt = fallbackMime.includes('pdf')
        ? 'pdf'
        : fallbackMime.includes('png')
          ? 'png'
          : fallbackMime.includes('webp')
            ? 'webp'
            : 'jpg';
      files.push(new File([item.blob], `${baseName}.${fallbackExt}`, { type: fallbackMime }));
    }
  }

  return { files, convertedImagesToPdf: isMixedBatch, failedCount };
}
