'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { KidsXpRules, StandaloneCalendarLayer } from '@/services/calendarLayerService';
import { GRADE_BAND_META, type KidsGradeBand, type KidsStudySubject } from '@/utils/kidsStudyEngine';
import { calculateParentGoalForecast, DEFAULT_DAILY_GAME_XP_BUDGET } from '@/utils/kidsEconomyEngine';

interface ParentHubSettingsTabProps {
  ownedKidsLayers: StandaloneCalendarLayer[];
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
  const [studySubject, setStudySubject] = useState<KidsStudySubject>(
    activeLayer?.kidsStudySubject || 'mix'
  );
  const [studyQuestionCount, setStudyQuestionCount] = useState<3 | 5>(
    activeLayer?.kidsStudyQuestionCount === 5 ? 5 : 3
  );
  const [requireParentApproval, setRequireParentApproval] = useState<boolean>(
    activeLayer?.kidsRequireParentApproval !== false
  );
  const [gameStageXp, setGameStageXp] = useState<number>(activeLayer?.kidsXpRules?.gameStageXp ?? 100);
  const [studyRoundXp, setStudyRoundXp] = useState<number>(activeLayer?.kidsXpRules?.studyRoundXp ?? 120);
  const [lessonXp, setLessonXp] = useState<number>(activeLayer?.kidsXpRules?.lesson ?? 100);
  const [boostMultiplier, setBoostMultiplier] = useState<number>(activeLayer?.kidsXpRules?.boostMultiplier ?? 2.5);
  const [dailyGameXpBudget, setDailyGameXpBudget] = useState<number>(
    activeLayer?.kidsXpRules?.dailyGameXpBudget ?? DEFAULT_DAILY_GAME_XP_BUDGET
  );
  const [showRewardMenu, setShowRewardMenu] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const debounceRef = useRef<number | null>(null);
  const savedTimerRef = useRef<number | null>(null);
  const isEditingGoalRef = useRef<boolean>(false);
  const isEditingTitleRef = useRef<boolean>(false);

  useEffect(() => {
    if (!activeLayer) return;
    if (!isEditingTitleRef.current) {
      setRewardTitle(activeLayer.kidsRewardTitle || '');
    }
    if (!isEditingGoalRef.current) {
      setGoalXpInput(String(activeLayer.kidsRewardGoalXp || 500));
    }
    setStudyGrade(activeLayer.kidsStudyGrade || 'g5_6');
    setStudySubject(activeLayer.kidsStudySubject || 'mix');
    setStudyQuestionCount(activeLayer.kidsStudyQuestionCount === 5 ? 5 : 3);
    setRequireParentApproval(activeLayer.kidsRequireParentApproval !== false);
    setGameStageXp(activeLayer.kidsXpRules?.gameStageXp ?? 100);
    setStudyRoundXp(activeLayer.kidsXpRules?.studyRoundXp ?? 120);
    setLessonXp(activeLayer.kidsXpRules?.lesson ?? 100);
    setBoostMultiplier(activeLayer.kidsXpRules?.boostMultiplier ?? 2.5);
    setDailyGameXpBudget(activeLayer.kidsXpRules?.dailyGameXpBudget ?? DEFAULT_DAILY_GAME_XP_BUDGET);
  }, [
    activeLayer?.id,
    activeLayer?.kidsRewardGoalXp,
    activeLayer?.kidsRewardTitle,
    activeLayer?.kidsStudyGrade,
    activeLayer?.kidsStudySubject,
    activeLayer?.kidsStudyQuestionCount,
    activeLayer?.kidsRequireParentApproval,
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
    dailyGameXpBudget,
  });

