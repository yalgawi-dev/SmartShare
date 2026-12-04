'use client';

import React, { useMemo, useState } from 'react';
import {
  computeRequiredDeletionApprovers,
  PROPERTY_EXPENSE_CATEGORY_LABELS,
  recordContractPropertyExpense,
} from '@/services/contractLedgerService';
import type {
  ContractLedger,
  ContractPropertyExpenseCategory,
} from '@/types/contractLedger';
import {
  buildEqualSharesMap,
  extractSpaceShareMembers,
} from './ContractPartnerSharesEditor';

interface ContractPropertyExpenseFormProps {
  space: any;
  ledger: ContractLedger;
  currentUser: any;
  activeMembers: Array<{ userId: string; name: string }>;
  uploadBinaryAttachment: (
    file: File,
    folderPrefix: string
  ) => Promise<{ url: string; thumbnailUrl?: string; size: number }>;
  onRollupToMainFinance?: (payload: {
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
  onSaved: (msg: string) => void;
  onClose: () => void;
}

const CATEGORIES = Object.keys(PROPERTY_EXPENSE_CATEGORY_LABELS) as ContractPropertyExpenseCategory[];

export const ContractPropertyExpenseForm: React.FC<ContractPropertyExpenseFormProps> = ({
  space,
  ledger,
  currentUser,
  activeMembers,
  uploadBinaryAttachment,
  onRollupToMainFinance,
  onSaved,
  onClose,
}) => {
  const spaceMembers = useMemo(
    () => extractSpaceShareMembers(space, currentUser),
    [space, currentUser]
  );
  const hasMultiplePartners = spaceMembers.length >= 2;

  const [title, setTitle] = useState('');
  const [supplier, setSupplier] = useState('');
  const [category, setCategory] = useState<ContractPropertyExpenseCategory>('repair');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payerId, setPayerId] = useState<string>(currentUser?.id || activeMembers[0]?.userId || 'me');
  const [shareMode, setShareMode] = useState<'card_shares' | 'payer_only' | 'custom'>('card_shares');
  const [customShares, setCustomShares] = useState<Record<string, number>>(() =>
    ledger.partnerShares && Object.keys(ledger.partnerShares).length > 0
      ? { ...ledger.partnerShares }
      : buildEqualSharesMap(spaceMembers)
  );
  const [isTaxDeductible, setIsTaxDeductible] = useState(true);
  const [note, setNote] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const actorName = currentUser?.realName || currentUser?.nickname || 'שותף';

  const cardSharesPreview = useMemo(
    () => computeRequiredDeletionApprovers(ledger, space, currentUser),
    [ledger, space, currentUser]
  );

  const customSum = useMemo(
    () => spaceMembers.reduce((sum, m) => sum + (Number(customShares[m.userId]) || 0), 0),
    [spaceMembers, customShares]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!title.trim() || !(amt > 0)) {
      setErrMsg('יש להזין תיאור וסכום חיובי.');
      return;
    }
    if (hasMultiplePartners && shareMode === 'custom' && Math.abs(customSum - 100) > 0.2) {
      setErrMsg(`סכום האחוזים המותאמים חייב להיות 100% (כרגע ${customSum.toFixed(1)}%).`);
      return;
    }

    setSaving(true);
    setErrMsg(null);
    try {
      let attachmentUrl: string | undefined = undefined;
      if (receiptFile) {
        const up = await uploadBinaryAttachment(receiptFile, `vault/${space.id}/contracts/${ledger.id}/expenses`);
        attachmentUrl = up.url;
      }
      const chosenPayer = activeMembers.find((m) => m.userId === payerId);
      await recordContractPropertyExpense({
        spaceId: space.id,
        ledger,
        title: title.trim(),
        supplier: supplier.trim() || undefined,
        category,
        amount: amt,
        date,
        payerId: chosenPayer?.userId || currentUser?.id || 'me',
        payerName: chosenPayer?.name || actorName,
        actorId: currentUser?.id || 'me',
        shareMode: hasMultiplePartners ? shareMode : 'card_shares',
        ...(hasMultiplePartners && shareMode === 'custom' ? { customShares } : {}),
        attachmentUrl,
        note: note.trim() || undefined,
        isTaxDeductible,
        onRollupToMainFinance,
      });
      onSaved(
        ledger.syncToMainFinance
          ? '🔧 ההוצאה על הנכס נשמרה וגולגלה להתחשבנות ולדוח המס!'
          : '🔧 ההוצאה על הנכס נשמרה בהצלחה!'
      );
      onClose();
    } catch (err: any) {
      setErrMsg(err?.message || 'שגיאה בשמירת ההוצאה.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      dir="rtl"
      style={{
        background: '#fff1f2',
        border: '1.5px solid #fda4af',
        borderRadius: '13px',
        padding: '0.75rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
        <div style={{ fontSize: '0.77rem', fontWeight: 900, color: '#9f1239' }}>
          🔧 הוצאת תחזוקה / תיקון על הנכס
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{
            border: '1px solid #fda4af',
            background: '#ffffff',
            color: '#9f1239',
            borderRadius: '8px',
            padding: '2px 8px',
            fontSize: '0.72rem',
            fontWeight: 800,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          ✕ סגור
        </button>
      </div>

      {/* Category Pills */}
      <div style={{ display: 'flex', gap: '0.28rem', flexWrap: 'wrap' }}>
        {CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              style={{
                border: active ? '1.5px solid #be123c' : '1px solid #fecdd3',
                background: active ? '#ffe4e6' : '#ffffff',
                color: active ? '#881337' : '#475569',
                borderRadius: '999px',
                padding: '3px 8px',
                fontSize: '0.7rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {PROPERTY_EXPENSE_CATEGORY_LABELS[cat]}
            </button>
          );
        })}
      </div>

      <input
        type="text"
        required
        placeholder="מה בוצע? (למשל: תיקון דוד שמש, אינסטלטור, ביטוח מבנה)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        style={{
          width: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
          padding: '0.48rem 0.65rem',
          borderRadius: '9px',
          border: '1px solid #fda4af',
          background: '#ffffff',
          fontSize: '0.82rem',
        }}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.4rem' }}>
        <input
          type="number"
          required
          min={1}
          step="any"
          placeholder="סכום (₪)"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          style={{
            width: '100%',
            minWidth: 0,
            boxSizing: 'border-box',
            padding: '0.48rem 0.65rem',
            borderRadius: '9px',
            border: '1px solid #fda4af',
            background: '#ffffff',
            fontSize: '0.82rem',
            fontWeight: 800,
          }}
        />
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          style={{
            width: '100%',
            minWidth: 0,
            boxSizing: 'border-box',
            padding: '0.48rem 0.55rem',
            borderRadius: '9px',
            border: '1px solid #fda4af',
            background: '#ffffff',
            fontSize: '0.78rem',
          }}
        />
      </div>

      <input
        type="text"
        placeholder="שם ספק / בעל מקצוע (אופציונלי)"
        value={supplier}
        onChange={(e) => setSupplier(e.target.value)}
        style={{
          width: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
          padding: '0.46rem 0.6rem',
          borderRadius: '9px',
          border: '1px solid #fda4af',
          background: '#ffffff',
          fontSize: '0.78rem',
        }}
      />

      {/* Only show Payer & Partner Split controls when there are 2+ partners in the Space! */}
      {hasMultiplePartners && (
        <>
          <select
            value={payerId}
            onChange={(e) => setPayerId(e.target.value)}
            style={{
              width: '100%',
              minWidth: 0,
              boxSizing: 'border-box',
              padding: '0.48rem 0.6rem',
              borderRadius: '9px',
              border: '1px solid #fda4af',
              background: '#ffffff',
              fontSize: '0.79rem',
              fontWeight: 700,
            }}
          >
            {activeMembers.map((m) => (
              <option key={m.userId} value={m.userId}>
                שולם בפועל ע״י: {m.name}
              </option>
            ))}
          </select>

          <div
            style={{
              background: '#ffffff',
              border: '1px solid #fecdd3',
              borderRadius: '10px',
              padding: '0.5rem 0.65rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.38rem',
            }}
          >
            <div style={{ fontSize: '0.72rem', fontWeight: 900, color: '#334155' }}>
              ⚖️ חלוקת ההוצאה בין השותפים:
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.3rem' }}>
              {[
                { id: 'card_shares' as const, label: '⚖️ אחוזי כרטיסייה' },
                { id: 'payer_only' as const, label: '👤 100% משלם' },
                { id: 'custom' as const, label: '✏️ מותאם' },
              ].map((opt) => {
                const active = shareMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setShareMode(opt.id)}
                    style={{
                      border: active ? '1.5px solid #059669' : '1px solid #cbd5e1',
                      background: active ? '#ecfdf5' : '#f8fafc',
                      color: active ? '#065f46' : '#475569',
                      borderRadius: '8px',
                      padding: '0.35rem 0.3rem',
                      fontSize: '0.69rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {shareMode === 'card_shares' && cardSharesPreview.length > 0 && (
              <div style={{ fontSize: '0.69rem', color: '#475569', fontWeight: 700 }}>
                יחולק אוטומטית: {cardSharesPreview.map((p) => `${p.name} (${p.sharePct}%)`).join(' • ')}
              </div>
            )}

            {shareMode === 'custom' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', paddingTop: '0.2rem' }}>
                {spaceMembers.map((m) => (
                  <div key={m.userId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#0f172a' }}>{m.name}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        value={customShares[m.userId] ?? 0}
                        onChange={(e) =>
                          setCustomShares((prev) => ({
                            ...prev,
                            [m.userId]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                          }))
                        }
                        style={{
                          width: '62px',
                          padding: '0.28rem 0.4rem',
                          borderRadius: '7px',
                          border: '1px solid #cbd5e1',
                          fontSize: '0.76rem',
                          fontWeight: 800,
                          textAlign: 'center',
                        }}
                      />
                      <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b' }}>%</span>
                    </div>
                  </div>
                ))}
                <div
                  style={{
                    fontSize: '0.69rem',
                    fontWeight: 800,
                    color: Math.abs(customSum - 100) <= 0.2 ? '#059669' : '#dc2626',
                    textAlign: 'left',
                  }}
                >
                  סה״כ: {customSum.toFixed(1)}% {Math.abs(customSum - 100) <= 0.2 ? '✓' : '(חייב להיות 100%)'}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Receipt Attachment (Native Blob / WebP — Zero Base64) + Tax Toggle */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            background: '#ffffff',
            border: '1px dashed #fda4af',
            borderRadius: '9px',
            padding: '0.42rem 0.65rem',
            fontSize: '0.74rem',
            fontWeight: 800,
            color: '#881337',
            cursor: 'pointer',
          }}
        >
          <span>{receiptFile ? `📎 ${receiptFile.name}` : '📎 צרף חשבונית / קבלה (תמונה או PDF)'}</span>
          <input
            type="file"
            accept="image/*,application/pdf,.pdf"
            onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
            style={{ display: 'none' }}
          />
          <span style={{ fontSize: '0.7rem', color: '#be123c', whiteSpace: 'nowrap' }}>{receiptFile ? 'החלף' : 'בחר קובץ'}</span>
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.73rem', fontWeight: 700, color: '#334155', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={isTaxDeductible}
            onChange={(e) => setIsTaxDeductible(e.target.checked)}
          />
          <span>כלול כהוצאה מוכרת בדוח השנתי למס הכנסה</span>
        </label>
      </div>

      <input
        type="text"
        placeholder="הערה (אופציונלי)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        style={{
          width: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
          padding: '0.44rem 0.6rem',
          borderRadius: '9px',
          border: '1px solid #fda4af',
          background: '#ffffff',
          fontSize: '0.77rem',
        }}
      />

      {errMsg && (
        <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#991b1b', background: '#fee2e2', padding: '0.4rem 0.6rem', borderRadius: '8px' }}>
          ⚠️ {errMsg}
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        style={{
          padding: '0.52rem',
          borderRadius: '10px',
          border: 'none',
          background: 'linear-gradient(135deg, #be123c, #e11d48)',
          color: '#ffffff',
          fontSize: '0.82rem',
          fontWeight: 900,
          cursor: saving ? 'wait' : 'pointer',
        }}
      >
        {saving ? '⏳ שומר ומגלגל...' : '💾 שמור הוצאה על הנכס'}
      </button>
    </form>
  );
};
