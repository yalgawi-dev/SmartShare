'use client';

import React, { useRef, useState } from 'react';
import { uploadImageToStorage } from '@/lib/firebase';
import { compressImage } from '@/utils/imageOptimizer';
import { updateContractLedger } from '@/services/contractLedgerService';
import type { ContractLedger } from '@/types/contractLedger';

interface CounterpartyProfileCardProps {
  spaceId: string;
  ledger: ContractLedger;
  onInviteWhatsApp: () => void;
  onCopyInviteLink: () => void;
  copiedInvite: boolean;
  onUpdated: (msg: string) => void;
}

export const CounterpartyProfileCard: React.FC<CounterpartyProfileCardProps> = ({
  spaceId,
  ledger,
  onInviteWhatsApp,
  onCopyInviteLink,
  copiedInvite,
  onUpdated,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [name, setName] = useState(ledger.counterpartyName || '');
  const [phone, setPhone] = useState(ledger.counterpartyPhone || '');
  const [email, setEmail] = useState(ledger.counterpartyEmail || '');
  const [idNumber, setIdNumber] = useState(ledger.counterpartyIdNumber || '');
  const [secondaryContact, setSecondaryContact] = useState(ledger.counterpartySecondaryContact || '');
  const [leaseStartDate, setLeaseStartDate] = useState(ledger.leaseStartDate || '');
  const [leaseEndDate, setLeaseEndDate] = useState(ledger.leaseEndDate || '');
  const [notes, setNotes] = useState(ledger.counterpartyNotes || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const roleLabel =
    ledger.profile === 'rental'
      ? ledger.direction === 'income'
        ? 'שוכר/ת'
        : 'משכיר/ה'
      : ledger.profile === 'client'
        ? 'לקוח'
        : 'ספק / קבלן';

  const cleanPhone = (ledger.counterpartyPhone || '').replace(/[^\d]/g, '');
  const waPhone = cleanPhone.startsWith('0') ? `972${cleanPhone.slice(1)}` : cleanPhone;

  const initials = (ledger.counterpartyName || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const webp = await compressImage(file, 480, 480, 0.82);
      const url = await uploadImageToStorage(
        webp,
        `vault/${spaceId}/contracts/${ledger.id}/avatar_${Date.now()}.webp`
      );
      await updateContractLedger(spaceId, ledger.id, { counterpartyPhotoUrl: url });
      onUpdated('📸 התמונה עודכנה בהצלחה!');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await updateContractLedger(spaceId, ledger.id, {
        counterpartyName: name.trim(),
        counterpartyPhone: phone.trim(),
        counterpartyEmail: email.trim(),
        counterpartyIdNumber: idNumber.trim(),
        counterpartySecondaryContact: secondaryContact.trim(),
        leaseStartDate: leaseStartDate || '',
        leaseEndDate: leaseEndDate || '',
        counterpartyNotes: notes.trim(),
      });
      setExpanded(false);
      onUpdated(`✅ פרטי ה${roleLabel} נשמרו בהצלחה!`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          void handlePhotoUpload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Sleek Counterparty Row: Avatar + Name + 1-Tap Contact Icons */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          background: 'rgba(255,255,255,0.85)',
          border: '1px solid #e2e8f0',
          borderRadius: '13px',
          padding: '0.45rem 0.6rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            title="העלה או החלף תמונה"
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '50%',
              border: '1.5px solid #cbd5e1',
              background: ledger.counterpartyPhotoUrl ? '#ffffff' : 'linear-gradient(135deg, #e0e7ff, #dbeafe)',
              color: '#3730a3',
              fontSize: '0.8rem',
              fontWeight: 900,
              padding: 0,
              overflow: 'hidden',
              cursor: 'pointer',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
            }}
          >
            {uploadingPhoto ? (
              '⏳'
            ) : ledger.counterpartyPhotoUrl ? (
              <img
                src={ledger.counterpartyPhotoUrl}
                alt={ledger.counterpartyName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              initials
            )}
          </button>

          <div
            onClick={() => setExpanded((v) => !v)}
            style={{ cursor: 'pointer', minWidth: 0, flex: 1 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {ledger.counterpartyName}
              </span>
              <span style={{ fontSize: '0.66rem', fontWeight: 800, color: '#64748b', background: '#f1f5f9', padding: '1px 6px', borderRadius: '999px' }}>
                {roleLabel}
              </span>
            </div>
            <div style={{ fontSize: '0.69rem', color: '#475569', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
              <span>{ledger.counterpartyJoinedAt ? '🟢 מחובר/ת' : '⚪ טרם חובר/ה'}</span>
              {ledger.counterpartyPhone && <span dir="ltr">• {ledger.counterpartyPhone}</span>}
              <span style={{ color: '#4f46e5', fontWeight: 800 }}>{expanded ? '▲ הסתר פרטים' : '✏️ כרטיס פרטים'}</span>
            </div>
          </div>
        </div>

        {/* 1-Tap Contact Action Circles right next to name */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
          {cleanPhone ? (
            <a
              href={`tel:${cleanPhone}`}
              title={`התקשר ל-${ledger.counterpartyName}`}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textDecoration: 'none',
                fontSize: '0.88rem',
              }}
            >
              📞
            </a>
          ) : (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              title="הוסף טלפון ליצירת קשר מהירה"
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: '#f8fafc',
                border: '1px dashed #cbd5e1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.82rem',
                cursor: 'pointer',
                opacity: 0.75,
              }}
            >
              📞
            </button>
          )}
          <a
            href={waPhone ? `https://wa.me/${waPhone}` : 'https://wa.me/'}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (!waPhone) {
                e.preventDefault();
                onInviteWhatsApp();
              }
            }}
            title={`שלח הודעת וואטסאפ ל-${ledger.counterpartyName}`}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              background: '#dcfce7',
              border: '1px solid #86efac',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              textDecoration: 'none',
              fontSize: '0.88rem',
            }}
          >
            💬
          </a>
          {ledger.counterpartyEmail && (
            <a
              href={`mailto:${ledger.counterpartyEmail}`}
              title={`שלח מייל ל-${ledger.counterpartyName}`}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: '#eef2ff',
                border: '1px solid #c7d2fe',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textDecoration: 'none',
                fontSize: '0.85rem',
              }}
            >
              ✉️
            </a>
          )}
        </div>
      </div>

      {/* Expandable Full Counterparty / Tenant Profile Editor */}
      {expanded && (
        <form
          onSubmit={handleSaveProfile}
          style={{
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '13px',
            padding: '0.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.77rem', fontWeight: 900, color: '#0f172a' }}>
              👤 כרטיס פרטי {roleLabel}
            </span>
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              style={{
                border: '1px solid #c7d2fe',
                background: '#eef2ff',
                color: '#3730a3',
                borderRadius: '8px',
                padding: '3px 8px',
                fontSize: '0.7rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              📸 {ledger.counterpartyPhotoUrl ? 'החלף תמונה' : 'הוסף תמונה'}
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.4rem' }}>
            <input
              type="text"
              required
              placeholder="שם מלא"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
            />
            <input
              type="tel"
              placeholder="טלפון נייד (למשל 050-1234567)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.4rem' }}>
            <input
              type="email"
              placeholder="אימייל (אופציונלי)"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
            />
            <input
              type="text"
              placeholder="ת״ז / ח.פ. (אופציונלי)"
              value={idNumber}
              onChange={(e) => setIdNumber(e.target.value)}
              style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
            />
          </div>

          <input
            type="text"
            placeholder={ledger.profile === 'rental' ? 'שוכר נוסף / ערב (שם וטלפון)' : 'איש קשר נוסף (שם וטלפון)'}
            value={secondaryContact}
            onChange={(e) => setSecondaryContact(e.target.value)}
            style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
          />

          {ledger.profile === 'rental' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.4rem' }}>
              <label style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                תאריך כניסה
                <input
                  type="date"
                  value={leaseStartDate}
                  onChange={(e) => setLeaseStartDate(e.target.value)}
                  style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.4rem 0.5rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.76rem' }}
                />
              </label>
              <label style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                סיום חוזה
                <input
                  type="date"
                  value={leaseEndDate}
                  onChange={(e) => setLeaseEndDate(e.target.value)}
                  style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.4rem 0.5rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.76rem' }}
                />
              </label>
            </div>
          )}

          <input
            type="text"
            placeholder="הערות כלליות (למשל: פיקדון, ערבות בנקאית, מפתחות)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
          />

          {/* Quick Invite Actions inside Profile Card too */}
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', paddingTop: '0.2rem', borderTop: '1px dashed #e2e8f0' }}>
            <button
              type="button"
              onClick={onInviteWhatsApp}
              style={{ flex: 1, border: 'none', borderRadius: '8px', padding: '0.42rem 0.6rem', background: '#16a34a', color: '#ffffff', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
            >
              🔗 שלח קישור כרטיסייה בוואטסאפ
            </button>
            <button
              type="button"
              onClick={onCopyInviteLink}
              style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.42rem 0.65rem', background: '#f8fafc', color: '#334155', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
            >
              {copiedInvite ? '✓ הועתק!' : '📋 העתק קישור'}
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem', marginTop: '0.15rem' }}>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.38rem 0.75rem', background: '#ffffff', color: '#475569', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
            >
              ביטול
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{ border: 'none', borderRadius: '8px', padding: '0.38rem 0.9rem', background: '#0f172a', color: '#ffffff', fontSize: '0.74rem', fontWeight: 900, cursor: saving ? 'wait' : 'pointer' }}
            >
              {saving ? '⏳ שומר...' : '💾 שמור פרטים'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
