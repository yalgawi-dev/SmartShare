'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { APP_VERSION } from '@/constants/version';
import type { CalendarLayerDescriptor } from './CalendarLayersDrawer';

const LAYER_ICONS = ['📅', '👨‍👩‍👧‍👦', '💼', '🏗️', '🏋️', '🎓', '❤️', '✈️'];
const LAYER_SWATCHES = ['#4f46e5', '#059669', '#db2777', '#ea580c', '#0284c7', '#7c3aed', '#ca8a04'];

interface CalendarSettingsSheetProps {
  /** All user's configurable layers (standalone + spaces), independent of which layer drives the calendar background */
  allConfigurableLayers: CalendarLayerDescriptor[];
  /** Explicit layer ID currently being configured (null = show Layer Directory Picker!) */
  settingsLayerId: string | null;
  pendingSwapsCount: number;
  /** User's chosen default startup view for `/calendar` ('last' | 'all' | 'personal' | layerId) */
  defaultOpenMode?: string;
  onChangeDefaultOpenMode?: (mode: string) => void;
  onSelectSettingsLayer: (layerId: string | null) => void;
  onUpdateStandaloneLayer?: (
    standaloneLayerId: string,
    patch: {
      title?: string;
      icon?: string;
      color?: string;
      mode?: 'parenting' | 'general';
      isKidsLayer?: boolean;
      kidsRewardGoalXp?: number;
      kidsRewardTitle?: string;
    }
  ) => Promise<void>;
  onOpenFamilySetup: (layerId: string) => void;
  onOpenSwapsDrawer: (layerId: string) => void;
  onOpenLifeDrawer: (layerId: string) => void;
  onOpenManualSwap: (layerId: string) => void;
  onOpenLayersDrawer: () => void;
  onClose: () => void;
}

/**
 * Decoupled, Mode-Aware Calendar Settings Sheet (Apple / Google Calendar Architecture):
 * - Decouples `settingsLayerId` (the layer being configured) from the calendar's live background layer.
 * - When opened from the bottom bar with 2+ layers, shows a clean Layer Directory so it NEVER guesses.
 * - Uses an unmistakable iOS-style Toggle Switch for Co-Parenting / Custody mode (zero accidental tab taps).
 */
