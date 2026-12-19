'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  computeLedgerTotals,
  getDaysRemainingInTrash,
  isLedgerActive,
  isLedgerArchived,
  isLedgerInTrash,
  permanentlyDeleteContractLedger,
  restoreContractLedger,
  subscribeSpaceContractLedgers,
  unarchiveContractLedger,
} from '@/services/contractLedgerService';
import type { ContractLedger, ContractLedgerProfile } from '@/types/contractLedger';
import { CreateContractLedgerModal } from './CreateContractLedgerModal';
import { ContractLedgerDetailModal } from './ContractLedgerDetailModal';
import { ContractAnnualTaxReportModal } from './ContractAnnualTaxReportModal';
import { filterVisibleContractLedgers } from '@/utils/contractPrivacy';
import { useHardwareBack } from '@/hooks/useHardwareBack';

interface ContractLedgersHubProps {
  space: any;
  currentUser: any;
  onRollupToMainFinance: (payload: {
    amount: number;
    supplier: string;
    payerId: string;
    payerName: string;
    date: string;
    category: string;
    note: string;
    attachmentUrl?: string;
    type: 'expense' | 'income';
    isNoVat?: boolean;
    sharesSnapshot?: Record<string, number>;
    linkedContractLedgerId: string;
    linkedContractPaymentId: string;
    linkedContractExpenseId?: string;
  }) => Promise<string | void> | string | void;
  onSyncContractInvoice?: (paymentId: string, patch: { amount?: number; date?: string; note?: string }) => void;
  onSyncContractLedgerShares?: (ledgerId: string, partnerShares?: Record<string, number>) => void;
  onDeleteContractInvoices?: (filter: { paymentId?: string; expenseId?: string; ledgerId?: string }) => void;
  onRestoreContractInvoices?: (ledgerId: string) => void;
  onOpenPartnersModal?: () => void;
}

