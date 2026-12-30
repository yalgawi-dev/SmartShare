'use client';

import React, { useEffect, useState } from 'react';
import { lookupEnglishWordHe } from '@/utils/kidsEnglishGlossary';

interface StudyPromptDisplayProps {
  prompt: string;
  /** Optional: when answered, fills `___` live in green and lets the speaker read the full completed sentence! */
  filledAnswer?: string;
  /** Auto-speaks English prompt aloud when the question opens (default true; user can mute with 1 tap) */
  autoSpeak?: boolean;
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
  const clean = text.replace(/___+/g, '... ').trim();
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

export const StudyPromptDisplay: React.FC<StudyPromptDisplayProps> = ({
  prompt,
  filledAnswer,
  autoSpeak = false,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [tappedWord, setTappedWord] = useState<{ en: string; he: string | null } | null>(null);
  const [autoMuted, setAutoMuted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('smartshare_kids_autospeak_muted') === '1';
  });

  useEffect(() => {
    setTappedWord(null);
    if (!autoSpeak || autoMuted) return;
    const m = prompt.match(/"([^"]+)"/);
    if (!m?.[1] || !/[A-Za-z]/.test(m[1])) return;
    const phrase = m[1].trim();
    const timer = window.setTimeout(() => {
      setIsSpeaking(true);
      speakEnglish(phrase, () => setIsSpeaking(false));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [prompt, autoSpeak, autoMuted]);

  // Apple-style clean metadata separation: extract optional "📝 למבחן (...):" prefix into a subtle pill badge
  const examTagMatch = prompt.match(/^(📝\s*[^:]+):\s*(.+)$/);
  const examBadgeLabel = examTagMatch ? examTagMatch[1].trim() : null;
  const cleanPrompt = examTagMatch ? examTagMatch[2].trim() : prompt;

  const examBadgeNode = examBadgeLabel ? (
    <div
      dir="rtl"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.25rem',
        padding: '2px 10px',
        borderRadius: '999px',
        background: '#eef2ff',
        border: '1px solid #c7d2fe',
        color: '#4338ca',
        fontSize: '0.68rem',
        fontWeight: 800,
        lineHeight: 1.3,
      }}
    >
      {examBadgeLabel}
    </div>
  ) : null;

  // 1. Check for a quoted English sentence inside `"..."`
  const quoteMatch = cleanPrompt.match(/^(.*?)\s*"([^"]+)"\s*(.*)$/);
  if (quoteMatch) {
    const before = quoteMatch[1].replace(/:\s*$/, '').trim();
    const quoted = quoteMatch[2].trim();
    const after = quoteMatch[3].trim();
    const isEnglishQuote = /[A-Za-z]/.test(quoted);

    if (isEnglishQuote) {
      const hasBlank = /___+/.test(quoted);
      const sentenceForAudio =
        hasBlank && filledAnswer ? quoted.replace(/___+/g, filledAnswer) : quoted;
      const parts = quoted.split(/(___+)/g);
      const isMultiWord = quoted.trim().split(/\s+/).length >= 2;

      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.45rem' }}>
          {examBadgeNode}
          {before && (
            <div dir="rtl" style={{ fontSize: '0.84rem', fontWeight: 800, color: '#475569', lineHeight: 1.35 }}>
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
              lineHeight: 1.65,
              textAlign: 'center',
              letterSpacing: '0.01em',
            }}
          >
            {parts.map((part, idx) =>
              /^___+$/.test(part) ? (
                filledAnswer ? (
                  <span
                    key={idx}
                    onClick={(e) => {
                      e.stopPropagation();
                      const he = lookupEnglishWordHe(filledAnswer);
                      setTappedWord({ en: filledAnswer, he });
                      speakEnglish(filledAnswer);
                    }}
                    style={{
                      display: 'inline-block',
                      padding: '0 8px',
                      margin: '0 3px',
                      borderRadius: '8px',
                      background: '#dcfce7',
                      color: '#15803d',
                      border: '1.5px solid #22c55e',
                      cursor: 'pointer',
                    }}
                  >
                    {filledAnswer}
                  </span>
                ) : (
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
                )
              ) : (
                <React.Fragment key={idx}>
                  {part.split(/(\s+)/).map((tok, tIdx) => {
                    if (!tok || /^\s+$/.test(tok)) return <React.Fragment key={tIdx}>{tok}</React.Fragment>;
                    const cleanWord = tok.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
                    if (!cleanWord) return <React.Fragment key={tIdx}>{tok}</React.Fragment>;
                    const he = lookupEnglishWordHe(cleanWord);
                    const isSelected = tappedWord?.en.toLowerCase() === cleanWord.toLowerCase();
                    return (
                      <button
                        key={tIdx}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTappedWord({ en: cleanWord, he });
                          speakEnglish(cleanWord);
                        }}
                        title={he ? `${cleanWord} = ${he}` : `השמע ${cleanWord}`}
                        style={{
                          display: 'inline',
                          border: 'none',
                          background: isSelected ? '#fef08a' : 'transparent',
                          color: isSelected ? '#854d0e' : 'inherit',
                          font: 'inherit',
                          padding: '0 2px',
                          borderRadius: '5px',
                          borderBottom: he && isMultiWord ? '1.5px dashed #94a3b8' : 'none',
                          cursor: 'pointer',
                        }}
                      >
                        {tok}
                      </button>
                    );
                  })}
                </React.Fragment>
              )
            )}
          </div>

