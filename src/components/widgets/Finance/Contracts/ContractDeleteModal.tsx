'use client';

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  archiveContractLedger,
  computeLedgerTotals,
  computeRequiredDeletionApprovers,
  requestContractLedgerDeletion,
  softDeleteContractLedger,
  TRASH_RETENTION_DAYS,
} from '@/services/contractLedgerService';
import type { ContractLedger } from '@/types/contractLedger';

interface ContractDeleteModalProps {
  space: any;
  ledger: ContractLedger;
  currentUser: any;
  onMovedToTrash: () => void;
  onArchived: () => void;
  onDeletionRequested: () => void;
  onClose: () => void;
}

export const ContractDeleteModal: React.FC<ContractDeleteModalProps> = ({
  space,
  ledger,
  currentUser,
  onMovedToTrash,
  onArchived,
  onDeletionRequested,
  onClose,
}) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'archive' | 'trash' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const actorId = currentUser?.id || 'me';
  const actorName = currentUser?.realName || currentUser?.nickname || 'שותף';
  const totals = useMemo(() => computeLedgerTotals(ledger), [ledger]);
  const paymentsCount = (ledger.payments || []).length;
  const hasRealPayments = paymentsCount > 0;

  const requiredApprovers = useMemo(
    () => computeRequiredDeletionApprovers(ledger, space, currentUser),
    [ledger, space, currentUser]
  );

  const otherApprovers = useMemo(
    () => requiredApprovers.filter((a) => a.userId !== actorId),
    [requiredApprovers, actorId]
  );

  const needsPartnerConsent = hasRealPayments && otherApprovers.length > 0;
  const hasPendingRequest = ledger.deletionRequest?.status === 'pending';

  if (typeof document === 'undefined') return null;

  const handleArchive = async () => {
    setBusy('archive');
    setErrorMsg(null);
    try {
      await archiveContractLedger(space.id, ledger.id, actorId, actorName);
      onArchived();
    } catch (err: any) {
      setErrorMsg(err?.message || 'שגיאה בהעברה לארכיון.');
    } finally {
      setBusy(null);
    }
  };

  const handleTrashOrRequest = async () => {
    setBusy('trash');
    setErrorMsg(null);
    try {
      if (!hasRealPayments) {
        await softDeleteContractLedger(space.id, ledger.id, actorId, actorName);
        onMovedToTrash();
        return;
      }

      const result = await requestContractLedgerDeletion(space.id, ledger, {
        requestedBy: actorId,
        requestedByName: actorName,
        reason,
        approversNeeded: requiredApprovers.map((a) => a.userId),
      });

      if (result === 'moved_to_trash') {
        onMovedToTrash();
      } else {
        onDeletionRequested();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'שגיאה בביצוע הפעולה.');
    } finally {
      setBusy(null);
    }
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000001,
        background: 'rgba(15, 23, 42, 0.68)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '430px',
          background: '#ffffff',
          borderRadius: '20px',
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.38)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '0.95rem 1.1rem',
            background: hasRealPayments
              ? 'linear-gradient(135deg, #fffbeb 0%, #fef2f2 100%)'
              : 'linear-gradient(135deg, #fef2f2 0%, #fff1f2 100%)',
            borderBottom: '1px solid #fecaca',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <span style={{ fontSize: '1.25rem' }}>{hasRealPayments ? '🛡️' : '🗑️'}</span>
            <div>
              <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 900, color: '#0f172a' }}>
                {hasRealPayments ? 'הגנה על תשלומים שבוצעו בפועל' : 'העברת כרטיסייה לסל אשפה'}
              </h4>
              <div style={{ fontSize: '0.73rem', color: '#475569', fontWeight: 700 }}>
                {ledger.title} • {ledger.counterpartyName}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: '#ffffff',
              width: '28px',
              height: '28px',
              borderRadius: '50%',
              cursor: 'pointer',
              fontWeight: 900,
              color: '#475569',
            }}
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '1rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          {/* Financial Summary Pill */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '0.65rem 0.8rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '0.78rem',
              fontWeight: 800,
            }}
          >
            <span style={{ color: '#475569' }}>תשלומים מתועדים בכרטיסייה:</span>
            <span style={{ color: hasRealPayments ? '#0f172a' : '#64748b' }}>
              {paymentsCount === 0
                ? '0 תשלומים'
                : `${paymentsCount} תשלומים • ${totals.totalPaid.toLocaleString('he-IL')} ₪`}
            </span>
          </div>

          {!hasRealPayments ? (
            <p style={{ margin: 0, fontSize: '0.81rem', color: '#334155', lineHeight: 1.55 }}>
              הכרטיסייה תועבר ל<strong>סל האשפה למשך {TRASH_RETENTION_DAYS} יום</strong>. במהלך תקופה זו תוכל לשחזר אותה בכל עת בלחיצה אחת, ולאחר מכן היא תימחק אוטומטית.
            </p>
          ) : (
            <>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#334155', lineHeight: 1.55 }}>
                בכרטיסייה זו כבר בוצעו תשלומים בפועל. כדי למנוע העלמת תיעוד פיננסי בטעות, בחר כיצד תרצה להמשיך:
              </p>

              {/* Option 1 (Recommended): Archive */}
              {!ledger.archivedAt && (
                <div
                  style={{
                    border: '1.5px solid #bfdbfe',
                    background: '#eff6ff',
                    borderRadius: '13px',
                    padding: '0.75rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#1e3a8a' }}>
                    📦 העבר לארכיון (מומלץ)
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#1e40af', lineHeight: 1.45 }}>
                    מסיר את הכרטיסייה מהרשימה הפעילה, אך <strong>שומר את כל התשלומים והסכומים</strong> בהתחשבנות השותפים ובדוחות המס.
                  </div>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleArchive()}
                    style={{
                      marginTop: '0.15rem',
                      border: 'none',
                      borderRadius: '10px',
                      padding: '0.52rem 0.85rem',
                      background: '#2563eb',
                      color: '#ffffff',
                      fontSize: '0.8rem',
                      fontWeight: 900,
                      cursor: busy ? 'wait' : 'pointer',
                    }}
                  >
                    {busy === 'archive' ? '⏳ מעביר לארכיון...' : '📦 העבר לארכיון ושמור נתונים'}
                  </button>
                </div>
              )}

              {/* Option 2: Multi-partner Consent or Sole-Owner Trash */}
              <div
                style={{
                  border: '1px solid #fecaca',
                  background: '#fef2f2',
                  borderRadius: '13px',
                  padding: '0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                }}
              >
                <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#991b1b' }}>
                  {needsPartnerConsent
                    ? '🗳️ בקש מחיקה בהסכמת כל השותפים'
                    : `🗑️ העבר לסל אשפה (${TRASH_RETENTION_DAYS} יום)`}
                </div>
                <div style={{ fontSize: '0.74rem', color: '#7f1d1d', lineHeight: 1.45 }}>
                  {needsPartnerConsent
                    ? 'מכיוון שיש שותפים נוספים המקבלים חלק מהכרטיסייה, ההעברה לסל האשפה תתבצע רק לאחר שכל השותפים הבאים יאשרו:'
                    : `הכרטיסייה והתשלומים שגולגלו ממנה יוסרו מהסיכום הראשי ויישמרו בסל האשפה למשך ${TRASH_RETENTION_DAYS} יום לצורך שחזור.`}
                </div>

                {needsPartnerConsent && (
                  <>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.1rem' }}>
                      {requiredApprovers.map((ap) => (
                        <span
                          key={ap.userId}
                          style={{
                            fontSize: '0.71rem',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: ap.userId === actorId ? '#dcfce7' : '#ffffff',
                            color: ap.userId === actorId ? '#166534' : '#7f1d1d',
                            border: '1px solid #fca5a5',
                          }}
                        >
                          {ap.userId === actorId ? '✓ ' : '⏳ '}
                          {ap.name} ({ap.sharePct}%)
                        </span>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="סיבת המחיקה (אופציונלי, למשל: הוזן בכפילות)"
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: '0.48rem 0.65rem',
                        borderRadius: '9px',
                        border: '1px solid #fca5a5',
                        background: '#ffffff',
                        fontSize: '0.76rem',
                      }}
                    />
                  </>
                )}

                {hasPendingRequest ? (
                  <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#b45309', background: '#fef3c7', padding: '0.45rem 0.6rem', borderRadius: '8px' }}>
                    ⏳ כבר קיימת בקשת מחיקה פעילה הממתינה לאישור השותפים.
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleTrashOrRequest()}
                    style={{
                      marginTop: '0.15rem',
                      border: '1px solid #dc2626',
                      borderRadius: '10px',
                      padding: '0.5rem 0.85rem',
                      background: '#ffffff',
                      color: '#dc2626',
                      fontSize: '0.79rem',
                      fontWeight: 900,
                      cursor: busy ? 'wait' : 'pointer',
                    }}
                  >
                    {busy === 'trash'
                      ? '⏳ מבצע...'
                      : needsPartnerConsent
                        ? '🗳️ שלח בקשת מחיקה לאישור השותפים'
                        : `🗑️ העבר לסל אשפה (${TRASH_RETENTION_DAYS} יום)`}
                  </button>
                )}
              </div>
            </>
          )}

          {errorMsg && (
            <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#b91c1c', background: '#fee2e2', padding: '0.45rem 0.65rem', borderRadius: '9px' }}>
              ⚠️ {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '0.7rem 1.1rem',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.5rem',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              border: '1px solid #cbd5e1',
              borderRadius: '10px',
              padding: '0.48rem 0.95rem',
              background: '#ffffff',
              color: '#334155',
              fontSize: '0.8rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ביטול
          </button>
          {!hasRealPayments && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleTrashOrRequest()}
              style={{
                border: 'none',
                borderRadius: '10px',
                padding: '0.48rem 1rem',
                background: '#dc2626',
                color: '#ffffff',
                fontSize: '0.8rem',
                fontWeight: 900,
                cursor: busy ? 'wait' : 'pointer',
              }}
            >
              {busy === 'trash' ? '⏳ מעביר...' : `🗑️ העבר לסל אשפה`}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
