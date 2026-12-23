'use client';

import React from 'react';

interface SmartRuleHintBoxProps {
  hint: string;
  isOpen: boolean;
  onToggle: () => void;
  /** Compact dark-arena mode vs light card mode */
  theme?: 'light' | 'dark';
  buttonLabelClosed?: string;
  buttonLabelOpen?: string;
}

/**
 * Renders rich 12-year-old-friendly grammar/vocab rule hints where any `[[highlighted]]` token
 * pops out as a bold glowing badge (e.g., `He / [[She]] / It -> is`).
 * Single Source of Truth across Curriculum, Daily Study, Battle Arena & Word Match Blitz (Rules 2, 4, 6).
 */
export function renderHighlightedHintText(text: string, theme: 'light' | 'dark' = 'light'): React.ReactNode {
  const parts = String(text || '').split(/(\[\[[^\]]+\]\])/g);
  return parts.map((part, idx) => {
    const match = part.match(/^\[\[([^\]]+)\]\]$/);
    if (!match) return <React.Fragment key={idx}>{part}</React.Fragment>;
    const token = match[1];
    const isLatin = /[A-Za-z]/.test(token);
    return (
      <span
        key={idx}
        dir={isLatin ? 'ltr' : undefined}
        style={{
          display: 'inline-block',
          unicodeBidi: isLatin ? 'isolate' : undefined,
          padding: '0px 6px',
          margin: '0 2px',
          borderRadius: '6px',
          fontWeight: 900,
          background: theme === 'dark' ? '#facc15' : '#fef08a',
          color: theme === 'dark' ? '#0f172a' : '#713f12',
          border: theme === 'dark' ? '1px solid #fde047' : '1px solid #facc15',
          boxShadow: theme === 'dark' ? '0 0 8px rgba(250,204,21,0.45)' : '0 1px 2px rgba(202,138,4,0.18)',
        }}
      >
        {token}
      </span>
    );
  });
}

export const SmartRuleHintBox: React.FC<SmartRuleHintBoxProps> = ({
  hint,
  isOpen,
  onToggle,
  theme = 'light',
  buttonLabelClosed = 'צריך רמז / כלל?',
  buttonLabelOpen = 'הסתר רמז',
}) => {
  if (!hint?.trim()) return null;

  const isDark = theme === 'dark';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          style={{
            border: isOpen
              ? '1.5px solid #f59e0b'
              : isDark
                ? '1px solid rgba(250, 204, 21, 0.45)'
                : '1px solid #cbd5e1',
            background: isOpen
              ? isDark
                ? 'rgba(250, 204, 21, 0.22)'
                : '#fef3c7'
              : isDark
                ? 'rgba(255, 255, 255, 0.08)'
                : '#ffffff',
            color: isOpen
              ? isDark
                ? '#fde047'
                : '#92400e'
              : isDark
                ? '#e2e8f0'
                : '#475569',
            borderRadius: '999px',
            padding: '0.3rem 0.72rem',
            fontSize: '0.74rem',
            fontWeight: 900,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.32rem',
            transition: 'all 0.15s ease',
          }}
        >
          <span>💡</span>
          <span>{isOpen ? buttonLabelOpen : buttonLabelClosed}</span>
        </button>
      </div>

      {isOpen && (
        <div
          dir="rtl"
          style={{
            background: isDark
              ? 'linear-gradient(135deg, rgba(254, 243, 199, 0.14), rgba(59, 130, 246, 0.14))'
              : 'linear-gradient(135deg, #fffbeb, #eff6ff)',
            border: isDark ? '1px solid rgba(250, 204, 21, 0.45)' : '1.5px solid #fde68a',
            borderRadius: '13px',
            padding: '0.6rem 0.78rem',
            fontSize: '0.78rem',
            fontWeight: 700,
            color: isDark ? '#fef9c3' : '#1e293b',
            lineHeight: 1.65,
            textAlign: 'right',
            boxShadow: isDark ? '0 4px 14px rgba(0,0,0,0.25)' : '0 2px 8px rgba(245,158,11,0.1)',
          }}
        >
          <span style={{ fontWeight: 900, color: isDark ? '#fde047' : '#b45309' }}>💡 הכלל להבנה: </span>
          {renderHighlightedHintText(hint, theme)}
        </div>
      )}
    </div>
  );
};
