'use client';

import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { uploadBlobToStorage } from '@/lib/firebase';
import {
  INCOME_CATEGORY_META,
  INCOME_PAYMENT_METHOD_META,
  type IncomeCategory,
  type IncomePaymentMethod,
  type IncomeRecord,
  type IncomeStatus,
} from '@/types/income';

export interface IncomeMemberOption {
  id: string;
  name: string;
}

interface IncomeFormModalProps {
  spaceId: string;
  currentUserId: string;
  currentUserName: string;
  members: IncomeMemberOption[];
  editingItem: IncomeRecord | null;
  onSave: (
    payload: Omit<IncomeRecord, 'id' | 'spaceId' | 'createdAt'>,
    editingId?: string
  ) => Promise<void>;
  onClose: () => void;
}

const todayYMD = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const IncomeFormModal: React.FC<IncomeFormModalProps> = ({
  spaceId,
  currentUserId,
  currentUserName,
  members,
  editingItem,
  onSave,
  onClose,
}) => {
  const [amount, setAmount] = useState(editingItem ? String(editingItem.amount) : '');
  const [source, setSource] = useState(editingItem?.source || '');
  const [date, setDate] = useState(editingItem?.date || todayYMD());
  const [category, setCategory] = useState<IncomeCategory>(editingItem?.category || 'salary');
  const [paymentMethod, setPaymentMethod] = useState<IncomePaymentMethod>(
    editingItem?.paymentMethod || 'bank_transfer'
  );
  const [status, setStatus] = useState<IncomeStatus>(editingItem?.status || 'received');
  const [receivedById, setReceivedById] = useState(
    editingItem?.receivedById || currentUserId || 'shared_account'
  );
  const [isRecurring, setIsRecurring] = useState(Boolean(editingItem?.isRecurring));
  const [notes, setNotes] = useState(editingItem?.notes || '');
  const [attachmentUrl, setAttachmentUrl] = useState(editingItem?.attachmentUrl || '');
  const [attachmentName, setAttachmentName] = useState(editingItem?.attachmentName || '');
  const [attachmentType, setAttachmentType] = useState(editingItem?.attachmentType || '');
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const receiverOptions: IncomeMemberOption[] = React.useMemo(() => {
    const opts: IncomeMemberOption[] = [];
    const seen = new Set<string>();
    if (currentUserId) {
      seen.add(currentUserId);
      opts.push({ id: currentUserId, name: `${currentUserName || 'אני'} (אני)` });
    }
    members.forEach((m) => {
      if (m.id && !seen.has(m.id)) {
        seen.add(m.id);
        opts.push({ id: m.id, name: m.name });
      }
    });
    opts.push({ id: 'shared_account', name: '🏦 חשבון משותף' });
    return opts;
  }, [currentUserId, currentUserName, members]);

  // Native Binary Blob Upload (Zero Base64 — Rule 21!)
  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setUploadPercent(0);
    try {
      const safeName = file.name.replace(/[^\w.\-\u0590-\u05FF]/g, '_');
      const path = `incomes/${spaceId}/${Date.now()}_${safeName}`;
      const url = await uploadBlobToStorage(
        file,
        path,
        (pct) => setUploadPercent(pct),
        file.name
      );
      setAttachmentUrl(url);
      setAttachmentName(file.name);
      setAttachmentType(file.type || 'application/octet-stream');
    } catch (err) {
      console.error('[IncomeFormModal] attachment upload failed:', err);
      setErrorMsg('העלאת האסמכתא נכשלה — אנא נסה שוב.');
    } finally {
      setUploadPercent(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);
    if (!numericAmount || numericAmount <= 0) {
      setErrorMsg('נא להזין סכום תקין גדול מ־0.');
      return;
    }
    if (!source.trim()) {
      setErrorMsg('נא להזין מקור הכנסה / משלם.');
      return;
    }
    if (uploadPercent !== null) return;

    setSaving(true);
    setErrorMsg('');
    try {
      const matchedReceiver = receiverOptions.find((o) => o.id === receivedById);
      const dayOfMonth = parseInt((date || '').split('-')[2] || '1', 10) || 1;
      await onSave(
        {
          amount: numericAmount,
          source: source.trim(),
          date,
          category,
          paymentMethod,
          status,
          receivedById,
          receivedByName:
            receivedById === 'shared_account'
              ? 'חשבון משותף'
              : (matchedReceiver?.name || currentUserName || 'אני').replace(' (אני)', ''),
          isRecurring: isRecurring || undefined,
          recurringDayOfMonth: isRecurring ? Math.min(Math.max(dayOfMonth, 1), 28) : undefined,
          notes: notes.trim() || undefined,
          attachmentUrl: attachmentUrl || undefined,
          attachmentName: attachmentName || undefined,
          attachmentType: attachmentType || undefined,
          visibility: editingItem?.visibility || 'open_all',
          createdBy: editingItem?.createdBy || currentUserId,
          createdByName: editingItem?.createdByName || currentUserName || 'משתמש',
        },
        editingItem?.id
      );
      onClose();
    } catch (err) {
      console.error('[IncomeFormModal] save error:', err);
      setErrorMsg('שגיאה בשמירת ההכנסה — אנא נסה שוב.');
    } finally {
      setSaving(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999990,
        background: 'rgba(15, 23, 42, 0.56)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '580px',
          maxHeight: '92dvh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: '24px 24px 0 0',
          padding: '1rem 1.1rem 1.6rem',
          boxShadow: '0 -12px 44px rgba(15,23,42,0.28)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: '#065f46' }}>
            {editingItem ? '✏️ עריכת הכנסה' : '💵 הוספת הכנסה חדשה'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור"
            style={{
              border: 'none',
              background: '#f1f5f9',
              color: '#0f172a',
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.82rem' }}>
          {/* 1. Status Toggle (Received vs Expected) */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', background: '#f1f5f9', padding: '0.25rem', borderRadius: '12px' }}>
            <button
              type="button"
              onClick={() => setStatus('received')}
              style={{
                padding: '0.52rem',
                borderRadius: '10px',
                border: 'none',
                background: status === 'received' ? '#059669' : 'transparent',
                color: status === 'received' ? '#ffffff' : '#475569',
                fontWeight: 900,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              ✅ התקבל בפועל
            </button>
            <button
              type="button"
              onClick={() => setStatus('expected')}
              style={{
                padding: '0.52rem',
                borderRadius: '10px',
                border: 'none',
                background: status === 'expected' ? '#d97706' : 'transparent',
                color: status === 'expected' ? '#ffffff' : '#475569',
                fontWeight: 900,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              ⏳ צפוי להיכנס
            </button>
          </div>

          {/* 2. Amount + Date */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: '0.55rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
              <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155' }}>סכום (₪) *</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                style={{
                  padding: '0.68rem 0.78rem',
                  borderRadius: '12px',
                  border: '1.5px solid #059669',
                  fontSize: '1.2rem',
                  fontWeight: 900,
                  color: '#065f46',
                  background: '#f0fdf4',
                }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
              <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155' }}>תאריך</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                style={{
                  padding: '0.68rem 0.65rem',
                  borderRadius: '12px',
                  border: '1.5px solid #cbd5e1',
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  background: '#f8fafc',
                  color: '#0f172a',
                }}
              />
            </div>
          </div>

          {/* 3. Source / Payer */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
            <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155' }}>
              מקור ההכנסה / משלם *
            </label>
            <input
              type="text"
              required
              placeholder="למשל: משכורת, שכירות דירה, לקוח דניאל, החזר מס..."
              value={source}
              onChange={(e) => setSource(e.target.value)}
              style={{
                padding: '0.65rem 0.78rem',
                borderRadius: '12px',
                border: '1.5px solid #cbd5e1',
                fontSize: '0.9rem',
                background: '#f8fafc',
                color: '#0f172a',
              }}
            />
          </div>

          {/* 4. Category Chips */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
            <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155' }}>קטגוריה</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
              {(Object.keys(INCOME_CATEGORY_META) as IncomeCategory[]).map((catKey) => {
                const m = INCOME_CATEGORY_META[catKey];
                const active = category === catKey;
                return (
                  <button
                    key={catKey}
                    type="button"
                    onClick={() => setCategory(catKey)}
                    style={{
                      padding: '0.34rem 0.62rem',
                      borderRadius: '999px',
                      border: active ? `1.5px solid ${m.color}` : '1px solid #cbd5e1',
                      background: active ? m.bg : '#ffffff',
                      color: active ? m.color : '#475569',
                      fontSize: '0.75rem',
                      fontWeight: active ? 900 : 700,
                      cursor: 'pointer',
                    }}
                  >
                    {m.icon} {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Payment Method + Receiver */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
              <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155' }}>אמצעי קבלה</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as IncomePaymentMethod)}
                style={{
                  padding: '0.58rem 0.65rem',
                  borderRadius: '11px',
                  border: '1.5px solid #cbd5e1',
                  background: '#f8fafc',
                  fontSize: '0.84rem',
                  fontWeight: 700,
                }}
              >
                {(Object.keys(INCOME_PAYMENT_METHOD_META) as IncomePaymentMethod[]).map((pmKey) => {
                  const pm = INCOME_PAYMENT_METHOD_META[pmKey];
                  return (
                    <option key={pmKey} value={pmKey}>
                      {pm.icon} {pm.label}
                    </option>
                  );
                })}
              </select>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
              <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155' }}>לאן / מי קיבל?</label>
              <select
                value={receivedById}
                onChange={(e) => setReceivedById(e.target.value)}
                style={{
                  padding: '0.58rem 0.65rem',
                  borderRadius: '11px',
                  border: '1.5px solid #cbd5e1',
                  background: '#f8fafc',
                  fontSize: '0.84rem',
                  fontWeight: 700,
                }}
              >
                {receiverOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 6. Recurring Toggle + Optional Notes + Attachment */}
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              fontSize: '0.8rem',
              fontWeight: 800,
              color: '#334155',
              cursor: 'pointer',
              padding: '0.42rem 0.65rem',
              borderRadius: '10px',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
            }}
          >
            <input
              type="checkbox"
              checked={isRecurring}
              onChange={(e) => setIsRecurring(e.target.checked)}
              style={{ accentColor: '#059669', width: '16px', height: '16px' }}
            />
            <span>🔁 סמן כהכנסה חודשית קבועה</span>
          </label>

          <input
            type="text"
            placeholder="הערה נוספת (אופציונלי)..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            style={{
              padding: '0.58rem 0.72rem',
              borderRadius: '11px',
              border: '1px solid #cbd5e1',
              fontSize: '0.84rem',
              background: '#ffffff',
            }}
          />

          {/* Native Binary Blob Attachment Upload */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              onChange={handleFilePick}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadPercent !== null}
              style={{
                padding: '0.45rem 0.78rem',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                color: '#334155',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: uploadPercent !== null ? 'wait' : 'pointer',
              }}
            >
              {uploadPercent !== null ? `☁️ מעלה אסמכתא... ${uploadPercent}%` : '📎 צרף קבלה / אסמכתא'}
            </button>
            {attachmentUrl && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  color: '#047857',
                  background: '#ecfdf5',
                  padding: '0.3rem 0.6rem',
                  borderRadius: '8px',
                  border: '1px solid #a7f3d0',
                }}
              >
                <span>✅ {attachmentName || 'אסמכתא צורפה'}</span>
                <button
                  type="button"
                  onClick={() => {
                    setAttachmentUrl('');
                    setAttachmentName('');
                    setAttachmentType('');
                  }}
                  style={{ border: 'none', background: 'none', color: '#dc2626', fontWeight: 900, cursor: 'pointer' }}
                >
                  ✕
                </button>
              </span>
            )}
          </div>

          {errorMsg && (
            <div style={{ padding: '0.5rem 0.7rem', borderRadius: '10px', background: '#fef2f2', color: '#dc2626', fontSize: '0.78rem', fontWeight: 800 }}>
              ⚠️ {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || uploadPercent !== null}
            style={{
              padding: '0.76rem',
              borderRadius: '14px',
              border: 'none',
              background: 'linear-gradient(135deg, #059669, #047857)',
              color: '#ffffff',
              fontSize: '0.94rem',
              fontWeight: 900,
              cursor: saving ? 'wait' : 'pointer',
              boxShadow: '0 6px 18px rgba(5, 150, 105, 0.28)',
            }}
          >
            {saving ? '⏳ שומר...' : editingItem ? '💾 שמור שינויים' : '✅ שמור הכנסה'}
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
};
