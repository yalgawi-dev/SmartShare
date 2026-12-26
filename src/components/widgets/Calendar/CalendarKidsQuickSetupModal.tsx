'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  createStandaloneCalendarLayer,
  type StandaloneCalendarLayer,
} from '@/services/calendarLayerService';
import type { KidsGradeBand } from '@/utils/kidsStudyEngine';

interface CalendarKidsQuickSetupModalProps {
  ownerId: string;
  ownerName: string;
  ownerPhone?: string;
  /** Start directly on the kid form (e.g. when parent clicks "➕ הוסף ילד") vs Welcome Choice */
  initialStep?: 'choose' | 'kid_form';
  onLayerCreated: (layer: StandaloneCalendarLayer) => void;
  onFinishAndOpenLayer: (layer: StandaloneCalendarLayer | null) => void;
  onOpenClassHub?: () => void;
  onClose: () => void;
}

const KID_PALETTES = [
  { icon: '🎓', color: '#4f46e5' },
  { icon: '🚀', color: '#0ea5e9' },
  { icon: '🦄', color: '#ec4899' },
  { icon: '⚽', color: '#10b981' },
  { icon: '🎨', color: '#f59e0b' },
];

const REWARD_PRESETS = [
  { xp: 500, title: '🍦 גלידה / פינוק מיוחד' },
  { xp: 1000, title: '🎮 שעה זמן מסך / משחק' },
  { xp: 2000, title: '🎁 בילוי / מתנה לבחירה' },
];

