'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { APP_VERSION } from '@/constants/version';
import type { CalendarMode } from '@/types/calendar';
import type { CalendarLayerDescriptor } from './CalendarLayersDrawer';

const LAYER_ICONS = ['📅', '👨‍👩‍👧‍👦', '💼', '🏗️', '🏋️', '🎓', '❤️', '✈️'];
const LAYER_SWATCHES = ['#4f46e5', '#059669', '#db2777', '#ea580c', '#0284c7', '#7c3aed', '#ca8a04'];

interface CalendarSettingsSheetProps {
  configurableLayers: CalendarLayerDescriptor[];
  activeHostId: string | null;
  effectiveMode: CalendarMode;
  pendingSwapsCount: number;
  onSelectHostId: (hostId: string) => void;
  onUpdateStandaloneLayer?: (
    standaloneLayerId: string,
    patch: { title: string; icon: string; color: string; mode: 'parenting' | 'general' }
  ) => Promise<void>;
  onOpenFamilySetup: () => void;
  onOpenSwapsDrawer: () => void;
  onOpenLifeDrawer: () => void;
  onOpenManualSwap: () => void;
  onOpenLayersDrawer: () => void;
  onClose: () => void;
}

/**
 * Mode-Aware, Multi-Layer Calendar Settings Sheet (Rule 13 Modular UI).
 * - Never shows divorce/custody settings for General or Personal layers.
 * - Lets users pick WHICH checked layer they are configuring when multiple layers are active.
 * - Lets owners edit any standalone layer's name, icon, color, and mode (General <-> Co-Parenting).
 */
