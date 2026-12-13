'use client';

import React, { useMemo, useState } from 'react';
import { useSpaces } from '@/app/context/SpacesContext';
import { recordContractPayment } from '@/services/contractLedgerService';
import { extractSpaceShareMembers } from '@/components/widgets/Finance/Contracts/ContractPartnerSharesEditor';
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
  const [selectedReceivers, setSelectedReceivers] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const formatShortName = (raw?: string) => {
    const clean = (raw || 'שותף').trim();
    const parts = clean.split(/\s+/);
    return parts[0].length <= 2 ? clean : parts[0];
  };

  const spaceMembers = useMemo(
    () => extractSpaceShareMembers(space, currentUser),
    [space, currentUser]
  );

  // Determine the participating partners & their exact share % for a specific property ledger
  const getLedgerPartners = (ledger: ContractLedger) => {
    const custom = ledger.partnerShares && Object.keys(ledger.partnerShares).length > 0 ? ledger.partnerShares : null;
    if (custom) {
      return spaceMembers
        .map((m) => ({ ...m, pct: Number(custom[m.userId] || 0) }))
        .filter((m) => m.pct > 0);
    }
    const equalPct = spaceMembers.length > 0 ? Number((100 / spaceMembers.length).toFixed(1)) : 100;
    return spaceMembers.map((m) => ({ ...m, pct: equalPct }));
  };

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
    const actorId = currentUser?.id || 'me';
    const actorName =
      currentUser?.realName || currentUser?.nickname || currentUser?.displayName || 'מנהל';
    const receiverId = selectedReceivers[key] || actorId;
    const isDirectSplit = receiverId === '__shared_direct__';
    const chosenMember = spaceMembers.find((m) => m.userId === receiverId);
    const receiverName = isDirectSplit
      ? 'חולק ישירות בין השותפים'
      : chosenMember?.name || actorName;

    setBusyKey(key);
    try {
      await recordContractPayment({
        spaceId: space.id,
        ledger: item.ledger,
        amount: item.remainingAmount,
        date: todayYMD,
        method,
        payerId: receiverId,
        payerName: receiverName,
        actorId,
        milestoneId: item.milestone.id,
        note: `אישור תשלום חודשי (${item.milestone.title || item.milestone.dueDate})${isDirectSplit ? ' • חולק ישירות לפי אחוזים' : ''}`,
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
                payerId: receiverId,
                payerName: receiverName,
                ...(isDirectSplit ? { splitDirectly: true } : {}),
                date: payload.date,
                category: payload.category,
                note: payload.note,
                isNoVat: payload.isNoVat ?? true,
                status: 'approved',
                approvalsNeeded: 0,
                approvalsReceived: 1,
                approvedBy: [actorId],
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

  const totalDueAmount = dueItems.reduce((sum, it) => sum + it.remainingAmount, 0);

  return (
    <div
      style={{
        background: expanded ? 'linear-gradient(135deg, #ecfdf5 0%, #f0f9ff 100%)' : '#ecfdf5',
        border: '1.5px solid #10b981',
        borderRadius: '16px',
        padding: expanded ? '0.8rem' : '0.68rem 0.85rem',
        boxShadow: '0 4px 14px rgba(16, 185, 129, 0.12)',
        display: 'flex',
        flexDirection: 'column',
        gap: expanded ? '0.6rem' : 0,
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        style={{
          border: 'none',
          background: 'transparent',
          padding: 0,
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          cursor: 'pointer',
          textAlign: 'right',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 900,
              background: '#059669',
              color: '#ffffff',
              borderRadius: '999px',
              minWidth: '22px',
              height: '22px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 6px',
              flexShrink: 0,
            }}
          >
            {dueItems.length}
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#065f46', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              🔔 {isLandlord ? 'תשלומי שכירות ממתינים לאישור' : 'תשלום שכירות שהגיע מועדו'}
            </div>
            {!expanded && (
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#047857' }}>
                סה״כ {totalDueAmount.toLocaleString('he-IL')} ₪ • לחץ לאישור מהיר
              </div>
            )}
          </div>
        </div>
        <span
          style={{
            fontSize: '0.73rem',
            fontWeight: 900,
            color: '#065f46',
            background: '#ffffff',
            border: '1px solid #a7f3d0',
            borderRadius: '999px',
            padding: '3px 9px',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {expanded ? 'כווץ ▲' : 'אשר ▾'}
        </span>
      </button>

      {expanded && (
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

              {/* Where did the money land? (Shown ONLY on shared properties with 2+ partners — zero clutter on 100% solo properties!) */}
              {isLandlord && (() => {
                const partners = getLedgerPartners(item.ledger);
                if (partners.length < 2) return null;
                const activeReceiver = selectedReceivers[key] || currentUser?.id || partners[0]?.userId;
                const isDirect = activeReceiver === '__shared_direct__';
                const receiverPartner = partners.find((p) => p.userId === activeReceiver);
                const owedParts = !isDirect && receiverPartner
                  ? partners
                      .filter((p) => p.userId !== activeReceiver)
                      .map((p) => `${formatShortName(p.name)} (${Math.round((item.remainingAmount * p.pct) / 100).toLocaleString('he-IL')} ₪)`)
                  : [];

                return (
                  <div
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '0.45rem 0.55rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.32rem',
                    }}
                  >
                    <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#475569' }}>
                      🏦 לאן נכנס הכסף בפועל?
                    </div>
                    <div style={{ display: 'flex', gap: '0.28rem', flexWrap: 'wrap' }}>
                      {partners.map((p) => {
                        const isMe = p.userId === currentUser?.id;
                        const selected = activeReceiver === p.userId;
                        return (
                          <button
                            key={p.userId}
                            type="button"
                            onClick={() => setSelectedReceivers((prev) => ({ ...prev, [key]: p.userId }))}
                            style={{
                              padding: '0.22rem 0.52rem',
                              borderRadius: '999px',
                              border: selected ? '1.5px solid #0f766e' : '1px solid #cbd5e1',
                              background: selected ? '#f0fdfa' : '#ffffff',
                              color: selected ? '#0f766e' : '#334155',
                              fontSize: '0.69rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            👤 {isMe ? 'אליי' : formatShortName(p.name)}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setSelectedReceivers((prev) => ({ ...prev, [key]: '__shared_direct__' }))}
                        style={{
                          padding: '0.22rem 0.52rem',
                          borderRadius: '999px',
                          border: isDirect ? '1.5px solid #059669' : '1px solid #cbd5e1',
                          background: isDirect ? '#ecfdf5' : '#ffffff',
                          color: isDirect ? '#065f46' : '#334155',
                          fontSize: '0.69rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        🏛️ חולק לפי אחוזים
                      </button>
                    </div>
                    <div style={{ fontSize: '0.66rem', fontWeight: 700, color: isDirect ? '#059669' : '#64748b' }}>
                      {isDirect
                        ? '✓ מאוזן — כל שותף קיבל את חלקו ישירות (ללא חוב)'
                        : owedParts.length > 0
                          ? `⚖️ יירשם קיזוז להעברה אל: ${owedParts.join(', ')}`
                          : null}
                    </div>
                  </div>
                );
              })()}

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
      )}
    </div>
  );
};
