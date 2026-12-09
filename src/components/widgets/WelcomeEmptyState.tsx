'use client';

import Link from 'next/link';

interface WelcomeEmptyStateProps {
  isLoggedOutOrGuest?: boolean;
  onOpenAuth?: () => void;
}

export default function WelcomeEmptyState({
  isLoggedOutOrGuest = false,
  onOpenAuth,
}: WelcomeEmptyStateProps) {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '2.5rem 1rem 4rem',
      textAlign: 'center',
      animation: 'fadeIn 0.5s ease-out'
    }}>
      {isLoggedOutOrGuest && onOpenAuth && (
        <div
          dir="rtl"
          style={{
            width: '100%',
            maxWidth: '560px',
            marginBottom: '2rem',
            background: 'linear-gradient(135deg, #eef2ff 0%, #f0f9ff 100%)',
            border: '1.5px solid #818cf8',
            borderRadius: '20px',
            padding: '1.15rem 1.25rem',
            boxShadow: '0 10px 28px rgba(79, 70, 229, 0.14)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.6rem',
          }}
        >
          <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#1e1b4b' }}>
            🔐 כבר יש לך מרחבים או שותפויות ב-MySpace?
          </div>
          <p style={{ margin: 0, fontSize: '0.86rem', color: '#334155', lineHeight: 1.5 }}>
            נראה שכרגע אינך מחובר/ת לחשבון שלך (או שהחיבור נותק). התחבר/י עם חשבון ה-Google או הטלפון שלך כדי לשחזר מיד את כל המרחבים שלך.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            style={{
              marginTop: '0.25rem',
              padding: '0.72rem 1.5rem',
              borderRadius: '14px',
              border: 'none',
              background: 'linear-gradient(135deg, #4f46e5 0%, #2563eb 100%)',
              color: '#ffffff',
              fontSize: '0.94rem',
              fontWeight: 900,
              cursor: 'pointer',
              boxShadow: '0 8px 20px rgba(79, 70, 229, 0.3)',
            }}
          >
            🔑 התחבר ושחזר את המרחבים שלי
          </button>
        </div>
      )}
      <div style={{
        background: 'linear-gradient(135deg, var(--primary) 0%, #6366f1 100%)',
        WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        fontSize: '2.5rem',
        fontWeight: '900',
        marginBottom: '0.5rem',
        letterSpacing: '-0.02em'
      }}>
        ברוכים הבאים ל-MySpace
      </div>
      <p style={{
        fontSize: '1.2rem',
        color: 'var(--text-secondary)',
        marginBottom: '4rem',
        maxWidth: '500px',
        lineHeight: '1.5'
      }}>
        מרחב אחד חכם לכל מה שחשוב – לבד, או יחד עם השותפים שלך.
      </p>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
        gap: '2rem',
        width: '100%',
        maxWidth: '700px'
      }}>
        {/* Template Option */}
        <Link href="/space/new?highlight=finance" style={{ textDecoration: 'none' }}>
          <div style={{
            background: 'var(--bg-card)',
            border: '2px solid transparent',
            borderRadius: '24px',
            padding: '2.5rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            transition: 'all 0.3s ease',
            cursor: 'pointer',
            boxShadow: 'var(--shadow-md)',
            position: 'relative',
            overflow: 'hidden'
          }}
          className="welcome-card"
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = 'var(--primary)';
            e.currentTarget.style.transform = 'translateY(-5px)';
            e.currentTarget.style.boxShadow = '0 20px 40px rgba(99, 102, 241, 0.15)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'transparent';
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = 'var(--shadow-md)';
          }}>
            <div style={{
              fontSize: '3.5rem',
              marginBottom: '1rem',
              animation: 'float 3s ease-in-out infinite'
            }}>
              🚀
            </div>
            <h3 style={{ margin: '0 0 0.5rem 0', color: 'var(--text-primary)', fontSize: '1.4rem' }}>
              התחל מתבנית מוכנה
            </h3>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: '1.4' }}>
              ניהול התחשבנויות, תיק רפואי ועוד. 
              הכל מוגדר ומורכב מראש בשבילך.
            </p>
          </div>
        </Link>

        {/* Blank Canvas Option */}
        <Link href="/space/new?highlight=custom" style={{ textDecoration: 'none' }}>
          <div style={{
            background: 'var(--bg-card)',
            border: '2px dashed var(--border-light)',
            borderRadius: '24px',
            padding: '2.5rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            transition: 'all 0.3s ease',
            cursor: 'pointer',
            boxShadow: 'var(--shadow-sm)'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = 'var(--text-secondary)';
            e.currentTarget.style.transform = 'translateY(-5px)';
            e.currentTarget.style.background = 'var(--bg-hover)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--border-light)';
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.background = 'var(--bg-card)';
          }}>
            <div style={{
              fontSize: '3.5rem',
              marginBottom: '1rem',
              filter: 'grayscale(100%)'
            }}>
              🧩
            </div>
            <h3 style={{ margin: '0 0 0.5rem 0', color: 'var(--text-primary)', fontSize: '1.4rem' }}>
              הרכב בעצמך 
            </h3>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: '1.4' }}>
              מרחב נקי לחלוטין. התחל מאפס והוסף כלים בהתאם לצורך כמו לגו.
            </p>
          </div>
        </Link>
      </div>

      <style>{`
        @keyframes float {
          0% { transform: translateY(0px); }
          50% { transform: translateY(-10px); }
          100% { transform: translateY(0px); }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
