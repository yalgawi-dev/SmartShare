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
        }}
      >
        {/* Drag handle + Header */}
        <div style={{ width: '38px', height: '4.5px', borderRadius: '999px', background: '#CBD5E1', margin: '0 auto' }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 900, color: '#0f172a' }}>
              ❓ מדריך פשוט להתחשבנות בין שותפים
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: '0.78rem', fontWeight: 600, color: '#64748b' }}>
              מתי מקבלים חצי ({fmt(samplePrivateAmount)}) ומתי מקבלים את הכל ({fmt(sampleSharedAmount)})?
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

        {/* Golden Rule Card */}
        <div
          style={{
            background: 'linear-gradient(135deg, #1e1b4b, #312e81)',
            color: '#ffffff',
            borderRadius: '18px',
            padding: '0.95rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#fde047' }}>
            🎯 כלל הזהב (במשפט אחד):
          </div>
          <div style={{ fontSize: '0.82rem', lineHeight: 1.55, color: '#e2e8f0' }}>
            • קיבלת כסף <strong>מהכיס הפרטי של השותף</strong>? → מקבלים <strong>חצי</strong> ({fmt(samplePrivateAmount)}).
            <br />
            • משכת כסף <strong>מכסף משותף</strong> (הלוואה משותפת, קופה או כספי מכירה לפני חלוקה)? → מקבלים <strong>100% מלא</strong> ({fmt(sampleSharedAmount)}).
          </div>
        </div>

        {/* Q&A 1 */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.9rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>
            👤 1. השותף מעביר לי מהחשבון האישי שלו (שלא קשור לעסק)
          </div>
          <div style={{ fontSize: '0.8rem', lineHeight: 1.55, color: '#475569' }}>
            נניח ששילמת מהכיס <strong>₪10,000</strong> על הוצאה של הבית (בשותפות 50/50).
            השותף מעביר לך מהכסף הפרטי שלו <strong>₪5,000</strong>. עכשיו כל אחד מכם הוציא נטו ₪5,000 — ואתם מאוזנים ב-100%!
          </div>
        </div>

        {/* Q&A 2 */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.9rem',
            border: '1px solid #bfdbfe',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#1e3a8a' }}>
            🏦 2. לקחנו הלוואה משותפת / יש קופה משותפת של הבנייה — כמה אני לוקח?
          </div>
          <div style={{ fontSize: '0.8rem', lineHeight: 1.55, color: '#334155' }}>
            כאן אתה לוקח את <strong>כל ה-₪10,000 המלאים</strong>!
            <br />
            <strong>למה?</strong> כי חצי מהקופה/ההלוואה שייך ממילא לך (₪5,000 שלך + ₪5,000 של השותף).
            אם היית לוקח רק ₪5,000 מהקופה המשותפת, היית מפסיד ₪2,500 (רבע!) כי חצי מה-₪5,000 שלקחת היה הכסף שלך!
          </div>
        </div>

        {/* Q&A 3 */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.9rem',
            border: '1px solid #bbf7d0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#14532d' }}>
            🏠 3. מכרנו את הנכס ב-₪1,000,000 — איך מחלקים בלי לטעות?
          </div>
          <div style={{ fontSize: '0.8rem', lineHeight: 1.55, color: '#334155' }}>
            שתי דרכים שנותנות <strong>בדיוק אותו שקל בכיס (₪495,000 לכל אחד)</strong>:
            <br />
            <strong>אפשרות א׳ (לפני חלוקה):</strong> קודם מחזירים לך מהמכירה את מלוא ה-₪10,000, ואת ה-₪990,000 שנשארו מחלקים 50/50.
            <br />
            <strong>אפשרות ב׳ (אחרי חלוקה):</strong> מחלקים ישר את המיליון 50/50 (₪500,000 לכל אחד), ואז השותף מעביר לך מהחלק שלו ₪5,000.
          </div>
        </div>

        {/* Q&A 4 */}
        <div
          style={{
            background: '#eff6ff',
            borderRadius: '16px',
            padding: '0.85rem',
            border: '1px solid #93c5fd',
            fontSize: '0.8rem',
            lineHeight: 1.55,
            color: '#1e40af',
            fontWeight: 700,
          }}
        >
          ✅ <strong>איך רושמים באפליקציה?</strong> במסך "רישום העברה / קבלת החזר", פשוט בוחרים למעלה האם הכסף הגיע <strong>מהכיס האישי של השותף</strong> או <strong>מכסף משותף של העסק/הלוואה</strong> — האפליקציה כבר תחשב ותאפס את המאזן אוטומטית בלי שתצטרכו לעשות חשבון!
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
