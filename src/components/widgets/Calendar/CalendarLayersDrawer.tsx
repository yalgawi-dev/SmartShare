'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import type { CalendarLayerMember, KidsLayerProgress, KidsMemberGoalOverride } from '@/services/calendarLayerService';

export interface CalendarLayerDescriptor {
  id: string; // 'personal', 'layer:<layerId>', or spaceId
  title: string;
  color: string;
  icon: string;
  isPersonal?: boolean;
  isStandalone?: boolean;
  isCurrentSpace?: boolean;
  standaloneLayerId?: string;
  mode?: 'parenting' | 'general';
  enableTaskAssignee?: boolean;
  autoRolloverIncompleteTasks?: boolean;
  isKidsLayer?: boolean;
  kidsRewardGoalXp?: number;
  kidsRewardTitle?: string;
  kidsRewardDeadline?: string;
  kidsRequireParentApproval?: boolean;
  kidsXpRules?: { task?: number; homework?: number; lesson?: number };
  kidsOverridesByUser?: Record<string, KidsMemberGoalOverride>;
  kidsProgressByUser?: Record<string, KidsLayerProgress>;
  isOwner?: boolean;
  inviteCode?: string;
  members?: CalendarLayerMember[];
  partnerNames: string[];
  /** Space calendar-only external guests (NO access to Space/Vault/Finance!) */
  calendarGuests?: Array<{ id: string; name: string; phone?: string }>;
  spaceMemberIds?: string[];
  /** True when the current user is ONLY an external calendar guest on this Space */
  isCalendarGuestOnly?: boolean;
  /** Daily Brain Quest (Study Challenge) settings */
  kidsStudyEnabled?: boolean;
  kidsStudyGrade?: 'g1_2' | 'g3_4' | 'g5_6' | 'g7_9' | 'g10_12';
  kidsStudySubject?: 'math' | 'english' | 'hebrew' | 'mix';
  kidsStudyQuestionCount?: 3 | 5;
  kidsFocusUnitId?: string;
  kidsFocusUnitIds?: string[];
  kidsCustomVocab?: Array<{ en: string; he: string }>;
  eventCount: number;
}

interface CalendarLayersDrawerProps {
  layers: CalendarLayerDescriptor[];
  selectedLayerIds: string[];
  currentUserId?: string;
  onToggleLayer: (layerId: string) => void;
  onSelectAll: () => void;
  onSelectOnlyCurrent: () => void;
  onCreateStandaloneLayer?: (input: {
    title: string;
    icon: string;
    color: string;
    mode: 'parenting' | 'general';
  }) => Promise<void>;
  onRemoveLayerPartner?: (standaloneLayerId: string, partnerId: string) => Promise<void>;
  onAddDirectPartner?: (standaloneLayerId: string, partner: { id: string; name: string; phone?: string }) => Promise<void>;
  onAddSpaceCalendarGuest?: (spaceId: string, partner: { id: string; name: string; phone?: string }) => Promise<void>;
  onRemoveSpaceCalendarGuest?: (spaceId: string, guestId: string) => Promise<void>;
  onEnsureSpaceCalendarInvite?: (spaceId: string) => Promise<string>;
  knownContacts?: Array<{ id: string; name: string; phone?: string }>;
  onDeleteStandaloneLayer?: (standaloneLayerId: string) => Promise<void>;
  onOpenLayerSettings?: (layerId: string) => void;
  onOpenKidsQuickSetup?: () => void;
  onOpenClassHub?: () => void;
  defaultOpenMode?: string;
  onSetDefaultOpenMode?: (mode: string) => void;
  onClose: () => void;
}

const LAYER_ICONS = ['📅', '👨‍👩‍👧‍👦', '💼', '🏗️', '🏋️', '🎓', '❤️', '✈️'];
const LAYER_SWATCHES = ['#4f46e5', '#059669', '#db2777', '#ea580c', '#0284c7', '#7c3aed', '#ca8a04'];

/**
 * Multi-Select Standalone Calendar Layers & Partners Manager.
 * Lets users create unlimited independent Calendar Layers (Personal, Co-Parenting/Divorce, Work, Projects)
 * and invite different partners to each layer — completely independent of Spaces!
 */
