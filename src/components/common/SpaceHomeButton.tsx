'use client';

import React from 'react';

interface SpaceHomeButtonProps {
  onClick: () => void;
  variant?: 'dark' | 'light' | 'rounded-square';
  size?: number;
  title?: string;
}

/**
 * Single Source of Truth Apple-style Home Escape-Hatch Button (Rules 2, 4, 6):
 * Always navigates directly to the main Home screen (`/`) in 1 tap from any depth
 * inside a Space, while native OS back gestures & in-page breadcrumbs handle step-by-step back.
 */
export function SpaceHomeButton({
  onClick,
  variant = 'dark',
  size = 34,
  title = 'חזרה לדף הבית',
}: SpaceHomeButtonProps) {
  const isLight = variant === 'light';
  const isSquare = variant === 'rounded-square';

  const style: React.CSSProperties = {
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: isSquare ? '11px' : '50%',
    border: isLight ? '1px solid var(--border-light)' : '1px solid rgba(255, 255, 255, 0.28)',
    background: isLight ? 'transparent' : 'rgba(255, 255, 255, 0.16)',
    color: isLight ? 'var(--text-primary)' : '#ffffff',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    flexShrink: 0,
    padding: 0,
    transition: 'background 0.15s ease, transform 0.12s ease',
    ...(isLight ? { boxShadow: 'var(--shadow-sm)' } : {}),
  };

  const iconSize = Math.round(size * 0.52);

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      style={style}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.15"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 10.5L12 3l9 7.5" />
        <path d="M5.5 9.5V20a1 1 0 0 0 1 1H10v-5.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V21h3.5a1 1 0 0 0 1-1V9.5" />
      </svg>
    </button>
  );
}
