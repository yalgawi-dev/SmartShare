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
}) => {
  const [topic, setTopic] = useState<LearningTopicKey>('spelling_vocab');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const curve = useMemo(
    () =>
      computeLearningCurve({
        attempts: progress.studyAttemptLog || [],
        customVocab,
        masteredWords: progress.masteredWords || [],
        weakWords: progress.weakWords || [],
        topic,
        todayIso,
      }),
    [progress.studyAttemptLog, progress.masteredWords, progress.weakWords, customVocab, topic, todayIso]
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

      {/* 3 Independence Pills (No-Hints vs Assisted vs Needs Work) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
        <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '11px', padding: '0.45rem 0.35rem', textAlign: 'center' }}>
          <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#059669' }}>{curve.independentCount}</div>
          <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#065f46' }}>✅ לבד (בלי רמזים)</div>
        </div>
        <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '11px', padding: '0.45rem 0.35rem', textAlign: 'center' }}>
          <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#d97706' }}>{curve.assistedCount}</div>
          <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#92400e' }}>💡 עם רמזים</div>
        </div>
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '11px', padding: '0.45rem 0.35rem', textAlign: 'center' }}>
          <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#dc2626' }}>{curve.needsWorkCount}</div>
          <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#991b1b' }}>🎯 דורש חיזוק</div>
        </div>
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
