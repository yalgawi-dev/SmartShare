'use client';
import React, { useState, useEffect, useRef } from 'react';
import { getCachedPdfBytes, setCachedPdfBytes } from '@/utils/imageOptimizer';
import 'dwf-viewer/styles.css';

interface CadDocumentViewerProps {
  url: string;
  filename?: string;
}

/**
 * CadDocumentViewer - Lazy-loaded client-side CAD engine for DWG, DXF, DWF & DWFx.
 * 100% Free, Zero-Server, runs via WebAssembly and HTML5 Canvas / WebGL.
 * Features IndexedDB binary caching for instant re-opening without re-downloading.
 */
export default function CadDocumentViewer({ url, filename = 'drawing.dwg' }: CadDocumentViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingStage, setLoadingStage] = useState<string>('טוען שרטוט הנדסי...');
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeLayers, setActiveLayers] = useState<{ name: string; visible: boolean; color?: string }[]>([]);
  const [showLayerDrawer, setShowLayerDrawer] = useState(false);
  const [currentTool, setCurrentTool] = useState<'pan' | 'measure' | 'select'>('pan');
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const viewerRef = useRef<any>(null);

  const lowerName = filename.toLowerCase();
  const decodedUrlLower = (() => {
    try {
      return decodeURIComponent(url || '').toLowerCase();
    } catch {
      return (url || '').toLowerCase();
    }
  })();
  const isDwfByNameOrUrl =
    lowerName.endsWith('.dwf') ||
    lowerName.endsWith('.dwfx') ||
    /\.dwfx?($|\?|&)/i.test(decodedUrlLower);

  useEffect(() => {
    let isCancelled = false;
    const activeAbort = new AbortController();

    const fetchWithProgress = async (targetUrl: string): Promise<ArrayBuffer> => {
      const timeoutId = setTimeout(() => activeAbort.abort(), 35000);
      try {
        const res = await fetch(targetUrl, { signal: activeAbort.signal });
        if (!res.ok) throw new Error(`שגיאה בהורדת קובץ השרטוט (${res.status})`);
        const total = Number(res.headers.get('content-length') || 0);
        if (!res.body || typeof res.body.getReader !== 'function') {
          return await res.arrayBuffer();
        }
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (isCancelled) {
            reader.cancel().catch(() => {});
            throw new Error('בוטל');
          }
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            if (total > 0) {
              const pct = Math.min(99, Math.round((received / total) * 100));
              setDownloadPercent(pct);
              setLoadingStage(
                `מוריד שרטוט... ${pct}% (${(received / 1048576).toFixed(1)}MB / ${(total / 1048576).toFixed(1)}MB)`
              );
            } else {
              setLoadingStage(`מוריד שרטוט... ${(received / 1048576).toFixed(1)}MB`);
            }
          }
        }
        const merged = new Uint8Array(received);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return merged.buffer;
      } finally {
        clearTimeout(timeoutId);
      }
    };

    const loadAndRender = async () => {
      try {
        setIsLoading(true);
        setDownloadPercent(null);
        setLoadingStage('בודק זיכרון מקומי...');
        setErrorMsg(null);

        // 1. Try IndexedDB cache with a strict 1.5s timeout guard (WhatsApp WebView / Safari Private Mode can hang IDB forever!)
        let buffer: ArrayBuffer | null = null;
        try {
          const cachedBytes = await Promise.race([
            getCachedPdfBytes(url),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
          ]);
          if (cachedBytes && cachedBytes.length > 0) {
            const rawBuffer = cachedBytes.buffer.slice(
              cachedBytes.byteOffset,
              cachedBytes.byteOffset + cachedBytes.byteLength
            );
            buffer = rawBuffer instanceof ArrayBuffer ? rawBuffer : (new Uint8Array(cachedBytes).buffer as ArrayBuffer);
          }
        } catch (e) {
          console.warn('[CadDocumentViewer] Cache read error, falling back to network:', e);
        }

        // 2. Fetch from network with automatic same-origin `/api/pdf-proxy` CORS fallback!
        if (!buffer) {
          setLoadingStage('מתחבר לשרת להורדת השרטוט...');
          const isExternalHttp = /^https?:\/\//i.test(url);
          try {
            buffer = await fetchWithProgress(url);
          } catch (directErr) {
            if (isCancelled || !isExternalHttp) throw directErr;
            console.warn('[CadDocumentViewer] Direct fetch failed (CORS/network), retrying via same-origin proxy:', directErr);
            setDownloadPercent(null);
            setLoadingStage('עובר לשרת משנה מהיר...');
            buffer = await fetchWithProgress(`/api/pdf-proxy?url=${encodeURIComponent(url)}`);
          }

          // Non-blocking background cache write (NEVER block rendering on IDB write!)
          const bytesForCache = new Uint8Array(buffer.slice(0));
          void setCachedPdfBytes(url, bytesForCache).catch(() => {});
        }

        if (isCancelled) return;

        // 3. Detect true DWF/DWFx format via filename, URL, OR binary magic header (`PK` ZIP / `(DWF`)!
        const headBytes = new Uint8Array(buffer.slice(0, 8));
        const headAscii = String.fromCharCode(...Array.from(headBytes));
        const isDwfByMagic = headAscii.startsWith('(DWF') || (headBytes[0] === 0x50 && headBytes[1] === 0x4b);
        const isDwf = isDwfByNameOrUrl || isDwfByMagic;

        setDownloadPercent(null);
        setLoadingStage('מפענח שכבות וקטוריות...');

        if (isDwf) {
          // Render DWF / DWFx via dwf-viewer (with mobile GPU memory cap + automatic 2D Canvas fallback if WebGL fails!)
          const { DwfViewer } = await import('dwf-viewer');
          if (isCancelled || !containerRef.current) return;

          const isMobileDevice = typeof window !== 'undefined' && window.innerWidth <= 900;
          const safeDwfFileName = /\.dwfx?$/i.test(filename)
            ? filename
            : decodedUrlLower.includes('.dwfx')
            ? `${filename}.dwfx`
            : `${filename}.dwf`;

          const mountDwf = async (useWebgl: boolean) => {
            if (!containerRef.current) throw new Error('Container unmounted');
            containerRef.current.innerHTML = '';
            const instance = new DwfViewer(containerRef.current, {
              background: theme === 'dark' ? '#0f172a' : '#ffffff',
              preferWebgl: useWebgl,
              preferWasm: false,
              lineWeightMode: 'adaptive',
              minTextCssPx: 3,
              minFilledAreaCssPx: 2,
              maxGpuCacheBytes: (isMobileDevice ? 48 : 128) * 1024 * 1024,
            });
            await instance.load(buffer!, { fileName: safeDwfFileName });
            return instance;
          };

          let dwfViewer: any;
          try {
            dwfViewer = await mountDwf(true);
          } catch (webglErr) {
            if (isCancelled) return;
            console.warn('[CadDocumentViewer] WebGL load failed, retrying in 2D Canvas mode:', webglErr);
            setLoadingStage('טוען במצב תאימות למכשיר נייד...');
            dwfViewer = await mountDwf(false);
          }
          viewerRef.current = dwfViewer;

          // GPU-Accelerated 60fps Mobile Pan (1 finger) & Pinch-to-Zoom (2 fingers):
          // Intercepts dwfViewer's heavy synchronous pointermove redraws during touch gestures,
          // runs pure GPU translate3d+scale at 60fps, and commits ONE single crisp vector render on touchend!
          const overlayCanvas = containerRef.current.querySelector<HTMLCanvasElement>('.dwfv-overlay-canvas');
          const stageRoot = containerRef.current;
          if (overlayCanvas && stageRoot) {
            let gestureMode: 'none' | 'pan' | 'pinch' = 'none';
            let initialDist = 0;
            let startX = 0;
            let startY = 0;
            let currentScale = 1;
            let currentPanDeltaX = 0;
            let currentPanDeltaY = 0;

            const getTouchDistance = (t1: Touch, t2: Touch) => {
              const dx = t1.clientX - t2.clientX;
              const dy = t1.clientY - t2.clientY;
              return Math.hypot(dx, dy);
            };

            // Prevent DwfViewerBase's own heavy pointermove drag loop during mobile touch gestures
            const blockNativeTouchPointer = (e: PointerEvent) => {
              if (e.pointerType === 'touch') {
                (dwfViewer as any).drag = undefined;
                e.stopImmediatePropagation();
              }
            };
            overlayCanvas.addEventListener('pointerdown', blockNativeTouchPointer, { capture: true });

            const onTouchStart = (e: TouchEvent) => {
              (dwfViewer as any).drag = undefined;
              if (e.touches.length === 2) {
                e.preventDefault();
                gestureMode = 'pinch';
                initialDist = getTouchDistance(e.touches[0], e.touches[1]);
                startX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                startY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                currentScale = 1;
                currentPanDeltaX = 0;
                currentPanDeltaY = 0;
                stageRoot.style.willChange = 'transform';
                stageRoot.style.transformOrigin = '0 0';
              } else if (e.touches.length === 1) {
                e.preventDefault();
                gestureMode = 'pan';
                startX = e.touches[0].clientX;
                startY = e.touches[0].clientY;
                currentScale = 1;
                currentPanDeltaX = 0;
                currentPanDeltaY = 0;
                stageRoot.style.willChange = 'transform';
                stageRoot.style.transformOrigin = '0 0';
              }
            };

            const onTouchMove = (e: TouchEvent) => {
              if (gestureMode === 'pinch' && e.touches.length === 2 && initialDist > 0) {
                e.preventDefault();
                const newDist = getTouchDistance(e.touches[0], e.touches[1]);
                const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;

                currentScale = Math.max(0.35, Math.min(5, newDist / initialDist));
                currentPanDeltaX = midX - startX;
                currentPanDeltaY = midY - startY;

                // Keep zoom anchored around screen center so drawing never flies off-screen
                stageRoot.style.transformOrigin = '50% 50%';
                stageRoot.style.transform = `translate3d(${currentPanDeltaX}px, ${currentPanDeltaY}px, 0) scale(${currentScale})`;
              } else if (gestureMode === 'pan' && e.touches.length === 1) {
                e.preventDefault();
                currentPanDeltaX = e.touches[0].clientX - startX;
                currentPanDeltaY = e.touches[0].clientY - startY;
                stageRoot.style.transformOrigin = '50% 50%';
                stageRoot.style.transform = `translate3d(${currentPanDeltaX}px, ${currentPanDeltaY}px, 0)`;
              }
            };

            const onTouchEnd = (e: TouchEvent) => {
              if (gestureMode === 'none') return;
              // If user lifted one finger of a 2-finger pinch, commit the pinch now and lock gesture until all fingers lift
              const mode = gestureMode;
              gestureMode = 'none';
              const finalScale = currentScale;
              const finalPanDx = currentPanDeltaX;
              const finalPanDy = currentPanDeltaY;

              stageRoot.style.transform = '';
              stageRoot.style.willChange = 'auto';

              const dpr = (dwfViewer as any).currentDpr || Math.min(window.devicePixelRatio || 1, 2);

              if (mode === 'pinch') {
                if (Math.abs(finalScale - 1) > 0.03) {
                  if ((dwfViewer as any).zoomAtCenter) {
                    (dwfViewer as any).zoomAtCenter(finalScale);
                  }
                }
                if (Math.abs(finalPanDx) > 2 || Math.abs(finalPanDy) > 2) {
                  (dwfViewer as any).panX = ((dwfViewer as any).panX || 0) + finalPanDx * dpr;
                  (dwfViewer as any).panY = ((dwfViewer as any).panY || 0) + finalPanDy * dpr;
                }
                (dwfViewer as any).requestRender?.();
              } else if (mode === 'pan' && (Math.abs(finalPanDx) > 2 || Math.abs(finalPanDy) > 2)) {
                (dwfViewer as any).panX = ((dwfViewer as any).panX || 0) + finalPanDx * dpr;
                (dwfViewer as any).panY = ((dwfViewer as any).panY || 0) + finalPanDy * dpr;
                (dwfViewer as any).requestRender?.();
              }

              // Clamp pan so the drawing can never get lost off-screen
              const maxPan = Math.max(overlayCanvas.width, overlayCanvas.height) * Math.max(1.5, ((dwfViewer as any).zoom || 1) * 1.2);
              (dwfViewer as any).panX = Math.max(-maxPan, Math.min(maxPan, (dwfViewer as any).panX || 0));
              (dwfViewer as any).panY = Math.max(-maxPan, Math.min(maxPan, (dwfViewer as any).panY || 0));

              initialDist = 0;
              currentScale = 1;
              currentPanDeltaX = 0;
              currentPanDeltaY = 0;
              if (e.touches.length > 0) {
                // Ignore remaining single finger until a fresh touchstart
                gestureMode = 'none';
              }
            };

            overlayCanvas.addEventListener('touchstart', onTouchStart, { passive: false });
            overlayCanvas.addEventListener('touchmove', onTouchMove, { passive: false });
            overlayCanvas.addEventListener('touchend', onTouchEnd);
            overlayCanvas.addEventListener('touchcancel', onTouchEnd);
          }

          // Request fit after DOM layout settles to prevent blank canvas
          setTimeout(() => {
            if (!isCancelled && viewerRef.current?.fit) {
              try {
                viewerRef.current.fit();
              } catch {}
            }
          }, 100);

          setIsLoading(false);
        } else {
          // Render DWG / DXF via @cadview/core + @cadview/dwg
          const { CadViewer } = await import('@cadview/core');
          const { dwgConverter } = await import('@cadview/dwg');

          if (isCancelled || !containerRef.current) return;

          containerRef.current.innerHTML = '';
          const canvas = document.createElement('canvas');
          canvas.style.width = '100%';
          canvas.style.height = '100%';
          canvas.style.display = 'block';
          containerRef.current.appendChild(canvas);

          const viewer = new CadViewer(canvas, {
            theme: theme === 'dark' ? 'dark' : 'light',
            formatConverters: [dwgConverter]
          });

          await viewer.loadBuffer(buffer);
          viewerRef.current = viewer;

          const layers = viewer.getLayers ? viewer.getLayers() : [];
          setActiveLayers(layers.map((l: any) => ({ name: l.name, visible: l.visible !== false, color: l.color })));

          viewer.fitToView();
          setIsLoading(false);
        }
      } catch (err: any) {
        console.error('[CadDocumentViewer] Error loading CAD drawing:', err);
        if (!isCancelled) {
          setErrorMsg(err?.message || 'לא ניתן לפענח שרטוט זה בדפדפן');
          setIsLoading(false);
        }
      }
    };

    loadAndRender();

    return () => {
      isCancelled = true;
      try {
        activeAbort.abort();
      } catch {}
      if (viewerRef.current?.dispose) {
        try {
          viewerRef.current.dispose();
        } catch {}
      } else if (viewerRef.current?.destroy) {
        try {
          viewerRef.current.destroy();
        } catch {}
      }
      viewerRef.current = null;
    };
  }, [url, filename, isDwfByNameOrUrl]);

  const toggleLayer = (layerName: string) => {
    setActiveLayers(prev =>
      prev.map(l => {
        if (l.name === layerName) {
          const nextVis = !l.visible;
          if (viewerRef.current?.setLayerVisible) {
            viewerRef.current.setLayerVisible(layerName, nextVis);
          }
          return { ...l, visible: nextVis };
        }
        return l;
      })
    );
  };

  const handleFit = () => {
    if (viewerRef.current?.resetView) {
      viewerRef.current.resetView();
      viewerRef.current.requestRender?.();
    } else if (viewerRef.current?.fitToView) {
      viewerRef.current.fitToView();
    } else if (viewerRef.current?.fit) {
      viewerRef.current.fit();
    }
  };

  const handleZoom = (factor: number) => {
    if (viewerRef.current?.zoomAtCenter) {
      viewerRef.current.zoomAtCenter(factor);
      viewerRef.current.requestRender?.();
    } else if (viewerRef.current?.zoomAroundPoint) {
      const canvas = containerRef.current?.querySelector('canvas');
      const cx = (canvas ? canvas.width : window.innerWidth) / 2;
      const cy = (canvas ? canvas.height : window.innerHeight) / 2;
      viewerRef.current.zoomAroundPoint(factor, cx, cy);
      viewerRef.current.requestRender?.();
    } else if (viewerRef.current?.handleZoom) {
      const canvas = containerRef.current?.querySelector('canvas');
      const w = canvas ? canvas.width : window.innerWidth;
      const h = canvas ? canvas.height : window.innerHeight;
      viewerRef.current.handleZoom(w / 2, h / 2, factor);
    }
  };

  const handleToolChange = (tool: 'pan' | 'measure' | 'select') => {
    setCurrentTool(tool);
    if (viewerRef.current?.setTool) {
      viewerRef.current.setTool(tool);
    }
  };

  const handleThemeToggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (viewerRef.current?.setTheme) {
      viewerRef.current.setTheme(next);
    }
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: theme === 'dark' ? '#0f172a' : '#f8fafc', overflow: 'hidden' }}>
      {/* Scoped CSS for DWF/DWFx full container fit and clean toolbar styling */}
      <style jsx global>{`
        .dwfv-root {
          height: 100% !important;
          width: 100% !important;
          background: transparent !important;
          display: flex !important;
          flex-direction: column !important;
        }
        .dwfv-toolbar {
          display: none !important;
          visibility: hidden !important;
          height: 0 !important;
          max-height: 0 !important;
          padding: 0 !important;
          margin: 0 !important;
          overflow: hidden !important;
          border: none !important;
        }
        .dwfv-status {
          display: none !important;
          visibility: hidden !important;
        }
        .dwfv-workspace {
          flex: 1 1 auto !important;
          height: 100% !important;
          min-height: 0 !important;
        }
        .dwfv-stage {
          position: relative !important;
          width: 100% !important;
          height: 100% !important;
          background: #f1f5f9 !important;
        }
        .dwfv-canvas {
          position: absolute !important;
          inset: 0 !important;
          width: 100% !important;
          height: 100% !important;
        }
      `}</style>

      {/* CAD Canvas / View Container */}
      <div ref={containerRef} style={{ width: '100%', height: '100%', position: 'relative' }} />

      {/* Floating Toolbar Controls */}
      <div
        style={{
          position: 'absolute',
          bottom: '24px',
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          background: 'rgba(15, 23, 42, 0.85)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(255, 255, 255, 0.2)',
          padding: '6px 12px',
          borderRadius: '16px',
          zIndex: 20,
          boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
          direction: 'ltr'
        }}
      >
        <button
          type="button"
          onClick={() => handleZoom(1.3)}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'white',
            padding: '6px 10px',
            borderRadius: '8px',
            fontSize: '0.95rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
          title="הגדל (Zoom In)"
        >
          <span>➕</span>
        </button>

        <button
          type="button"
          onClick={() => handleZoom(0.77)}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'white',
            padding: '6px 10px',
            borderRadius: '8px',
            fontSize: '0.95rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
          title="הקטן (Zoom Out)"
        >
          <span>➖</span>
        </button>

        <button
          type="button"
          onClick={handleFit}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'white',
            padding: '6px 10px',
            borderRadius: '8px',
            fontSize: '0.8rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '4px'
          }}
          title="התאם למסך (Fit to View)"
        >
          <span>⤢</span>
          <span>מרכז</span>
        </button>

        <button
          type="button"
          onClick={() => handleToolChange('pan')}
          style={{
            background: currentTool === 'pan' ? '#2563eb' : 'transparent',
            border: 'none',
            color: 'white',
            padding: '6px 10px',
            borderRadius: '8px',
            fontSize: '0.8rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '4px'
          }}
          title="גרירה (Pan)"
        >
          <span>✋</span>
        </button>

        <button
          type="button"
          onClick={() => handleToolChange('measure')}
          style={{
            background: currentTool === 'measure' ? '#2563eb' : 'transparent',
            border: 'none',
            color: 'white',
            padding: '6px 10px',
            borderRadius: '8px',
            fontSize: '0.8rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '4px'
          }}
          title="כלי מדידה (Measure)"
        >
          <span>📏</span>
        </button>

        {activeLayers.length > 0 && (
          <button
            type="button"
            onClick={() => setShowLayerDrawer(prev => !prev)}
            style={{
              background: showLayerDrawer ? '#4f46e5' : 'transparent',
              border: 'none',
              color: 'white',
              padding: '6px 10px',
              borderRadius: '8px',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}
            title="שכבות שרטוט"
          >
            <span>📑</span>
            <span>שכבות ({activeLayers.length})</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleThemeToggle}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'white',
            padding: '6px 10px',
            borderRadius: '8px',
            fontSize: '0.85rem',
            cursor: 'pointer'
          }}
          title="החלף רקע (כהה / בהיר)"
        >
          <span>{theme === 'dark' ? '☀️' : '🌙'}</span>
        </button>
      </div>

      {/* Layers Side Drawer */}
      {showLayerDrawer && activeLayers.length > 0 && (
        <div
          style={{
            position: 'absolute',
            top: '70px',
            right: '16px',
            maxHeight: 'calc(100% - 160px)',
            width: '240px',
            background: 'rgba(15, 23, 42, 0.95)',
            backdropFilter: 'blur(16px)',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            borderRadius: '16px',
            padding: '12px',
            zIndex: 30,
            overflowY: 'auto',
            color: 'white',
            direction: 'rtl',
            boxShadow: '0 12px 32px rgba(0,0,0,0.5)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '6px' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 800 }}>שכבות שרטוט</span>
            <button type="button" onClick={() => setShowLayerDrawer(false)} style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '0.9rem' }}>✕</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {activeLayers.map(l => (
              <label
                key={l.name}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '0.78rem',
                  padding: '4px 6px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  background: l.visible ? 'rgba(255,255,255,0.05)' : 'transparent',
                  color: l.visible ? '#ffffff' : '#64748b'
                }}
              >
                <input
                  type="checkbox"
                  checked={l.visible}
                  onChange={() => toggleLayer(l.name)}
                  style={{ accentColor: '#2563eb', cursor: 'pointer' }}
                />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{l.name}</span>
                {l.color && (
                  <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: l.color, border: '1px solid #ffffff' }} />
                )}
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Loading Overlay with Real Streaming Download Progress */}
      {isLoading && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.88)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'white',
            zIndex: 40,
            gap: '12px',
            padding: '1.5rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '2.5rem', animation: 'spin 1.5s linear infinite' }}>📐</div>
          <div style={{ fontSize: '0.98rem', fontWeight: 800 }}>{loadingStage}</div>
          {downloadPercent !== null && (
            <div style={{ width: '210px', height: '7px', borderRadius: '999px', background: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
              <div style={{ width: `${downloadPercent}%`, height: '100%', background: '#38bdf8', transition: 'width 0.15s linear' }} />
            </div>
          )}
          <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>מנוע CAD מקומי מהיר (ללא שרת)</div>
        </div>
      )}

      {/* Error Fallback */}
      {errorMsg && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.95)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'white',
            zIndex: 45,
            padding: '2rem',
            textAlign: 'center'
          }}
        >
          <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>⚠️</div>
          <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem', fontWeight: 800 }}>לא ניתן לפתוח את השרטוט</h3>
          <p style={{ margin: '0 0 1.5rem 0', fontSize: '0.82rem', color: '#cbd5e1', maxWidth: '320px', lineHeight: 1.5 }}>
            {errorMsg}
          </p>
          <a
            href={url}
            download={filename}
            style={{
              background: '#2563eb',
              color: 'white',
              padding: '0.65rem 1.25rem',
              borderRadius: '12px',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '0.85rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <span>💾</span> הורד שרטוט למכשיר
          </a>
        </div>
      )}
    </div>
  );
}
