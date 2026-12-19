'use client';

import React from 'react';
import { APP_VERSION } from '@/constants/version';
import { useCanStepBack } from '@/hooks/useHardwareBack';

export type CoParentingTabId = 'coparent_home' | 'smart_calendar' | 'documents' | 'summary';

interface CoParentingHeaderShellProps {
  title: string;
  activeTab: string;
  onSelectTab: (tab: CoParentingTabId) => void;
  onOpenSettings: () => void;
  onOpenChat: () => void;
  onGoHome: () => void;
}

/**
 * Single, ultra-clean Top App Bar + 4-Tab Segmented Switcher for Co-Parenting spaces.
 * Eliminates duplicate space headers and guarantees zero horizontal overflow on 360px phones.
 */
export const CoParentingHeaderShell: React.FC<CoParentingHeaderShellProps> = ({
  title,
  activeTab,
  onSelectTab,
  onOpenSettings,
  onOpenChat,
  onGoHome,
}) => {
  const canStepBack = useCanStepBack();
  const normalizedTab: CoParentingTabId =
    activeTab === 'smart_calendar'
      ? 'smart_calendar'
      : activeTab === 'documents' || activeTab === 'shelves'
      ? 'documents'
      : activeTab === 'summary' || activeTab === 'transactions'
      ? 'summary'
      : 'coparent_home';

  const tabs: Array<{ id: CoParentingTabId; icon: string; label: string }> = [
    { id: 'coparent_home', icon: '🏡', label: 'בית' },
    { id: 'smart_calendar', icon: '📅', label: 'יומן' },
    { id: 'documents', icon: '📁', label: 'מסמכים' },
    { id: 'summary', icon: '💰', label: 'הוצאות' },
  ];

  return (
    <>
      <div
        dir="rtl"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 95,
          background: 'rgba(248, 250, 252, 0.96)',
          backdropFilter: 'blur(12px)',
          paddingTop: 'max(0.3rem, env(safe-area-inset-top))',
          paddingBottom: '0.45rem',
          paddingLeft: '0.75rem',
          paddingRight: '0.75rem',
          boxShadow: '0 4px 16px rgba(15, 23, 42, 0.08)',
        }}
      >
        <div
          style={{
            maxWidth: '1200px',
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
            width: '100%',
          }}
        >
      {/* Compact Midnight Indigo App Bar */}
      <div
        style={{
          backgroundColor: '#0f172a',
          backgroundImage: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)',
          borderRadius: '16px',
          padding: '0.55rem 0.75rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          boxShadow: '0 6px 18px rgba(15, 23, 42, 0.16)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
          <span style={{ fontSize: '1.25rem', lineHeight: 1, flexShrink: 0 }}>👨‍👩‍👧‍👦</span>
          <div style={{ minWidth: 0 }}>
            <h1
              style={{
                margin: 0,
                fontSize: '0.96rem',
                fontWeight: 900,
                color: '#ffffff',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {title || 'הורות משותפת'}
            </h1>
            <div style={{ fontSize: '0.62rem', color: '#94a3b8', fontWeight: 700, lineHeight: 1.1 }}>
              {APP_VERSION}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
          <button
            type="button"
            onClick={onOpenChat}
            title="צ׳אט הורים מתועד"
            style={iconBtnStyle}
          >
            💬
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            title="הגדרות משפחה וילדים"
            style={iconBtnStyle}
          >
            ⚙️
          </button>
          <button
            type="button"
            onClick={onGoHome}
            title={canStepBack ? 'חזרה צעד אחד אחורה' : 'חזרה לכל המרחבים'}
            style={{
              ...iconBtnStyle,
              ...(canStepBack
                ? {
                    background: 'rgba(255,255,255,0.24)',
                    border: '1.5px solid rgba(255,255,255,0.5)',
                    fontWeight: 900,
                  }
                : {}),
            }}
          >
            {canStepBack ? '↩' : '🏠'}
          </button>
        </div>
      </div>

      {/* Single Clean 4-Tab Switcher (frozen together with top bar across all tabs!) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: '0.3rem',
          background: '#e2e8f0',
          padding: '4px',
          borderRadius: '14px',
        }}
      >
        {tabs.map((t) => {
          const isActive = normalizedTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTab(t.id)}
              style={{
                border: 'none',
                borderRadius: '10px',
                padding: '0.48rem 0.2rem',
                background: isActive ? '#ffffff' : 'transparent',
                color: isActive ? '#1e1b4b' : '#475569',
                fontWeight: isActive ? 900 : 700,
                fontSize: '0.76rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.25rem',
                boxShadow: isActive ? '0 2px 8px rgba(15, 23, 42, 0.1)' : 'none',
                transition: 'all 0.16s ease',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
              }}
            >
              <span>{t.icon}</span>
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>
        </div>
      </div>
      {/* Top clearance is owned by the parent Space container so global banners are never clipped */}
    </>
  );
};

const iconBtnStyle: React.CSSProperties = {
  width: '34px',
  height: '34px',
  borderRadius: '50%',
  border: '1px solid rgba(255, 255, 255, 0.16)',
  background: 'rgba(255, 255, 255, 0.1)',
  color: '#ffffff',
  fontSize: '0.92rem',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  padding: 0,
};