export const CalendarSettingsSheet: React.FC<CalendarSettingsSheetProps> = ({
  configurableLayers,
  activeHostId,
  effectiveMode,
  pendingSwapsCount,
  onSelectHostId,
  onUpdateStandaloneLayer,
  onOpenFamilySetup,
  onOpenSwapsDrawer,
  onOpenLifeDrawer,
  onOpenManualSwap,
  onOpenLayersDrawer,
  onClose,
}) => {
  const activeLayer = configurableLayers.find((l) => l.id === activeHostId) || null;
  const isParenting = Boolean(activeLayer && effectiveMode === 'parenting');
  const isStandaloneOwner = Boolean(activeLayer?.isStandalone && activeLayer?.isOwner && activeLayer?.standaloneLayerId);

  const [showEditLayer, setShowEditLayer] = useState(false);
  const [editTitle, setEditTitle] = useState(activeLayer?.title || '');
  const [editIcon, setEditIcon] = useState(activeLayer?.icon || '📅');
  const [editColor, setEditColor] = useState(activeLayer?.color || '#4f46e5');
  const [editMode, setEditMode] = useState<'general' | 'parenting'>(activeLayer?.mode || 'general');
  const [savingLayer, setSavingLayer] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);

  useEffect(() => {
    setEditTitle(activeLayer?.title || '');
    setEditIcon(activeLayer?.icon || '📅');
    setEditColor(activeLayer?.color || '#4f46e5');
    setEditMode(activeLayer?.mode || 'general');
    // For a general standalone layer, open the edit panel automatically so the sheet is immediately useful!
    setShowEditLayer(Boolean(activeLayer?.isStandalone && activeLayer?.isOwner && effectiveMode !== 'parenting'));
  }, [activeLayer?.id, activeLayer?.title, activeLayer?.icon, activeLayer?.color, activeLayer?.mode, activeLayer?.isStandalone, activeLayer?.isOwner, effectiveMode]);

  if (typeof document === 'undefined') return null;

  const handleInstantModeSwitch = async (targetMode: 'general' | 'parenting') => {
    if (!activeLayer?.standaloneLayerId || !onUpdateStandaloneLayer || switchingMode) return;
    if (editMode === targetMode && (targetMode === 'parenting') === isParenting) return;
    setEditMode(targetMode);
    setSwitchingMode(true);
    try {
      await onUpdateStandaloneLayer(activeLayer.standaloneLayerId, {
        title: (editTitle || activeLayer.title).trim() || activeLayer.title,
        icon: editIcon || activeLayer.icon,
        color: editColor || activeLayer.color,
        mode: targetMode,
      });
    } finally {
      setSwitchingMode(false);
    }
  };

  const handleSaveLayerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLayer?.standaloneLayerId || !onUpdateStandaloneLayer || !editTitle.trim()) return;
    setSavingLayer(true);
    try {
      await onUpdateStandaloneLayer(activeLayer.standaloneLayerId, {
        title: editTitle.trim(),
        icon: editIcon,
        color: editColor,
        mode: editMode,
      });
      if (editMode === 'general') {
        onClose();
      } else {
        setShowEditLayer(false);
      }
    } finally {
      setSavingLayer(false);
    }
  };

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
          gap: '0.55rem',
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
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span style={{ fontSize: '0.96rem', fontWeight: 900, color: '#0f172a' }}>
                ⚙️ הגדרות לוח השנה
              </span>
              <span
                style={{
                  fontSize: '0.64rem',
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
            {activeLayer && (
              <div style={{ fontSize: '0.73rem', color: activeLayer.color || '#4f46e5', fontWeight: 800, marginTop: '2px' }}>
                {activeLayer.icon} {activeLayer.title} • {isParenting ? 'הורות משותפת' : 'שכבה כללית'}
              </div>
            )}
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
            }}
          >
            ✕
          </button>
        </div>

        {/* Explicit Layer Picker when 2+ configurable layers are checked */}
        {configurableLayers.length > 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#64748b' }}>
              בחר איזו שכבה להגדיר:
            </span>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              {configurableLayers.map((lay) => {
                const selected = lay.id === activeHostId;
                return (
                  <button
                    key={lay.id}
                    type="button"
                    onClick={() => onSelectHostId(lay.id)}
                    style={{
                      padding: '0.34rem 0.65rem',
                      borderRadius: '999px',
                      border: selected ? `2px solid ${lay.color}` : '1px solid #cbd5e1',
                      background: selected ? `${lay.color}18` : '#f8fafc',
                      color: selected ? '#0f172a' : '#475569',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {lay.icon} {lay.title}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* CASE 1: Pure Personal Calendar (no standalone/space layer checked) */}
        {!activeLayer && (
          <div
            style={{
              padding: '0.9rem',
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
              🔒 אתה צופה כרגע ביומן האישי שלך בלבד
            </div>
            <div style={{ fontSize: '0.76rem', color: '#6b7280', lineHeight: 1.45 }}>
              היומן האישי פרטי לחלוטין ואינו דורש הגדרות נוספות. כדי להוסיף שכבה משותפת, שותפים או הורות משותפת — פתח את מסך השכבות.
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLayersDrawer();
              }}
              style={{
                padding: '0.55rem 0.9rem',
                borderRadius: '11px',
                border: 'none',
                background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              📚 פתח ניהול שכבות ושותפים
            </button>
          </div>
        )}

        {/* ALWAYS-VISIBLE 1-TAP LAYER MODE SWITCHER (General <-> Co-Parenting — never gets stuck!) */}
        {isStandaloneOwner && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#64748b' }}>
              סוג השכבה (מעבר מיידי בלחיצה):
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
              <button
                type="button"
                disabled={switchingMode}
                onClick={() => handleInstantModeSwitch('general')}
                style={{
                  padding: '0.48rem 0.5rem',
                  borderRadius: '10px',
                  border: !isParenting ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                  background: !isParenting ? '#eef2ff' : '#ffffff',
                  color: !isParenting ? '#3730a3' : '#475569',
                  fontSize: '0.76rem',
                  fontWeight: 900,
                  cursor: switchingMode ? 'wait' : 'pointer',
                }}
              >
                📅 שכבה כללית / פרויקט
              </button>
              <button
                type="button"
                disabled={switchingMode}
                onClick={() => handleInstantModeSwitch('parenting')}
                style={{
                  padding: '0.48rem 0.5rem',
                  borderRadius: '10px',
                  border: isParenting ? '2px solid #db2777' : '1px solid #cbd5e1',
                  background: isParenting ? '#fdf2f8' : '#ffffff',
                  color: isParenting ? '#9d174d' : '#475569',
                  fontSize: '0.76rem',
                  fontWeight: 900,
                  cursor: switchingMode ? 'wait' : 'pointer',
                }}
              >
                👨‍👩‍👧‍👦 הורות משותפת / גירושים
              </button>
            </div>
          </div>
        )}

        {/* CASE 2: Co-Parenting Layer -> Full Custody / Swaps / Holidays Controls */}
        {isParenting && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.42rem' }}>
            {[
              {
                icon: '⚙️',
                label: 'הגדרות משפחה, ילדים וימים קבועים',
                onClick: () => {
                  onClose();
                  onOpenFamilySetup();
                },
              },
              {
                icon: '🔄',
                label: `יומן החלפות ותיעוד${pendingSwapsCount > 0 ? ` (${pendingSwapsCount})` : ''}`,
                onClick: () => {
                  onClose();
                  onOpenSwapsDrawer();
                },
              },
              {
                icon: '🏅',
                label: 'חוגים, חופשות ותקופות מיוחדות',
                onClick: () => {
                  onClose();
                  onOpenLifeDrawer();
                },
              },
              {
                icon: '📅',
                label: 'החלפה לפי תאריכים (ידני / טווח)',
                onClick: () => {
                  onClose();
                  onOpenManualSwap();
                },
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                style={{
                  padding: '0.66rem 0.8rem',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  color: '#0f172a',
                  fontWeight: 800,
                  fontSize: '0.84rem',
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

            {isStandaloneOwner && (
              <button
                type="button"
                onClick={() => setShowEditLayer((v) => !v)}
                style={{
                  padding: '0.56rem 0.8rem',
                  borderRadius: '11px',
                  border: '1px dashed #94a3b8',
                  background: '#ffffff',
                  color: '#475569',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                {showEditLayer ? '✕ סגור עריכת פרטי שכבה' : '✏️ ערוך שם, צבע, אייקון או סוג שכבה'}
              </button>
            )}
          </div>
        )}

        {/* CASE 3: Edit Standalone Layer Form (Shown automatically for General Layers, or on toggle for Parenting Layers) */}
        {isStandaloneOwner && showEditLayer && (
          <form
            onSubmit={handleSaveLayerEdit}
            style={{
              padding: '0.78rem',
              borderRadius: '14px',
              background: '#f8fafc',
              border: '1.5px solid #cbd5e1',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.58rem',
            }}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a' }}>
              ✏️ עריכת השכבה
            </div>
            <input
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="שם השכבה..."
              style={{
                width: '100%',
                padding: '0.52rem 0.7rem',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                fontSize: '0.84rem',
                boxSizing: 'border-box',
              }}
            />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: '0.25rem' }}>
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
                      fontSize: '0.88rem',
                    }}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '0.28rem' }}>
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

            <button
              type="submit"
              disabled={savingLayer || !editTitle.trim()}
              style={{
                width: '100%',
                padding: '0.58rem',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.84rem',
                cursor: savingLayer ? 'wait' : 'pointer',
              }}
            >
              {savingLayer ? '⏳ שומר...' : '💾 שמור הגדרות שכבה'}
            </button>
          </form>
        )}

        {/* Non-owner viewing a general standalone layer */}
        {activeLayer && !isParenting && !isStandaloneOwner && (
          <div
            style={{
              padding: '0.85rem',
              borderRadius: '13px',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              fontSize: '0.78rem',
              color: '#475569',
              textAlign: 'center',
              fontWeight: 700,
            }}
          >
            שכבה זו היא שכבה כללית — רק בעל השכבה יכול לערוך את הגדרותיה.
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
