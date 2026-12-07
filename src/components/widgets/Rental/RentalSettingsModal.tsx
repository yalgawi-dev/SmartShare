'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useSpaces } from '@/app/context/SpacesContext';

interface RentalSettingsModalProps {
  space: any;
  onClose: () => void;
  onOpenToolsMenu: () => void;
  onOpenPartnersModal?: () => void;
}

export const RentalSettingsModal: React.FC<RentalSettingsModalProps> = ({
  space,
  onClose,
  onOpenToolsMenu,
  onOpenPartnersModal,
}) => {
  const { updateSpaceSettings } = useSpaces();
  const currentRole: 'landlord' | 'tenant' =
    space?.settings?.rentalRole === 'tenant' ? 'tenant' : 'landlord';
  const [role, setRole] = useState<'landlord' | 'tenant'>(currentRole);
  const [saving, setSaving] = useState(false);

  if (typeof document === 'undefined') return null;

  const handleSaveRole = (nextRole: 'landlord' | 'tenant') => {
    setRole(nextRole);
    setSaving(true);
    try {
      updateSpaceSettings(space.id, {
        enableContractLedgers: true,
        rentalRole: nextRole,
      });
    } finally {
      window.setTimeout(() => setSaving(false), 250);
    }
  };

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(6px)',
        zIndex: 99995,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '0.75rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '520px',
          background: '#ffffff',
          borderRadius: '24px',
          padding: '1.25rem',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.3)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          maxHeight: '85dvh',
          overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 900, color: '#0f172a' }}>
              ⚙️ הגדרות מרחב שכירות וכלים
            </h3>
            <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px' }}>
              התאמת תפקיד והוספה/הסרה של מנועים בכל רגע
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '50%',
              border: 'none',
              background: '#f1f5f9',
              color: '#334155',
              fontSize: '1rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* Role Switcher */}
        <div>
          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#1e293b', marginBottom: '0.45rem' }}>
            תפקידך במרחב {saving ? '(שומר...)' : ''}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
            <button
              type="button"
              onClick={() => handleSaveRole('landlord')}
              style={{
                padding: '0.75rem',
                borderRadius: '14px',
                border: role === 'landlord' ? '2px solid #0f766e' : '1.5px solid #cbd5e1',
                background: role === 'landlord' ? '#f0fdfa' : '#f8fafc',
                textAlign: 'right',
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: '1.15rem' }}>🔑</div>
              <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>משכיר</div>
              <div style={{ fontSize: '0.7rem', color: '#475569' }}>גביית שכ״ד, שותפים ואחוזים</div>
            </button>
            <button
              type="button"
              onClick={() => handleSaveRole('tenant')}
              style={{
                padding: '0.75rem',
                borderRadius: '14px',
                border: role === 'tenant' ? '2px solid #0284c7' : '1.5px solid #cbd5e1',
                background: role === 'tenant' ? '#f0f9ff' : '#f8fafc',
                textAlign: 'right',
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: '1.15rem' }}>🏡</div>
              <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>שוכר</div>
              <div style={{ fontSize: '0.7rem', color: '#475569' }}>תשלומים למשכיר וחשבונות</div>
            </button>
          </div>
        </div>

        {/* Modular Engines & Tools Manager */}
        <div
          style={{
            background: '#f8fafc',
            borderRadius: '16px',
            padding: '0.9rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
          }}
        >
          <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>
            🧩 ניהול כלים ומנועים במרחב
          </div>
          <div style={{ fontSize: '0.76rem', color: '#475569', lineHeight: 1.45 }}>
            כל המנועים נשארים עצמאיים! תוכל להדליק או לכבות בכל רגע כל מנוע (יומן, קיר שיתוף, מנוע הכנסות, צ׳אט, מסמכים ועוד).
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenToolsMenu();
            }}
            style={{
              padding: '0.72rem 1rem',
              borderRadius: '12px',
              border: 'none',
              background: 'linear-gradient(135deg, #0f766e 0%, #0284c7 100%)',
              color: '#ffffff',
              fontSize: '0.86rem',
              fontWeight: 900,
              cursor: 'pointer',
              boxShadow: '0 6px 16px rgba(15, 118, 110, 0.25)',
            }}
          >
            🧩 פתח מחסן כלים (הוסף / הסר מנועים)
          </button>
        </div>

        {onOpenPartnersModal && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPartnersModal();
            }}
            style={{
              padding: '0.72rem 1rem',
              borderRadius: '12px',
              border: '1.5px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              fontSize: '0.86rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            👥 ניהול שותפים והזמנות למרחב
          </button>
        )}
      </div>
    </div>,
    document.body
  );
};
