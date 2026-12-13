'use client';

import React, { useRef, useState } from 'react';
import { uploadImageToStorage } from '@/lib/firebase';
import { compressImage } from '@/utils/imageOptimizer';
import {
  logLeaseEndReminderToCalendar,
  updateContractLedger,
} from '@/services/contractLedgerService';
import type {
  ContractCounterpartyContact,
  ContractLedger,
  SecurityDepositType,
} from '@/types/contractLedger';

interface CounterpartyProfileCardProps {
  spaceId: string;
  ledger: ContractLedger;
  actorId?: string;
  actorName?: string;
  onInviteWhatsApp: () => void;
  onCopyInviteLink: () => void;
  copiedInvite: boolean;
  onUpdated: (msg: string) => void;
}

const CONTACT_ROLE_LABELS: Record<ContractCounterpartyContact['role'], string> = {
  tenant: '👤 שוכר/ת נוסף/ת',
  guarantor: '🛡️ ערב/ה',
  contact: '📇 איש קשר',
};

const DEPOSIT_TYPE_LABELS: Record<SecurityDepositType, string> = {
  security_check: '🧾 צ׳ק ביטחון',
  bank_guarantee: '🏦 ערבות בנקאית',
  cash_deposit: '💵 פיקדון מזומן',
  other: '📄 ביטחון אחר',
};

function toWaPhone(raw?: string): string {
  const clean = (raw || '').replace(/[^\d]/g, '');
  if (!clean) return '';
  return clean.startsWith('0') ? `972${clean.slice(1)}` : clean;
}