export const CalendarLayersDrawer: React.FC<CalendarLayersDrawerProps> = ({
  layers,
  selectedLayerIds,
  currentUserId,
  onToggleLayer,
  onCreateStandaloneLayer,
  onRemoveLayerPartner,
  onAddDirectPartner,
  onAddSpaceCalendarGuest,
  onRemoveSpaceCalendarGuest,
  onEnsureSpaceCalendarInvite,
  knownContacts = [],
  onDeleteStandaloneLayer,
  onOpenLayerSettings,
  onOpenKidsQuickSetup,
  onOpenClassHub,
  defaultOpenMode,
  onSetDefaultOpenMode,
  onClose,
}) => {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newIcon, setNewIcon] = useState('📅');
  const [newColor, setNewColor] = useState('#4f46e5');
  const [newMode, setNewMode] = useState<'general' | 'parenting'>('general');
  const [creating, setCreating] = useState(false);
  const [expandedPartnersLayerId, setExpandedPartnersLayerId] = useState<string | null>(null);
  const [copiedLayerId, setCopiedLayerId] = useState<string | null>(null);

  if (typeof document === 'undefined') return null;

  const validSelectedCount = layers.filter((l) => selectedLayerIds.includes(l.id)).length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !onCreateStandaloneLayer) return;
    setCreating(true);
    try {
      await onCreateStandaloneLayer({
        title: newTitle.trim(),
        icon: newIcon,
        color: newColor,
        mode: newMode,
      });
      setNewTitle('');
      setShowCreateForm(false);
    } finally {
      setCreating(false);
    }
  };

  const buildLayerInviteUrl = (inviteCode: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://smart-share-tvwn-delta.vercel.app';
    return `${origin}/calendar?joinLayer=${encodeURIComponent(inviteCode)}`;
  };

  const buildSpaceCalInviteUrl = (inviteCode: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://smart-share-tvwn-delta.vercel.app';
    return `${origin}/calendar?joinSpaceCal=${encodeURIComponent(inviteCode)}`;
  };

  const handleCopySpaceCalInvite = async (layer: CalendarLayerDescriptor) => {
    let code = layer.inviteCode;
    if (!code && onEnsureSpaceCalendarInvite) {
      code = await onEnsureSpaceCalendarInvite(layer.id);
    }
    if (!code) return;
    const url = buildSpaceCalInviteUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLayerId(layer.id);
      setTimeout(() => setCopiedLayerId((cur) => (cur === layer.id ? null : cur)), 2500);
    } catch {
      window.prompt('העתק קישור הצטרפות ליומן בלבד:', url);
    }
  };

  const handleWhatsAppSpaceCalInvite = async (layer: CalendarLayerDescriptor) => {
    let code = layer.inviteCode;
    if (!code && onEnsureSpaceCalendarInvite) {
      code = await onEnsureSpaceCalendarInvite(layer.id);
    }
    if (!code) return;
    const url = buildSpaceCalInviteUrl(code);
    const msg = `היי! הזמנתי אותך לצפות ולהשתתף ביומן "${layer.icon} ${layer.title}" באפליקציית MySpace (גישה ליומן בלבד).\nלחץ כאן להצטרפות ישירה:\n${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleCopyInvite = async (layer: CalendarLayerDescriptor) => {
    if (!layer.inviteCode) return;
    const url = buildLayerInviteUrl(layer.inviteCode);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLayerId(layer.id);
      setTimeout(() => setCopiedLayerId((cur) => (cur === layer.id ? null : cur)), 2500);
    } catch {
      window.prompt('העתק קישור הצטרפות לשכבת היומן:', url);
    }
  };

  const handleWhatsAppInvite = (layer: CalendarLayerDescriptor) => {
    if (!layer.inviteCode) return;
    const url = buildLayerInviteUrl(layer.inviteCode);
    const msg = `היי! הזמנתי אותך להצטרף לשכבת היומן "${layer.icon} ${layer.title}" באפליקציית MySpace.\nלחץ כאן להצטרפות ישירה:\n${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999999,
        background: 'rgba(15, 23, 42, 0.56)',
        backdropFilter: 'blur(3px)',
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
          maxWidth: '470px',
          maxHeight: '86dvh',
          background: '#ffffff',
          borderRadius: '22px',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 60px rgba(15,23,42,0.34)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '0.9rem 1.05rem',
            borderBottom: '1px solid #e2e8f0',
            background: 'linear-gradient(135deg, #f8fafc, #eef2ff)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 900, color: '#0f172a' }}>
              📚 היומנים שלי והשותפים
            </h3>
            <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 600 }}>
              צור יומנים נפרדים (גירושים, ילדים, עבודה) ושתף כל יומן עם השותפים שלו
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: '#ffffff',
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              cursor: 'pointer',
              color: '#475569',
              fontWeight: 900,
              boxShadow: '0 2px 6px rgba(0,0,0,0.08)',
            }}
          >
            ✕
          </button>
        </div>

        {/* Apple 20-Second Family Kids Setup + Class Hub Shortcuts */}
        {(onOpenKidsQuickSetup || onOpenClassHub) && (
          <div style={{ padding: '0.65rem 1rem 0', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {onOpenKidsQuickSetup && (
              <button
                type="button"
                onClick={onOpenKidsQuickSetup}
                style={{
                  width: '100%',
                  padding: '0.66rem 0.85rem',
                  borderRadius: '13px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.83rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  boxShadow: '0 6px 16px rgba(79,70,229,0.22)',
                }}
              >
                <span>🎓 הוסף יומן למידה ומשחק לילד (20 שנ׳)</span>
                <span>➕</span>
              </button>
            )}
            {onOpenClassHub && (
              <button
                type="button"
                onClick={onOpenClassHub}
                style={{
                  width: '100%',
                  padding: '0.62rem 0.85rem',
                  borderRadius: '13px',
                  border: '1.5px solid #10b981',
                  background: 'linear-gradient(135deg, #ecfdf5, #f0fdf4)',
                  color: '#065f46',
                  fontWeight: 900,
                  fontSize: '0.83rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>🏫 מרכז כיתות ומורים (קוד כיתה / לוח מבחנים)</span>
                <span>‹</span>
              </button>
            )}
          </div>
        )}

        {/* Add New Standalone Layer Action */}
        {onCreateStandaloneLayer && (
          <div style={{ padding: '0.65rem 1rem 0.2rem' }}>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              style={{
                width: '100%',
                padding: '0.56rem 0.75rem',
                borderRadius: '11px',
                border: '1.5px dashed #4f46e5',
                background: showCreateForm ? '#e0e7ff' : '#eef2ff',
                color: '#3730a3',
                fontSize: '0.82rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              {showCreateForm ? '← חזור לרשימת היומנים' : '➕ צור יומן חדש'}
            </button>
          </div>
        )}

        {/* Scrollable Body: either Clean Create Form OR Calendars Checklist + Per-Calendar Partners */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '0.65rem 1rem 1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
        {showCreateForm ? (
          <form
            onSubmit={handleCreate}
            style={{
              padding: '0.85rem',
              borderRadius: '14px',
              background: '#f8fafc',
              border: '1.5px solid #c7d2fe',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            <div style={{ fontSize: '0.74rem', color: '#15803d', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '9px', padding: '0.45rem 0.65rem', fontWeight: 700 }}>
              🔒 שכבה חדשה היא פרטית שלך בלבד — אף שותף אחר לא רואה אותה עד שתזמין אותו אליה במפורש.
            </div>
            <input
              type="text"
              required
              placeholder="שם היומן (למשל: יומן גירושים, איתי והילי, עבודה)..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              style={{
                width: '100%',
                padding: '0.55rem 0.7rem',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                fontSize: '0.84rem',
                boxSizing: 'border-box',
              }}
            />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
              <button
                type="button"
                onClick={() => setNewMode('general')}
                style={{
                  padding: '0.42rem',
                  borderRadius: '9px',
                  border: newMode === 'general' ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                  background: newMode === 'general' ? '#eef2ff' : '#ffffff',
                  color: newMode === 'general' ? '#3730a3' : '#475569',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                📅 שכבה כללית / פרויקט
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewMode('parenting');
                  setNewIcon('👨‍👩‍👧‍👦');
                }}
                style={{
                  padding: '0.42rem',
                  borderRadius: '9px',
                  border: newMode === 'parenting' ? '2px solid #db2777' : '1px solid #cbd5e1',
                  background: newMode === 'parenting' ? '#fdf2f8' : '#ffffff',
                  color: newMode === 'parenting' ? '#9d174d' : '#475569',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                👨‍👩‍👧‍👦 הורות משותפת / גירושים
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: '0.25rem' }}>
                {LAYER_ICONS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setNewIcon(em)}
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '8px',
                      border: newIcon === em ? '2px solid #4f46e5' : '1px solid #e2e8f0',
                      background: newIcon === em ? '#eef2ff' : '#ffffff',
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
                    onClick={() => setNewColor(col)}
                    style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: col,
                      border: newColor === col ? '2.5px solid #0f172a' : '2px solid #ffffff',
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={creating || !newTitle.trim()}
              style={{
                width: '100%',
                padding: '0.56rem',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.84rem',
                cursor: creating ? 'wait' : 'pointer',
              }}
            >
              {creating ? '⏳ יוצר יומן...' : '✅ צור יומן'}
            </button>
          </form>
        ) : (
          layers.map((layer) => {
            const checked = selectedLayerIds.includes(layer.id);
            const isPartnersOpen = expandedPartnersLayerId === layer.id;
            const partnersList = layer.members || [];
            const externalPartners = partnersList.filter(
              (m) => m.role !== 'owner' && m.id !== currentUserId
            );

            return (
              <div
                key={layer.id}
                style={{
                  flexShrink: 0,
                  borderRadius: '14px',
                  border: checked ? `2px solid ${layer.color}` : '1.5px solid #e2e8f0',
                  background: checked ? `${layer.color}0d` : '#ffffff',
                  transition: 'all 0.14s ease',
                }}
              >
                {/* Clean 2-Row Card Layout — ZERO vertical text squishing! */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                    padding: '0.68rem 0.82rem',
                  }}
                >
                  {/* Row 1: Checkbox + Color Dot + Full-Width Title + Event Count */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleLayer(layer.id)}
                        style={{
                          width: '18px',
                          height: '18px',
                          accentColor: layer.color,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          width: '11px',
                          height: '11px',
                          borderRadius: '50%',
                          background: layer.color,
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ fontSize: '0.9rem', fontWeight: 900, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {layer.icon} {layer.title}
                      </span>
                      {layer.isCurrentSpace && (
                        <span style={{ fontSize: '0.6rem', background: '#dbeafe', color: '#1d4ed8', padding: '1px 6px', borderRadius: '999px', fontWeight: 800, flexShrink: 0 }}>
                          מרחב נוכחי
                        </span>
                      )}
                    </label>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 900,
                        color: checked ? layer.color : '#64748b',
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '999px',
                        padding: '2px 8px',
                        flexShrink: 0,
                      }}
                    >
                      {layer.eventCount}
                    </span>
                  </div>

                  {/* Row 2: Clean Subtitle + Action Pills */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.45rem', paddingRight: '1.65rem' }}>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {layer.isPersonal
                        ? '🔒 פרטי לחלוטין'
                        : layer.partnerNames.length > 0
                          ? `👥 ${layer.partnerNames.join(', ')}`
                          : 'ללא שותפים נוספים'}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', flexShrink: 0 }}>
                      {onSetDefaultOpenMode && (
                        <button
                          type="button"
                          onClick={() => onSetDefaultOpenMode(defaultOpenMode === layer.id ? 'all' : layer.id)}
                          title={defaultOpenMode === layer.id ? 'ברירת מחדל בפתיחה (לחץ לביטול)' : `קבע את "${layer.title}" כברירת מחדל בפתיחה`}
                          style={{
                            border: defaultOpenMode === layer.id ? '1.5px solid #f59e0b' : '1px solid #e2e8f0',
                            background: defaultOpenMode === layer.id ? '#fef3c7' : '#ffffff',
                            color: defaultOpenMode === layer.id ? '#d97706' : '#94a3b8',
                            borderRadius: '8px',
                            width: '28px',
                            height: '26px',
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {defaultOpenMode === layer.id ? '⭐' : '☆'}
                        </button>
                      )}
                      {!layer.isPersonal && onOpenLayerSettings && (
                        <button
                          type="button"
                          onClick={() => onOpenLayerSettings(layer.id)}
                          title={`הגדרות ${layer.title}`}
                          style={{
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#334155',
                            borderRadius: '8px',
                            width: '28px',
                            height: '26px',
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          ⚙️
                        </button>
                      )}
                      {!layer.isPersonal && (
                        <button
                          type="button"
                          onClick={() => setExpandedPartnersLayerId(isPartnersOpen ? null : layer.id)}
                          style={{
                            border: '1px solid #c7d2fe',
                            background: isPartnersOpen ? '#4f46e5' : '#eef2ff',
                            color: isPartnersOpen ? '#ffffff' : '#3730a3',
                            borderRadius: '8px',
                            padding: '3px 8px',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {layer.isStandalone
                            ? (externalPartners.length > 0 ? `👥 שותפים (${externalPartners.length})` : '👥 הזמן שותף')
                            : layer.isCalendarGuestOnly
                              ? '📅 אורח ביומן'
                              : (() => {
                                  const totalP = layer.partnerNames.length + (layer.calendarGuests?.length || 0);
                                  return totalP > 0 ? `👥 שותפים (${totalP})` : '👥 שותפים';
                                })()}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Inline Per-Calendar Partners Manager (Space-linked calendar: Space Members + Calendar-Only External Guests!) */}
                {!layer.isStandalone && !layer.isPersonal && isPartnersOpen && (
                  <div
                    style={{
                      padding: '0.65rem 0.82rem 0.78rem',
                      borderTop: '1px dashed #cbd5e1',
                      background: '#f8fafc',
                      borderRadius: '0 0 12px 12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.55rem',
                    }}
                  >
                    {layer.isCalendarGuestOnly ? (
                      <>
                        <div style={{ fontSize: '0.74rem', color: '#475569', fontWeight: 700 }}>
                          📅 אתה משותף ליומן זה כ<strong>שותף חיצוני ליומן בלבד</strong> (רואה לו״ז בלבד, ללא גישה למרחב או לכספים).
                        </div>
                        {currentUserId && onRemoveSpaceCalendarGuest && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`לעזוב את היומן "${layer.title}"?`)) {
                                void onRemoveSpaceCalendarGuest(layer.id, currentUserId);
                              }
                            }}
                            style={{
                              alignSelf: 'flex-start',
                              border: 'none',
                              background: '#fef2f2',
                              color: '#dc2626',
                              borderRadius: '8px',
                              padding: '0.38rem 0.75rem',
                              fontSize: '0.74rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            🚪 עזוב יומן
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        {/* Level 1: Full Space Members */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem', paddingBottom: '0.45rem', borderBottom: '1px solid #e2e8f0' }}>
                          <div style={{ fontSize: '0.73rem', color: '#1e293b', fontWeight: 800 }}>
                            🏠 שותפי המרחב (רואים מרחב + יומן + הוצאות):
                          </div>
                          <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 600 }}>
                            {layer.partnerNames.length > 0
                              ? layer.partnerNames.join(', ')
                              : 'אין שותפים נוספים במרחב כרגע.'}
                          </div>
                          <a
                            href={`/space/${layer.id}/settings`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '0.35rem',
                              padding: '0.4rem 0.65rem',
                              borderRadius: '8px',
                              background: '#eef2ff',
                              border: '1px solid #c7d2fe',
                              color: '#3730a3',
                              fontSize: '0.73rem',
                              fontWeight: 800,
                              textDecoration: 'none',
                              alignSelf: 'flex-start',
                            }}
                          >
                            👥 נהל שותפי מרחב ↗
                          </a>
                        </div>

                        {/* Level 2: External Calendar-Only Guests (Zero Space/Finance Access!) */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.42rem' }}>
                          <div>
                            <div style={{ fontSize: '0.74rem', color: '#0f172a', fontWeight: 900 }}>
                              📅 שותפים חיצוניים ליומן בלבד:
                            </div>
                            <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 600 }}>
                              רואים רק את הלו״ז — <strong>ללא גישה למרחב, תיקיות או הוצאות/קבלות</strong>.
                            </div>
                          </div>

                          {/* 1-Tap Direct Add from Known Contacts */}
                          {onAddSpaceCalendarGuest && (() => {
                            const existingSpaceIds = new Set(layer.spaceMemberIds || []);
                            const existingGuestIds = new Set((layer.calendarGuests || []).map((g) => g.id));
                            const addable = knownContacts.filter(
                              (c) => c.id && c.id !== currentUserId && !existingSpaceIds.has(c.id) && !existingGuestIds.has(c.id)
                            );
                            if (addable.length === 0) return null;
                            return (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.26rem' }}>
                                <div style={{ fontSize: '0.69rem', fontWeight: 800, color: '#334155' }}>
                                  ⚡ הוסף ישירות מאנשי הקשר שלי (ליומן בלבד):
                                </div>
                                <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                                  {addable.slice(0, 8).map((c) => (
                                    <button
                                      key={c.id}
                                      type="button"
                                      onClick={() => void onAddSpaceCalendarGuest(layer.id, c)}
                                      style={{
                                        border: '1px solid #a7f3d0',
                                        background: '#ecfdf5',
                                        color: '#047857',
                                        borderRadius: '999px',
                                        padding: '3px 9px',
                                        fontSize: '0.71rem',
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      ➕ {c.name}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })()}

                          {/* WhatsApp / Copy Invite Link (Calendar-Only) */}
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              onClick={() => void handleWhatsAppSpaceCalInvite(layer)}
                              style={{
                                flex: 1,
                                minWidth: '120px',
                                border: 'none',
                                borderRadius: '9px',
                                padding: '0.42rem 0.6rem',
                                background: '#16a34a',
                                color: '#ffffff',
                                fontSize: '0.73rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                              }}
                            >
                              💬 הזמן ליומן בוואטסאפ
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopySpaceCalInvite(layer)}
                              style={{
                                flex: 1,
                                minWidth: '110px',
                                border: '1px solid #cbd5e1',
                                borderRadius: '9px',
                                padding: '0.42rem 0.6rem',
                                background: '#ffffff',
                                color: '#334155',
                                fontSize: '0.73rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                              }}
                            >
                              {copiedLayerId === layer.id ? '✓ הקישור הועתק!' : '📋 העתק קישור ליומן'}
                            </button>
                          </div>

                          {/* Current External Calendar-Only Guests List */}
                          {layer.calendarGuests && layer.calendarGuests.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.26rem' }}>
                              {layer.calendarGuests.map((g) => (
                                <div
                                  key={g.id}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    background: '#ffffff',
                                    border: '1px solid #e2e8f0',
                                    borderRadius: '8px',
                                    padding: '0.3rem 0.55rem',
                                    fontSize: '0.73rem',
                                  }}
                                >
                                  <span style={{ fontWeight: 700, color: '#0f172a' }}>
                                    📅 {g.name} <span style={{ color: '#64748b', fontWeight: 600 }}>(יומן בלבד)</span>
                                  </span>
                                  {onRemoveSpaceCalendarGuest && (
                                    <button
                                      type="button"
                                      onClick={() => void onRemoveSpaceCalendarGuest(layer.id, g.id)}
                                      style={{
                                        border: 'none',
                                        background: '#fef2f2',
                                        color: '#dc2626',
                                        borderRadius: '6px',
                                        padding: '2px 6px',
                                        fontSize: '0.68rem',
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      הסר
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Inline Per-Calendar Partners Manager (Standalone Calendar: Direct Contact Add + WhatsApp/Link + Leave!) */}
                {layer.isStandalone && isPartnersOpen && (
                  <div
                    style={{
                      padding: '0.6rem 0.82rem 0.72rem',
                      borderTop: '1px dashed #cbd5e1',
                      background: '#f8fafc',
                      borderRadius: '0 0 12px 12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                    }}
                  >
                    {/* 1-Tap Direct Add from Registered Known Contacts (No waiting for approval!) */}
                    {layer.isOwner && onAddDirectPartner && layer.standaloneLayerId && (() => {
                      const existingIds = new Set((layer.members || []).map((m) => m.id));
                      const addable = knownContacts.filter((c) => c.id && c.id !== currentUserId && !existingIds.has(c.id));
                      if (addable.length === 0) return null;
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                          <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#334155' }}>
                            ⚡ הוסף ישירות מאנשי הקשר שלי (ללא המתנה לאישור):
                          </div>
                          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                            {addable.slice(0, 8).map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => void onAddDirectPartner(layer.standaloneLayerId!, c)}
                                style={{
                                  border: '1px solid #a7f3d0',
                                  background: '#ecfdf5',
                                  color: '#047857',
                                  borderRadius: '999px',
                                  padding: '3px 9px',
                                  fontSize: '0.71rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                ➕ {c.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => handleWhatsAppInvite(layer)}
                        style={{
                          flex: 1,
                          minWidth: '120px',
                          border: 'none',
                          borderRadius: '9px',
                          padding: '0.45rem 0.6rem',
                          background: '#16a34a',
                          color: '#ffffff',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        💬 שלח הזמנה בוואטסאפ
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyInvite(layer)}
                        style={{
                          flex: 1,
                          minWidth: '110px',
                          border: '1px solid #cbd5e1',
                          borderRadius: '9px',
                          padding: '0.45rem 0.6rem',
                          background: '#ffffff',
                          color: '#334155',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {copiedLayerId === layer.id ? '✓ הקישור הועתק!' : '📋 העתק קישור הצטרפות'}
                      </button>
                    </div>

                    {partnersList.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                        {partnersList.map((m) => (
                          <div
                            key={m.id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              background: '#ffffff',
                              border: '1px solid #e2e8f0',
                              borderRadius: '8px',
                              padding: '0.32rem 0.55rem',
                              fontSize: '0.74rem',
                            }}
                          >
                            <span style={{ fontWeight: 700, color: '#0f172a' }}>
                              {m.role === 'owner' ? '👑' : '👤'} {m.name} {m.role === 'owner' ? '(בעלים)' : ''}
                            </span>
                            {layer.isOwner && m.role !== 'owner' && onRemoveLayerPartner && layer.standaloneLayerId && (
                              <button
                                type="button"
                                onClick={() => onRemoveLayerPartner(layer.standaloneLayerId!, m.id)}
                                style={{
                                  border: 'none',
                                  background: '#fef2f2',
                                  color: '#dc2626',
                                  borderRadius: '6px',
                                  padding: '2px 6px',
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                הסר
                              </button>
                            )}
                            {!layer.isOwner && m.id === currentUserId && onRemoveLayerPartner && layer.standaloneLayerId && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (window.confirm(`לעזוב את היומן "${layer.title}"?`)) {
                                    void onRemoveLayerPartner(layer.standaloneLayerId!, m.id);
                                  }
                                }}
                                style={{
                                  border: 'none',
                                  background: '#fef2f2',
                                  color: '#dc2626',
                                  borderRadius: '6px',
                                  padding: '2px 7px',
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                🚪 עזוב יומן
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {layer.isOwner && onDeleteStandaloneLayer && layer.standaloneLayerId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`למחוק את היומן "${layer.title}"?`)) {
                            void onDeleteStandaloneLayer(layer.standaloneLayerId!);
                            setExpandedPartnersLayerId(null);
                          }
                        }}
                        style={{
                          alignSelf: 'flex-start',
                          border: 'none',
                          background: 'transparent',
                          color: '#dc2626',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          padding: '2px 0',
                        }}
                      >
                        🗑️ מחק יומן זה
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        </div>

        {/* Done Button */}
        {!showCreateForm && (
          <div style={{ padding: '0.7rem 1rem', borderTop: '1px solid #e2e8f0', background: '#f8fafc' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                width: '100%',
                padding: '0.68rem',
                borderRadius: '12px',
                border: 'none',
                background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.88rem',
                cursor: 'pointer',
              }}
            >
              ✓ הצג {validSelectedCount} יומנים נבחרים
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
