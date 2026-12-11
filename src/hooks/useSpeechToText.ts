'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseSpeechToTextOptions {
  lang?: string;
  /** Default false (best for Android Chrome live streaming without duplication); true for long-form cursor editors */
  continuous?: boolean;
  /** Optional hook called right before starting mic (e.g. stop TTS playback so Android releases AudioFocus!) */
  onBeforeStart?: () => void;
  /** Called live while speaking with the full combined text (when continuous=false) or finalized phrase (when continuous=true) */
  onTranscript: (liveText: string, isFinal: boolean) => void;
  onError?: (reason: string) => void;
}

/**
 * Single-Source-of-Truth Free Live-Streaming Speech-to-Text Engine (Web Speech API, 0 API cost).
 * Battle-tested on Android Chrome & iOS Safari:
 * - Releases AudioFocus via onBeforeStart() with safe retry window when TTS/previous mic was just active
 * - Guarded by a 2.5s `onstart` watchdog so a stalled native session NEVER leaves the mic dead after 1st use
 * - Automatically retries once (260ms) on transient Android/iOS `aborted` / `audio-capture` AudioFocus races
 * - Detaches handlers BEFORE abort() on stop so stale late transcripts never re-populate cleared inputs!
 */
export function useSpeechToText({
  lang = 'he-IL',
  continuous = false,
  onBeforeStart,
  onTranscript,
  onError,
}: UseSpeechToTextOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const recognitionRef = useRef<any>(null);
  const baseTextRef = useRef<string>('');
  const lastProcessedIdxRef = useRef<number>(0);
  const startWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionSeqRef = useRef<number>(0);

  const onBeforeStartRef = useRef(onBeforeStart);
  const onTranscriptRef = useRef(onTranscript);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onBeforeStartRef.current = onBeforeStart;
    onTranscriptRef.current = onTranscript;
    onErrorRef.current = onError;
  }, [onBeforeStart, onTranscript, onError]);

  const clearTimers = useCallback(() => {
    if (startWatchdogRef.current) {
      clearTimeout(startWatchdogRef.current);
      startWatchdogRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(
    (mode: 'abort' | 'stop' = 'abort') => {
      sessionSeqRef.current += 1;
      clearTimers();
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        // Detach handlers FIRST so Android SpeechRecognition cannot flush a late event after clear/send
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.onstart = null;
        try {
          if (mode === 'stop') rec.stop();
          else rec.abort();
        } catch {}
      }
      lastProcessedIdxRef.current = 0;
      setIsListening(false);
    },
    [clearTimers]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setIsSupported(Boolean(SR));
    return () => stopListening('abort');
  }, [stopListening]);

  const launchRecognition = useCallback(
    (seq: number, attempt: number) => {
      if (seq !== sessionSeqRef.current) return;
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SR) return;

      try {
        const recognition = new SR();
        recognition.lang = lang;
        recognition.continuous = continuous;
        recognition.interimResults = !continuous;
        recognition.maxAlternatives = 1;

        recognitionRef.current = recognition;
        let started = false;

        // Watchdog: if Android/iOS native SpeechRecognizer silently hangs without firing onstart
        // (common right after TTS audio finishes!), abort & retry once automatically!
        startWatchdogRef.current = setTimeout(() => {
          if (seq !== sessionSeqRef.current || started) return;
          try {
            recognition.onresult = null;
            recognition.onerror = null;
            recognition.onend = null;
            recognition.onstart = null;
            recognition.abort();
          } catch {}
          if (recognitionRef.current === recognition) {
            recognitionRef.current = null;
          }
          if (attempt === 0) {
            retryTimerRef.current = setTimeout(() => launchRecognition(seq, 1), 220);
          } else {
            setIsListening(false);
            onErrorRef.current?.('המיקרופון לא הגיב בזמן — נסה ללחוץ שוב על סמל המיקרופון.');
          }
        }, 2500);

        recognition.onstart = () => {
          if (seq !== sessionSeqRef.current || recognitionRef.current !== recognition) return;
          started = true;
          if (startWatchdogRef.current) {
            clearTimeout(startWatchdogRef.current);
            startWatchdogRef.current = null;
          }
          setIsListening(true);
        };

        recognition.onresult = (event: any) => {
          if (seq !== sessionSeqRef.current || recognitionRef.current !== recognition) return;
          started = true;
          if (startWatchdogRef.current) {
            clearTimeout(startWatchdogRef.current);
            startWatchdogRef.current = null;
          }
          if (continuous) {
            for (let i = lastProcessedIdxRef.current; i < event.results.length; ++i) {
              if (event.results[i]?.isFinal) {
                const text = (event.results[i]?.[0]?.transcript || '').trim();
                if (text) onTranscriptRef.current(text, true);
                lastProcessedIdxRef.current = i + 1;
              }
            }
            return;
          }

          // Android Chrome proven pattern: latest result holds the cumulative utterance with zero duplication!
          const lastIdx = event.results.length - 1;
          const res = event.results[lastIdx];
          const transcript = (res?.[0]?.transcript || '').trim();
          if (transcript) {
            const base = baseTextRef.current;
            onTranscriptRef.current(base ? `${base} ${transcript}` : transcript, Boolean(res?.isFinal));
          }
        };

        recognition.onerror = (event: any) => {
          if (seq !== sessionSeqRef.current) return;
          if (startWatchdogRef.current) {
            clearTimeout(startWatchdogRef.current);
            startWatchdogRef.current = null;
          }
          const code = event?.error || 'unknown';
          if (recognitionRef.current === recognition) {
            recognitionRef.current = null;
          }

          // Transient AudioFocus race right after TTS playback or previous abort: auto-retry ONCE cleanly!
          if (!started && attempt === 0 && (code === 'aborted' || code === 'audio-capture')) {
            retryTimerRef.current = setTimeout(() => launchRecognition(seq, 1), 260);
            return;
          }

          setIsListening(false);
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            onErrorRef.current?.('הגישה למיקרופון חסומה בדפדפן. אנא אשר גישה למיקרופון בהגדרות הדפדפן.');
          } else if (code === 'audio-capture') {
            onErrorRef.current?.('המיקרופון תפוס כרגע ע״י שמע אחר — נסה ללחוץ שוב בעוד רגע.');
          } else if (code !== 'aborted' && code !== 'no-speech') {
            onErrorRef.current?.('לא ניתן להפעיל מיקרופון כרגע — נסה שוב.');
          }
        };

        recognition.onend = () => {
          if (seq !== sessionSeqRef.current) return;
          if (startWatchdogRef.current) {
            clearTimeout(startWatchdogRef.current);
            startWatchdogRef.current = null;
          }
          if (recognitionRef.current === recognition) {
            recognitionRef.current = null;
            setIsListening(false);
          }
          lastProcessedIdxRef.current = 0;
        };

        recognition.start();
        setIsListening(true);
      } catch {
        recognitionRef.current = null;
        if (attempt === 0) {
          retryTimerRef.current = setTimeout(() => launchRecognition(seq, 1), 260);
        } else {
          setIsListening(false);
          onErrorRef.current?.('שגיאה בהפעלת הזיהוי הקולי — נסה שוב.');
        }
      }
    },
    [lang, continuous]
  );

  const startListening = useCallback(
    (initialExistingText = '') => {
      if (typeof window === 'undefined') return;
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SR) {
        onErrorRef.current?.('דפדפן זה אינו תומך בזיהוי קולי ישיר. אנא השתמש בהקלדה.');
        return;
      }

      const hadActiveSession = Boolean(recognitionRef.current);
      const wasTtsSpeaking =
        typeof window.speechSynthesis !== 'undefined' &&
        (window.speechSynthesis.speaking || window.speechSynthesis.pending);

      onBeforeStartRef.current?.();
      stopListening('abort');

      const seq = sessionSeqRef.current;
      baseTextRef.current = initialExistingText.trim();
      lastProcessedIdxRef.current = 0;

      // Give Android/iOS audio hardware 180ms to release AudioFocus if TTS or a previous mic session was just active!
      if (hadActiveSession || wasTtsSpeaking) {
        setIsListening(true);
        retryTimerRef.current = setTimeout(() => launchRecognition(seq, 0), 180);
      } else {
        launchRecognition(seq, 0);
      }
    },
    [stopListening, launchRecognition]
  );

  const toggleListening = useCallback(
    (initialExistingText = '') => {
      if (isListening || recognitionRef.current) {
        stopListening('stop');
      } else {
        startListening(initialExistingText);
      }
    },
    [isListening, startListening, stopListening]
  );

  return {
    isListening,
    isSupported,
    startListening,
    stopListening,
    toggleListening,
  };
}
