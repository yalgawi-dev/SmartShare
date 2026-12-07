'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  createContractLedger,
  generatePeriodicMilestones,
} from '@/services/contractLedgerService';
import type {
  ContractLedger,
  ContractLedgerDirection,
  ContractLedgerProfile,
} from '@/types/contractLedger';
import {
  buildEqualSharesMap,
  ContractPartnerSharesEditor,
  extractSpaceShareMembers,
} from './ContractPartnerSharesEditor';

interface CreateContractLedgerModalProps {
  spaceId: string;
  space?: any;
  currentUser?: any;
  userId: string;
  defaultProfile?: ContractLedgerProfile;
  defaultDirection?: ContractLedgerDirection;
  onCreated: (ledger: ContractLedger) => void;
  onClose: () => void;
}

export const CreateContractLedgerModal: React.FC<CreateContractLedgerModalProps> = ({
  spaceId,
  space,
  currentUser,
  userId,
  defaultProfile,
  defaultDirection,
  onCreated,
  onClose,
}) => {
  const isRentalSpace = space?.templateId === 'rental';
  const resolvedDefaultProfile: ContractLedgerProfile = defaultProfile || (isRentalSpace ? 'rental' : 'vendor');
  const resolvedDefaultDirection: ContractLedgerDirection =
    defaultDirection ||
    (isRentalSpace
      ? space?.settings?.rentalRole === 'tenant'
        ? 'expense'
        : 'income'
      : resolvedDefaultProfile === 'client'
        ? 'income'
        : 'expense');

  const [profile, setProfile] = useState<ContractLedgerProfile>(resolvedDefaultProfile);
  const [direction, setDirection] = useState<ContractLedgerDirection>(resolvedDefaultDirection);
  const [formError, setFormError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [counterpartyName, setCounterpartyName] = useState('');
  const [counterpartyPhone, setCounterpartyPhone] = useState('');
  const [contractAmount, setContractAmount] = useState('');
  const [syncToMainFinance, setSyncToMainFinance] = useState(true);
  const [useCustomShares, setUseCustomShares] = useState(false);
  const [customShares, setCustomShares] = useState<Record<string, number>>(() =>
    buildEqualSharesMap(extractSpaceShareMembers(space, currentUser))
  );

  // Optional periodic generator for rentals / installments
  const [autoGenerateSchedule, setAutoGenerateSchedule] = useState(true);
  const [installmentAmount, setInstallmentAmount] = useState('');
  const [scheduleStep, setScheduleStep] = useState<1 | 3>(1);
  const [installmentsCount, setInstallmentsCount] = useState(12);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [saving, setSaving] = useState(false);

  if (typeof document === 'undefined') return null;

  const handleSelectProfile = (next: ContractLedgerProfile) => {
    setProfile(next);
    if (next === 'vendor') setDirection('expense');
    else if (next === 'client') setDirection('income');
    else if (next === 'rental') setDirection('income'); // user can flip to tenant ('expense') in 1 tap
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      let milestones = undefined;
      let resolvedContractAmount = Number(contractAmount) || 0;

      if (profile === 'rental' && autoGenerateSchedule && Number(installmentAmount) > 0) {
        const count = Math.min(Math.max(Number(installmentsCount) || 12, 1), 36);
        milestones = generatePeriodicMilestones({
          installmentAmount: Number(installmentAmount),
          startDate,
          count,
          stepMonths: scheduleStep,
        });
        if (!resolvedContractAmount) {
          resolvedContractAmount = Number(installmentAmount) * count;
        }
      }

      if (useCustomShares) {
        const sumPct = Object.values(customShares).reduce((s, v) => s + (Number(v) || 0), 0);
        if (Math.abs(sumPct - 100) > 0.2) {
          setFormError(`סכום אחוזי השותפים בכרטיסייה חייב להיות 100% (כרגע ${sumPct.toFixed(1)}%).`);
          setSaving(false);
          return;
        }
      }
      setFormError(null);

      const created = await createContractLedger(spaceId, {
        title: title.trim(),
        counterpartyName: counterpartyName.trim() || title.trim(),
        counterpartyPhone: counterpartyPhone.trim() || undefined,
        profile,
        direction,
        contractAmount: resolvedContractAmount,
        syncToMainFinance,
        ...(useCustomShares ? { partnerShares: customShares } : {}),
        milestones,
        createdBy: userId,
      });
      onCreated(created);
      onClose();
    } catch (err) {
      console.error('Failed creating contract ledger:', err);
      setFormError('שגיאה ביצירת הכרטיסייה. אנא נסה שנית.');
    } finally {
      setSaving(false);
    }
  };

  const counterpartyLabel =
    profile === 'vendor'
      ? 'שם הקבלן / הספק'
      : profile === 'client'
        ? 'שם הלקוח / המזמין'
        : direction === 'income'
          ? 'שם השוכר'
          : 'שם בעל הדירה (המשכיר)';

  const titlePlaceholder =
    profile === 'vendor'
      ? 'למשל: קבלן שלד, קבלן צבע וטיח, מיזוג...'
      : profile === 'client'
        ? 'למשל: פרויקט משפחת כהן, שיפוץ משרד...'
        : 'למשל: דירת 4 חדרים רח׳ הרצל 12...';

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999999,
        background: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.85rem',
      }}
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '470px',
          maxHeight: '90dvh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: '22px',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.32)',
          border: '1px solid #e2e8f0',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1rem 1.15rem',
            borderBottom: '1px solid #e2e8f0',
            background: 'linear-gradient(135deg, #f8fafc, #eef2ff)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 900, color: '#0f172a' }}>
              ➕ כרטיסיית התחשבנות חדשה
            </h3>
            <div style={{ fontSize: '0.73rem', color: '#475569', fontWeight: 600 }}>
              בחר סוג קשר — המערכת תתאים אוטומטית את השדות, היתרה והיומן
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: '#ffffff',
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              cursor: 'pointer',
              fontWeight: 900,
              color: '#475569',
              boxShadow: '0 2px 6px rgba(0,0,0,0.08)',
            }}
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* 1. Profile Picker (3 clean cards) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>
            {[
              { id: 'vendor' as const, icon: '👷', label: 'קבלן / ספק', sub: 'הוצאה' },
              { id: 'client' as const, icon: '💼', label: 'לקוח / מזמין', sub: 'הכנסה' },
              { id: 'rental' as const, icon: '🏠', label: 'שכירות נכס', sub: 'משכיר / שוכר' },
            ].map((opt) => {
              const active = profile === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectProfile(opt.id)}
                  style={{
                    padding: '0.6rem 0.35rem',
                    borderRadius: '13px',
                    border: active ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                    background: active ? '#eef2ff' : '#ffffff',
                    color: active ? '#312e81' : '#334155',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.18rem',
                  }}
                >
                  <span style={{ fontSize: '1.35rem' }}>{opt.icon}</span>
                  <span style={{ fontSize: '0.76rem', fontWeight: 900 }}>{opt.label}</span>
                  <span style={{ fontSize: '0.65rem', color: active ? '#4338ca' : '#64748b', fontWeight: 700 }}>{opt.sub}</span>
                </button>
              );
            })}
          </div>

          {/* 2. Bidirectional Side Picker for Rentals! */}
          {profile === 'rental' && (
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '12px',
                padding: '0.65rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#1e293b' }}>
                מה הצד שלך בשכירות?
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={() => setDirection('income')}
                  style={{
                    padding: '0.5rem 0.45rem',
                    borderRadius: '10px',
                    border: direction === 'income' ? '2px solid #059669' : '1px solid #cbd5e1',
                    background: direction === 'income' ? '#ecfdf5' : '#ffffff',
                    color: direction === 'income' ? '#065f46' : '#475569',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  🔑 אני המשכיר (כסף נכנס)
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('expense')}
                  style={{
                    padding: '0.5rem 0.45rem',
                    borderRadius: '10px',
                    border: direction === 'expense' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                    background: direction === 'expense' ? '#eff6ff' : '#ffffff',
                    color: direction === 'expense' ? '#1e40af' : '#475569',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  🏠 אני השוכר (כסף יוצא)
                </button>
              </div>
            </div>
          )}

          {/* 3. Basic Fields */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '0.25rem' }}>
                כותרת הכרטיסייה *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={titlePlaceholder}
                style={{ width: '100%', boxSizing: 'border-box', padding: '0.58rem 0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '0.25rem' }}>
                  {counterpartyLabel}
                </label>
                <input
                  type="text"
                  value={counterpartyName}
                  onChange={(e) => setCounterpartyName(e.target.value)}
                  placeholder="שם מלא..."
                  style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#334155', marginBottom: '0.25rem' }}>
                  טלפון (לוואטסאפ)
                </label>
                <input
                  type="tel"
                  value={counterpartyPhone}
                  onChange={(e) => setCounterpartyPhone(e.target.value)}
                  placeholder="050-0000000"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                />
              </div>
            </div>

            {/* Rental Periodic Schedule Generator */}
            {profile === 'rental' ? (
              <div
                style={{
                  background: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: '12px',
                  padding: '0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', fontWeight: 800, color: '#065f46', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={autoGenerateSchedule}
                    onChange={(e) => setAutoGenerateSchedule(e.target.checked)}
                  />
                  🔄 צור אוטומטית לוח תשלומי שכ״ד (אפשר לשלוח תזכורות יום לפני ליומן)
                </label>

                {autoGenerateSchedule && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#047857', marginBottom: '2px' }}>
                        סכום לתשלום (₪)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={installmentAmount}
                        onChange={(e) => setInstallmentAmount(e.target.value)}
                        placeholder="למשל: 5500"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '0.48rem 0.6rem', borderRadius: '8px', border: '1px solid #86efac', fontSize: '0.84rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#047857', marginBottom: '2px' }}>
                        תדירות
                      </label>
                      <select
                        value={scheduleStep}
                        onChange={(e) => {
                          const step = Number(e.target.value) as 1 | 3;
                          setScheduleStep(step);
                          setInstallmentsCount(step === 3 ? 4 : 12);
                        }}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '0.48rem 0.5rem', borderRadius: '8px', border: '1px solid #86efac', fontSize: '0.82rem', background: '#fff' }}
                      >
                        <option value={1}>חודשי (כל חודש)</option>
                        <option value={3}>רבעוני (כל 3 חודשים)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#047857', marginBottom: '2px' }}>
                        מספר תשלומים
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={36}
                        value={installmentsCount}
                        onChange={(e) => setInstallmentsCount(Number(e.target.value) || 12)}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '0.48rem 0.6rem', borderRadius: '8px', border: '1px solid #86efac', fontSize: '0.84rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#047857', marginBottom: '2px' }}>
                        תאריך תשלום ראשון
                      </label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '0.46rem 0.5rem', borderRadius: '8px', border: '1px solid #86efac', fontSize: '0.8rem' }}
                      />
                    </div>
                  </div>
                )}

                {autoGenerateSchedule && Number(installmentAmount) > 0 && (
                  <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#065f46' }}>
                    סה״כ לתקופת ההסכם: {(Number(installmentAmount) * (Number(installmentsCount) || 1)).toLocaleString('he-IL')} ₪
                  </div>
                )}
              </div>
            ) : (
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '0.25rem' }}>
                  סכום הסכם כולל (₪) — אופציונלי
                </label>
                <input
                  type="number"
                  min={0}
                  value={contractAmount}
                  onChange={(e) => setContractAmount(e.target.value)}
                  placeholder="למשל: 85000 (ניתן להוסיף שלבי תשלום וחריגים בפנים)"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '0.58rem 0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
                />
              </div>
            )}

            {/* Per-Card Partner Shares (Optional 90/10, 50/50, 0% split per property/contract!) */}
            {space && (
              <ContractPartnerSharesEditor
                space={space}
                currentUser={currentUser}
                enabled={useCustomShares}
                shares={customShares}
                direction={direction}
                onToggleEnabled={setUseCustomShares}
                onChangeShares={setCustomShares}
              />
            )}

            {/* Rollup Toggle */}
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.5rem',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '0.6rem 0.7rem',
                fontSize: '0.75rem',
                color: '#334155',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={syncToMainFinance}
                onChange={(e) => setSyncToMainFinance(e.target.checked)}
                style={{ marginTop: '2px' }}
              />
              <span>
                <strong>סנכרן תשלומים בפועל להתחשבנות הראשית וליומן</strong>
                <div style={{ fontSize: '0.69rem', color: '#64748b', marginTop: '2px' }}>
                  רק תשלומים שאושרו ושולמו בפועל יעברו לראשי (דרישות פתוחות לעולם לא נכנסות לראשי).
                </div>
              </span>
            </label>
          </div>

          {formError && (
            <div
              role="alert"
              style={{
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                borderRadius: '10px',
                padding: '0.6rem 0.75rem',
                fontSize: '0.8rem',
                fontWeight: 800,
              }}
            >
              ⚠️ {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || !title.trim()}
            style={{
              width: '100%',
              padding: '0.72rem',
              borderRadius: '12px',
              border: 'none',
              background: saving ? '#94a3b8' : 'linear-gradient(135deg, #4f46e5, #2563eb)',
              color: '#ffffff',
              fontSize: '0.9rem',
              fontWeight: 900,
              cursor: saving ? 'wait' : 'pointer',
            }}
          >
            {saving ? 'יוצר כרטיסייה...' : '✓ צור כרטיסייה'}
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
};
