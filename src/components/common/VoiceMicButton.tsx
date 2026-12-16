'use client';

import React from 'react';

interface VoiceMicButtonProps {
  isListening: boolean;
  onClick: () => void;
  title?: string;
  top?: string;
}

/**
 * Reusable Apple-style inline microphone button for any text input or textarea (Rule 2 & 4 — DRY).
 */
export default function VoiceMicButton({
  isListening,
  onClick,
  title,
  top,
}: VoiceMicButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title || (isListening ? 'עצור הקלטה' : 'הכתב בקול בעברית')}
      style={{
        position: 'absolute',
        left: '7px',
        ...(top ? { top } : {}),
        width: '32px',
        height: '32px',
        borderRadius: '9px',
        border: 'none',
        background: isListening ? '#fee2e2' : '#eff6ff',
        color: isListening ? '#dc2626' : '#1d4ed8',
        fontSize: '0.96rem',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      {isListening ? '🔴' : '🎙️'}
    </button>
  );
}