  const persistSettings = async (overrides?: {
    rewardTitle?: string;
    goalXp?: number;
    studyGrade?: KidsGradeBand;
    studySubject?: KidsStudySubject;
    studyQuestionCount?: 3 | 5;
    requireParentApproval?: boolean;
    gameStageXp?: number;
    studyRoundXp?: number;
    lessonXp?: number;
    boostMultiplier?: number;
    dailyGameXpBudget?: number;
  }) => {
    const nextTitle = (overrides?.rewardTitle ?? rewardTitle).trim() || 'פרס מיוחד 🏆';
    const nextGoal = Math.max(20, overrides?.goalXp ?? numericGoal);
    const nextGrade = overrides?.studyGrade ?? studyGrade;
    const nextSubject = overrides?.studySubject ?? studySubject;
    const nextCount = overrides?.studyQuestionCount ?? studyQuestionCount;
    const nextApproval = overrides?.requireParentApproval ?? requireParentApproval;
    const nextGameXp = Math.max(20, Math.min(1000, overrides?.gameStageXp ?? gameStageXp));
    const nextStudyXp = Math.max(20, Math.min(1000, overrides?.studyRoundXp ?? studyRoundXp));
    const nextLessonXp = Math.max(10, Math.min(1000, overrides?.lessonXp ?? lessonXp));
    const nextBoost = Math.max(1.5, Math.min(5, overrides?.boostMultiplier ?? boostMultiplier));
    const nextDailyBudget = Math.max(150, Math.min(2000, overrides?.dailyGameXpBudget ?? dailyGameXpBudget));

    setSaveState('saving');
    try {
      await onSaveLayerSettings(activeLayer.id, {
        kidsRewardTitle: nextTitle,
        kidsRewardGoalXp: nextGoal,
        kidsStudyGrade: nextGrade,
        kidsStudySubject: nextSubject,
        kidsStudyQuestionCount: nextCount,
        kidsRequireParentApproval: nextApproval,
        kidsXpRules: {
          ...(activeLayer.kidsXpRules || {}),
          gameStageXp: nextGameXp,
          studyRoundXp: nextStudyXp,
          lesson: nextLessonXp,
          boostMultiplier: nextBoost,
          dailyGameXpBudget: nextDailyBudget,
        },
      });
      setSaveState('saved');
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = window.setTimeout(() => setSaveState('idle'), 1600);
    } catch {
      setSaveState('idle');
    }
  };

