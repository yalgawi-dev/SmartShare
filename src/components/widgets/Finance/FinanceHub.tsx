'use client';

import React, { useMemo, useState } from 'react';
import { APP_VERSION } from '@/constants/version';
import { FinanceSettingsModal } from './FinanceSettingsModal';
import { useCanStepBack, useHardwareBack } from '@/hooks/useHardwareBack';

interface FinanceHubProps {
  space: any;
  activeTab: string;
  onSelectTab: (tab: string) => void;
  onOpenPartnersModal: () => void;
  onOpenChat: () => void;
  onOpenToolsMenu: () => void;
  onGoHome: () => void;
}

/**
 * Flagship Finance & Settlements Shell (Template #4).
 * Frozen Apple-grade emerald header + equal-width segmented tab bar (zero scroll clipping on 360px phones).
 * Strictly decoupled from FinanceWidget calculation engine (Rule 16).
 */
export const FinanceHub: React.FC<FinanceHubProps> = ({
  space,
  activeTab,
  onSelectTab,
  onOpenPartnersModal,
  onOpenChat,
  onOpenToolsMenu,
  onGoHome,
}) => {
  const [showSettings, setShowSettings] = useState(false);
  const canStepBack = useCanStepBack();
  useHardwareBack(showSettings, () => setShowSettings(false), 'finance-hub-settings');

  const feats: string[] = Array.isArray(space?.features) ? space.features : [];
  const hasFinance = feats.includes('finance');
  const hasVault = feats.includes('vault') || feats.includes('documents');
  const hasFileShare = feats.includes('fileshare');
  const hasCalendar = feats.includes('smart_calendar');
  const hasIncome = feats.includes('income');
  const hasChat = feats.includes('chat');
  const hasContracts = Boolean(space?.settings?.enableContractLedgers);

  const activeInvoicesCount = useMemo(() => {
    if (!Array.isArray(space?.invoices)) return 0;
    return space.invoices.filter((inv: any) => inv && inv.isActive !== false && inv.status !== 'archived').length;
  }, [space?.invoices]);

  const inboxCount = useMemo(() => {
    if (!Array.isArray(space?.inboxItems)) return 0;
    return space.inboxItems.length;
  }, [space?.inboxItems]);

  const navTabs = useMemo(() => {
    const list: { id: string; label: string; icon: string; badge?: number }[] = [];
    if (hasFinance) {
      list.push({ id: 'summary', label: 'מאזן', icon: '📊' });
      list.push({
        id: 'transactions',
        label: 'תנועות',
        icon: '📋',
        badge: activeInvoicesCount > 0 ? activeInvoicesCount : undefined,
      });
      if (hasContracts) {
        list.push({ id: 'contracts', label: 'כרטסות', icon: '👷' });
      }
    }
    if (hasVault) list.push({ id: 'shelves', label: 'מסמכים', icon: '📁' });
    if (hasFileShare) list.push({ id: 'fileshare', label: 'קיר שיתוף', icon: '📤' });
    if (hasCalendar) list.push({ id: 'smart_calendar', label: 'יומן', icon: '📅' });
    if (hasIncome) list.push({ id: 'income', label: 'הכנסות', icon: '💵' });
    return list;
  }, [hasFinance, hasContracts, hasVault, hasFileShare, hasCalendar, hasIncome, activeInvoicesCount]);

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
      {/* Fixed Frozen Apple-Grade Emerald Header (identical stability to RentalHub & CoParentingHub) */}
      <div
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
          <div
            style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #064e3b 58%, #059669 100%)',
              borderRadius: '16px',
              padding: '0.55rem 0.8rem',
              color: '#ffffff',
              boxShadow: '0 6px 18px rgba(15, 23, 42, 0.16)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.14)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.15rem',
                  flexShrink: 0,
                }}
              >
                {space?.icon || '💰'}
              </div>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: '0.94rem',
                    fontWeight: 900,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {space?.title || 'ניהול הוצאות והתחשבנויות'}
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontSize: '0.64rem',
                    color: '#a7f3d0',
                    fontWeight: 700,
                    lineHeight: 1.1,
                  }}
                >
                  <span>הוצאות והתחשבנויות</span>
                  <span>•</span>
                  <span>{APP_VERSION}</span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
              {hasChat && (
                <button
                  type="button"
                  onClick={onOpenChat}
                  title="צ׳אט מרחב"
                  style={headerIconBtn}
                >
                  💬
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                title="הגדרות וניהול כלים"
                style={headerIconBtn}
              >
                ⚙️
              </button>
              <button
                type="button"
                onClick={onGoHome}
                title={canStepBack ? 'חזרה צעד אחד אחורה' : 'חזרה למסך הראשי'}
                style={{
                  ...headerIconBtn,
                  ...(canStepBack
                    ? {
                        background: 'rgba(255, 255, 255, 0.24)',
                        border: '1.5px solid rgba(255, 255, 255, 0.5)',
                        fontWeight: 900,
                      }
                    : {}),
                }}
              >
                {canStepBack ? '↩' : '🏠'}
              </button>
            </div>
          </div>

          {/* Apple Equal-Width Grid Segmented Bar — ZERO horizontal overflow on 360px phones */}
          {navTabs.length > 1 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${navTabs.length}, minmax(0, 1fr))`,
                gap: '0.25rem',
                padding: '0.22rem',
                background: '#e2e8f0',
                borderRadius: '13px',
              }}
            >
              {navTabs.map((tab) => {
                const isActive =
                  activeTab === tab.id ||
                  (tab.id === 'summary' && activeTab === 'inbox') ||
                  (tab.id === 'shelves' && activeTab === 'documents');
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelectTab(tab.id)}
                    style={{
                      border: 'none',
                      borderRadius: '10px',
                      padding: '0.42rem 0.15rem',
                      background: isActive ? '#ffffff' : 'transparent',
                      color: isActive ? '#065f46' : '#475569',
                      fontWeight: isActive ? 900 : 700,
                      fontSize: navTabs.length >= 5 ? '0.68rem' : '0.76rem',
                      cursor: 'pointer',
                      boxShadow: isActive ? '0 2px 6px rgba(15, 23, 42, 0.1)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.2rem',
                      minWidth: 0,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                    }}
                  >
                    <span style={{ fontSize: navTabs.length >= 5 ? '0.8rem' : '0.88rem', lineHeight: 1 }}>
                      {tab.icon}
                    </span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Compact Pending Inbox Pill (only shown when scanned receipts await review) */}
      {inboxCount > 0 && activeTab !== 'inbox' && (
        <button
          type="button"
          onClick={() => onSelectTab('inbox')}
          style={{
            width: '100%',
            padding: '0.6rem 0.85rem',
            borderRadius: '14px',
            border: '1.5px solid #fbbf24',
            background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
            color: '#92400e',
            fontSize: '0.82rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 4px 12px rgba(245, 158, 11, 0.14)',
          }}
        >
          <span>📥 יש {inboxCount} קבלות סרוקות הממתינות למיון ואישור</span>
          <span>צפה ←</span>
        </button>
      )}

      {showSettings && (
        <FinanceSettingsModal
          space={space}
          onClose={() => setShowSettings(false)}
          onOpenToolsMenu={onOpenToolsMenu}
          onOpenPartnersModal={onOpenPartnersModal}
        />
      )}
    </div>
  );
};

const headerIconBtn: React.CSSProperties = {
  width: '32px',
  height: '32px',
  borderRadius: '50%',
  border: '1px solid rgba(255,255,255,0.2)',
  background: 'rgba(255,255,255,0.12)',
  color: '#ffffff',
  fontSize: '0.9rem',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};
