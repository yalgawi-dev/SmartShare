'use client';

import React, { useMemo, useState } from 'react';
import type { StandaloneCalendarLayer } from '@/services/calendarLayerService';
import { formatHebrewExamDate } from '@/utils/kidsExamPriorityEngine';

interface ParentHubMonthlyPlannerProps {
  ownedKidsLayers: StandaloneCalendarLayer[];
  onPublishMonthlyExams: (
    exams: Array<{
      targetLayerIds: string[];
      examDate: string;
      examTitle: string;
      words: Array<{ en: string; he: string }>;
    }>
  ) => Promise<void>;
  onDone: () => void;
}

const WEEKDAY_OPTIONS = [
  { val: 0, label: 'יום א׳' },
  { val: 1, label: 'יום ב׳' },
  { val: 2, label: 'יום ג׳' },
  { val: 3, label: 'יום ד׳' },
  { val: 4, label: 'יום ה׳' },
  { val: 5, label: 'יום ו׳' },
];

function getWeeklyDatesInMonth(yearMonth: string, targetWeekday: number): string[] {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const monthIdx = (Number(mStr) || 1) - 1;
  const dates: string[] = [];
  const d = new Date(year, monthIdx, 1);
  while (d.getMonth() === monthIdx) {
    if (d.getDay() === targetWeekday) {
      dates.push(
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      );
    }
    d.setDate(d.getDate() + 1);
  }
  return dates;
}

function parseWordLines(raw: string): Array<{ en: string; he: string }> {
  const out: Array<{ en: string; he: string }> = [];
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const clean = line.trim();
    if (!clean) continue;
    const parts = clean.split(/\s*[-–—=:,]\s*/);
    if (parts.length >= 2) {
      const a = parts[0].trim();
      const b = parts.slice(1).join(' ').trim();
      if (a && b) {
        // Detect which side is English vs Hebrew
        const aIsEn = /[a-zA-Z]/.test(a);
        out.push(aIsEn ? { en: a, he: b } : { en: b, he: a });
      }
    }
  }
  return out;
}

