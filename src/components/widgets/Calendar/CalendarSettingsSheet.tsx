'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { APP_VERSION } from '@/constants/version';
import type { CalendarLayerDescriptor } from './CalendarLayersDrawer';
import { CalendarKidsStudyModal } from './CalendarKidsStudyModal';
import { CalendarKidsCurriculumModal } from './CalendarKidsCurriculumModal';
import {
  calculateParentGoalForecast,
  KIDS_REWARD_MENU_ROWS,
} from '@/utils/kidsEconomyEngine';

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
  /** Opt-in auto-rollover of incomplete personal tasks to the next day (default false) */
  personalAutoRollover?: boolean;
  onTogglePersonalAutoRollover?: (next: boolean) => void;
  onSelectSettingsLayer: (layerId: string | null) => void;
  onUpdateStandaloneLayer?: (
    standaloneLayerId: string,
    patch: {
      title?: string;
      icon?: string;
      color?: string;
      mode?: 'parenting' | 'general';
      enableTaskAssignee?: boolean;
      autoRolloverIncompleteTasks?: boolean;
      isKidsLayer?: boolean;
      kidsRewardGoalXp?: number;
      kidsRewardTitle?: string;
      kidsRewardDeadline?: string;
      kidsRequireParentApproval?: boolean;
      kidsXpRules?: { task?: number; homework?: number; lesson?: number };
      kidsStudyEnabled?: boolean;
      kidsStudyGrade?: 'g1_2' | 'g3_4' | 'g5_6' | 'g7_9' | 'g10_12';
      kidsStudySubject?: 'math' | 'english' | 'hebrew' | 'mix';
      kidsStudyQuestionCount?: 3 | 5;
      kidsFocusUnitId?: string;
  kidsFocusUnitIds?: string[];
      kidsCustomVocab?: Array<{ en: string; he: string }>;
    }
  ) => Promise<void>;
  onAwardKidsBonus?: (standaloneLayerId: string, kidUserId: string, kidName: string, deltaXp: number, reason: string) => Promise<void>;
  onResetKidsRound?: (standaloneLayerId: string, kidUserId: string, kidName: string) => Promise<void>;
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
  personalAutoRollover = false,
  onTogglePersonalAutoRollover,
  onSelectSettingsLayer,
  onUpdateStandaloneLayer,
  onAwardKidsBonus,
  onResetKidsRound,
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
  const [kidsGoalDraft, setKidsGoalDraft] = useState<string>(
    [100, 200, 300, 500].includes(targetLayer?.kidsRewardGoalXp || 200)
      ? ''
      : String(targetLayer?.kidsRewardGoalXp || '')
  );
  const [kidsRewardText, setKidsRewardText] = useState<string>(targetLayer?.kidsRewardTitle || 'פיצה משפחתית 🍕');
  const [kidsDeadline, setKidsDeadline] = useState<string>(targetLayer?.kidsRewardDeadline || '');
  const [kidsRequireApproval, setKidsRequireApproval] = useState<boolean>(
    targetLayer?.kidsRequireParentApproval !== false
  );
  const [kidsXpTask, setKidsXpTask] = useState<number>(Number(targetLayer?.kidsXpRules?.task) || 10);
  const [kidsXpHomework, setKidsXpHomework] = useState<number>(Number(targetLayer?.kidsXpRules?.homework) || 20);
  const [kidsXpLesson, setKidsXpLesson] = useState<number>(Number(targetLayer?.kidsXpRules?.lesson) || 30);
  const [kidsStudyEnabled, setKidsStudyEnabled] = useState<boolean>(
    targetLayer?.kidsStudyEnabled !== false
  );
  const [kidsStudyGrade, setKidsStudyGrade] = useState<'g1_2' | 'g3_4' | 'g5_6' | 'g7_9' | 'g10_12'>(
    targetLayer?.kidsStudyGrade || 'g5_6'
  );
  const [kidsStudySubject, setKidsStudySubject] = useState<'math' | 'english' | 'hebrew' | 'mix'>(
    targetLayer?.kidsStudySubject || 'mix'
  );
  const [kidsStudyCount, setKidsStudyCount] = useState<3 | 5>(
    targetLayer?.kidsStudyQuestionCount === 5 ? 5 : 3
  );
  const [showStudyPreview, setShowStudyPreview] = useState(false);
  const [showCurriculumModal, setShowCurriculumModal] = useState(false);
  const [savingKids, setSavingKids] = useState(false);
  const [kidsSaveStatus, setKidsSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [kidsSaveError, setKidsSaveError] = useState<string>('');
  const [bonusKidId, setBonusKidId] = useState<string>('');
  const [bonusXp, setBonusXp] = useState<number>(25);
  const [bonusReason, setBonusReason] = useState<string>('');
  const [sendingBonus, setSendingBonus] = useState(false);

  // Keep grade/subject/count strictly synced whenever targetLayer changes or arrives from Firestore!
  useEffect(() => {
    if (!targetLayer) return;
    setKidsStudyEnabled(targetLayer.kidsStudyEnabled !== false);
    setKidsStudyGrade(targetLayer.kidsStudyGrade || 'g5_6');
    setKidsStudySubject(targetLayer.kidsStudySubject || 'mix');
    setKidsStudyCount(targetLayer.kidsStudyQuestionCount === 5 ? 5 : 3);
  }, [
    targetLayer?.standaloneLayerId,
    targetLayer?.kidsStudyEnabled,
    targetLayer?.kidsStudyGrade,
    targetLayer?.kidsStudySubject,
    targetLayer?.kidsStudyQuestionCount,
  ]);

  const persistKidsSettings = async (overrides?: {
    isKidsLayer?: boolean;
    kidsRewardGoalXp?: number;
    kidsRewardTitle?: string;
    kidsRewardDeadline?: string;
    kidsRequireParentApproval?: boolean;
    kidsXpRules?: { task?: number; homework?: number; lesson?: number };
    kidsStudyEnabled?: boolean;
    kidsStudyGrade?: 'g1_2' | 'g3_4' | 'g5_6' | 'g7_9' | 'g10_12';
    kidsStudySubject?: 'math' | 'english' | 'hebrew' | 'mix';
    kidsStudyQuestionCount?: 3 | 5;
  }) => {
    if (!targetLayer?.standaloneLayerId || !onUpdateStandaloneLayer) return;
    setSavingKids(true);
    setKidsSaveStatus('idle');
    setKidsSaveError('');
    try {
      await onUpdateStandaloneLayer(targetLayer.standaloneLayerId, {
        isKidsLayer: overrides?.isKidsLayer ?? Boolean(targetLayer.isKidsLayer),
        kidsRewardGoalXp: Math.max(20, Number(overrides?.kidsRewardGoalXp ?? kidsGoalXp) || 200),
        kidsRewardTitle: (overrides?.kidsRewardTitle ?? kidsRewardText).trim() || 'פיצה משפחתית 🍕',
        kidsRewardDeadline: (overrides?.kidsRewardDeadline ?? kidsDeadline).trim(),
        kidsRequireParentApproval: overrides?.kidsRequireParentApproval ?? kidsRequireApproval,
        kidsXpRules: overrides?.kidsXpRules ?? {
          task: Math.max(1, Number(kidsXpTask) || 10),
          homework: Math.max(1, Number(kidsXpHomework) || 20),
          lesson: Math.max(1, Number(kidsXpLesson) || 30),
        },
        kidsStudyEnabled: overrides?.kidsStudyEnabled ?? kidsStudyEnabled,
        kidsStudyGrade: overrides?.kidsStudyGrade ?? kidsStudyGrade,
        kidsStudySubject: overrides?.kidsStudySubject ?? kidsStudySubject,
        kidsStudyQuestionCount: overrides?.kidsStudyQuestionCount ?? kidsStudyCount,
      });
      setKidsSaveStatus('saved');
      window.setTimeout(() => setKidsSaveStatus((cur) => (cur === 'saved' ? 'idle' : cur)), 2500);
    } catch (err) {
      setKidsSaveStatus('error');
      setKidsSaveError(err instanceof Error ? err.message : 'שגיאה בשמירה לענן — נסה שוב');
    } finally {
      setSavingKids(false);
    }
  };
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
        zIndex: 2147483642,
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

        {/* Opt-In Toggle: Auto-Rollover Incomplete Tasks to Next Day (strictly tasks — never moves meetings/appointments!) */}
        {(() => {
          const isLayerRollover = Boolean(targetLayer && isStandaloneOwner && onUpdateStandaloneLayer);
          const rolloverOn = isLayerRollover
            ? Boolean(targetLayer?.autoRolloverIncompleteTasks)
            : Boolean(personalAutoRollover);
          const canToggle = isLayerRollover || Boolean(onTogglePersonalAutoRollover);
          if (!canToggle) return null;
          return (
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
                  🔄 העברת משימות שלא הסתיימו ליום הבא
                </div>
                <div style={{ fontSize: '0.68rem', color: '#64748b', lineHeight: 1.35, marginTop: '2px' }}>
                  {isLayerRollover
                    ? 'משימות פתוחות מהעבר בשכבה זו יעברו אוטומטית להיום (פגישות ותורים נשארים בתאריך המקורי).'
                    : 'משימות אישיות שלא סומנו כהושלמו יעברו אוטומטית להיום (פגישות ותורים לא זזים).'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={rolloverOn}
                onClick={async () => {
                  if (isLayerRollover && targetLayer?.standaloneLayerId && onUpdateStandaloneLayer) {
                    await onUpdateStandaloneLayer(targetLayer.standaloneLayerId, {
                      autoRolloverIncompleteTasks: !rolloverOn,
                    });
                  } else if (onTogglePersonalAutoRollover) {
                    onTogglePersonalAutoRollover(!rolloverOn);
                  }
                }}
                style={{
                  width: '44px',
                  height: '26px',
                  borderRadius: '999px',
                  border: 'none',
                  background: rolloverOn ? '#4f46e5' : '#cbd5e1',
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
                    right: rolloverOn ? '3px' : '21px',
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
          );
        })()}

        {/* Shared Calendar Task Assignee Toggle (ONLY shown for shared standalone layers — NEVER personal!) */}
        {targetLayer && isStandaloneOwner && onUpdateStandaloneLayer && (
          <div
            style={{
              padding: '0.7rem 0.85rem',
              borderRadius: '14px',
              background: '#eef2ff',
              border: '1px solid #c7d2fe',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.6rem',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#1e1b4b' }}>
                👤 שיוך אחראי לביצוע משימות
              </div>
              <div style={{ fontSize: '0.68rem', color: '#4338ca', lineHeight: 1.35, marginTop: '2px' }}>
                אפשר בחירת אחראי מתוך שותפי היומן, כפתור &quot;🙋 אני לוקח&quot;, פילטר &quot;באחריותי&quot; והתראת Push בשיוך והשלמה.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={targetLayer.enableTaskAssignee !== false}
              onClick={async () => {
                if (!targetLayer.standaloneLayerId) return;
                await onUpdateStandaloneLayer(targetLayer.standaloneLayerId, {
                  enableTaskAssignee: targetLayer.enableTaskAssignee === false ? true : false,
                });
              }}
              style={{
                width: '44px',
                height: '26px',
                borderRadius: '999px',
                border: 'none',
                background: targetLayer.enableTaskAssignee !== false ? '#4f46e5' : '#cbd5e1',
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
                  right: targetLayer.enableTaskAssignee !== false ? '3px' : '21px',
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
        )}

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
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', borderTop: '1px solid #ddd6fe', paddingTop: '0.65rem' }}>
                    {/* 1. Anti-Cheat Parent Verification Toggle */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        background: '#ffffff',
                        padding: '0.55rem 0.7rem',
                        borderRadius: '12px',
                        border: '1px solid #e9d5ff',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#4c1d95' }}>
                          🛡️ דרוש אישור הורה לנקודות
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
                          מונע סימון סתמי — הנקודות נצברות רק אחרי קליק אישור שלך.
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={kidsRequireApproval}
                        onClick={() => {
                          const next = !kidsRequireApproval;
                          setKidsRequireApproval(next);
                          void persistKidsSettings({ kidsRequireParentApproval: next });
                        }}
                        style={{
                          width: '44px',
                          height: '25px',
                          borderRadius: '999px',
                          border: 'none',
                          padding: '3px',
                          background: kidsRequireApproval ? '#7c3aed' : '#cbd5e1',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: kidsRequireApproval ? 'flex-start' : 'flex-end',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <span style={{ width: '19px', height: '19px', borderRadius: '50%', background: '#ffffff' }} />
                      </button>
                    </div>

                    {/* 2. Editable XP per Activity + Target Goal Card (Clean Apple Settings Card!) */}
                    <div
                      style={{
                        background: '#ffffff',
                        borderRadius: '14px',
                        border: '1px solid #e2e8f0',
                        padding: '0.72rem 0.78rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.65rem',
                      }}
                    >
                      <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#0f172a' }}>
                        ⭐ ניקוד לפעולות ויעד לפרס
                      </div>

                      {/* Parent-Editable Activity XP Grid */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.4rem' }}>
                        {[
                          {
                            label: 'משימה',
                            val: kidsXpTask,
                            setVal: setKidsXpTask,
                            key: 'task' as const,
                          },
                          {
                            label: 'שיעורי בית',
                            val: kidsXpHomework,
                            setVal: setKidsXpHomework,
                            key: 'homework' as const,
                          },
                          {
                            label: 'שיעור / חוג',
                            val: kidsXpLesson,
                            setVal: setKidsXpLesson,
                            key: 'lesson' as const,
                          },
                        ].map((rule) => (
                          <div
                            key={rule.key}
                            style={{
                              background: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              borderRadius: '11px',
                              padding: '0.42rem 0.45rem',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              gap: '0.25rem',
                            }}
                          >
                            <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#475569' }}>
                              {rule.label}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                              <input
                                type="number"
                                min={1}
                                max={200}
                                value={rule.val}
                                onChange={(e) => {
                                  const next = Math.max(1, Math.min(200, Number(e.target.value) || 1));
                                  rule.setVal(next);
                                }}
                                onBlur={() => {
                                  void persistKidsSettings({
                                    kidsXpRules: {
                                      task: Math.max(1, Number(kidsXpTask) || 10),
                                      homework: Math.max(1, Number(kidsXpHomework) || 20),
                                      lesson: Math.max(1, Number(kidsXpLesson) || 30),
                                    },
                                  });
                                }}
                                style={{
                                  width: '48px',
                                  padding: '0.24rem 0.3rem',
                                  borderRadius: '8px',
                                  border: '1px solid #cbd5e1',
                                  background: '#ffffff',
                                  fontSize: '0.82rem',
                                  fontWeight: 900,
                                  textAlign: 'center',
                                  color: '#4f46e5',
                                }}
                              />
                              <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 800 }}>⭐</span>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: '0.55rem', display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569' }}>
                          יעד נקודות לזכייה בפרס:
                        </span>
                        <div style={{ display: 'flex', gap: '0.32rem', flexWrap: 'wrap', alignItems: 'center' }}>
                          {[100, 200, 300, 500].map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => {
                                setKidsGoalXp(val);
                                setKidsGoalDraft('');
                                void persistKidsSettings({ kidsRewardGoalXp: val });
                              }}
                              style={{
                                padding: '0.34rem 0.65rem',
                                borderRadius: '999px',
                                border: kidsGoalXp === val && !kidsGoalDraft ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                                background: kidsGoalXp === val && !kidsGoalDraft ? '#7c3aed' : '#ffffff',
                                color: kidsGoalXp === val && !kidsGoalDraft ? '#ffffff' : '#334155',
                                fontWeight: 800,
                                fontSize: '0.73rem',
                                cursor: 'pointer',
                              }}
                            >
                              {val}
                            </button>
                          ))}
                          <input
                            type="text"
                            inputMode="numeric"
                            value={kidsGoalDraft}
                            onChange={(e) => {
                              // Unlimited parent reward XP goal (up to 7 digits!)
                              const digits = e.target.value.replace(/[^\d]/g, '').slice(0, 7);
                              setKidsGoalDraft(digits);
                            }}
                            onBlur={() => {
                              const parsed = Number(kidsGoalDraft);
                              if (parsed >= 20) {
                                setKidsGoalXp(parsed);
                                setKidsGoalDraft([100, 200, 300, 500].includes(parsed) ? '' : String(parsed));
                                void persistKidsSettings({ kidsRewardGoalXp: parsed });
                              } else if (kidsGoalDraft !== '') {
                                setKidsGoalDraft('');
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            placeholder="ללא הגבלה..."
                            title="יעד נקודות מותאם אישית (ללא הגבלה)"
                            style={{
                              width: '92px',
                              padding: '0.32rem 0.45rem',
                              borderRadius: '999px',
                              border: kidsGoalDraft ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                              background: '#ffffff',
                              fontSize: '0.74rem',
                              fontWeight: 800,
                              textAlign: 'center',
                              color: '#4c1d95',
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 3. Reward & Target Deadline Card (Clean Apple Settings Card — Zero orphan ✕!) */}
                    <div
                      style={{
                        background: '#ffffff',
                        borderRadius: '14px',
                        border: '1px solid #e2e8f0',
                        padding: '0.72rem 0.78rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.55rem',
                      }}
                    >
                      <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#0f172a' }}>
                        🏆 הפרס המוסכם ותאריך יעד
                      </div>

                      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                        <input
                          id="kids-custom-reward-input"
                          type="text"
                          value={kidsRewardText}
                          onChange={(e) => setKidsRewardText(e.target.value)}
                          onBlur={() => void persistKidsSettings({ kidsRewardTitle: kidsRewardText })}
                          placeholder="הקלד כל פרס (למשל: 👟 נעלי כדורגל / 🪂 V-Bucks)..."
                          style={{
                            width: '100%',
                            padding: '0.52rem 0.72rem 0.52rem 2rem',
                            borderRadius: '10px',
                            border: '1.5px solid #cbd5e1',
                            background: '#f8fafc',
                            fontSize: '0.82rem',
                            fontWeight: 800,
                            color: '#0f172a',
                            boxSizing: 'border-box',
                          }}
                        />
                        {kidsRewardText && (
                          <button
                            type="button"
                            onClick={() => {
                              setKidsRewardText('');
                              document.getElementById('kids-custom-reward-input')?.focus();
                            }}
                            title="נקה והקלד פרס אחר"
                            style={{
                              position: 'absolute',
                              left: '8px',
                              border: 'none',
                              background: '#e2e8f0',
                              color: '#475569',
                              borderRadius: '50%',
                              width: '20px',
                              height: '20px',
                              fontSize: '0.68rem',
                              fontWeight: 900,
                              cursor: 'pointer',
                            }}
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '0.28rem', flexWrap: 'wrap' }}>
                        {[
                          '🎮 Roblox / Robux',
                          '🪂 Fortnite / V-Bucks',
                          '⚽ FC Points',
                          '🕹️ שעה מסך בונוס',
                          '🍕 פיצה / יציאה',
                          '💸 דמי כיס בונוס',
                        ].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setKidsRewardText(preset);
                              void persistKidsSettings({ kidsRewardTitle: preset });
                            }}
                            style={{
                              padding: '3px 8px',
                              borderRadius: '999px',
                              border: kidsRewardText === preset ? '1.5px solid #7c3aed' : '1px solid #e2e8f0',
                              background: kidsRewardText === preset ? '#ede9fe' : '#f8fafc',
                              color: kidsRewardText === preset ? '#5b21b6' : '#475569',
                              fontWeight: kidsRewardText === preset ? 900 : 700,
                              fontSize: '0.69rem',
                              cursor: 'pointer',
                            }}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>

                      <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569' }}>
                            📅 תאריך יעד לפרס (מסומן ב־🏆 בלוח):
                          </span>
                          {kidsDeadline && (
                            <button
                              type="button"
                              onClick={() => {
                                setKidsDeadline('');
                                void persistKidsSettings({ kidsRewardDeadline: '' });
                              }}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#dc2626',
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                                padding: 0,
                              }}
                            >
                              נקה תאריך
                            </button>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', flexWrap: 'nowrap' }}>
                          {[
                            {
                              label: '+7 ימים',
                              calc: () => {
                                const d = new Date();
                                d.setDate(d.getDate() + 7);
                                return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                              },
                            },
                            {
                              label: 'סוף חודש',
                              calc: () => {
                                const now = new Date();
                                const d = new Date(now.getFullYear(), now.getMonth() + 1, 0);
                                return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                              },
                            },
                          ].map((preset) => {
                            const targetIso = preset.calc();
                            const active = kidsDeadline === targetIso;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => {
                                  setKidsDeadline(targetIso);
                                  void persistKidsSettings({ kidsRewardDeadline: targetIso });
                                }}
                                style={{
                                  padding: '0.34rem 0.56rem',
                                  borderRadius: '999px',
                                  border: active ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                                  background: active ? '#7c3aed' : '#ffffff',
                                  color: active ? '#ffffff' : '#475569',
                                  fontSize: '0.7rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                  whiteSpace: 'nowrap',
                                  flexShrink: 0,
                                }}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                          <input
                            type="date"
                            value={kidsDeadline}
                            onChange={(e) => {
                              const v = e.target.value;
                              setKidsDeadline(v);
                              void persistKidsSettings({ kidsRewardDeadline: v });
                            }}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              padding: '0.32rem 0.45rem',
                              borderRadius: '10px',
                              border: '1px solid #cbd5e1',
                              background: '#f8fafc',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              color: '#0f172a',
                            }}
                          />
                        </div>
                      </div>
                      {/* 4B. Apple-Grade Parent Goal Forecast & Reward Menu (Perspective + 1-Tap Recommended Goal) */}
                      {(() => {
                        const ownerUid = targetLayer.members?.find((m) => m.role === 'owner')?.id;
                        const kidProgs = Object.entries(targetLayer.kidsProgressByUser || {}).filter(
                          ([uid]) => !ownerUid || uid !== ownerUid
                        );
                        const primaryProg = kidProgs[0]?.[1];
                        const currentKidXp = Number(primaryProg?.xp || 0);
                        const streakDays = Number(primaryProg?.streakDays || 0);
                        const recentSamples = Array.isArray((primaryProg as any)?.studyAttemptLog)
                          ? (() => {
                              const byDay = new Map<string, number>();
                              for (const entry of (primaryProg as any).studyAttemptLog) {
                                const dayKey = String(entry?.at || '').slice(0, 10);
                                if (!dayKey) continue;
                                byDay.set(dayKey, (byDay.get(dayKey) || 0) + Number(entry?.xpEarned || 0));
                              }
                              return Array.from(byDay.values()).slice(-14);
                            })()
                          : [];
                        const forecast = calculateParentGoalForecast({
                          goalXp: kidsGoalXp,
                          currentXp: currentKidXp,
                          deadlineYmd: kidsDeadline,
                          recentDailyXpSamples: recentSamples,
                          streakDays,
                        });
                        return (
                          <div
                            style={{
                              borderTop: '1px solid #f1f5f9',
                              paddingTop: '0.55rem',
                              marginTop: '0.15rem',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.45rem',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                              <span style={{ fontSize: '0.73rem', fontWeight: 900, color: '#1e1b4b' }}>
                                📊 תחזית הגעה לפרס (לפי הקצב של הילד):
                              </span>
                              <span
                                style={{
                                  fontSize: '0.68rem',
                                  fontWeight: 900,
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: forecast.realismBg,
                                  color: forecast.realismColor,
                                }}
                              >
                                {forecast.realismLabel}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.7rem', color: '#475569', lineHeight: 1.4, fontWeight: 700 }}>
                              קצב משוער: <strong>~{forecast.avgDailyXp} ⭐ ליום</strong> • נותרו <strong>{forecast.remainingXp.toLocaleString('he-IL')} ⭐</strong> → צפי הגעה: <strong>{forecast.projectedDays === 0 ? 'היעד הושג!' : `~${forecast.projectedDays} ימים`}</strong>
                            </div>
                            <div style={{ display: 'flex', gap: '0.32rem', flexWrap: 'wrap' }}>
                              {[
                                { label: `רגוע (${forecast.recommendedRelaxed.toLocaleString('he-IL')}⭐)`, val: forecast.recommendedRelaxed },
                                { label: `מאוזן 🎯 (${forecast.recommendedBalanced.toLocaleString('he-IL')}⭐)`, val: forecast.recommendedBalanced },
                                { label: `מאתגר (${forecast.recommendedChallenge.toLocaleString('he-IL')}⭐)`, val: forecast.recommendedChallenge },
                              ].map((rec) => (
                                <button
                                  key={rec.label}
                                  type="button"
                                  onClick={() => {
                                    setKidsGoalXp(rec.val);
                                    setKidsGoalDraft(String(rec.val));
                                    void persistKidsSettings({ kidsRewardGoalXp: rec.val });
                                  }}
                                  style={{
                                    padding: '4px 8px',
                                    borderRadius: '9px',
                                    border: kidsGoalXp === rec.val ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                                    background: kidsGoalXp === rec.val ? '#f5f3ff' : '#ffffff',
                                    color: '#312e81',
                                    fontSize: '0.68rem',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {rec.label}
                                </button>
                              ))}
                            </div>
                            <details style={{ fontSize: '0.69rem', color: '#475569' }}>
                              <summary style={{ cursor: 'pointer', fontWeight: 800, color: '#4f46e5' }}>
                                📋 תפריט שווי פעולות (כמה שווה כל משימה/משחק?)
                              </summary>
                              <div style={{ marginTop: '0.4rem', display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                                {KIDS_REWARD_MENU_ROWS.map((row) => (
                                  <div
                                    key={row.label}
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      gap: '0.4rem',
                                      padding: '4px 6px',
                                      borderRadius: '8px',
                                      background: '#f8fafc',
                                    }}
                                  >
                                    <span style={{ fontWeight: 700, color: '#1e293b' }}>
                                      {row.icon} {row.label}
                                    </span>
                                    <span style={{ fontWeight: 900, color: '#5b21b6', whiteSpace: 'nowrap' }}>
                                      {row.xpText}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </details>
                          </div>
                        );
                      })()}
                    </div>

                    {/* 5. Quick Parent Bonus XP Panel */}
                    {onAwardKidsBonus &&
                      targetLayer.members &&
                      targetLayer.members.filter((m) => m.role !== 'owner').length > 0 && (
                        <div
                          style={{
                            background: '#ffffff',
                            borderRadius: '12px',
                            padding: '0.6rem 0.7rem',
                            border: '1px solid #e9d5ff',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.4rem',
                          }}
                        >
                          <div style={{ fontSize: '0.73rem', fontWeight: 900, color: '#5b21b6' }}>
                            ⭐ תן בונוס מהיר לילד (חיזוק חיובי + Push):
                          </div>
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            {targetLayer.members
                              .filter((m) => m.role !== 'owner')
                              .map((m) => {
                                const selected = (bonusKidId || targetLayer.members?.find((x) => x.role !== 'owner')?.id) === m.id;
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => setBonusKidId(m.id)}
                                    style={{
                                      padding: '3px 9px',
                                      borderRadius: '999px',
                                      border: selected ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                                      background: selected ? '#ede9fe' : '#f8fafc',
                                      color: '#4c1d95',
                                      fontWeight: 800,
                                      fontSize: '0.72rem',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    👤 {m.name}
                                  </button>
                                );
                              })}
                            {[15, 25, 50].map((pts) => (
                              <button
                                key={pts}
                                type="button"
                                onClick={() => setBonusXp(pts)}
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: '999px',
                                  border: bonusXp === pts ? '1.5px solid #ca8a04' : '1px solid #fde68a',
                                  background: bonusXp === pts ? '#fef08a' : '#fffbeb',
                                  color: '#854d0e',
                                  fontWeight: 800,
                                  fontSize: '0.71rem',
                                  cursor: 'pointer',
                                }}
                              >
                                +{pts} ⭐
                              </button>
                            ))}
                          </div>
                          <div style={{ display: 'flex', gap: '0.35rem' }}>
                            <input
                              type="text"
                              value={bonusReason}
                              onChange={(e) => setBonusReason(e.target.value)}
                              placeholder="סיבה (למשל: 95 במתמטיקה / עזרה בבית)..."
                              style={{
                                flex: 1,
                                padding: '0.42rem 0.6rem',
                                borderRadius: '9px',
                                border: '1px solid #e2e8f0',
                                fontSize: '0.76rem',
                              }}
                            />
                            <button
                              type="button"
                              disabled={sendingBonus}
                              onClick={async () => {
                                if (!targetLayer.standaloneLayerId) return;
                                const kid =
                                  targetLayer.members?.find((m) => m.id === bonusKidId) ||
                                  targetLayer.members?.find((m) => m.role !== 'owner');
                                if (!kid) return;
                                setSendingBonus(true);
                                try {
                                  await onAwardKidsBonus(
                                    targetLayer.standaloneLayerId,
                                    kid.id,
                                    kid.name,
                                    bonusXp,
                                    bonusReason.trim() || 'כל הכבוד!'
                                  );
                                  setBonusReason('');
                                } finally {
                                  setSendingBonus(false);
                                }
                              }}
                              style={{
                                padding: '0.42rem 0.72rem',
                                borderRadius: '9px',
                                border: 'none',
                                background: '#7c3aed',
                                color: '#ffffff',
                                fontWeight: 800,
                                fontSize: '0.74rem',
                                cursor: sendingBonus ? 'wait' : 'pointer',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {sendingBonus ? '...' : 'שלח ⭐'}
                            </button>
                          </div>
                        </div>
                      )}

                    {/* 5.5 Daily Brain Quest (Adaptive Study Settings — Grade & Subject!) */}
                    <div
                      style={{
                        background: '#ffffff',
                        borderRadius: '12px',
                        padding: '0.62rem 0.72rem',
                        border: '1px solid #e9d5ff',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.45rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 900, color: '#4c1d95' }}>
                          🧠 אתגר לימודי יומי (מתמטיקה / אנגלית / עברית)
                        </span>
                        <input
                          type="checkbox"
                          checked={kidsStudyEnabled}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setKidsStudyEnabled(next);
                            void persistKidsSettings({ kidsStudyEnabled: next });
                          }}
                          style={{ width: '17px', height: '17px', accentColor: '#7c3aed', cursor: 'pointer' }}
                        />
                      </div>

                      {kidsStudyEnabled && (
                        <>
                          <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b' }}>
                            שכבת גיל / כיתה (המערכת מתאימה את רמת הקושי אוטומטית!):
                          </div>
                          <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                            {([
                              { id: 'g1_2', label: 'א׳–ב׳' },
                              { id: 'g3_4', label: 'ג׳–ד׳' },
                              { id: 'g5_6', label: 'ה׳–ו׳' },
                              { id: 'g7_9', label: 'חטיבה ז׳–ט׳' },
                              { id: 'g10_12', label: 'תיכון י׳–י״ב' },
                            ] as const).map((g) => (
                              <button
                                key={g.id}
                                type="button"
                                onClick={() => {
                                  setKidsStudyGrade(g.id);
                                  void persistKidsSettings({ kidsStudyGrade: g.id });
                                }}
                                style={{
                                  padding: '3px 9px',
                                  borderRadius: '999px',
                                  border: kidsStudyGrade === g.id ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                                  background: kidsStudyGrade === g.id ? '#7c3aed' : '#ffffff',
                                  color: kidsStudyGrade === g.id ? '#ffffff' : '#334155',
                                  fontSize: '0.7rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                {g.label}
                              </button>
                            ))}
                          </div>

                          <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', marginTop: '2px' }}>
                            מיקוד מקצוע + כמות שאלות יומית:
                          </div>
                          <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
                            {([
                              { id: 'mix', label: '🎲 מיקס חכם' },
                              { id: 'math', label: '🔢 מתמטיקה' },
                              { id: 'english', label: '🇬🇧 אנגלית ודקדוק' },
                              { id: 'hebrew', label: '📖 עברית' },
                            ] as const).map((subj) => (
                              <button
                                key={subj.id}
                                type="button"
                                onClick={() => {
                                  setKidsStudySubject(subj.id);
                                  void persistKidsSettings({ kidsStudySubject: subj.id });
                                }}
                                style={{
                                  padding: '3px 9px',
                                  borderRadius: '999px',
                                  border: kidsStudySubject === subj.id ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                                  background: kidsStudySubject === subj.id ? '#e0f2fe' : '#ffffff',
                                  color: kidsStudySubject === subj.id ? '#0369a1' : '#334155',
                                  fontSize: '0.7rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                {subj.label}
                              </button>
                            ))}
                            <span style={{ marginRight: 'auto', display: 'inline-flex', gap: '0.2rem' }}>
                              {([3, 5] as const).map((cnt) => (
                                <button
                                  key={cnt}
                                  type="button"
                                  onClick={() => {
                                    setKidsStudyCount(cnt);
                                    void persistKidsSettings({ kidsStudyQuestionCount: cnt });
                                  }}
                                  style={{
                                    padding: '2px 8px',
                                    borderRadius: '8px',
                                    border: kidsStudyCount === cnt ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                                    background: kidsStudyCount === cnt ? '#eef2ff' : '#f8fafc',
                                    color: kidsStudyCount === cnt ? '#4338ca' : '#64748b',
                                    fontSize: '0.69rem',
                                    fontWeight: 900,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {cnt} שאלות
                                </button>
                              ))}
                            </span>
                          </div>

                          <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.2rem' }}>
                            <button
                              type="button"
                              onClick={() => setShowStudyPreview(true)}
                              style={{
                                flex: 1,
                                padding: '0.46rem 0.6rem',
                                borderRadius: '10px',
                                border: '1.5px solid #c7d2fe',
                                background: '#eef2ff',
                                color: '#3730a3',
                                fontSize: '0.73rem',
                                fontWeight: 900,
                                cursor: 'pointer',
                              }}
                            >
                              👁️ בדוק דוגמאות
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowCurriculumModal(true)}
                              style={{
                                flex: 1,
                                padding: '0.46rem 0.6rem',
                                borderRadius: '10px',
                                border: '1.5px solid #fde68a',
                                background: '#fffbeb',
                                color: '#b45309',
                                fontSize: '0.73rem',
                                fontWeight: 900,
                                cursor: 'pointer',
                              }}
                            >
                              📚 מסלול למידה וחיזוק
                            </button>
                          </div>

                          {showCurriculumModal && targetLayer.standaloneLayerId && (
                            <CalendarKidsCurriculumModal
                              isParent={true}
                              focusUnitId={targetLayer.kidsFocusUnitId}
                              focusUnitIds={targetLayer.kidsFocusUnitIds}
                              completedUnitIds={[]}
                              gradeBand={targetLayer.kidsStudyGrade || 'g5_6'}
                              customVocab={targetLayer.kidsCustomVocab || []}
                              onSaveCustomVocab={async (pairs) => {
                                if (!onUpdateStandaloneLayer || !targetLayer.standaloneLayerId) return;
                                await onUpdateStandaloneLayer(targetLayer.standaloneLayerId, {
                                  kidsCustomVocab: pairs,
                                });
                              }}
                              onSetFocusUnits={async (unitIds) => {
                                if (!onUpdateStandaloneLayer || !targetLayer.standaloneLayerId) return;
                                await onUpdateStandaloneLayer(targetLayer.standaloneLayerId, {
                                  kidsFocusUnitIds: unitIds,
                                  kidsFocusUnitId: unitIds[0] || '',
                                });
                              }}
                              onClose={() => setShowCurriculumModal(false)}
                            />
                          )}

                          {showStudyPreview && (
                            <CalendarKidsStudyModal
                              grade={kidsStudyGrade}
                              subject={kidsStudySubject}
                              skillLevel={2}
                              questionCount={kidsStudyCount}
                              mode="preview"
                              isPracticeMode={true}
                              onClose={() => setShowStudyPreview(false)}
                            />
                          )}
                        </>
                      )}
                    </div>

                    {/* 6. Per-Kid Live Progress + Start New Challenge Round (strictly excludes parent/owner!) */}
                    {(() => {
                      const ownerIds = new Set(
                        (targetLayer.members || []).filter((m) => m.role === 'owner').map((m) => m.id)
                      );
                      const kidEntries = Object.entries(targetLayer.kidsProgressByUser || {}).filter(
                        ([kidUid]) => !ownerIds.has(kidUid)
                      );
                      if (kidEntries.length === 0) return null;
                      return (
                        <div style={{ background: '#ffffff', borderRadius: '10px', padding: '0.55rem 0.68rem', border: '1px solid #e9d5ff', fontSize: '0.72rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <div style={{ fontWeight: 900, color: '#5b21b6' }}>📊 התקדמות הילדים בשכבה:</div>
                          {kidEntries.map(([kidUid, prog]) => {
                            const memberName = targetLayer.members?.find((m) => m.id === kidUid)?.name || 'ילד/ה';
                            const reached = (prog.xp || 0) >= kidsGoalXp;
                            return (
                              <div key={kidUid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}>
                                <span>
                                  {memberName}
                                  {prog.challengesWon ? ` (🏅${prog.challengesWon})` : ''}
                                </span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                  <span>🔥 {prog.streakDays} • ⭐ {prog.xp}/{kidsGoalXp}</span>
                                  {reached && onResetKidsRound && targetLayer.standaloneLayerId && (
                                    <button
                                      type="button"
                                      onClick={() => onResetKidsRound(targetLayer.standaloneLayerId!, kidUid, memberName)}
                                      style={{
                                        padding: '2px 7px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        background: '#16a34a',
                                        color: '#ffffff',
                                        fontWeight: 800,
                                        fontSize: '0.68rem',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      🔄 אתגר חדש
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                    {savingKids && (
                      <div style={{ fontSize: '0.72rem', color: '#6d28d9', fontWeight: 800, textAlign: 'center' }}>
                        ⏳ שומר בענן...
                      </div>
                    )}
                    {!savingKids && kidsSaveStatus === 'saved' && (
                      <div style={{ fontSize: '0.74rem', color: '#15803d', fontWeight: 900, textAlign: 'center' }}>
                        ✅ השינויים נשמרו בענן!
                      </div>
                    )}
                    {!savingKids && kidsSaveStatus === 'error' && (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '7px 10px' }}>
                        <span style={{ fontSize: '0.72rem', color: '#b91c1c', fontWeight: 800, textAlign: 'center' }}>
                          ⚠️ {kidsSaveError || 'לא התקבל אישור מהשרת'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void persistKidsSettings()}
                          style={{
                            border: 'none',
                            borderRadius: '8px',
                            padding: '4px 12px',
                            background: '#dc2626',
                            color: '#ffffff',
                            fontSize: '0.72rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                          }}
                        >
                          🔄 נסה לשמור שוב
                        </button>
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
