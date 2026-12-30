'use client';

import React, { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { createPortal } from 'react-dom';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { downloadDocument, cleanDisplayTitle } from '@/utils/documentUtils';
import DynamicPdfScrollPreview from '@/components/widgets/Vault/DynamicPdfScrollPreview';
import { extractPdfPages } from '@/utils/imageOptimizer';
import { useHardwareBack } from '@/hooks/useHardwareBack';

const CadDocumentViewer = dynamic(() => import('@/components/widgets/Vault/CadDocumentViewer'), {
  ssr: false,
  loading: () => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#93c5fd', gap: '12px' }}>
      <div style={{ width: '40px', height: '40px', border: '3px solid #3b82f6', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
      <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>טוען מנוע CAD...</span>
    </div>
  )
});

export interface ViewerDocument {
  id?: string;
  url: string;
  title?: string;
  type?: string;
  pages?: string[];
  thumbnailUrl?: string;
  [key: string]: any;
}

export interface UniversalViewerModalProps {
  /** Single document or array of documents */
  docs: ViewerDocument[];
  /** Starting index in docs array */
  initialIndex?: number;
  /** Modal close handler */
  onClose: () => void;
  /** Optional custom share handler */
  onShare?: (doc: ViewerDocument) => void;
  /** Optional custom download handler */
  onDownload?: (url: string, title?: string, doc?: ViewerDocument) => void;
  /** Optional handler to normalize legacy document to pages array in storage */
  onNormalizeDoc?: (docId: string, pages: string[]) => void;
  /** Optional handler when current document index changes */
  onIndexChange?: (newIndex: number) => void;
}

/**
 * UniversalViewerModal - Single Source of Truth for document & image viewing across SmartShare.
 * v2.5.9 Updates:
 * - Perfect vertical & horizontal centering for images and documents.
 * - Smooth touch swipe left/right (גרירה עם האצבע) between documents when zoomed out.
 * - Embedded inline PDF preview using responsive iframe.
 * - Multi-page documents render as a continuous vertical scroll ("מגילה רציפה") with CamScanner-grade badges.
 * - Single-page documents open instantly with smooth Pinch-to-Zoom.
 * - Clean decoupling: zero dependency on Vault or Finance plugins.
 */
export default function UniversalViewerModal({
  docs,
  initialIndex = 0,
  onClose,
  onShare,
  onDownload,
  onNormalizeDoc,
  onIndexChange
}: UniversalViewerModalProps) {
  const [currentIndex, setCurrentIndex] = useState<number>(initialIndex);
  const [mounted, setMounted] = useState(() => typeof window !== 'undefined');
  const [currentScale, setCurrentScale] = useState<number>(1);
  const [multiPageViewMode, setMultiPageViewMode] = useState<'page' | 'scroll'>('page');
  const [activeMultiPageIdx, setActiveMultiPageIdx] = useState<number>(0);
  const [isHdRendering, setIsHdRendering] = useState<boolean>(false);
  const [hdActiveDocIds, setHdActiveDocIds] = useState<Record<string, boolean>>({});
  const [hdPagesMap, setHdPagesMap] = useState<Record<string, string[]>>({});

  useEffect(() => {
    setActiveMultiPageIdx(0);
    if (onIndexChange) onIndexChange(currentIndex);
  }, [currentIndex, onIndexChange]);

  // Android / Galaxy Hardware Back Button closes the viewer cleanly (1 step back) instead of leaving the page
  useHardwareBack(true, onClose, 'universal_viewer');

  // Touch swipe handling
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchDeltaXRef = useRef<number>(0);

  useEffect(() => {
    setMounted(true);
    // Lock body scroll while viewer is open
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Adjacent Slide Pre-fetching (prev & next slides for instantaneous swiping at 60fps)
  useEffect(() => {
    if (!docs || docs.length === 0 || typeof window === 'undefined') return;

    const isPreloadableImg = (u?: string) =>
      Boolean(u && !/\.(pdf|dwf|dwfx|dwg|dxf|mp4|mov|webm)($|\?)/i.test(u));
    const urlsToPreload: string[] = [];
    if (currentIndex + 1 < docs.length) {
      const next = docs[currentIndex + 1];
      if (isPreloadableImg(next?.url)) urlsToPreload.push(next.url);
      if (Array.isArray(next?.pages)) {
        next.pages.forEach(p => { if (isPreloadableImg(p)) urlsToPreload.push(p); });
      }
    }
    if (currentIndex - 1 >= 0) {
      const prev = docs[currentIndex - 1];
      if (isPreloadableImg(prev?.url)) urlsToPreload.push(prev.url);
      if (Array.isArray(prev?.pages)) {
        prev.pages.forEach(p => { if (isPreloadableImg(p)) urlsToPreload.push(p); });
      }
    }

    urlsToPreload.forEach(src => {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
    });
  }, [currentIndex, docs]);

  if (!mounted || !docs || docs.length === 0) return null;

  const currentDoc = docs[currentIndex] || docs[0];
  if (!currentDoc) return null;

  const isVideoDoc = Boolean(
    currentDoc.type === 'video' ||
    /\.(mp4|mov|webm|m4v|3gp|mkv)($|\?)/i.test(currentDoc.url || '') ||
    /\.(mp4|mov|webm|m4v|3gp|mkv)$/i.test(currentDoc.title || currentDoc.name || '') ||
    currentDoc.url?.startsWith('data:video/')
  );

  const isCadDoc = !isVideoDoc && Boolean(
    /\.(dwg|dxf|dwf|dwfx)($|\?)/i.test(currentDoc.url || '') ||
    /\.(dwg|dxf|dwf|dwfx)$/i.test(currentDoc.title || '') ||
    currentDoc.type === 'cad' ||
    currentDoc.type === 'dwg' ||
    currentDoc.type === 'dxf' ||
    currentDoc.type === 'dwf' ||
    currentDoc.type === 'dwfx'
  );

  const isDocPdf = !isVideoDoc && !isCadDoc && Boolean(
    currentDoc.type === 'pdf' ||
    (currentDoc.url && currentDoc.url.toLowerCase().includes('.pdf')) ||
    currentDoc.url?.startsWith('data:application/pdf') ||
    (currentDoc.url && currentDoc.url.startsWith('blob:') && currentDoc.type !== 'image')
  );

  const hasPdfSource = Boolean(
    currentDoc.rawPdfUrl ||
    (currentDoc.url && currentDoc.url.toLowerCase().includes('.pdf')) ||
    currentDoc.url?.startsWith('data:application/pdf') ||
    currentDoc.downloadUrl?.toLowerCase().includes('.pdf') ||
    currentDoc.originalUrl?.toLowerCase().includes('.pdf')
  );

  const currentDocKey = currentDoc.id || currentDoc.url || String(currentIndex);
  const isHdActive = Boolean(hdActiveDocIds[currentDocKey]);

  // If HD version was generated in-memory, use it; otherwise use document's pages
  const effectivePages = hdPagesMap[currentDocKey] || (
    Array.isArray(currentDoc.pages)
      ? currentDoc.pages.filter(p => typeof p === 'string' && !p.toLowerCase().includes('.pdf') && !p.startsWith('data:application/pdf'))
      : []
  );

  // Filter out any pages that might accidentally be PDF URLs
  const validImagePages = effectivePages;

  // Ultra-HD trigger for any PDF source (even if already saved with 1200px preview pages)
  const handleToggleUltraHd = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (isHdRendering) return;

    if (isHdActive) {
      // Toggle back off
      setHdActiveDocIds(prev => ({ ...prev, [currentDocKey]: false }));
      return;
    }

    // Check if we already have HD pages cached in memory for this doc
    if (hdPagesMap[currentDocKey] && hdPagesMap[currentDocKey].length > 0) {
      setHdActiveDocIds(prev => ({ ...prev, [currentDocKey]: true }));
      return;
    }

    // Ultra-HD is exclusively for vector/digital PDFs that have a real PDF source file
    const pdfSource = (currentDoc.url?.toLowerCase().includes('.pdf') || currentDoc.url?.startsWith('data:application/pdf'))
      ? currentDoc.url
      : (currentDoc.rawPdfUrl || currentDoc.downloadUrl || currentDoc.originalUrl || (isDocPdf ? currentDoc.url : ''));

    if (!pdfSource) {
      return;
    }

    setIsHdRendering(true);
    try {
      // Render at 3200px Ultra-HD for crystal-clear CAD & plan reading
      const hdPages = await extractPdfPages(pdfSource, 3200, 0.90);
      if (hdPages && hdPages.length > 0) {
        setHdPagesMap(prev => ({ ...prev, [currentDocKey]: hdPages }));
        setHdActiveDocIds(prev => ({ ...prev, [currentDocKey]: true }));
        currentDoc.pages = hdPages;
        if (onNormalizeDoc && currentDoc.id) {
          onNormalizeDoc(currentDoc.id, hdPages);
        }
      }
    } catch (err) {
      console.warn('Failed to render Ultra-HD PDF pages:', err);
    } finally {
      setIsHdRendering(false);
    }
  };

  const isMultiPage = currentDoc.type !== 'image' && validImagePages.length > 1;

  const handlePrev = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (currentIndex > 0) {
      setCurrentIndex(prev => prev - 1);
      setCurrentScale(1);
    }
  };

  const handleNext = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (currentIndex < docs.length - 1) {
      setCurrentIndex(prev => prev + 1);
      setCurrentScale(1);
    }
  };

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    const rawPdfUrl = (currentDoc as any)?.rawPdfUrl;
    if (onDownload) {
      onDownload(rawPdfUrl || currentDoc.url, currentDoc.title, currentDoc);
    } else {
      downloadDocument(rawPdfUrl || currentDoc.url, currentDoc.title, {
        docType: currentDoc.type,
        rawPdfUrl,
        pages: currentDoc.pages,
      });
    }
  };

  const handleShare = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onShare) {
      onShare(currentDoc);
    } else if (navigator.share) {
      navigator.share({
        title: currentDoc.title || 'מסמך מ-MySpace',
        url: currentDoc.url
      }).catch(() => {});
    }
  };

  // Touch Swipe Handlers (Disabled completely for CAD drawings and interactive PDFs so pan/zoom never accidentally jumps)
  const onTouchStart = (e: React.TouchEvent) => {
    // Zero swipe jumping: CAD blueprints and multi-page vector documents require 100% stable touch pan/zoom
    if (isCadDoc || isDocPdf) {
      touchStartXRef.current = null;
      touchStartYRef.current = null;
      return;
    }

    if (e.touches.length === 1 && currentScale <= 1.05) {
      touchStartXRef.current = e.touches[0].clientX;
      touchStartYRef.current = e.touches[0].clientY;
      touchDeltaXRef.current = 0;
    } else {
      touchStartXRef.current = null;
      touchStartYRef.current = null;
    }
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (isCadDoc || isDocPdf) return;

    if (touchStartXRef.current !== null && e.touches.length === 1 && currentScale <= 1.05) {
      const currentX = e.touches[0].clientX;
      const currentY = e.touches[0].clientY;
      const deltaX = currentX - touchStartXRef.current;
      const deltaY = currentY - (touchStartYRef.current || 0);

      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        touchDeltaXRef.current = deltaX;
      }
    }
  };

  const onTouchEnd = () => {
    if (isCadDoc || isDocPdf) {
      touchStartXRef.current = null;
      touchStartYRef.current = null;
      touchDeltaXRef.current = 0;
      return;
    }

    if (touchStartXRef.current !== null && currentScale <= 1.05) {
      const deltaX = touchDeltaXRef.current;
      const swipeThreshold = 50; // px

      if (deltaX > swipeThreshold) {
        if (currentIndex > 0) {
          handlePrev();
        }
      } else if (deltaX < -swipeThreshold) {
        if (currentIndex < docs.length - 1) {
          handleNext();
        }
      }
    }
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    touchDeltaXRef.current = 0;
  };

  return createPortal(
    <div
      onClick={onClose}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.96)',
        zIndex: 2147483645,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        userSelect: 'none',
        overflow: 'hidden'
      }}
    >
      {/* Top Header Controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: 'max(12px, env(safe-area-inset-top))',
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.75rem 1rem',
          zIndex: 200010,
          pointerEvents: 'auto'
        }}
      >
        {/* Clean Header: Document Title (Sanitized & Free of Raw Filenames/Dates) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1, overflow: 'hidden' }}>
          <span
            style={{
              color: '#f8fafc',
              fontWeight: 700,
              fontSize: '1rem',
              minWidth: 0,
              flexShrink: 1,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {(() => {
              const cleaned = cleanDisplayTitle(currentDoc.title);
              return cleaned ? `#${currentIndex + 1} • ${cleaned}` : `#${currentIndex + 1} • מסמך`;
            })()}
          </span>
        </div>

        {/* Top Controls: Ultra-HD Button & Close */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {/* Direct Native PDF Open button (like Gmail / Drive) */}
          {(isDocPdf || currentDoc.rawPdfUrl) && (
            <button
              type="button"
              onClick={() => {
                const targetPdfUrl = currentDoc.rawPdfUrl || currentDoc.url;
                if (targetPdfUrl) {
                  window.open(targetPdfUrl, '_blank');
                }
              }}
              style={{
                background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                border: '1px solid rgba(255, 255, 255, 0.3)',
                color: '#ffffff',
                padding: '6px 12px',
                borderRadius: '16px',
                fontSize: '0.8rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                boxShadow: '0 2px 8px rgba(37, 99, 235, 0.4)'
              }}
              title="פתח במציג ה-PDF המקורי של המכשיר (Gmail style)"
            >
              <span>📑</span>
              <span>פתיחה מקורית</span>
            </button>
          )}

          {/* Close Button */}
          <button
            onClick={onClose}
            style={{
              background: 'rgba(255, 255, 255, 0.15)',
              backdropFilter: 'blur(6px)',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              color: 'white',
              width: '42px',
              height: '42px',
              borderRadius: '50%',
              fontSize: '1.2rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
              transition: 'transform 0.15s ease'
            }}
            title="סגור תצוגה"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Floating Zoom Percentage HUD Badge (PDF style) */}
      {Math.abs(currentScale - 1) > 0.05 && (
        <div
          style={{
            position: 'absolute',
            top: '64px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 200020,
            background: 'rgba(15, 23, 42, 0.88)',
            backdropFilter: 'blur(8px)',
            border: '1.5px solid rgba(255, 255, 255, 0.25)',
            borderRadius: '20px',
            padding: '4px 14px',
            color: '#ffffff',
            fontSize: '0.82rem',
            fontWeight: 800,
            boxShadow: '0 4px 15px rgba(0,0,0,0.45)',
            pointerEvents: 'none',
            letterSpacing: '0.02em',
            display: 'flex',
            alignItems: 'center',
            gap: '5px'
          }}
        >
          <span>🔍</span>
          <span>{Math.round(currentScale * 100)}%</span>
        </div>
      )}

      {/* Navigation Arrow: Previous Document (Only when not zoomed in, and NEVER on CAD documents where free panning takes priority) */}
      {currentIndex > 0 && currentScale <= 1.05 && !isCadDoc && (
        <button
          onClick={handlePrev}
          style={{
            position: 'absolute',
            left: '8px',
            top: '50%',
            transform: 'translateY(-50%)',
            background: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(4px)',
            color: 'rgba(255,255,255,0.85)',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            borderRadius: '50%',
            width: '36px',
            height: '36px',
            fontSize: '1.4rem',
            cursor: 'pointer',
            zIndex: 200010,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 2px 10px rgba(0,0,0,0.3)'
          }}
          title="מסמך קודם (או החלק ימינה)"
        >
          ‹
        </button>
      )}

      {/* Navigation Arrow: Next Document (Only when not zoomed in, and NEVER on CAD documents where free panning takes priority) */}
      {currentIndex < docs.length - 1 && currentScale <= 1.05 && !isCadDoc && (
        <button
          onClick={handleNext}
          style={{
            position: 'absolute',
            right: '8px',
            top: '50%',
            transform: 'translateY(-50%)',
            background: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(4px)',
            color: 'rgba(255,255,255,0.85)',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            borderRadius: '50%',
            width: '36px',
            height: '36px',
            fontSize: '1.4rem',
            cursor: 'pointer',
            zIndex: 200010,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 2px 10px rgba(0,0,0,0.3)'
          }}
          title="מסמך הבא (או החלק שמאלה)"
        >
          ›
        </button>
      )}

      {/* Main Content Area */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          height: '78vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative'
        }}
      >
        {(() => {
          // ── Case -1: Native Compressed Cloud Video (.mp4, .mov, .webm) ───────────
          if (isVideoDoc) {
            return (
              <div
                onTouchStart={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '0.75rem',
                }}
              >
                <video
                  key={currentDoc.url}
                  src={currentDoc.url}
                  poster={currentDoc.thumbnailUrl}
                  controls
                  playsInline
                  preload="metadata"
                  style={{
                    maxWidth: '100%',
                    maxHeight: '100%',
                    borderRadius: '14px',
                    background: '#000',
                    boxShadow: '0 20px 50px rgba(0,0,0,0.55)',
                  }}
                />
              </div>
            );
          }

          // ── Case 0: CAD Architecture / Engineering Drawings (.dwg, .dxf, .dwf, .dwfx) ───────────
          if (isCadDoc) {
            return (
              <div
                onTouchStart={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                style={{
                  width: '96%',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative'
                }}
              >
                <CadDocumentViewer
                  url={currentDoc.url}
                  filename={currentDoc.title || currentDoc.name || 'drawing.dwg'}
                />
              </div>
            );
          }

          // ── Case 1: PDF Document (ALWAYS stay in DynamicPdfScrollPreview so onPagesLoaded never unmounts it!) ──
          // Previously, checking `!hasRenderedPages` caused UniversalViewerModal to unmount DynamicPdfScrollPreview
          // right after `onPagesLoaded` populated `currentDoc.pages`, falling through to Case 3 and passing a WebP
          // image into a broken <iframe> fallback (huge unzoomable view + black screen in recordings!).
          const shouldPreferVectorPdf = Boolean(isDocPdf);
          if (shouldPreferVectorPdf) {
            return (
              <div
                style={{
                  width: '94%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative'
                }}
              >
                <DynamicPdfScrollPreview
                  url={currentDoc.rawPdfUrl || currentDoc.url}
                  title={currentDoc.title}
                  thumbnailUrl={currentDoc.thumbnailUrl && !currentDoc.thumbnailUrl.toLowerCase().includes('.pdf') ? currentDoc.thumbnailUrl : undefined}
                  onPagesLoaded={(loadedPages) => {
                    if (loadedPages.length >= (currentDoc.pages?.length || 0)) {
                      currentDoc.pages = loadedPages;
                      if (onNormalizeDoc && currentDoc.id) {
                        onNormalizeDoc(currentDoc.id, loadedPages);
                      }
                    }
                  }}
                />
              </div>
            );
          }

          // ── Case 2: Multi-Page Document (Page-by-Page A4 OR Continuous Scroll) ──
          if (isMultiPage && validImagePages.length > 1) {
            const safePageIdx = Math.max(0, Math.min(activeMultiPageIdx, validImagePages.length - 1));
            const isPageByPage = multiPageViewMode === 'page';
            const pagesToDisplay = isPageByPage
              ? [{ url: validImagePages[safePageIdx], idx: safePageIdx }]
              : validImagePages.map((url: string, idx: number) => ({ url, idx }));
            const isNativeScrollMode = !isPageByPage && currentScale <= 1.05;
            return (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  alignItems: isPageByPage ? 'center' : 'flex-start',
                  justifyContent: 'center',
                  overflowY: isNativeScrollMode ? 'auto' : 'hidden',
                  overflowX: 'hidden',
                  WebkitOverflowScrolling: 'touch',
                  touchAction: isNativeScrollMode ? 'pan-y pinch-zoom' : 'none'
                }}
              >
                <TransformWrapper
                  key={`multi-${currentIndex}-${multiPageViewMode}-${isPageByPage ? safePageIdx : 'all'}`}
                  initialScale={1}
                  minScale={1}
                  maxScale={30}
                  centerOnInit={true}
                  centerZoomedOut={true}
                  initialPositionX={0}
                  initialPositionY={0}
                  limitToBounds={true}
                  panning={{ disabled: isNativeScrollMode, velocityDisabled: true }}
                  trackPadPanning={{ velocityDisabled: true }}
                  doubleClick={{ mode: 'zoomIn', step: 0.5 }}
                  wheel={{ wheelDisabled: isNativeScrollMode, step: 0.2 }}
                  pinch={{ step: 5 }}
                  onTransform={(ref: any) => setCurrentScale(ref.state.scale)}
                >
                  {({ zoomIn, zoomOut, resetTransform }: any) => (
                    <>
                      <TransformComponent
                        wrapperStyle={{
                          width: '100%',
                          height: isNativeScrollMode ? 'auto' : '100%',
                          overflow: isNativeScrollMode ? 'visible' : 'hidden',
                          display: 'flex',
                          alignItems: isPageByPage ? 'center' : 'flex-start',
                          justifyContent: 'center'
                        }}
                        contentStyle={{
                          width: '100%',
                          minHeight: isNativeScrollMode ? 'auto' : '100%',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: isPageByPage ? 'center' : 'flex-start'
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: isPageByPage ? 'center' : 'flex-start',
                            gap: '16px',
                            padding: isPageByPage ? '0.5rem 0.5rem 4.5rem 0.5rem' : '1rem 0.5rem 6rem 0.5rem',
                            maxWidth: '900px',
                            width: '100%',
                            minHeight: '100%'
                          }}
                        >
                          {pagesToDisplay.map(({ url: pageUrl, idx: pageIdx }) => (
                            <div
                              key={pageIdx}
                              style={{
                                position: 'relative',
                                width: '100%',
                                display: 'flex',
                                justifyContent: 'center'
                              }}
                            >
                              <img
                                src={pageUrl}
                                alt={`עמוד ${pageIdx + 1}`}
                                loading={pageIdx < 3 ? 'eager' : 'lazy'}
                                decoding="async"
                                style={{
                                  maxWidth: '100%',
                                  maxHeight: '76vh',
                                  width: 'auto',
                                  height: 'auto',
                                  borderRadius: '10px',
                                  boxShadow: '0 8px 30px rgba(0, 0, 0, 0.65)',
                                  userSelect: 'none',
                                  border: '1px solid rgba(255, 255, 255, 0.08)',
                                  imageRendering: currentScale > 2.0 ? '-webkit-optimize-contrast' : 'auto'
                                }}
                              />
                              {/* CamScanner Page Badge */}
                              <div
                                style={{
                                  position: 'absolute',
                                  bottom: '8px',
                                  right: '10px',
                                  background: 'rgba(15, 23, 42, 0.72)',
                                  backdropFilter: 'blur(4px)',
                                  color: '#f8fafc',
                                  padding: '2px 8px',
                                  borderRadius: '10px',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  border: '1px solid rgba(255, 255, 255, 0.14)',
                                  boxShadow: '0 2px 4px rgba(0,0,0,0.25)',
                                  pointerEvents: 'none',
                                  zIndex: 10
                                }}
                              >
                                עמוד {pageIdx + 1} מתוך {validImagePages.length}
                              </div>
                            </div>
                          ))}
                        </div>
                      </TransformComponent>

                      {/* Floating Page-Mode Toggle + Page Navigation (Fixed Bottom-Right, mirrors Zoom Pill on Bottom-Left) */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          position: 'fixed',
                          bottom: '78px',
                          right: '16px',
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '4px 8px',
                          borderRadius: '20px',
                          background: 'rgba(15, 23, 42, 0.82)',
                          backdropFilter: 'blur(8px)',
                          border: '1px solid rgba(255, 255, 255, 0.22)',
                          boxShadow: '0 4px 15px rgba(0, 0, 0, 0.4)',
                          zIndex: 200030,
                          color: '#f8fafc',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            resetTransform();
                            setCurrentScale(1);
                            setMultiPageViewMode((m) => (m === 'page' ? 'scroll' : 'page'));
                          }}
                          style={{
                            border: 'none',
                            background: 'rgba(59, 130, 246, 0.28)',
                            color: '#93c5fd',
                            borderRadius: '14px',
                            padding: '4px 9px',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {isPageByPage ? '📜 גלילה' : '📄 עמוד-עמוד'}
                        </button>
                        {isPageByPage && (
                          <>
                            <button
                              type="button"
                              disabled={safePageIdx <= 0}
                              onClick={() => {
                                resetTransform();
                                setCurrentScale(1);
                                setActiveMultiPageIdx((i) => Math.max(0, i - 1));
                              }}
                              style={{
                                border: 'none',
                                background: 'rgba(255,255,255,0.12)',
                                color: safePageIdx <= 0 ? '#64748b' : '#ffffff',
                                borderRadius: '999px',
                                width: '26px',
                                height: '26px',
                                cursor: safePageIdx <= 0 ? 'default' : 'pointer',
                                fontWeight: 900,
                              }}
                            >
                              ›
                            </button>
                            <span dir="ltr" style={{ padding: '0 3px', fontSize: '0.72rem' }}>
                              {safePageIdx + 1}/{validImagePages.length}
                            </span>
                            <button
                              type="button"
                              disabled={safePageIdx >= validImagePages.length - 1}
                              onClick={() => {
                                resetTransform();
                                setCurrentScale(1);
                                setActiveMultiPageIdx((i) => Math.min(validImagePages.length - 1, i + 1));
                              }}
                              style={{
                                border: 'none',
                                background: 'rgba(255,255,255,0.12)',
                                color: safePageIdx >= validImagePages.length - 1 ? '#64748b' : '#ffffff',
                                borderRadius: '999px',
                                width: '26px',
                                height: '26px',
                                cursor: safePageIdx >= validImagePages.length - 1 ? 'default' : 'pointer',
                                fontWeight: 900,
                              }}
                            >
                              ‹
                            </button>
                          </>
                        )}
                      </div>

                      {/* Floating Quick-Zoom Action Controls (Fixed in viewport bottom-left margin so it NEVER scrolls with document megilah) */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          position: 'fixed',
                          bottom: '78px',
                          left: '16px',
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '4px 8px',
                          borderRadius: '20px',
                          background: 'rgba(15, 23, 42, 0.75)',
                          backdropFilter: 'blur(8px)',
                          border: '1px solid rgba(255, 255, 255, 0.22)',
                          boxShadow: '0 4px 15px rgba(0, 0, 0, 0.4)',
                          zIndex: 200030
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => zoomIn(0.35)}
                          title="הגדל זום"
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '50%',
                            background: 'transparent',
                            border: 'none',
                            color: '#ffffff',
                            fontSize: '1.05rem',
                            fontWeight: 800,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer'
                          }}
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => resetTransform()}
                          title="אחוז הגדלה (לחץ לאיפוס ל-100%)"
                          style={{
                            padding: '2px 5px',
                            borderRadius: '8px',
                            background: currentScale > 1.05 ? 'rgba(37, 99, 235, 0.75)' : 'rgba(255, 255, 255, 0.12)',
                            border: 'none',
                            color: '#ffffff',
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            userSelect: 'none'
                          }}
                        >
                          {Math.round(currentScale * 100)}%
                        </button>
                        <button
                          type="button"
                          onClick={() => zoomOut(0.35)}
                          title="הקטן זום"
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '50%',
                            background: 'transparent',
                            border: 'none',
                            color: '#ffffff',
                            fontSize: '1.05rem',
                            fontWeight: 800,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer'
                          }}
                        >
                          −
                        </button>
                      </div>
                    </>
                  )}
                </TransformWrapper>
              </div>
            );
          }

          // ── Case 3: Single Page Document (JPEG / WebP / Image) ─────────────
          const pageImage = validImagePages[0];
          const validThumb = currentDoc.thumbnailUrl && !currentDoc.thumbnailUrl.toLowerCase().includes('.pdf') && !currentDoc.thumbnailUrl.startsWith('data:application/pdf') ? currentDoc.thumbnailUrl : undefined;
          const validDirectUrl = !isDocPdf && currentDoc.url && !currentDoc.url.toLowerCase().includes('.pdf') && !currentDoc.url.startsWith('data:application/pdf') ? currentDoc.url : undefined;

          const imageTarget = pageImage || validDirectUrl || validThumb;

          // If document is a PDF and we don't have a pre-rendered image page, ALWAYS render DynamicPdfScrollPreview!
          if (isDocPdf && !pageImage) {
            return (
              <div
                style={{
                  width: '94%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative'
                }}
              >
                <DynamicPdfScrollPreview
                  url={currentDoc.url}
                  title={currentDoc.title}
                  thumbnailUrl={validThumb}
                  onPagesLoaded={(loadedPages) => {
                    currentDoc.pages = loadedPages;
                    if (onNormalizeDoc && currentDoc.id) {
                      onNormalizeDoc(currentDoc.id, loadedPages);
                    }
                  }}
                />
              </div>
            );
          }

          const fullUrl = imageTarget || validThumb || currentDoc.url;

          // Safe guard: If fullUrl is a PDF file, NEVER put it in <img>!
          if (isDocPdf || (fullUrl && (fullUrl.toLowerCase().includes('.pdf') || fullUrl.startsWith('data:application/pdf')))) {
            return (
              <div
                style={{
                  width: '94%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative'
                }}
              >
                <DynamicPdfScrollPreview
                  url={currentDoc.rawPdfUrl || currentDoc.url}
                  title={currentDoc.title}
                  thumbnailUrl={validThumb}
                  onPagesLoaded={(loadedPages) => {
                    currentDoc.pages = loadedPages;
                    if (onNormalizeDoc && currentDoc.id) {
                      onNormalizeDoc(currentDoc.id, loadedPages);
                    }
                  }}
                />
              </div>
            );
          }
          return (
            <div
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative'
              }}
            >
              <TransformWrapper
                key={`single-${currentIndex}`}
                initialScale={1}
                minScale={1}
                maxScale={30}
                centerOnInit={true}
                centerZoomedOut={true}
                limitToBounds={true}
                panning={{ velocityDisabled: true }}
                doubleClick={{ mode: 'zoomIn', step: 0.5 }}
                wheel={{ step: 0.2 }}
                pinch={{ step: 5 }}
                onTransform={(ref: any) => {
                  setCurrentScale(ref.state.scale);
                }}
              >
                {({ zoomIn, zoomOut, resetTransform }: any) => (
                  <>
                    <TransformComponent
                      wrapperStyle={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                      contentStyle={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        position: 'relative'
                      }}
                    >
                      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {validThumb && validThumb !== fullUrl && (
                          <img
                            src={validThumb}
                            alt=""
                            aria-hidden="true"
                            style={{
                              maxWidth: '92vw',
                              maxHeight: '76vh',
                              width: 'auto',
                              height: 'auto',
                              objectFit: 'contain',
                              borderRadius: '10px',
                              filter: 'blur(8px)',
                              position: 'absolute',
                              top: 0,
                              left: 0,
                              right: 0,
                              bottom: 0,
                              margin: 'auto',
                              opacity: 0.8
                            }}
                          />
                        )}
                        <img
                          src={fullUrl || validThumb}
                          alt={currentDoc.title || 'מסמך'}
                          loading="eager"
                          decoding="sync"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                            const parent = e.currentTarget.parentElement;
                            if (parent && !parent.querySelector('.doc-fallback-error')) {
                              const errorDiv = document.createElement('div');
                              errorDiv.className = 'doc-fallback-error';
                              errorDiv.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:2rem;color:#f8fafc;text-align:center;';
                              errorDiv.innerHTML = '<span style="font-size:3.5rem;">📑</span><div style="font-size:1.05rem;font-weight:700;">לא ניתן לטעון תצוגה מקדימה</div><div style="font-size:0.82rem;color:#94a3b8;max-width:320px;">הקובץ המקורי שמור. ניתן להוריד אותו לצפייה מלאה.</div>';
                              parent.appendChild(errorDiv);
                            }
                          }}
                          style={{
                            maxWidth: '92vw',
                            maxHeight: '76vh',
                            width: 'auto',
                            height: 'auto',
                            objectFit: 'contain',
                            borderRadius: '10px',
                            boxShadow: '0 8px 30px rgba(0, 0, 0, 0.65)',
                            userSelect: 'none',
                            border: '1px solid rgba(255, 255, 255, 0.08)',
                            imageRendering: currentScale > 2.0 ? '-webkit-optimize-contrast' : 'auto',
                            position: 'relative',
                            zIndex: 2
                          }}
                        />
                      </div>
                    </TransformComponent>

                    {/* Floating Quick-Zoom Action Controls (Compact horizontal pill in bottom-left margin so document text is never obstructed) */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: 'absolute',
                        bottom: '68px',
                        left: '12px',
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 6px',
                        borderRadius: '20px',
                        background: 'rgba(15, 23, 42, 0.55)',
                        backdropFilter: 'blur(6px)',
                        border: '1px solid rgba(255, 255, 255, 0.18)',
                        zIndex: 200020
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => zoomIn(0.35)}
                        title="הגדל זום"
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '50%',
                          background: 'transparent',
                          border: 'none',
                          color: '#ffffff',
                          fontSize: '1.05rem',
                          fontWeight: 800,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer'
                        }}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => resetTransform()}
                        title="אחוז הגדלה (לחץ לאיפוס ל-100%)"
                        style={{
                          padding: '2px 5px',
                          borderRadius: '8px',
                          background: currentScale > 1.05 ? 'rgba(37, 99, 235, 0.75)' : 'rgba(255, 255, 255, 0.12)',
                          border: 'none',
                          color: '#ffffff',
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          userSelect: 'none'
                        }}
                      >
                        {Math.round(currentScale * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() => zoomOut(0.35)}
                        title="הקטן זום"
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '50%',
                          background: 'transparent',
                          border: 'none',
                          color: '#ffffff',
                          fontSize: '1.05rem',
                          fontWeight: 800,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer'
                        }}
                      >
                        −
                      </button>
                    </div>
                  </>
                )}
              </TransformWrapper>
            </div>
          );
        })()}
      </div>

      {/* Bottom Floating Action Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          bottom: 'max(20px, env(safe-area-inset-bottom))',
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          gap: '1rem',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 200010,
          background: 'rgba(30, 41, 59, 0.88)',
          backdropFilter: 'blur(10px)',
          padding: '0.5rem 1.25rem',
          borderRadius: '30px',
          border: '1px solid rgba(255, 255, 255, 0.18)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          maxWidth: '90vw'
        }}
      >
        <button
          onClick={handleDownload}
          style={{
            background: 'transparent',
            color: 'white',
            border: 'none',
            padding: '0.45rem 1rem',
            borderRadius: '20px',
            fontWeight: 700,
            fontSize: '0.92rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            transition: 'background 0.2s',
            whiteSpace: 'nowrap'
          }}
        >
          <span>⬇️ הורדה</span>
        </button>

        <div style={{ width: '1px', height: '20px', background: 'rgba(255,255,255,0.25)' }} />

        <button
          onClick={handleShare}
          style={{
            background: '#10b981',
            color: 'white',
            border: 'none',
            padding: '0.45rem 1.2rem',
            borderRadius: '20px',
            fontWeight: 800,
            fontSize: '0.92rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            boxShadow: '0 2px 8px rgba(16, 185, 129, 0.35)',
            whiteSpace: 'nowrap'
          }}
        >
          <span>📤 שתף</span>
        </button>
      </div>
    </div>,
    document.body
  );
}