export const ParentHubMonthlyPlanner: React.FC<ParentHubMonthlyPlannerProps> = ({
  ownedKidsLayers,
  onPublishMonthlyExams,
  onDone,
}) => {
  const [monthValue, setMonthValue] = useState<string>(() => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth() + (now.getDate() > 22 ? 1 : 0), 1);
    return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
  });
  const [weekday, setWeekday] = useState<number>(1); // Default Monday
  const [selectedLayerIds, setSelectedLayerIds] = useState<Set<string>>(
    () => new Set(ownedKidsLayers.map((l) => l.id))
  );
  const [weekDrafts, setWeekDrafts] = useState<Record<string, { title: string; wordsText: string }>>({});
  const [publishing, setPublishing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const weeklyDates = useMemo(() => getWeeklyDatesInMonth(monthValue, weekday), [monthValue, weekday]);

  const readyExams = useMemo(() => {
    return weeklyDates
      .map((dateIso, idx) => {
        const draft = weekDrafts[dateIso];
        const words = parseWordLines(draft?.wordsText || '');
        return {
          examDate: dateIso,
          examTitle: (draft?.title || '').trim() || `הכתבה באנגלית — שבוע ${idx + 1}`,
          words,
        };
      })
      .filter((ex) => ex.words.length > 0);
  }, [weeklyDates, weekDrafts]);

  const handlePublish = async () => {
    const targetLayerIds = Array.from(selectedLayerIds);
    if (readyExams.length === 0 || targetLayerIds.length === 0) return;
    setPublishing(true);
    try {
      await onPublishMonthlyExams(
        readyExams.map((ex) => ({
          targetLayerIds,
          examDate: ex.examDate,
          examTitle: ex.examTitle,
          words: ex.words,
        }))
      );
      setStatusMsg(`✅ פורסמו ${readyExams.length} הכתבות חודשיות ליומן!`);
      setTimeout(() => {
        setStatusMsg('');
        onDone();
      }, 1200);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
      <div
        style={{
          background: '#ffffff',
          borderRadius: '16px',
          padding: '0.85rem 0.95rem',
          boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.6rem',
        }}
      >
        <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}>
          תכנון חודשי מראש (פריסה אוטומטית ליומן)
        </div>
        <div style={{ fontSize: '0.74rem', fontWeight: 600, color: '#64748b' }}>
          בחר חודש ויום קבוע בשבוע, הזן מילים לכל שבוע (שורה לכל מילה: <span dir="ltr">apple - תפוח</span>) ופרסם את כל החודש בקליק אחד.
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
          <input
            type="month"
            value={monthValue}
            onChange={(e) => setMonthValue(e.target.value)}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '0.48rem 0.6rem',
              borderRadius: '10px',
              border: '1px solid #d1d5db',
              fontSize: '0.82rem',
              fontWeight: 800,
            }}
          />
          <select
            value={weekday}
            onChange={(e) => setWeekday(Number(e.target.value))}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '0.48rem 0.6rem',
              borderRadius: '10px',
              border: '1px solid #d1d5db',
              fontSize: '0.82rem',
              fontWeight: 800,
              background: '#ffffff',
            }}
          >
            {WEEKDAY_OPTIONS.map((w) => (
              <option key={w.val} value={w.val}>
                כל {w.label}
              </option>
            ))}
          </select>
        </div>

        {ownedKidsLayers.length > 1 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.15rem' }}>
            {ownedKidsLayers.map((l) => {
              const checked = selectedLayerIds.has(l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() =>
                    setSelectedLayerIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(l.id)) next.delete(l.id);
                      else next.add(l.id);
                      return next;
                    })
                  }
                  style={{
                    border: checked ? '1.5px solid #007AFF' : '1px solid #d1d5db',
                    background: checked ? '#eff6ff' : '#ffffff',
                    color: checked ? '#1d4ed8' : '#475569',
                    borderRadius: '999px',
                    padding: '0.26rem 0.62rem',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {checked ? '☑️' : '⬜'} {l.title}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Weekly Exam Cards for the Selected Month */}
      {weeklyDates.map((dateIso, idx) => {
        const draft = weekDrafts[dateIso] || { title: `הכתבה באנגלית — שבוע ${idx + 1}`, wordsText: '' };
        const parsedCount = parseWordLines(draft.wordsText).length;
        return (
          <div
            key={dateIso}
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              padding: '0.8rem 0.9rem',
              boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
              border: parsedCount > 0 ? '1.5px solid #93c5fd' : '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.45rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a' }}>
                שבוע {idx + 1} • {formatHebrewExamDate(dateIso)}
              </span>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 900,
                  color: parsedCount > 0 ? '#15803d' : '#94a3b8',
                  background: parsedCount > 0 ? '#dcfce7' : '#f1f5f9',
                  padding: '0.12rem 0.48rem',
                  borderRadius: '999px',
                }}
              >
                {parsedCount} מילים
              </span>
            </div>
            <input
              type="text"
              value={draft.title}
              onChange={(e) =>
                setWeekDrafts((prev) => ({
                  ...prev,
                  [dateIso]: { ...draft, title: e.target.value },
                }))
              }
              placeholder={`שם ההכתבה לשבוע ${idx + 1}`}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '0.42rem 0.65rem',
                borderRadius: '9px',
                border: '1px solid #d1d5db',
                fontSize: '0.8rem',
                fontWeight: 700,
              }}
            />
            <textarea
              rows={3}
              value={draft.wordsText}
              onChange={(e) =>
                setWeekDrafts((prev) => ({
                  ...prev,
                  [dateIso]: { ...draft, wordsText: e.target.value },
                }))
              }
              placeholder={'apple - תפוח\nfriend - חבר\njourney - מסע'}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '0.45rem 0.65rem',
                borderRadius: '9px',
                border: '1px solid #d1d5db',
                fontSize: '0.78rem',
                fontWeight: 600,
                resize: 'vertical',
                fontFamily: 'inherit',
              }}
            />
          </div>
        );
      })}

      {statusMsg && (
        <div
          style={{
            padding: '0.55rem',
            borderRadius: '11px',
            background: '#dcfce7',
            color: '#166534',
            fontSize: '0.8rem',
            fontWeight: 900,
            textAlign: 'center',
          }}
        >
          {statusMsg}
        </div>
      )}

      <button
        type="button"
        disabled={publishing || readyExams.length === 0 || selectedLayerIds.size === 0}
        onClick={() => void handlePublish()}
        style={{
          width: '100%',
          padding: '0.74rem',
          borderRadius: '14px',
          border: 'none',
          background:
            readyExams.length > 0 && selectedLayerIds.size > 0
              ? 'linear-gradient(135deg, #007AFF, #2563eb)'
              : '#cbd5e1',
          color: '#ffffff',
          fontSize: '0.86rem',
          fontWeight: 900,
          cursor: readyExams.length > 0 && selectedLayerIds.size > 0 ? 'pointer' : 'not-allowed',
        }}
      >
        {publishing
          ? 'מפרסם תוכנית חודשית...'
          : `🚀 פרסם ${readyExams.length} הכתבות חודשיות ליומן`}
      </button>
    </div>
  );
};
