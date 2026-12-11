import React from 'react';
import Link from 'next/link';
import { APP_VERSION } from '@/constants/version';

export const metadata = {
  title: 'תנאי שימוש ומדיניות פרטיות | MySpace',
  description: 'תנאי שימוש, מדיניות פרטיות והגנות משפטיות של פלטפורמת MySpace.',
};

export default function LegalPage() {
  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100dvh',
        background: '#f8fafc',
        padding: '1.5rem 1rem 3rem',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        color: '#1e293b',
      }}
    >
      <div
        style={{
          maxWidth: '760px',
          margin: '0 auto',
          background: '#ffffff',
          borderRadius: '22px',
          padding: '1.8rem 1.4rem',
          border: '1px solid #e2e8f0',
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.05)',
          lineHeight: 1.7,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 800, color: '#0f172a' }}>
            תנאי שימוש ומדיניות פרטיות — MySpace
          </h1>
          <Link
            href="/"
            style={{
              padding: '0.45rem 0.9rem',
              borderRadius: '10px',
              background: '#f1f5f9',
              color: '#0f172a',
              textDecoration: 'none',
              fontWeight: 700,
              fontSize: '0.84rem',
            }}
          >
            ← חזרה לאפליקציה
          </Link>
        </div>

        <p style={{ fontSize: '0.84rem', color: '#64748b', marginTop: 0 }}>
          עדכון אחרון: דצמבר 2026 • גרסה {APP_VERSION}
        </p>

        <section style={sectionStyle}>
          <h2 style={h2Style}>1. מהות השירות ומעמד הפלטפורמה (הגבלת אחריות מתווכת)</h2>
          <p>
            אפליקציית <strong>MySpace</strong> מספקת תשתית טכנולוגית לניהול מרחבים משותפים, תיעוד מסמכים, ניהול תורים,
            קשר בין בעלי מקצוע ללקוחות וניהול פרויקטים. MySpace משמשת כ<strong>פלטפורמה טכנולוגית בלבד</strong> ואינה צד
            להתקשרות, לעסקה או למתן השירות בין בעל המקצוע/נותן השירות לבין הלקוח או השותפים במרחב.
          </p>
          <p>
            האחריות הבלעדית לטיב השירות, מקצועיותו, עמידה בלוחות זמנים, רישיונות מקצועיים, ביטוחים, נזקים ישירים או
            עקיפים וכל מחלוקת כספית או מקצועית — חלה על בעל המקצוע ועל המשתמשים בלבד.
          </p>
        </section>

        <section style={sectionStyle}>
          <h2 style={h2Style}>2. תורים, מדיניות ביטול, מקדמות ותשלומים</h2>
          <p>
            קביעת תור, שינוי מועד, מדיניות ביטולים, גביית מקדמות, דמי ביטול והפקת חשבוניות/קבלות כחוק מתבצעים באחריותו
            הבלעדית של בעל העסק מול לקוחותיו. MySpace אינה אחראית להחזרים כספיים, אי-הופעה (No-Show) או מחלוקות תשלום
            בין הצדדים.
          </p>
        </section>

        <section style={sectionStyle}>
          <h2 style={h2Style}>3. הסתייגות לגבי כלי בינה מלאכותית (AI), בריאות, כושר ותזונה</h2>
          <p>
            תכנים, סיכומים, המלצות או תוכניות עבודה (לרבות בתחומי כושר, תזונה, אימון או ייעוץ) המוצגים במערכת או
            מופקים בסיוע כלי בינה מלאכותית (AI) נועדו לעזר כללי בלבד ו<strong>אינם מהווים ייעוץ רפואי, פסיכולוגי, משפטי
            או תזונתי מוסמך</strong>. כל תוכנית אישית מחייבת אישור ופיקוח של איש מקצוע מוסמך והתייעצות עם רופא לפי הצורך.
          </p>
        </section>

        <section style={sectionStyle}>
          <h2 style={h2Style}>4. פרטיות, שמירת מידע וזכות מחיקה (תיקון 13 לחוק הגנת הפרטיות)</h2>
          <p>
            פרטי ההתקשרות שתזין (שם, טלפון, דוא&quot;ל, מסמכים ומועדי תורים) נשמרים באופן מאובטח בתשתיות הענן של המערכת
            ומשמשים אך ורק להפעלת השירות, לתיאום מול בעל המרחב או בעל המקצוע שאליו פנית, ולשליחת התראות תזכורת ועדכונים.
          </p>
          <p>
            ניתן לעיין במידע, לבקש תיקון או למחוק את חשבונך ונתוניך האישיים בכל עת מתוך הגדרות החשבון באפליקציה או בפנייה
            למפעיל המערכת.
          </p>
        </section>

        <section style={sectionStyle}>
          <h2 style={h2Style}>5. שימוש הוגן וקניין רוחני</h2>
          <p>
            אין לעשות שימוש לרעה במערכת, לשלוח הודעות ספאם, להטריד משתמשים או להעלות תכנים מפרים או בלתי חוקיים. מפעיל
            המערכת שומר לעצמו את הזכות להשעות או להסיר פרופיל או עסק המפר תנאים אלו.
          </p>
        </section>
      </div>
    </div>
  );
}

const sectionStyle: React.CSSProperties = {
  marginBottom: '1.25rem',
  fontSize: '0.92rem',
};

const h2Style: React.CSSProperties = {
  fontSize: '1.05rem',
  fontWeight: 800,
  color: '#0f172a',
  marginBottom: '0.35rem',
};
