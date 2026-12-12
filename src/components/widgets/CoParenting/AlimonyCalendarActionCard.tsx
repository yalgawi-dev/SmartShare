'use client';

import React, { useRef, useState } from 'react';
import { uploadBlobToStorage } from '@/lib/firebase';
import type { AlimonyPaymentRecord, SmartCalendarConfig } from '@/types/calendar';

interface AlimonyCalendarActionCardProps {
  spaceId?: string;
  dateYmd: string;
  config: SmartCalendarConfig;
  currentUserId?: string;
  currentUserName?: string;
  onUpdateAlimonyRecord: (ym: string, record: AlimonyPaymentRecord | null, eventType: 'paid' | 'confirmed' | 'unpaid') => Promise<void>;
}

/**
 * Interactive Alimony Card rendered directly inside the Calendar Day Drawer on the monthly due day (e.g. 10th).
 * Supports 1-tap "שילמתי" + Native Binary Blob receipt/screenshot upload (Zero Base64, Rule 21) +
 * editable actual amount + 1-tap "אישרתי קבלה" by the receiving parent + automatic Push notifications!
 */
export const AlimonyCalendarActionCard: React.FC<AlimonyCalendarActionCardProps> = ({
  spaceId,
  dateYmd,
  config,
  currentUserId,
  currentUserName,
  onUpdateAlimonyRecord,
}) => {
  const alimony = config.alimony;
  const fileRef = useRef<HTMLInputElement>(null);
  const ym = dateYmd.slice(0, 7); // YYYY-MM
  const record = alimony?.paidMonths?.[ym];

  const [amountText, setAmountText] = useState(
    String(record?.amount ?? alimony?.monthlyAmount ?? '')
  );
  const [noteText, setNoteText] = useState(record?.note || '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingReceiptUrl, setPendingReceiptUrl] = useState<string>(record?.receiptUrl || '');

  if (!alimony?.enabled) return null;

  const pA = config.parents.parent_a;
  const pB = config.parents.parent_b;
  const payerName = alimony.payingParent === 'parent_a' ? (pA.name || 'הורה א׳') : (pB.name || 'הורה ב׳');
  const receiverName = alimony.payingParent === 'parent_a' ? (pB.name || 'הורה ב׳') : (pA.name || 'הורה א׳');

  const isPaid = Boolean(record?.paidAt);
  const isConfirmed = Boolean(record?.confirmedAt);

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `spaces/${spaceId || 'personal'}/alimony/${ym}_${Date.now()}.${ext}`;
      const url = await uploadBlobToStorage(file, path);
      setPendingReceiptUrl(url);
      // If already marked paid, persist the receipt immediately!
      if (record) {
        await onUpdateAlimonyRecord(
          ym,
          { ...record, receiptUrl: url },
          'paid'
        );
      }
    } finally {
      setUploading(false);
    }
  };

  const handleMarkPaid = async () => {
    setSaving(true);
    try {
      const parsedAmount = amountText.trim() === '' ? alimony.monthlyAmount : Math.max(0, parseInt(amountText, 10) || 0);
      await onUpdateAlimonyRecord(
        ym,
        {
          paidAt: new Date().toISOString(),
          amount: parsedAmount,
          markedBy: currentUserId || 'me',
          markedByName: currentUserName || payerName,
          ...(pendingReceiptUrl ? { receiptUrl: pendingReceiptUrl } : {}),
          ...(noteText.trim() ? { note: noteText.trim() } : {}),
        },
        'paid'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReceived = async () => {
    if (!record) return;
    setSaving(true);
    try {
      await onUpdateAlimonyRecord(
        ym,
        {
          ...record,
          confirmedAt: new Date().toISOString(),
          confirmedBy: currentUserId || 'me',
          confirmedByName: currentUserName || receiverName,
        },
        'confirmed'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleUndoPaid = async () => {
    setSaving(true);
    try {
      await onUpdateAlimonyRecord(ym, null, 'unpaid');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      dir="rtl"
      style={{
        background: isConfirmed ? '#f0fdf4' : isPaid ? '#eff6ff' : '#fffbeb',
        border: isConfirmed ? '1.5px solid #86efac' : isPaid ? '1.5px solid #93c5fd' : '1.5px solid #fcd34d',
        borderRadius: '16px',
        padding: '0.85rem 0.95rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.55rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
        <div style={{ fontWeight: 900, fontSize: '0.9rem', color: '#0f172a' }}>
          💳 תשלום מזונות חודשי ({alimony.dueDayOfMonth} לחודש)
        </div>
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 800,
            padding: '0.18rem 0.55rem',
            borderRadius: '999px',
            background: isConfirmed ? '#16a34a' : isPaid ? '#2563eb' : '#d97706',
            color: '#ffffff',
            whiteSpace: 'nowrap',
          }}
        >
          {isConfirmed ? '✅ שולם ואושר' : isPaid ? '⏳ ממתין לאישור קבלה' : 'ממתין לתשלום'}
        </span>
      </div>

      <div style={{ fontSize: '0.8rem', color: '#475569' }}>
        משלם: <strong>{payerName}</strong> → מקבל/ת: <strong>{receiverName}</strong>
        {alimony.monthlyAmount ? ` • סכום קבוע: ₪${alimony.monthlyAmount.toLocaleString('he-IL')}` : ''}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*,application/pdf"
        onChange={handleReceiptUpload}
        style={{ display: 'none' }}
      />

      {!isPaid ? (
        <>
          <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="סכום ששולם ₪"
              style={{
                width: '120px',
                padding: '0.48rem 0.65rem',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                fontSize: '0.84rem',
                fontWeight: 700,
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              style={{
                flex: 1,
                padding: '0.48rem 0.65rem',
                borderRadius: '10px',
                border: '1px dashed #94a3b8',
                background: pendingReceiptUrl ? '#dcfce7' : '#ffffff',
                color: pendingReceiptUrl ? '#15803d' : '#334155',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {uploading ? '⏳ מעלה אסמכתא...' : pendingReceiptUrl ? '📎 אסמכתא צורפה ✓' : '📎 צרף צילום/אסמכתא'}
            </button>
          </div>
          <input
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="הערה (למשל: העברה בנקאית / הצמדה למדד...)"
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '0.48rem 0.65rem',
              borderRadius: '10px',
              border: '1px solid #e2e8f0',
              background: '#ffffff',
              fontSize: '0.8rem',
            }}
          />
          <button
            type="button"
            disabled={saving || uploading}
            onClick={handleMarkPaid}
            style={{
              width: '100%',
              padding: '0.68rem',
              borderRadius: '11px',
              border: 'none',
              background: '#16a34a',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: '0.86rem',
              cursor: 'pointer',
            }}
          >
            {saving ? 'שומר ושולח התראה...' : '✅ סימנתי ששילמתי מזונות (ישלח Push)'}
          </button>
        </>
      ) : (
        <>
          <div style={{ fontSize: '0.78rem', color: '#334155', background: '#ffffff', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
            <div>
              ✅ דווח כשולם: <strong>₪{(record?.amount ?? alimony.monthlyAmount ?? 0).toLocaleString('he-IL')}</strong> •{' '}
              {new Date(record!.paidAt).toLocaleDateString('he-IL')}
            </div>
            {record?.note && <div style={{ marginTop: '2px', color: '#475569' }}>📝 {record.note}</div>}
            {isConfirmed && (
              <div style={{ marginTop: '2px', color: '#15803d', fontWeight: 700 }}>
                🤝 אושרה קבלה ע״י {record?.confirmedByName || receiverName} ({new Date(record!.confirmedAt!).toLocaleDateString('he-IL')})
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            {(record?.receiptUrl || pendingReceiptUrl) ? (
              <a
                href={record?.receiptUrl || pendingReceiptUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  flex: 1,
                  textAlign: 'center',
                  padding: '0.52rem 0.65rem',
                  borderRadius: '10px',
                  border: '1px solid #bfdbfe',
                  background: '#ffffff',
                  color: '#1d4ed8',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  textDecoration: 'none',
                }}
              >
                👁️ צפה באסמכתא
              </a>
            ) : (
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                style={{
                  flex: 1,
                  padding: '0.52rem 0.65rem',
                  borderRadius: '10px',
                  border: '1px dashed #94a3b8',
                  background: '#ffffff',
                  color: '#334155',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                {uploading ? '⏳ מעלה...' : '📎 הוסף אסמכתא'}
              </button>
            )}

            {!isConfirmed && (
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmReceived}
                style={{
                  flex: 1.2,
                  padding: '0.52rem 0.65rem',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#16a34a',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                ✅ אישרתי קבלת תשלום
              </button>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={handleUndoPaid}
              style={{
                padding: '0.52rem 0.65rem',
                borderRadius: '10px',
                border: '1px solid #fecaca',
                background: '#ffffff',
                color: '#dc2626',
                fontWeight: 700,
                fontSize: '0.75rem',
                cursor: 'pointer',
              }}
            >
              ↩️ בטל סימון
            </button>
          </div>
        </>
      )}
    </div>
  );
};
