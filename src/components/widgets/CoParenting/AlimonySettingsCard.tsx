'use client';

import React from 'react';
import { AlimonyConfig, ParentRole } from '@/types/calendar';

interface AlimonySettingsCardProps {
  alimony: AlimonyConfig;
  onChange: (next: AlimonyConfig) => void;
  parentAName: string;
  parentBName: string;
  parentAColor: string;
  parentBColor: string;
  currentUserId?: string;
}

export const AlimonySettingsCard: React.FC<AlimonySettingsCardProps> = ({
  alimony,
  onChange,
  parentAName,
  parentBName,
  parentAColor,
  parentBColor,
  currentUserId,
}) => {
  const now = new Date();
  const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const isPaidThisMonth = Boolean(alimony.paidMonths?.[currentYM]);
  const payerName = alimony.payingParent === 'parent_a' ? (parentAName || 'הורה א׳') : (parentBName || 'הורה ב׳');
  const receiverName = alimony.payingParent === 'parent_a' ? (parentBName || 'הורה ב׳') : (parentAName || 'הורה א׳');

  const togglePaidThisMonth = () => {
    const nextPaid = { ...(alimony.paidMonths || {}) };
    if (nextPaid[currentYM]) {
      delete nextPaid[currentYM];
    } else {
      nextPaid[currentYM] = {
        paidAt: new Date().toISOString(),
        amount: alimony.monthlyAmount,
        markedBy: currentUserId || 'me',
      };
    }
    onChange({ ...alimony, paidMonths: nextPaid });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
      <div>
        <div style={{ fontWeight: 900, fontSize: '0.92rem', color: '#0f172a' }}>
          💳 הגדרות מזונות חודשיים
        </div>
        <div style={{ fontSize: '0.73rem', color: '#64748b', lineHeight: 1.45, marginTop: '2px' }}>
          הגדר את גובה המזונות ויום התשלום החודשי — המערכת תציג תזכורת אוטומטית בדשבורד (&quot;לתשלום&quot; למשלם ו-&quot;צפוי להתקבל&quot; למקבל) עם אפשרות לסמן ששולם בכל חודש.
        </div>
      </div>

      {/* Enable Toggle */}
      <button
        type="button"
        onClick={() => onChange({ ...alimony, enabled: !alimony.enabled })}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.65rem 0.8rem',
          borderRadius: '12px',
          border: alimony.enabled ? '1.5px solid #10b981' : '1px solid #cbd5e1',
          background: alimony.enabled ? '#ecfdf5' : '#f8fafc',
          cursor: 'pointer',
        }}
      >
        <span style={{ fontSize: '0.82rem', fontWeight: 900, color: alimony.enabled ? '#065f46' : '#475569' }}>
          {alimony.enabled ? '✅ מעקב מזונות פעיל' : '⚪ הפעל מעקב מזונות חודשי'}
        </span>
        <span
          style={{
            width: '40px',
            height: '22px',
            borderRadius: '999px',
            background: alimony.enabled ? '#10b981' : '#cbd5e1',
            position: 'relative',
            display: 'inline-block',
            transition: 'background 0.15s ease',
          }}
        >
          <span
            style={{
              position: 'absolute',
              top: '2px',
              right: alimony.enabled ? '2px' : '20px',
              width: '18px',
              height: '18px',
              borderRadius: '50%',
              background: '#ffffff',
              boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
              transition: 'right 0.15s ease',
            }}
          />
        </span>
      </button>

      {alimony.enabled && (
        <>
          {/* Who Pays */}
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.35rem' }}>
              👤 מי ההורה המשלם את המזונות?
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
              {(['parent_a', 'parent_b'] as ParentRole[]).map((role) => {
                const active = alimony.payingParent === role;
                const col = role === 'parent_a' ? parentAColor : parentBColor;
                const lbl = role === 'parent_a' ? (parentAName || 'הורה א׳') : (parentBName || 'הורה ב׳');
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => onChange({ ...alimony, payingParent: role })}
                    style={{
                      padding: '0.52rem 0.5rem',
                      borderRadius: '10px',
                      border: active ? `2px solid ${col}` : '1px solid #cbd5e1',
                      background: active ? `${col}18` : '#ffffff',
                      color: active ? '#0f172a' : '#475569',
                      fontSize: '0.8rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {active ? '✓ ' : ''}{lbl}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Monthly Amount + Due Day (strict minmax(0, 1fr) + boxSizing so zero horizontal clipping on any phone!) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.5rem', width: '100%' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', minWidth: 0 }}>
              <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#334155', whiteSpace: 'nowrap' }}>💰 סכום חודשי (₪):</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={50}
                value={alimony.monthlyAmount ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  onChange({
                    ...alimony,
                    monthlyAmount: val === '' ? undefined : Math.max(0, Number(val)),
                  });
                }}
                placeholder="למשל: 3500"
                style={{
                  width: '100%',
                  minWidth: 0,
                  boxSizing: 'border-box',
                  padding: '0.52rem 0.6rem',
                  borderRadius: '10px',
                  border: '1.5px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '0.88rem',
                  fontWeight: 800,
                  color: '#0f172a',
                }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', minWidth: 0 }}>
              <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#334155', whiteSpace: 'nowrap' }}>📅 יום תשלום:</span>
              <select
                value={alimony.dueDayOfMonth || 10}
                onChange={(e) => onChange({ ...alimony, dueDayOfMonth: Number(e.target.value) })}
                style={{
                  width: '100%',
                  minWidth: 0,
                  boxSizing: 'border-box',
                  padding: '0.52rem 0.5rem',
                  borderRadius: '10px',
                  border: '1.5px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  color: '#0f172a',
                }}
              >
                {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
                  <option key={day} value={day}>
                    ב-{day} לחודש
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Optional notes */}
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 0 }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#475569' }}>📝 הערה (אופציונלי):</span>
            <input
              type="text"
              value={alimony.notes || ''}
              onChange={(e) => onChange({ ...alimony, notes: e.target.value })}
              placeholder="למשל: כולל מדור / צמוד מדד / העברה בנקאית"
              style={{
                width: '100%',
                minWidth: 0,
                boxSizing: 'border-box',
                padding: '0.5rem 0.65rem',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                fontSize: '0.8rem',
              }}
            />
          </label>

          {/* Current Month Payment Status */}
          <div
            style={{
              background: isPaidThisMonth ? '#ecfdf5' : '#fffbeb',
              border: isPaidThisMonth ? '1.5px solid #34d399' : '1.5px solid #fcd34d',
              borderRadius: '12px',
              padding: '0.6rem 0.75rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 900, color: isPaidThisMonth ? '#065f46' : '#92400e' }}>
                {isPaidThisMonth ? '✅ מזונות החודש סומנו כשולמו' : `⏳ סטטוס חודש ${currentYM}`}
              </span>
              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: isPaidThisMonth ? '#047857' : '#b45309' }}>
                {payerName} → {receiverName}
                {alimony.monthlyAmount ? ` • ₪${alimony.monthlyAmount.toLocaleString()}` : ''} • ב-{alimony.dueDayOfMonth || 10} לחודש
              </span>
            </div>
            <button
              type="button"
              onClick={togglePaidThisMonth}
              style={{
                border: 'none',
                borderRadius: '9px',
                padding: '0.38rem 0.7rem',
                background: isPaidThisMonth ? '#ffffff' : '#10b981',
                color: isPaidThisMonth ? '#475569' : '#ffffff',
                fontSize: '0.74rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              {isPaidThisMonth ? '↩️ בטל סימון' : '✅ סמן ששולם'}
            </button>
          </div>
        </>
      )}
    </div>
  );
};