  const scheduleTextAutoSave = (overrides: { rewardTitle?: string; goalXp?: number }) => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      void persistSettings(overrides);
    }, 550);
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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
          <span style={{ fontSize: '0.9rem', fontWeight: 900, color: '#0f172a' }}>יעד ופרס</span>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 800,
              color: saveState === 'saved' ? '#15803d' : saveState === 'saving' ? '#2563eb' : '#94a3b8',
              background: saveState === 'saved' ? '#dcfce7' : saveState === 'saving' ? '#eff6ff' : '#f1f5f9',
              padding: '0.16rem 0.5rem',
              borderRadius: '999px',
            }}
          >
            {saveState === 'saving' ? 'שומר...' : saveState === 'saved' ? '✓ נשמר אוטומטית' : 'שמירה אוטומטית פעילה'}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#475569' }}>שם הפרס</label>
          <input
            type="text"
            value={rewardTitle}
            onFocus={() => {
              isEditingTitleRef.current = true;
            }}
            onChange={(e) => {
              const v = e.target.value;
              setRewardTitle(v);
              scheduleTextAutoSave({ rewardTitle: v });
            }}
            onBlur={() => {
              isEditingTitleRef.current = false;
              void persistSettings({ rewardTitle });
            }}
            placeholder="לדוגמה: Fortnite / V-Bucks או שעת משחק"
            style={{
              width: '100%',
              boxSizing: 'border-box',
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
            type="text"
            inputMode="numeric"
            value={goalXpInput}
            onFocus={() => {
              isEditingGoalRef.current = true;
            }}
            onChange={(e) => {
              const digitsOnly = e.target.value.replace(/[^\d]/g, '');
              setGoalXpInput(digitsOnly);
              // Cancel any pending stale auto-save immediately so backspacing NEVER resurrects old digits like "42"!
              if (debounceRef.current) {
                window.clearTimeout(debounceRef.current);
                debounceRef.current = null;
              }
              const parsed = Number(digitsOnly);
              if (digitsOnly.length > 0 && Number.isFinite(parsed) && parsed >= 20) {
                scheduleTextAutoSave({ goalXp: parsed });
              }
            }}
            onBlur={() => {
              isEditingGoalRef.current = false;
              const parsed = Number(goalXpInput);
              const safeGoal = Number.isFinite(parsed) && parsed >= 20 ? parsed : 200;
              setGoalXpInput(String(safeGoal));
              void persistSettings({ goalXp: safeGoal });
            }}
            placeholder="הזן יעד נקודות..."
            style={{
              width: '100%',
              boxSizing: 'border-box',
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
                onClick={() => {
                  setGoalXpInput(String(preset.val));
                  void persistSettings({ goalXp: preset.val });
                }}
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
                onClick={() => {
                  setStudyGrade(g);
                  void persistSettings({ studyGrade: g });
                }}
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

        {/* Active Study Subject Focus (Single Source of Truth per Kid/Student!) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.2rem' }}>
          <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#475569' }}>
            מיקוד מקצוע פעיל עבור {activeLayer.title}
          </label>
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {([
              { id: 'mix', label: '🎲 מיקס מכולם' },
              { id: 'mix_exams', label: '🎯 מיקוד מבחנים' },
              { id: 'math', label: '🔢 מתמטיקה' },
              { id: 'english', label: '🇬🇧 אנגלית ודקדוק' },
              { id: 'hebrew', label: '📖 עברית' },
              { id: 'general', label: '🌍 ידע כללי' },
            ] as Array<{ id: KidsStudySubject; label: string }>).map((subj) => {
              const active = studySubject === subj.id;
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => {
                    setStudySubject(subj.id);
                    void persistSettings({ studySubject: subj.id });
                  }}
                  style={{
                    border: active ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                    background: active ? '#e0f2fe' : '#ffffff',
                    color: active ? '#0369a1' : '#334155',
                    borderRadius: '10px',
                    padding: '0.38rem 0.62rem',
                    fontSize: '0.74rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  {subj.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Daily Question Count + Parent Approval + Optional Apply-to-All-Kids */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.2rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#475569' }}>שאלות בסבב:</span>
            {([3, 5] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => {
                  setStudyQuestionCount(cnt);
                  void persistSettings({ studyQuestionCount: cnt });
                }}
                style={{
                  border: studyQuestionCount === cnt ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                  background: studyQuestionCount === cnt ? '#eef2ff' : '#ffffff',
                  color: studyQuestionCount === cnt ? '#4338ca' : '#475569',
                  borderRadius: '8px',
                  padding: '0.24rem 0.56rem',
                  fontSize: '0.73rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                {cnt} שאלות
              </button>
            ))}
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.74rem', fontWeight: 800, color: '#334155', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={requireParentApproval}
              onChange={(e) => {
                const next = e.target.checked;
                setRequireParentApproval(next);
                void persistSettings({ requireParentApproval: next });
              }}
            />
            <span>אישור הורה למשימות</span>
          </label>
        </div>

        {ownedKidsLayers.length > 1 && (
          <button
            type="button"
            onClick={async () => {
              setSaveState('saving');
              try {
                await Promise.all(
                  ownedKidsLayers.map((l) =>
                    onSaveLayerSettings(l.id, {
                      kidsStudySubject: studySubject,
                      kidsStudyQuestionCount: studyQuestionCount,
                      kidsRequireParentApproval: requireParentApproval,
                    })
                  )
                );
                setSaveState('saved');
              } catch {
                setSaveState('idle');
              }
            }}
            style={{
              alignSelf: 'flex-start',
              border: '1px solid #c7d2fe',
              background: '#eef2ff',
              color: '#3730a3',
              borderRadius: '10px',
              padding: '0.36rem 0.7rem',
              fontSize: '0.72rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            👥 החל מקצוע ושאלות אלו על כל הילדים ({ownedKidsLayers.length})
          </button>
        )}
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
              כל שינוי נשמר אוטומטית ומיידית ללא צורך בלחיצת שמור:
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
                onChange: (v: number) => {
                  setGameStageXp(v);
                  void persistSettings({ gameStageXp: v });
                },
              },
              {
                icon: '📖',
                label: 'תרגול מילים / הכתבה / אתגר יומי',
                sub: `מדליק אוטומטית בוסט ×${boostMultiplier} למשחקים (15 דק׳)`,
                val: studyRoundXp,
                step: 20,
                min: 40,
                max: 500,
                onChange: (v: number) => {
                  setStudyRoundXp(v);
                  void persistSettings({ studyRoundXp: v });
                },
              },
              {
                icon: '⚖️',
                label: 'תקציב XP יומי מלא ממשחקים (מנוע גלובלי)',
                sub: 'עד סכום זה 100% XP • מעליו 40%→20% (לעולם לא 0!) • למידה והכתבות תמיד 100%',
                val: dailyGameXpBudget,
                step: 50,
                min: 150,
                max: 2000,
                onChange: (v: number) => {
                  setDailyGameXpBudget(v);
                  void persistSettings({ dailyGameXpBudget: v });
                },
              },
              {
                icon: '📚',
                label: 'שיעור פרטי / מטלת הורה',
                sub: 'ברירת מחדל לשיעורים פרטיים ביומן',
                val: lessonXp,
                step: 10,
                min: 20,
                max: 500,
                onChange: (v: number) => {
                  setLessonXp(v);
                  void persistSettings({ lessonXp: v });
                },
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
                    onClick={() => {
                      setBoostMultiplier(m);
                      void persistSettings({ boostMultiplier: m });
                    }}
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
