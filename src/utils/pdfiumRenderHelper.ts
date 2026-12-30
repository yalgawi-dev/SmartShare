import type { WrappedPdfiumModule } from '@embedpdf/pdfium';

/**
 * Single Source of Truth for PDFium C++ WASM document/page lifecycle and rendering
 * shared by both the Web Worker (`pdfium.worker.ts`) and main-thread fallback (`pdfiumSliceRenderer.ts`).
 *
 * CRITICAL (Rule 5 & ADR):
 * Always pass `FPDF_ANNOT (0x01)` AND invoke `FPDF_FFLDraw` for AcroForm documents so
 * official stamps (חותמות מודד/מהנדס), handwritten Ink signatures, digital signature
 * appearances, and filled government form fields (e.g. טופס ג-12) ALWAYS render identically
 * to the native PDF viewer!
 */
export const FPDF_ANNOT = 0x01;

export interface PdfiumSessionCache {
  docKey: string | null;
  docPtr: number;
  dataPtr: number;
  formFillInfoPtr: number;
  formHandle: number;
  pageIndex: number;
  pagePtr: number;
  pageW: number;
  pageH: number;
}

export function createPdfiumSessionCache(): PdfiumSessionCache {
  return {
    docKey: null,
    docPtr: 0,
    dataPtr: 0,
    formFillInfoPtr: 0,
    formHandle: 0,
    pageIndex: -1,
    pagePtr: 0,
    pageW: 595,
    pageH: 842,
  };
}

function closeCachedPage(pdfium: WrappedPdfiumModule, cache: PdfiumSessionCache): void {
  if (!cache.pagePtr) return;
  if (cache.formHandle) {
    try {
      pdfium.FORM_OnBeforeClosePage(cache.pagePtr, cache.formHandle);
    } catch {}
  }
  try {
    pdfium.FPDF_ClosePage(cache.pagePtr);
  } catch {}
  cache.pagePtr = 0;
  cache.pageIndex = -1;
}

function closeCachedDocument(pdfium: WrappedPdfiumModule, cache: PdfiumSessionCache): void {
  closeCachedPage(pdfium, cache);
  if (cache.formHandle) {
    try {
      pdfium.PDFiumExt_ExitFormFillEnvironment(cache.formHandle);
    } catch {}
    cache.formHandle = 0;
  }
  if (cache.formFillInfoPtr) {
    try {
      pdfium.PDFiumExt_CloseFormFillInfo(cache.formFillInfoPtr);
    } catch {}
    cache.formFillInfoPtr = 0;
  }
  if (cache.docPtr) {
    try {
      pdfium.FPDF_CloseDocument(cache.docPtr);
    } catch {}
    cache.docPtr = 0;
  }
  if (cache.dataPtr) {
    try {
      pdfium.pdfium.wasmExports.free(cache.dataPtr);
    } catch {}
    cache.dataPtr = 0;
  }
  cache.docKey = null;
}

export function getOrLoadPdfiumDocument(
  pdfium: WrappedPdfiumModule,
  cache: PdfiumSessionCache,
  pdfBytes: Uint8Array | undefined,
  docKey: string
): number {
  if (cache.docKey === docKey && cache.docPtr) {
    return cache.docPtr;
  }
  if (!pdfBytes) {
    throw new Error('PDF bytes required for uncached document');
  }

  closeCachedDocument(pdfium, cache);

  const mod = pdfium.pdfium as any;
  const dataPtr = mod.wasmExports.malloc(pdfBytes.byteLength);
  mod.HEAPU8.set(pdfBytes, dataPtr);

  const docPtr = pdfium.FPDF_LoadMemDocument(dataPtr, pdfBytes.byteLength, '');
  if (!docPtr) {
    pdfium.pdfium.wasmExports.free(dataPtr);
    throw new Error('PDFium failed to load document');
  }

  cache.docKey = docKey;
  cache.dataPtr = dataPtr;
  cache.docPtr = docPtr;

  // Initialize AcroForm / Signature FormFill environment when the PDF contains form fields
  try {
    const formType = pdfium.FPDF_GetFormType(docPtr) || 0;
    if (formType !== 0) {
      const formFillInfoPtr = pdfium.PDFiumExt_OpenFormFillInfo();
      if (formFillInfoPtr) {
        const formHandle = pdfium.PDFiumExt_InitFormFillEnvironment(docPtr, formFillInfoPtr);
        if (formHandle) {
          cache.formFillInfoPtr = formFillInfoPtr;
          cache.formHandle = formHandle;
        } else {
          pdfium.PDFiumExt_CloseFormFillInfo(formFillInfoPtr);
        }
      }
    }
  } catch {
    // Non-fatal: annotations still render via FPDF_ANNOT
  }

  return docPtr;
}

