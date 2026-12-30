'use client';

import React, { useMemo, useState } from 'react';
import type { KidsLayerProgress } from '@/services/calendarLayerService';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';
import {
  computeLearningCurve,
  type LearningTopicKey,
} from '@/utils/learningCurveEngine';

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
  const [expandedBucket, setExpandedBucket] = useState<'independent' | 'assisted' | 'needsWork' | null>(null);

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
      const y = PAD_TOP + chartH * (1 - Math.max(0, Math.min(100, pt.masteryPct)) / 100);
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

  const readyY = PAD_TOP + chartH * (1 - 0.85);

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
      {/* Header + Mastery Badge */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
        <div>
          <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
            📈 עקומת למידה ושליטה לפי נושא
          </div>
          <div style={{ fontSize: '0.73rem', color: '#475569', fontWeight: 600, marginTop: '2px' }}>
            {curve.insightText}
          </div>
        </div>
        <div
          style={{
            padding: '0.32rem 0.65rem',
            borderRadius: '12px',
            background: curve.currentMasteryPct >= 85 ? '#ecfdf5' : '#eff6ff',
            border: curve.currentMasteryPct >= 85 ? '1px solid #a7f3d0' : '1px solid #bfdbfe',
            textAlign: 'center',
            flexShrink: 0,
          }}
        >
          <div
            dir="ltr"
            style={{
              fontSize: '1rem',
              fontWeight: 900,
              color: curve.currentMasteryPct >= 85 ? '#059669' : '#2563eb',
              lineHeight: 1.1,
            }}
          >
            {curve.currentMasteryPct}%
          </div>
          <div style={{ fontSize: '0.62rem', fontWeight: 800, color: '#64748b' }}>
            {curve.deltaPct > 0 ? `+${curve.deltaPct}% מגמה` : 'מדד שליטה'}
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

      {/* Smooth Apple SVG Learning Curve */}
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
          עדיין אין תרגולים מתועדים בנושא זה — ברגע שהילד יתרגל, העקומה תצויר כאן אוטומטית.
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

            {/* 85% Exam-Ready Dashed Target Line */}
            <line
              x1={PAD_X}
              y1={readyY}
              x2={W - PAD_X}
              y2={readyY}
              stroke="#10b981"
              strokeWidth="1"
              strokeDasharray="4 3"
              opacity="0.7"
            />
            <text x={W - PAD_X} y={readyY - 4} textAnchor="end" fontSize="8.5" fill="#059669" fontWeight="700">
              85% מוכן למבחן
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
                📅 {activePoint.label} • שליטה: <strong style={{ color: '#2563eb' }}>{activePoint.masteryPct}%</strong> ({activePoint.correctCount}/{activePoint.attemptsCount} נכון)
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

      {/* 3 Clickable Independence Cards (Tap any card to inspect the exact words!) */}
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
                {isOpen ? '▲ סגור' : '▼ הצג מילים'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Expanded Exact Word List Drill-Down */}
      {expandedBucket && (() => {
        const list =
          expandedBucket === 'independent'
            ? curve.independentItems
            : expandedBucket === 'assisted'
            ? curve.assistedItems
            : curve.needsWorkItems;
        const title =
          expandedBucket === 'independent'
            ? '✅ מילים/תרגילים שהילד שולט לבד (ללא רמזים):'
            : expandedBucket === 'assisted'
            ? '💡 מילים שנפתרו בעזרת רמזים:'
            : '🎯 מילים/תרגילים שדורשים חיזוק נוסף:';
        return (
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '12px',
              padding: '0.65rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.45rem',
            }}
          >
            <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a' }}>{title}</div>
            {list.length === 0 ? (
              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>אין פריטים בקטגוריה זו כרגע.</div>
            ) : (
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', maxHeight: '150px', overflowY: 'auto' }}>
                {list.slice(0, 45).map((item, idx) => (
                  <span
                    key={`${item.label}_${idx}`}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '999px',
                      padding: '3px 9px',
                      fontSize: '0.73rem',
                      fontWeight: 700,
                      color: '#0f172a',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <bdi style={{ fontWeight: 800, color: '#1d4ed8' }}>{item.label}</bdi>
                    {item.he && <span style={{ color: '#475569' }}>— {item.he}</span>}
                    {expandedBucket === 'assisted' && item.hintsUsed ? (
                      <span style={{ fontSize: '0.64rem', color: '#d97706' }}>({item.hintsUsed} רמזים)</span>
                    ) : null}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Peer / Grade-Level Benchmark Strip (Apple Health Style) */}
      <div
        style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '12px',
          padding: '0.6rem 0.72rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.35rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 900, color: curve.gradeBenchmark.relativeBandColor }}>
            {curve.gradeBenchmark.relativeBandLabel}
          </span>
          <span dir="ltr" style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569' }}>
            {curve.gradeBenchmark.targetProgressPct}% מיעד השכבה
          </span>
        </div>
        <div style={{ height: '7px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
          <div
            style={{
              width: `${Math.max(4, curve.gradeBenchmark.targetProgressPct)}%`,
              height: '100%',
              borderRadius: '999px',
              background: `linear-gradient(90deg, ${curve.gradeBenchmark.relativeBandColor}, #38bdf8)`,
              transition: 'width 0.35s ease',
            }}
          />
        </div>
        <div style={{ fontSize: '0.7rem', color: '#475569', fontWeight: 700 }}>
          🧠 {curve.gradeBenchmark.note}
        </div>
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', fontSize: '0.67rem', fontWeight: 800 }}>
          <span style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '999px', padding: '2px 7px', color: '#334155' }}>
            בסיסי (Band 1): {curve.gradeBenchmark.qualityBreakdown.band1}
          </span>
          <span style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '999px', padding: '2px 7px', color: '#1d4ed8' }}>
            מתקדם (Band 2): {curve.gradeBenchmark.qualityBreakdown.band2}
          </span>
          <span style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: '999px', padding: '2px 7px', color: '#6d28d9' }}>
            מצוינות (Band 3): {curve.gradeBenchmark.qualityBreakdown.band3}
          </span>
        </div>
        <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
          🎓 {curve.gradeBenchmark.curriculumNote}
        </div>
        {onTriggerLevelBoost && (
          <button
            type="button"
            onClick={onTriggerLevelBoost}
            style={{
              marginTop: '0.2rem',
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
            💪 העלה רמה / תן חיזוק ממוקד לילד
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
            : 'טרם תורגל מבחן הרכבת אותיות להכתבה מאז העדכון'}
        </span>
      </div>
    </div>
  );
};
