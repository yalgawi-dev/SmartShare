'use client';

import React, { useMemo, useState } from 'react';
import { useSpaces } from '@/app/context/SpacesContext';
import { recordContractPayment } from '@/services/contractLedgerService';
import type { ContractLedger, ContractMilestone, ContractPaymentMethod } from '@/types/contractLedger';

interface DueRentApprovalsCardProps {
  space: any;
  currentUser: any;
  activeLedgers: ContractLedger[];
  isLandlord: boolean;
  onApprovedToast: (msg: string) => void;
}

interface DueItem {
  ledger: ContractLedger;
  milestone: ContractMilestone;
  remainingAmount: number;
}

const METHOD_OPTIONS: Array<{ id: ContractPaymentMethod; label: string }> = [
  { id: 'transfer', label: '🏦 העברה' },
  { id: 'check', label: '🧾 צ׳ק' },
  { id: 'bit', label: '📱 ביט' },
  { id: 'cash', label: '💵 מזומן' },
];

/**
 * 1-Tap Approval Queue for scheduled monthly rent payments (checks / bank transfers)
 * whose dueDate has arrived. NEVER mutates balances blindly — always requires explicit user confirmation (Rule 9).
 */
export const DueRentApprovalsCard: React.FC<DueRentApprovalsCardProps> = ({
  space,
  currentUser,
  activeLedgers,
  isLandlord,
  onApprovedToast,
}) => {
  const { addInvoice } = useSpaces();
  const [dismissedKeys, setDismissedKeys] = useState<Record<string, boolean>>({});
  const [selectedMethods, setSelectedMethods] = useState<Record<string, ContractPaymentMethod>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const todayYMD = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const dueItems = useMemo<DueItem[]>(() => {
    const list: DueItem[] = [];
    activeLedgers.forEach((ledger) => {
      (ledger.milestones || []).forEach((ms) => {
        if (!ms.dueDate || ms.status === 'paid') return;
        if (ms.dueDate > todayYMD) return;
        const remaining = Math.max(0, (Number(ms.amount) || 0) - (Number(ms.paidAmount) || 0));
        if (remaining <= 0) return;
        const key = `${ledger.id}:${ms.id}`;
        if (dismissedKeys[key]) return;
        list.push({ ledger, milestone: ms, remainingAmount: remaining });
      });
    });
    return list.sort((a, b) => String(a.milestone.dueDate).localeCompare(String(b.milestone.dueDate)));
  }, [activeLedgers, todayYMD, dismissedKeys]);

  if (dueItems.length === 0) return null;

  const handleApprove = async (item: DueItem) => {
    const key = `${item.ledger.id}:${item.milestone.id}`;
    const method: ContractPaymentMethod = selectedMethods[key] || 'transfer';
    const payerId = currentUser?.id || 'me';
    const payerName =
      currentUser?.realName || currentUser?.nickname || currentUser?.displayName || 'מנהל';

    setBusyKey(key);
    try {
      await recordContractPayment({
        spaceId: space.id,
        ledger: item.ledger,
        amount: item.remainingAmount,
        date: todayYMD,
        method,
        payerId,
        payerName,
        actorId: payerId,
        milestoneId: item.milestone.id,
        note: `אישור תשלום חודשי אוטומטי (${item.milestone.title || item.milestone.dueDate})`,
        onRollupToMainFinance: item.ledger.syncToMainFinance
          ? (payload) => {
              const existing = (space?.invoices || []).find(
                (inv: any) =>
                  inv &&
                  inv.isActive !== false &&
                  inv.linkedContractPaymentId === payload.linkedContractPaymentId
              );
              if (existing) return existing.id;

              const newInv: any = {
                type: payload.type,
                amount: payload.amount,
                supplier: payload.supplier,
                payerId: payload.payerId,
                payerName: payload.payerName,
                date: payload.date,
                category: payload.category,
                note: payload.note,
                isNoVat: payload.isNoVat ?? true,
                status: 'approved',
                approvalsNeeded: 0,
                approvalsReceived: 1,
                approvedBy: [payerId],
                createdAt: new Date().toISOString(),
                linkedContractLedgerId: payload.linkedContractLedgerId,
                linkedContractPaymentId: payload.linkedContractPaymentId,
                ...(payload.sharesSnapshot && Object.keys(payload.sharesSnapshot).length > 0
                  ? { sharesSnapshot: payload.sharesSnapshot }
                  : {}),
              };
              addInvoice(space.id, newInv);
              return payload.linkedContractPaymentId;
            }
          : undefined,
      });

      onApprovedToast(
        `✅ ${item.remainingAmount.toLocaleString('he-IL')} ₪ (${item.ledger.title}) אושר ונקלט אוטומטית!`
      );
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      style={{
        background: 'linear-gradient(135deg, #ecfdf5 0%, #f0f9ff 100%)',
        border: '1.5px solid #10b981',
        borderRadius: '18px',
        padding: '0.9rem',
        boxShadow: '0 8px 22px rgba(16, 185, 129, 0.14)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
        <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#065f46' }}>
          🔔 {isLandlord ? 'תשלומי שכירות שהגיע מועדם — ממתינים לאישורך' : 'תשלום שכירות שהגיע מועדו'}
        </div>
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: 900,
            background: '#059669',
            color: '#ffffff',
            borderRadius: '999px',
            padding: '2px 8px',
          }}
        >
          {dueItems.length}
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        {dueItems.slice(0, 5).map((item) => {
          const key = `${item.ledger.id}:${item.milestone.id}`;
          const activeMethod = selectedMethods[key] || 'transfer';
          const isBusy = busyKey === key;

          return (
            <div
              key={key}
              style={{
                background: '#ffffff',
                borderRadius: '14px',
                padding: '0.75rem',
                border: '1px solid #a7f3d0',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                <div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>
                    🏠 {item.ledger.title}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: '#475569', fontWeight: 700 }}>
                    {item.ledger.counterpartyName} • {item.milestone.title || 'תשלום חודשי'} • מועד {item.milestone.dueDate}
                  </div>
                </div>
                <div style={{ fontSize: '1rem', fontWeight: 900, color: '#059669', whiteSpace: 'nowrap' }}>
                  {item.remainingAmount.toLocaleString('he-IL')} ₪
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                {METHOD_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMethods((prev) => ({ ...prev, [key]: m.id }))}
                    style={{
                      padding: '0.24rem 0.5rem',
                      borderRadius: '8px',
                      border: activeMethod === m.id ? '1.5px solid #059669' : '1px solid #cbd5e1',
                      background: activeMethod === m.id ? '#ecfdf5' : '#f8fafc',
                      color: activeMethod === m.id ? '#065f46' : '#475569',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '0.45rem' }}>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleApprove(item)}
                  style={{
                    flex: 1,
                    padding: '0.52rem 0.75rem',
                    borderRadius: '10px',
                    border: 'none',
                    background: isBusy ? '#94a3b8' : 'linear-gradient(135deg, #059669, #0f766e)',
                    color: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: 900,
                    cursor: isBusy ? 'wait' : 'pointer',
                  }}
                >
                  {isBusy
                    ? 'מעדכן...'
                    : isLandlord
                      ? '✅ אשר וקלוט כהכנסה'
                      : '✅ אשר שהתשלום בוצע'}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setDismissedKeys((prev) => ({ ...prev, [key]: true }))}
                  style={{
                    padding: '0.52rem 0.7rem',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#475569',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  ⏳ טרם שולם
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
