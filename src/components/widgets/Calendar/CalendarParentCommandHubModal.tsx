'use client';

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import type { CalendarEventItem } from '@/types/calendar';
import {
  computeEventKidsXp,
  type KidsXpRules,
  type StandaloneCalendarLayer,
} from '@/services/calendarLayerService';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';
import type { KidsCustomStudyItem, KidsGradeBand, KidsStudySubject } from '@/utils/kidsStudyEngine';
import { APP_VERSION } from '@/constants/version';
import type { KidsClassDoc } from '@/services/kidsClassService';
import { ParentHubOverviewTab, type ParentHubKidEntry } from './ParentHub/ParentHubOverviewTab';
import { ParentHubExamsTab, type ExamsSubView } from './ParentHub/ParentHubExamsTab';
import { ParentHubSettingsTab } from './ParentHub/ParentHubSettingsTab';
import { ParentHubStudyMaterialBuilder } from './ParentHub/ParentHubStudyMaterialBuilder';
import { ParentHubGameGalleryTab } from './ParentHub/ParentHubGameGalleryTab';

export interface CalendarParentCommandHubModalProps {
  ownedKidsLayers: StandaloneCalendarLayer[];
  teacherClasses?: KidsClassDoc[];
  initialLayerId?: string;
  eventsByLayerId: Record<string, CalendarEventItem[]>;
  todayIso: string;
  onApproveEvent: (layer: StandaloneCalendarLayer, ev: CalendarEventItem, xpVal: number) => Promise<void>;
  onRejectEvent: (layer: StandaloneCalendarLayer, ev: CalendarEventItem) => Promise<void>;
  onResetRound: (layer: StandaloneCalendarLayer, kidUid: string, kidName: string) => Promise<void>;
  onRenameKid: (layer: StandaloneCalendarLayer, kidUid: string, newName: string) => Promise<void>;
  onCreateExamForLayers: (params: {
    targetLayerIds: string[];
    examDate: string;
    examTitle: string;
    words: Array<{ en: string; he: string }>;
  }) => Promise<void>;
  onSaveLayerVocab: (layerId: string, nextVocab: KidsCustomVocabItem[]) => Promise<void>;
  onSaveLayerStudyItems?: (
    layerId: string,
    nextItems: KidsCustomStudyItem[],
    nextCustomSubjects: string[]
  ) => Promise<void>;
  onSaveLayerSettings: (
    layerId: string,
    patch: {
      kidsRewardTitle?: string;
      kidsRewardGoalXp?: number;
      kidsStudyGrade?: KidsGradeBand;
      kidsStudySubject?: KidsStudySubject;
      kidsStudyQuestionCount?: 3 | 5;
      kidsRequireParentApproval?: boolean;
      kidsXpRules?: KidsXpRules;
      kidsBlockedGameIds?: string[];
    }
  ) => Promise<void>;
  onScanVocabPhoto: (layer: StandaloneCalendarLayer) => void;
  onOpenAdvancedCurriculum: (layer: StandaloneCalendarLayer) => void;
  onOpenAdvancedLayerSettings: (layer: StandaloneCalendarLayer) => void;
  onOpenTeacherClass?: (classId?: string) => void;
  /** Opens the Top-10 Leaderboard from inside Reports & Tracking */
  onOpenLeaderboard?: (layer: StandaloneCalendarLayer) => void;
  /** Opens the quick Add Child flow for multi-kid families */
  onAddChild?: () => void;
  /** Lets the parent preview the exact Child Games & Study view without affecting the child's progress */
  onPreviewKidGames?: (layer: StandaloneCalendarLayer) => void;
  onClose: () => void;
}

type HubTab = 'games' | 'overview' | 'exams' | 'settings';