export const ContractLedgersHub: React.FC<ContractLedgersHubProps> = ({
  space,
  currentUser,
  onRollupToMainFinance,
  onSyncContractInvoice,
  onSyncContractLedgerShares,
  onDeleteContractInvoices,
  onRestoreContractInvoices,
  onOpenPartnersModal,
}) => {
  const [ledgers, setLedgers] = useState<ContractLedger[]>([]);
  const [profileFilter, setProfileFilter] = useState<'all' | ContractLedgerProfile>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [activeLedgerId, setActiveLedgerId] = useState<string | null>(null);
  const [deepLinkTab, setDeepLinkTab] = useState<'payments' | 'milestones' | 'docs' | 'utilities' | 'messages' | undefined>(undefined);
  const [showArchiveSection, setShowArchiveSection] = useState(false);
  const [showTrashSection, setShowTrashSection] = useState(false);
  const [showTaxReportModal, setShowTaxReportModal] = useState(false);
  const [confirmPurgeId, setConfirmPurgeId] = useState<string | null>(null);
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  useHardwareBack(Boolean(activeLedgerId), () => setActiveLedgerId(null), 'contract-ledger-detail');
  useHardwareBack(showCreateModal, () => setShowCreateModal(false), 'contract-ledger-create');
  useHardwareBack(showTaxReportModal, () => setShowTaxReportModal(false), 'contract-tax-report');
  useHardwareBack(Boolean(confirmPurgeId), () => setConfirmPurgeId(null), 'contract-purge-confirm');
  const deepLinkConsumedRef = React.useRef(false);

  useEffect(() => {
    if (!space?.id) return;
    return subscribeSpaceContractLedgers(space.id, setLedgers);
  }, [space?.id]);

  // Auto-open target Contract Ledger & inner tab when routed from external Share Target (?ledgerId=...&contractTab=docs)
  useEffect(() => {
    if (typeof window === 'undefined' || deepLinkConsumedRef.current || ledgers.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const targetLedgerId = params.get('ledgerId');
    const targetTab = params.get('contractTab') as 'payments' | 'milestones' | 'docs' | 'utilities' | null;
    if (targetLedgerId && ledgers.some((l) => l.id === targetLedgerId)) {
      deepLinkConsumedRef.current = true;
      setDeepLinkTab(targetTab || 'docs');
      setActiveLedgerId(targetLedgerId);
    }
  }, [ledgers]);

  // Listen for central FAB quick-add trigger from Context-Aware FloatingActionBar
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onQuickAdd = () => setShowCreateModal(true);
    window.addEventListener('smartshare:contracts_quick_add', onQuickAdd);
    return () => window.removeEventListener('smartshare:contracts_quick_add', onQuickAdd);
  }, []);

  const isCreatorMe = Boolean(
    !space?.creatorId || (currentUser?.id && space.creatorId === currentUser.id)
  );

  const visibleLedgers = useMemo(
    () => filterVisibleContractLedgers(ledgers, currentUser?.id, isCreatorMe),
    [ledgers, currentUser?.id, isCreatorMe]
  );

  const activeLedger = useMemo(
    () => visibleLedgers.find((l) => l.id === activeLedgerId) || null,
    [visibleLedgers, activeLedgerId]
  );

  const activeLedgers = useMemo(() => visibleLedgers.filter(isLedgerActive), [visibleLedgers]);
  const archivedLedgers = useMemo(() => visibleLedgers.filter(isLedgerArchived), [visibleLedgers]);
  const trashedLedgers = useMemo(() => visibleLedgers.filter(isLedgerInTrash), [visibleLedgers]);

  const filteredLedgers = useMemo(
    () => (profileFilter === 'all' ? activeLedgers : activeLedgers.filter((l) => l.profile === profileFilter)),
    [activeLedgers, profileFilter]
  );

  const hasAnyIncomeLedger = useMemo(
    () => visibleLedgers.some((l) => !l.deletedAt && l.direction === 'income'),
    [visibleLedgers]
  );

  const macroSummary = useMemo(() => {
    let totalExpensesPaid = 0;
    let totalIncomeReceived = 0;
    let totalPropertyExpenses = 0;
    let totalOpenClaims = 0;
    activeLedgers.forEach((l) => {
      const t = computeLedgerTotals(l);
      if (l.direction === 'income') {
        totalIncomeReceived += t.totalPaid;
        totalPropertyExpenses += t.totalExpenses;
      } else {
        totalExpensesPaid += t.totalPaid;
      }
      totalOpenClaims += t.openClaimsCount;
    });
    return { totalExpensesPaid, totalIncomeReceived, totalPropertyExpenses, totalOpenClaims };
  }, [activeLedgers]);

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', paddingBottom: '6.5rem' }}>
      {/* Sleek Single-Row Summary + Quick Add Bar (zero wasted vertical space!) */}
      <div
        style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '13px',
          padding: '0.5rem 0.65rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.45rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap', fontSize: '0.74rem', fontWeight: 800 }}>
          {macroSummary.totalExpensesPaid > 0 && (
            <span style={{ color: '#1e40af' }}>💸 {macroSummary.totalExpensesPaid.toLocaleString('he-IL')} ₪</span>
          )}
          {macroSummary.totalIncomeReceived > 0 && (
            <span style={{ color: '#059669' }}>💰 {macroSummary.totalIncomeReceived.toLocaleString('he-IL')} ₪</span>
          )}
          {macroSummary.totalPropertyExpenses > 0 && (
            <span style={{ color: '#be123c' }}>🔧 {macroSummary.totalPropertyExpenses.toLocaleString('he-IL')} ₪</span>
          )}
          {macroSummary.totalExpensesPaid === 0 && macroSummary.totalIncomeReceived === 0 && (
            <span style={{ color: '#475569' }}>📋 {activeLedgers.length} כרטיסיות פעילות</span>
          )}
          {macroSummary.totalOpenClaims > 0 && (
            <span style={{ color: '#d97706', background: '#fef3c7', padding: '1px 7px', borderRadius: '999px', fontSize: '0.7rem' }}>
              ⏳ {macroSummary.totalOpenClaims} פתוחות
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          {hasAnyIncomeLedger && (
            <button
              type="button"
              onClick={() => setShowTaxReportModal(true)}
              style={{
                border: '1px solid #cbd5e1',
                borderRadius: '9px',
                padding: '0.36rem 0.62rem',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: '0.73rem',
                fontWeight: 900,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              📑 דוח מס שנתי
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            style={{
              border: 'none',
              borderRadius: '9px',
              padding: '0.38rem 0.72rem',
              background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
              color: '#ffffff',
              fontSize: '0.75rem',
              fontWeight: 900,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            ➕ כרטיסייה חדשה
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      {activeLedgers.length > 1 && (
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          {[
            { id: 'all' as const, label: `הכל (${activeLedgers.length})` },
            { id: 'vendor' as const, label: '👷 קבלנים וספקים' },
            { id: 'client' as const, label: '💼 לקוחות' },
            { id: 'rental' as const, label: '🏠 שכירות נכס' },
          ].map((f) => {
            const active = profileFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setProfileFilter(f.id)}
                style={{
                  border: active ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                  background: active ? '#eef2ff' : '#ffffff',
                  color: active ? '#3730a3' : '#475569',
                  borderRadius: '999px',
                  padding: '4px 11px',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Cards List */}
      {filteredLedgers.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '2rem 1rem',
            background: '#f8fafc',
            borderRadius: '16px',
            border: '1.5px dashed #cbd5e1',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.55rem',
          }}
        >
          <div style={{ fontSize: '2.2rem' }}>👷🏠💼</div>
          <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
            אין עדיין כרטיסיות ספקים, לקוחות או שכירות
          </div>
          <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b', maxWidth: '340px', lineHeight: 1.5 }}>
            פתח כרטיסייה לכל קבלן (שלד, צבע, טיח), לקוח או שוכר/משכיר דירה — עם הסכם חתום, סרטון כניסה, שלבי תשלום ותזכורות ביומן.
          </p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            style={{
              marginTop: '0.35rem',
              border: 'none',
              borderRadius: '11px',
              padding: '0.55rem 1.15rem',
              background: '#4f46e5',
              color: '#fff',
              fontSize: '0.82rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ➕ פתח כרטיסייה ראשונה
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {filteredLedgers.map((led) => {
            const t = computeLedgerTotals(led);
            const icon = led.profile === 'rental' ? '🏠' : led.profile === 'client' ? '💼' : '👷';
            return (
              <div
                key={led.id}
                onClick={() => setActiveLedgerId(led.id)}
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '15px',
                  padding: '0.8rem 0.9rem',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                  boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.4rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                    {led.counterpartyPhotoUrl && (
                      <img
                        src={led.counterpartyPhotoUrl}
                        alt={led.counterpartyName}
                        style={{ width: '34px', height: '34px', borderRadius: '50%', objectFit: 'cover', border: '1.5px solid #e2e8f0', flexShrink: 0 }}
                      />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
                        {icon} {led.title}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: '#64748b', fontWeight: 700 }}>
                        {led.counterpartyName}
                        {led.contractUrl ? ' • 📄 הסכם' : ''}
                        {led.entryVideoUrl ? ' • 🎬 וידאו' : ''}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {led.deletionRequest?.status === 'pending' && (
                      <span style={{ fontSize: '0.67rem', fontWeight: 900, background: '#fee2e2', color: '#991b1b', padding: '2px 7px', borderRadius: '999px' }}>
                        🗳️ ממתין לאישור מחיקה
                      </span>
                    )}
                    {led.partnerShares && Object.keys(led.partnerShares).length > 0 && (() => {
                      const pcts = Object.values(led.partnerShares)
                        .map((v) => Math.round(Number(v) || 0))
                        .filter((v) => v > 0)
                        .sort((a, b) => b - a);
                      if (pcts.length < 2) return null;
                      return (
                        <span style={{ fontSize: '0.67rem', fontWeight: 800, background: '#eef2ff', color: '#3730a3', padding: '2px 7px', borderRadius: '999px' }}>
                          ⚖️ {pcts.join('/')}%
                        </span>
                      );
                    })()}
                    {t.openClaimsCount > 0 && (
                      <span style={{ fontSize: '0.68rem', fontWeight: 800, background: '#fef3c7', color: '#92400e', padding: '2px 7px', borderRadius: '999px' }}>
                        ⏳ {t.openClaimsCount} פתוחות
                      </span>
                    )}
                    <span
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        background: led.direction === 'income' ? '#ecfdf5' : '#eff6ff',
                        color: led.direction === 'income' ? '#065f46' : '#1e40af',
                        padding: '2px 7px',
                        borderRadius: '999px',
                      }}
                    >
                      {led.direction === 'income' ? '💰 הכנסה' : '💸 הוצאה'}
                    </span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div style={{ height: '7px', borderRadius: '999px', background: '#f1f5f9', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${t.percentPaid}%`,
                      height: '100%',
                      background: t.overBudget > 0 ? '#dc2626' : 'linear-gradient(90deg, #10b981, #059669)',
                    }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', fontWeight: 800 }}>
                  <span style={{ color: '#059669' }}>
                    {led.direction === 'income' ? 'התקבל' : 'שולם'}: {t.totalPaid.toLocaleString('he-IL')} ₪
                    {t.totalContract > 0 ? ` מתוך ${t.totalContract.toLocaleString('he-IL')} ₪` : ''}
                  </span>
                  <span style={{ color: t.overBudget > 0 ? '#dc2626' : '#475569' }}>
                    {t.totalContract > 0
                      ? t.overBudget > 0
                        ? `חריגה ${t.overBudget.toLocaleString('he-IL')} ₪`
                        : `נותר: ${t.remaining.toLocaleString('he-IL')} ₪`
                      : `${led.payments.length} תשלומים`}
                  </span>
                </div>
                {led.direction === 'income' && t.totalExpenses > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.71rem',
                      fontWeight: 800,
                      paddingTop: '0.25rem',
                      borderTop: '1px dashed #e2e8f0',
                    }}
                  >
                    <span style={{ color: '#be123c' }}>
                      🔧 הוצאות נכס: {t.totalExpenses.toLocaleString('he-IL')} ₪ ({t.expensesCount})
                    </span>
                    <span style={{ color: t.netProfit >= 0 ? '#0f172a' : '#dc2626' }}>
                      📊 נטו: {t.netProfit.toLocaleString('he-IL')} ₪
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Collapsible Archive & 30-Day Recycle Bin Bars (clean & unobtrusive) */}
      {(archivedLedgers.length > 0 || trashedLedgers.length > 0) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.35rem' }}>
          {archivedLedgers.length > 0 && (
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '13px', background: '#f8fafc', overflow: 'hidden' }}>
              <button
                type="button"
                onClick={() => setShowArchiveSection((v) => !v)}
                style={{
                  width: '100%',
                  border: 'none',
                  background: 'transparent',
                  padding: '0.6rem 0.85rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  fontSize: '0.78rem',
                  fontWeight: 900,
                  color: '#334155',
                }}
              >
                <span>📦 ארכיון כרטיסיות ({archivedLedgers.length}) — הנתונים נשמרים בדוחות</span>
                <span>{showArchiveSection ? '▲' : '▼'}</span>
              </button>
              {showArchiveSection && (
                <div style={{ padding: '0 0.7rem 0.7rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {archivedLedgers.map((led) => {
                    const t = computeLedgerTotals(led);
                    return (
                      <div
                        key={led.id}
                        style={{
                          background: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: '11px',
                          padding: '0.6rem 0.75rem',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.5rem',
                        }}
                      >
                        <div onClick={() => setActiveLedgerId(led.id)} style={{ cursor: 'pointer', flex: 1 }}>
                          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#334155' }}>
                            📦 {led.title}
                          </div>
                          <div style={{ fontSize: '0.71rem', color: '#64748b' }}>
                            {led.counterpartyName} • {t.totalPaid.toLocaleString('he-IL')} ₪
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyCardId === led.id}
                          onClick={async () => {
                            setBusyCardId(led.id);
                            try {
                              await unarchiveContractLedger(space.id, led.id);
                            } finally {
                              setBusyCardId(null);
                            }
                          }}
                          style={{
                            border: '1px solid #93c5fd',
                            borderRadius: '8px',
                            padding: '4px 9px',
                            background: '#eff6ff',
                            color: '#1d4ed8',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          ↩️ החזר לפעיל
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {trashedLedgers.length > 0 && (
            <div style={{ border: '1px solid #fecaca', borderRadius: '13px', background: '#fef2f2', overflow: 'hidden' }}>
              <button
                type="button"
                onClick={() => setShowTrashSection((v) => !v)}
                style={{
                  width: '100%',
                  border: 'none',
                  background: 'transparent',
                  padding: '0.6rem 0.85rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  fontSize: '0.78rem',
                  fontWeight: 900,
                  color: '#991b1b',
                }}
              >
                <span>🗑️ סל אשפה ({trashedLedgers.length}) — נשמר ל-30 יום לשחזור</span>
                <span>{showTrashSection ? '▲' : '▼'}</span>
              </button>
              {showTrashSection && (
                <div style={{ padding: '0 0.7rem 0.7rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {trashedLedgers.map((led) => {
                    const daysLeft = getDaysRemainingInTrash(led);
                    const t = computeLedgerTotals(led);
                    const confirmingPurge = confirmPurgeId === led.id;
                    return (
                      <div
                        key={led.id}
                        style={{
                          background: '#ffffff',
                          border: '1px solid #fecaca',
                          borderRadius: '11px',
                          padding: '0.6rem 0.75rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.4rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                          <div>
                            <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>
                              🗑️ {led.title}
                            </div>
                            <div style={{ fontSize: '0.71rem', color: '#64748b' }}>
                              {led.counterpartyName}
                              {t.totalPaid > 0 ? ` • ${t.totalPaid.toLocaleString('he-IL')} ₪` : ''}
                              {' • '}
                              <span style={{ color: '#b91c1c', fontWeight: 700 }}>
                                נותרו {daysLeft} ימים למחיקה אוטומטית
                              </span>
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            disabled={busyCardId === led.id}
                            onClick={async () => {
                              setBusyCardId(led.id);
                              try {
                                await restoreContractLedger(space.id, led.id);
                                onRestoreContractInvoices?.(led.id);
                              } finally {
                                setBusyCardId(null);
                              }
                            }}
                            style={{
                              border: 'none',
                              borderRadius: '8px',
                              padding: '4px 10px',
                              background: '#059669',
                              color: '#ffffff',
                              fontSize: '0.72rem',
                              fontWeight: 900,
                              cursor: 'pointer',
                            }}
                          >
                            ↩️ שחזר כרטיסייה
                          </button>
                          {confirmingPurge ? (
                            <div style={{ display: 'flex', gap: '0.3rem' }}>
                              <button
                                type="button"
                                disabled={busyCardId === led.id}
                                onClick={async () => {
                                  setBusyCardId(led.id);
                                  try {
                                    onDeleteContractInvoices?.({ ledgerId: led.id });
                                    await permanentlyDeleteContractLedger(space.id, led.id);
                                    setConfirmPurgeId(null);
                                  } finally {
                                    setBusyCardId(null);
                                  }
                                }}
                                style={{
                                  border: 'none',
                                  borderRadius: '8px',
                                  padding: '4px 9px',
                                  background: '#dc2626',
                                  color: '#ffffff',
                                  fontSize: '0.71rem',
                                  fontWeight: 900,
                                  cursor: 'pointer',
                                }}
                              >
                                אישור מחיקה סופית
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmPurgeId(null)}
                                style={{
                                  border: '1px solid #cbd5e1',
                                  borderRadius: '8px',
                                  padding: '4px 8px',
                                  background: '#ffffff',
                                  color: '#475569',
                                  fontSize: '0.71rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                ביטול
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmPurgeId(led.id)}
                              style={{
                                border: '1px solid #fca5a5',
                                borderRadius: '8px',
                                padding: '4px 9px',
                                background: '#ffffff',
                                color: '#dc2626',
                                fontSize: '0.72rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                              }}
                            >
                              ❌ מחק לצמיתות
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {showTaxReportModal && (
        <ContractAnnualTaxReportModal
          space={space}
          ledgers={visibleLedgers}
          currentUser={currentUser}
          onClose={() => setShowTaxReportModal(false)}
        />
      )}

      {showCreateModal && (
        <CreateContractLedgerModal
          spaceId={space.id}
          space={space}
          currentUser={currentUser}
          userId={currentUser?.id || 'me'}
          onCreated={(created) => setActiveLedgerId(created.id)}
          onClose={() => setShowCreateModal(false)}
        />
      )}

      {activeLedger && (
        <ContractLedgerDetailModal
          space={space}
          ledger={activeLedger}
          allLedgers={ledgers}
          currentUser={currentUser}
          onRollupToMainFinance={onRollupToMainFinance}
          onSyncContractInvoice={onSyncContractInvoice}
          onSyncContractLedgerShares={onSyncContractLedgerShares}
          onDeleteContractInvoices={onDeleteContractInvoices}
          onOpenPartnersModal={onOpenPartnersModal}
          initialTab={deepLinkTab}
          onClose={() => {
            setActiveLedgerId(null);
            setDeepLinkTab(undefined);
          }}
        />
      )}
    </div>
  );
};