export const CalendarKidsQuickSetupModal: React.FC<CalendarKidsQuickSetupModalProps> = ({
  ownerId,
  ownerName,
  ownerPhone,
  initialStep = 'choose',
  onLayerCreated,
  onFinishAndOpenLayer,
  onOpenClassHub,
  onClose,
}) => {
  const [step, setStep] = useState<'choose' | 'kid_form' | 'created_loop'>(initialStep);
  const [kidName, setKidName] = useState('');
  const [grade, setGrade] = useState<KidsGradeBand>('g3_4');
  const [rewardGoalXp, setRewardGoalXp] = useState<number>(1000);
  const [rewardTitle, setRewardTitle] = useState<string>('🎮 שעה זמן מסך / משחק');
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [createdLayers, setCreatedLayers] = useState<StandaloneCalendarLayer[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const latestLayer = createdLayers[createdLayers.length - 1] || null;

  const buildJoinUrl = (inviteCode: string) =>
    `https://smart-share-tvwn-delta.vercel.app/calendar?joinLayer=${encodeURIComponent(inviteCode)}`;

  const handleCreateKidLayer = async () => {
    const cleanName = kidName.trim();
    if (!cleanName || creating) {
      setErrorMsg('נא להזין את שם הילד/ה');
      return;
    }
    setCreating(true);
    setErrorMsg('');
    try {
      const palette = KID_PALETTES[createdLayers.length % KID_PALETTES.length];
      const newLayer = await createStandaloneCalendarLayer({
        title: cleanName,
        icon: palette.icon,
        color: palette.color,
        mode: 'general',
        ownerId,
        ownerName,
        ownerPhone,
        kidsConfig: {
          isKidsLayer: true,
          kidsStudyEnabled: true,
          kidsStudyGrade: grade,
          kidsStudySubject: 'mix',
          kidsRewardGoalXp: Math.max(50, Number(rewardGoalXp) || 1000),
          kidsRewardTitle: rewardTitle.trim() || '🏆 פרס מיוחד',
          kidsRequireParentApproval: true,
        },
      });
      setCreatedLayers((prev) => [...prev, newLayer]);
      onLayerCreated(newLayer);
      setStep('created_loop');
    } catch (err) {
      console.error('[KidsQuickSetup] Failed to create kid layer:', err);
      setErrorMsg('אירעה שגיאה ביצירת היומן. נסה שוב.');
    } finally {
      setCreating(false);
    }
  };

  const handleShareWhatsApp = (layer: StandaloneCalendarLayer) => {
    const url = buildJoinUrl(layer.inviteCode);
    const msg = `🏆 היי ${layer.title}! פתחתי לך את יומן המשימות והמשחקים שלך!\nהיכנס מהקישור כדי לראות את המשימות, לאסוף נקודות ולשחק בעולם ההרפתקאות:\n${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleCopyLink = async (layer: StandaloneCalendarLayer) => {
    try {
      await navigator.clipboard.writeText(buildJoinUrl(layer.inviteCode));
      setCopiedId(layer.id);
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // ignore
    }
  };

  const handleAddAnotherKid = () => {
    setKidName('');
    setErrorMsg('');
    setStep('kid_form');
  };

  const modalNode = (
    <div
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000080,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Heebo", sans-serif',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '430px',
          maxHeight: '90dvh',
          overflowY: 'auto',
          borderRadius: '26px',
          background: '#ffffff',
          color: '#0f172a',
          boxShadow: '0 24px 64px rgba(15, 23, 42, 0.35)',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.95rem',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: '1.08rem', fontWeight: 900, color: '#0f172a' }}>
            {step === 'choose'
              ? '✨ ברוכים הבאים ליומן החכם'
              : step === 'kid_form'
                ? '🎓 הקמת יומן למידה לילד/ה'
                : `🎉 היומן של ${latestLayer?.title} מוכן!`}
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              border: 'none',
              background: '#f1f5f9',
              color: '#475569',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* STEP 1: Apple-style 3-Card Choice */}
        {step === 'choose' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
              בחר איך תרצה להתחיל (תמיד אפשר להוסיף עוד יומנים בהמשך):
            </div>

            <button
              type="button"
              onClick={() => setStep('kid_form')}
              style={{
                width: '100%',
                textAlign: 'right',
                padding: '0.95rem',
                borderRadius: '18px',
                border: '2px solid #4f46e5',
                background: 'linear-gradient(135deg, #eef2ff, #f5f3ff)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
              }}
            >
              <span style={{ fontSize: '2rem' }}>🎓</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#1e1b4b' }}>
                  יומן למידה ואתגרים לילד/ים
                </div>
                <div style={{ fontSize: '0.74rem', color: '#4338ca', fontWeight: 600, marginTop: '2px' }}>
                  הילד לומד למבחנים, משלים משימות וזוכה בפרסים דרך עולם משחק — הקמה ב־20 שניות!
                </div>
              </div>
              <span style={{ fontSize: '1.1rem', color: '#4f46e5', fontWeight: 900 }}>‹</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              style={{
                width: '100%',
                textAlign: 'right',
                padding: '0.85rem 0.95rem',
                borderRadius: '18px',
                border: '1.5px solid #e2e8f0',
                background: '#f8fafc',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
              }}
            >
              <span style={{ fontSize: '1.8rem' }}>📅</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#0f172a' }}>
                  יומן אישי / משפחה ושותפים
                </div>
                <div style={{ fontSize: '0.73rem', color: '#64748b', fontWeight: 600, marginTop: '2px' }}>
                  המשך ישירות ליומן המשימות, הפגישות והשיתוף המשפחתי
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenClassHub) onOpenClassHub();
                else onClose();
              }}
              style={{
                width: '100%',
                textAlign: 'right',
                padding: '0.82rem 0.95rem',
                borderRadius: '18px',
                border: '1.5px solid #10b981',
                background: 'linear-gradient(135deg, #ecfdf5, #f0fdf4)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
              }}
            >
              <span style={{ fontSize: '1.8rem' }}>🏫</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.9rem', fontWeight: 900, color: '#064e3b' }}>
                  יומן כיתה / מורה (הקמה ב־15 שניות!)
                </div>
                <div style={{ fontSize: '0.72rem', color: '#047857', fontWeight: 600, marginTop: '2px' }}>
                  קוד הצטרפות אחד לתלמידים ולהורים, ריבוי מורים ולוח מבחנים משותף
                </div>
              </div>
              <span style={{ fontSize: '1.1rem', color: '#059669', fontWeight: 900 }}>‹</span>
            </button>
          </div>
        )}

        {/* STEP 2: 20-Second Kid Setup Form */}
        {step === 'kid_form' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {createdLayers.length > 0 && (
              <div
                style={{
                  background: '#ecfdf5',
                  border: '1px solid #6ee7b7',
                  borderRadius: '12px',
                  padding: '0.45rem 0.7rem',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  color: '#047857',
                }}
              >
                ✅ כבר נוצרו {createdLayers.length} יומנים ({createdLayers.map((l) => l.title).join(', ')}) — הוסף את הילד הבא:
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#334155', marginBottom: '0.3rem' }}>
                1. שם הילד/ה:
              </label>
              <input
                type="text"
                autoFocus
                placeholder="למשל: איתי, מאיה, נועם..."
                value={kidName}
                onChange={(e) => {
                  setKidName(e.target.value);
                  setErrorMsg('');
                }}
                style={{
                  width: '100%',
                  padding: '0.72rem 0.85rem',
                  borderRadius: '13px',
                  border: '1.5px solid #cbd5e1',
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  outline: 'none',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#334155', marginBottom: '0.35rem' }}>
                2. שכבת גיל (מתאים אוטומטית את רמת הלימוד והמשחק):
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>
                {[
                  { id: 'g1_2' as KidsGradeBand, label: 'כיתות א׳–ב׳', sub: 'מצב קל + הקראה' },
                  { id: 'g3_4' as KidsGradeBand, label: 'כיתות ג׳–ד׳', sub: 'אוצר מילים וחשבון' },
                  { id: 'g5_6' as KidsGradeBand, label: 'כיתות ה׳–ו׳', sub: 'רמת אתגר וקרבות' },
                ].map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGrade(g.id)}
                    style={{
                      padding: '0.55rem 0.35rem',
                      borderRadius: '13px',
                      border: grade === g.id ? '2px solid #4f46e5' : '1.5px solid #e2e8f0',
                      background: grade === g.id ? '#eef2ff' : '#ffffff',
                      cursor: 'pointer',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '0.8rem', fontWeight: 900, color: grade === g.id ? '#312e81' : '#0f172a' }}>
                      {g.label}
                    </div>
                    <div style={{ fontSize: '0.64rem', color: '#64748b', fontWeight: 600, marginTop: '2px' }}>
                      {g.sub}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 800, color: '#334155', marginBottom: '0.35rem' }}>
                3. פרס ראשון למוטיבציה (אפשר לשנות בכל עת):
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {REWARD_PRESETS.map((pr) => {
                  const active = rewardGoalXp === pr.xp && rewardTitle === pr.title;
                  return (
                    <button
                      key={pr.xp}
                      type="button"
                      onClick={() => {
                        setRewardGoalXp(pr.xp);
                        setRewardTitle(pr.title);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '12px',
                        border: active ? '2px solid #10b981' : '1px solid #e2e8f0',
                        background: active ? '#ecfdf5' : '#f8fafc',
                        cursor: 'pointer',
                        fontSize: '0.8rem',
                        fontWeight: 800,
                        color: '#0f172a',
                      }}
                    >
                      <span>{pr.title}</span>
                      <span style={{ color: '#059669', fontWeight: 900 }}>{pr.xp} ⭐</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#dc2626', textAlign: 'center' }}>
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              disabled={creating}
              onClick={() => void handleCreateKidLayer()}
              style={{
                width: '100%',
                border: 'none',
                borderRadius: '15px',
                padding: '0.85rem',
                background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.96rem',
                cursor: creating ? 'wait' : 'pointer',
                boxShadow: '0 8px 20px rgba(79,70,229,0.28)',
              }}
            >
              {creating ? 'מקים את היומן והמשחק...' : '✅ צור יומן לילד והפעל משחק!'}
            </button>
          </div>
        )}

        {/* STEP 3: Created Success + WhatsApp Invite to Kid + Multi-Kid Loop! */}
        {step === 'created_loop' && latestLayer && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', textAlign: 'center' }}>
            <div style={{ fontSize: '2.8rem', lineHeight: 1 }}>{latestLayer.icon}🎉</div>
            <div style={{ fontSize: '0.86rem', color: '#475569', fontWeight: 700 }}>
              שכבת הלמידה והמשחק של <strong>{latestLayer.title}</strong> כבר פעילה! שלח עכשיו הזמנה לטלפון שלו:
            </div>

            <button
              type="button"
              onClick={() => handleShareWhatsApp(latestLayer)}
              style={{
                width: '100%',
                border: 'none',
                borderRadius: '15px',
                padding: '0.85rem',
                background: 'linear-gradient(135deg, #22c55e, #16a34a)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.95rem',
                cursor: 'pointer',
                boxShadow: '0 8px 20px rgba(34,197,94,0.3)',
              }}
            >
              📲 שלח הזמנה ל־{latestLayer.title} בוואטסאפ
            </button>

            <button
              type="button"
              onClick={() => void handleCopyLink(latestLayer)}
              style={{
                width: '100%',
                border: '1.5px solid #cbd5e1',
                borderRadius: '13px',
                padding: '0.62rem',
                background: '#f8fafc',
                color: '#334155',
                fontWeight: 800,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              {copiedId === latestLayer.id ? '✅ הקישור הועתק!' : '📋 העתק קישור הצטרפות לטלפון הילד'}
            </button>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginTop: '0.2rem' }}>
              <button
                type="button"
                onClick={handleAddAnotherKid}
                style={{
                  border: '1.5px solid #4f46e5',
                  borderRadius: '13px',
                  padding: '0.72rem 0.5rem',
                  background: '#eef2ff',
                  color: '#312e81',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                }}
              >
                ➕ הוסף עוד ילד
              </button>
              <button
                type="button"
                onClick={() => onFinishAndOpenLayer(latestLayer)}
                style={{
                  border: 'none',
                  borderRadius: '13px',
                  padding: '0.72rem 0.5rem',
                  background: '#0f172a',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                }}
              >
                ✨ סיימתי, כנס ליומן!
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalNode, document.body);
};
