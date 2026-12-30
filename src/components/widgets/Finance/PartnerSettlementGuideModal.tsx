'use client';

import React from 'react';
import { createPortal } from 'react-dom';

interface PartnerSettlementGuideModalProps {
  onClose: () => void;
  samplePrivateAmount?: number;
  sampleSharedAmount?: number;
}

export const PartnerSettlementGuideModal: React.FC<PartnerSettlementGuideModalProps> = ({
  onClose,
  samplePrivateAmount = 5000,
  sampleSharedAmount = 10000,
}) => {
  if (typeof document === 'undefined') return null;

  const fullExpense = sampleSharedAmount > 0 ? Math.round(sampleSharedAmount) : 10000;
  const halfExpense = samplePrivateAmount > 0 ? Math.round(samplePrivateAmount) : Math.round(fullExpense / 2);
  const quarterLoss = Math.round(fullExpense / 4);
  const fmt = (n: number) => `₪${Math.round(n).toLocaleString('he-IL')}`;

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000120,
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '560px',
          maxHeight: '90dvh',
          overflowY: 'auto',
          background: '#F8FAFC',
          borderRadius: '26px 26px 0 0',
          padding: '1.15rem 1.15rem max(1.75rem, env(safe-area-inset-bottom))',
          boxShadow: '0 -16px 48px rgba(15, 23, 42, 0.35)',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Heebo", sans-serif',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
          textAlign: 'right',
        }}
      >
        {/* Drag handle + Header */}
        <div style={{ width: '38px', height: '4.5px', borderRadius: '999px', background: '#CBD5E1', margin: '0 auto' }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.3 }}>
              ❓ איך מתחשבנים נכון בין שותפים?
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: '0.78rem', fontWeight: 600, color: '#64748b' }}>
              מדריך קצר של 30 שניות — בלי להפסיד שקל בטעות
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור"
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '50%',
              border: 'none',
              background: '#E2E8F0',
              color: '#0f172a',
              fontWeight: 900,
              fontSize: '0.95rem',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>

        {/* Step 0: Set the Story FIRST so any new user immediately understands! */}
        <div
          style={{
            background: '#FEF3C7',
            border: '1.5px solid #F59E0B',
            borderRadius: '18px',
            padding: '0.9rem 1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#92400E' }}>
            📌 נתחיל מהסיטואציה (דוגמה פשוטה):
          </div>
          <div style={{ fontSize: '0.82rem', lineHeight: 1.55, color: '#78350F', fontWeight: 600 }}>
            נניח שאתה ושותף מחזיקים <strong>50/50</strong> בעסק, בנכס או בפרויקט.
            <br />
            שילמת מהכיס הפרטי שלך <strong>{fmt(fullExpense)}</strong> על הוצאה משותפת (למשל לספק או למודד).
            <br />
            <strong>עכשיו הגיע הזמן לקבל החזר — כמה כסף מגיע לך לקבל?</strong>
          </div>
        </div>

        {/* Golden Rule Card */}
        <div
          style={{
            background: 'linear-gradient(135deg, #1e1b4b, #312e81)',
            color: '#ffffff',
            borderRadius: '18px',
            padding: '0.95rem 1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#fde047' }}>
            🎯 התשובה תלויה רק בשאלה אחת: מאיפה מגיע הכסף?
          </div>
          <div style={{ fontSize: '0.82rem', lineHeight: 1.6, color: '#e2e8f0' }}>
            • <strong>מהכיס הפרטי של השותף?</strong> → אתה מקבל <strong>חצי ({fmt(halfExpense)})</strong>.
            <br />
            • <strong>מכסף משותף של שניכם</strong> (הלוואה משותפת, קופה או כספי מכירה לפני חלוקה)? → אתה מקבל <strong>100% מלא ({fmt(fullExpense)})</strong>.
          </div>
        </div>

        {/* Q&A 1 */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.9rem 1rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>
            👤 מקרה 1: השותף מעביר לי מהחשבון האישי שלו
          </div>
          <div style={{ fontSize: '0.8rem', lineHeight: 1.55, color: '#475569' }}>
            השותף שולח לך מהכסף הפרטי שלו <strong>{fmt(halfExpense)}</strong> (חצי מה-{fmt(fullExpense)} ששילמת).
            <br />
            התוצאה: אתה הוצאת נטו {fmt(halfExpense)} וגם הוא הוציא נטו {fmt(halfExpense)} — אתם מאוזנים ב-100%!
          </div>
        </div>

        {/* Q&A 2 */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.9rem 1rem',
            border: '1px solid #bfdbfe',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#1e3a8a' }}>
            🏦 מקרה 2: משיכת החזר מהלוואה משותפת / קופת העסק
          </div>
          <div style={{ fontSize: '0.8rem', lineHeight: 1.55, color: '#334155' }}>
            כאן אתה לוקח את <strong>כל ה-{fmt(fullExpense)} המלאים</strong>!
            <br />
            <strong>למה לא חצי?</strong> כי חצי מהכסף המשותף שייך ממילא לך ({fmt(halfExpense)} שלך + {fmt(halfExpense)} של השותף).
            אם היית מושך רק {fmt(halfExpense)} מהקופה המשותפת, היית מפסיד <strong>{fmt(quarterLoss)} (רבע!)</strong>.
          </div>
        </div>

        {/* Q&A 3 */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.9rem 1rem',
            border: '1px solid #bbf7d0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#14532d' }}>
            🏠 מקרה 3: מכרנו את הנכס / העסק — איך מחלקים?
          </div>
          <div style={{ fontSize: '0.8rem', lineHeight: 1.55, color: '#334155' }}>
            שתי דרכים שנותנות <strong>בדיוק אותו שקל בכיס</strong>:
            <br />
            <strong>א׳ (לפני חלוקת הרווחים):</strong> קודם מחזירים לך מהמכירה את מלוא ה-{fmt(fullExpense)}, ואת כל מה שנשאר מחלקים 50/50.
            <br />
            <strong>ב׳ (אחרי חלוקת המכירה 50/50):</strong> כל אחד לוקח חצי ממחיר המכירה לכיסו, ואז השותף מעביר לך מהחלק שלו {fmt(halfExpense)}.
          </div>
        </div>

        {/* Q&A 4 */}
        <div
          style={{
            background: '#eff6ff',
            borderRadius: '16px',
            padding: '0.85rem 1rem',
            border: '1px solid #93c5fd',
            fontSize: '0.8rem',
            lineHeight: 1.55,
            color: '#1e40af',
            fontWeight: 700,
          }}
        >
          ✅ <strong>איך רושמים באפליקציה?</strong> במסך התשלום פשוט בוחרים למעלה האם הכסף הגיע <strong>מהכיס של השותף</strong> או <strong>מכסף משותף</strong> — האפליקציה כבר מחשבת ומאפסת את היתרה אוטומטית!
        </div>

        <button
          type="button"
          onClick={onClose}
          style={{
            width: '100%',
            border: 'none',
            borderRadius: '14px',
            padding: '0.78rem',
            background: '#2563eb',
            color: '#ffffff',
            fontSize: '0.92rem',
            fontWeight: 900,
            cursor: 'pointer',
          }}
        >
          הבנתי, מצוין! 👍
        </button>
      </div>
    </div>,
    document.body
  );
};
