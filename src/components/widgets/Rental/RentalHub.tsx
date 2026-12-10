'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import { APP_VERSION } from '@/constants/version';
import {
  computeLedgerTotals,
  isLedgerActive,
  subscribeSpaceContractLedgers,
} from '@/services/contractLedgerService';
import type { ContractLedger } from '@/types/contractLedger';
import { filterVisibleContractLedgers } from '@/utils/contractPrivacy';
import { extractSpaceShareMembers } from '@/components/widgets/Finance/Contracts/ContractPartnerSharesEditor';
import { DueRentApprovalsCard } from './DueRentApprovalsCard';
import { RentalSettingsModal } from './RentalSettingsModal';

interface RentalHubProps {
  space: any;
  activePartnersCount: number;
  activeTab: string;
  onSelectTab: (tab: string) => void;
  onOpenPartnersModal: () => void;
  onOpenChat: () => void;
  onOpenToolsMenu: () => void;
  onGoHome: () => void;
}

export const RentalHub: React.FC<RentalHubProps> = ({
  space,
  activePartnersCount,
  activeTab,
  onSelectTab,
  onOpenPartnersModal,
  onOpenChat,
  onOpenToolsMenu,
  onGoHome,
}) => {
  const { user } = useAuth();
  const [ledgers, setLedgers] = useState<ContractLedger[]>([]);
  const [selectedPropertyIds, setSelectedPropertyIds] = useState<string[]>([]);
  const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const rentalRole: 'landlord' | 'tenant' =
    space?.settings?.rentalRole === 'tenant' ? 'tenant' : 'landlord';
  const isLandlord = rentalRole === 'landlord';

  useEffect(() => {
    if (!space?.id) return;
    return subscribeSpaceContractLedgers(space.id, setLedgers);
  }, [space?.id]);

  const isCreatorMe = Boolean(
    !space?.creatorId || (user?.id && space.creatorId === user.id)
  );

  const activeLedgers = useMemo(() => {
    const visible = filterVisibleContractLedgers(ledgers, user?.id, isCreatorMe);
    return visible.filter((l) => isLedgerActive(l));
  }, [ledgers, user?.id, isCreatorMe]);

  const spaceShareMembers = useMemo(() => extractSpaceShareMembers(space, user), [space, user]);

  // Property + Partner filter:
  // - Empty `selectedPropertyIds` = ALL properties (or filtered by `selectedPartnerId` if chosen)
  // - Non-empty `selectedPropertyIds` = ONLY chosen property(ies)
  const filteredLedgers = useMemo(() => {
    let list = activeLedgers;
    if (selectedPropertyIds.length > 0) {
      const picked = list.filter((l) => selectedPropertyIds.includes(l.id));
      if (picked.length > 0) list = picked;
    }
    if (selectedPartnerId) {
      const creatorId = space?.creatorId || spaceShareMembers[0]?.userId || '';
      const partnerPicked = list.filter((l) => {
        const shares = l.partnerShares && typeof l.partnerShares === 'object' ? l.partnerShares : null;
        if (shares && Object.keys(shares).length > 0) {
          return Number(shares[selectedPartnerId] || 0) > 0;
        }
        return selectedPartnerId === creatorId;
      });
      if (partnerPicked.length > 0) list = partnerPicked;
    }
    return list;
  }, [activeLedgers, selectedPropertyIds, selectedPartnerId, space?.creatorId, spaceShareMembers]);

  // Single tap selects 1 property (or toggles in multi-select mode); Long press activates multi-select!
  const handlePropertyChipTap = (id: string) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    setSelectedPartnerId(null);
    if (isMultiSelectMode) {
      setSelectedPropertyIds((prev) => {
        const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
        if (next.length === 0) setIsMultiSelectMode(false);
        return next;
      });
      return;
    }
    // Single-select mode: 1-Tap picks ONLY this property (tapping the same single property returns to All)
    setSelectedPropertyIds((prev) => (prev.length === 1 && prev[0] === id ? [] : [id]));
  };

  const handlePropertyChipPressStart = (id: string) => {
    longPressTriggeredRef.current = false;
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setSelectedPartnerId(null);
      setIsMultiSelectMode(true);
      setSelectedPropertyIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(25);
        }
      } catch {}
    }, 450);
  };

  const handlePropertyChipPressEnd = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Partner collection breakdown across the currently filtered properties
  const partnerCollectionBreakdown = useMemo(() => {
    if (!isLandlord || spaceShareMembers.length < 2) return [];
    const creatorId = space?.creatorId || spaceShareMembers[0]?.userId || '';
    type PartnerCollectionRow = { id: string; name: string; amount: number; propertyCount: number; singlePct?: number };
    const totalsByPartner = new Map<string, PartnerCollectionRow>();

    spaceShareMembers.forEach((m) => {
      totalsByPartner.set(m.userId, { id: m.userId, name: m.name, amount: 0, propertyCount: 0 });
    });

    filteredLedgers.forEach((l) => {
      const { totalPaid } = computeLedgerTotals(l);
      const shares = l.partnerShares && typeof l.partnerShares === 'object' ? l.partnerShares : null;
      const hasExplicitShares = Boolean(shares && Object.keys(shares).length > 0);

      if (hasExplicitShares && shares) {
        Object.entries(shares).forEach(([pid, rawPct]) => {
          const pct = Number(rawPct) || 0;
          if (pct <= 0) return;
          const existing = totalsByPartner.get(pid);
          const entry: PartnerCollectionRow = existing || { id: pid, name: pid === creatorId ? 'אני' : 'שותף', amount: 0, propertyCount: 0 };
          entry.amount += Math.round(totalPaid * (pct / 100));
          entry.propertyCount += 1;
          if (filteredLedgers.length === 1) entry.singlePct = pct;
          totalsByPartner.set(pid, entry);
        });
      } else if (creatorId) {
        const entry: PartnerCollectionRow = totalsByPartner.get(creatorId) || { id: creatorId, name: 'אני', amount: 0, propertyCount: 0 };
        entry.amount += totalPaid;
        entry.propertyCount += 1;
        if (filteredLedgers.length === 1) entry.singlePct = 100;
        totalsByPartner.set(creatorId, entry);
      }
    });

    return Array.from(totalsByPartner.values()).sort((a, b) => b.amount - a.amount);
  }, [isLandlord, spaceShareMembers, filteredLedgers, space?.creatorId]);

  const summary = useMemo(() => {
    let totalContract = 0;
    let totalPaid = 0;
    let remaining = 0;
    let connectedTenants = 0;
    const expiringSoon: { ledger: ContractLedger; daysLeft: number }[] = [];
    const todayMs = new Date().setHours(0, 0, 0, 0);

    filteredLedgers.forEach((l) => {
      const t = computeLedgerTotals(l);
      totalContract += t.totalContract;
      totalPaid += t.totalPaid;
      remaining += t.remaining;
      if (l.counterpartyJoinedAt) connectedTenants += 1;
      if (l.leaseEndDate) {
        const endMs = new Date(l.leaseEndDate).setHours(0, 0, 0, 0);
        if (!Number.isNaN(endMs)) {
          const daysLeft = Math.ceil((endMs - todayMs) / (1000 * 60 * 60 * 24));
          if (daysLeft <= 90) {
            expiringSoon.push({ ledger: l, daysLeft });
          }
        }
      }
    });

    expiringSoon.sort((a, b) => a.daysLeft - b.daysLeft);
    const paidPercent = totalContract > 0 ? Math.min(100, Math.round((totalPaid / totalContract) * 100)) : 0;

    return {
      totalContract,
      totalPaid,
      remaining,
      paidPercent,
      connectedTenants,
      expiringSoon,
    };
  }, [filteredLedgers]);

  const feats: string[] = Array.isArray(space?.features) ? space.features : [];
  const hasFinance = feats.includes('finance');
  const hasVault = feats.includes('vault') || feats.includes('documents');
  const hasCalendar = feats.includes('smart_calendar');
  const hasIncome = feats.includes('income');
  const hasFileShare = feats.includes('fileshare');
  const hasChat = feats.includes('chat');

  const navTabs = useMemo(() => {
    const list: { id: string; label: string; icon: string }[] = [
      { id: 'rental_home', label: 'בית', icon: '🏠' },
    ];
    if (hasFinance) {
      list.push({ id: 'contracts', label: isLandlord ? 'נכסים' : 'הדירה', icon: isLandlord ? '🏘️' : '🏡' });
      list.push({ id: 'summary', label: isLandlord ? 'כספים' : 'הוצאות', icon: '💰' });
    }
    if (hasVault) list.push({ id: 'shelves', label: 'מסמכים', icon: '📁' });
    if (hasCalendar) list.push({ id: 'smart_calendar', label: 'יומן', icon: '📅' });
    if (hasIncome) list.push({ id: 'income', label: 'הכנסות', icon: '💵' });
    if (hasFileShare) list.push({ id: 'fileshare', label: 'שיתוף', icon: '📤' });
    return list;
  }, [hasFinance, hasVault, hasCalendar, hasIncome, hasFileShare, isLandlord]);

  const docsCount = Array.isArray(space?.documents)
    ? space.documents.filter((d: any) => !d?.deletedAt).length
    : 0;

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  const handleCopyPortalLink = async (ledger: ContractLedger) => {
    const url = `${window.location.origin}/contract/${ledger.inviteCode}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `פורטל שכירות — ${ledger.title}`,
          text: `היי ${ledger.counterpartyName || ''}, הנה הקישור הישיר לכרטיסיית השכירות שלנו (ניתן גם לשמור באפליקציה לגישה קבועה):`,
          url,
        });
        return;
      }
      await navigator.clipboard.writeText(url);
      showToast('✅ קישור פורטל השוכר הועתק ללוח!');
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        showToast('✅ קישור פורטל השוכר הועתק ללוח!');
      } catch {
        showToast('לא ניתן להעתיק אוטומטית — פתח את הכרטיסייה לשיתוף.');
      }
    }
  };

  const handleQuickAddContract = () => {
    onSelectTab('contracts');
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('smartshare:contracts_quick_add'));
    }, 120);
  };

  const isHomeTab = activeTab === 'rental_home';

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Fixed Frozen Apple-Grade Rental Header (Identical stability to CoParentingHeaderShell — zero scroll clipping!) */}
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
              background: 'linear-gradient(135deg, #0f172a 0%, #134e4a 58%, #0f766e 100%)',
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
                {isLandlord ? '🔑' : '🏡'}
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
                  {space?.title || 'שכירות ונכסים'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.64rem', color: '#99f6e4', fontWeight: 700, lineHeight: 1.1 }}>
                  <span>{isLandlord ? 'מצב משכיר' : 'מצב שוכר'}</span>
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
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: 'rgba(255,255,255,0.12)',
                    color: '#ffffff',
                    fontSize: '0.9rem',
                    cursor: 'pointer',
                  }}
                >
                  💬
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                title="הגדרות וניהול כלים"
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(255,255,255,0.12)',
                  color: '#ffffff',
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                }}
              >
                ⚙️
              </button>
              <button
                type="button"
                onClick={onGoHome}
                title="למסך הבית"
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(255,255,255,0.12)',
                  color: '#ffffff',
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                }}
              >
                🏠
              </button>
            </div>
          </div>

          {/* Apple Equal-Width Grid Segmented Bar — ZERO horizontal overflow or cropped Hebrew text on 360px phones */}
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
                (tab.id === 'shelves' && activeTab === 'documents') ||
                (tab.id === 'summary' && (activeTab === 'transactions' || activeTab === 'inbox'));
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  style={{
                    padding: '0.32rem 0.15rem',
                    borderRadius: '10px',
                    border: 'none',
                    background: isActive ? '#ffffff' : 'transparent',
                    color: isActive ? '#0f172a' : '#475569',
                    fontSize: '0.7rem',
                    fontWeight: isActive ? 900 : 700,
                    cursor: 'pointer',
                    boxShadow: isActive ? '0 2px 8px rgba(15, 23, 42, 0.08)' : 'none',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '1px',
                    lineHeight: 1.15,
                  }}
                >
                  <span style={{ fontSize: '0.92rem', lineHeight: 1 }}>{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Exact Fixed Header Spacer so content starts cleanly below the frozen header */}
      <div style={{ height: 'calc(96px + env(safe-area-inset-top, 0px))', flexShrink: 0 }} />

      {toast && (
        <div
          style={{
            background: '#0f172a',
            color: '#ffffff',
            borderRadius: '12px',
            padding: '0.6rem 0.9rem',
            fontSize: '0.82rem',
            fontWeight: 800,
            textAlign: 'center',
          }}
        >
          {toast}
        </div>
      )}

      {/* Rental Home Bento Dashboard */}
      {isHomeTab && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', paddingBottom: '5.5rem' }}>
          {/* Property Filter Chips: 1-Tap selects 1 property; Long-Press activates Multi-Select! */}
          {activeLedgers.length > 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
              <div
                style={{
                  display: 'flex',
                  gap: '0.4rem',
                  overflowX: 'auto',
                  paddingBottom: '2px',
                  scrollbarWidth: 'none',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPropertyIds([]);
                    setSelectedPartnerId(null);
                    setIsMultiSelectMode(false);
                  }}
                  style={{
                    padding: '0.42rem 0.78rem',
                    borderRadius: '999px',
                    border: selectedPropertyIds.length === 0 && !selectedPartnerId ? '1.5px solid #0f766e' : '1px solid #cbd5e1',
                    background: selectedPropertyIds.length === 0 && !selectedPartnerId ? '#0f766e' : '#ffffff',
                    color: selectedPropertyIds.length === 0 && !selectedPartnerId ? '#ffffff' : '#334155',
                    fontSize: '0.76rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    boxShadow: selectedPropertyIds.length === 0 && !selectedPartnerId ? '0 4px 10px rgba(15, 118, 110, 0.25)' : 'none',
                  }}
                >
                  🏘️ כל הנכסים ({activeLedgers.length})
                </button>
                {activeLedgers.map((l) => {
                  const isSelected = selectedPropertyIds.includes(l.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => handlePropertyChipTap(l.id)}
                      onPointerDown={() => handlePropertyChipPressStart(l.id)}
                      onPointerUp={handlePropertyChipPressEnd}
                      onPointerLeave={handlePropertyChipPressEnd}
                      onPointerCancel={handlePropertyChipPressEnd}
                      onContextMenu={(e) => e.preventDefault()}
                      style={{
                        padding: '0.42rem 0.78rem',
                        borderRadius: '999px',
                        border: isSelected ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                        background: isSelected ? 'linear-gradient(135deg, #0f766e, #0284c7)' : '#ffffff',
                        color: isSelected ? '#ffffff' : '#334155',
                        fontSize: '0.76rem',
                        fontWeight: isSelected ? 900 : 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                        userSelect: 'none',
                        WebkitUserSelect: 'none',
                        boxShadow: isSelected ? '0 4px 10px rgba(2, 132, 199, 0.25)' : 'none',
                      }}
                    >
                      {isSelected ? '✓ ' : '🏠 '}
                      {l.title}
                    </button>
                  );
                })}
              </div>
              {isMultiSelectMode && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.32rem 0.65rem',
                    borderRadius: '10px',
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    fontSize: '0.71rem',
                    fontWeight: 800,
                    color: '#1d4ed8',
                  }}
                >
                  <span>☑️ בחירה מרובה פעילה ({selectedPropertyIds.length} נבחרו) — לחץ להוספה/הסרה</span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMultiSelectMode(false);
                      setSelectedPropertyIds([]);
                    }}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #93c5fd',
                      borderRadius: '8px',
                      padding: '2px 8px',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      color: '#1d4ed8',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    סיום
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Hero Financial Summary Card */}
          <div
            style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 65%, #134e4a 100%)',
              borderRadius: '22px',
              padding: '1.1rem',
              color: '#ffffff',
              boxShadow: '0 14px 32px rgba(15, 23, 42, 0.16)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.74rem', color: '#99f6e4', fontWeight: 800 }}>
                  {selectedPropertyIds.length === 1
                    ? `סיכום נכס: ${filteredLedgers[0]?.title || ''}`
                    : selectedPropertyIds.length > 1
                      ? `סיכום ${filteredLedgers.length} נכסים נבחרים`
                      : isLandlord
                        ? 'סיכום תיק נכסים ושכירות'
                        : 'סיכום חוזה ותשלומי שכירות'}
                </div>
                <div style={{ fontSize: '1.45rem', fontWeight: 900, marginTop: '2px' }}>
                  {summary.totalPaid.toLocaleString('he-IL')} ₪
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#cbd5e1', marginRight: '0.35rem' }}>
                    {isLandlord ? 'נגבו בפועל' : 'שולמו בפועל'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleQuickAddContract}
                style={{
                  padding: '0.52rem 0.85rem',
                  borderRadius: '12px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #14b8a6 0%, #0284c7 100%)',
                  color: '#ffffff',
                  fontSize: '0.78rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  boxShadow: '0 6px 14px rgba(20, 184, 166, 0.35)',
                  whiteSpace: 'nowrap',
                }}
              >
                + {isLandlord ? 'נכס / חוזה חדש' : 'הוסף חוזה'}
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.5rem' }}>
              <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: '12px', padding: '0.55rem' }}>
                <div style={{ fontSize: '0.67rem', color: '#cbd5e1', fontWeight: 700 }}>
                  {selectedPropertyIds.length > 0
                    ? 'נכסים בסינון'
                    : isLandlord
                      ? 'נכסים פעילים'
                      : 'חוזים פעילים'}
                </div>
                <div style={{ fontSize: '0.96rem', fontWeight: 900, whiteSpace: 'nowrap' }}>{filteredLedgers.length}</div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: '12px', padding: '0.55rem' }}>
                <div style={{ fontSize: '0.67rem', color: '#cbd5e1', fontWeight: 700 }}>יתרה פתוחה</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#fcd34d', whiteSpace: 'nowrap' }}>
                  {summary.remaining.toLocaleString('he-IL')} ₪
                </div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: '12px', padding: '0.55rem' }}>
                <div style={{ fontSize: '0.67rem', color: '#cbd5e1', fontWeight: 700 }}>
                  {isLandlord ? 'שוכרים מחוברים' : 'ביצוע חוזה'}
                </div>
                <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#6ee7b7', whiteSpace: 'nowrap' }}>
                  {isLandlord ? `${summary.connectedTenants}/${filteredLedgers.length}` : `${summary.paidPercent}%`}
                </div>
              </div>
            </div>

            {/* Partner Collection Breakdown & 1-Tap Partner Filter (Landlord mode when 2+ partners exist) */}
            {isLandlord && partnerCollectionBreakdown.length >= 2 && (
              <div
                style={{
                  background: 'rgba(255,255,255,0.07)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  borderRadius: '14px',
                  padding: '0.55rem 0.65rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.7rem', color: '#99f6e4', fontWeight: 800 }}>
                  <span>⚖️ חלוקת גבייה לפי שותפים (לחץ לסינון נכסי שותף)</span>
                  {selectedPartnerId && (
                    <button
                      type="button"
                      onClick={() => setSelectedPartnerId(null)}
                      style={{
                        background: 'rgba(255,255,255,0.15)',
                        border: 'none',
                        borderRadius: '6px',
                        padding: '1px 6px',
                        color: '#ffffff',
                        fontSize: '0.65rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      הצג הכל
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.38rem' }}>
                  {partnerCollectionBreakdown.map((p) => {
                    const isActivePartner = selectedPartnerId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPartnerId((cur) => (cur === p.id ? null : p.id))}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.32rem 0.62rem',
                          borderRadius: '999px',
                          border: isActivePartner ? '1.5px solid #5eead4' : '1px solid rgba(255,255,255,0.2)',
                          background: isActivePartner ? 'rgba(20, 184, 166, 0.35)' : 'rgba(15, 23, 42, 0.35)',
                          color: '#ffffff',
                          fontSize: '0.73rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <span>👤 {p.name}:</span>
                        <span style={{ color: '#6ee7b7', fontWeight: 900 }}>
                          {p.amount.toLocaleString('he-IL')} ₪
                        </span>
                        {p.singlePct !== undefined && (
                          <span style={{ fontSize: '0.65rem', color: '#cbd5e1' }}>({p.singlePct}%)</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div style={{ height: '7px', borderRadius: '999px', background: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${summary.paidPercent}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #2dd4bf, #38bdf8)',
                }}
              />
            </div>
          </div>

          {/* 1-Tap Approval Queue for Due Monthly Rent Payments (Checks / Bank Transfers) */}
          <DueRentApprovalsCard
            space={space}
            currentUser={user}
            activeLedgers={filteredLedgers}
            isLandlord={isLandlord}
            onApprovedToast={showToast}
          />

          {/* Lease Expiry Alert Banner (≤ 90 days) */}
          {summary.expiringSoon.length > 0 && (
            <div
              style={{
                background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
                border: '1.5px solid #f59e0b',
                borderRadius: '16px',
                padding: '0.8rem 0.95rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.6rem',
              }}
            >
              <div style={{ fontSize: '0.82rem', color: '#92400e', fontWeight: 800, lineHeight: 1.4 }}>
                ⏰ <strong>תזכורת סיום חוזה:</strong> {summary.expiringSoon[0].ledger.title} —{' '}
                {summary.expiringSoon[0].daysLeft <= 0
                  ? 'החוזה הסתיים!'
                  : `נותרו ${summary.expiringSoon[0].daysLeft} ימים (${summary.expiringSoon[0].ledger.leaseEndDate})`}
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('contracts')}
                style={{
                  padding: '0.4rem 0.7rem',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#d97706',
                  color: '#ffffff',
                  fontSize: '0.75rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                פתח חוזה
              </button>
            </div>
          )}

          {/* 3-Column Bento Quick KPI Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.55rem' }}>
            <button
              type="button"
              onClick={() => onSelectTab('shelves')}
              style={{
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '16px',
                padding: '0.75rem 0.65rem',
                textAlign: 'right',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)',
              }}
            >
              <div style={{ fontSize: '0.74rem', color: '#0f766e', fontWeight: 800 }}>📁 מסמכים</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>
                {docsCount} קבצים
              </div>
              <div style={{ fontSize: '0.68rem', color: '#64748b' }}>חוזים וחשבונות ←</div>
            </button>

            <button
              type="button"
              onClick={() => (isLandlord ? onOpenPartnersModal() : onSelectTab('summary'))}
              style={{
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '16px',
                padding: '0.75rem 0.65rem',
                textAlign: 'right',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)',
              }}
            >
              <div style={{ fontSize: '0.74rem', color: '#0284c7', fontWeight: 800 }}>
                {isLandlord ? '👥 שותפים' : '💰 הוצאות'}
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>
                {isLandlord ? `${activePartnersCount} שותפים` : `${summary.totalPaid.toLocaleString('he-IL')} ₪`}
              </div>
              <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
                {isLandlord ? 'חלוקת אחוזים ←' : 'פירוט מלא ←'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => (hasCalendar ? onSelectTab('smart_calendar') : setShowSettings(true))}
              style={{
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '16px',
                padding: '0.75rem 0.65rem',
                textAlign: 'right',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)',
              }}
            >
              <div style={{ fontSize: '0.74rem', color: '#7c3aed', fontWeight: 800 }}>📅 יומן</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>
                {hasCalendar ? 'פעיל' : 'הפעל'}
              </div>
              <div style={{ fontSize: '0.68rem', color: '#64748b' }}>תזכורות שכ״ד ←</div>
            </button>
          </div>

          {/* Active Properties / Contracts List */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              padding: '1rem',
              border: '1px solid #cbd5e1',
              boxShadow: '0 6px 20px rgba(15, 23, 42, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 900, color: '#0f172a' }}>
                {isLandlord ? '🏘️ הנכסים והשוכרים שלי' : '🏡 כרטיסיית השכירות שלי'}
              </h3>
              <button
                type="button"
                onClick={() => onSelectTab('contracts')}
                style={{
                  border: 'none',
                  background: '#f0fdfa',
                  color: '#0f766e',
                  borderRadius: '9px',
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ניהול מלא ←
              </button>
            </div>

            {activeLedgers.length === 0 ? (
              <div
                style={{
                  background: '#f8fafc',
                  borderRadius: '16px',
                  border: '1.5px dashed #94a3b8',
                  padding: '1.35rem 1rem',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.55rem',
                }}
              >
                <div style={{ fontSize: '2.1rem' }}>{isLandlord ? '🏘️' : '🏡'}</div>
                <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#0f172a' }}>
                  {isLandlord ? 'עדיין לא הוגדר נכס להשכרה' : 'עדיין לא הוגדר חוזה שכירות'}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#64748b', maxWidth: '320px', lineHeight: 1.45 }}>
                  {isLandlord
                    ? 'הוסף את הדירה הראשונה שלך, קבע אחוזי שותפים (אם יש) ושלח לשוכר קישור שמתחבר ישר לאפליקציה שלו.'
                    : 'הוסף את פרטי הדירה והמשכיר כדי לעקוב אחרי תשלומים, חוזה, ארנונה/חשמל ותקלות במקום אחד.'}
                </div>
                <button
                  type="button"
                  onClick={handleQuickAddContract}
                  style={{
                    marginTop: '0.25rem',
                    padding: '0.68rem 1.2rem',
                    borderRadius: '12px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #0f766e 0%, #0284c7 100%)',
                    color: '#ffffff',
                    fontSize: '0.86rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    boxShadow: '0 8px 18px rgba(15, 118, 110, 0.25)',
                  }}
                >
                  + {isLandlord ? 'הוסף נכס / שוכר ראשון' : 'הוסף חוזה שכירות'}
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {filteredLedgers.map((l) => {
                  const t = computeLedgerTotals(l);
                  return (
                    <div
                      key={l.id}
                      onClick={() => onSelectTab('contracts')}
                      style={{
                        background: '#f8fafc',
                        borderRadius: '15px',
                        padding: '0.8rem 0.9rem',
                        border: '1px solid #e2e8f0',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.5rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
                            🏠 {l.title}
                          </div>
                          <div style={{ fontSize: '0.74rem', color: '#475569', fontWeight: 700, marginTop: '2px' }}>
                            {l.direction === 'income' ? 'שוכר:' : 'משכיר:'} {l.counterpartyName}
                            {l.leaseEndDate ? ` • עד ${l.leaseEndDate}` : ''}
                          </div>
                        </div>
                        <span
                          style={{
                            fontSize: '0.69rem',
                            fontWeight: 800,
                            padding: '3px 8px',
                            borderRadius: '999px',
                            background: l.counterpartyJoinedAt ? '#dcfce7' : '#e0f2fe',
                            color: l.counterpartyJoinedAt ? '#166534' : '#0369a1',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {l.counterpartyJoinedAt ? '🟢 מחובר באפליקציה' : '📤 הזמן שוכר'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', fontWeight: 800 }}>
                        <span style={{ color: '#059669' }}>
                          שולם: {t.totalPaid.toLocaleString('he-IL')} ₪
                        </span>
                        <span style={{ color: '#475569' }}>
                          יתרה: {t.remaining.toLocaleString('he-IL')} ₪
                        </span>
                      </div>

                      {isLandlord && (() => {
                        const members = extractSpaceShareMembers(space, user);
                        const hasCustom = l.partnerShares && Object.keys(l.partnerShares).length > 0;
                        const sharesSummary = hasCustom
                          ? Object.entries(l.partnerShares!)
                              .filter(([, pct]) => Number(pct) > 0)
                              .map(([uid, pct]) => {
                                const m = members.find((x) => x.userId === uid);
                                return `${(m?.name || 'שותף').split(' ')[0]} ${pct}%`;
                              })
                              .join(' • ')
                          : members.length > 1
                            ? 'חלוקה לפי ברירת המחדל של המרחב'
                            : '100% בבעלותך';
                        return (
                          <div style={{ fontSize: '0.71rem', color: '#0369a1', fontWeight: 800 }}>
                            👥 שותפות בנכס: {sharesSummary}
                          </div>
                        );
                      })()}

                      <div style={{ height: '6px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${t.percentPaid}%`,
                            height: '100%',
                            background: 'linear-gradient(90deg, #0f766e, #0284c7)',
                          }}
                        />
                      </div>

                      {isLandlord && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.45rem', marginTop: '0.15rem' }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCopyPortalLink(l);
                            }}
                            style={{
                              padding: '0.35rem 0.65rem',
                              borderRadius: '9px',
                              border: '1px solid #99f6e4',
                              background: '#f0fdfa',
                              color: '#0f766e',
                              fontSize: '0.73rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            📲 שתף גישה לשוכר
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {showSettings && (
        <RentalSettingsModal
          space={space}
          onClose={() => setShowSettings(false)}
          onOpenToolsMenu={onOpenToolsMenu}
          onOpenPartnersModal={isLandlord ? onOpenPartnersModal : undefined}
        />
      )}
    </div>
  );
};
