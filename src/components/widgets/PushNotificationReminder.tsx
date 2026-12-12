import NotificationHelpModal from '../common/NotificationHelpModal';
import React, { useState, useEffect } from 'react';
import { requestNotificationPermission } from '../../utils/notifications';

export function PushNotificationReminder({ userId }: { userId?: string }) {
  const [show, setShow] = useState(false);
  const [showNotificationHelp, setShowNotificationHelp] = useState(false);

  useEffect(() => {
    // Check if notifications are supported and not yet granted/denied
    if (!('Notification' in window)) return;
    
    const permission = Notification.permission;
    if (permission === 'granted' || permission === 'denied') return; // Already enabled

    // Check localStorage for cooldown
    const lastDismissed = localStorage.getItem('pushReminderDismiss_v2edAt');
    const dismissType = localStorage.getItem('pushReminderDismiss_v2Type');

    if (lastDismissed) {
      const dismissedDate = new Date(lastDismissed).getTime();
      const now = new Date().getTime();
      const daysSinceDismiss = (now - dismissedDate) / (1000 * 3600 * 24);

      if (dismissType === 'forever') return;
      if (dismissType === 'later' && daysSinceDismiss < 7) return;
    }

    // Show banner if not dismissed or cooldown expired
    setShow(true);
  }, []);

  const [isSuccess, setIsSuccess] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);

  const handleAction = async (type: 'enable' | 'later' | 'forever') => {
    if (type === 'enable') {
      if (isRequesting) return;
      setIsRequesting(true);
      try {
        const success = await requestNotificationPermission(userId);
        const isGranted = (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted');

        if (success || isGranted) {
          setIsSuccess(true);
          localStorage.setItem('pushReminderDismiss_v2Type', 'forever');
          localStorage.setItem('pushReminderDismiss_v2edAt', new Date().toISOString());
          setTimeout(() => {
            setShow(false);
          }, 1600);
        } else {
          setShowNotificationHelp(true);
        }
      } catch (err) {
        console.error('Notification enable error:', err);
        setShowNotificationHelp(true);
      } finally {
        setIsRequesting(false);
      }
    } else {
      setShow(false);
      localStorage.setItem('pushReminderDismiss_v2Type', type);
      localStorage.setItem('pushReminderDismiss_v2edAt', new Date().toISOString());
    }
  };

  if (!show) return null;

  return (
    <>
    {showNotificationHelp && (
      <NotificationHelpModal 
        onClose={() => setShowNotificationHelp(false)} 
        onRetry={() => handleAction('enable')} 
      />
    )}
    <div style={{ 
      background: 'var(--bg-card)',
      border: '1px solid var(--border-light)',
      borderRadius: 'var(--radius-lg)',
      padding: '0.9rem 1rem',
      margin: 0,
      boxShadow: 'var(--shadow-sm)',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.7rem',
      position: 'relative',
      overflow: 'hidden'
    }}>
      <div style={{ position: 'absolute', top: 0, left: 0, width: '4px', height: '100%', background: '#22c55e' }}></div>
      
      {isSuccess ? (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          background: 'rgba(34, 197, 94, 0.1)',
          padding: '0.75rem 1rem',
          borderRadius: '8px',
          color: '#15803d',
          fontWeight: 'bold',
          fontSize: '0.95rem'
        }}>
          <span style={{ fontSize: '1.25rem' }}>✅</span>
          <span>ההתראות הופעלו בהצלחה! תישאר מעודכן בכל רגע.</span>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span style={{ fontSize: '1.5rem' }}>🔔</span>
            <div style={{ flex: 1 }}>
              <h4 style={{ margin: '0 0 0.25rem 0', color: 'var(--text-primary)', fontSize: '1.05rem', fontWeight: 'bold' }}>
                הידעת?
              </h4>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: '1.4' }}>
                {Notification.permission === 'denied' 
                  ? 'ההתראות חסומות. כדי לא לפספס הודעות, פתח את הגדרות הטלפון -> אפליקציות -> MySpace והפעל התראות.'
                  : 'כדי לא לפספס הודעות ופעולות חשובות בקבוצה, מומלץ להפעיל התראות כעת.'}
              </p>
            </div>
          </div>

          {Notification.permission !== 'denied' && (
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
              <button 
                type="button"
                disabled={isRequesting}
                onClick={() => handleAction('enable')}
                style={{ 
                  background: isRequesting ? '#16a34a' : '#22c55e',
                  color: 'white',
                  border: 'none',
                  padding: '0.75rem 1rem',
                  borderRadius: '10px',
                  fontWeight: 'bold',
                  cursor: isRequesting ? 'wait' : 'pointer',
                  flex: 1,
                  fontSize: '0.95rem',
                  opacity: isRequesting ? 0.85 : 1,
                  touchAction: 'manipulation',
                  boxShadow: '0 2px 6px rgba(34, 197, 94, 0.25)',
                  transition: 'all 0.15s ease'
                }}
              >
                {isRequesting ? 'מפעיל התראות...' : 'הפעל התראות עכשיו'}
              </button>
            </div>
          )}
        </>
      )}
      
      {/* Close button X */}
      <button 
        onClick={() => handleAction('later')}
        style={{
          position: 'absolute', top: '0.75rem', left: '0.75rem', // RTL: left is the physical left (visual left)
          background: 'none', border: 'none', fontSize: '1.25rem', color: 'var(--text-secondary)',
          cursor: 'pointer', padding: '0.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center',
          opacity: 0.6
        }}
        title="סגור"
      >
        &times;
      </button>
      
      {Notification.permission === 'denied' && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button 
            onClick={() => handleAction('forever')}
            style={{ 
              background: 'transparent', color: 'var(--text-secondary)', border: 'none', 
              padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', fontSize: '0.85rem'
            }}
          >
            הבנתי, אל תציג שוב
          </button>
        </div>
      )}
    </div>
    </>
  );
}
