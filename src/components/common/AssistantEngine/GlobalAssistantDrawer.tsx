'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useSpeechToText } from '@/hooks/useSpeechToText';
import { useRouter } from 'next/navigation';
import { useAssistant } from './AssistantContext';
import { AssistantPersonaPicker } from './AssistantPersonaPicker';
import { useHardwareBack, clearHardwareBackBeforeNavigation } from '@/hooks/useHardwareBack';
import { useAuth } from '@/app/context/AuthContext';
import { APP_VERSION } from '@/constants/version';
import { useActiveGuestShareSession, extractGuestFirstName } from '@/utils/guestSessionContext';
import {
  BUG_VIDEO_MAX_SECONDS,
  BugReportRecord,
  captureLiveScreenBlob,
  LiveBugVideoRecorder,
  submitBugReportToAdmin,
  fetchAllBugReportsForAdmin,
  updateBugReportStatus,
  deleteBugReportRecord
} from './assistantBugReporter';

export const GlobalAssistantDrawer: React.FC = () => {
  const {
    screenContext,
    isOpen,
    toggleOpen,
    setIsOpen,
    messages,
    sendMessage,
    approveProposedAction,
    rejectProposedAction,
    approveProposedPlan,
    rejectProposedPlan,
    actionToast,
    dismissActionToast,
    undoLastActionToast,
    submitFeedback,
    suggestedQuestions,
    isSpeaking,
    isAudioLoading,
    autoSpeak,
    toggleAutoSpeak,
    playbackRate,
    setPlaybackRate,
    speakText,
    stopSpeaking,
    clearChat,
    isIosInstallCoachActive,
    isAnalyzingInstallScreenshot,
    analyzeInstallScreenshot,
    exitIosInstallCoach,
    selectedPersonaId,
    activePersona,
    setSelectedPersonaId,
    previewPersonaVoice
  } = useAssistant();

  const [showPersonaPicker, setShowPersonaPicker] = useState(false);
  const { user } = useAuth();
  const router = useRouter();

  const [inputVal, setInputVal] = useState('');
  const [externalSpeaking, setExternalSpeaking] = useState(false);
  const [collapsedConfirmToast, setCollapsedConfirmToast] = useState<{ text: string; proofUrl?: string; proofLabel?: string } | null>(null);
  const lastToastedMsgIdRef = useRef<string | null>(null);
  const wasOpenRef = useRef<boolean>(false);

  // Apple Dynamic Confirmation Toast: when Dana auto-collapses right after executing an action,
  // briefly float a crisp glass toast at the top with a 1-tap open link so the user has 100% visual peace of mind!
  useEffect(() => {
    const justCollapsed = wasOpenRef.current && !isOpen;
    wasOpenRef.current = isOpen;
    if (!justCollapsed) return;
    const latest = [...messages].reverse().find((m) => m.sender === 'assistant' && m.actionStatus === 'executed');
    if (!latest || latest.id === lastToastedMsgIdRef.current) return;
    const summaryText = (latest.actionResult?.message || latest.text || '').trim();
    if (!summaryText) return;
    lastToastedMsgIdRef.current = latest.id;
    setCollapsedConfirmToast({
      text: summaryText.slice(0, 140),
      proofUrl: latest.actionResult?.proofUrl,
      proofLabel: latest.actionResult?.proofLabel || 'פתח',
    });
    const t = setTimeout(() => setCollapsedConfirmToast(null), 5000);
    return () => clearTimeout(t);
  }, [isOpen, messages]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSpeakEvt = (e: Event) => {
      setExternalSpeaking(Boolean((e as CustomEvent)?.detail?.speaking));
    };
    window.addEventListener('smartshare:assistant_speaking', onSpeakEvt);
    return () => window.removeEventListener('smartshare:assistant_speaking', onSpeakEvt);
  }, []);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [voiceErrorMsg, setVoiceErrorMsg] = useState<string | null>(null);
  const {
    isListening,
    stopListening: stopVoiceListening,
    toggleListening: toggleVoiceListening,
  } = useSpeechToText({
    lang: 'he-IL',
    onBeforeStart: () => {
      setVoiceErrorMsg(null);
      stopSpeaking();
    },
    onTranscript: (liveText) => {
      setVoiceErrorMsg(null);
      setInputVal(liveText);
    },
    onError: (msg) => {
      setVoiceErrorMsg(msg);
      setTimeout(() => setVoiceErrorMsg((prev) => (prev === msg ? null : prev)), 4500);
    },
  });

  // BUG REPORTING & SCREEN CAPTURE / 35s VIDEO RECORDER STATE (Supports BOTH screenshot AND video simultaneously!)
  const [isBugComposerOpen, setIsBugComposerOpen] = useState(false);
  const [bugPanelTab, setBugPanelTab] = useState<'new' | 'list'>('new');
  const [bugReportsList, setBugReportsList] = useState<BugReportRecord[]>([]);
  const [isLoadingBugList, setIsLoadingBugList] = useState(false);
  const [bugDescription, setBugDescription] = useState('');
  const [bugScreenshotBlob, setBugScreenshotBlob] = useState<Blob | null>(null);
  const [bugScreenshotUrl, setBugScreenshotUrl] = useState<string | null>(null);
  const [bugVideoBlob, setBugVideoBlob] = useState<Blob | null>(null);
  const [bugVideoUrl, setBugVideoUrl] = useState<string | null>(null);
  const [bugVideoDurationSec, setBugVideoDurationSec] = useState<number>(0);
  const [isHidingForCapture, setIsHidingForCapture] = useState(false);
  const [isRecordingBugVideo, setIsRecordingBugVideo] = useState(false);
  const [recorderHudPosition, setRecorderHudPosition] = useState<'bottom' | 'top'>('bottom');
  const [recordingRemainingSec, setRecordingRemainingSec] = useState(BUG_VIDEO_MAX_SECONDS);
  const [isVideoRecordingAssistantVisible, setIsVideoRecordingAssistantVisible] = useState(false);
  const [isRecordingMicMuted, setIsRecordingMicMuted] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState<{ url: string; type: 'video' | 'image'; title?: string } | null>(null);
  const [isPreviewVideoMuted, setIsPreviewVideoMuted] = useState(false);
  const [isUploadingBugReport, setIsUploadingBugReport] = useState(false);
  const [bugUploadProgress, setBugUploadProgress] = useState(0);
  const [bugSentSuccess, setBugSentSuccess] = useState(false);
  const videoRecorderRef = useRef<LiveBugVideoRecorder | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  // Android / Galaxy Hardware Back Button closes Assistant overlays step-by-step (Lightbox -> Bug Composer -> Drawer)
  useHardwareBack(Boolean(lightboxMedia), () => setLightboxMedia(null), 'assistant_lightbox');
  const activeGuestSession = useActiveGuestShareSession();
  const [psstBubbleText, setPsstBubbleText] = useState<string | null>(null);

  // One-Time Friendly First-Impression "Psst [Name]! 👋" Teaser Bubble (after 3.2s, never repeats!)
  useEffect(() => {
    if (isOpen || typeof window === 'undefined') return;
    const isGuestShare = Boolean(activeGuestSession?.token);
    const guestFirst = extractGuestFirstName(activeGuestSession?.guestName);
    const userFirst = extractGuestFirstName(user?.realName || user?.nickname);

    // Only trigger for guests on /share/[token] OR brand-new logged-in users who haven't seen the teaser yet
    const targetKey = isGuestShare
      ? `smartshare_assistant_psst_guest_${activeGuestSession!.token}`
      : user?.id
        ? `smartshare_assistant_psst_user_${user.id}`
        : null;
    if (!targetKey) return;
    if (localStorage.getItem(targetKey) === '1') return;
    if (!isGuestShare && Boolean((user as any)?.assistantMet)) {
      try { localStorage.setItem(targetKey, '1'); } catch {}
      return;
    }

    const firstName = isGuestShare ? guestFirst : userFirst;
    const msg = isGuestShare
      ? (firstName
          ? `פססס... ${firstName}! 👋 אני פה — לחץ עליי לעזרה או לגלות מה עוד MySpace יודעת לעשות ✨`
          : `פססס... היי! 👋 אני פה אם צריך עזרה עם הקבצים ✨`)
      : (firstName
          ? `פססס... ${firstName}! 👋 אני העוזרת האישית שלך — לחץ עליי בכל רגע ✨`
          : null);
    if (!msg) return;

    const spokenMsg = isGuestShare
      ? (firstName
          ? `פססס... ${firstName}! אני פה, לחץ עליי אם תרצה עזרה או לגלות מה עוד מיי ספייס יודעת לעשות.`
          : `פססס... היי! אני פה אם צריך עזרה עם הקבצים.`)
      : `פססס... ${firstName}! אני העוזרת האישית שלך, לחץ עליי בכל רגע.`;

    const showTimer = setTimeout(() => {
      try { localStorage.setItem(targetKey, '1'); } catch {}
      setPsstBubbleText(msg);
      // Attempt natural voice greeting (plays immediately if user already tapped e.g. Guest Identity submit!)
      try {
        speakText(spokenMsg);
      } catch (_) {}
    }, 3200);

    const hideTimer = setTimeout(() => {
      setPsstBubbleText(null);
    }, 12800);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
    };
  }, [activeGuestSession?.token, activeGuestSession?.guestName, user?.id, user?.realName, user?.nickname, isOpen, speakText]);

  useHardwareBack(isOpen && isBugComposerOpen && !lightboxMedia, () => setIsBugComposerOpen(false), 'assistant_bug_composer');
  useHardwareBack(isOpen && !isBugComposerOpen && !lightboxMedia, () => setIsOpen(false), 'assistant_drawer');

  // Apple-clean state reset: closing Dana ALWAYS resets the bug composer so next open starts fresh in chat!
  useEffect(() => {
    if (!isOpen && !isRecordingBugVideo) {
      setIsBugComposerOpen(false);
      setBugPanelTab('new');
    }
  }, [isOpen, isRecordingBugVideo]);

  const setScreenshotWithPreview = (blob: Blob | null) => {
    if (bugScreenshotUrl) URL.revokeObjectURL(bugScreenshotUrl);
    setBugScreenshotBlob(blob);
    setBugScreenshotUrl(blob ? URL.createObjectURL(blob) : null);
  };

  const setVideoWithPreview = (blob: Blob | null, durationSec = 0) => {
    if (bugVideoUrl) URL.revokeObjectURL(bugVideoUrl);
    setBugVideoBlob(blob);
    setBugVideoDurationSec(durationSec);
    setBugVideoUrl(blob ? URL.createObjectURL(blob) : null);
  };

  const loadBugReportsList = async () => {
    setIsLoadingBugList(true);
    try {
      const all = await fetchAllBugReportsForAdmin();
      // If Admin, show all system bug reports; otherwise show only current user's reported bugs
      const visible = user?.isAdmin ? all : all.filter((r) => r.reporter?.uid === (user?.id || 'guest'));
      setBugReportsList(visible);
    } catch (err) {
      console.warn('Error loading bug reports list:', err);
    } finally {
      setIsLoadingBugList(false);
    }
  };

  const handleQuickBugStatusChange = async (reportId: string, nextStatus: 'new' | 'in_progress' | 'resolved') => {
    try {
      await updateBugReportStatus(reportId, nextStatus);
      setBugReportsList((prev) => prev.map((r) => (r.id === reportId ? { ...r, status: nextStatus } : r)));
    } catch (_) {}
  };

  const handleQuickBugDelete = async (reportId: string) => {
    try {
      await deleteBugReportRecord(reportId);
      setBugReportsList((prev) => prev.filter((r) => r.id !== reportId));
    } catch (_) {}
  };

  const openBugComposerWithDefaultNote = (initialNote?: string) => {
    if (initialNote) {
      setBugDescription(initialNote);
    } else if (!bugDescription) {
      const lastUserMsg = [...messages].reverse().find((m) => m.sender === 'user');
      if (lastUserMsg?.text) setBugDescription(lastUserMsg.text);
    }
    setBugSentSuccess(false);
    setIsBugComposerOpen(true);
    setIsOpen(true);
    loadBugReportsList();
  };

  // 1. Hide Assistant -> Capture Instant WebP Screenshot (<30ms) -> Reopen Assistant
  const handleTakeBugScreenshot = async (initialNote?: string) => {
    stopSpeaking();
    if (initialNote) setBugDescription(initialNote);
    else if (!bugDescription) {
      const lastUserMsg = [...messages].reverse().find((m) => m.sender === 'user');
      if (lastUserMsg?.text) setBugDescription(lastUserMsg.text);
    }

    setIsHidingForCapture(true);
    await new Promise((r) => setTimeout(r, 220));
    try {
      const blob = await captureLiveScreenBlob();
      setScreenshotWithPreview(blob);
    } catch (err) {
      console.warn('Screenshot capture error:', err);
    } finally {
      setIsHidingForCapture(false);
      setBugSentSuccess(false);
      setIsBugComposerOpen(true);
      setIsOpen(true);
    }
  };

  // 2. Hide Assistant -> Record 35s Countdown Live Video + Voice + Touch -> Reopen Assistant
  const handleStartBugVideoRecording = async (initialNote?: string) => {
    stopSpeaking();
    if (initialNote) setBugDescription(initialNote);
    else if (!bugDescription) {
      const lastUserMsg = [...messages].reverse().find((m) => m.sender === 'user');
      if (lastUserMsg?.text) setBugDescription(lastUserMsg.text);
    }

    setIsHidingForCapture(true);
    setIsRecordingBugVideo(true);
    setIsVideoRecordingAssistantVisible(false);
    setIsRecordingMicMuted(false);
    setRecordingRemainingSec(BUG_VIDEO_MAX_SECONDS);

    await new Promise((r) => setTimeout(r, 180));
    const recorder = new LiveBugVideoRecorder();
    videoRecorderRef.current = recorder;

    try {
      await recorder.start(
        (remaining) => {
          setRecordingRemainingSec(remaining);
        },
        (videoBlob, durationSec) => {
          setIsRecordingBugVideo(false);
          setIsHidingForCapture(false);
          setVideoWithPreview(videoBlob, durationSec);
          setBugSentSuccess(false);
          setIsBugComposerOpen(true);
          setIsOpen(true);
          videoRecorderRef.current = null;
        }
      );
    } catch (err: any) {
      setIsRecordingBugVideo(false);
      setIsHidingForCapture(false);
      setIsBugComposerOpen(true);
      setIsOpen(true);
      alert(err?.message || 'לא ניתן להתחיל הקלטת וידאו במכשיר זה.');
    }
  };

  const handleStopBugVideoRecording = () => {
    if (videoRecorderRef.current) {
      videoRecorderRef.current.stop();
    }
  };

  const handleAttachGalleryFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVid = file.type.startsWith('video/');
    if (isVid) {
      setVideoWithPreview(file, 0);
    } else {
      setScreenshotWithPreview(file);
    }
    setIsBugComposerOpen(true);
    e.target.value = '';
  };

  const handleSubmitBugReport = async () => {
    if (isUploadingBugReport) return;
    setIsUploadingBugReport(true);
    setBugUploadProgress(1);
    try {
      await submitBugReportToAdmin({
        user,
        screenContext,
        description: bugDescription || 'דיווח תקלה דרך הסוכן האישי',
        recentMessages: messages.map((m) => ({ sender: m.sender, text: m.text })),
        screenshotBlob: bugScreenshotBlob,
        videoBlob: bugVideoBlob,
        mediaDurationSec: bugVideoDurationSec,
        onUploadProgress: (pct) => setBugUploadProgress(Math.max(1, pct))
      });
      setBugUploadProgress(100);
      setBugSentSuccess(true);
      await loadBugReportsList();
      setTimeout(() => {
        setBugSentSuccess(false);
        setBugDescription('');
        setScreenshotWithPreview(null);
        setVideoWithPreview(null, 0);
        setBugPanelTab('list');
      }, 1200);
    } catch (err) {
      console.error('Failed submitting bug report:', err);
      alert('אירעה שגיאה בשליחת הדיווח. אנא נסה שוב.');
    } finally {
      setIsUploadingBugReport(false);
      setBugUploadProgress(0);
    }
  };

  // DRAGGABLE POSITION STATE (Persisted across pages)
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{
    isDragging: boolean;
    hasDragged: boolean;
    startX: number;
    startY: number;
    initX: number;
    initY: number;
  }>({
    isDragging: false,
    hasDragged: false,
    startX: 0,
    startY: 0,
    initX: 0,
    initY: 0
  });

  // Modal Dragging State (clamped strictly inside visible viewport so the drag header & ✕ NEVER go off-screen!)
  const modalContainerRef = useRef<HTMLDivElement | null>(null);

  const clampModalOffset = (
    raw: { x: number; y: number },
    anchorPos: { x: number; y: number } | null
  ): { x: number; y: number } => {
    if (typeof window === 'undefined') return { x: 0, y: 0 };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw < 640;

    const measuredW = modalContainerRef.current?.offsetWidth || 0;
    const measuredH = modalContainerRef.current?.offsetHeight || 0;
    const modalW = measuredW > 0 ? measuredW : (isMobile ? Math.max(240, vw - 24) : Math.min(380, vw - 32));
    const modalH = measuredH > 0
      ? measuredH
      : (isMobile ? Math.min(vh * 0.68, vh - 130) : Math.min(540, vh - 110));

    const baseBottom = isMobile ? 100 : 90;
    const baseTop = vh - baseBottom - modalH;
    const baseLeft = isMobile
      ? 12
      : (anchorPos ? Math.min(Math.max(16, anchorPos.x - 340), vw - 400) : vw - 24 - modalW);

    // Keep top drag header at least 10px below top of screen AND at least 110px above bottom edge
    const minY = 10 - baseTop;
    const maxY = Math.max(minY, (vh - 110) - baseTop);
    // Keep entire drawer within [8px .. vw - 8px] horizontally so ✕ button & avatar are never clipped
    const minX = 8 - baseLeft;
    const maxX = Math.max(minX, (vw - 8) - (baseLeft + modalW));

    const nextX = Math.round(Math.min(Math.max(Number(raw.x) || 0, minX), maxX));
    const nextY = Math.round(Math.min(Math.max(Number(raw.y) || 0, minY), maxY));
    return { x: nextX, y: nextY };
  };

  const [modalPosOffset, setModalPosOffset] = useState<{ x: number; y: number }>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('smartshare_assistant_modal_pos');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
            return clampModalOffset(parsed, null);
          }
        }
      } catch (_) {}
    }
    return { x: 0, y: 0 };
  });

  // Auto-recover any previously stuck/off-screen saved position whenever drawer opens or screen resizes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const enforceBounds = () => {
      setModalPosOffset((prev) => {
        const clamped = clampModalOffset(prev, position);
        if (clamped.x !== prev.x || clamped.y !== prev.y) {
          try {
            localStorage.setItem('smartshare_assistant_modal_pos', JSON.stringify(clamped));
          } catch (_) {}
          return clamped;
        }
        return prev;
      });
    };
    enforceBounds();
    const rafId = window.requestAnimationFrame(enforceBounds);
    window.addEventListener('resize', enforceBounds);
    window.addEventListener('orientationchange', enforceBounds);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', enforceBounds);
      window.removeEventListener('orientationchange', enforceBounds);
    };
  }, [isOpen, position]);

  const resetModalPosition = () => {
    const centered = { x: 0, y: 0 };
    setModalPosOffset(centered);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('smartshare_assistant_modal_pos');
      } catch (_) {}
    }
  };

  const modalDragRef = useRef<{
    isDragging: boolean;
    startX: number;
    startY: number;
    initX: number;
    initY: number;
  }>({
    isDragging: false,
    startX: 0,
    startY: 0,
    initX: 0,
    initY: 0
  });

  const handleModalHeaderPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    // Don't drag if clicking buttons, inputs or links in header
    if (target.closest('button') || target.closest('input') || target.closest('a')) {
      return;
    }

    modalDragRef.current = {
      isDragging: true,
      startX: e.clientX,
      startY: e.clientY,
      initX: modalPosOffset.x,
      initY: modalPosOffset.y
    };

    const handlePointerMove = (moveEvt: PointerEvent) => {
      if (!modalDragRef.current.isDragging) return;
      const dx = moveEvt.clientX - modalDragRef.current.startX;
      const dy = moveEvt.clientY - modalDragRef.current.startY;
      setModalPosOffset(
        clampModalOffset(
          {
            x: modalDragRef.current.initX + dx,
            y: modalDragRef.current.initY + dy
          },
          position
        )
      );
    };

    const handlePointerUp = () => {
      if (modalDragRef.current.isDragging) {
        modalDragRef.current.isDragging = false;
        setModalPosOffset((pos) => {
          const clamped = clampModalOffset(pos, position);
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('smartshare_assistant_modal_pos', JSON.stringify(clamped));
            } catch (_) {}
          }
          return clamped;
        });
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  // Load saved position on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('smartshare_assistant_pos');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
            const maxX = Math.max(0, window.innerWidth - 65);
            const maxY = Math.max(0, window.innerHeight - 65);
            setPosition({
              x: Math.min(Math.max(10, parsed.x), maxX),
              y: Math.min(Math.max(10, parsed.y), maxY)
            });
            return;
          }
        }
        // Default initial position: Bottom right above floating bar
        setPosition({
          x: Math.max(10, window.innerWidth - 75),
          y: Math.max(10, window.innerHeight - 150)
        });
      } catch (e) {
        console.warn('Error reading assistant pos', e);
      }
    }
  }, []);

  // Drag handlers using window pointer listeners
  const handlePointerDown = (e: React.PointerEvent) => {
    // Only drag with primary pointer button
    if (e.button !== 0) return;
    const currentX = position?.x ?? (window.innerWidth - 75);
    const currentY = position?.y ?? (window.innerHeight - 150);

    dragRef.current = {
      isDragging: true,
      hasDragged: false,
      startX: e.clientX,
      startY: e.clientY,
      initX: currentX,
      initY: currentY
    };

    const handlePointerMove = (moveEvt: PointerEvent) => {
      if (!dragRef.current.isDragging) return;
      const dx = moveEvt.clientX - dragRef.current.startX;
      const dy = moveEvt.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragRef.current.hasDragged = true;
      }
      const newX = Math.min(Math.max(10, dragRef.current.initX + dx), window.innerWidth - 65);
      const newY = Math.min(Math.max(10, dragRef.current.initY + dy), window.innerHeight - 65);
      setPosition({ x: newX, y: newY });
    };

    const handlePointerUp = () => {
      if (dragRef.current.isDragging) {
        dragRef.current.isDragging = false;
        setPosition(pos => {
          if (pos && typeof window !== 'undefined') {
            try {
              localStorage.setItem('smartshare_assistant_pos', JSON.stringify(pos));
            } catch (_) {}
          }
          return pos;
        });
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Clean up speech recognition if drawer closes
  useEffect(() => {
    if (!isOpen && isListening) {
      stopVoiceListening('abort');
    }
  }, [isOpen, isListening, stopVoiceListening]);

  // Unified DRY Speech-to-Text Engine (shared across Dana, Calendar, and Vault Notes!)
  const handleToggleVoiceInput = () => {
    toggleVoiceListening(inputVal);
  };

  const handleSend = async (textToSend?: string) => {
    stopVoiceListening('abort');
    const text = (textToSend || inputVal).trim();
    if (!text) return;
    setInputVal('');
    await sendMessage(text);
  };

  return (
    <>
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*,video/*"
        style={{ display: 'none' }}
        onChange={handleAttachGalleryFile}
      />

      {/* FLOATING 35s COUNTDOWN VIDEO RECORDER HUD (Defaults to Bottom + 1-Tap Top/Bottom Toggle so it NEVER covers top HUD controls!) */}
      {isRecordingBugVideo && (
        <div
          data-bug-recorder-hud="true"
          style={{
            position: 'fixed',
            ...(recorderHudPosition === 'bottom'
              ? { bottom: 'max(14px, env(safe-area-inset-bottom))' }
              : { top: 'max(14px, env(safe-area-inset-top))' }),
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 2147483645,
            background: 'rgba(15, 23, 42, 0.94)',
            backdropFilter: 'blur(8px)',
            color: '#ffffff',
            padding: '5px 8px',
            borderRadius: '22px',
            boxShadow: '0 10px 25px rgba(239, 68, 68, 0.38)',
            border: '2px solid #ef4444',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: '5px',
            direction: 'rtl',
            fontSize: '0.72rem',
            fontWeight: 700,
            maxWidth: 'calc(100vw - 12px)',
          }}
        >
          <button
            type="button"
            onClick={() => setRecorderHudPosition((p) => (p === 'bottom' ? 'top' : 'bottom'))}
            title={recorderHudPosition === 'bottom' ? 'הזז למעלה' : 'הזז למטה'}
            style={{
              background: 'rgba(255,255,255,0.18)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '999px',
              padding: '4px 7px',
              fontSize: '0.72rem',
              fontWeight: 900,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {recorderHudPosition === 'bottom' ? '⬆️' : '⬇️'}
          </button>
          <span
            style={{
              background: recordingRemainingSec <= 10 ? '#dc2626' : '#334155',
              color: '#ffffff',
              padding: '3px 8px',
              borderRadius: '999px',
              fontFamily: 'monospace',
              fontSize: '0.8rem',
              fontWeight: 900,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              flexShrink: 0,
            }}
          >
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ef4444', display: 'inline-block' }} />
            00:{String(recordingRemainingSec).padStart(2, '0')}
          </span>

          {/* Toggle Mic Mute while recording (ideal for noisy environments) */}
          <button
            type="button"
            onClick={() => {
              if (videoRecorderRef.current) {
                const muted = videoRecorderRef.current.toggleMute();
                setIsRecordingMicMuted(muted);
              }
            }}
            style={{
              background: isRecordingMicMuted ? '#f59e0b' : 'rgba(255,255,255,0.22)',
              color: '#ffffff',
              border: '1px solid rgba(255,255,255,0.4)',
              borderRadius: '999px',
              padding: '4px 8px',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
            title={isRecordingMicMuted ? 'המיקרופון מושתק — לחץ להפעלת קול' : 'השתק מיקרופון בזמן ההקלטה (לסביבה רועשת)'}
          >
            {isRecordingMicMuted ? '🔇' : '🎤'}
          </button>

          {/* Toggle Assistant Visibility while recording so user can capture bugs IN the Assistant itself! */}
          <button
            type="button"
            onClick={() => setIsVideoRecordingAssistantVisible((prev) => !prev)}
            style={{
              background: isVideoRecordingAssistantVisible ? '#2563eb' : 'rgba(255,255,255,0.22)',
              color: '#ffffff',
              border: '1px solid rgba(255,255,255,0.4)',
              borderRadius: '999px',
              padding: '4px 8px',
              fontSize: '0.7rem',
              fontWeight: 800,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
            title="הצג או הסתר את חלון העוזר בזמן ההקלטה כדי לצלם תקלה בעוזר עצמו"
          >
            {isVideoRecordingAssistantVisible ? '🤖 הסתר' : '🤖 עוזר'}
          </button>

          <button
            type="button"
            onClick={handleStopBugVideoRecording}
            style={{
              background: 'linear-gradient(135deg, #ef4444, #dc2626)',
              color: '#ffffff',
              border: '1.5px solid #fca5a5',
              borderRadius: '999px',
              padding: '4px 11px',
              fontSize: '0.74rem',
              fontWeight: 900,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              boxShadow: '0 2px 10px rgba(239,68,68,0.55)',
            }}
          >
            ⏹️ סיים ושלח
          </button>
        </div>
      )}

      {/* FLOATING ACTION ORB (Top-most zIndex so it always appears above any open modal!) */}
      {!isHidingForCapture && !isRecordingBugVideo && (
      <div
        className="dana-floating-orb"
        data-assistant-drawer="true"
        onPointerDown={handlePointerDown}
        style={{
          position: 'fixed',
          left: position ? `${position.x}px` : 'auto',
          top: position ? `${position.y}px` : 'auto',
          right: position ? 'auto' : '24px',
          bottom: position ? 'auto' : '150px',
          zIndex: 2147483640,
          direction: 'rtl',
          touchAction: 'none',
          userSelect: 'none'
        }}
      >
        <style>{`
          @keyframes assistantSpeakRipple {
            0% { transform: scale(1); opacity: 0.85; }
            100% { transform: scale(1.65); opacity: 0; }
          }
          @keyframes assistantSpeakBounce {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.09); }
          }
        `}</style>
        {((isSpeaking || externalSpeaking || Boolean(psstBubbleText)) && !isOpen) && (
          <div
            style={{
              position: 'absolute',
              inset: '-4px',
              borderRadius: '50%',
              border: '3px solid #06b6d4',
              background: 'rgba(6, 182, 212, 0.22)',
              pointerEvents: 'none',
              animation: 'assistantSpeakRipple 1.15s ease-out infinite'
            }}
          />
        )}
        {/* One-Time "Psst [Name]! 👋" Teaser Speech Bubble */}
        {!isOpen && psstBubbleText && (
          <div
            dir="rtl"
            onClick={(e) => {
              e.stopPropagation();
              const cleanText = psstBubbleText.replace(/[👋✨]/g, '').trim();
              setPsstBubbleText(null);
              setIsOpen(true);
              if (!isSpeaking) {
                try { speakText(cleanText); } catch (_) {}
              }
            }}
            style={{
              position: 'absolute',
              top: '62px',
              left: position && position.x > (typeof window !== 'undefined' ? window.innerWidth / 2 : 200) ? 'auto' : '0px',
              right: position && position.x > (typeof window !== 'undefined' ? window.innerWidth / 2 : 200) ? '0px' : 'auto',
              width: '235px',
              background: 'linear-gradient(135deg, #ffffff 0%, #eef2ff 100%)',
              color: '#1e1b4b',
              border: '2px solid #6366f1',
              borderRadius: '16px',
              padding: '0.6rem 0.75rem',
              boxShadow: '0 12px 30px rgba(79, 70, 229, 0.28)',
              fontSize: '0.77rem',
              fontWeight: 800,
              lineHeight: 1.4,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.4rem',
              zIndex: 1000010,
            }}
          >
            <span style={{ flex: 1 }}>{psstBubbleText}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPsstBubbleText(null);
              }}
              style={{
                border: 'none',
                background: 'rgba(99,102,241,0.12)',
                color: '#4338ca',
                borderRadius: '50%',
                width: '20px',
                height: '20px',
                fontSize: '0.68rem',
                cursor: 'pointer',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              title="סגור"
            >
              ✕
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            // Only trigger click if user didn't drag
            if (!dragRef.current.hasDragged) {
              toggleOpen();
            }
          }}
          style={{
            position: 'relative',
            width: '54px',
            height: '54px',
            borderRadius: '50%',
            background: (isSpeaking || externalSpeaking)
              ? 'linear-gradient(135deg, #2563eb 0%, #06b6d4 100%)'
              : 'linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%)',
            border: '2.5px solid #ffffff',
            color: '#ffffff',
            fontSize: '1.4rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'grab',
            boxShadow: (isSpeaking || externalSpeaking)
              ? '0 0 0 5px rgba(6, 182, 212, 0.35), 0 8px 28px rgba(37, 99, 235, 0.6)'
              : '0 8px 24px rgba(79, 70, 229, 0.45)',
            transition: 'transform 0.15s ease',
            transform: isOpen ? 'scale(0.92)' : 'scale(1)',
            animation: (isSpeaking || externalSpeaking) && !isOpen ? 'assistantSpeakBounce 0.9s ease-in-out infinite' : 'none'
          }}
          title={`${activePersona.name} — ${activePersona.roleLabel} (גרור כדי להזיז לכל מקום)`}
        >
          {isOpen ? (
            '✕'
          ) : (
            <img
              src={activePersona.avatarUrl}
              alt={activePersona.name}
              draggable={false}
              style={{
                width: '100%',
                height: '100%',
                borderRadius: '50%',
                objectFit: 'cover',
                pointerEvents: 'none'
              }}
            />
          )}
        </button>
      </div>
      )}

      {/* Smart Auto-Collapse Success Pill: shows what Dana just did without blocking the live screen! */}
      {!isOpen && actionToast && (
        <div
          dir="rtl"
          data-assistant-ignore="true"
          style={{
            position: 'fixed',
            top: '14px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1000010,
            maxWidth: '94vw',
            background: 'linear-gradient(135deg, #064e3b 0%, #047857 100%)',
            color: '#ffffff',
            borderRadius: '999px',
            padding: '0.48rem 0.85rem',
            boxShadow: '0 10px 30px rgba(6, 78, 59, 0.38)',
            border: '1px solid rgba(255,255,255,0.22)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.55rem',
            fontSize: '0.78rem',
            fontWeight: 800,
          }}
        >
          <span>✅</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '46vw' }}>
            {actionToast.message}
          </span>
          {actionToast.undoId && (
            <button
              type="button"
              onClick={() => void undoLastActionToast()}
              style={{
                border: '1px solid rgba(255,255,255,0.45)',
                background: 'rgba(255,255,255,0.18)',
                color: '#ffffff',
                borderRadius: '999px',
                padding: '2px 8px',
                fontSize: '0.72rem',
                fontWeight: 900,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
              title="בטל את הפעולה והחזר למצב הקודם"
            >
              ↩️ בטל
            </button>
          )}
          {isSpeaking && (
            <button
              type="button"
              onClick={stopSpeaking}
              style={{ border: 'none', background: 'rgba(255,255,255,0.2)', color: '#fff', borderRadius: '999px', padding: '2px 7px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
              title="השתק דיבור"
            >
              🔇
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              dismissActionToast();
              setIsOpen(true);
            }}
            style={{ border: 'none', background: 'rgba(255,255,255,0.2)', color: '#fff', borderRadius: '999px', padding: '2px 8px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}
          >
            💬 צ׳אט
          </button>
          <button
            type="button"
            onClick={dismissActionToast}
            style={{ border: 'none', background: 'none', color: '#d1fae5', fontSize: '0.85rem', fontWeight: 900, cursor: 'pointer', padding: '0 2px' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* ASSISTANT SLIDE-OVER DRAWER (Top-most zIndex so it always appears above any open modal) */}
      {isOpen && (!isHidingForCapture || isVideoRecordingAssistantVisible) && (!isRecordingBugVideo || isVideoRecordingAssistantVisible) && (() => {
        const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
        return (
        <div
          ref={modalContainerRef}
          data-assistant-drawer="true"
          style={{
            position: 'fixed',
            left: isMobile ? '12px' : (position ? Math.min(Math.max(16, position.x - 340), window.innerWidth - 400) : 'auto'),
            right: isMobile ? '12px' : (position ? 'auto' : '24px'),
            bottom: isMobile ? '100px' : '90px',
            top: 'auto',
            width: isMobile ? 'auto' : '380px',
            maxWidth: isMobile ? 'none' : 'calc(100vw - 32px)',
            height: isMobile ? '68dvh' : '540px',
            maxHeight: isMobile ? 'calc(100dvh - 130px)' : 'calc(100dvh - 110px)',
            background: '#ffffff',
            borderRadius: '24px',
            boxShadow: '0 20px 45px rgba(0,0,0,0.22)',
            border: '1.5px solid #e2e8f0',
            zIndex: 2147483640,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            direction: 'rtl',
            animation: 'fadeIn 0.2s ease-out',
            transform: `translate3d(${modalPosOffset.x}px, ${modalPosOffset.y}px, 0)`,
            transition: modalDragRef.current.isDragging ? 'none' : 'transform 0.1s ease-out'
          }}
        >
          {/* Header (Draggable on Touch & Mouse, clamped inside viewport, double-click to reset) */}
          <div
            onPointerDown={handleModalHeaderPointerDown}
            onDoubleClick={resetModalPosition}
            style={{
              padding: '10px 14px',
              background: 'linear-gradient(135deg, #4f46e5, #06b6d4)',
              color: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              flexShrink: 0,
              cursor: 'grab',
              touchAction: 'none',
              userSelect: 'none'
            }}
            title="גרור מכאן כדי להזיז את חלון העוזר לכל מקום במסך"
          >
            {/* Visual Drag Handle Bar */}
            <div style={{ alignSelf: 'center', width: '36px', height: '4px', background: 'rgba(255,255,255,0.4)', borderRadius: '999px', marginBottom: '2px' }} />
            {/* Top Row: Persona Avatar + Name + Version on Right | Persona Settings + Reset + Close ✕ on Left */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <img
                  src={activePersona.avatarUrl}
                  alt={activePersona.name}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: '2px solid rgba(255,255,255,0.85)',
                    flexShrink: 0
                  }}
                />
                <span style={{ fontWeight: 900, fontSize: '0.94rem', whiteSpace: 'nowrap' }}>
                  {activePersona.name}
                </span>
                <span style={{ fontSize: '0.66rem', background: 'rgba(255,255,255,0.25)', padding: '1px 6px', borderRadius: '6px', fontWeight: 700, flexShrink: 0 }}>
                  {APP_VERSION}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => setShowPersonaPicker((prev) => !prev)}
                  style={{
                    background: showPersonaPicker ? '#ffffff' : 'rgba(255,255,255,0.22)',
                    border: 'none',
                    borderRadius: '8px',
                    color: showPersonaPicker ? '#4338ca' : '#ffffff',
                    padding: '0 7px',
                    height: '28px',
                    fontSize: '0.73rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '3px'
                  }}
                  title="החלף דובר/ת וקול"
                >
                  ⚙️ דובר
                </button>
                <button
                  type="button"
                  onClick={clearChat}
                  style={{
                    background: 'rgba(255,255,255,0.18)',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#ffffff',
                    width: '28px',
                    height: '28px',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                  title="אפס שיחה"
                >
                  🔄
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  style={{
                    background: 'rgba(255,255,255,0.25)',
                    border: 'none',
                    borderRadius: '50%',
                    color: '#ffffff',
                    width: '28px',
                    height: '28px',
                    fontSize: '0.95rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                  title="סגור עוזר אישי"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Bottom Row: AI Status on Right | Action Controls (Bug, Speed, Auto-Speak, Stop) on Left */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
              <div style={{ fontSize: '0.67rem', opacity: 0.95, display: 'flex', alignItems: 'center', gap: '5px' }}>
                {(() => {
                  const lastAst = [...messages].reverse().find(m => m.sender === 'assistant' && m.source);
                  if (!lastAst) {
                    return <span style={{ background: 'rgba(16,185,129,0.32)', padding: '2px 7px', borderRadius: '6px', fontWeight: 800 }}>✨ AI מוכן</span>;
                  }
                  return lastAst.source === 'cloud_llm' ? (
                    <span style={{ background: 'rgba(16,185,129,0.35)', padding: '2px 7px', borderRadius: '6px', fontWeight: 800 }}>✨ AI חכם פעיל</span>
                  ) : (
                    <span style={{ background: 'rgba(245,158,11,0.35)', padding: '2px 7px', borderRadius: '6px', fontWeight: 800 }}>
                      🧠 מקומי{lastAst.fallbackReason ? ` (${lastAst.fallbackReason})` : ''}
                    </span>
                  );
                })()}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
                {/* Report Bug to Admin Quick Button */}
                <button
                  type="button"
                  onClick={() => {
                    if (isBugComposerOpen) setIsBugComposerOpen(false);
                    else openBugComposerWithDefaultNote();
                  }}
                  style={{
                    background: isBugComposerOpen ? '#ef4444' : 'rgba(239,68,68,0.35)',
                    border: '1px solid rgba(255,255,255,0.5)',
                    borderRadius: '8px',
                    color: '#ffffff',
                    padding: '2px 7px',
                    fontSize: '0.70rem',
                    fontWeight: 800,
                    cursor: 'pointer'
                  }}
                  title="דווח על תקלה למנהל המערכת (צילום מסך או סרטון 35 שניות)"
                >
                  🐞 תקלה
                </button>

                {/* Playback Speed Selector */}
                <button
                  type="button"
                  onClick={() => {
                    const rates = [0.85, 1.0, 1.15, 1.35, 1.5];
                    const curIdx = rates.findIndex(r => Math.abs(r - playbackRate) < 0.05);
                    const nextRate = rates[(curIdx + 1) % rates.length];
                    setPlaybackRate(nextRate);
                  }}
                  style={{
                    background: 'rgba(255,255,255,0.2)',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#ffffff',
                    padding: '2px 6px',
                    fontSize: '0.70rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                  title="שנה מהירות הקראה"
                >
                  {playbackRate}x
                </button>

                {/* Auto-Speak Toggle Button */}
                <button
                  type="button"
                  onClick={toggleAutoSpeak}
                  style={{
                    background: autoSpeak ? '#10b981' : 'rgba(255,255,255,0.2)',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#ffffff',
                    padding: '2px 7px',
                    fontSize: '0.71rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '3px'
                  }}
                  title={autoSpeak ? 'הקראה אוטומטית פועלת - לחץ לכיבוי' : 'הקראה אוטומטית כבויה - לחץ להפעלה'}
                >
                  {autoSpeak ? '🔊 אוטו' : '🔇 שקט'}
                </button>

                {isSpeaking && (
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    style={{
                      background: 'rgba(239,68,68,0.85)',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#ffffff',
                      padding: '2px 7px',
                      fontSize: '0.71rem',
                      fontWeight: 800,
                      cursor: 'pointer'
                    }}
                    title="הפסק הקראה"
                  >
                    ⏹️ עצור
                  </button>
                )}
              </div>
            </div>
          </div>

          {showPersonaPicker && (
            <AssistantPersonaPicker
              selectedPersonaId={selectedPersonaId}
              onSelectPersona={setSelectedPersonaId}
              onPreviewPersona={previewPersonaVoice}
              onClose={() => setShowPersonaPicker(false)}
            />
          )}

          {/* Context Banner */}
          <div style={{ padding: '5px 12px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontSize: '0.71rem', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span>📍</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                מיקום נוכחי:{' '}
                {screenContext.spaceTitle
                  ? `מרחב "${screenContext.spaceTitle}"${screenContext.currentFolderName ? ` › ${screenContext.currentFolderName}` : ''}`
                  : screenContext.route && screenContext.route !== '/'
                    ? (typeof document !== 'undefined'
                        ? (document.querySelector('h1, h2')?.textContent?.trim().slice(0, 32) || screenContext.route)
                        : screenContext.route)
                    : 'דף ראשי'}
              </span>
            </div>
            {screenContext.activeWidget && screenContext.activeWidget !== 'general' && (
              <span style={{ fontSize: '0.65rem', background: '#e0e7ff', color: '#4338ca', padding: '1px 6px', borderRadius: '4px', fontWeight: 700, flexShrink: 0 }}>
                {screenContext.activeWidget === 'accounting' ? 'הוצאות' : screenContext.activeWidget === 'documents' ? 'מסמכים' : screenContext.activeWidget === 'fileshare' ? 'שיתוף' : screenContext.activeWidget === 'partners' ? 'שותפים' : screenContext.activeWidget}
              </span>
            )}
          </div>

          {/* BUG REPORT COMPOSER & LIVE BUG LIST PANEL (Collapsible with clear visual toggle) */}
          {isBugComposerOpen && (
            <div
              style={{
                background: '#fff1f2',
                borderBottom: '2px solid #fecdd3',
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                minHeight: 0,
                maxHeight: '100%',
                overflow: 'hidden'
              }}
            >
              {/* Top Bar with 2 Tabs: New Bug vs Bug List & Status */}
              <div style={{ padding: '7px 12px', borderBottom: '1px solid #fecdd3', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexShrink: 0 }}>
                <div style={{ display: 'flex', gap: '5px' }}>
                  <button
                    type="button"
                    onClick={() => setBugPanelTab('new')}
                    style={{
                      background: bugPanelTab === 'new' ? '#be123c' : '#ffffff',
                      color: bugPanelTab === 'new' ? '#ffffff' : '#9f1239',
                      border: '1px solid #f43f5e',
                      borderRadius: '8px',
                      padding: '4px 9px',
                      fontSize: '0.72rem',
                      fontWeight: 900,
                      cursor: 'pointer'
                    }}
                  >
                    ➕ דיווח חדש
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBugPanelTab('list');
                      loadBugReportsList();
                    }}
                    style={{
                      background: bugPanelTab === 'list' ? '#be123c' : '#ffffff',
                      color: bugPanelTab === 'list' ? '#ffffff' : '#9f1239',
                      border: '1px solid #f43f5e',
                      borderRadius: '8px',
                      padding: '4px 9px',
                      fontSize: '0.72rem',
                      fontWeight: 900,
                      cursor: 'pointer'
                    }}
                  >
                    📋 רשימת תקלות וסטטוס ({bugReportsList.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsBugComposerOpen(false)}
                  style={{ background: 'transparent', border: 'none', color: '#9f1239', cursor: 'pointer', fontWeight: 900, fontSize: '0.76rem' }}
                >
                  ✕ סגור
                </button>
              </div>

              {bugPanelTab === 'list' ? (
                <div
                  style={{
                    padding: '8px 10px',
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    fontSize: '0.73rem'
                  }}
                >
                  {isLoadingBugList ? (
                    <div style={{ textAlign: 'center', padding: '16px', color: '#64748b', fontWeight: 700 }}>
                      טוען רשימת תקלות...
                    </div>
                  ) : bugReportsList.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '16px', color: '#64748b', fontWeight: 700 }}>
                      אין תקלות ברשימה כרגע.
                    </div>
                  ) : (
                    bugReportsList.map((rep, idx) => {
                      const statusColors = {
                        new: { label: '🔴 חדש', bg: '#fff1f2', text: '#be123c' },
                        in_progress: { label: '🟡 בטיפול', bg: '#fef3c7', text: '#b45309' },
                        resolved: { label: '🟢 טופל', bg: '#dcfce7', text: '#15803d' }
                      };
                      const st = statusColors[rep.status] || statusColors.new;

                      return (
                        <div
                          key={rep.id || idx}
                          style={{
                            background: '#ffffff',
                            border: '1px solid #fda4af',
                            borderRadius: '10px',
                            padding: '8px 10px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '5px'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                            <span style={{ fontWeight: 900, color: '#0f172a', fontSize: '0.78rem' }}>
                              #{idx + 1} • {rep.description}
                            </span>
                            <span style={{ background: st.bg, color: st.text, padding: '2px 7px', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 900, flexShrink: 0 }}>
                              {st.label}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', fontSize: '0.68rem', color: '#64748b' }}>
                            <span>
                              👤 {rep.reporter?.name || 'אורח'} • 📍 {rep.telemetry?.spaceTitle || 'דף ראשי'} • 🕒 {new Date(rep.createdAt).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                            </span>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                              {/* Allow reporter & admin to view the recorded video/screenshot right from the list */}
                              {(rep.videoUrl || (rep.mediaUrl && rep.mediaType === 'video')) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxMedia({
                                      url: rep.videoUrl || rep.mediaUrl!,
                                      type: 'video',
                                      title: rep.description
                                    })
                                  }
                                  style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '6px', padding: '2px 7px', fontSize: '0.66rem', fontWeight: 800, cursor: 'pointer' }}
                                >
                                  🎥 צפה בסרטון
                                </button>
                              )}
                              {(rep.screenshotUrl || (rep.mediaUrl && rep.mediaType === 'screenshot')) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxMedia({
                                      url: rep.screenshotUrl || rep.mediaUrl!,
                                      type: 'image',
                                      title: rep.description
                                    })
                                  }
                                  style={{ background: '#f5f3ff', color: '#6d28d9', border: '1px solid #ddd6fe', borderRadius: '6px', padding: '2px 7px', fontSize: '0.66rem', fontWeight: 800, cursor: 'pointer' }}
                                >
                                  📸 צפה בתמונה
                                </button>
                              )}

                              {/* If Admin, allow 1-tap status update & delete directly in the list! */}
                              {user?.isAdmin && rep.id && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleQuickBugStatusChange(rep.id!, 'new')}
                                    style={{ background: rep.status === 'new' ? '#be123c' : '#f1f5f9', color: rep.status === 'new' ? '#fff' : '#475569', border: 'none', borderRadius: '5px', padding: '2px 6px', fontSize: '0.65rem', fontWeight: 800, cursor: 'pointer' }}
                                  >
                                    חדש
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleQuickBugStatusChange(rep.id!, 'in_progress')}
                                    style={{ background: rep.status === 'in_progress' ? '#d97706' : '#f1f5f9', color: rep.status === 'in_progress' ? '#fff' : '#475569', border: 'none', borderRadius: '5px', padding: '2px 6px', fontSize: '0.65rem', fontWeight: 800, cursor: 'pointer' }}
                                  >
                                    בטיפול
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleQuickBugStatusChange(rep.id!, 'resolved')}
                                    style={{ background: rep.status === 'resolved' ? '#16a34a' : '#f1f5f9', color: rep.status === 'resolved' ? '#fff' : '#475569', border: 'none', borderRadius: '5px', padding: '2px 6px', fontSize: '0.65rem', fontWeight: 800, cursor: 'pointer' }}
                                  >
                                    טופל
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleQuickBugDelete(rep.id!)}
                                    style={{ background: '#fee2e2', color: '#b91c1c', border: 'none', borderRadius: '5px', padding: '2px 6px', fontSize: '0.65rem', fontWeight: 800, cursor: 'pointer' }}
                                    title="מחק תקלה"
                                  >
                                    🗑️
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                <>
              {/* Scrollable Composer Body */}
              <div
                style={{
                  padding: '8px 12px',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '7px',
                  fontSize: '0.75rem'
                }}
              >
                {/* Auto-attached User Card Summary (BiDi-isolated chips so icons and text never scramble!) */}
                <div
                  style={{
                    background: '#ffffff',
                    padding: '5px 8px',
                    borderRadius: '8px',
                    border: '1px solid #fecdd3',
                    fontSize: '0.68rem',
                    color: '#475569',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 800, color: '#0f172a' }}>
                    <span>👤</span>
                    <span>{user?.realName || user?.nickname || 'אורח'}</span>
                  </span>
                  <span>•</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                    <span>📱</span>
                    <span dir="ltr">{user?.phone || 'ללא טלפון'}</span>
                  </span>
                  <span>•</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', whiteSpace: 'nowrap' }}>
                    <span>📍</span>
                    <span>{screenContext.spaceTitle || 'דף ראשי'}</span>
                  </span>
                </div>

                {/* Screen Capture / 35s Video Recording Controls */}
                <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => handleTakeBugScreenshot()}
                    style={{
                      flex: 1,
                      background: bugScreenshotUrl ? '#ffe4e6' : '#ffffff',
                      border: '1.5px solid #f43f5e',
                      color: '#be123c',
                      padding: '5px 7px',
                      borderRadius: '8px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    📸 {bugScreenshotUrl ? 'צלם שוב' : 'צלם מסך חי'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartBugVideoRecording()}
                    style={{
                      flex: 1,
                      background: '#e11d48',
                      border: 'none',
                      color: '#ffffff',
                      padding: '5px 7px',
                      borderRadius: '8px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    🎥 {bugVideoUrl ? 'הקלט שוב' : `הקלט סרטון (00:${BUG_VIDEO_MAX_SECONDS})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      color: '#334155',
                      padding: '5px 7px',
                      borderRadius: '8px',
                      fontSize: '0.71rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                    title="צרף צילום מסך או סרטון מהמכשיר"
                  >
                    📎 מהמכשיר
                  </button>
                </div>

                {/* Attached Media Previews (Supports BOTH Screenshot AND Video side-by-side!) */}
                {(bugScreenshotUrl || bugVideoUrl) && (
                  <div style={{ display: 'flex', gap: '6px' }}>
                    {bugScreenshotUrl && (
                      <div style={{ flex: 1, position: 'relative', background: '#0f172a', borderRadius: '8px', overflow: 'hidden', height: '84px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <img src={bugScreenshotUrl} alt="צילום תקלה" style={{ maxHeight: '80px', maxWidth: '100%', objectFit: 'contain' }} />
                        <span style={{ position: 'absolute', bottom: '3px', right: '5px', background: 'rgba(15,23,42,0.8)', color: '#fff', fontSize: '0.62rem', padding: '1px 5px', borderRadius: '4px' }}>
                          📸 תמונה
                        </span>
                        <button
                          type="button"
                          onClick={() => setScreenshotWithPreview(null)}
                          style={{
                            position: 'absolute',
                            top: '4px',
                            left: '4px',
                            background: 'rgba(239,68,68,0.92)',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '5px',
                            padding: '1px 6px',
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            cursor: 'pointer'
                          }}
                        >
                          🗑️ הסר
                        </button>
                      </div>
                    )}
                    {bugVideoUrl && (
                      <div style={{ flex: 1, position: 'relative', background: '#0f172a', borderRadius: '8px', overflow: 'hidden', height: '94px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <video
                          src={bugVideoUrl}
                          muted={isPreviewVideoMuted}
                          controls
                          style={{ maxHeight: '90px', maxWidth: '100%' }}
                        />
                        <div style={{ position: 'absolute', top: '4px', right: '4px', display: 'flex', gap: '4px' }}>
                          <button
                            type="button"
                            onClick={() => setLightboxMedia({ url: bugVideoUrl, type: 'video', title: bugDescription || 'סרטון תקלה שהוקלט' })}
                            style={{
                              background: 'rgba(37, 99, 235, 0.92)',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '5px',
                              padding: '2px 7px',
                              fontSize: '0.66rem',
                              fontWeight: 800,
                              cursor: 'pointer'
                            }}
                            title="פתח סרטון במסך מלא לצפייה ברורה"
                          >
                            ⛶ הגדל
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsPreviewVideoMuted((m) => !m)}
                            style={{
                              background: isPreviewVideoMuted ? 'rgba(245, 158, 11, 0.92)' : 'rgba(15, 23, 42, 0.85)',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '5px',
                              padding: '2px 6px',
                              fontSize: '0.66rem',
                              fontWeight: 800,
                              cursor: 'pointer'
                            }}
                            title={isPreviewVideoMuted ? 'הפעל קול' : 'השתק קול'}
                          >
                            {isPreviewVideoMuted ? '🔇' : '🔊'}
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setVideoWithPreview(null, 0)}
                          style={{
                            position: 'absolute',
                            top: '4px',
                            left: '4px',
                            background: 'rgba(239,68,68,0.92)',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '5px',
                            padding: '2px 6px',
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            cursor: 'pointer'
                          }}
                        >
                          🗑️ הסר
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* User Note Input */}
                <textarea
                  value={bugDescription}
                  onChange={(e) => setBugDescription(e.target.value)}
                  placeholder="תאר בקצרה מה קרה בתקלה..."
                  rows={2}
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '8px',
                    border: '1px solid #fda4af',
                    padding: '6px 8px',
                    fontSize: '0.76rem',
                    fontFamily: 'inherit',
                    resize: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* Pinned Bottom Action Bar (Always visible, never clipped!) */}
              <div style={{ padding: '7px 12px', background: '#ffe4e6', borderTop: '1px solid #fecdd3', display: 'flex', flexDirection: 'column', gap: '5px', flexShrink: 0 }}>
                {isUploadingBugReport && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.69rem', fontWeight: 800, color: '#be123c' }}>
                      <span>☁️ מעלה חבילת דיווח לענן...</span>
                      <span>{bugUploadProgress}%</span>
                    </div>
                    <div style={{ height: '5px', background: '#fecdd3', borderRadius: '999px', overflow: 'hidden' }}>
                      <div style={{ width: `${bugUploadProgress}%`, height: '100%', background: '#e11d48', transition: 'width 0.15s ease' }} />
                    </div>
                  </div>
                )}

                {bugSentSuccess ? (
                  <div style={{ background: '#dcfce7', color: '#166534', padding: '6px', borderRadius: '8px', textAlign: 'center', fontWeight: 800, fontSize: '0.76rem' }}>
                    ✅ הדיווח נשלח בהצלחה למנהל המערכת עם כל הפרטים!
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isUploadingBugReport}
                    onClick={handleSubmitBugReport}
                    style={{
                      width: '100%',
                      background: 'linear-gradient(135deg, #be123c, #e11d48)',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '9px',
                      padding: '8px 12px',
                      fontSize: '0.80rem',
                      fontWeight: 900,
                      cursor: isUploadingBugReport ? 'wait' : 'pointer',
                      boxShadow: '0 4px 10px rgba(225, 29, 72, 0.25)'
                    }}
                  >
                    🚀 שלח חבילת תקלה לאדמין
                  </button>
                )}
              </div>
              </>
              )}
            </div>
          )}

          {/* Messages Container (Only rendered when Bug Composer is NOT open) */}
          {!isBugComposerOpen && (
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                background: '#f8fafc'
              }}
            >
            {messages.map(m => (
              <div
                key={m.id}
                style={{
                  alignSelf: m.sender === 'user' ? 'flex-start' : 'flex-end',
                  maxWidth: '85%',
                  background: m.sender === 'user' ? '#4f46e5' : '#ffffff',
                  color: m.sender === 'user' ? '#ffffff' : '#1e293b',
                  padding: '9px 12px',
                  borderRadius: m.sender === 'user' ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                  fontSize: '0.82rem',
                  lineHeight: 1.45,
                  whiteSpace: 'pre-wrap'
                }}
              >
                {m.text}

                {/* Headless Universal Agent OS — Multi-Step Campaign Card (ADR-009) */}
                {m.sender === 'assistant' && m.proposedPlan && (
                  <div
                    style={{
                      marginTop: '9px',
                      padding: '10px 11px',
                      background:
                        m.planStatus === 'executed'
                          ? '#ecfdf5'
                          : m.planStatus === 'failed'
                            ? '#fef2f2'
                            : m.planStatus === 'rejected'
                              ? '#f8fafc'
                              : '#eef2ff',
                      border: `1.5px solid ${
                        m.planStatus === 'executed'
                          ? '#10b981'
                          : m.planStatus === 'failed'
                            ? '#ef4444'
                            : m.planStatus === 'rejected'
                              ? '#cbd5e1'
                              : '#6366f1'
                      }`,
                      borderRadius: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '7px',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '0.8rem', color: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                      <span>
                        {m.planStatus === 'executed'
                          ? `✅ המערכה הושלמה: ${m.proposedPlan.title}`
                          : m.planStatus === 'executing'
                            ? `⚙️ מריץ מאחורי הקלעים...`
                            : m.planStatus === 'failed'
                              ? `⚠️ נעצר בשגיאה: ${m.proposedPlan.title}`
                              : m.planStatus === 'rejected'
                                ? `❌ בוטל: ${m.proposedPlan.title}`
                                : `🧠 תוכנית מערכה (${m.proposedPlan.steps.length} צעדים)`}
                      </span>
                      {m.proposedPlan.matchedPlaybookUses && m.proposedPlan.matchedPlaybookUses > 0 && (
                        <span style={{ fontSize: '0.67rem', fontWeight: 800, padding: '2px 7px', borderRadius: '999px', background: '#e0e7ff', color: '#4338ca' }}>
                          🧠 תבנית נלמדת ({m.proposedPlan.matchedPlaybookUses})
                        </span>
                      )}
                    </div>

                    {m.proposedPlan.summary && m.planStatus === 'pending' && (
                      <div style={{ fontSize: '0.75rem', color: '#334155' }}>{m.proposedPlan.summary}</div>
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {m.proposedPlan.steps.map((step, idx) => (
                        <div
                          key={step.id || idx}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: '0.74rem',
                            color: step.status === 'failed' ? '#b91c1c' : step.status === 'done' ? '#047857' : '#1e293b',
                            background: 'rgba(255,255,255,0.75)',
                            padding: '4px 7px',
                            borderRadius: '8px',
                            border: '1px solid rgba(148,163,184,0.28)',
                          }}
                        >
                          <span>
                            {step.status === 'done'
                              ? '✅'
                              : step.status === 'running'
                                ? '🔄'
                                : step.status === 'failed'
                                  ? '❌'
                                  : `${idx + 1}.`}
                          </span>
                          <span style={{ fontWeight: 700, flex: 1 }}>{step.label}</span>
                        </div>
                      ))}
                    </div>

                    {m.planReport?.finalMessage && m.planStatus !== 'pending' && (
                      <div style={{ fontSize: '0.75rem', color: m.planStatus === 'failed' ? '#b91c1c' : '#065f46', fontWeight: 700 }}>
                        {m.planReport.finalMessage}
                      </div>
                    )}

                    {(m.planReport?.finalProofUrl || m.planReport?.finalWhatsappUrl) && m.planStatus === 'executed' && (
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {m.planReport.finalWhatsappUrl && (
                          <button
                            type="button"
                            onClick={() => window.open(m.planReport!.finalWhatsappUrl!, '_blank')}
                            style={{
                              flex: 1,
                              padding: '7px 10px',
                              borderRadius: '9px',
                              border: 'none',
                              background: '#16a34a',
                              color: '#fff',
                              fontWeight: 800,
                              fontSize: '0.76rem',
                              cursor: 'pointer',
                            }}
                          >
                            💬 שלח בוואטסאפ
                          </button>
                        )}
                        {m.planReport.finalProofUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              const url = m.planReport!.finalProofUrl!;
                              if (url.startsWith('http')) window.open(url, '_blank');
                              else window.location.href = url;
                            }}
                            style={{
                              flex: 1,
                              padding: '7px 10px',
                              borderRadius: '9px',
                              border: 'none',
                              background: '#059669',
                              color: '#fff',
                              fontWeight: 800,
                              fontSize: '0.76rem',
                              cursor: 'pointer',
                            }}
                          >
                            {m.planReport.finalProofLabel || '🔗 צפה בתוצאה'}
                          </button>
                        )}
                      </div>
                    )}

                    {m.planStatus === 'pending' && (
                      <div style={{ display: 'flex', gap: '6px', marginTop: '2px' }}>
                        <button
                          type="button"
                          onClick={() => approveProposedPlan(m.id)}
                          style={{
                            flex: 1,
                            padding: '7px 10px',
                            borderRadius: '9px',
                            border: 'none',
                            background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                            color: '#fff',
                            fontWeight: 800,
                            fontSize: '0.77rem',
                            cursor: 'pointer',
                          }}
                        >
                          ✅ אשר והפעל מאחורי הקלעים
                        </button>
                        <button
                          type="button"
                          onClick={() => rejectProposedPlan(m.id)}
                          style={{
                            padding: '7px 10px',
                            borderRadius: '9px',
                            border: '1px solid #cbd5e1',
                            background: '#fff',
                            color: '#475569',
                            fontWeight: 700,
                            fontSize: '0.76rem',
                            cursor: 'pointer',
                          }}
                        >
                          ביטול
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Interactive Agent Action Confirmation & Proof-of-Execution Card */}
                {m.sender === 'assistant' && m.proposedAction && (
                  <div
                    style={{
                      marginTop: '9px',
                      padding: '10px 11px',
                      background:
                        m.actionStatus === 'executed'
                          ? '#ecfdf5'
                          : m.actionStatus === 'failed'
                            ? '#fef2f2'
                            : m.actionStatus === 'rejected'
                              ? '#f8fafc'
                              : '#eff6ff',
                      border: `1.5px solid ${
                        m.actionStatus === 'executed'
                          ? '#10b981'
                          : m.actionStatus === 'failed'
                            ? '#ef4444'
                            : m.actionStatus === 'rejected'
                              ? '#cbd5e1'
                              : '#6366f1'
                      }`,
                      borderRadius: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                      <span style={{ fontSize: '0.76rem', fontWeight: 900, color: '#0f172a' }}>
                        {m.actionStatus === 'executed'
                          ? '✅ הפעולה בוצעה בהצלחה'
                          : m.actionStatus === 'failed'
                            ? '⚠️ הפעולה נכשלה'
                            : m.actionStatus === 'rejected'
                              ? '✕ הפעולה בוטלה'
                              : m.actionStatus === 'executing'
                                ? '⏳ מבצע פעולה...'
                                : `⚡ ${m.proposedAction.title}`}
                      </span>
                    </div>

                    {m.proposedAction.summary && m.actionStatus === 'pending' && (
                      <div style={{ fontSize: '0.73rem', color: '#334155', fontWeight: 600 }}>
                        {m.proposedAction.summary}
                      </div>
                    )}

                    {/* Transparent Step-by-Step Execution Timeline with Source Badges (AI vs Self-Learning vs SDK) */}
                    {m.executionSteps && m.executionSteps.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', background: 'rgba(255,255,255,0.85)', padding: '7px 8px', borderRadius: '8px', border: '1px solid rgba(15,23,42,0.06)' }}>
                        {m.executionSteps.map((st, idx) => {
                          const badge =
                            st.source === 'learned_map'
                              ? { text: `🧠 לימוד עצמי${st.learnedHits && st.learnedHits > 1 ? ` ×${st.learnedHits}` : ''}`, bg: '#f3e8ff', color: '#7e22ce' }
                              : st.source === 'sdk_tool'
                                ? { text: '⚡ פונקציה מובנית', bg: '#e0f2fe', color: '#0369a1' }
                                : { text: '✨ AI חכם', bg: '#eef2ff', color: '#4338ca' };
                          return (
                            <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', fontSize: '0.71rem', color: '#1e293b' }}>
                              <span style={{ fontWeight: 700, flex: 1 }}>
                                {st.status === 'done' ? '✅' : st.status === 'failed' ? '⚠️' : '⏳'}{' '}
                                שלב {st.stepNumber}: {st.description}
                              </span>
                              <span style={{
                                background: badge.bg,
                                color: badge.color,
                                padding: '1px 6px',
                                borderRadius: '999px',
                                fontSize: '0.62rem',
                                fontWeight: 800,
                                whiteSpace: 'nowrap'
                              }}>
                                {badge.text}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      m.proposedAction.details && m.proposedAction.details.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', background: 'rgba(255,255,255,0.75)', padding: '6px 8px', borderRadius: '8px', fontSize: '0.71rem', color: '#334155' }}>
                          {m.proposedAction.details
                            .filter((line) => !/ui_\d+/i.test(line))
                            .map((line, i) => (
                              <div key={i}>• {line}</div>
                            ))}
                        </div>
                      )
                    )}

                    {m.actionStatus === 'pending' && (
                      <div style={{ display: 'flex', gap: '6px', marginTop: '2px' }}>
                        <button
                          type="button"
                          onClick={() => approveProposedAction(m.id)}
                          style={{
                            flex: 1,
                            background: 'linear-gradient(135deg, #4f46e5, #06b6d4)',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '8px',
                            padding: '6px 10px',
                            fontSize: '0.74rem',
                            fontWeight: 900,
                            cursor: 'pointer'
                          }}
                        >
                          ✅ אשר ובצע
                        </button>
                        <button
                          type="button"
                          onClick={() => rejectProposedAction(m.id)}
                          style={{
                            background: '#ffffff',
                            color: '#475569',
                            border: '1px solid #cbd5e1',
                            borderRadius: '8px',
                            padding: '6px 10px',
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            cursor: 'pointer'
                          }}
                        >
                          ✕ בטל
                        </button>
                      </div>
                    )}

                    {m.actionResult && (
                      <div style={{ fontSize: '0.73rem', fontWeight: 700, color: m.actionResult.success ? '#065f46' : '#991b1b' }}>
                        {m.actionResult.message}
                      </div>
                    )}

                    {m.actionStatus === 'executed' && m.actionResult?.proofUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          clearHardwareBackBeforeNavigation();
                          router.push(m.actionResult!.proofUrl!);
                          setIsOpen(false);
                        }}
                        style={{
                          alignSelf: 'flex-start',
                          background: '#10b981',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '5px 10px',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                      >
                        {m.actionResult.proofLabel || '👀 צפה בתוצאה על המסך'}
                      </button>
                    )}
                  </div>
                )}

                {/* Automatic Bug Detection Action Card inside the Assistant Reply */}
                {m.sender === 'assistant' && m.isBugIntent && (
                  <div
                    style={{
                      marginTop: '9px',
                      padding: '8px 10px',
                      background: '#fff1f2',
                      border: '1px solid #fecdd3',
                      borderRadius: '10px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px'
                    }}
                  >
                    <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#9f1239' }}>
                      🛠️ זיהיתי שנתקלת בתקלה! רוצה לשלוח אותה לטיפול האדמין?
                    </div>
                    <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => handleTakeBugScreenshot(m.queryText)}
                        style={{
                          background: '#ffffff',
                          border: '1px solid #f43f5e',
                          color: '#be123c',
                          borderRadius: '7px',
                          padding: '4px 8px',
                          fontSize: '0.71rem',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                      >
                        📸 צלם מסך
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartBugVideoRecording(m.queryText)}
                        style={{
                          background: '#e11d48',
                          border: 'none',
                          color: '#ffffff',
                          borderRadius: '7px',
                          padding: '4px 8px',
                          fontSize: '0.71rem',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                      >
                        🎥 הקלט סרטון (00:{BUG_VIDEO_MAX_SECONDS})
                      </button>
                      <button
                        type="button"
                        onClick={() => openBugComposerWithDefaultNote(m.queryText)}
                        style={{
                          background: '#ffe4e6',
                          border: '1px solid #fda4af',
                          color: '#9f1239',
                          borderRadius: '7px',
                          padding: '4px 8px',
                          fontSize: '0.71rem',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                      >
                        📩 פתח דיווח
                      </button>
                    </div>
                  </div>
                )}

                {/* Transparent Engine & Token Cost Pill (Apple Clarity — always shows what actually ran!) */}
                {m.sender === 'assistant' && m.executionMeta && (
                  <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                    {(() => {
                      const meta = m.executionMeta!;
                      const cfg =
                        meta.mode === 'local_zero_tokens'
                          ? { label: '⚡ מקומי • 0 טוקנים', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' }
                          : meta.mode === 'skill_single_call'
                          ? { label: `🎯 סקיל ישיר${meta.skillName ? ` (${meta.skillName})` : ''} • קריאה 1`, bg: '#eef2ff', color: '#3730a3', border: '#c7d2fe' }
                          : meta.mode === 'batch_plan'
                          ? { label: '🚀 ביצוע מקובץ • קריאה 1', bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' }
                          : meta.mode === 'autonomous_loop'
                          ? { label: `🤖 אוטונומי • ${meta.aiCalls} קריאות AI`, bg: '#fffbeb', color: '#b45309', border: '#fde68a' }
                          : { label: '🧠 AI • קריאה 1', bg: '#f8fafc', color: '#475569', border: '#e2e8f0' };
                      return (
                        <span
                          style={{
                            fontSize: '0.64rem',
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: '999px',
                            background: cfg.bg,
                            color: cfg.color,
                            border: `1px solid ${cfg.border}`,
                          }}
                        >
                          {cfg.label}
                          {meta.tokensUsed && meta.tokensUsed > 0 ? ` • ~${meta.tokensUsed.toLocaleString('he-IL')} טוקנים` : ''}
                        </span>
                      );
                    })()}
                  </div>
                )}

                {/* Follow-up suggestions from connected neural edges */}
                {m.sender === 'assistant' && m.followUps && m.followUps.length > 0 && (
                  <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                    {m.followUps.map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => sendMessage(q)}
                        style={{
                          background: '#f1f5f9',
                          border: '1px solid #cbd5e1',
                          borderRadius: '10px',
                          padding: '3px 8px',
                          fontSize: '0.73rem',
                          color: '#334155',
                          cursor: 'pointer',
                          textAlign: 'right'
                        }}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}

                {/* Speak + AI Source Indicator + Helpful/Not-Helpful feedback on assistant answers */}
                {m.sender === 'assistant' && (
                  <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => speakText(m.text)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          fontSize: '0.75rem',
                          color: '#6366f1',
                          padding: 0,
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '3px'
                        }}
                        title="הקרא תשובה בקול"
                      >
                        {isAudioLoading ? '⏳ טוען שמע...' : isSpeaking ? '🔊 מקריא...' : '🔊 הקרא'}
                      </button>
                      {m.source && !m.executionMeta && (
                        <span style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: '6px',
                          background: m.source === 'cloud_llm' ? '#ecfdf5' : '#fffbeb',
                          color: m.source === 'cloud_llm' ? '#047857' : '#b45309',
                          border: `1px solid ${m.source === 'cloud_llm' ? '#a7f3d0' : '#fde68a'}`
                        }}>
                          {m.source === 'cloud_llm' ? '✨ בוצע בעזרת AI' : '🎓 בוצע עצמאית (0 AI)'}
                        </span>
                      )}
                    </div>

                    {m.id !== 'welcome' && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {m.feedback ? (
                          <span style={{ fontSize: '0.72rem', color: m.feedback === 'helpful' ? '#16a34a' : '#d97706', fontWeight: 600 }}>
                            {m.feedback === 'helpful' ? '✓ תודה, עזר!' : '✓ נרשם לשיפור'}
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => submitFeedback(m.id, 'helpful')}
                              title="התשובה עזרה לי"
                              style={{
                                background: '#f0fdf4',
                                border: '1px solid #bbf7d0',
                                borderRadius: '8px',
                                padding: '2px 7px',
                                fontSize: '0.72rem',
                                color: '#15803d',
                                cursor: 'pointer'
                              }}
                            >
                              👍 עזר
                            </button>
                            <button
                              type="button"
                              onClick={() => submitFeedback(m.id, 'not_helpful')}
                              title="התשובה לא הייתה מדויקת"
                              style={{
                                background: '#fef2f2',
                                border: '1px solid #fecaca',
                                borderRadius: '8px',
                                padding: '2px 7px',
                                fontSize: '0.72rem',
                                color: '#b91c1c',
                                cursor: 'pointer'
                              }}
                            >
                              👎 לא מדויק
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div ref={messagesEndRef} />
            </div>
          )}

          {/* Suggested Context-Aware Questions (Shown on fresh open only to keep active chat spacious!) */}
          {!isBugComposerOpen && messages.length <= 1 && suggestedQuestions.length > 0 && (
            <div
              style={{
                padding: '6px 12px',
                background: '#ffffff',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                gap: '6px',
                overflowX: 'auto',
                whiteSpace: 'nowrap'
              }}
            >
              {suggestedQuestions.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSend(q)}
                  style={{
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    color: '#1d4ed8',
                    padding: '3px 9px',
                    borderRadius: '8px',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    flexShrink: 0
                  }}
                >
                  💡 {q}
                </button>
              ))}
            </div>
          )}

          {/* Dedicated Install-Only Screenshot Upload Bar (ONLY shown during active iOS Install Coach!) */}
          {!isBugComposerOpen && isIosInstallCoachActive && (
            <div style={{
              padding: '7px 10px',
              background: '#eff6ff',
              borderTop: '1px solid #bfdbfe',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}>
              <label style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                background: isAnalyzingInstallScreenshot ? '#93c5fd' : 'linear-gradient(135deg, #2563eb, #0284c7)',
                color: '#ffffff',
                borderRadius: '10px',
                padding: '7px 10px',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: isAnalyzingInstallScreenshot ? 'wait' : 'pointer',
                boxShadow: '0 2px 8px rgba(37, 99, 235, 0.28)',
              }}>
                <span>{isAnalyzingInstallScreenshot ? '⏳ מנתח את צילום המסך...' : '📸 הסתבכת? שלח צילום מסך להתקנה'}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={isAnalyzingInstallScreenshot}
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      void analyzeInstallScreenshot(f);
                    }
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={exitIosInstallCoach}
                title="סיימתי להתקין"
                style={{
                  background: '#ffffff',
                  color: '#475569',
                  border: '1px solid #cbd5e1',
                  borderRadius: '9px',
                  padding: '6px 8px',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                סיימתי ✓
              </button>
            </div>
          )}

          {/* Inline Voice Error Toast (Zero window.alert — Rule 22 compliant) */}
          {voiceErrorMsg && !isBugComposerOpen && (
            <div
              dir="rtl"
              style={{
                padding: '7px 12px',
                background: '#fef2f2',
                borderTop: '1px solid #fecaca',
                color: '#b91c1c',
                fontSize: '0.76rem',
                fontWeight: 700,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <span>🎙️ {voiceErrorMsg}</span>
              <button
                type="button"
                onClick={() => setVoiceErrorMsg(null)}
                style={{ border: 'none', background: 'transparent', color: '#b91c1c', fontWeight: 800, cursor: 'pointer' }}
              >
                ×
              </button>
            </div>
          )}

          {/* Smart 1-Tap Pro Skill Quick Chips */}
          {!isBugComposerOpen && (() => {
            const quickChips: Array<{ label: string; prompt: string }> = [
              { label: '☀️ תמונת מצב', prompt: 'תני לי תמונת מצב להיום' },
              { label: '📅 תורים השבוע', prompt: 'אילו תורים יש לי השבוע ומה צפי ההכנסות?' },
              { label: '🏘️ שכירות ממתינה', prompt: 'מה מצב תיק השכירות ומי טרם שילם?' },
              { label: '🧾 בלי חשבונית', prompt: 'אילו הוצאות עדיין בלי חשבונית מס?' },
            ];
            return (
              <div
                dir="rtl"
                style={{
                  display: 'flex',
                  gap: '6px',
                  overflowX: 'auto',
                  padding: '6px 10px 4px',
                  background: '#f8fafc',
                  borderTop: '1px solid #e2e8f0',
                  scrollbarWidth: 'none',
                }}
              >
                {quickChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => void sendMessage(chip.prompt)}
                    style={{
                      flexShrink: 0,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#0f172a',
                      borderRadius: '999px',
                      padding: '4px 10px',
                      fontSize: '0.73rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
                    }}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            );
          })()}

          {/* Input & Voice Controls (Only shown when not composing a bug report) */}
          {!isBugComposerOpen && (
            <form
              onSubmit={e => {
                e.preventDefault();
                handleSend();
              }}
              style={{
                padding: '10px',
                background: '#ffffff',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                gap: '6px',
                alignItems: 'center'
              }}
            >
              {/* Voice Dictation (Speech to Text) */}
              <button
                type="button"
                onClick={handleToggleVoiceInput}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  border: isListening ? '2px solid #ef4444' : '1px solid #cbd5e1',
                  background: isListening ? '#fee2e2' : '#f8fafc',
                  color: isListening ? '#ef4444' : '#475569',
                  fontSize: '1rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  animation: isListening ? 'pulse 1.2s infinite' : 'none'
                }}
                title={isListening ? 'מקליט... לחץ לסיום' : 'הקלט הוראה בדיבור 🎙️'}
              >
                🎙️
              </button>

              <input
                type="text"
                value={inputVal}
                onChange={e => setInputVal(e.target.value)}
                placeholder={isListening ? '🎙️ מאזין לך... דבר עכשיו' : 'שאל משהו בקול או בהקלדה...'}
                style={{
                  flex: 1,
                  padding: '8px 12px',
                  borderRadius: '10px',
                  border: isListening ? '1.5px solid #ef4444' : '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                  direction: 'rtl'
                }}
              />

              <button
                type="submit"
                disabled={!inputVal.trim()}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  border: 'none',
                  background: inputVal.trim() ? '#4f46e5' : '#e2e8f0',
                  color: inputVal.trim() ? '#ffffff' : '#94a3b8',
                  cursor: inputVal.trim() ? 'pointer' : 'default',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.95rem'
                }}
              >
                ➤
              </button>
            </form>
          )}
        </div>
        );
      })()}

      {/* FULLSCREEN LIGHTBOX FOR BUG VIDEO / SCREENSHOT PREVIEW (Works both before sending & from Bug List!) */}
      {lightboxMedia && (
        <div
          data-assistant-drawer="true"
          onClick={() => setLightboxMedia(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2147483647,
            background: 'rgba(15, 23, 42, 0.94)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            gap: '12px',
            direction: 'rtl'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '520px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px'
            }}
          >
            {lightboxMedia.type === 'video' ? (
              <button
                type="button"
                onClick={() => setIsPreviewVideoMuted((m) => !m)}
                style={{
                  background: isPreviewVideoMuted ? '#f59e0b' : 'rgba(255,255,255,0.18)',
                  color: '#ffffff',
                  border: '1px solid rgba(255,255,255,0.35)',
                  borderRadius: '10px',
                  padding: '6px 14px',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  cursor: 'pointer'
                }}
              >
                {isPreviewVideoMuted ? '🔇 הקול מושתק — לחץ להפעלה' : '🔊 השתק קול'}
              </button>
            ) : (
              <span style={{ color: '#e2e8f0', fontSize: '0.82rem', fontWeight: 800 }}>📸 צילום מסך</span>
            )}
            <button
              type="button"
              onClick={() => setLightboxMedia(null)}
              style={{
                background: '#ef4444',
                color: '#ffffff',
                border: 'none',
                borderRadius: '10px',
                padding: '6px 14px',
                fontSize: '0.82rem',
                fontWeight: 900,
                cursor: 'pointer'
              }}
            >
              ✕ סגור צפייה
            </button>
          </div>

          {lightboxMedia.title && (
            <div style={{ color: '#cbd5e1', fontSize: '0.78rem', fontWeight: 700, textAlign: 'center', maxWidth: '520px' }}>
              {lightboxMedia.title}
            </div>
          )}

          {lightboxMedia.type === 'video' ? (
            <video
              onClick={(e) => e.stopPropagation()}
              src={lightboxMedia.url}
              muted={isPreviewVideoMuted}
              controls
              autoPlay
              style={{
                maxWidth: '100%',
                maxHeight: '78dvh',
                borderRadius: '14px',
                background: '#000000',
                boxShadow: '0 20px 50px rgba(0,0,0,0.6)'
              }}
            />
          ) : (
            <img
              onClick={(e) => e.stopPropagation()}
              src={lightboxMedia.url}
              alt="צילום תקלה"
              style={{
                maxWidth: '100%',
                maxHeight: '78dvh',
                borderRadius: '14px',
                objectFit: 'contain',
                boxShadow: '0 20px 50px rgba(0,0,0,0.6)'
              }}
            />
          )}
        </div>
      )}

      {collapsedConfirmToast && !isOpen && (
        <div
          dir="rtl"
          style={{
            position: 'fixed',
            top: 'max(12px, env(safe-area-inset-top, 12px))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 100004,
            width: 'calc(100% - 24px)',
            maxWidth: '420px',
            background: 'rgba(15, 23, 42, 0.94)',
            backdropFilter: 'blur(12px)',
            color: '#ffffff',
            borderRadius: '18px',
            padding: '0.72rem 0.9rem',
            boxShadow: '0 14px 36px rgba(15, 23, 42, 0.3)',
            border: '1px solid rgba(52, 211, 153, 0.4)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
          }}
        >
          <span style={{ fontSize: '1.1rem', flexShrink: 0 }}>✅</span>
          <div style={{ flex: 1, minWidth: 0, fontSize: '0.8rem', fontWeight: 700, lineHeight: 1.35 }}>
            {collapsedConfirmToast.text}
          </div>
          {collapsedConfirmToast.proofUrl && (
            <button
              type="button"
              onClick={() => {
                const url = collapsedConfirmToast.proofUrl!;
                setCollapsedConfirmToast(null);
                router.push(url);
              }}
              style={{
                padding: '0.36rem 0.68rem',
                borderRadius: '999px',
                border: 'none',
                background: '#10b981',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '0.74rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {collapsedConfirmToast.proofLabel || 'פתח'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsedConfirmToast(null)}
            aria-label="סגור הודעה"
            style={{
              border: 'none',
              background: 'transparent',
              color: 'rgba(255,255,255,0.65)',
              fontWeight: 900,
              cursor: 'pointer',
              padding: '2px 4px',
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
};
