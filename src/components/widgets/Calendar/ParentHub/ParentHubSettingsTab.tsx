'use client';

import React, { useEffect, useState } from 'react';
import type { KidsXpRules, StandaloneCalendarLayer } from '@/services/calendarLayerService';
import { GRADE_BAND_META, type KidsGradeBand } from '@/utils/kidsStudyEngine';
import { calculateParentGoalForecast } from '@/utils/kidsEconomyEngine';

interface ParentHubSettingsTabProps {
  ownedKidsLayers: StandaloneCalendarLayer[];
  onSaveLayerSettings: (
    layerId: string,
    patch: {
      kidsRewardTitle?: string;
      kidsRewardGoalXp?: number;
      kidsStudyGrade?: KidsGradeBand;
      kidsXpRules?: KidsXpRules;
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
  const [gameStageXp, setGameStageXp] = useState<number>(activeLayer?.kidsXpRules?.gameStageXp ?? 100);
  const [studyRoundXp, setStudyRoundXp] = useState<number>(activeLayer?.kidsXpRules?.studyRoundXp ?? 120);
  const [lessonXp, setLessonXp] = useState<number>(activeLayer?.kidsXpRules?.lesson ?? 100);
  const [boostMultiplier, setBoostMultiplier] = useState<number>(activeLayer?.kidsXpRules?.boostMultiplier ?? 2.5);
  const [showRewardMenu, setShowRewardMenu] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!activeLayer) return;
    setRewardTitle(activeLayer.kidsRewardTitle || '');
    setGoalXpInput(String(activeLayer.kidsRewardGoalXp || 500));
    setStudyGrade(activeLayer.kidsStudyGrade || 'g5_6');
    setGameStageXp(activeLayer.kidsXpRules?.gameStageXp ?? 100);
    setStudyRoundXp(activeLayer.kidsXpRules?.studyRoundXp ?? 120);
    setLessonXp(activeLayer.kidsXpRules?.lesson ?? 100);
    setBoostMultiplier(activeLayer.kidsXpRules?.boostMultiplier ?? 2.5);
  }, [
    activeLayer?.id,
    activeLayer?.kidsRewardGoalXp,
    activeLayer?.kidsRewardTitle,
    activeLayer?.kidsStudyGrade,
    activeLayer?.kidsXpRules,
  ]);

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
        kidsXpRules: {
          ...(activeLayer.kidsXpRules || {}),
          gameStageXp: Math.max(20, Math.min(1000, gameStageXp)),
          studyRoundXp: Math.max(20, Math.min(1000, studyRoundXp)),
          lesson: Math.max(10, Math.min(1000, lessonXp)),
          boostMultiplier: Math.max(1.5, Math.min(5, boostMultiplier)),
        },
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
          <div style={{ padding: '0 0.9rem 0.9rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ fontSize: '0.73rem', fontWeight: 600, color: '#64748b' }}>
              שלוט ישירות בכמות הנקודות שהילד מקבל בכל פעילות (ולחץ ״שמור ניקוד״):
            </div>

            {[
              {
                icon: '⚔️',
                label: 'שלב משחק (הרפתקאות / בוסים)',
                sub: `עם בוסט ×${boostMultiplier} ל-15 דק׳: +${Math.round(gameStageXp * boostMultiplier)} ⭐`,
                val: gameStageXp,
                step: 25,
                min: 25,
                max: 500,
                onChange: setGameStageXp,
              },
              {
                icon: '📖',
                label: 'תרגול מילים / הכתבה / אתגר יומי',
                sub: `מדליק אוטומטית בוסט ×${boostMultiplier} למשחקים (15 דק׳)`,
                val: studyRoundXp,
                step: 20,
                min: 40,
                max: 500,
                onChange: setStudyRoundXp,
              },
              {
                icon: '📚',
                label: 'שיעור פרטי / מטלת הורה',
                sub: 'ברירת מחדל לשיעורים פרטיים ביומן',
                val: lessonXp,
                step: 10,
                min: 20,
                max: 500,
                onChange: setLessonXp,
              },
            ].map((item) => (
              <div
                key={item.label}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  padding: '0.55rem 0.65rem',
                  borderRadius: '12px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '0.79rem', fontWeight: 900, color: '#0f172a' }}>
                    {item.icon} {item.label}
                  </div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', marginTop: '0.1rem' }}>
                    {item.sub}
                  </div>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() => item.onChange(Math.max(item.min, item.val - item.step))}
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      cursor: 'pointer',
                    }}
                  >
                    −
                  </button>
                  <span
                    dir="ltr"
                    style={{
                      minWidth: '52px',
                      textAlign: 'center',
                      fontSize: '0.82rem',
                      fontWeight: 900,
                      color: '#2563eb',
                    }}
                  >
                    +{item.val} ⭐
                  </span>
                  <button
                    type="button"
                    onClick={() => item.onChange(Math.min(item.max, item.val + item.step))}
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      cursor: 'pointer',
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}

            {/* Boost Multiplier Picker */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                padding: '0.55rem 0.65rem',
                borderRadius: '12px',
                background: '#fffbeb',
                border: '1px solid #fde68a',
              }}
            >
              <div>
                <div style={{ fontSize: '0.79rem', fontWeight: 900, color: '#92400e' }}>
                  ⚡ עוצמת בוסט (15 דק׳ אחרי תרגול)
                </div>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#b45309' }}>
                  מכפיל נקודות במשחקים עם שעון עצר חי
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.25rem', flexShrink: 0 }}>
                {[2, 2.5, 3].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setBoostMultiplier(m)}
                    style={{
                      border: boostMultiplier === m ? '1.5px solid #d97706' : '1px solid #fcd34d',
                      background: boostMultiplier === m ? '#f59e0b' : '#ffffff',
                      color: boostMultiplier === m ? '#ffffff' : '#92400e',
                      borderRadius: '8px',
                      padding: '0.26rem 0.48rem',
                      fontSize: '0.74rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    ×{m}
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
                padding: '0.56rem',
                borderRadius: '11px',
                border: 'none',
                background: savedNotice ? '#16a34a' : '#2563eb',
                color: '#ffffff',
                fontSize: '0.8rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              {saving ? 'שומר...' : savedNotice ? '✓ הניקוד נשמר!' : 'שמור ניקוד ותגמולים'}
            </button>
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