export const CalendarParentCommandHubModal: React.FC<CalendarParentCommandHubModalProps> = ({
  ownedKidsLayers,
  teacherClasses = [],
  initialLayerId,
  eventsByLayerId,
  todayIso,
  onApproveEvent,
  onRejectEvent,
  onResetRound,
  onRenameKid,
  onCreateExamForLayers,
  onSaveLayerVocab,
  onSaveLayerStudyItems,
  onSaveLayerSettings,
  onScanVocabPhoto,
  onOpenAdvancedCurriculum,
  onOpenAdvancedLayerSettings,
  onOpenTeacherClass,
  onOpenLeaderboard,
  onAddChild,
  onPreviewKidGames,
  onClose,
}) => {
  const [roleScope, setRoleScope] = useState<'family' | 'teacher' | 'principal'>(
    ownedKidsLayers.length > 0 ? 'family' : teacherClasses.length > 0 ? 'teacher' : 'family'
  );
  const [activeTab, setActiveTab] = useState<HubTab>('games');
  const [selectedKidKey, setSelectedKidKey] = useState<string | null>(null);
  const [selectedContentLayerId, setSelectedContentLayerId] = useState<string>(
    initialLayerId || ownedKidsLayers[0]?.id || ''
  );
  const [examsSubView, setExamsSubView] = useState<ExamsSubView>({ kind: 'list' });
  const [approvingAll, setApprovingAll] = useState(false);

  // Order layers so initialLayerId appears first if specified
  const orderedLayers = useMemo(() => {
    if (!initialLayerId) return ownedKidsLayers;
    const first = ownedKidsLayers.find((l) => l.id === initialLayerId);
    const rest = ownedKidsLayers.filter((l) => l.id !== initialLayerId);
    return first ? [first, ...rest] : ownedKidsLayers;
  }, [ownedKidsLayers, initialLayerId]);

  // Aggregate all children/students across ALL owned kids layers (scales from 1 kid → 30+ classroom students!)
  const allKidEntries = useMemo<ParentHubKidEntry[]>(() => {
    const entries: ParentHubKidEntry[] = [];
    orderedLayers.forEach((layer) => {
      const progMap = layer.kidsProgressByUser || {};
      const members = layer.members || [];
      const ids = new Set<string>();
      members.forEach((m) => {
        if (m.id && m.id !== layer.ownerId && m.role !== 'owner') ids.add(m.id);
      });
      Object.keys(progMap).forEach((uid) => {
        if (uid !== layer.ownerId) ids.add(uid);
      });

      const layerPending = (eventsByLayerId[layer.id] || []).filter(
        (e) => e && !e.deletedAt && e.kidsCompletionStatus === 'pending_parent'
      );

      ids.forEach((uid) => {
        const member = members.find((m) => m.id === uid);
        const prog = progMap[uid] || {
          xp: 0,
          streakDays: 0,
          lastActiveDate: '',
          completedCount: 0,
          streakFreezes: 1,
          challengesWon: 0,
          goldenKeys: 0,
        };
        const ov = layer.kidsOverridesByUser?.[uid];
        const goalXp = Math.max(20, Number(ov?.goalXp || layer.kidsRewardGoalXp || 200));
        const rewardTitle = (ov?.rewardTitle || layer.kidsRewardTitle || 'פרס מיוחד 🏆').trim();
        const xp = Math.max(0, Number(prog.xp || 0));
        const pct = Math.min(100, Math.round((xp / goalXp) * 100));
        const pendingForKid = layerPending.filter((e) => !e.kidsSubmittedBy || e.kidsSubmittedBy === uid).length;
        entries.push({
          layer,
          uid,
          name: member?.name || layer.title || 'הילד/ה',
          progress: prog,
          goalXp,
          rewardTitle,
          xp,
          pct,
          pendingCount: pendingForKid,
          weakWords: Array.isArray(prog.weakWords) ? prog.weakWords : [],
          masteredWords: Array.isArray(prog.masteredWords) ? prog.masteredWords : [],
        });
      });
    });
    return entries;
  }, [orderedLayers, eventsByLayerId]);

  // Unified pending approvals queue across ALL owned kids layers
  const allPendingApprovals = useMemo(() => {
    const list: Array<{ layer: StandaloneCalendarLayer; ev: CalendarEventItem; xpVal: number }> = [];
    orderedLayers.forEach((layer) => {
      (eventsByLayerId[layer.id] || []).forEach((ev) => {
        if (ev && !ev.deletedAt && ev.kidsCompletionStatus === 'pending_parent') {
          list.push({ layer, ev, xpVal: computeEventKidsXp(ev, layer) });
        }
      });
    });
    return list;
  }, [orderedLayers, eventsByLayerId]);

  // Determine whether we are drilled into a sub-screen (for Apple NavigationStack Back button!)
  const isDrilledIn =
    (activeTab === 'overview' && allKidEntries.length > 1 && selectedKidKey !== null) ||
    (activeTab === 'exams' && examsSubView.kind !== 'list');

  const handleStepBack = () => {
    if (activeTab === 'overview' && selectedKidKey !== null) {
      setSelectedKidKey(null);
      return;
    }
    if (activeTab === 'exams' && examsSubView.kind !== 'list') {
      setExamsSubView({ kind: 'list' });
      return;
    }
    onClose();
  };

  // Hardware back button pops internal NavigationStack first before closing!
  useHardwareBack(true, handleStepBack, 'parent_command_hub_modal');

  if (typeof document === 'undefined') return null;

  const headerTitle =
    activeTab === 'exams' && examsSubView.kind === 'detail'
      ? examsSubView.examTitle
      : activeTab === 'exams' && examsSubView.kind === 'builder'
      ? 'הכתבה חדשה'
      : activeTab === 'exams' && examsSubView.kind === 'monthly'
      ? 'תכנון חודשי'
      : activeTab === 'exams' && examsSubView.kind === 'community_exams'
      ? 'הכתבות מהקהילה'
      : 'מרכז למידה';

  const modalContent = (
    <div
      dir="rtl"
      onClick={handleStepBack}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2147483641,
        background: 'rgba(15, 23, 42, 0.56)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '560px',
          height: '92dvh',
          maxHeight: '92dvh',
          background: '#F2F2F7',
          borderTopLeftRadius: '24px',
          borderTopRightRadius: '24px',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 -12px 40px rgba(15, 23, 42, 0.25)',
        }}
      >
        {/* Clean Apple Grabber + Header */}
        <div
          style={{
            background: '#ffffff',
            padding: '0.55rem 1rem 0.7rem',
            borderBottom: '1px solid #e5e7eb',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: '36px',
              height: '4px',
              borderRadius: '999px',
              background: '#d1d5db',
              margin: '0 auto 0.55rem',
            }}
          />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
              {isDrilledIn && (
                <button
                  type="button"
                  onClick={handleStepBack}
                  style={{
                    border: 'none',
                    background: '#eff6ff',
                    color: '#007AFF',
                    borderRadius: '999px',
                    padding: '0.28rem 0.65rem',
                    fontSize: '0.78rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  › חזרה
                </button>
              )}
              <h2
                style={{
                  margin: 0,
                  fontSize: '1.05rem',
                  fontWeight: 900,
                  color: '#0f172a',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {headerTitle}
              </h2>
              {!isDrilledIn && (
                <span
                  style={{
                    fontSize: '0.66rem',
                    fontWeight: 800,
                    color: '#64748b',
                    background: '#f1f5f9',
                    padding: '0.12rem 0.45rem',
                    borderRadius: '999px',
                  }}
                >
                  {APP_VERSION}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
              {!isDrilledIn && onPreviewKidGames && ownedKidsLayers.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const targetLayer =
                      ownedKidsLayers.find((l) => l.id === initialLayerId) || ownedKidsLayers[0];
                    if (targetLayer) onPreviewKidGames(targetLayer);
                  }}
                  style={{
                    border: '1px solid #8b5cf6',
                    background: 'linear-gradient(135deg, #ede9fe, #ddd6fe)',
                    color: '#5b21b6',
                    borderRadius: '999px',
                    padding: '0.28rem 0.65rem',
                    fontSize: '0.73rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  🎮 עולם המשחקים
                </button>
              )}
              <button
                type="button"
                onClick={handleStepBack}
                aria-label={isDrilledIn ? 'חזרה צעד אחד אחורה' : 'סגור'}
                title={isDrilledIn ? 'חזרה צעד אחד אחורה' : 'סגור'}
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  border: 'none',
                  background: '#f1f5f9',
                  color: '#334155',
                  fontSize: '0.95rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Role Switcher: Parent | Teacher | School Principal (Auto-detected + 1-tap switch!) */}
          {!isDrilledIn && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr',
                gap: '3px',
                background: '#eef2ff',
                padding: '3px',
                borderRadius: '11px',
                marginTop: '0.55rem',
              }}
            >
              {([
                { id: 'family', label: `🏠 הורה (${orderedLayers.length})` },
                { id: 'teacher', label: `🏫 מורה${teacherClasses.length > 0 ? ` (${teacherClasses.length})` : ''}` },
                { id: 'principal', label: '🏛️ מנהל בי״ס' },
              ] as const).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRoleScope(r.id)}
                  style={{
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.36rem 0.2rem',
                    fontSize: '0.73rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    background: roleScope === r.id ? '#ffffff' : 'transparent',
                    color: roleScope === r.id ? '#1e1b4b' : '#4f46e5',
                    boxShadow: roleScope === r.id ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}

          {/* 4 Crystal-Clear Apple × Roblox Tabs (Games & Controls | Reports | Study Content | Settings) */}
          {!isDrilledIn && roleScope === 'family' && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: '3px',
                background: '#e5e7eb',
                padding: '3px',
                borderRadius: '12px',
                marginTop: '0.55rem',
              }}
            >
              {([
                { id: 'games', label: '🎮 משחקים' },
                {
                  id: 'overview',
                  label: '📊 דוחות',
                  badge: allPendingApprovals.length,
                },
                { id: 'exams', label: '📚 חומר' },
                { id: 'settings', label: '⚙️ הגדרות' },
              ] as Array<{ id: HubTab; label: string; badge?: number }>).map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    style={{
                      border: 'none',
                      borderRadius: '9px',
                      padding: '0.42rem 0.15rem',
                      fontSize: '0.72rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      background: active ? '#ffffff' : 'transparent',
                      color: active ? '#0f172a' : '#475569',
                      boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.2rem',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span>{t.label}</span>
                    {t.badge && t.badge > 0 ? (
                      <span
                        style={{
                          background: '#ef4444',
                          color: '#ffffff',
                          fontSize: '0.62rem',
                          fontWeight: 900,
                          padding: '0.04rem 0.34rem',
                          borderRadius: '999px',
                        }}
                      >
                        {t.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Scrollable Content Area */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0.85rem 0.85rem 1.4rem' }}>
          {roleScope === 'teacher' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '18px',
                  padding: '1rem',
                  boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                }}
              >
                <div style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0f172a' }}>
                  🏫 ניהול כיתות ותלמידים (מצב מורה)
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b' }}>
                  כאן מנוהלות הכיתות והתלמידים שלך בנפרד לחלוטין מהילדים הפרטיים בבית.
                </div>
                {teacherClasses.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    {teacherClasses.map((cls) => (
                      <button
                        key={cls.id}
                        type="button"
                        onClick={() => onOpenTeacherClass?.(cls.id)}
                        style={{
                          width: '100%',
                          textAlign: 'right',
                          padding: '0.75rem 0.85rem',
                          borderRadius: '13px',
                          border: '1px solid #e2e8f0',
                          background: '#f8fafc',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>
                            🏫 {cls.name}
                          </div>
                          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>
                            קוד הצטרפות: {cls.joinCode}
                          </div>
                        </div>
                        <span style={{ color: '#007AFF', fontWeight: 900, fontSize: '0.8rem' }}>פתח כיתה ‹</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 700 }}>
                    עדיין לא פתחת כיתה. תוכל לפתוח כיתה חדשה, לצרף 30 תלמידים בקוד אחד, ולתכנן להם הכתבות חודשיות.
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onOpenTeacherClass?.(undefined)}
                  style={{
                    width: '100%',
                    padding: '0.68rem',
                    borderRadius: '12px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                    color: '#ffffff',
                    fontSize: '0.84rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  + פתח או נהל כיתה
                </button>
              </div>
            </div>
          ) : roleScope === 'principal' ? (
            /* School Principal Command View: Oversee all Teachers, Classes, Grades & Inter-School Tournaments! */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div
                style={{
                  background: 'linear-gradient(135deg, #1e1b4b, #312e81)',
                  color: '#ffffff',
                  borderRadius: '18px',
                  padding: '1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                }}
              >
                <div style={{ fontSize: '0.98rem', fontWeight: 900 }}>
                  🏛️ מרכז הנהלת בית ספר
                </div>
                <div style={{ fontSize: '0.76rem', opacity: 0.9, lineHeight: 1.45 }}>
                  מבט־על על כל המורים, הכיתות והשכבות תחת בית הספר שלך — וניהול טורנירים בין שכבות ובתי ספר.
                </div>
              </div>

              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '18px',
                  padding: '0.95rem',
                  boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f172a' }}>
                  🏫 כיתות ומורים פעילים בבית הספר ({teacherClasses.length})
                </div>
                {teacherClasses.length > 0 ? (
                  teacherClasses.map((cls) => (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => onOpenTeacherClass?.(cls.id)}
                      style={{
                        width: '100%',
                        textAlign: 'right',
                        padding: '0.72rem 0.85rem',
                        borderRadius: '13px',
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f172a' }}>
                          🏫 {cls.name} {cls.gradeLevel ? `• שכבה ${cls.gradeLevel}` : ''}
                        </div>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>
                          {cls.schoolName || 'בית ספר'} • קוד כיתה: {cls.joinCode}
                        </div>
                      </div>
                      <span style={{ color: '#4f46e5', fontWeight: 900, fontSize: '0.78rem' }}>צפה ‹</span>
                    </button>
                  ))
                ) : (
                  <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, lineHeight: 1.45 }}>
                    עדיין אין כיתות משויכות לבית הספר שלך. תוכל לפתוח כיתה ראשונה או להזמין מורים להצטרף תחת אותו בית ספר.
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onOpenTeacherClass?.(undefined)}
                  style={{
                    width: '100%',
                    padding: '0.68rem',
                    borderRadius: '12px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                    color: '#ffffff',
                    fontSize: '0.82rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  + פתח כיתה / נהל קבוצות מורים
                </button>
              </div>

              <div
                style={{
                  background: '#fffbeb',
                  border: '1.5px solid #fde68a',
                  borderRadius: '18px',
                  padding: '0.9rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                }}
              >
                <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#92400e' }}>
                  🏟️ טורנירים בין שכבות ובתי ספר (תשתית ענן פעילה!)
                </div>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#78350f', lineHeight: 1.45 }}>
                  המערכת כבר מוכנה בענן (`kids_bases` + `schoolKey`) להזמנת שכבה מול שכבה (למשל שכבה ה׳ מול שכבה ה׳ של בית ספר אחר) ולתחרויות בית־ספריות.
                </div>
              </div>
            </div>
          ) : activeTab === 'games' ? (
            <ParentHubGameGalleryTab
              ownedKidsLayers={orderedLayers}
              onToggleBlockGame={async (layerId, nextBlockedIds) => {
                await onSaveLayerSettings(layerId, { kidsBlockedGameIds: nextBlockedIds });
              }}
              onPreviewGame={(layer) => {
                onPreviewKidGames?.(layer);
              }}
              onAddChild={onAddChild}
            />
          ) : orderedLayers.length === 0 ? (
            /* Clean Apple First-Time Onboarding for New Parents & Teachers */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '18px',
                  padding: '1.1rem',
                  boxShadow: '0 2px 10px rgba(15,23,42,0.05)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                <div style={{ fontSize: '1rem', fontWeight: 900, color: '#0f172a' }}>
                  🏠 אני הורה — הוסף ילד ראשון
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b', lineHeight: 1.45 }}>
                  הגדר תוך 30 שניות שם, כיתה ומקצועות חיזוק — והמערכת תסתנכרן אוטומטית עם המבחנים ביומן.
                </div>
                {onAddChild && (
                  <button
                    type="button"
                    onClick={onAddChild}
                    style={{
                      width: '100%',
                      padding: '0.72rem',
                      borderRadius: '13px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
                      color: '#ffffff',
                      fontSize: '0.86rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    + הוסף ילד עכשיו
                  </button>
                )}
              </div>
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '18px',
                  padding: '1.1rem',
                  boxShadow: '0 2px 10px rgba(15,23,42,0.05)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                <div style={{ fontSize: '1rem', fontWeight: 900, color: '#0f172a' }}>
                  🏫 אני מורה — נהל כיתות ותלמידים
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b', lineHeight: 1.45 }}>
                  פתח כיתה, שתף קוד הצטרפות אחד ל־30+ תלמידים, והזן הכתבות וחומר לימודי לכל הכיתה יחד.
                </div>
                <button
                  type="button"
                  onClick={() => setRoleScope('teacher')}
                  style={{
                    width: '100%',
                    padding: '0.68rem',
                    borderRadius: '13px',
                    border: '1.5px solid #4f46e5',
                    background: '#eef2ff',
                    color: '#3730a3',
                    fontSize: '0.84rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  עבור לניהול כיתות (מורה) ←
                </button>
              </div>
            </div>
          ) : (
          <>
          {activeTab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {/* Actionable Pending Approvals Queue (Only shown when tasks are waiting — zero empty-tab clutter!) */}
              {allPendingApprovals.length > 0 && (
                <div
                  style={{
                    background: '#ffffff',
                    borderRadius: '18px',
                    border: '1.5px solid #fde68a',
                    overflow: 'hidden',
                    boxShadow: '0 2px 8px rgba(245,158,11,0.1)',
                  }}
                >
                  <div
                    style={{
                      padding: '0.65rem 0.9rem',
                      background: 'linear-gradient(135deg, #fffbeb, #fef3c7)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                    }}
                  >
                    <span style={{ fontSize: '0.82rem', fontWeight: 900, color: '#92400e' }}>
                      🔔 ממתינים לאישור שלך ({allPendingApprovals.length})
                    </span>
                    {allPendingApprovals.length > 1 && (
                      <button
                        type="button"
                        disabled={approvingAll}
                        onClick={async () => {
                          setApprovingAll(true);
                          try {
                            for (const item of allPendingApprovals) {
                              await onApproveEvent(item.layer, item.ev, item.xpVal);
                            }
                          } finally {
                            setApprovingAll(false);
                          }
                        }}
                        style={{
                          border: 'none',
                          borderRadius: '999px',
                          padding: '0.28rem 0.65rem',
                          background: '#16a34a',
                          color: '#ffffff',
                          fontSize: '0.72rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        {approvingAll ? 'מאשר...' : '✓ אשר הכל'}
                      </button>
                    )}
                  </div>
                  {allPendingApprovals.map(({ layer, ev, xpVal }, idx) => (
                    <div
                      key={`${layer.id}-${ev.id}`}
                      style={{
                        padding: '0.68rem 0.9rem',
                        borderTop: idx > 0 ? '1px solid #f1f5f9' : 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>
                          {ev.title}
                        </div>
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b' }}>
                          {layer.title} • {ev.date} • +{xpVal} ⭐
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '0.32rem', flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={() => void onApproveEvent(layer, ev, xpVal)}
                          style={{
                            border: 'none',
                            borderRadius: '10px',
                            padding: '0.38rem 0.65rem',
                            background: '#16a34a',
                            color: '#ffffff',
                            fontSize: '0.74rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                          }}
                        >
                          ✓ אשר
                        </button>
                        <button
                          type="button"
                          onClick={() => void onRejectEvent(layer, ev)}
                          style={{
                            border: '1px solid #fecaca',
                            borderRadius: '10px',
                            padding: '0.38rem 0.55rem',
                            background: '#fef2f2',
                            color: '#dc2626',
                            fontSize: '0.74rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Quick Actions Strip inside Reports & Tracking (Leaderboard + Add Child for multi-kid scale) */}
              {!isDrilledIn && (onOpenLeaderboard || onAddChild) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  {onOpenLeaderboard && orderedLayers[0] && (
                    <button
                      type="button"
                      onClick={() => onOpenLeaderboard(orderedLayers[0])}
                      style={{
                        flex: 1,
                        padding: '0.55rem 0.75rem',
                        borderRadius: '13px',
                        border: '1px solid #f59e0b',
                        background: 'linear-gradient(135deg, #fffbeb, #fef3c7)',
                        color: '#92400e',
                        fontSize: '0.78rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      🏆 טבלת מובילים (טופ 10)
                    </button>
                  )}
                  {onAddChild && (
                    <button
                      type="button"
                      onClick={onAddChild}
                      style={{
                        padding: '0.55rem 0.8rem',
                        borderRadius: '13px',
                        border: '1px solid #c7d2fe',
                        background: '#eef2ff',
                        color: '#3730a3',
                        fontSize: '0.78rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      + הוסף ילד
                    </button>
                  )}
                </div>
              )}

              <ParentHubOverviewTab
                kidEntries={allKidEntries}
                selectedKidKey={selectedKidKey}
                onSelectKidKey={setSelectedKidKey}
                eventsByLayerId={eventsByLayerId}
                todayIso={todayIso}
                onApproveEvent={onApproveEvent}
                onResetRound={async (layer, kidUid, kidName, nextReward) => {
                  if (nextReward && (nextReward.rewardTitle || nextReward.goalXp)) {
                    await onSaveLayerSettings(layer.id, {
                      ...(nextReward.rewardTitle ? { kidsRewardTitle: nextReward.rewardTitle } : {}),
                      ...(nextReward.goalXp ? { kidsRewardGoalXp: nextReward.goalXp } : {}),
                    });
                  }
                  await onResetRound(layer, kidUid, kidName);
                }}
                onRenameKid={onRenameKid}
                onBuildWeakWordsExam={(_layer, words) => {
                  setActiveTab('exams');
                  setExamsSubView({
                    kind: 'builder',
                    preloadedWords: words,
                    preloadedTitle: 'הכתבת חיזוק למילים חלשות',
                  });
                }}
                onOpenSettingsTab={() => setActiveTab('settings')}
              />
            </div>
          )}

          {activeTab === 'exams' && (() => {
            const contentLayer =
              orderedLayers.find((l) => l.id === selectedContentLayerId) || orderedLayers[0];
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {examsSubView.kind === 'list' && contentLayer && (
                  <div
                    style={{
                      background: '#ffffff',
                      borderRadius: '18px',
                      padding: '0.85rem 0.95rem',
                      boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.55rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                      <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f172a' }}>
                        📚 חומר לימודי שנכנס למשחקים
                      </div>
                      <span
                        style={{
                          fontSize: '0.65rem',
                          fontWeight: 800,
                          color: '#047857',
                          background: '#ecfdf5',
                          border: '1px solid #a7f3d0',
                          borderRadius: '999px',
                          padding: '0.14rem 0.45rem',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        📅 מסונכרן עם היומן
                      </span>
                    </div>
                    {orderedLayers.length > 1 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.32rem' }}>
                        {orderedLayers.map((l) => {
                          const isSel = l.id === contentLayer.id;
                          return (
                            <button
                              key={l.id}
                              type="button"
                              onClick={() => setSelectedContentLayerId(l.id)}
                              style={{
                                border: isSel ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                                background: isSel ? '#eef2ff' : '#f8fafc',
                                color: isSel ? '#3730a3' : '#475569',
                                borderRadius: '999px',
                                padding: '0.26rem 0.65rem',
                                fontSize: '0.72rem',
                                fontWeight: 900,
                                cursor: 'pointer',
                              }}
                            >
                              {l.icon || '🎓'} {l.title}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenAdvancedCurriculum(contentLayer)}
                      style={{
                        width: '100%',
                        padding: '0.68rem 0.85rem',
                        borderRadius: '13px',
                        border: '1.5px solid #f59e0b',
                        background: 'linear-gradient(135deg, #fffbeb, #fef3c7)',
                        color: '#92400e',
                        fontSize: '0.82rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span>📚 מסלול למידה ויחידות חיזוק ({contentLayer.title})</span>
                      <span>פתח ‹</span>
                    </button>
                  </div>
                )}

                {examsSubView.kind === 'list' && contentLayer && onSaveLayerStudyItems && (
                  <ParentHubStudyMaterialBuilder
                    layer={contentLayer}
                    onSaveStudyItems={onSaveLayerStudyItems}
                  />
                )}

                <ParentHubExamsTab
                  ownedKidsLayers={orderedLayers}
                  subView={examsSubView}
                  onChangeSubView={setExamsSubView}
                  onCreateExamForLayers={onCreateExamForLayers}
                  onSaveLayerVocab={onSaveLayerVocab}
                  onScanVocabPhoto={onScanVocabPhoto}
                />
              </div>
            );
          })()}

          {activeTab === 'settings' && (
            <ParentHubSettingsTab
              ownedKidsLayers={orderedLayers}
              onSaveLayerSettings={onSaveLayerSettings}
              onOpenAdvancedCurriculum={onOpenAdvancedCurriculum}
              onOpenAdvancedLayerSettings={onOpenAdvancedLayerSettings}
            />
          )}
          </>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
