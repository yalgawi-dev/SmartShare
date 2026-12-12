'use client';

import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlimonyConfig, CalendarChild, CustodyPresetId, ParentRole, SchoolBreakItem, SmartCalendarConfig, WeekendCycleType } from '@/types/calendar';
import { buildCustodyPreset, getDefaultIsraeliSchoolBreaks, getNextSaturdayYMD, HEBREW_DAYS_SHORT, resolveChildAvatar } from '@/utils/calendarCustodyEngine';
import { uploadBlobToStorage } from '@/lib/firebase';
import { compressAvatarFileToWebPBlob } from './ChildProfileModal';
import { HolidayBreaksEditor } from './HolidayBreaksEditor';
import { AlimonySettingsCard } from './AlimonySettingsCard';

const CUSTODY_PRESETS: Array<{
  id: CustodyPresetId;
  label: string;
  desc: string;
  /** Visual 7-day preview (Sun..Sat): 'a' = Parent A, 'b' = Parent B, 'alt' = Alternating */
  visualWeek: Array<'a' | 'b' | 'alt'>;
}> = [
  {
    id: 'primary_midweek_alt_wknd',
    label: 'הורה עיקרי + יום באמצע שבוע וסופ״ש לסירוגין',
    desc: 'רוב השבוע אצל הורה אחד, יום/יומיים קבועים אצל ההורה השני וסופי שבוע מתחלפים',
    visualWeek: ['a', 'a', 'b', 'a', 'a', 'alt', 'alt'],
  },
  {
    id: 'equal_2_2_5_5',
    label: 'חלוקה שווה — ימים קבועים + סופ״ש לסירוגין',
    desc: 'א׳–ב׳ תמיד אצל הורה א׳, ג׳–ד׳ תמיד אצל הורה ב׳, ושישי–שבת מתחלפים (50/50)',
    visualWeek: ['a', 'a', 'b', 'b', 'alt', 'alt', 'alt'],
  },
  {
    id: 'equal_2_2_3',
    label: 'חלוקה שווה — מתחלפים כל יומיים-שלושה',
    desc: 'יומיים אצלך, יומיים אצל ההורה השני, וסופ״ש ארוך מתחלף בכל שבוע (50/50)',
    visualWeek: ['a', 'a', 'b', 'b', 'a', 'a', 'a'],
  },
  {
    id: 'equal_alt_weeks',
    label: 'שבוע אצלי / שבוע אצלו',
    desc: 'שבוע מלא רצוף אצל כל הורה — החלפה פעם בשבוע (50/50)',
    visualWeek: ['a', 'a', 'a', 'a', 'a', 'a', 'a'],
  },
  {
    id: 'primary_alt_wknd',
    label: 'סופי שבוע לסירוגין בלבד',
    desc: 'ימי חול (א׳–ה׳) אצל הורה עיקרי, שישי–שבת מתחלפים',
    visualWeek: ['a', 'a', 'a', 'a', 'a', 'alt', 'alt'],
  },
  {
    id: 'custom',
    label: '✏️ בחירה חופשית לפי ימים',
    desc: 'לוחצים על כל יום בשבוע למטה ובוחרים בדיוק אצל מי הילדים',
    visualWeek: ['alt', 'alt', 'alt', 'alt', 'alt', 'alt', 'alt'],
  },
];

const WEEKEND_CYCLES: Array<{ id: WeekendCycleType; label: string }> = [
  { id: '1_1', label: 'שבת כן / שבת לא (1:1)' },
  { id: '1_2', label: 'שבת 1 מתוך 3 (1:2)' },
  { id: '2_1', label: '2 שבתות מתוך 3 (2:1)' },
  { id: 'fixed', label: 'שבת קבועה ללא רוטציה' },
  { id: 'custom', label: '✏️ מחזור מותאם אישית (X:Y)' },
];

interface CoParentingSettingsModalProps {
  spaceId: string;
  currentUserId?: string;
  spaceTitle: string;
  config: SmartCalendarConfig;
  activePartnersCount: number;
  initialTab?: 'children' | 'parents' | 'custody' | 'holidays' | 'alimony';
  onClose: () => void;
  onSaveConfig: (next: SmartCalendarConfig) => Promise<void>;
  onSelectChild: (child: CalendarChild | null) => void;
  onOpenChildVaultFolder: (child: CalendarChild) => void;
  onOpenPartnersModal: () => void;
  onOpenVaultTab: () => void;
}

