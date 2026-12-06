import { useState, useEffect, useRef, RefObject, useCallback } from 'react';
import { LensQualityAnalyzer, LensQualityMetrics } from '../utils/lensQualityAnalyzer';

export interface CameraLens {
  deviceId: string;
  label: string;
  kind: MediaDeviceKind;
  maxResolutionScore: number; // estimated quality score based on width/height capabilities
  isRecommended: boolean;
  hasFlash?: boolean;
}

export type FlashMode = 'auto' | 'on' | 'off';

/** Pure helper: inspects a video MediaStreamTrack for hardware flash/torch capability. */
function trackSupportsTorch(track?: MediaStreamTrack | null): boolean {
  if (!track || typeof track.getCapabilities !== 'function') return false;
  try {
    const caps = track.getCapabilities() as any;
    if (!caps) return false;
    if (caps.torch === true) return true;
    if (Array.isArray(caps.fillLightMode) && (caps.fillLightMode.includes('flash') || caps.fillLightMode.includes('auto'))) {
      return true;
    }
  } catch {}
  return false;
}

export function useCamera(videoRef: RefObject<HTMLVideoElement>, isScanning: boolean) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const runningDeviceIdRef = useRef<string | null>(null);
  const userSelectedLensRef = useRef<boolean>(false);
  const hasProbedFlashLensRef = useRef<boolean>(false);
  const [lenses, setLenses] = useState<CameraLens[]>([]);
  const [activeLensId, setActiveLensId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('myspace_scanner_flash_lens_id') || null;
    } catch {
      return null;
    }
  });
  const [activeLensInfo, setActiveLensInfo] = useState<{ label: string; width?: number; height?: number } | null>(null);
  const [torchSupported, setTorchSupported] = useState<boolean>(true);
  
  // Flash management: 'auto' | 'on' | 'off'
  const [flashMode, setFlashMode] = useState<FlashMode>('auto');
  const [isTorchPhysicallyOn, setIsTorchPhysicallyOn] = useState(false);
  const [zoom, setZoom] = useState(1.0);
  const [error, setError] = useState('');

  // Real-time quality & ambient light metrics
  const [qualityMetrics, setQualityMetrics] = useState<LensQualityMetrics>({
    luminance: 128,
    isLowLight: false,
    sharpness: 100,
    isMotionDetected: false,
    isSmudgedOrBlurry: false
  });

  const qualityAnalyzerRef = useRef<LensQualityAnalyzer | null>(null);
  if (!qualityAnalyzerRef.current) {
    qualityAnalyzerRef.current = new LensQualityAnalyzer();
  }

  // Load saved zoom & flashMode on mount
  useEffect(() => {
    try {
      const savedZoom = localStorage.getItem('myspace_scanner_zoom');
      if (savedZoom) setZoom(parseFloat(savedZoom));
      const savedFlash = localStorage.getItem('myspace_scanner_flash_mode') as FlashMode;
      if (savedFlash) setFlashMode(savedFlash);
    } catch(e) {}
  }, []);

  // Save zoom when changed and attempt native hardware zoom
  useEffect(() => {
    try { localStorage.setItem('myspace_scanner_zoom', zoom.toString()); } catch(e) {}
    
    if (stream) {
      const track = stream.getVideoTracks()[0];
      if (track) {
        const capabilities = track.getCapabilities ? track.getCapabilities() : {};
        // @ts-ignore
        if (capabilities.zoom) {
          try {
            // @ts-ignore
            track.applyConstraints({ advanced: [{ zoom }] });
          } catch (e) {
            console.warn("Native zoom failed", e);
          }
        }
      }
    }
  }, [zoom, stream]);

  // Bind stream to video element
  useEffect(() => {
    const video = videoRef.current;
    if (video && stream) {
      if (video.srcObject !== stream) {
        video.srcObject = stream;
      }
      video.onloadedmetadata = () => {
        video.play().catch(e => console.warn("Video play on loadedmetadata failed:", e));
      };
      video.play().catch(e => console.warn("Direct video play failed:", e));
    }
  }, [stream, videoRef]);

  // Apply torch constraints safely with capabilities inspection
  const applyHardwareTorch = useCallback(async (enable: boolean, currentStream?: MediaStream | null) => {
    const targetStream = currentStream || stream;
    if (!targetStream) return;
    const track = targetStream.getVideoTracks()[0];
    if (!track) return;

    if (track.getCapabilities) {
      const caps = track.getCapabilities() as any;
      if (caps && caps.torch === false) {
        setTorchSupported(false);
        setIsTorchPhysicallyOn(false);
        return;
      }
    }

    try {
      await track.applyConstraints({
        advanced: [{ torch: enable } as any]
      });
      setIsTorchPhysicallyOn(enable);
      setTorchSupported(true);
    } catch (err) {
      try {
        await track.applyConstraints({
          advanced: [{ fillLightMode: enable ? 'flash' : 'off' } as any]
        });
        setIsTorchPhysicallyOn(enable);
        setTorchSupported(true);
      } catch (fallbackErr) {
        console.warn("Torch hardware constraint failed on this lens", fallbackErr);
        setIsTorchPhysicallyOn(false);
        setTorchSupported(false);
      }
    }
  }, [stream]);

  // Discover all lenses and pick the best one by default
  const discoverLenses = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter(d => d.kind === 'videoinput');

      const backLenses: CameraLens[] = [];
      const otherLenses: CameraLens[] = [];

      videoInputs.forEach((d, idx) => {
        const label = (d.label || '').toLowerCase();
        const isFront = label.includes('front') || label.includes('user') || label.includes('selfie') || label.includes('forward') || label.includes('face');
        const isExplicitBack = label.includes('back') || label.includes('rear') || label.includes('environment') || label.includes('main') || label.includes('wide') || label.includes('ultra');

        const lensItem: CameraLens = {
          deviceId: d.deviceId,
          label: d.label || `עדשה ${idx + 1}`,
          kind: d.kind,
          maxResolutionScore: isExplicitBack ? 1000 - idx : 100 - idx,
          isRecommended: false
        };

        if (isExplicitBack) {
          backLenses.push(lensItem);
        } else if (!isFront) {
          otherLenses.push(lensItem);
        }
      });

      const validLenses = backLenses.length > 0 ? backLenses : (otherLenses.length > 0 ? otherLenses : []);
      if (validLenses.length > 0) {
        validLenses[0].isRecommended = true;
      }
      setLenses(validLenses);
      return validLenses;
    } catch (e) {
      console.warn("Could not discover lenses:", e);
      return [];
    }
  }, []);

  // Start Camera with selected or best lens
  useEffect(() => {
    let isCancelled = false;

    async function startCamera() {
      try {
        // Zero-flicker guard: if we already have an active stream on the exact requested lens, keep it!
        if (
          activeStreamRef.current &&
          activeStreamRef.current.active &&
          activeLensId &&
          runningDeviceIdRef.current === activeLensId
        ) {
          return;
        }

        let mediaStream: MediaStream | null = null;
        
        // Stop any currently running stream first so hardware sensor is released on Android
        if (activeStreamRef.current) {
          activeStreamRef.current.getTracks().forEach(t => t.stop());
          activeStreamRef.current = null;
          runningDeviceIdRef.current = null;
        }

        // 1. If user selected a specific lens, try it first with EXACT hardware constraint
        if (activeLensId) {
          try {
            mediaStream = await navigator.mediaDevices.getUserMedia({
              video: {
                deviceId: { exact: activeLensId },
                width: { ideal: 3840 },
                height: { ideal: 2160 }
              }
            });
          } catch (lensErr) {
            console.warn("Exact lens constraint failed, falling back to direct deviceId", lensErr);
            try {
              mediaStream = await navigator.mediaDevices.getUserMedia({
                video: {
                  deviceId: activeLensId,
                  width: { ideal: 3840 },
                  height: { ideal: 2160 }
                }
              });
            } catch (fallbackErr) {
              console.warn("Direct deviceId failed, will fall back to environment camera", fallbackErr);
            }
          }
        }

        // 2. Default camera startup: always start with environment camera (never block permissions)
        if (!mediaStream) {
          try {
            mediaStream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: 'environment',
                width: { ideal: 3840 },
                height: { ideal: 2160 }
              }
            });
          } catch (highResErr) {
            console.warn("High-res environment camera failed, falling back to standard video", highResErr);
            mediaStream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: 'environment' }
            });
          }
        }

        if (isCancelled) {
          mediaStream.getTracks().forEach(t => t.stop());
          return;
        }

        setStream(mediaStream);
        activeStreamRef.current = mediaStream;
        setError('');

        // Discover and populate lenses now that camera permission is actively granted
        if (navigator.mediaDevices?.enumerateDevices) {
          try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoInputs = devices.filter(d => d.kind === 'videoinput');

            // Find current active track deviceId & flash capability
            let activeTrack = mediaStream.getVideoTracks()[0];
            let activeTrackSettings = activeTrack?.getSettings ? activeTrack.getSettings() : {};
            let currentDeviceId = activeTrackSettings.deviceId;
            let activeHasTorch = trackSupportsTorch(activeTrack);

            // STRICT FILTER: Only back / rear / environment cameras! Never include front/selfie cameras in the document scanner.
            const backLenses: CameraLens[] = [];
            const otherLenses: CameraLens[] = [];

            videoInputs.forEach((d, idx) => {
              const label = (d.label || '').toLowerCase();
              const isFront = label.includes('front') || label.includes('user') || label.includes('selfie') || label.includes('forward') || label.includes('face');
              const isExplicitBack = label.includes('back') || label.includes('rear') || label.includes('environment') || label.includes('main') || label.includes('wide') || label.includes('ultra');

              const lensItem: CameraLens = {
                deviceId: d.deviceId,
                label: d.label || `עדשה ${idx + 1}`,
                kind: d.kind,
                maxResolutionScore: isExplicitBack ? 1000 - idx : 100 - idx,
                isRecommended: false,
                hasFlash: d.deviceId === currentDeviceId ? activeHasTorch : undefined
              };

              if (isExplicitBack) {
                backLenses.push(lensItem);
              } else if (!isFront) {
                otherLenses.push(lensItem);
              }
            });

            // If we found explicit back lenses, use ONLY them. Otherwise use devices that aren't marked as front.
            const validLenses = backLenses.length > 0 ? backLenses : (otherLenses.length > 0 ? otherLenses : []);

            // Smart Flash-First Auto-Selection:
            // On multi-lens Android phones, the main highest-quality lens is the one with hardware flash (torch).
            // If the current default lens has NO flash and the user hasn't manually picked a lens, probe other back lenses once.
            if (!activeHasTorch && !userSelectedLensRef.current && !hasProbedFlashLensRef.current && validLenses.length > 1) {
              hasProbedFlashLensRef.current = true;
              const candidates = validLenses.filter(l => l.deviceId !== currentDeviceId);
              let foundFlashStream: MediaStream | null = null;
              let foundLensId: string | null = null;

              for (const cand of candidates) {
                if (isCancelled) break;
                try {
                  // Release current sensor before probing candidate (required by Android Camera2 HAL)
                  mediaStream.getTracks().forEach(t => t.stop());
                  const probeStream = await navigator.mediaDevices.getUserMedia({
                    video: {
                      deviceId: { exact: cand.deviceId },
                      width: { ideal: 3840 },
                      height: { ideal: 2160 }
                    }
                  });
                  if (isCancelled) {
                    probeStream.getTracks().forEach(t => t.stop());
                    return;
                  }
                  const probeTrack = probeStream.getVideoTracks()[0];
                  if (trackSupportsTorch(probeTrack)) {
                    foundFlashStream = probeStream;
                    foundLensId = cand.deviceId;
                    cand.hasFlash = true;
                    break;
                  } else {
                    cand.hasFlash = false;
                    probeStream.getTracks().forEach(t => t.stop());
                  }
                } catch (probeErr) {
                  console.warn("Flash lens probe skipped for", cand.label, probeErr);
                }
              }

              if (foundFlashStream && foundLensId) {
                mediaStream = foundFlashStream;
                activeTrack = mediaStream.getVideoTracks()[0];
                activeTrackSettings = activeTrack?.getSettings ? activeTrack.getSettings() : {};
                currentDeviceId = activeTrackSettings.deviceId || foundLensId;
                activeHasTorch = true;
                setStream(mediaStream);
                activeStreamRef.current = mediaStream;
              } else if (!mediaStream.active) {
                // None of the candidates had flash (e.g. iOS/desktop): restore default environment camera cleanly
                try {
                  mediaStream = await navigator.mediaDevices.getUserMedia({
                    video: {
                      facingMode: 'environment',
                      width: { ideal: 3840 },
                      height: { ideal: 2160 }
                    }
                  });
                  if (isCancelled) {
                    mediaStream.getTracks().forEach(t => t.stop());
                    return;
                  }
                  activeTrack = mediaStream.getVideoTracks()[0];
                  activeTrackSettings = activeTrack?.getSettings ? activeTrack.getSettings() : {};
                  currentDeviceId = activeTrackSettings.deviceId;
                  activeHasTorch = trackSupportsTorch(activeTrack);
                  setStream(mediaStream);
                  activeStreamRef.current = mediaStream;
                } catch {}
              }
            }

            setTorchSupported(activeHasTorch);

            // Cache discovered flash-capable lens so future scanner opens are 0ms instant on the main lens!
            if (activeHasTorch && currentDeviceId) {
              try { localStorage.setItem('myspace_scanner_flash_lens_id', currentDeviceId); } catch {}
            }

            if (validLenses.length > 0) {
              const cachedFlashId = (() => {
                try { return localStorage.getItem('myspace_scanner_flash_lens_id'); } catch { return null; }
              })();
              const flashLens = validLenses.find(l => l.hasFlash || (cachedFlashId && l.deviceId === cachedFlashId));
              validLenses.forEach(l => {
                l.isRecommended = flashLens ? l.deviceId === flashLens.deviceId : l === validLenses[0];
                if (flashLens && l.deviceId === flashLens.deviceId) l.hasFlash = true;
              });
              setLenses(validLenses);

              const resolvedDeviceId = currentDeviceId && validLenses.some(l => l.deviceId === currentDeviceId)
                ? currentDeviceId
                : (flashLens?.deviceId || validLenses[0].deviceId);

              runningDeviceIdRef.current = resolvedDeviceId;
              if (activeLensId !== resolvedDeviceId) {
                setActiveLensId(resolvedDeviceId);
              }
            }

            // Capture active track information for dev/quality verification
            const matchedLens = validLenses.find(l => l.deviceId === currentDeviceId) ||
                                (activeLensId ? validLenses.find(l => l.deviceId === activeLensId) : null);
            const fallbackLabel = activeTrack?.label ? activeTrack.label : (activeLensId ? `מצלמה ${validLenses.findIndex(l => l.deviceId === activeLensId) + 1}` : 'מצלמה אחורית ראשית');
            setActiveLensInfo({
              label: matchedLens?.label || fallbackLabel,
              width: activeTrackSettings.width,
              height: activeTrackSettings.height
            });
          } catch (enumErr) {
            console.warn("Device enumeration after stream start failed", enumErr);
          }
        }

        // Apply initial flash state with a slight timeout to ensure hardware track is ready
        setTimeout(() => {
          if (flashMode === 'on') {
            applyHardwareTorch(true, mediaStream);
          } else {
            applyHardwareTorch(false, mediaStream);
          }
        }, 200);
      } catch (err) {
        if (!isCancelled) {
          setError('לא ניתן לגשת למצלמה. אנא ודא שהמצלמה אינה בשימוש באפליקציה אחרת ואשר הרשאות.');
          console.error("Camera access error:", err);
        }
      }
    }

    if (isScanning) {
      startCamera();
    } else {
      if (activeStreamRef.current) {
        activeStreamRef.current.getTracks().forEach(track => track.stop());
        activeStreamRef.current = null;
      }
      runningDeviceIdRef.current = null;
      setStream(null);
      setIsTorchPhysicallyOn(false);
      qualityAnalyzerRef.current?.reset();
    }

    return () => {
      isCancelled = true;
      if (activeStreamRef.current) {
        activeStreamRef.current.getTracks().forEach(track => track.stop());
        activeStreamRef.current = null;
      }
      runningDeviceIdRef.current = null;
    };
  }, [isScanning, activeLensId]);

  // Periodic lightweight quality & ambient lighting sensor loop (runs every ~600ms)
  useEffect(() => {
    if (!isScanning || !stream) return;

    const interval = setInterval(() => {
      const video = videoRef.current;
      if (video && video.readyState >= 2 && qualityAnalyzerRef.current) {
        const metrics = qualityAnalyzerRef.current.analyzeFrame(video);
        setQualityMetrics(metrics);

        // Auto-Flash management: in auto mode, the torch stays OFF during preview so it doesn't glare/blind,
        // and is fired as an exact synchronized strobe pulse only when capturing in low light!
        if (flashMode === 'auto') {
          if (isTorchPhysicallyOn) {
            applyHardwareTorch(false);
          }
        }
      }
    }, 600);

    return () => clearInterval(interval);
  }, [isScanning, stream, flashMode, isTorchPhysicallyOn, videoRef, applyHardwareTorch]);

  // Manual Flash Mode change
  const handleSetFlashMode = (mode: FlashMode) => {
    setFlashMode(mode);
    try { localStorage.setItem('myspace_scanner_flash_mode', mode); } catch(e) {}

    if (mode === 'on') {
      applyHardwareTorch(true);
    } else {
      // For both 'off' and 'auto', torch is off during preview
      applyHardwareTorch(false);
    }
  };

  // Trigger focused strobe pulse during capture if needed (auto in low light, or forced 'on')
  const triggerFlashPulse = useCallback(async (): Promise<() => void> => {
    const shouldFlash = (flashMode === 'auto' && qualityMetrics.isLowLight) || flashMode === 'on';
    if (!shouldFlash) {
      return () => {};
    }

    try {
      await applyHardwareTorch(true);

      // Hardware sync: On mobile, turning on the torch requires 350-400ms for:
      // 1. Android Camera2 HAL AE (auto-exposure) convergence so the camera doesn't blow out or stay dark.
      // 2. Hardware AGC (auto-gain) to stabilize.
      // 3. Ensuring the new illuminated frame is actively decoded onto the <video> element.
      await new Promise(res => setTimeout(res, 380));

      // Wait for the exact next rendered video frame to guarantee the illuminated frame is drawn on canvas
      const video = videoRef.current;
      if (video) {
        if ('requestVideoFrameCallback' in video) {
          await new Promise(res => {
            (video as any).requestVideoFrameCallback(() => res(true));
          });
        } else {
          await new Promise(res => requestAnimationFrame(res));
        }
      }
    } catch (e) {
      console.warn("Flash pulse failed", e);
    }

    // Return cleanup callback to turn flash off after capture
    return () => {
      if (flashMode !== 'on') {
        // Slight delay before turning torch off so the capture canvas draw is 100% completed
        setTimeout(() => {
          applyHardwareTorch(false).catch(() => {});
        }, 80);
      }
    };
  }, [flashMode, qualityMetrics.isLowLight, applyHardwareTorch, videoRef]);

  const resetSmudgeAlert = useCallback(() => {
    if (qualityAnalyzerRef.current) {
      qualityAnalyzerRef.current.reset();
    }
    setQualityMetrics(prev => ({ ...prev, isSmudgedOrBlurry: false }));
  }, []);

  // Cycle to next lens
  const cycleCamera = () => {
    resetSmudgeAlert();
    if (lenses.length > 1) {
      userSelectedLensRef.current = true;
      const currentIdx = lenses.findIndex(l => l.deviceId === activeLensId);
      const nextIdx = (currentIdx + 1) % lenses.length;
      setActiveLensId(lenses[nextIdx].deviceId);
    }
  };

  const selectLens = (deviceId: string) => {
    userSelectedLensRef.current = true;
    resetSmudgeAlert();
    setActiveLensId(deviceId);
  };

  const stopCamera = () => {
    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach(t => t.stop());
      activeStreamRef.current = null;
    }
    runningDeviceIdRef.current = null;
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      setStream(null);
    }
    setIsTorchPhysicallyOn(false);
  };

  return {
    stream,
    torchOn: isTorchPhysicallyOn,
    flashMode,
    setFlashMode: handleSetFlashMode,
    lenses,
    activeLensId,
    selectLens,
    qualityMetrics,
    resetSmudgeAlert,
    activeLensInfo,
    torchSupported,
    zoom,
    setZoom,
    error,
    cycleCamera,
    stopCamera,
    triggerFlashPulse
  };
}

