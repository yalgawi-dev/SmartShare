'use client';

import React, { useState, useEffect } from 'react';

interface FinanceOnboardingCardProps {
  spaceId: string;
  activePartnersCount: number;
  hasScanner: boolean;
  onAddManualExpense: () => void;
  onScanReceipt: () => void;
  onOpenPartners?: () => void;
}

export function FinanceOnboardingCard({
  spaceId,
  activePartnersCount,
  hasScanner,
  onAddManualExpense,
  onScanReceipt,
  onOpenPartners,
}: FinanceOnboardingCardProps) {
  const storageKey = `finance_onboarding_dismissed_${spaceId}`;
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && localStorage.getItem(storageKey) === '1') {
        setDismissed(true);
      }
    } catch {}
  }, [storageKey]);

  if (dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      if (typeof window !== 'undefined') localStorage.setItem(storageKey, '1');
    } catch {}
  };

  return (
    <div
      dir="rtl"
      style={{
        background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)',
        border: '1.5px solid #cbd5e1',
        borderRadius: '20px',
        padding: '1.15rem 1.15rem 1rem',
        marginBottom: '1rem',
        boxShadow: '0 8px 24px rgba(15, 23, 42, 0.06)',
        position: 'relative',
      }}
    >
      <button
        type="button"
        onClick={handleDismiss}
        title="הסתר מדריך התחלה"
        style={{
          position: 'absolute',
          top: '0.8rem',
          left: '0.8rem',
          background: '#f1f5f9',
          border: 'none',
          borderRadius: '50%',
          width: '28px',
          height: '28px',
          cursor: 'pointer',
          color: '#64748b',
          fontSize: '0.85rem',
          fontWeight: 800,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        ✕
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.35rem', paddingLeft: '2rem' }}>
        <span style={{ fontSize: '1.35rem' }}>✨</span>
        <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: '#0f172a' }}>
          המרחב מוכן! איך נתחיל?
        </h3>
      </div>

      <p style={{ margin: '0 0 0.85rem 0', fontSize: '0.82rem', color: '#475569', lineHeight: 1.45 }}>
        הזן את ההוצאה הראשונה שלך — האפליקציה תחשב עבורך את היתרות והחלוקה אוטומטית.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: hasScanner ? '1fr 1fr' : '1fr', gap: '0.6rem', marginBottom: '0.75rem' }}>
        <button
          type="button"
          onClick={onAddManualExpense}
          style={{
            padding: '0.85rem 0.75rem',
            borderRadius: '14px',
            border: 'none',
            background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
            color: '#ffffff',
            fontWeight: 900,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.45rem',
            boxShadow: '0 6px 16px rgba(5, 150, 105, 0.28)',
          }}
        >
          <span>💳</span>
          <span>הוצאה ידנית</span>
        </button>

        {hasScanner && (
          <button
            type="button"
            onClick={onScanReceipt}
            style={{
              padding: '0.85rem 0.75rem',
              borderRadius: '14px',
              border: '1.5px solid #3b82f6',
              background: '#eff6ff',
              color: '#1d4ed8',
              fontWeight: 900,
              fontSize: '0.9rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
            }}
          >
            <span>📸</span>
            <span>סרוק קבלה</span>
          </button>
        )}
      </div>

      {activePartnersCount === 0 && onOpenPartners && (
        <button
          type="button"
          onClick={onOpenPartners}
          style={{
            width: '100%',
            padding: '0.62rem 0.8rem',
            borderRadius: '12px',
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: '#334155',
            fontWeight: 800,
            fontSize: '0.82rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.4rem',
            marginBottom: '0.75rem',
          }}
        >
          <span>👥</span>
          <span>רוצה לחלוק הוצאות? הזמן שותף (אופציונלי)</span>
        </button>
      )}

      <div
        style={{
          background: '#f1f5f9',
          borderRadius: '10px',
          padding: '0.5rem 0.7rem',
          fontSize: '0.74rem',
          color: '#475569',
          display: 'flex',
          alignItems: 'center',
          gap: '0.4rem',
          lineHeight: 1.4,
        }}
      >
        <span>🔒</span>
        <span>
          <strong>פרטי שלך בלבד</strong> עד שתזמין שותפים • אין חיובים אוטומטיים • תמיד ניתן לערוך או למחוק.
        </span>
      </div>
    </div>
  );
}
