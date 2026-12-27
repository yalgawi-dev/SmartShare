import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  shareDocument,
  downloadDocument,
  preparePdfShareFile,
  ShareMode,
  ShareProgressInfo,
  formatFileSize,
} from '@/utils/documentUtils';
import { APP_VERSION } from '@/constants/version';

export interface ShareChoiceDoc {
  url: string;
  rawPdfUrl?: string;
  title?: string;
  pages?: string[];
  type?: string;
  thumbnailUrl?: string;
}

interface ShareChoiceModalProps {
  isOpen: boolean;
  doc: ShareChoiceDoc | null;
  onClose: () => void;
}

/**
 * ShareChoiceModal - Single Source of Truth for document share format selection
 * Conforms to Rule 2 & 4 (DRY Principle): Used by both ShelfTimeline and DocumentsWidget.
 * Includes a live visual preview of the first page, instant RAM/IndexedDB + Edge-streaming
 * PDF prefetching so `navigator.share({ files })` runs synchronously inside the user gesture (0ms).
 */
export default function ShareChoiceModal({ isOpen, doc, onClose }: ShareChoiceModalProps) {
  const [isSharing, setIsSharing] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [shareDiagCode, setShareDiagCode] = useState<string | null>(null);
  const [readyFiles, setReadyFiles] = useState<File[] | null>(null);
  const [prefetchProgress, setPrefetchProgress] = useState<ShareProgressInfo | null>(null);
  const [isPrefetching, setIsPrefetching] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const prefetchPromiseRef = useRef<Promise<File | null> | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const effectivePdfUrl = doc?.rawPdfUrl || doc?.url || '';
  const isPdf = Boolean(
    doc && (
      Boolean(doc.rawPdfUrl) ||
      (doc.url && doc.url.toLowerCase().includes('.pdf')) ||
      doc.type === 'pdf' ||
      doc.url?.startsWith('data:application/pdf')
    )
  );

  // Instant background prefetch for native PDFs (RAM/IndexedDB cache <30ms, or fast Edge streaming)
  // so clicking "מסמך PDF תקני" fires navigator.share({ files }) synchronously with 0ms delay!
  useEffect(() => {
    if (!isOpen || !doc) return;
    setImgError(false);
    setIsSharing(false);
    setShareError(null);
    setShareDiagCode(null);
    setReadyFiles(null);
    setPrefetchProgress(null);
    setDownloading(false);
    prefetchPromiseRef.current = null;

    if (!isPdf || !effectivePdfUrl) {
      setIsPrefetching(false);
      return;
    }

    const controller = new AbortController();
    setIsPrefetching(true);

    const promise = preparePdfShareFile(effectivePdfUrl, doc.title, {
      signal: controller.signal,
      onProgress: (info) => {
        if (!controller.signal.aborted) {
          setPrefetchProgress(info);
        }
      },
    })
      .then((file) => {
        if (!controller.signal.aborted) {
          setReadyFiles([file]);
          setIsPrefetching(false);
        }
        return file;
      })
      .catch((err: any) => {
        if (!controller.signal.aborted) {
          setIsPrefetching(false);
          console.warn('Background PDF prefetch failed (will retry on tap):', err);
        }
        return null;
      });

    prefetchPromiseRef.current = promise;

    return () => {
      controller.abort();
      prefetchPromiseRef.current = null;
    };
  }, [isOpen, effectivePdfUrl, isPdf, doc?.title]);

  if (!isOpen || !doc || !mounted) return null;

  const nonPdfImagePages = Array.isArray(doc.pages)
    ? doc.pages.filter((p) => p && !p.toLowerCase().includes('.pdf') && !p.startsWith('data:application/pdf'))
    : [];
  const hasMultiplePages = Array.isArray(doc.pages) && doc.pages.length > 1;
  const hasImagePagesForConversion = !isPdf || nonPdfImagePages.length > 0;
  const previewUrl = doc.thumbnailUrl || (nonPdfImagePages.length > 0 ? nonPdfImagePages[0] : doc.url);

  const shareDirectLink = async () => {
    const linkToShare = effectivePdfUrl || doc.url;
    if (!linkToShare) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: doc.title || 'מסמך', url: linkToShare });
        onClose();
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(linkToShare);
        setShareError('הקישור הועתק ללוח — ניתן להדביק ולשלוח בוואטסאפ או במייל.');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.error('Link share failed', err);
      }
    }
  };

  const handleInstantShareReadyFiles = async (filesOverride?: File[]) => {
    const targetFiles = filesOverride || readyFiles;
    if (!targetFiles || targetFiles.length === 0) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: targetFiles })) {
        await navigator.share({ files: targetFiles, title: targetFiles[0].name });
        onClose();
        return;
      }
      setShareDiagCode(`canShare=false (${formatFileSize(targetFiles[0].size)})`);
      setShareError('הדפדפן במכשיר זה מגביל שיתוף ישיר של קובץ בגודל זה — ניתן לשתף קישור ישיר או להוריד למכשיר בלחיצה אחת.');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        onClose();
      } else {
        console.error('Instant share failed', err);
        const totalSize = formatFileSize(targetFiles.reduce((s, f) => s + f.size, 0));
        setShareDiagCode(`${err?.name || 'Error'}: ${String(err?.message || '').slice(0, 60)} (${totalSize})`);
        setShareError('המכשיר לא פתח את שיתוף הקובץ הישיר (ייתכן מגבלת גודל בדפדפן). ניתן לשתף קישור ישיר או להוריד למכשיר.');
      }
    }
  };

  const handleShare = async (mode: ShareMode) => {
    setShareError(null);
    setShareDiagCode(null);

    // ⚡ ZERO-LATENCY PATH: For native PDF already prefetched into RAM, fire navigator.share synchronously
    // inside the exact click gesture so mobile browsers NEVER expire the user gesture!
    if (isPdf && (mode === 'pdf_pages' || mode === 'pdf_scroll') && readyFiles && readyFiles.length > 0) {
      await handleInstantShareReadyFiles(readyFiles);
      return;
    }

    setIsSharing(true);
    try {
      let preloaded: File[] | undefined = undefined;
      if (isPdf && (mode === 'pdf_pages' || mode === 'pdf_scroll') && prefetchPromiseRef.current) {
        const prefetchedFile = await prefetchPromiseRef.current;
        if (prefetchedFile) {
          preloaded = [prefetchedFile];
          setReadyFiles(preloaded);
        }
      }

      await shareDocument(isPdf ? effectivePdfUrl : doc.url, doc.title, {
        mode,
        docType: isPdf ? 'pdf' : doc.type,
        pages: isPdf && (mode === 'open_album' || mode === 'open_scroll' || mode === 'open_image')
          ? (nonPdfImagePages.length > 0 ? nonPdfImagePages : doc.pages)
          : doc.pages,
        preloadedFiles: preloaded,
        onProgress: (info) => setPrefetchProgress(info),
        onReady: () => {
          // Native share sheet is opening
        },
      });
      setIsSharing(false);
      onClose();
    } catch (err: any) {
      setIsSharing(false);
      if (err?.name === 'AbortError' || err?.originalName === 'AbortError') {
        onClose();
      } else if (err?.isGestureExpired && Array.isArray(err?.preparedFiles) && err.preparedFiles.length > 0) {
        // File finished downloading after the 5s gesture window — now cached in RAM for instant 1-tap share!
        setReadyFiles(err.preparedFiles);
        setShareError(null);
        setShareDiagCode(null);
      } else {
        console.error('Share failed', err);
        if (Array.isArray(err?.preparedFiles) && err.preparedFiles.length > 0) {
          setReadyFiles(err.preparedFiles);
        }
        const stage = err?.stage || 'unknown';
        const code = err?.originalName || err?.name || 'Error';
        const detail = String(err?.message || '').slice(0, 70);
        setShareDiagCode(`${stage} · ${code}${detail ? ` (${detail})` : ''}`);

        if (stage === 'download') {
          setShareError('הורדת הקובץ מהענן נקטעה באמצע. נסה שוב או הורד/שתף קישור ישיר למטה.');
        } else if (stage === 'convert') {
          setShareError('עיבוד התמונות לשיתוף נכשל. ניתן לשתף כ-PDF מקורי או להוריד למכשיר.');
        } else {
          setShareError('הדפדפן לא פתח את תפריט השיתוף הישיר לקובץ זה. ניתן לשתף שוב, לשלוח קישור או להוריד למכשיר.');
        }
      }
    }
  };

  const handleDirectDownload = async () => {
    setDownloading(true);
    try {
      if (readyFiles && readyFiles.length > 0) {
        const f = readyFiles[0];
        const objUrl = URL.createObjectURL(f);
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = f.name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
      } else {
        await downloadDocument(isPdf ? effectivePdfUrl : doc.url, doc.title, {
          asPdf: true,
          docType: isPdf ? 'pdf' : doc.type,
          rawPdfUrl: doc.rawPdfUrl,
          pages: doc.pages,
          onProgress: (info) => setPrefetchProgress(info),
        });
      }
    } catch (e) {
      console.error('Direct download failed', e);
    } finally {
      setDownloading(false);
    }
  };

  return createPortal(
    <div 
      onClick={onClose}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(15,23,42,0.75)',
        backdropFilter: 'blur(6px)',
        zIndex: 300000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        userSelect: 'none'
      }}
    >
      <div 
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'white',
          borderRadius: '24px',
          padding: '1.5rem',
          maxWidth: '400px',
          width: '100%',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 25px 50px rgba(0,0,0,0.3)',
          textAlign: 'center',
          direction: 'rtl'
        }}
      >
        {/* Header with Title and Prominent Visual Version Badge (Rule 15) */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
          <h3 style={{ margin: 0, fontSize: '1.25rem', color: '#1e293b', fontWeight: 'bold' }}>
            {doc.title ? doc.title : 'שיתוף מסמך'}
          </h3>
          <span style={{ 
            background: '#2563eb', 
            color: 'white', 
            padding: '2px 8px', 
            borderRadius: '8px', 
            fontSize: '0.75rem', 
            fontWeight: 800,
            boxShadow: '0 2px 6px rgba(37, 99, 235, 0.4)',
            letterSpacing: '0.5px'
          }}>
            {APP_VERSION}
          </span>
        </div>
        <p style={{ margin: '0 0 1rem 0', fontSize: '0.82rem', color: '#64748b' }}>
          קובץ PDF תקני (ISO 32000) עם תצוגה מקדימה בוואטסאפ:
        </p>

        {/* Visual Preview Card of Page 1 */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.25rem' }}>
          <div style={{
            position: 'relative',
            width: '130px',
            height: '170px',
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
            border: '2px solid #e2e8f0',
            background: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '0.5rem'
          }}>
            {!isPdf && previewUrl && !imgError && !previewUrl.toLowerCase().includes('.pdf') && !previewUrl.startsWith('data:application/pdf') ? (
              <img 
                src={previewUrl} 
                alt="תצוגה מקדימה של דף 1"
                loading="eager"
                crossOrigin="anonymous"
                style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#ffffff' }}
                onError={() => setImgError(true)}
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem', color: '#ef4444' }}>
                <span style={{ fontSize: '3rem' }}>📄</span>
                <span style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>
                  {isPdf ? 'קובץ PDF' : 'מסמך'}
                </span>
              </div>
            )}
            
            {hasMultiplePages && (
              <div style={{
                position: 'absolute',
                bottom: '6px',
                right: '6px',
                background: 'rgba(15,23,42,0.85)',
                color: 'white',
                fontSize: '0.65rem',
                fontWeight: 'bold',
                padding: '3px 8px',
                borderRadius: '8px',
                backdropFilter: 'blur(2px)'
              }}>
                📜 {doc.pages!.length} עמודים
              </div>
            )}
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', color: '#2563eb', fontWeight: 'bold' }}>
            <span>✓</span> תצוגה מקדימה: עמוד A4 תקני (דף ראשון)
          </div>
        </div>

        {isPdf && isPrefetching && !readyFiles && !shareError && (
          <div style={{
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: '14px',
            padding: '0.7rem 0.85rem',
            marginBottom: '1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 800, color: '#1d4ed8' }}>
              <span>☁️ טוען קובץ לשיתוף מהיר...</span>
              <span>
                {prefetchProgress?.percent !== null && prefetchProgress?.percent !== undefined
                  ? `${prefetchProgress.percent}%`
                  : (prefetchProgress?.loadedBytes ? formatFileSize(prefetchProgress.loadedBytes) : '')}
              </span>
            </div>
            <div style={{ width: '100%', height: '6px', background: '#dbeafe', borderRadius: '999px', overflow: 'hidden' }}>
              <div style={{
                width: `${prefetchProgress?.percent ?? 15}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #2563eb, #3b82f6)',
                borderRadius: '999px',
                transition: 'width 0.2s ease',
              }} />
            </div>
            {prefetchProgress && prefetchProgress.loadedBytes > 0 && (
              <div style={{ fontSize: '0.7rem', color: '#475569' }}>
                {formatFileSize(prefetchProgress.loadedBytes)}
                {prefetchProgress.totalBytes > 0 ? ` מתוך ${formatFileSize(prefetchProgress.totalBytes)}` : ''}
              </div>
            )}
          </div>
        )}

        {readyFiles && readyFiles.length > 0 && !shareError && (
          <div style={{
            background: '#f0fdf4',
            border: '1.5px solid #22c55e',
            borderRadius: '14px',
            padding: '0.85rem',
            marginBottom: '1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}>
            <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#15803d' }}>
              ✅ הקובץ מוכן לשיתוף מיידי ({formatFileSize(readyFiles.reduce((s, f) => s + f.size, 0))})!
            </div>
            <button
              type="button"
              onClick={() => void handleInstantShareReadyFiles()}
              style={{
                width: '100%',
                padding: '0.82rem',
                borderRadius: '12px',
                border: 'none',
                backgroundColor: '#16a34a',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.94rem',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(22, 163, 74, 0.35)',
              }}
            >
              📤 שתף קובץ עכשיו (וואטסאפ / מייל)
            </button>
            <div style={{ display: 'flex', gap: '0.45rem' }}>
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDirectDownload()}
                style={{
                  flex: 1,
                  padding: '0.55rem',
                  borderRadius: '10px',
                  border: '1px solid #86efac',
                  backgroundColor: '#ffffff',
                  color: '#166534',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                {downloading ? '⏳ מוריד...' : '⬇️ הורד למכשיר'}
              </button>
              <button
                type="button"
                onClick={() => void shareDirectLink()}
                style={{
                  flex: 1,
                  padding: '0.55rem',
                  borderRadius: '10px',
                  border: '1px solid #86efac',
                  backgroundColor: '#ffffff',
                  color: '#166534',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                🔗 שתף קישור
              </button>
            </div>
          </div>
        )}

        {shareError && (
          <div style={{
            background: '#fef2f2',
            color: '#b91c1c',
            border: '1px solid #fecaca',
            borderRadius: '12px',
            padding: '0.75rem',
            marginBottom: '1rem',
            fontSize: '0.82rem',
            lineHeight: '1.4',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
          }}>
            <div>{shareError}</div>
            {shareDiagCode && (
              <div style={{ fontSize: '0.68rem', color: '#991b1b', opacity: 0.78, fontFamily: 'monospace', direction: 'ltr' }}>
                {shareDiagCode}
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {readyFiles && readyFiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleInstantShareReadyFiles()}
                  style={{
                    flex: '1 1 100%',
                    padding: '0.6rem',
                    borderRadius: '10px',
                    border: 'none',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  📤 נסה שיתוף שוב
                </button>
              )}
              <button
                type="button"
                onClick={() => void shareDirectLink()}
                style={{
                  flex: 1,
                  padding: '0.55rem',
                  borderRadius: '10px',
                  border: '1px solid #fca5a5',
                  backgroundColor: '#ffffff',
                  color: '#991b1b',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                🔗 שתף קישור
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDirectDownload()}
                style={{
                  flex: 1,
                  padding: '0.55rem',
                  borderRadius: '10px',
                  border: '1px solid #fca5a5',
                  backgroundColor: '#ffffff',
                  color: '#991b1b',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                {downloading ? '⏳ מוריד...' : '⬇️ הורד למכשיר'}
              </button>
            </div>
          </div>
        )}

        {isSharing ? (
          <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ width: '36px', height: '36px', border: '3.5px solid #e2e8f0', borderTopColor: '#2563eb', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
            <span style={{ fontSize: '0.9rem', color: '#2563eb', fontWeight: 'bold' }}>
              {prefetchProgress && prefetchProgress.percent !== null && prefetchProgress.percent < 100
                ? `מוריד קובץ לשיתוף... ${prefetchProgress.percent}%`
                : 'מפיק קובץ PDF תקני לשיתוף...'}
            </span>
            {prefetchProgress && prefetchProgress.loadedBytes > 0 && (
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                {formatFileSize(prefetchProgress.loadedBytes)}
                {prefetchProgress.totalBytes > 0 ? ` / ${formatFileSize(prefetchProgress.totalBytes)}` : ''}
              </span>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            
            {isPdf && !hasImagePagesForConversion ? (
              <>
                {/* NATIVE PDF PRIMARY OPTION */}
                <button
                  type="button"
                  onClick={() => handleShare('pdf_pages')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.85rem 1rem',
                    borderRadius: '16px',
                    border: '2px solid #3b82f6',
                    background: '#eff6ff',
                    cursor: 'pointer',
                    textAlign: 'right',
                    position: 'relative',
                    boxShadow: '0 4px 12px rgba(59, 130, 246, 0.15)'
                  }}
                >
                  <div style={{ fontSize: '2rem' }}>📄</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: '800', fontSize: '0.95rem', color: '#1d4ed8' }}>
                        שתף קובץ PDF מקורי
                      </span>
                      <span style={{ fontSize: '0.65rem', background: '#2563eb', color: 'white', padding: '1px 6px', borderRadius: '6px', fontWeight: 'bold' }}>
                        {readyFiles ? 'מוכן ⚡' : 'תקן מומלץ'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#1e40af', marginTop: '2px' }}>
                      שיתוף ישיר של קובץ ה-PDF המקורי לוואטסאפ, מייל או כל אפליקציה
                    </div>
                  </div>
                </button>

                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => void shareDirectLink()}
                    style={{
                      flex: 1,
                      padding: '0.75rem',
                      borderRadius: '14px',
                      border: '1.5px solid #cbd5e1',
                      background: '#f8fafc',
                      color: '#1e293b',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    🔗 שתף קישור ישיר
                  </button>
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={() => void handleDirectDownload()}
                    style={{
                      flex: 1,
                      padding: '0.75rem',
                      borderRadius: '14px',
                      border: '1.5px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#1e293b',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    {downloading ? '⏳ מוריד...' : '⬇️ הורד למכשיר'}
                  </button>
                </div>
              </>
            ) : hasMultiplePages ? (
              <>
                {/* OPTION 1: ISO 32000 A4 Pages PDF (CamScanner Standard) */}
                <button
                  type="button"
                  onClick={() => handleShare('pdf_pages')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.85rem 1rem',
                    borderRadius: '16px',
                    border: '2px solid #3b82f6',
                    background: '#eff6ff',
                    cursor: 'pointer',
                    textAlign: 'right',
                    position: 'relative',
                    boxShadow: '0 4px 12px rgba(59, 130, 246, 0.15)'
                  }}
                >
                  <div style={{ fontSize: '2rem' }}>📄</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: '800', fontSize: '0.95rem', color: '#1d4ed8' }}>
                        מסמך PDF תקני (עמודי A4)
                      </span>
                      <span style={{ fontSize: '0.65rem', background: '#2563eb', color: 'white', padding: '1px 6px', borderRadius: '6px', fontWeight: 'bold' }}>
                        {readyFiles ? 'מוכן ⚡' : 'תקן מומלץ'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#1e40af', marginTop: '2px' }}>
                      קובץ PDF אמיתי בחלוקה לעמודי A4 תקניים (תקן CamScanner) עם תצוגה מקדימה בוואטסאפ
                    </div>
                  </div>
                </button>

                {/* OPTION 2: Separate Open Images (WhatsApp Album) */}
                <button
                  type="button"
                  onClick={() => handleShare('open_album')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.85rem 1rem',
                    borderRadius: '16px',
                    border: '1.5px solid #cbd5e1',
                    background: '#f8fafc',
                    cursor: 'pointer',
                    textAlign: 'right'
                  }}
                >
                  <div style={{ fontSize: '1.8rem' }}>🗂️</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 'bold', fontSize: '0.95rem', color: '#1e293b' }}>
                      דפים נפרדים (תמונות פתוחות / אלבום)
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      שיתוף כל דף כתמונה נפרדת ופתוחה בוואטסאפ (ללא חיבור למגילה)
                    </div>
                  </div>
                </button>

                {/* OPTION 3: Single-Page Continuous Scroll PDF */}
                <button
                  type="button"
                  onClick={() => handleShare('pdf_scroll')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.85rem 1rem',
                    borderRadius: '16px',
                    border: '1.5px solid #cbd5e1',
                    background: '#f8fafc',
                    cursor: 'pointer',
                    textAlign: 'right'
                  }}
                >
                  <div style={{ fontSize: '1.8rem' }}>📜</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 'bold', fontSize: '0.95rem', color: '#1e293b' }}>
                      קובץ PDF רציף (מותאם לדף A4 יחיד)
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      התאמה מלאה של כל המסמך לעמוד PDF תקני אחד
                    </div>
                  </div>
                </button>

                {/* OPTION 4: Continuous Image fallback */}
                <button
                  type="button"
                  onClick={() => handleShare('open_scroll')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.85rem 1rem',
                    borderRadius: '16px',
                    border: '1.5px solid #e2e8f0',
                    background: '#ffffff',
                    cursor: 'pointer',
                    textAlign: 'right'
                  }}
                >
                  <div style={{ fontSize: '1.8rem' }}>🖼️</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 'bold', fontSize: '0.95rem', color: '#475569' }}>
                      תמונת מגילה מקורית (JPEG רציף)
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      שמירה או שיתוף של כל העמודים כתמונה רציפה אחת
                    </div>
                  </div>
                </button>
              </>
            ) : (
              <>
                {/* SINGLE PAGE OPTION 1: ISO 32000 A4 PDF */}
                <button
                  type="button"
                  onClick={() => handleShare('pdf_pages')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.85rem 1rem',
                    borderRadius: '16px',
                    border: '2px solid #3b82f6',
                    background: '#eff6ff',
                    cursor: 'pointer',
                    textAlign: 'right',
                    position: 'relative',
                    boxShadow: '0 4px 12px rgba(59, 130, 246, 0.15)'
                  }}
                >
                  <div style={{ fontSize: '2rem' }}>📄</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: '800', fontSize: '0.95rem', color: '#1d4ed8' }}>
                        מסמך PDF תקני (עמוד A4)
                      </span>
                      <span style={{ fontSize: '0.65rem', background: '#2563eb', color: 'white', padding: '1px 6px', borderRadius: '6px', fontWeight: 'bold' }}>
                        {readyFiles ? 'מוכן ⚡' : 'תקן מומלץ'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#1e40af', marginTop: '2px' }}>
                      קובץ PDF אמיתי בתקן ISO עם תצוגה מקדימה בוואטסאפ ובכל קוראי ה-PDF
                    </div>
                  </div>
                </button>

                {/* SINGLE PAGE OPTION 2: Image fallback */}
                <button
                  type="button"
                  onClick={() => handleShare('open_image')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.85rem 1rem',
                    borderRadius: '16px',
                    border: '1.5px solid #e2e8f0',
                    background: '#ffffff',
                    cursor: 'pointer',
                    textAlign: 'right'
                  }}
                >
                  <div style={{ fontSize: '1.8rem' }}>🖼️</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 'bold', fontSize: '0.95rem', color: '#475569' }}>
                      תמונה מקורית (JPEG)
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      שמירה או שיתוף כקובץ תמונה ישיר
                    </div>
                  </div>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              style={{
                marginTop: '0.5rem',
                padding: '0.6rem',
                background: 'transparent',
                border: 'none',
                color: '#94a3b8',
                fontSize: '0.85rem',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              ביטול
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