export const CounterpartyProfileCard: React.FC<CounterpartyProfileCardProps> = ({
  spaceId,
  ledger,
  actorId = 'me',
  actorName = 'בעל הנכס',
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
  const [contacts, setContacts] = useState<ContractCounterpartyContact[]>(
    () => (Array.isArray(ledger.counterpartyContacts) ? ledger.counterpartyContacts : [])
  );
  const [showAddContact, setShowAddContact] = useState(false);
  const [newRole, setNewRole] = useState<ContractCounterpartyContact['role']>('tenant');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newIdNum, setNewIdNum] = useState('');

  const [leaseStartDate, setLeaseStartDate] = useState(ledger.leaseStartDate || '');
  const [leaseEndDate, setLeaseEndDate] = useState(ledger.leaseEndDate || '');
  const [depositType, setDepositType] = useState<SecurityDepositType>(ledger.securityDepositType || 'security_check');
  const [depositAmount, setDepositAmount] = useState(
    ledger.securityDepositAmount ? String(ledger.securityDepositAmount) : ''
  );
  const [notes, setNotes] = useState(ledger.counterpartyNotes || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [loggingReminder, setLoggingReminder] = useState(false);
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
  const waPhone = toWaPhone(ledger.counterpartyPhone);
  const savedContacts = Array.isArray(ledger.counterpartyContacts) ? ledger.counterpartyContacts : [];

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

  const handleAddContactToDraft = () => {
    if (!newName.trim()) return;
    const added: ContractCounterpartyContact = {
      id: `cnt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      role: newRole,
      name: newName.trim(),
      ...(newPhone.trim() ? { phone: newPhone.trim() } : {}),
      ...(newIdNum.trim() ? { idNumber: newIdNum.trim() } : {}),
    };
    setContacts((prev) => [...prev, added]);
    setNewName('');
    setNewPhone('');
    setNewIdNum('');
    setShowAddContact(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const parsedDeposit = Number(depositAmount);
      await updateContractLedger(spaceId, ledger.id, {
        counterpartyName: name.trim(),
        counterpartyPhone: phone.trim(),
        counterpartyEmail: email.trim(),
        counterpartyIdNumber: idNumber.trim(),
        counterpartyContacts: contacts,
        leaseStartDate: leaseStartDate || '',
        leaseEndDate: leaseEndDate || '',
        securityDepositType: depositType,
        securityDepositAmount: parsedDeposit > 0 ? parsedDeposit : 0,
        counterpartyNotes: notes.trim(),
      });
      setExpanded(false);
      onUpdated(`✅ פרטי ה${roleLabel}, השוכרים הנוספים והביטחונות נשמרו!`);
    } finally {
      setSaving(false);
    }
  };

  const handleLogLeaseReminder = async () => {
    if (!leaseEndDate) return;
    setLoggingReminder(true);
    try {
      const remDate = await logLeaseEndReminderToCalendar({
        spaceId,
        ledger,
        leaseEndDate,
        actorId,
        actorName,
      });
      onUpdated(`🔔 נוספה תזכורת סיום חוזה ביומן לתאריך ${remDate.split('-').reverse().join('.')}!`);
    } finally {
      setLoggingReminder(false);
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

      {/* Sleek Counterparty Card: Avatar + Name + 1-Tap Contact + Dedicated Portal Invite Strip */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
          background: 'rgba(255,255,255,0.92)',
          border: '1px solid #e2e8f0',
          borderRadius: '14px',
          padding: '0.52rem 0.65rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
          }}
        >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              title="לחץ להוספת או החלפת תמונה"
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                border: '1.5px solid #cbd5e1',
                background: ledger.counterpartyPhotoUrl ? '#ffffff' : 'linear-gradient(135deg, #e0e7ff, #dbeafe)',
                color: '#3730a3',
                fontSize: '0.84rem',
                fontWeight: 900,
                padding: 0,
                overflow: 'hidden',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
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
            <span
              onClick={() => photoInputRef.current?.click()}
              style={{
                position: 'absolute',
                bottom: '-2px',
                left: '-2px',
                width: '17px',
                height: '17px',
                borderRadius: '50%',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.58rem',
                cursor: 'pointer',
                boxShadow: '0 1px 3px rgba(0,0,0,0.14)',
              }}
            >
              📷
            </span>
          </div>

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
              {savedContacts.length > 0 && (
                <span style={{ fontSize: '0.64rem', fontWeight: 800, color: '#3730a3', background: '#eef2ff', padding: '1px 6px', borderRadius: '999px' }}>
                  +{savedContacts.length} שוכרים/ערבים
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.69rem', color: '#64748b', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
              <span>{ledger.counterpartyJoinedAt ? '🟢 מחובר' : '⚪ טרם חובר'}</span>
              {ledger.counterpartyPhone && <span dir="ltr">• {ledger.counterpartyPhone}</span>}
              <span style={{ color: '#4f46e5', fontWeight: 800 }}>
                {expanded ? '▲ סגור' : '· ערוך ✎'}
              </span>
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

        {/* Slim Counterparty Invite Strip (shown prominently only when not yet connected, or inside expanded card) */}
        {(!ledger.counterpartyJoinedAt || expanded) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.38rem',
            paddingTop: '0.38rem',
            borderTop: '1px solid #f1f5f9',
          }}
        >
          <button
            type="button"
            onClick={onInviteWhatsApp}
            style={{
              flex: 1,
              border: 'none',
              borderRadius: '10px',
              padding: '0.36rem 0.6rem',
              background: ledger.counterpartyJoinedAt
                ? '#ecfdf5'
                : 'linear-gradient(135deg, #059669 0%, #0f766e 100%)',
              color: ledger.counterpartyJoinedAt ? '#065f46' : '#ffffff',
              fontSize: '0.73rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.3rem',
            }}
          >
            <span>📲</span>
            <span>
              {ledger.profile === 'rental'
                ? ledger.direction === 'income'
                  ? ledger.counterpartyJoinedAt
                    ? 'שלח שוב גישה לשוכר'
                    : 'הזמן שוכר לאפליקציה'
                  : 'שתף פורטל עם המשכיר'
                : `הזמן ${roleLabel} לפורטל`}
            </span>
          </button>
          <button
            type="button"
            onClick={onCopyInviteLink}
            style={{
              border: '1px solid #cbd5e1',
              borderRadius: '10px',
              padding: '0.36rem 0.6rem',
              background: '#f8fafc',
              color: '#334155',
              fontSize: '0.71rem',
              fontWeight: 800,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {copiedInvite ? '✓ הועתק' : '📋 קישור'}
          </button>
        </div>
        )}
      </div>

      {/* Expandable Full Counterparty / Multi-Tenant / Guarantors / Security Deposit Editor */}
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
            gap: '0.5rem',
            maxHeight: '55dvh',
            overflowY: 'auto',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a' }}>
              👤 כרטיס {roleLabel} ראשי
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
              placeholder="טלפון נייד (050-1234567)"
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

          {/* Multi-Tenant & Guarantors Section */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.55rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.74rem', fontWeight: 900, color: '#0f172a' }}>
                👥 שוכרים נוספים וערבים ({contacts.length})
              </span>
              <button
                type="button"
                onClick={() => setShowAddContact((v) => !v)}
                style={{
                  border: '1px solid #c7d2fe',
                  borderRadius: '8px',
                  padding: '2px 8px',
                  background: '#eef2ff',
                  color: '#3730a3',
                  fontSize: '0.7rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                {showAddContact ? '✕ סגור' : '➕ הוסף שוכר / ערב'}
              </button>
            </div>

            {contacts.map((c) => {
              const cClean = (c.phone || '').replace(/[^\d]/g, '');
              const cWa = toWaPhone(c.phone);
              return (
                <div
                  key={c.id}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '9px',
                    padding: '0.4rem 0.55rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a' }}>
                      {CONTACT_ROLE_LABELS[c.role]}: {c.name}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
                      {c.phone ? c.phone : 'ללא טלפון'}
                      {c.idNumber ? ` • ת״ז ${c.idNumber}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
                    {cClean && (
                      <a href={`tel:${cClean}`} style={{ textDecoration: 'none', fontSize: '0.82rem', padding: '2px 5px', borderRadius: '6px', background: '#eff6ff' }}>
                        📞
                      </a>
                    )}
                    {cWa && (
                      <a href={`https://wa.me/${cWa}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none', fontSize: '0.82rem', padding: '2px 5px', borderRadius: '6px', background: '#dcfce7' }}>
                        💬
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setContacts((prev) => prev.filter((item) => item.id !== c.id))}
                      style={{ border: 'none', background: 'transparent', color: '#dc2626', fontSize: '0.74rem', fontWeight: 900, cursor: 'pointer' }}
                      title="הסר"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}

            {showAddContact && (
              <div style={{ background: '#ffffff', border: '1px dashed #93c5fd', borderRadius: '9px', padding: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.35rem' }}>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as ContractCounterpartyContact['role'])}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '0.4rem', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.75rem', background: '#fff' }}
                  >
                    <option value="tenant">👤 שוכר/ת נוסף/ת</option>
                    <option value="guarantor">🛡️ ערב/ה לחוזה</option>
                    <option value="contact">📇 איש קשר נוסף</option>
                  </select>
                  <input
                    type="text"
                    placeholder="שם מלא"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '0.4rem 0.5rem', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.75rem' }}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.35rem' }}>
                  <input
                    type="tel"
                    placeholder="טלפון"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '0.4rem 0.5rem', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.75rem' }}
                  />
                  <input
                    type="text"
                    placeholder="ת״ז (אופציונלי)"
                    value={newIdNum}
                    onChange={(e) => setNewIdNum(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '0.4rem 0.5rem', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.75rem' }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddContactToDraft}
                  style={{ border: 'none', borderRadius: '7px', padding: '0.4rem', background: '#4f46e5', color: '#ffffff', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  ✓ הוסף לרשימה
                </button>
              </div>
            )}
          </div>

          {/* Lease Dates + 60-Day Calendar Reminder + Security Deposit */}
          {ledger.profile === 'rental' && (
            <>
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

              {leaseEndDate && (
                <button
                  type="button"
                  disabled={loggingReminder || Boolean(ledger.leaseEndReminderLogged)}
                  onClick={() => void handleLogLeaseReminder()}
                  style={{
                    border: ledger.leaseEndReminderLogged ? '1px solid #a7f3d0' : '1px solid #fcd34d',
                    background: ledger.leaseEndReminderLogged ? '#ecfdf5' : '#fffbeb',
                    color: ledger.leaseEndReminderLogged ? '#065f46' : '#92400e',
                    borderRadius: '8px',
                    padding: '0.38rem 0.6rem',
                    fontSize: '0.71rem',
                    fontWeight: 800,
                    cursor: ledger.leaseEndReminderLogged ? 'default' : 'pointer',
                  }}
                >
                  {ledger.leaseEndReminderLogged
                    ? '✓ תזכורת סיום חוזה (60 יום לפני) קיימת ביומן'
                    : loggingReminder
                      ? '⏳ מוסיף ליומן...'
                      : '🔔 הוסף תזכורת ליומן 60 יום לפני סיום החוזה'}
                </button>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.4rem' }}>
                <select
                  value={depositType}
                  onChange={(e) => setDepositType(e.target.value as SecurityDepositType)}
                  style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.42rem 0.5rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.76rem', background: '#fff' }}
                >
                  {(Object.keys(DEPOSIT_TYPE_LABELS) as SecurityDepositType[]).map((k) => (
                    <option key={k} value={k}>
                      {DEPOSIT_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  placeholder="סכום ביטחון / פיקדון (₪)"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.42rem 0.55rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.76rem' }}
                />
              </div>
            </>
          )}

          <input
            type="text"
            placeholder="הערות כלליות (מפתחות, חניה, מחסן, תנאי אופציה)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
          />

          {/* Quick Invite Actions */}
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
