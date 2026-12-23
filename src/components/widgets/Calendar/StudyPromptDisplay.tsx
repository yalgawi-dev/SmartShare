'use client';

import React, { useState } from 'react';

interface StudyPromptDisplayProps {
  prompt: string;
}

let sharedTtsAudio: HTMLAudioElement | null = null;

/**
 * iOS-Silent-Switch-Proof English Pronunciation Engine (Rule 2, 4, 21):
 * Plays crisp native MP3 audio via synchronous HTML5 <audio> inside the user tap gesture
 * (bypasses iPhone hardware mute switch & iOS Safari broken speechSynthesis!),
 * with graceful speechSynthesis fallback if offline.
 */
export const speakEnglish = (text: string, onDone?: () => void) => {
  if (typeof window === 'undefined') {
    onDone?.();
    return;
  }
  const clean = text.replace(/___+/g, 'blank').trim();
  if (!clean) {
    onDone?.();
    return;
  }
  const fallbackSpeech = () => {
    try {
      if ('speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = 'en-US';
        utter.rate = 0.88;
        utter.onend = () => onDone?.();
        utter.onerror = () => onDone?.();
        window.speechSynthesis.speak(utter);
        return;
      }
    } catch {
      // ignore
    }
    onDone?.();
  };

  try {
    if (!sharedTtsAudio) {
      sharedTtsAudio = new Audio();
      sharedTtsAudio.preload = 'auto';
    }
    sharedTtsAudio.pause();
    sharedTtsAudio.onended = () => onDone?.();
    sharedTtsAudio.onerror = () => fallbackSpeech();
    sharedTtsAudio.src = `/api/assistant/tts?lang=en&text=${encodeURIComponent(clean)}`;
    const playPromise = sharedTtsAudio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => fallbackSpeech());
    }
  } catch {
    fallbackSpeech();
  }
};

export const StudyPromptDisplay: React.FC<StudyPromptDisplayProps> = ({ prompt }) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  // 1. Check for a quoted English sentence inside `"..."`
  const quoteMatch = prompt.match(/^(.*?)\s*"([^"]+)"\s*(.*)$/);
  if (quoteMatch) {
    const before = quoteMatch[1].replace(/:\s*$/, '').trim();
    const quoted = quoteMatch[2].trim();
    const after = quoteMatch[3].trim();
    const isEnglishQuote = /[A-Za-z]/.test(quoted);

    if (isEnglishQuote) {
      const parts = quoted.split(/(___+)/g);
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.55rem' }}>
          {before && (
            <div dir="rtl" style={{ fontSize: '0.82rem', fontWeight: 800, color: '#64748b', lineHeight: 1.35 }}>
              {before}
            </div>
          )}
          <div
            dir="ltr"
            style={{
              unicodeBidi: 'isolate',
              fontSize: '1.14rem',
              fontWeight: 900,
              color: '#0f172a',
              lineHeight: 1.5,
              textAlign: 'center',
              letterSpacing: '0.01em',
            }}
          >
            {parts.map((part, idx) =>
              /^___+$/.test(part) ? (
                <span
                  key={idx}
                  style={{
                    display: 'inline-block',
                    minWidth: '52px',
                    borderBottom: '2.5px solid #007AFF',
                    margin: '0 4px',
                    verticalAlign: 'baseline',
                  }}
                >
                  &nbsp;
                </span>
              ) : (
                <React.Fragment key={idx}>{part}</React.Fragment>
              )
            )}
          </div>
          {!quoted.includes('___') && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsSpeaking(true);
                speakEnglish(quoted, () => setIsSpeaking(false));
              }}
              style={{
                border: isSpeaking ? '1.5px solid #2563eb' : '1px solid #bfdbfe',
                background: isSpeaking ? '#dbeafe' : '#eff6ff',
                color: '#1d4ed8',
                borderRadius: '999px',
                padding: '4px 11px',
                fontSize: '0.74rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <span>{isSpeaking ? '🗣️' : '🔊'}</span>
              <span>{isSpeaking ? 'משמיע...' : 'השמע באנגלית'}</span>
            </button>
          )}
          {after && (
            <div dir="rtl" style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b' }}>
              {after}
            </div>
          )}
        </div>
      );
    }
  }

  // 2. Check for a Hebrew instruction followed by a Math expression after `:` (e.g. "פתור:  2x + 6 = 16")
  const mathColonMatch = prompt.match(/^([^:]+):\s{1,}(.+)$/);
  if (mathColonMatch && /[0-9x×÷=+\-()√]/.test(mathColonMatch[2]) && !/[א-ת]/.test(mathColonMatch[2])) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.45rem' }}>
        <div dir="rtl" style={{ fontSize: '0.84rem', fontWeight: 800, color: '#64748b' }}>
          {mathColonMatch[1].trim()}
        </div>
        <div
          dir="ltr"
          style={{
            unicodeBidi: 'isolate',
            fontSize: '1.22rem',
            fontWeight: 900,
            color: '#0f172a',
            letterSpacing: '0.02em',
          }}
        >
          {mathColonMatch[2].trim()}
        </div>
      </div>
    );
  }

  // 3. Pure Hebrew / General Knowledge prompt
  return (
    <div dir="rtl" style={{ fontSize: '1.05rem', fontWeight: 900, color: '#1c1c1e', lineHeight: 1.45, textAlign: 'center' }}>
      {prompt}
    </div>
  );
};
