'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { KidsLayerProgress } from '@/services/calendarLayerService';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';
import {
  computeLearningCurve,
  type LearningTopicKey,
} from '@/utils/learningCurveEngine';
import {
  fetchRealGradeCohortStats,
  type RealGradeCohortStats,
} from '@/services/kidsLeaderboardService';
import type { KidsGradeBand } from '@/utils/kidsStudyEngine';

interface ParentLearningCurveCardProps {
  progress: KidsLayerProgress;
  customVocab?: KidsCustomVocabItem[];
  todayIso: string;
  gradeBand?: string;
  onTriggerLevelBoost?: () => void;
}

const TOPIC_TABS: Array<{ id: LearningTopicKey; label: string }> = [
  { id: 'spelling_vocab', label: '🔤 הכתבה ומילים' },
  { id: 'english', label: '🇬🇧 אנגלית' },
  { id: 'math', label: '📐 מתמטיקה' },
  { id: 'hebrew', label: '📖 עברית' },
  { id: 'all', label: '✨ הכל' },
];

export const ParentLearningCurveCard: React.FC<ParentLearningCurveCardProps> = ({
  progress,
  customVocab = [],
  todayIso,
  gradeBand = 'g5_6',
  onTriggerLevelBoost,
}) => {
  const [topic, setTopic] = useState<LearningTopicKey>('spelling_vocab');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [selectedExamIdx, setSelectedExamIdx] = useState<number>(0);
  const [expandedBucket, setExpandedBucket] = useState<'independent' | 'assisted' | 'needsWork' | null>(null);
  const [cohortStats, setCohortStats] = useState<RealGradeCohortStats | null>(null);

  useEffect(() => {
    let active = true;
    fetchRealGradeCohortStats(
      (gradeBand as KidsGradeBand) || 'g5_6',
      Number(progress.xp || 0)
    )
      .then((res) => {
        if (active) setCohortStats(res);
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      active = false;
    };
  }, [gradeBand, progress.xp]);

  const curve = useMemo(
    () =>
      computeLearningCurve({
        attempts: progress.studyAttemptLog || [],
        customVocab,
        masteredWords: progress.masteredWords || [],
        weakWords: progress.weakWords || [],
        topic,
        todayIso,
        gradeBand,
      }),
    [progress.studyAttemptLog, progress.masteredWords, progress.weakWords, customVocab, topic, todayIso, gradeBand]
  );

  const activePoint =
    selectedIdx !== null && curve.points[selectedIdx]
      ? curve.points[selectedIdx]
      : curve.points.length > 0
      ? curve.points[curve.points.length - 1]
      : null;

  const activeExam =
    curve.upcomingExamReadiness[selectedExamIdx] || curve.upcomingExamReadiness[0] || null;

  // SVG Geometry
  const W = 320;
  const H = 132;
  const PAD_X = 22;
  const PAD_TOP = 16;
  const PAD_BOTTOM = 24;
  const chartW = W - PAD_X * 2;
  const chartH = H - PAD_TOP - PAD_BOTTOM;

  const coords = useMemo(() => {
    const n = curve.points.length;
    if (n === 0) return [];
    return curve.points.map((pt, i) => {
      const x = n === 1 ? PAD_X + chartW / 2 : PAD_X + (i / (n - 1)) * chartW;
      const y = PAD_TOP + chartH * (1 - Math.max(0, Math.min(100, pt.dailyAccuracyPct)) / 100);
      return { x, y, pt, i };
    });
  }, [curve.points, chartW, chartH]);

  const linePath = useMemo(() => {
    if (coords.length === 0) return '';
    return coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  }, [coords]);

  const areaPath = useMemo(() => {
    if (coords.length < 2) return '';
    const baseY = PAD_TOP + chartH;
    return `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY} L ${coords[0].x.toFixed(1)} ${baseY} Z`;
  }, [coords, linePath, chartH]);

  const targetY = PAD_TOP + chartH * (1 - 0.85);
  const showExamCard = (topic === 'spelling_vocab' || topic === 'english') && activeExam !== null;

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: '18px',
        padding: '0.95rem',
        boxShadow: '0 2px 10px rgba(15,23,42,0.05)',
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
      }}
    >
      {/* Header + True Daily Accuracy Badge */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
        <div>
          <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
            📈 עקומת דיוק ושליטה לפי נושא
          </div>
          <div style={{ fontSize: '0.73rem', color: '#475569', fontWeight: 600, marginTop: '2px' }}>
            {curve.insightText}
          </div>
        </div>
        <div
          style={{
            padding: '0.32rem 0.65rem',
            borderRadius: '12px',
            background: curve.latestDayAccuracyPct >= 85 ? '#ecfdf5' : '#eff6ff',
            border: curve.latestDayAccuracyPct >= 85 ? '1px solid #a7f3d0' : '1px solid #bfdbfe',
            textAlign: 'center',
            flexShrink: 0,
          }}
        >
          <div
            dir="ltr"
            style={{
              fontSize: '1rem',
              fontWeight: 900,
              color: curve.latestDayAccuracyPct >= 85 ? '#059669' : '#2563eb',
              lineHeight: 1.1,
            }}
          >
            {curve.latestDayAccuracyPct}%
          </div>
          <div style={{ fontSize: '0.61rem', fontWeight: 800, color: '#64748b' }}>
            דיוק בסשן האחרון
          </div>
        </div>
      </div>

      {/* Topic Selector Pills */}
      <div style={{ display: 'flex', gap: '0.3rem', overflowX: 'auto', paddingBottom: '2px' }}>
        {TOPIC_TABS.map((t) => {
          const active = topic === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTopic(t.id);
                setSelectedIdx(null);
                setExpandedBucket(null);
              }}
              style={{
                flexShrink: 0,
                padding: '0.32rem 0.65rem',
                borderRadius: '999px',
                border: active ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                background: active ? '#eff6ff' : '#f8fafc',
                color: active ? '#1d4ed8' : '#475569',
                fontSize: '0.74rem',
                fontWeight: active ? 800 : 600,
                cursor: 'pointer',
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* STRICT Per-Exam Readiness Card (NEVER mixes past exams with upcoming exam!) */}
      {showExamCard && activeExam && (
        <div
          style={{
            background: 'linear-gradient(135deg, #f0fdf4, #eff6ff)',
            border: '1.5px solid #86efac',
            borderRadius: '14px',
            padding: '0.68rem 0.78rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#065f46' }}>
              🎯 מוכנות למבחן ספציפי: {activeExam.examTitle}
            </div>
            <span
              dir="ltr"
              style={{
                fontSize: '0.82rem',
                fontWeight: 900,
                color: activeExam.readinessPct >= 85 ? '#059669' : '#2563eb',
                background: '#ffffff',
                border: '1px solid #bbf7d0',
                borderRadius: '999px',
                padding: '2px 8px',
              }}
            >
              {activeExam.readinessPct}% ({activeExam.independentCount}/{activeExam.totalWords})
            </span>
          </div>

          <div style={{ fontSize: '0.7rem', color: '#334155', fontWeight: 700 }}>
            📅 מועד המבחן: <strong>{activeExam.examDateHebrew}</strong>
            {typeof activeExam.daysUntil === 'number' && activeExam.daysUntil >= 0
              ? ` (${activeExam.daysUntil === 0 ? 'היום!' : `בעוד ${activeExam.daysUntil} ימים`})`
              : ''}
            {' '}• מחושב <strong>אך ורק</strong> על {activeExam.totalWords} מילות המבחן הזה (ללא ערבוב מבחנים קודמים)
          </div>

          {/* Multi-exam switcher if parent scheduled more than 1 upcoming exam */}
          {curve.upcomingExamReadiness.length > 1 && (
            <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
              {curve.upcomingExamReadiness.map((ex, idx) => {
                const isSel = idx === (selectedExamIdx < curve.upcomingExamReadiness.length ? selectedExamIdx : 0);
                return (
                  <button
                    key={ex.examKey}
                    type="button"
                    onClick={() => setSelectedExamIdx(idx)}
                    style={{
                      padding: '2px 8px',
                      borderRadius: '999px',
                      fontSize: '0.67rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      border: isSel ? '1.5px solid #059669' : '1px solid #cbd5e1',
                      background: isSel ? '#ecfdf5' : '#ffffff',
                      color: isSel ? '#065f46' : '#475569',
                    }}
                  >
                    {ex.examDateHebrew} ({ex.readinessPct}%)
                  </button>
                );
              })}
            </div>
          )}

          <div style={{ height: '7px', borderRadius: '999px', background: '#dcfce7', overflow: 'hidden' }}>
            <div
              style={{
                width: `${Math.max(4, activeExam.readinessPct)}%`,
                height: '100%',
                borderRadius: '999px',
                background: activeExam.readinessPct >= 85 ? '#059669' : '#2563eb',
                transition: 'width 0.35s ease',
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', fontSize: '0.68rem', fontWeight: 700, color: '#334155' }}>
            <span>✅ לבד: {activeExam.independentCount}</span>
            {activeExam.assistedCount > 0 && <span>💡 עם רמזים: {activeExam.assistedCount}</span>}
            {activeExam.needsWorkCount > 0 && <span style={{ color: '#dc2626' }}>🎯 לחיזוק: {activeExam.needsWorkCount}</span>}
            {activeExam.unpracticedCount > 0 && <span style={{ color: '#64748b' }}>⏳ טרם תורגלו: {activeExam.unpracticedCount}</span>}
          </div>
        </div>
      )}

      {/* Smooth Apple SVG Daily Accuracy Curve */}
      {coords.length === 0 ? (
        <div
          style={{
            background: '#f8fafc',
            borderRadius: '14px',
            padding: '1.25rem 0.85rem',
            textAlign: 'center',
            fontSize: '0.78rem',
            color: '#64748b',
            fontWeight: 700,
            border: '1px dashed #cbd5e1',
          }}
        >
          עדיין אין תרגולים מתועדים בנושא זה — ברגע שהילד יתרגל, עקומת הדיוק היומית תצויר כאן.
        </div>
      ) : (
        <div style={{ background: '#f8fafc', borderRadius: '14px', padding: '0.45rem 0.35rem 0.3rem', border: '1px solid #e2e8f0' }}>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
            <defs>
              <linearGradient id="learningCurveAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* 85% Reference Target Line (clearly labeled "יעד 85%" — NOT generic exam readiness) */}
            <line
              x1={PAD_X}
              y1={targetY}
              x2={W - PAD_X}
              y2={targetY}
              stroke="#10b981"
              strokeWidth="1"
              strokeDasharray="4 3"
              opacity="0.7"
            />
            <text x={W - PAD_X} y={targetY - 4} textAnchor="end" fontSize="8.5" fill="#059669" fontWeight="700">
              יעד דיוק 85%
            </text>

            {/* Area + Line */}
            {areaPath && <path d={areaPath} fill="url(#learningCurveAreaGrad)" />}
            {coords.length >= 2 && (
              <path
                d={linePath}
                fill="none"
                stroke="#2563eb"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Interactive Day Dots */}
            {coords.map(({ x, y, pt, i }) => {
              const isSelected = activePoint?.date === pt.date;
              const dotColor = pt.hasSpelling ? '#7c3aed' : pt.hasGame ? '#2563eb' : '#059669';
              return (
                <g key={pt.date} onClick={() => setSelectedIdx(i)} style={{ cursor: 'pointer' }}>
                  <circle
                    cx={x}
                    cy={y}
                    r={isSelected ? 6 : 4.2}
                    fill={dotColor}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  {(coords.length <= 7 || i === 0 || i === coords.length - 1 || isSelected) && (
                    <text
                      x={x}
                      y={H - 6}
                      textAnchor="middle"
                      fontSize="8.5"
                      fill={isSelected ? '#0f172a' : '#64748b'}
                      fontWeight={isSelected ? '800' : '600'}
                    >
                      {pt.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Selected Day Micro-Tooltip */}
          {activePoint && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.4rem',
                flexWrap: 'wrap',
                padding: '0.35rem 0.55rem 0.15rem',
                borderTop: '1px solid #e2e8f0',
                fontSize: '0.72rem',
                color: '#334155',
                fontWeight: 700,
              }}
            >
              <span>
                📅 {activePoint.label} • דיוק בסשן:{' '}
                <strong style={{ color: activePoint.dailyAccuracyPct >= 85 ? '#059669' : '#2563eb' }}>
                  {activePoint.dailyAccuracyPct}%
                </strong>{' '}
                ({activePoint.correctCount}/{activePoint.attemptsCount} נכון)
              </span>
              <div style={{ display: 'flex', gap: '0.3rem' }}>
                {activePoint.hasSpelling && <span style={{ color: '#7c3aed' }}>🔤 הכתבה</span>}
                {activePoint.hasGame && <span style={{ color: '#2563eb' }}>⚔️ משחק</span>}
                {activePoint.hasStudy && <span style={{ color: '#059669' }}>📝 תרגול</span>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3 Mutually-Exclusive Clickable Buckets (ZERO duplicates possible!) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
        {([
          {
            id: 'independent' as const,
            count: curve.independentCount,
            label: '✅ לבד (בלי רמזים)',
            bg: '#ecfdf5',
            border: '#a7f3d0',
            activeBorder: '#059669',
            numColor: '#059669',
            textColor: '#065f46',
          },
          {
            id: 'assisted' as const,
            count: curve.assistedCount,
            label: '💡 עם רמזים',
            bg: '#fffbeb',
            border: '#fde68a',
            activeBorder: '#d97706',
            numColor: '#d97706',
            textColor: '#92400e',
          },
          {
            id: 'needsWork' as const,
            count: curve.needsWorkCount,
            label: '🎯 דורש חיזוק',
            bg: '#fef2f2',
            border: '#fecaca',
            activeBorder: '#dc2626',
            numColor: '#dc2626',
            textColor: '#991b1b',
          },
        ]).map((b) => {
          const isOpen = expandedBucket === b.id;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => setExpandedBucket(isOpen ? null : b.id)}
              style={{
                background: b.bg,
                border: isOpen ? `2px solid ${b.activeBorder}` : `1px solid ${b.border}`,
                borderRadius: '11px',
                padding: '0.48rem 0.32rem',
                textAlign: 'center',
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: '0.96rem', fontWeight: 900, color: b.numColor }}>{b.count}</div>
              <div style={{ fontSize: '0.65rem', fontWeight: 800, color: b.textColor }}>{b.label}</div>
              <div style={{ fontSize: '0.58rem', color: b.textColor, opacity: 0.78, marginTop: '1px' }}>
                {isOpen ? '▲ סגור' : '▼ הצג פירוט'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Expanded Clean Word List (Vocab cleanly separated from Grammar/Exercises!) */}
      {expandedBucket && (() => {
        const list =
          expandedBucket === 'independent'
            ? curve.independentItems
            : expandedBucket === 'assisted'
            ? curve.assistedItems
            : curve.needsWorkItems;
        const vocabItems = list.filter((i) => i.kind === 'vocab');
        const grammarItems = list.filter((i) => i.kind === 'grammar');
        const exerciseItems = list.filter((i) => i.kind === 'exercise');
        const title =
          expandedBucket === 'independent'
            ? '✅ פריטים שהילד פתר לבד (ללא רמזים):'
            : expandedBucket === 'assisted'
            ? '💡 פריטים שנפתרו בעזרת רמזים:'
            : '🎯 פריטים שדורשים חיזוק נוסף:';

        return (
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '12px',
              padding: '0.65rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a' }}>{title}</div>
            {list.length === 0 ? (
              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>אין פריטים בקטגוריה זו כרגע.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '190px', overflowY: 'auto' }}>
                {vocabItems.length > 0 && (
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {vocabItems.slice(0, 45).map((item) => (
                      <span
                        key={item.key}
                        style={{
                          background: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: '999px',
                          padding: '3px 10px',
                          fontSize: '0.73rem',
                          fontWeight: 700,
                          color: '#0f172a',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}
                      >
                        <bdi dir="ltr" style={{ fontWeight: 800, color: '#1d4ed8' }}>{item.label}</bdi>
                        {item.he && <span style={{ color: '#475569' }}>— {item.he}</span>}
                        {expandedBucket === 'assisted' && item.hintsUsed ? (
                          <span style={{ fontSize: '0.64rem', color: '#d97706' }}>({item.hintsUsed} רמזים)</span>
                        ) : null}
                      </span>
                    ))}
                  </div>
                )}

                {grammarItems.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    <div style={{ fontSize: '0.69rem', fontWeight: 800, color: '#475569' }}>
                      📝 תרגילי דקדוק והשלמת משפטים ({grammarItems.length}):
                    </div>
                    {grammarItems.slice(0, 15).map((item) => (
                      <div
                        key={item.key}
                        dir="ltr"
                        style={{
                          background: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: '9px',
                          padding: '5px 9px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          color: '#1e293b',
                          textAlign: 'left',
                        }}
                      >
                        {item.label}
                      </div>
                    ))}
                  </div>
                )}

                {exerciseItems.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    {exerciseItems.slice(0, 20).map((item) => (
                      <div
                        key={item.key}
                        style={{
                          background: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: '9px',
                          padding: '5px 9px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          color: '#1e293b',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                        }}
                      >
                        <span>{item.label}</span>
                        {item.he && <strong style={{ color: '#1d4ed8', flexShrink: 0 }}>{item.he}</strong>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Real Subtopic Diagnostic Breakdown (Math & English Skills!) */}
      {curve.subtopicBreakdown.length > 0 && (
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '0.6rem 0.72rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
          }}
        >
          <div style={{ fontSize: '0.74rem', fontWeight: 900, color: '#0f172a' }}>
            🧩 אבחון חוזקות ופערים לפי תתי-נושאים:
          </div>
          {curve.subtopicBreakdown.map((sub) => {
            const barColor =
              sub.accuracyPct >= 80 ? '#059669' : sub.accuracyPct >= 60 ? '#d97706' : '#dc2626';
            return (
              <div key={sub.id} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.71rem', fontWeight: 700, color: '#334155' }}>
                  <span>{sub.label}</span>
                  <span dir="ltr" style={{ color: barColor, fontWeight: 800 }}>
                    {sub.accuracyPct}% ({sub.correct}/{sub.total})
                  </span>
                </div>
                <div style={{ height: '6px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${Math.max(4, sub.accuracyPct)}%`,
                      height: '100%',
                      borderRadius: '999px',
                      background: barColor,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 100% Honest Ministry of Education Context + Real Anonymized Peer Cohort (ZERO Fake "Top 35%"!) */}
      <div
        style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '12px',
          padding: '0.62rem 0.74rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.38rem',
        }}
      >
        <div style={{ fontSize: '0.75rem', fontWeight: 900, color: '#0f172a' }}>
          🎓 תוכנית הלימודים הרשמית — {curve.curriculumContext.gradeLabel}
        </div>
        <div style={{ fontSize: '0.7rem', color: '#334155', fontWeight: 700, lineHeight: 1.45 }}>
          {curve.curriculumContext.officialScopeText}
        </div>
        <div style={{ fontSize: '0.67rem', color: '#64748b', lineHeight: 1.4 }}>
          {curve.curriculumContext.gapNoteText}
        </div>

        {topic !== 'math' && (
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', fontSize: '0.67rem', fontWeight: 800, marginTop: '2px' }}>
            <span style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '999px', padding: '2px 8px', color: '#0f172a' }}>
              מאומתות באפליקציה: {curve.curriculumContext.verifiedMasteredWordsCount} מילים
            </span>
            <span style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '999px', padding: '2px 7px', color: '#334155' }}>
              בסיסי: {curve.curriculumContext.qualityBreakdown.band1}
            </span>
            <span style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '999px', padding: '2px 7px', color: '#1d4ed8' }}>
              בינוני: {curve.curriculumContext.qualityBreakdown.band2}
            </span>
            <span style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: '999px', padding: '2px 7px', color: '#6d28d9' }}>
              מתקדם: {curve.curriculumContext.qualityBreakdown.band3}
            </span>
          </div>
        )}

        {/* 100% Real Peer Comparison (NEVER shows fake percentile when < 20 real students!) */}
        <div
          style={{
            marginTop: '2px',
            padding: '0.45rem 0.6rem',
            borderRadius: '9px',
            background: '#ffffff',
            border: '1px dashed #cbd5e1',
            fontSize: '0.7rem',
            fontWeight: 700,
            color: '#475569',
          }}
        >
          {cohortStats && cohortStats.realPercentileTopPct !== null ? (
            <span style={{ color: '#059669' }}>
              📊 דירוג אמיתי מול {cohortStats.realStudentCount} תלמידים ב{curve.curriculumContext.gradeLabel}:{' '}
              <strong>Top {cohortStats.realPercentileTopPct}%</strong>
            </span>
          ) : (
            <span>
              📊 השוואה אמיתית לבני גילו ({curve.curriculumContext.gradeLabel}): תיפתח אוטומטית עם הצטרפות{' '}
              {cohortStats?.minRequired ?? 20} תלמידים אמיתיים בשכבה (כרגע במערכת:{' '}
              <strong>{cohortStats ? cohortStats.realStudentCount : '...'}</strong> — ללא בוטים וללא הערכות מומצאות).
            </span>
          )}
        </div>

        {onTriggerLevelBoost && (
          <button
            type="button"
            onClick={onTriggerLevelBoost}
            style={{
              marginTop: '0.15rem',
              padding: '0.46rem 0.75rem',
              borderRadius: '10px',
              border: 'none',
              background: 'linear-gradient(135deg, #2563eb, #4f46e5)',
              color: '#ffffff',
              fontSize: '0.76rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            💪 תן חיזוק ממוקד לילד
          </button>
        )}
      </div>

      {/* Dedicated Spelling ("הרכב מילה") Parent Feedback Strip */}
      <div
        style={{
          background: '#f5f3ff',
          border: '1px solid #ddd6fe',
          borderRadius: '12px',
          padding: '0.55rem 0.7rem',
          fontSize: '0.75rem',
          color: '#4c1d95',
          fontWeight: 700,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        <span>
          🔤 <strong>תרגול הכתבה (הרכב מילה):</strong>{' '}
          {curve.spellingWordsPracticed > 0
            ? `תורגלו ${curve.spellingWordsPracticed} מילים ב-${curve.spellingSessionsCount} ימים (${curve.spellingHintFreePct}% ללא רמזים)`
            : 'טרם תורגל מבחן הרכבת אותיות להכתבה'}
        </span>
      </div>
    </div>
  );
};
