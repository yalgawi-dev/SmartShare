'use client';

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import type { CalendarEventItem } from '@/types/calendar';
import {
  computeEventKidsXp,
  type StandaloneCalendarLayer,
} from '@/services/calendarLayerService';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';
import type { KidsGradeBand } from '@/utils/kidsStudyEngine';
import { APP_VERSION } from '@/constants/version';
import { ParentHubOverviewTab, type ParentHubKidEntry } from './ParentHub/ParentHubOverviewTab';
import { ParentHubExamsTab, type ExamsSubView } from './ParentHub/ParentHubExamsTab';
import { ParentHubSettingsTab } from './ParentHub/ParentHubSettingsTab';

export interface CalendarParentCommandHubModalProps {
  ownedKidsLayers: StandaloneCalendarLayer[];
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
  onSaveLayerSettings: (
    layerId: string,
    patch: {
      kidsRewardTitle?: string;
      kidsRewardGoalXp?: number;
      kidsStudyGrade?: KidsGradeBand;
    }
  ) => Promise<void>;
  onScanVocabPhoto: (layer: StandaloneCalendarLayer) => void;
  onOpenAdvancedCurriculum: (layer: StandaloneCalendarLayer) => void;
  onOpenAdvancedLayerSettings: (layer: StandaloneCalendarLayer) => void;
  onClose: () => void;
}

type HubTab = 'overview' | 'exams' | 'approvals' | 'settings';

export const CalendarParentCommandHubModal: React.FC<CalendarParentCommandHubModalProps> = ({
  ownedKidsLayers,
  initialLayerId,
  eventsByLayerId,
  todayIso,
  onApproveEvent,
  onRejectEvent,
  onResetRound,
  onRenameKid,
  onCreateExamForLayers,
  onSaveLayerVocab,
  onSaveLayerSettings,
  onScanVocabPhoto,
  onOpenAdvancedCurriculum,
  onOpenAdvancedLayerSettings,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>('overview');
  const [selectedKidKey, setSelectedKidKey] = useState<string | null>(null);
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
      : 'מרכז ההורה';

  const modalContent = (
    <div
      dir="rtl"
      onClick={onClose}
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

            <button
              type="button"
              onClick={onClose}
              aria-label="סגור"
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

          {/* 4 Clean Apple Segmented Tabs (hidden while drilled into exam detail/builder to keep focus!) */}
          {!isDrilledIn && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: '3px',
                background: '#e5e7eb',
                padding: '3px',
                borderRadius: '12px',
                marginTop: '0.65rem',
              }}
            >
              {([
                { id: 'overview', label: 'סקירה' },
                { id: 'exams', label: 'הכתבות' },
                {
                  id: 'approvals',
                  label: 'אישורים',
                  badge: allPendingApprovals.length,
                },
                { id: 'settings', label: 'הגדרות' },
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
                      padding: '0.44rem 0.25rem',
                      fontSize: '0.78rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      background: active ? '#ffffff' : 'transparent',
                      color: active ? '#0f172a' : '#475569',
                      boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.28rem',
                    }}
                  >
                    <span>{t.label}</span>
                    {t.badge && t.badge > 0 ? (
                      <span
                        style={{
                          background: '#ef4444',
                          color: '#ffffff',
                          fontSize: '0.64rem',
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
          {activeTab === 'overview' && (
            <ParentHubOverviewTab
              kidEntries={allKidEntries}
              selectedKidKey={selectedKidKey}
              onSelectKidKey={setSelectedKidKey}
              eventsByLayerId={eventsByLayerId}
              todayIso={todayIso}
              onApproveEvent={onApproveEvent}
              onResetRound={onResetRound}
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
          )}

          {activeTab === 'exams' && (
            <ParentHubExamsTab
              ownedKidsLayers={orderedLayers}
              subView={examsSubView}
              onChangeSubView={setExamsSubView}
              onCreateExamForLayers={onCreateExamForLayers}
              onSaveLayerVocab={onSaveLayerVocab}
              onScanVocabPhoto={onScanVocabPhoto}
            />
          )}

          {activeTab === 'approvals' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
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
                    width: '100%',
                    padding: '0.66rem',
                    borderRadius: '13px',
                    border: 'none',
                    background: '#16a34a',
                    color: '#ffffff',
                    fontSize: '0.84rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  {approvingAll ? 'מאשר...' : `✓ אשר את כל המשימות (${allPendingApprovals.length})`}
                </button>
              )}

              {allPendingApprovals.length === 0 ? (
                <div
                  style={{
                    background: '#ffffff',
                    borderRadius: '18px',
                    padding: '1.6rem 1rem',
                    textAlign: 'center',
                    color: '#64748b',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
                  }}
                >
                  אין כרגע משימות שממתינות לאישור 🎉
                </div>
              ) : (
                <div
                  style={{
                    background: '#ffffff',
                    borderRadius: '18px',
                    overflow: 'hidden',
                    boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
                  }}
                >
                  {allPendingApprovals.map(({ layer, ev, xpVal }, idx) => (
                    <div
                      key={`${layer.id}-${ev.id}`}
                      style={{
                        padding: '0.78rem 0.9rem',
                        borderBottom: idx < allPendingApprovals.length - 1 ? '1px solid #f1f5f9' : 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f172a' }}>
                          {ev.title}
                        </div>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', marginTop: '0.12rem' }}>
                          {layer.title} • {ev.date} • +{xpVal} ⭐
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={() => void onApproveEvent(layer, ev, xpVal)}
                          style={{
                            border: 'none',
                            borderRadius: '10px',
                            padding: '0.42rem 0.72rem',
                            background: '#16a34a',
                            color: '#ffffff',
                            fontSize: '0.76rem',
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
                            padding: '0.42rem 0.6rem',
                            background: '#fef2f2',
                            color: '#dc2626',
                            fontSize: '0.76rem',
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
            </div>
          )}

          {activeTab === 'settings' && (
            <ParentHubSettingsTab
              ownedKidsLayers={orderedLayers}
              onSaveLayerSettings={onSaveLayerSettings}
              onOpenAdvancedCurriculum={onOpenAdvancedCurriculum}
              onOpenAdvancedLayerSettings={onOpenAdvancedLayerSettings}
            />
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