export const CalendarSettingsSheet: React.FC<CalendarSettingsSheetProps> = ({
  allConfigurableLayers,
  settingsLayerId,
  pendingSwapsCount,
  defaultOpenMode = 'last',
  onChangeDefaultOpenMode,
  onSelectSettingsLayer,
  onUpdateStandaloneLayer,
  onOpenFamilySetup,
  onOpenSwapsDrawer,
  onOpenLifeDrawer,
  onOpenManualSwap,
  onOpenLayersDrawer,
  onClose,
}) => {
  // Auto-resolve only if there is literally 1 configurable layer; if 2+, show the clear directory!
  const effectiveTargetId =
    settingsLayerId || (allConfigurableLayers.length === 1 ? allConfigurableLayers[0].id : null);
  const targetLayer = allConfigurableLayers.find((l) => l.id === effectiveTargetId) || null;

  const isParenting = Boolean(
    targetLayer && (targetLayer.isStandalone ? targetLayer.mode === 'parenting' : true)
  );
  const isStandaloneOwner = Boolean(
    targetLayer?.isStandalone && targetLayer?.isOwner && targetLayer?.standaloneLayerId
  );

  const [editTitle, setEditTitle] = useState(targetLayer?.title || '');
  const [editIcon, setEditIcon] = useState(targetLayer?.icon || '📅');
  const [editColor, setEditColor] = useState(targetLayer?.color || '#4f46e5');
  const [savingMeta, setSavingMeta] = useState(false);
  const [togglingMode, setTogglingMode] = useState(false);
  const [kidsGoalXp, setKidsGoalXp] = useState<number>(targetLayer?.kidsRewardGoalXp || 200);
  const [kidsRewardText, setKidsRewardText] = useState<string>(targetLayer?.kidsRewardTitle || 'פיצה משפחתית 🍕');
  const [savingKids, setSavingKids] = useState(false);
  const [approvalPopupEnabled, setApprovalPopupEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return localStorage.getItem('smartshare_cal_approval_popup') !== '0';
    } catch {
      return true;
    }
  });

  const [approvalTtsEnabled, setApprovalTtsEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return localStorage.getItem('smartshare_cal_approval_tts') !== '0';
    } catch {
      return true;
    }
  });

  const handleToggleApprovalPopup = () => {
    setApprovalPopupEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('smartshare_cal_approval_popup', next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  const handleToggleApprovalTts = () => {
    setApprovalTtsEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('smartshare_cal_approval_tts', next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    setEditTitle(targetLayer?.title || '');
    setEditIcon(targetLayer?.icon || '📅');
    setEditColor(targetLayer?.color || '#4f46e5');
    setKidsGoalXp(targetLayer?.kidsRewardGoalXp || 200);
    setKidsRewardText(targetLayer?.kidsRewardTitle || 'פיצה משפחתית 🍕');
  }, [targetLayer?.id, targetLayer?.title, targetLayer?.icon, targetLayer?.color, targetLayer?.kidsRewardGoalXp, targetLayer?.kidsRewardTitle]);

  if (typeof document === 'undefined') return null;

  const handleToggleParentingMode = async () => {
    if (!targetLayer?.standaloneLayerId || !onUpdateStandaloneLayer || togglingMode) return;
    const nextMode: 'parenting' | 'general' = isParenting ? 'general' : 'parenting';
    setTogglingMode(true);
    try {
      await onUpdateStandaloneLayer(targetLayer.standaloneLayerId, {
        title: (editTitle || targetLayer.title).trim() || targetLayer.title,
        icon: editIcon || targetLayer.icon,
        color: editColor || targetLayer.color,
        mode: nextMode,
      });
    } finally {
      setTogglingMode(false);
    }
  };

  const handleSaveLayerMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetLayer?.standaloneLayerId || !onUpdateStandaloneLayer || !editTitle.trim()) return;
    setSavingMeta(true);
    try {
      await onUpdateStandaloneLayer(targetLayer.standaloneLayerId, {
        title: editTitle.trim(),
        icon: editIcon,
        color: editColor,
        mode: isParenting ? 'parenting' : 'general',
      });
    } finally {
      setSavingMeta(false);
    }
  };

  const hasUnsavedMetaChanges = Boolean(
    targetLayer &&
      (editTitle.trim() !== targetLayer.title ||
        editIcon !== targetLayer.icon ||
        editColor !== targetLayer.color)
  );

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999995,
        background: 'rgba(15, 23, 42, 0.52)',
        backdropFilter: 'blur(2px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '0.6rem',
      }}
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '430px',
          maxHeight: '86dvh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: '22px',
          padding: '0.95rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.6rem',
          boxShadow: '0 24px 60px rgba(15,23,42,0.34)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingBottom: '0.45rem',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
            {targetLayer && allConfigurableLayers.length > 1 && (
              <button
                type="button"
                onClick={() => onSelectSettingsLayer(null)}
                style={{
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#334155',
                  borderRadius: '8px',
                  padding: '2px 8px',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                → כל היומנים
              </button>
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ fontSize: '0.95rem', fontWeight: 900, color: '#0f172a' }}>
                  {targetLayer ? `${targetLayer.icon} ${targetLayer.title}` : '⚙️ הגדרות היומנים'}
                </span>
                <span
                  style={{
                    fontSize: '0.62rem',
                    background: '#eef2ff',
                    color: '#4338ca',
                    borderRadius: '5px',
                    padding: '1px 6px',
                    fontWeight: 800,
                  }}
                >
                  {APP_VERSION}
                </span>
              </div>
              {targetLayer && (
                <div style={{ fontSize: '0.71rem', color: '#64748b', fontWeight: 700, marginTop: '1px' }}>
                  {isParenting ? '👨‍👩‍👧‍👦 יומן גירושים / משמורת' : '📅 יומן רגיל'}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: '#f1f5f9',
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              cursor: 'pointer',
              fontWeight: 900,
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>

        {/* GLOBAL DEFAULT STARTUP VIEW SELECTOR (Shown on root settings screen) */}
        {!targetLayer && onChangeDefaultOpenMode && (
          <div
            style={{
              padding: '0.72rem 0.8rem',
              borderRadius: '14px',
              background: '#f8fafc',
              border: '1.5px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}
          >
            <label style={{ fontSize: '0.76rem', fontWeight: 900, color: '#0f172a' }}>
              🏠 ברירת מחדל בפתיחת היומן:
            </label>
            <select
              value={defaultOpenMode}
              onChange={(e) => onChangeDefaultOpenMode(e.target.value)}
              style={{
                width: '100%',
                padding: '0.52rem 0.65rem',
                borderRadius: '10px',
                border: '1.5px solid #c7d2fe',
                background: '#ffffff',
                color: '#1e293b',
                fontSize: '0.82rem',
                fontWeight: 800,
              }}
            >
              <option value="last">📌 היומן האחרון שפתחתי</option>
              <option value="all">✨ כל היומנים יחד</option>
              <option value="personal">🔒 היומן האישי שלי בלבד</option>
              {allConfigurableLayers.map((lay) => (
                <option key={lay.id} value={lay.id}>
                  {lay.icon} {lay.title} בלבד
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Dedicated Toggle for New Shared Event Confirmation Popup + Dana Readout (NEVER affects the 30-min-before meeting reminder!) */}
        <div
          style={{
            padding: '0.7rem 0.85rem',
            borderRadius: '14px',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a' }}>
              ✋ חלון קופץ + הקראה לאישור פגישות חדשות
            </div>
            <div style={{ fontSize: '0.68rem', color: '#64748b', lineHeight: 1.35, marginTop: '2px' }}>
              כששותף קובע לך פגישה חדשה ומבקש אישור. כיבוי משאיר רק התראה רגילה בוילון (אינו משנה את תזכורת 30 דק׳ לפני פגישה).
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={approvalPopupEnabled}
            onClick={handleToggleApprovalPopup}
            style={{
              width: '44px',
              height: '26px',
              borderRadius: '999px',
              border: 'none',
              background: approvalPopupEnabled ? '#10b981' : '#cbd5e1',
              position: 'relative',
              cursor: 'pointer',
              flexShrink: 0,
              transition: 'background 0.2s ease',
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: '3px',
                right: approvalPopupEnabled ? '3px' : '21px',
                width: '20px',
                height: '20px',
                borderRadius: '50%',
                background: '#ffffff',
                boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
                transition: 'right 0.2s ease',
              }}
            />
          </button>
        </div>

        {/* Separate Toggle: Enable/Mute Dana Voice Readout inside Calendar Popups */}
        <div
          style={{
            padding: '0.68rem 0.8rem',
            borderRadius: '14px',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a' }}>
              🔊 הקראה קולית של דנה בהתראות קופצות
            </div>
            <div style={{ fontSize: '0.68rem', color: '#64748b', lineHeight: 1.35, marginTop: '2px' }}>
              כיבוי מציג את חלונות האישור והעדכונים הדחופים בשקט, ללא הקראה קולית של דנה.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={approvalTtsEnabled}
            onClick={handleToggleApprovalTts}
            style={{
              width: '44px',
              height: '26px',
              borderRadius: '999px',
              border: 'none',
              background: approvalTtsEnabled ? '#10b981' : '#cbd5e1',
              position: 'relative',
              cursor: 'pointer',
              flexShrink: 0,
              transition: 'background 0.2s ease',
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: '3px',
                right: approvalTtsEnabled ? '3px' : '21px',
                width: '20px',
                height: '20px',
                borderRadius: '50%',
                background: '#ffffff',
                boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
                transition: 'right 0.2s ease',
              }}
            />
          </button>
        </div>

        {/* VIEW A: ZERO CONFIGURABLE LAYERS (Pure Personal Calendar) */}
        {allConfigurableLayers.length === 0 && (
          <div
            style={{
              padding: '0.95rem',
              borderRadius: '14px',
              background: '#faf5ff',
              border: '1px solid #ddd6fe',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#5b21b6' }}>
              🔒 כרגע קיים רק היומן האישי שלך
            </div>
            <div style={{ fontSize: '0.76rem', color: '#6b7280', lineHeight: 1.45 }}>
              היומן האישי פרטי לחלוטין ואינו דורש הגדרות. כדי ליצור יומן משותף, עבודה או יומן גירושים/משמורת — פתח את מסך היומנים.
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLayersDrawer();
              }}
              style={{
                padding: '0.56rem 0.9rem',
                borderRadius: '11px',
                border: 'none',
                background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              📚 פתח ניהול יומנים ושותפים
            </button>
          </div>
        )}

        {/* VIEW B: CALENDAR DIRECTORY (When 2+ calendars exist and no specific calendar was tapped) */}
        {allConfigurableLayers.length > 1 && !targetLayer && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <div style={{ fontSize: '0.76rem', color: '#475569', fontWeight: 700 }}>
              בחר איזה יומן תרצה להגדיר או לערוך:
            </div>
            {allConfigurableLayers.map((lay) => {
              const layIsParenting = lay.isStandalone ? lay.mode === 'parenting' : true;
              return (
                <button
                  key={lay.id}
                  type="button"
                  onClick={() => onSelectSettingsLayer(lay.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.7rem 0.82rem',
                    borderRadius: '13px',
                    border: '1.5px solid #e2e8f0',
                    background: '#f8fafc',
                    cursor: 'pointer',
                    textAlign: 'right',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                    <span
                      style={{
                        width: '12px',
                        height: '12px',
                        borderRadius: '50%',
                        background: lay.color,
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f172a' }}>
                        {lay.icon} {lay.title}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>
                        {layIsParenting ? '👨‍👩‍👧‍👦 יומן גירושים / משמורת' : '📅 יומן רגיל'}
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#4f46e5', flexShrink: 0 }}>
                    הגדר ←
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* VIEW C: SINGLE CALENDAR SETTINGS (No band-aid custody toggle inside regular calendars!) */}
        {targetLayer && (
          <>
            {isStandaloneOwner && isParenting && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.7rem 0.8rem',
                  borderRadius: '14px',
                  border: '1.5px solid #f472b6',
                  background: '#fdf2f8',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>
                    👨‍👩‍👧‍👦 יומן גירושים / משמורת פעיל
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600, marginTop: '2px' }}>
                    צביעת ימי אבא/אמא, החלפת ימים וחופשות
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isParenting}
                  disabled={togglingMode}
                  onClick={handleToggleParentingMode}
                  style={{
                    width: '48px',
                    height: '28px',
                    borderRadius: '999px',
                    border: 'none',
                    padding: '3px',
                    background: isParenting ? '#db2777' : '#cbd5e1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: isParenting ? 'flex-start' : 'flex-end',
                    cursor: togglingMode ? 'wait' : 'pointer',
                    transition: 'background 0.18s ease',
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      background: '#ffffff',
                      boxShadow: '0 2px 5px rgba(15,23,42,0.22)',
                    }}
                  />
                </button>
              </div>
            )}

            {/* Co-Parenting Management Actions (ONLY when Parenting Mode is ON!) */}
            {isParenting && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {[
                  {
                    icon: '⚙️',
                    label: 'הגדרות משפחה, ילדים וימים קבועים',
                    onClick: () => {
                      onClose();
                      onOpenFamilySetup(targetLayer.id);
                    },
                  },
                  {
                    icon: '🔄',
                    label: `יומן החלפות ותיעוד${pendingSwapsCount > 0 ? ` (${pendingSwapsCount})` : ''}`,
                    onClick: () => {
                      onClose();
                      onOpenSwapsDrawer(targetLayer.id);
                    },
                  },
                  {
                    icon: '🏅',
                    label: 'חוגים, חופשות ותקופות מיוחדות',
                    onClick: () => {
                      onClose();
                      onOpenLifeDrawer(targetLayer.id);
                    },
                  },
                  {
                    icon: '📅',
                    label: 'החלפה לפי תאריכים (ידני / טווח)',
                    onClick: () => {
                      onClose();
                      onOpenManualSwap(targetLayer.id);
                    },
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    style={{
                      padding: '0.64rem 0.8rem',
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      background: '#f8fafc',
                      color: '#0f172a',
                      fontWeight: 800,
                      fontSize: '0.83rem',
                      textAlign: 'right',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.55rem',
                    }}
                  >
                    <span>{item.icon}</span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Teen / Kids Mode Toggle & Reward Goal (ONLY shown to kids in calendar — keeps parent calendar 100% clean!) */}
            {isStandaloneOwner && onUpdateStandaloneLayer && targetLayer && (
              <div
                style={{
                  padding: '0.85rem 0.9rem',
                  borderRadius: '16px',
                  border: `1.5px solid ${targetLayer.isKidsLayer ? '#a78bfa' : '#e2e8f0'}`,
                  background: targetLayer.isKidsLayer
                    ? 'linear-gradient(135deg, #f5f3ff 0%, #eff6ff 100%)'
                    : '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.65rem' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 900, fontSize: '0.86rem', color: targetLayer.isKidsLayer ? '#5b21b6' : '#0f172a' }}>
                      🎮 מצב יומן ילדים / נוער
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#64748b', lineHeight: 1.35, marginTop: '2px' }}>
                      מופעל לילדים בלבד (לא משנה את תצוגת ההורה): רצף יומי 🔥, נקודות על סימון ✓ ואישור פגישות, ופרס בהגעה ליעד 🏆.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(targetLayer.isKidsLayer)}
                    disabled={savingKids}
                    onClick={async () => {
                      if (!targetLayer.standaloneLayerId) return;
                      setSavingKids(true);
                      try {
                        await onUpdateStandaloneLayer(targetLayer.standaloneLayerId, {
                          isKidsLayer: !targetLayer.isKidsLayer,
                          kidsRewardGoalXp: kidsGoalXp,
                          kidsRewardTitle: kidsRewardText.trim() || 'פיצה משפחתית 🍕',
                        });
                      } finally {
                        setSavingKids(false);
                      }
                    }}
                    style={{
                      width: '48px',
                      height: '28px',
                      borderRadius: '999px',
                      border: 'none',
                      padding: '3px',
                      background: targetLayer.isKidsLayer ? '#7c3aed' : '#cbd5e1',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: targetLayer.isKidsLayer ? 'flex-start' : 'flex-end',
                      cursor: savingKids ? 'wait' : 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        background: '#ffffff',
                        boxShadow: '0 2px 5px rgba(15,23,42,0.22)',
                      }}
                    />
                  </button>
                </div>

                {targetLayer.isKidsLayer && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', borderTop: '1px solid #ddd6fe', paddingTop: '0.6rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#4c1d95' }}>
                      ⭐ יעד נקודות לפרס (סימון משימה = 10 נק׳ • אישור פגישה = 15 נק׳):
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {[100, 200, 300, 500].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setKidsGoalXp(val)}
                          style={{
                            padding: '0.34rem 0.68rem',
                            borderRadius: '999px',
                            border: kidsGoalXp === val ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                            background: kidsGoalXp === val ? '#7c3aed' : '#ffffff',
                            color: kidsGoalXp === val ? '#ffffff' : '#334155',
                            fontWeight: 800,
                            fontSize: '0.74rem',
                            cursor: 'pointer',
                          }}
                        >
                          {val} נק׳
                        </button>
                      ))}
                    </div>

                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#4c1d95', marginTop: '2px' }}>
                      🏆 הפרס המוסכם:
                    </div>
                    <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                      {['פיצה משפחתית 🍕', 'סרט 🎬', 'שעה מסך בונוס 🎮', 'גלידה 🍦'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setKidsRewardText(preset)}
                          style={{
                            padding: '3px 8px',
                            borderRadius: '999px',
                            border: '1px solid #c4b5fd',
                            background: kidsRewardText === preset ? '#ede9fe' : '#ffffff',
                            color: '#5b21b6',
                            fontWeight: 700,
                            fontSize: '0.7rem',
                            cursor: 'pointer',
                          }}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <input
                        type="text"
                        value={kidsRewardText}
                        onChange={(e) => setKidsRewardText(e.target.value)}
                        placeholder="כתוב פרס מוסכם..."
                        style={{
                          flex: 1,
                          padding: '0.48rem 0.68rem',
                          borderRadius: '10px',
                          border: '1px solid #c4b5fd',
                          background: '#ffffff',
                          fontSize: '0.8rem',
                          color: '#0f172a',
                        }}
                      />
                      <button
                        type="button"
                        disabled={savingKids}
                        onClick={async () => {
                          if (!targetLayer.standaloneLayerId) return;
                          setSavingKids(true);
                          try {
                            await onUpdateStandaloneLayer(targetLayer.standaloneLayerId, {
                              isKidsLayer: true,
                              kidsRewardGoalXp: kidsGoalXp,
                              kidsRewardTitle: kidsRewardText.trim() || 'פיצה משפחתית 🍕',
                            });
                          } finally {
                            setSavingKids(false);
                          }
                        }}
                        style={{
                          padding: '0.48rem 0.85rem',
                          borderRadius: '10px',
                          border: 'none',
                          background: '#7c3aed',
                          color: '#ffffff',
                          fontWeight: 800,
                          fontSize: '0.78rem',
                          cursor: savingKids ? 'wait' : 'pointer',
                        }}
                      >
                        {savingKids ? '...' : 'שמור'}
                      </button>
                    </div>

                    {targetLayer.kidsProgressByUser && Object.keys(targetLayer.kidsProgressByUser).length > 0 && (
                      <div style={{ background: '#ffffff', borderRadius: '10px', padding: '0.5rem 0.65rem', border: '1px solid #e9d5ff', fontSize: '0.72rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                        <div style={{ fontWeight: 900, color: '#5b21b6' }}>📊 התקדמות הילדים בשכבה:</div>
                        {Object.entries(targetLayer.kidsProgressByUser).map(([kidUid, prog]) => {
                          const memberName = targetLayer.members?.find((m) => m.id === kidUid)?.name || 'ילד/ה';
                          return (
                            <div key={kidUid} style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                              <span>{memberName}</span>
                              <span>🔥 {prog.streakDays} ימים • ⭐ {prog.xp}/{kidsGoalXp} נק׳</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Clean Layer Appearance Editor (Name, Icon, Color) for Standalone Owners */}
            {isStandaloneOwner && (
              <form
                onSubmit={handleSaveLayerMeta}
                style={{
                  padding: '0.75rem',
                  borderRadius: '14px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#334155' }}>
                  🎨 שם, אייקון וצבע היומן
                </div>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="שם היומן..."
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.68rem',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.84rem',
                    boxSizing: 'border-box',
                    background: '#ffffff',
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: '0.24rem' }}>
                    {LAYER_ICONS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setEditIcon(em)}
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '8px',
                          border: editIcon === em ? '2px solid #4f46e5' : '1px solid #e2e8f0',
                          background: editIcon === em ? '#eef2ff' : '#ffffff',
                          cursor: 'pointer',
                          fontSize: '0.86rem',
                        }}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: '0.26rem' }}>
                    {LAYER_SWATCHES.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setEditColor(col)}
                        style={{
                          width: '20px',
                          height: '20px',
                          borderRadius: '50%',
                          background: col,
                          border: editColor === col ? '2.5px solid #0f172a' : '2px solid #ffffff',
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                </div>
                {hasUnsavedMetaChanges && (
                  <button
                    type="submit"
                    disabled={savingMeta || !editTitle.trim()}
                    style={{
                      width: '100%',
                      padding: '0.54rem',
                      borderRadius: '10px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.82rem',
                      cursor: savingMeta ? 'wait' : 'pointer',
                    }}
                  >
                    {savingMeta ? '⏳ שומר...' : '💾 שמור שינויים'}
                  </button>
                )}
              </form>
            )}

            {!isParenting && !isStandaloneOwner && (
              <div
                style={{
                  padding: '0.8rem',
                  borderRadius: '12px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  fontSize: '0.78rem',
                  color: '#475569',
                  textAlign: 'center',
                  fontWeight: 700,
                }}
              >
                שכבה זו מנוהלת על ידי בעל השכבה.
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body
  );
};
