'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  computeLedgerTotals,
  subscribeSpaceContractLedgers,
} from '@/services/contractLedgerService';
import type { ContractLedger, ContractLedgerProfile } from '@/types/contractLedger';
import { CreateContractLedgerModal } from './CreateContractLedgerModal';
import { ContractLedgerDetailModal } from './ContractLedgerDetailModal';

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
    linkedContractLedgerId: string;
    linkedContractPaymentId: string;
  }) => Promise<string | void> | string | void;
}

export const ContractLedgersHub: React.FC<ContractLedgersHubProps> = ({
  space,
  currentUser,
  onRollupToMainFinance,
}) => {
  const [ledgers, setLedgers] = useState<ContractLedger[]>([]);
  const [profileFilter, setProfileFilter] = useState<'all' | ContractLedgerProfile>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [activeLedgerId, setActiveLedgerId] = useState<string | null>(null);

  useEffect(() => {
    if (!space?.id) return;
    return subscribeSpaceContractLedgers(space.id, setLedgers);
  }, [space?.id]);

  const activeLedger = useMemo(
    () => ledgers.find((l) => l.id === activeLedgerId) || null,
    [ledgers, activeLedgerId]
  );

  const filteredLedgers = useMemo(
    () => (profileFilter === 'all' ? ledgers : ledgers.filter((l) => l.profile === profileFilter)),
    [ledgers, profileFilter]
  );

  const macroSummary = useMemo(() => {
    let totalExpensesPaid = 0;
    let totalIncomeReceived = 0;
    let totalOpenClaims = 0;
    ledgers.forEach((l) => {
      const t = computeLedgerTotals(l);
      if (l.direction === 'income') totalIncomeReceived += t.totalPaid;
      else totalExpensesPaid += t.totalPaid;
      totalOpenClaims += t.openClaimsCount;
    });
    return { totalExpensesPaid, totalIncomeReceived, totalOpenClaims };
  }, [ledgers]);

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Top Action + Summary Strip */}
      <div
        style={{
          background: 'linear-gradient(135deg, #f8fafc 0%, #eef2ff 100%)',
          border: '1px solid #c7d2fe',
          borderRadius: '16px',
          padding: '0.85rem 0.95rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#1e1b4b' }}>
              👷 ספקים, קבלנים, לקוחות ושכירות
            </div>
            <div style={{ fontSize: '0.73rem', color: '#475569', fontWeight: 600 }}>
              כל תשלום בפועל יורד מהסכם הכרטיסייה ומתעדכן בהתחשבנות הראשית וביומן
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            style={{
              border: 'none',
              borderRadius: '11px',
              padding: '0.5rem 0.85rem',
              background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
              color: '#ffffff',
              fontSize: '0.78rem',
              fontWeight: 900,
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(79, 70, 229, 0.25)',
            }}
          >
            ➕ כרטיסייה חדשה
          </button>
        </div>

        {ledgers.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
            <div style={{ background: '#fff', borderRadius: '10px', padding: '0.45rem 0.55rem', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.66rem', color: '#64748b', fontWeight: 700 }}>💸 שולם לספקים/שכ״ד</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 900, color: '#1e40af' }}>
                {macroSummary.totalExpensesPaid.toLocaleString('he-IL')} ₪
              </div>
            </div>
            <div style={{ background: '#fff', borderRadius: '10px', padding: '0.45rem 0.55rem', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.66rem', color: '#64748b', fontWeight: 700 }}>💰 התקבל מלקוחות/שוכר</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 900, color: '#059669' }}>
                {macroSummary.totalIncomeReceived.toLocaleString('he-IL')} ₪
              </div>
            </div>
            <div style={{ background: '#fff', borderRadius: '10px', padding: '0.45rem 0.55rem', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.66rem', color: '#64748b', fontWeight: 700 }}>⏳ דרישות פתוחות</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 900, color: macroSummary.totalOpenClaims > 0 ? '#d97706' : '#475569' }}>
                {macroSummary.totalOpenClaims}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Filter Pills */}
      {ledgers.length > 1 && (
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          {[
            { id: 'all' as const, label: `הכל (${ledgers.length})` },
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
                  <div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
                      {icon} {led.title}
                    </div>
                    <div style={{ fontSize: '0.73rem', color: '#64748b', fontWeight: 700 }}>
                      {led.counterpartyName}
                      {led.contractUrl ? ' • 📄 הסכם' : ''}
                      {led.entryVideoUrl ? ' • 🎬 וידאו' : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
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
              </div>
            );
          })}
        </div>
      )}

      {showCreateModal && (
        <CreateContractLedgerModal
          spaceId={space.id}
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
          onClose={() => setActiveLedgerId(null)}
        />
      )}
    </div>
  );
};
