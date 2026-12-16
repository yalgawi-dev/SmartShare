'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Shared Single-Source-of-Truth Hebrew Voice Dictation Hook (Rule 2 & 4 — DRY).
 * Uses native Web Speech API (`he-IL`, 0 AI tokens, instant dictation).
 */
export function useVoiceDictation() {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [supported, setSupported] = useState(false);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      setSupported(Boolean(SR));
    }
    return () => {
      try {
        recognitionRef.current?.stop?.();
      } catch {}
    };
  }, []);

  const toggle = (fieldKey: string, onTranscript: (text: string) => void) => {
    if (typeof window === 'undefined') return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;

    if (activeKey === fieldKey && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setActiveKey(null);
      return;
    }

    try {
      recognitionRef.current?.stop?.();
    } catch {}

    const recognition = new SR();
    recognition.lang = 'he-IL';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event: any) => {
      const transcript = String(event?.results?.[0]?.[0]?.transcript || '').trim();
      if (transcript) onTranscript(transcript);
    };
    recognition.onerror = () => setActiveKey(null);
    recognition.onend = () => setActiveKey(null);

    recognitionRef.current = recognition;
    setActiveKey(fieldKey);
    try {
      recognition.start();
    } catch {
      setActiveKey(null);
    }
  };

  return { supported, activeKey, toggle };
}