          {/* Duolingo-style Tap-to-Translate Bubble */}
          {tappedWord && (
            <div
              dir="rtl"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '4px 12px',
                borderRadius: '999px',
                background: '#fef9c3',
                border: '1.5px solid #facc15',
                color: '#713f12',
                fontSize: '0.78rem',
                fontWeight: 900,
              }}
            >
              <span>🔊</span>
              <span dir="ltr" style={{ fontWeight: 900 }}>{tappedWord.en}</span>
              <span>=</span>
              <span>{tappedWord.he || 'מוקרא באנגלית'}</span>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsSpeaking(true);
                speakEnglish(sentenceForAudio, () => setIsSpeaking(false));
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
              <span>
                {isSpeaking
                  ? 'משמיע...'
                  : hasBlank && filledAnswer
                    ? 'השמע משפט מלא'
                    : isMultiWord
                      ? 'השמע משפט'
                      : 'השמע באנגלית'}
              </span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const next = !autoMuted;
                setAutoMuted(next);
                try {
                  window.localStorage.setItem('smartshare_kids_autospeak_muted', next ? '1' : '0');
                } catch {}
              }}
              title={autoMuted ? 'הפעל הקראה אוטומטית' : 'השתק הקראה אוטומטית'}
              style={{
                border: '1px solid #e2e8f0',
                background: autoMuted ? '#f1f5f9' : '#f0fdf4',
                color: autoMuted ? '#64748b' : '#15803d',
                borderRadius: '999px',
                padding: '4px 8px',
                fontSize: '0.68rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {autoMuted ? '🔇 אוטומטי כבוי' : '🔊 אוטומטי פעיל'}
            </button>
            {isMultiWord && !tappedWord && (
              <span dir="rtl" style={{ fontSize: '0.67rem', color: '#64748b', fontWeight: 700 }}>
                👆 לחץ על כל מילה לתרגום והקראה
              </span>
            )}
          </div>
          {after && after !== '?' && (
            <div dir="rtl" style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b' }}>
              {after}
            </div>
          )}
        </div>
      );
    }
  }

  // 2. Check for a Hebrew instruction followed by a Math expression after `:` (e.g. "פתור:  2x + 6 = 16")
  const mathColonMatch = cleanPrompt.match(/^([^:]+):\s{1,}(.+)$/);
  if (mathColonMatch && /[0-9x×÷=+\-()√]/.test(mathColonMatch[2]) && !/[א-ת]/.test(mathColonMatch[2])) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.45rem' }}>
        {examBadgeNode}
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
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem' }}>
      {examBadgeNode}
      <div dir="rtl" style={{ fontSize: '1.08rem', fontWeight: 900, color: '#1c1c1e', lineHeight: 1.4, textAlign: 'center' }}>
        {cleanPrompt}
      </div>
    </div>
  );
};
