'use client';

import React, { useEffect, useState } from 'react';
import type { StandaloneCalendarLayer } from '@/services/calendarLayerService';
import { GRADE_BAND_META, type KidsGradeBand } from '@/utils/kidsStudyEngine';
import {
  calculateParentGoalForecast,
  KIDS_REWARD_MENU_ROWS,
} from '@/utils/kidsEconomyEngine';

interface ParentHubSettingsTabProps {
  ownedKidsLayers: StandaloneCalendarLayer[];
  onSaveLayerSettings: (
    layerId: string,
    patch: {
      kidsRewardTitle?: string;
      kidsRewardGoalXp?: number;
      kidsStudyGrade?: KidsGradeBand;
    }
  ) => Promise<void>;
  onOpenAdvancedCurriculum: (layer: StandaloneCalendarLayer) => void;
  onOpenAdvancedLayerSettings: (layer: StandaloneCalendarLayer) => void;
}

const GRADE_OPTIONS: KidsGradeBand[] = ['g1_2', 'g3_4', 'g5_6', 'g7_9', 'g10_12'];

export const ParentHubSettingsTab: React.FC<ParentHubSettingsTabProps> = ({
  ownedKidsLayers,
  onSaveLayerSettings,
  onOpenAdvancedCurriculum,
  onOpenAdvancedLayerSettings,
}) => {
  const [selectedLayerId, setSelectedLayerId] = useState<string>(ownedKidsLayers[0]?.id || '');
  const activeLayer = ownedKidsLayers.find((l) => l.id === selectedLayerId) || ownedKidsLayers[0];

  const [rewardTitle, setRewardTitle] = useState<string>(activeLayer?.kidsRewardTitle || '');
  const [goalXpInput, setGoalXpInput] = useState<string>(String(activeLayer?.kidsRewardGoalXp || 500));
  const [studyGrade, setStudyGrade] = useState<KidsGradeBand>(activeLayer?.kidsStudyGrade || 'g5_6');
  const [showRewardMenu, setShowRewardMenu] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!activeLayer) return;
    setRewardTitle(activeLayer.kidsRewardTitle || '');
    setGoalXpInput(String(activeLayer.kidsRewardGoalXp || 500));
    setStudyGrade(activeLayer.kidsStudyGrade || 'g5_6');
  }, [activeLayer?.id, activeLayer?.kidsRewardGoalXp, activeLayer?.kidsRewardTitle, activeLayer?.kidsStudyGrade]);

  if (!activeLayer) return null;

  // Compute primary kid's current XP for accurate forecast
  const primaryKidProg = Object.entries(activeLayer.kidsProgressByUser || {}).find(
    ([uid]) => uid !== activeLayer.ownerId
  )?.[1];
  const currentXp = Number(primaryKidProg?.xp || 0);
  const numericGoal = Math.max(20, Number(goalXpInput) || 200);
  const forecast = calculateParentGoalForecast({
    goalXp: numericGoal,
    currentXp,
    deadlineYmd: activeLayer.kidsRewardDeadline,
    streakDays: Number(primaryKidProg?.streakDays || 0),
  });

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveLayerSettings(activeLayer.id, {
        kidsRewardTitle: rewardTitle.trim() || 'פרס מיוחד 🏆',
        kidsRewardGoalXp: numericGoal,
        kidsStudyGrade: studyGrade,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
      {/* Layer switcher when parent/teacher has 2+ kids layers */}
      {ownedKidsLayers.length > 1 && (
        <div style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto' }}>
          {ownedKidsLayers.map((l) => {
            const active = l.id === activeLayer.id;
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => setSelectedLayerId(l.id)}
                style={{
                  border: active ? '1.5px solid #007AFF' : '1px solid #d1d5db',
                  background: active ? '#eff6ff' : '#ffffff',
                  color: active ? '#1d4ed8' : '#475569',
                  borderRadius: '999px',
                  padding: '0.32rem 0.72rem',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {l.title}
              </button>
            );
          })}
        </div>
      )}

      {/* Goal & Reward Card */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '18px',
          padding: '0.95rem 1rem',
          boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
        }}
      >
        <div style={{ fontSize: '0.9rem', fontWeight: 900, color: '#0f172a' }}>יעד ופרס</div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#475569' }}>שם הפרס</label>
          <input
            type="text"
            value={rewardTitle}
            onChange={(e) => setRewardTitle(e.target.value)}
            placeholder="לדוגמה: Fortnite / V-Bucks או שעת משחק"
            style={{
              width: '100%',
              padding: '0.54rem 0.75rem',
              borderRadius: '11px',
              border: '1px solid #d1d5db',
              fontSize: '0.84rem',
              fontWeight: 700,
            }}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#475569' }}>יעד נקודות (⭐)</label>
          <input
            type="number"
            min={20}
            step={50}
            value={goalXpInput}
            onChange={(e) => setGoalXpInput(e.target.value)}
            style={{
              width: '100%',
              padding: '0.54rem 0.75rem',
              borderRadius: '11px',
              border: '1px solid #d1d5db',
              fontSize: '0.88rem',
              fontWeight: 900,
            }}
          />
        </div>

        {/* Realistic Forecast Banner */}
        <div
          style={{
            padding: '0.65rem 0.75rem',
            borderRadius: '12px',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#334155' }}>
              תחזית הגעה: ~{forecast.projectedDays} ימים
            </span>
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 900,
                color: forecast.realismColor,
                whiteSpace: 'nowrap',
              }}
            >
              {forecast.realismLabel}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.35rem' }}>
            {[
              { label: 'רגוע', val: forecast.recommendedRelaxed },
              { label: 'מאוזן', val: forecast.recommendedBalanced },
              { label: 'אתגרי', val: forecast.recommendedChallenge },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setGoalXpInput(String(preset.val))}
                style={{
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  borderRadius: '9px',
                  padding: '0.35rem 0.25rem',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#0f172a',
                  cursor: 'pointer',
                }}
              >
                {preset.label} ({preset.val.toLocaleString('he-IL')})
              </button>
            ))}
          </div>
        </div>

        {/* Grade Band Selector */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#475569' }}>שכבת גיל / רמת לימודים</label>
          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
            {GRADE_OPTIONS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setStudyGrade(g)}
                style={{
                  border: studyGrade === g ? '1.5px solid #007AFF' : '1px solid #e2e8f0',
                  background: studyGrade === g ? '#eff6ff' : '#f8fafc',
                  color: studyGrade === g ? '#1d4ed8' : '#475569',
                  borderRadius: '999px',
                  padding: '0.28rem 0.65rem',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {GRADE_BAND_META[g].label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          style={{
            width: '100%',
            padding: '0.66rem',
            borderRadius: '12px',
            border: 'none',
            background: savedNotice ? '#16a34a' : '#007AFF',
            color: '#ffffff',
            fontSize: '0.85rem',
            fontWeight: 900,
            cursor: 'pointer',
          }}
        >
          {saving ? 'שומר...' : savedNotice ? '✓ נשמר בהצלחה!' : 'שמור הגדרות'}
        </button>
      </div>

      {/* Collapsible Reward Menu Table */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '18px',
          overflow: 'hidden',
          boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
        }}
      >
        <button
          type="button"
          onClick={() => setShowRewardMenu((v) => !v)}
          style={{
            width: '100%',
            padding: '0.8rem 0.95rem',
            background: '#ffffff',
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: 'pointer',
            fontSize: '0.84rem',
            fontWeight: 900,
            color: '#0f172a',
          }}
        >
          <span>טבלת תגמולים ואיזון נקודות</span>
          <span style={{ color: '#94a3b8' }}>{showRewardMenu ? '⌃' : '⌄'}</span>
        </button>
        {showRewardMenu && (
          <div style={{ padding: '0 0.9rem 0.85rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            {KIDS_REWARD_MENU_ROWS.map((row) => (
              <div
                key={row.label}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.45rem 0.6rem',
                  borderRadius: '10px',
                  background: '#f8fafc',
                  fontSize: '0.75rem',
                }}
              >
                <span style={{ fontWeight: 800, color: '#0f172a' }}>
                  {row.icon} {row.label}
                </span>
                <span style={{ fontWeight: 900, color: '#2563eb', whiteSpace: 'nowrap' }}>{row.xpText}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Advanced Settings Links (Curriculum Focus Units & Invite Members) */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '18px',
          overflow: 'hidden',
          boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
        }}
      >
        <button
          type="button"
          onClick={() => onOpenAdvancedCurriculum(activeLayer)}
          style={{
            width: '100%',
            padding: '0.8rem 0.95rem',
            background: '#ffffff',
            border: 'none',
            borderBottom: '1px solid #f1f5f9',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: 'pointer',
            fontSize: '0.84rem',
            fontWeight: 800,
            color: '#0f172a',
          }}
        >
          <span>מיקוד יחידות לימוד (דקדוק, מתמטיקה, עברית)</span>
          <span style={{ color: '#94a3b8' }}>‹</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenAdvancedLayerSettings(activeLayer)}
          style={{
            width: '100%',
            padding: '0.8rem 0.95rem',
            background: '#ffffff',
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: 'pointer',
            fontSize: '0.84rem',
            fontWeight: 800,
            color: '#0f172a',
          }}
        >
          <span>הזמנת ילדים / תלמידים והגדרות שיתוף</span>
          <span style={{ color: '#94a3b8' }}>‹</span>
        </button>
      </div>
    </div>
  );
};
