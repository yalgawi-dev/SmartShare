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
  const [title, setTitle] = useState('');
  const [supplier, setSupplier] = useState('');
  const [category, setCategory] = useState<ContractPropertyExpenseCategory>('repair');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payerId, setPayerId] = useState<string>(currentUser?.id || activeMembers[0]?.userId || 'me');
  const [shareMode, setShareMode] = useState<'card_shares' | 'payer_only'>('card_shares');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!title.trim() || !(amt > 0)) {
      setErrMsg('יש להזין תיאור וסכום חיובי.');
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
        shareMode,
        attachmentUrl,
        note: note.trim() || undefined,
        isTaxDeductible,
        onRollupToMainFinance,
      });
      onSaved(
        ledger.syncToMainFinance
          ? '🔧 ההוצאה על הנכס נשמרה, חולקה לפי האחוזים וגולגלה להתחשבנות ולדוח המס!'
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
        padding: '0.8rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.55rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
        <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#9f1239' }}>
          🔧 תיעוד הוצאת תחזוקה / תיקון על הנכס (לדוח מס והתחשבנות)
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
      <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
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
                padding: '3px 9px',
                fontSize: '0.71rem',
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
          padding: '0.5rem 0.65rem',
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
            padding: '0.5rem 0.65rem',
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
            padding: '0.5rem 0.55rem',
            borderRadius: '9px',
            border: '1px solid #fda4af',
            background: '#ffffff',
            fontSize: '0.78rem',
          }}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.4rem' }}>
        <input
          type="text"
          placeholder="שם ספק / בעל מקצוע (אופציונלי)"
          value={supplier}
          onChange={(e) => setSupplier(e.target.value)}
          style={{
            width: '100%',
            minWidth: 0,
            boxSizing: 'border-box',
            padding: '0.48rem 0.6rem',
            borderRadius: '9px',
            border: '1px solid #fda4af',
            background: '#ffffff',
            fontSize: '0.78rem',
          }}
        />
        <select
          value={payerId}
          onChange={(e) => setPayerId(e.target.value)}
          style={{
            width: '100%',
            minWidth: 0,
            boxSizing: 'border-box',
            padding: '0.48rem 0.55rem',
            borderRadius: '9px',
            border: '1px solid #fda4af',
            background: '#ffffff',
            fontSize: '0.78rem',
            fontWeight: 700,
          }}
        >
          {activeMembers.map((m) => (
            <option key={m.userId} value={m.userId}>
              שולם ע״י: {m.name}
            </option>
          ))}
        </select>
      </div>

      {/* Partner Shares Respect Strip */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #fecdd3',
          borderRadius: '10px',
          padding: '0.5rem 0.65rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.35rem',
        }}
      >
        <div style={{ fontSize: '0.72rem', fontWeight: 900, color: '#334155' }}>
          ⚖️ חלוקת ההוצאה בין השותפים:
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
          <button
            type="button"
            onClick={() => setShareMode('card_shares')}
            style={{
              border: shareMode === 'card_shares' ? '1.5px solid #059669' : '1px solid #cbd5e1',
              background: shareMode === 'card_shares' ? '#ecfdf5' : '#f8fafc',
              color: shareMode === 'card_shares' ? '#065f46' : '#475569',
              borderRadius: '8px',
              padding: '0.38rem 0.45rem',
              fontSize: '0.71rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ⚖️ לפי אחוזי הכרטיסייה
          </button>
          <button
            type="button"
            onClick={() => setShareMode('payer_only')}
            style={{
              border: shareMode === 'payer_only' ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
              background: shareMode === 'payer_only' ? '#eff6ff' : '#f8fafc',
              color: shareMode === 'payer_only' ? '#1e40af' : '#475569',
              borderRadius: '8px',
              padding: '0.38rem 0.45rem',
              fontSize: '0.71rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            👤 100% על המשלם בלבד
          </button>
        </div>
        {shareMode === 'card_shares' && cardSharesPreview.length > 0 && (
          <div style={{ fontSize: '0.69rem', color: '#475569', fontWeight: 700 }}>
            יחולק אוטומטית:{' '}
            {cardSharesPreview.map((p) => `${p.name} (${p.sharePct}%)`).join(' • ')}
          </div>
        )}
      </div>

      {/* Receipt Attachment (Native Blob / WebP — Zero Base64) + Tax Toggle */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            background: '#ffffff',
            border: '1px dashed #fda4af',
            borderRadius: '9px',
            padding: '0.45rem 0.65rem',
            fontSize: '0.74rem',
            fontWeight: 800,
            color: '#881337',
            cursor: 'pointer',
          }}
        >
          <span>{receiptFile ? `📎 ${receiptFile.name}` : '📎 צרף חשבונית / קבלה (תמונה או PDF למס הכנסה)'}</span>
          <input
            type="file"
            accept="image/*,application/pdf,.pdf"
            onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
            style={{ display: 'none' }}
          />
          <span style={{ fontSize: '0.7rem', color: '#be123c' }}>{receiptFile ? 'החלף' : 'בחר קובץ'}</span>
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
          padding: '0.46rem 0.6rem',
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
          padding: '0.55rem',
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