export function getOrLoadPdfiumPage(
  pdfium: WrappedPdfiumModule,
  cache: PdfiumSessionCache,
  docPtr: number,
  pageIndex: number
): { pagePtr: number; pageW: number; pageH: number } {
  if (cache.pagePtr && cache.pageIndex === pageIndex && cache.docPtr === docPtr) {
    return { pagePtr: cache.pagePtr, pageW: cache.pageW, pageH: cache.pageH };
  }

  closeCachedPage(pdfium, cache);

  const pagePtr = pdfium.FPDF_LoadPage(docPtr, pageIndex);
  if (!pagePtr) {
    throw new Error(`PDFium failed to load page ${pageIndex}`);
  }

  if (cache.formHandle) {
    try {
      pdfium.FORM_OnAfterLoadPage(pagePtr, cache.formHandle);
    } catch {}
  }

  cache.pagePtr = pagePtr;
  cache.pageIndex = pageIndex;
  cache.pageW = pdfium.FPDF_GetPageWidthF(pagePtr) || 595;
  cache.pageH = pdfium.FPDF_GetPageHeightF(pagePtr) || 842;

  return { pagePtr: cache.pagePtr, pageW: cache.pageW, pageH: cache.pageH };
}

/**
 * Renders the requested normalized page slice into `bitmapPtr`, including ALL annotations
 * (stamps, handwritten Ink signatures, digital signature appearances) AND AcroForm widgets!
 */
export function renderPdfiumSliceToBitmap(params: {
  pdfium: WrappedPdfiumModule;
  cache: PdfiumSessionCache;
  bitmapPtr: number;
  pagePtr: number;
  pageW: number;
  pageH: number;
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
  canvasW: number;
  canvasH: number;
}): void {
  const { pdfium, cache, bitmapPtr, pagePtr, pageW, pageH, scaleX, scaleY, offsetX, offsetY, canvasW, canvasH } =
    params;

  const matrixPtr = pdfium.pdfium.wasmExports.malloc(24);
  const clipPtr = pdfium.pdfium.wasmExports.malloc(16);

  try {
    const mod = pdfium.pdfium as any;
    const mBase = matrixPtr >> 2;
    mod.HEAPF32[mBase + 0] = scaleX;
    mod.HEAPF32[mBase + 1] = 0;
    mod.HEAPF32[mBase + 2] = 0;
    mod.HEAPF32[mBase + 3] = scaleY;
    mod.HEAPF32[mBase + 4] = offsetX;
    mod.HEAPF32[mBase + 5] = offsetY;

    const cBase = clipPtr >> 2;
    mod.HEAPF32[cBase + 0] = 0;
    mod.HEAPF32[cBase + 1] = 0;
    mod.HEAPF32[cBase + 2] = canvasW;
    mod.HEAPF32[cBase + 3] = canvasH;

    // 1. Render page content + ALL PDF Annotations (Stamps, Ink Signatures, Digital Signatures, FreeText)
    pdfium.FPDF_RenderPageBitmapWithMatrix(bitmapPtr, pagePtr, matrixPtr, clipPtr, FPDF_ANNOT);

    // 2. Render interactive AcroForm fields / Signature widgets (when present)
    if (cache.formHandle) {
      try {
        pdfium.FPDF_FFLDraw(
          cache.formHandle,
          bitmapPtr,
          pagePtr,
          Math.round(offsetX),
          Math.round(offsetY),
          Math.round(pageW * scaleX),
          Math.round(pageH * scaleY),
          0,
          FPDF_ANNOT
        );
      } catch {
        // Non-fatal fallback: base page + FPDF_ANNOT already rendered
      }
    }
  } finally {
    pdfium.pdfium.wasmExports.free(matrixPtr);
    pdfium.pdfium.wasmExports.free(clipPtr);
  }
}