/**
 * Standalone Co-Parenting & Family Settings Hub — strictly decoupled from the daily Calendar screen (Rule 16).
 * Split into 4 short, bite-sized Apple-style tabs: Children, Parents & Invite, Custody Pattern, and Holidays.
 */
export const CoParentingSettingsModal: React.FC<CoParentingSettingsModalProps> = ({
  spaceId,
  currentUserId,
  spaceTitle,
  config,
  activePartnersCount,
  initialTab = 'children',
  onClose,
  onSaveConfig,
  onSelectChild,
  onOpenChildVaultFolder,
  onOpenPartnersModal,
  onOpenVaultTab,
}) => {
  const [activeTab, setActiveTab] = useState<'children' | 'parents' | 'custody' | 'holidays' | 'alimony'>(initialTab);
  const [alimony, setAlimony] = useState<AlimonyConfig>(() => ({
    enabled: Boolean(config.alimony?.enabled),
    payingParent: config.alimony?.payingParent || 'parent_a',
    monthlyAmount: config.alimony?.monthlyAmount,
    dueDayOfMonth: config.alimony?.dueDayOfMonth || 10,
    notes: config.alimony?.notes || '',
    paidMonths: config.alimony?.paidMonths || {},
  }));
  const [parentAName, setParentAName] = useState(config.parents.parent_a.name || 'הורה א׳');
  const [parentBName, setParentBName] = useState(config.parents.parent_b.name || 'הורה ב׳');
  const [parentAAvatar, setParentAAvatar] = useState(config.parents.parent_a.avatarUrl || '');
  const [parentBAvatar, setParentBAvatar] = useState(config.parents.parent_b.avatarUrl || '');
  const [uploadingParent, setUploadingParent] = useState<ParentRole | null>(null);
  const parentAFileRef = useRef<HTMLInputElement>(null);
  const parentBFileRef = useRef<HTMLInputElement>(null);

  const [schoolBreaks, setSchoolBreaks] = useState<SchoolBreakItem[]>(() =>
    config.schoolBreaks && config.schoolBreaks.length > 0 ? config.schoolBreaks : getDefaultIsraeliSchoolBreaks()
  );

  const handleParentAvatarUpload = async (role: ParentRole, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingParent(role);
    try {
      const webpBlob = await compressAvatarFileToWebPBlob(file, 512, 0.82);
      const ext = webpBlob.type === 'image/webp' ? 'webp' : 'jpg';
      const url = await uploadBlobToStorage(
        webpBlob,
        `spaces/${spaceId}/parents_avatars/${role}_${Date.now()}.${ext}`,
        undefined,
        `parent_${role}.${ext}`
      );
      if (role === 'parent_a') setParentAAvatar(url);
      else setParentBAvatar(url);
    } catch (err) {
      console.error('Parent avatar upload failed:', err);
    } finally {
      setUploadingParent(null);
    }
  };
  const [selectedPreset, setSelectedPreset] = useState<CustodyPresetId>(config.custodyPattern.preset || 'primary_midweek_alt_wknd');
  const [weekdayAssignments, setWeekdayAssignments] = useState<Record<number, ParentRole>>(
    () => ({ ...config.custodyPattern.weekdayAssignments })
  );
  const [weekendAnchorParent, setWeekendAnchorParent] = useState<ParentRole>(
    config.custodyPattern.weekendAnchorParent || 'parent_a'
  );
  const [weekendCycle, setWeekendCycle] = useState<WeekendCycleType>(
    config.custodyPattern.weekendCycle || (config.custodyPattern.weekendAlternating ? '1_1' : 'fixed')
  );
  const [customAnchorCount, setCustomAnchorCount] = useState<number>(
    config.custodyPattern.customWeekendAnchorCount || 2
  );
  const [customOtherCount, setCustomOtherCount] = useState<number>(
    config.custodyPattern.customWeekendOtherCount || 2
  );
  const [handoverTime, setHandoverTime] = useState(config.custodyPattern.handoverTime || '16:00');
  const [isSoloMode, setIsSoloMode] = useState<boolean>(Boolean(config.isSoloMode));
  const [savingCustody, setSavingCustody] = useState(false);

  const pA = config.parents.parent_a;
  const pB = config.parents.parent_b;
  const nextSaturdayYMD = getNextSaturdayYMD();

  const handleSelectPreset = (presetId: CustodyPresetId) => {
    setSelectedPreset(presetId);
    if (presetId !== 'custom') {
      const built = buildCustodyPreset(presetId, nextSaturdayYMD);
      setWeekdayAssignments({ ...built.weekdayAssignments });
      setWeekendCycle(built.weekendCycle || (built.weekendAlternating ? '1_1' : 'fixed'));
    }
  };

  const toggleWeekdayParent = (dow: number) => {
    setSelectedPreset('custom');
    setWeekdayAssignments((prev) => ({
      ...prev,
      [dow]: prev[dow] === 'parent_b' ? 'parent_a' : 'parent_b',
    }));
  };

  const handleSaveCustodySettings = async () => {
    setSavingCustody(true);
    try {
      const nextPattern = {
        ...config.custodyPattern,
        preset: selectedPreset,
        weekdayAssignments: {
          ...weekdayAssignments,
          5: weekendAnchorParent,
          6: weekendAnchorParent,
        },
        weekendAlternating: weekendCycle !== 'fixed',
        weekendCycle,
        ...(weekendCycle === 'custom'
          ? { customWeekendAnchorCount: customAnchorCount, customWeekendOtherCount: customOtherCount }
          : {}),
        weekendAnchorDate: nextSaturdayYMD,
        weekendAnchorParent,
        handoverTime,
      };
      await onSaveConfig({
        ...config,
        mode: 'parenting',
        isSoloMode,
        parents: {
          parent_a: {
            ...config.parents.parent_a,
            name: parentAName.trim() || 'הורה א׳',
            ...(parentAAvatar ? { avatarUrl: parentAAvatar } : {}),
          },
          parent_b: {
            ...config.parents.parent_b,
            name: parentBName.trim() || 'הורה ב׳',
            ...(parentBAvatar ? { avatarUrl: parentBAvatar } : {}),
          },
        },
        custodyPattern: nextPattern,
        schoolBreaks,
        alimony,
      });
      onClose();
    } finally {
      setSavingCustody(false);
    }
  };

  const content = (
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999990,
        background: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '540px',
          maxHeight: '88dvh',
          background: '#f8fafc',
          borderRadius: '24px',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 64px rgba(15, 23, 42, 0.34)',
        }}
      >
        {/* Header */}
        <div
          style={{
            background: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            padding: '1rem 1.15rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 900, color: '#0f172a' }}>
              ⚙️ הגדרות משפחה והורות משותפת
            </h2>
            <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px' }}>
              {spaceTitle} • ילדים, משמורת וחגים
            </div>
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
              color: '#334155',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* 5 Short, Bite-Sized Apple-Style Tabs (stacked icon+label so ZERO truncation like "משמ..."!) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
            gap: '0.22rem',
            padding: '0.45rem 0.5rem',
            background: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          {[
            { id: 'children', icon: '👧', label: 'ילדים' },
            { id: 'parents', icon: '👥', label: 'הורים' },
            { id: 'custody', icon: '🗓️', label: 'משמורת' },
            { id: 'holidays', icon: '🏖️', label: 'חגים' },
            { id: 'alimony', icon: '💳', label: 'מזונות' },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                style={{
                  padding: '0.38rem 0.15rem',
                  borderRadius: '10px',
                  border: active ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                  background: active ? '#eef2ff' : '#f8fafc',
                  color: active ? '#3730a3' : '#475569',
                  fontSize: '0.67rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '2px',
                  whiteSpace: 'nowrap',
                }}
              >
                <span style={{ fontSize: '0.92rem', lineHeight: 1 }}>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          {activeTab === 'children' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#334155' }}>
                  כרטיסי ילדים (תמונה, ת.ז., טלפון ותיקיית מסמכים)
                </span>
                <button
                  type="button"
                  onClick={() => onSelectChild(null)}
                  style={{
                    border: 'none',
                    background: 'linear-gradient(135deg, #4f46e5, #6366f1)',
                    color: '#fff',
                    borderRadius: '10px',
                    padding: '0.42rem 0.78rem',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  ➕ הוסף ילד/ה
                </button>
              </div>

              {config.children.length === 0 ? (
                <div style={{ background: '#ffffff', border: '1.5px dashed #cbd5e1', borderRadius: '16px', padding: '1.5rem', textAlign: 'center', color: '#64748b' }}>
                  <div style={{ fontSize: '2rem', marginBottom: '0.4rem' }}>👨‍👩‍👧‍👦</div>
                  <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: '0.25rem' }}>עדיין לא הוגדרו ילדים</div>
                  <div style={{ fontSize: '0.8rem', lineHeight: 1.5 }}>
                    הוסף כרטיס לכל ילד עם תמונה, ת.ז., טלפון ומידע רפואי — ותיקיית מסמכים אישית תיפתח עבורו אוטומטית ב-Vault.
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  {config.children.map((child) => (
                    <div
                      key={child.id}
                      style={{
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '16px',
                        padding: '0.75rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.65rem',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectChild(child)}
                        style={{
                          flex: 1,
                          border: 'none',
                          background: 'transparent',
                          padding: 0,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.65rem',
                          textAlign: 'right',
                          cursor: 'pointer',
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            width: '44px',
                            height: '44px',
                            borderRadius: '50%',
                            border: `2px solid ${child.color}`,
                            overflow: 'hidden',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: `${child.color}15`,
                            fontSize: '1.3rem',
                            flexShrink: 0,
                          }}
                        >
                          {resolveChildAvatar(child, currentUserId) ? (
                            <img src={resolveChildAvatar(child, currentUserId)} alt={child.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            child.emoji || '👧'
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 900, fontSize: '0.92rem', color: '#0f172a' }}>{child.name}</div>
                          <div style={{ fontSize: '0.74rem', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {[
                              child.idNumber ? `ת.ז. ${child.idNumber}` : null,
                              child.phone ? `📱 ${child.phone}` : null,
                              child.schoolName ? `🏫 ${child.schoolName}` : null,
                            ]
                              .filter(Boolean)
                              .join(' • ') || 'לחץ להשלמת פרטים'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onOpenChildVaultFolder(child);
                          onClose();
                        }}
                        title={`פתח תיקיית מסמכים של ${child.name}`}
                        style={{
                          border: '1px solid #c7d2fe',
                          background: '#eef2ff',
                          color: '#3730a3',
                          borderRadius: '10px',
                          padding: '0.4rem 0.65rem',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        📁 מסמכים
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === 'parents' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div style={{ fontWeight: 900, fontSize: '0.92rem', color: '#0f172a' }}>👥 שמות ותמונות ההורים</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.3rem' }}>
                      <button
                        type="button"
                        onClick={() => parentAFileRef.current?.click()}
                        title="העלה תמונה להורה א׳"
                        style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '50%',
                          border: `2px solid ${pA.color}`,
                          background: `${pA.color}18`,
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.8rem',
                          fontWeight: 900,
                          color: pA.color,
                          cursor: 'pointer',
                          padding: 0,
                          flexShrink: 0,
                        }}
                      >
                        {uploadingParent === 'parent_a' ? '⏳' : parentAAvatar ? <img src={parentAAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '📷'}
                      </button>
                      <label style={{ fontSize: '0.74rem', fontWeight: 800, color: pA.color }}>● הורה א׳</label>
                      <input ref={parentAFileRef} type="file" accept="image/*" onChange={(e) => handleParentAvatarUpload('parent_a', e)} style={{ display: 'none' }} />
                    </div>
                    <input
                      type="text"
                      value={parentAName}
                      onChange={(e) => setParentAName(e.target.value)}
                      style={{ width: '100%', padding: '0.52rem 0.65rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.86rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.3rem' }}>
                      <button
                        type="button"
                        onClick={() => parentBFileRef.current?.click()}
                        title="העלה תמונה להורה ב׳"
                        style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '50%',
                          border: `2px solid ${pB.color}`,
                          background: `${pB.color}18`,
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.8rem',
                          fontWeight: 900,
                          color: pB.color,
                          cursor: 'pointer',
                          padding: 0,
                          flexShrink: 0,
                        }}
                      >
                        {uploadingParent === 'parent_b' ? '⏳' : parentBAvatar ? <img src={parentBAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '📷'}
                      </button>
                      <label style={{ fontSize: '0.74rem', fontWeight: 800, color: pB.color }}>● הורה ב׳</label>
                      <input ref={parentBFileRef} type="file" accept="image/*" onChange={(e) => handleParentAvatarUpload('parent_b', e)} style={{ display: 'none' }} />
                    </div>
                    <input
                      type="text"
                      value={parentBName}
                      onChange={(e) => setParentBName(e.target.value)}
                      style={{ width: '100%', padding: '0.52rem 0.65rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.86rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem', marginTop: '0.15rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#475569', marginBottom: '0.2rem' }}>⏰ שעת חילוף</label>
                    <input
                      type="time"
                      value={handoverTime}
                      onChange={(e) => setHandoverTime(e.target.value)}
                      style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.86rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 800, color: '#475569', marginBottom: '0.2rem' }}>🔒 מצב עבודה</label>
                    <button
                      type="button"
                      onClick={() => setIsSoloMode((v) => !v)}
                      style={{
                        width: '100%',
                        padding: '0.52rem 0.6rem',
                        borderRadius: '10px',
                        border: isSoloMode ? '1.5px solid #64748b' : '1.5px solid #4f46e5',
                        background: isSoloMode ? '#f1f5f9' : '#eef2ff',
                        color: isSoloMode ? '#334155' : '#3730a3',
                        fontSize: '0.76rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {isSoloMode ? '🔒 אישי שקט' : `🤝 משותף (${activePartnersCount > 0 ? 'מחובר' : 'ממתין'})`}
                    </button>
                  </div>
                </div>
              </div>

              {/* Dedicated Co-Parent Invite Card (not hidden inside Expenses!) */}
              <div style={{ background: '#ffffff', border: '1.5px solid #c7d2fe', borderRadius: '16px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <div style={{ fontWeight: 900, fontSize: '0.9rem', color: '#1e1b4b' }}>
                  📩 הזמנת ההורה השני וחלוקת הוצאות
                </div>
                <p style={{ margin: 0, fontSize: '0.78rem', color: '#475569', lineHeight: 1.45 }}>
                  {activePartnersCount > 0
                    ? 'ההורה השני מחובר למרחב. ניתן לנהל הרשאות ואחוזי חלוקה בהוצאות חריגות.'
                    : 'ההורה השני עדיין לא הצטרף למרחב. שלח הזמנה מסודרת בוואטסאפ או בקישור (ותוכל גם להמשיך להשתמש לבד בינתיים).'}
                </p>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPartnersModal();
                    }}
                    style={{
                      flex: 1,
                      padding: '0.62rem 0.85rem',
                      borderRadius: '12px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #4f46e5, #6366f1)',
                      color: '#ffffff',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    {activePartnersCount > 0 ? '🤝 ניהול הורה שני ואחוזי הוצאות' : '📩 הזמן את ההורה השני למרחב'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenVaultTab();
                    }}
                    style={{
                      padding: '0.62rem 0.75rem',
                      borderRadius: '12px',
                      border: '1px solid #cbd5e1',
                      background: '#f8fafc',
                      color: '#334155',
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    ⚖️ הסכמים
                  </button>
                </div>
              </div>

              <div style={{ fontSize: '0.7rem', color: '#64748b', background: '#f1f5f9', padding: '0.55rem 0.7rem', borderRadius: '10px', lineHeight: 1.4 }}>
                ⚖️ <strong>הבהרה:</strong> כלי ההורות המשותפת נועדו לארגון ותיעוד אישי בלבד ואינם מהווים ייעוץ משפטי.
              </div>
            </div>
          )}

          {activeTab === 'custody' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>

              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ fontWeight: 900, fontSize: '0.92rem', color: '#0f172a', marginBottom: '0.15rem' }}>🗓️ דפוס זמני שהות</div>
                {CUSTODY_PRESETS.map((pr) => {
                  const active = selectedPreset === pr.id;
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      onClick={() => handleSelectPreset(pr.id)}
                      style={{
                        textAlign: 'right',
                        padding: '0.6rem 0.75rem',
                        borderRadius: '12px',
                        border: active ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                        background: active ? '#eef2ff' : '#f8fafc',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontSize: '0.84rem', fontWeight: 800, color: active ? '#3730a3' : '#0f172a' }}>{pr.label}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>{pr.desc}</div>
                      {/* Visual 7-day Apple mini-bar so parents understand the pattern in 0.5 seconds! */}
                      {pr.id !== 'custom' && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '3px', marginTop: '0.45rem' }}>
                          {pr.visualWeek.map((slot, idx) => {
                            const bg =
                              slot === 'a'
                                ? pA.color
                                : slot === 'b'
                                ? pB.color
                                : `linear-gradient(135deg, ${pA.color} 50%, ${pB.color} 50%)`;
                            return (
                              <div
                                key={idx}
                                style={{
                                  background: bg,
                                  color: '#ffffff',
                                  borderRadius: '6px',
                                  padding: '2px 0',
                                  textAlign: 'center',
                                  fontSize: '0.64rem',
                                  fontWeight: 800,
                                }}
                              >
                                {HEBREW_DAYS_SHORT[idx]}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Interactive Weekday Picker (Sun–Thu) + Next Saturday Anchor for Full-Year Auto-Calculation */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                <div>
                  <div style={{ fontWeight: 900, fontSize: '0.88rem', color: '#0f172a', marginBottom: '0.25rem' }}>
                    👆 סימון ימי אמצע השבוע (לחץ להחלפת הורה)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '0.35rem', marginTop: '0.4rem' }}>
                    {[0, 1, 2, 3, 4].map((dow) => {
                      const assigned = weekdayAssignments[dow] || 'parent_a';
                      const isA = assigned === 'parent_a';
                      const col = isA ? pA.color : pB.color;
                      const who = isA ? (parentAName || 'הורה א׳') : (parentBName || 'הורה ב׳');
                      return (
                        <button
                          key={dow}
                          type="button"
                          onClick={() => toggleWeekdayParent(dow)}
                          style={{
                            padding: '0.48rem 0.2rem',
                            borderRadius: '10px',
                            border: `1.5px solid ${col}`,
                            background: `${col}18`,
                            color: '#0f172a',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '2px',
                            cursor: 'pointer',
                          }}
                        >
                          <span style={{ fontSize: '0.78rem', fontWeight: 900 }}>{HEBREW_DAYS_SHORT[dow]}</span>
                          <span style={{ fontSize: '0.64rem', fontWeight: 800, color: col, maxWidth: '52px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {who.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div style={{ fontWeight: 900, fontSize: '0.88rem', color: '#0f172a', marginBottom: '0.2rem' }}>
                    🕯️ אצל מי השבת הקרובה ({nextSaturdayYMD.slice(5).split('-').reverse().join('.')})?
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginBottom: '0.45rem' }}>
                    המערכת תחשב אוטומטית את כל השבתות לשאר השנה לפי בחירה זו.
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                    {(['parent_a', 'parent_b'] as ParentRole[]).map((role) => {
                      const active = weekendAnchorParent === role;
                      const col = role === 'parent_a' ? pA.color : pB.color;
                      const label = role === 'parent_a' ? (parentAName || 'הורה א׳') : (parentBName || 'הורה ב׳');
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => setWeekendAnchorParent(role)}
                          style={{
                            padding: '0.55rem 0.5rem',
                            borderRadius: '10px',
                            border: active ? `2px solid ${col}` : '1px solid #cbd5e1',
                            background: active ? `${col}18` : '#f8fafc',
                            color: active ? '#0f172a' : '#475569',
                            fontSize: '0.8rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {active ? '✓ ' : ''}{label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.78rem', color: '#475569', marginBottom: '0.3rem' }}>
                    🔄 מחזור סופי שבוע:
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
                    {WEEKEND_CYCLES.map((cyc) => {
                      const active = weekendCycle === cyc.id;
                      return (
                        <button
                          key={cyc.id}
                          type="button"
                          onClick={() => setWeekendCycle(cyc.id)}
                          style={{
                            gridColumn: cyc.id === 'custom' ? 'span 2' : undefined,
                            padding: '0.45rem 0.4rem',
                            borderRadius: '10px',
                            border: active ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                            background: active ? '#eef2ff' : '#f8fafc',
                            color: active ? '#3730a3' : '#475569',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {cyc.label}
                        </button>
                      );
                    })}
                  </div>

                  {weekendCycle === 'custom' && (
                    <div
                      style={{
                        marginTop: '0.5rem',
                        background: '#eef2ff',
                        border: '1px solid #c7d2fe',
                        borderRadius: '12px',
                        padding: '0.65rem',
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '0.5rem',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#3730a3', textAlign: 'center' }}>
                          שבתות ברצף אצל {(weekendAnchorParent === 'parent_a' ? parentAName : parentBName).split(' ')[0]}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <button type="button" onClick={() => setCustomAnchorCount((v) => Math.max(1, v - 1))} style={{ width: '26px', height: '26px', borderRadius: '8px', border: '1px solid #a5b4fc', background: '#fff', fontWeight: 900, cursor: 'pointer' }}>-</button>
                          <strong style={{ fontSize: '0.95rem', color: '#1e1b4b' }}>{customAnchorCount}</strong>
                          <button type="button" onClick={() => setCustomAnchorCount((v) => Math.min(8, v + 1))} style={{ width: '26px', height: '26px', borderRadius: '8px', border: '1px solid #a5b4fc', background: '#fff', fontWeight: 900, cursor: 'pointer' }}>+</button>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#3730a3', textAlign: 'center' }}>
                          ואז אצל {(weekendAnchorParent === 'parent_a' ? parentBName : parentAName).split(' ')[0]}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <button type="button" onClick={() => setCustomOtherCount((v) => Math.max(1, v - 1))} style={{ width: '26px', height: '26px', borderRadius: '8px', border: '1px solid #a5b4fc', background: '#fff', fontWeight: 900, cursor: 'pointer' }}>-</button>
                          <strong style={{ fontSize: '0.95rem', color: '#1e1b4b' }}>{customOtherCount}</strong>
                          <button type="button" onClick={() => setCustomOtherCount((v) => Math.min(8, v + 1))} style={{ width: '26px', height: '26px', borderRadius: '8px', border: '1px solid #a5b4fc', background: '#fff', fontWeight: 900, cursor: 'pointer' }}>+</button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

            </div>
          )}

          {activeTab === 'holidays' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {/* Israeli Holidays & School Breaks Assignment */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <HolidayBreaksEditor
                  schoolBreaks={schoolBreaks}
                  onChange={setSchoolBreaks}
                  parentAName={parentAName}
                  parentBName={parentBName}
                  parentAColor={pA.color}
                  parentBColor={pB.color}
                />
              </div>
            </div>
          )}

          {activeTab === 'alimony' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '0.85rem' }}>
                <AlimonySettingsCard
                  alimony={alimony}
                  onChange={setAlimony}
                  parentAName={parentAName}
                  parentBName={parentBName}
                  parentAColor={pA.color}
                  parentBColor={pB.color}
                  currentUserId={currentUserId}
                />
              </div>
            </div>
          )}
        </div>

        {/* Sticky Bottom Save Footer (saves & closes cleanly with toast feedback!) */}
        {activeTab !== 'children' && (
          <div style={{ background: '#ffffff', borderTop: '1px solid #e2e8f0', padding: '0.75rem 1rem' }}>
            <button
              type="button"
              disabled={savingCustody}
              onClick={handleSaveCustodySettings}
              style={{
                width: '100%',
                padding: '0.82rem',
                borderRadius: '14px',
                border: 'none',
                background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.92rem',
                cursor: savingCustody ? 'wait' : 'pointer',
                boxShadow: '0 6px 18px rgba(79, 70, 229, 0.25)',
              }}
            >
              {savingCustody ? 'שומר...' : '💾 שמור וסגור'}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(content, document.body);
};
