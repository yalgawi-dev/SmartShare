'use client';

import React, { useMemo, useState } from 'react';
import { ParentRole, SchoolBreakItem, SchoolBreakSegment } from '@/types/calendar';
import {
  buildDefaultBreakSegments,
  ExpandedSchoolBreakItem,
  expandSchoolBreaksWithRotation,
  HOLIDAY_SCHOOL_YEARS,
  HolidaySchoolYear,
  inferHolidaySchoolYear,
  inferHolidaySeriesKey,
  toYMD,
} from '@/utils/calendarCustodyEngine';

interface HolidayBreaksEditorProps {
  schoolBreaks: SchoolBreakItem[];
  onChange: (next: SchoolBreakItem[]) => void;
  parentAName: string;
  parentBName: string;
  parentAColor: string;
  parentBColor: string;
}

const fmtDateWithYear = (ymd: string) => {
  if (!ymd || ymd.length < 10) return ymd;
  const [y, m, d] = ymd.split('-');
  return `${d}.${m}.${y.slice(2)}`;
};

const fmtShortDate = (ymd: string) => {
  if (!ymd || ymd.length < 10) return ymd;
  const [, m, d] = ymd.split('-');
  return `${d}.${m}`;
};

export const HolidayBreaksEditor: React.FC<HolidayBreaksEditorProps> = ({
  schoolBreaks,
  onChange,
  parentAName,
  parentBName,
  parentAColor,
  parentBColor,
}) => {
  const shortA = (parentAName || 'הורה א׳').split(' ')[0];
  const shortB = (parentBName || 'הורה ב׳').split(' ')[0];
  const todayYMD = useMemo(() => toYMD(new Date()), []);

  const [selectedYear, setSelectedYear] = useState<HolidaySchoolYear>('2026-2027');
  const [expandedSplitIds, setExpandedSplitIds] = useState<Record<string, boolean>>({});
  const [rotationNotice, setRotationNotice] = useState<string | null>(null);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [customParent, setCustomParent] = useState<ParentRole | 'split' | 'regular'>('parent_a');

  // Expanded view across all 3 school years (automatic multi-year rotation!)
  const expandedBreaks = useMemo(
    () => expandSchoolBreaksWithRotation(schoolBreaks),
    [schoolBreaks]
  );

  // Filter to currently selected school year + custom breaks belonging to this year
  const visibleBreaks = useMemo(() => {
    return expandedBreaks
      .filter((brk) => {
        if (brk.isCustom) {
          return inferHolidaySchoolYear(brk) === selectedYear;
        }
        return (brk.schoolYear || inferHolidaySchoolYear(brk)) === selectedYear;
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [expandedBreaks, selectedYear]);

  /**
   * Upserts a break into the persisted `schoolBreaks` array (handling both existing saved items
   * and newly-materialized auto-projected future-year items cleanly).
   */
  const upsertBreak = (
    target: ExpandedSchoolBreakItem,
    updater: (brk: SchoolBreakItem) => SchoolBreakItem
  ) => {
    const targetSeries = target.seriesKey || inferHolidaySeriesKey(target);
    const targetYear = target.schoolYear || inferHolidaySchoolYear(target);

    const existingIdx = schoolBreaks.findIndex((item) => {
      if (item.id === target.id) return true;
      if (!target.isCustom && targetSeries) {
        return (
          inferHolidaySeriesKey(item) === targetSeries &&
          inferHolidaySchoolYear(item) === targetYear
        );
      }
      return false;
    });

    if (existingIdx >= 0) {
      const next = [...schoolBreaks];
      const base: SchoolBreakItem = {
        ...next[existingIdx],
        seriesKey: targetSeries,
        schoolYear: targetYear,
      };
      next[existingIdx] = updater(base);
      onChange(next);
    } else {
      const { isAutoProjected: _ignore, ...cleanTarget } = target;
      const created = updater({
        ...cleanTarget,
        seriesKey: targetSeries,
        schoolYear: targetYear,
        // Editing a future year defaults to a one-time override so it doesn't silently break later years unless requested
        isOneTimeOverride: targetYear !== '2026-2027' ? true : undefined,
      });
      onChange([...schoolBreaks, created]);
    }
  };

  const handleSelectMode = (brk: ExpandedSchoolBreakItem, mode: ParentRole | 'split' | 'regular') => {
    if (mode === 'split') {
      const existingSegments =
        brk.segments && brk.segments.length > 0 ? brk.segments : buildDefaultBreakSegments(brk);
      upsertBreak(brk, (item) => ({
        ...item,
        assignedParent: 'split',
        segments: existingSegments,
      }));
      setExpandedSplitIds((prev) => ({ ...prev, [brk.id]: true }));
    } else {
      upsertBreak(brk, (item) => ({
        ...item,
        assignedParent: mode,
      }));
      setExpandedSplitIds((prev) => ({ ...prev, [brk.id]: false }));
    }

    if (!brk.isCustom && brk.rotateYearly && mode !== 'regular' && selectedYear === '2026-2027') {
      const nextWho =
        mode === 'parent_a'
          ? shortB
          : mode === 'parent_b'
            ? shortA
            : 'היפוך אוטומטי של חלקי הפיצול';
      setRotationNotice(
        `⚠️ שים לב — שינוי המשפיע קדימה: ל-"${brk.title}" מופעלת רוטציה שנתית, לכן ב-2027-2028 החג יעבור אוטומטית אל ${nextWho} (וב-2028-2029 יחזור). ניתן לכבות רוטציה לחג זה בכל רגע.`
      );
    }
  };

  const handleToggleRotateYearly = (brk: ExpandedSchoolBreakItem) => {
    const nextVal = !brk.rotateYearly;
    upsertBreak(brk, (item) => ({
      ...item,
      rotateYearly: nextVal,
    }));
    if (nextVal) {
      setRotationNotice(
        `🔄 הופעלה רוטציה אוטומטית עבור "${brk.title}" — החג יתהפך אוטומטית בין ${shortA} ל-${shortB} בשנים 2027-2028 ו-2028-2029.`
      );
    } else {
      setRotationNotice(
        `⏸️ בוטלה הרוטציה האוטומטית עבור "${brk.title}" — ההגדרה תחול לשנת ${selectedYear} בלבד.`
      );
    }
  };

  const handleToggleOverrideScope = (brk: ExpandedSchoolBreakItem, isOneTime: boolean) => {
    upsertBreak(brk, (item) => ({
      ...item,
      isOneTimeOverride: isOneTime,
    }));
    if (!isOneTime) {
      setRotationNotice(
        `⚠️ שינוי מחזורי קדימה: העדכון ב-"${brk.title}" (${selectedYear}) ימשיך את הרוטציה מכאן והלאה גם לשנים הבאות!`
      );
    } else {
      setRotationNotice(
        `📌 שינוי נקודתי בלבד: העדכון ב-"${brk.title}" יחול על ${selectedYear} בלבד בלי לשנות את השנים שאחריה.`
      );
    }
  };

  const handleResetToAutoRotation = (brk: ExpandedSchoolBreakItem) => {
    const targetSeries = brk.seriesKey || inferHolidaySeriesKey(brk);
    const targetYear = brk.schoolYear || inferHolidaySchoolYear(brk);
    onChange(
      schoolBreaks.filter((item) => {
        if (item.id === brk.id) return false;
        if (targetSeries) {
          return !(
            inferHolidaySeriesKey(item) === targetSeries &&
            inferHolidaySchoolYear(item) === targetYear
          );
        }
        return true;
      })
    );
  };

  const handleUpdateSegment = (
    brk: ExpandedSchoolBreakItem,
    segId: string,
    patch: Partial<SchoolBreakSegment>
  ) => {
    const segs = brk.segments && brk.segments.length > 0 ? brk.segments : buildDefaultBreakSegments(brk);
    upsertBreak(brk, (item) => ({
      ...item,
      assignedParent: 'split',
      segments: segs.map((s) => (s.id === segId ? { ...s, ...patch } : s)),
    }));
  };

  const handleAddSegment = (brk: ExpandedSchoolBreakItem) => {
    const segs = brk.segments && brk.segments.length > 0 ? brk.segments : buildDefaultBreakSegments(brk);
    const lastSeg = segs[segs.length - 1];
    const nextParent: ParentRole = lastSeg?.assignedParent === 'parent_a' ? 'parent_b' : 'parent_a';
    const newSeg: SchoolBreakSegment = {
      id: `${brk.id}_seg_${Date.now()}`,
      label: `חלק ${segs.length + 1}`,
      startDate: lastSeg?.endDate || brk.startDate,
      endDate: brk.endDate,
      assignedParent: nextParent,
    };
    upsertBreak(brk, (item) => ({
      ...item,
      assignedParent: 'split',
      segments: [...segs, newSeg],
    }));
  };

  const handleRemoveSegment = (brk: ExpandedSchoolBreakItem, segId: string) => {
    const segs = (brk.segments || []).filter((s) => s.id !== segId);
    upsertBreak(brk, (item) => ({
      ...item,
      segments: segs,
    }));
  };

  const handleSwapAllSegments = (brk: ExpandedSchoolBreakItem) => {
    const segs = brk.segments && brk.segments.length > 0 ? brk.segments : buildDefaultBreakSegments(brk);
    upsertBreak(brk, (item) => ({
      ...item,
      assignedParent: 'split',
      segments: segs.map((s) => ({
        ...s,
        assignedParent:
          s.assignedParent === 'parent_a'
            ? 'parent_b'
            : s.assignedParent === 'parent_b'
              ? 'parent_a'
              : 'regular',
      })),
    }));
  };

  const handleAddCustomBreak = () => {
    const title = customTitle.trim();
    if (!title || !customStart || !customEnd || customEnd < customStart) return;
    const newBrk: SchoolBreakItem = {
      id: `custom_break_${Date.now()}`,
      title,
      startDate: customStart,
      endDate: customEnd,
      assignedParent: customParent,
      schoolYear: selectedYear,
      rotateYearly: false,
      isCustom: true,
    };
    if (customParent === 'split') {
      newBrk.segments = buildDefaultBreakSegments(newBrk);
      setExpandedSplitIds((prev) => ({ ...prev, [newBrk.id]: true }));
    }
    onChange([...schoolBreaks, newBrk]);
    setCustomTitle('');
    setCustomStart('');
    setCustomEnd('');
    setCustomParent('parent_a');
    setShowAddCustom(false);
  };

  const handleDeleteCustomBreak = (id: string) => {
    onChange(schoolBreaks.filter((b) => b.id !== id));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
      <div>
        <div style={{ fontWeight: 900, fontSize: '0.9rem', color: '#0f172a' }}>
          🏖️ חלוקת חגים, חופש גדול וטיולים
        </div>
        <div style={{ fontSize: '0.72rem', color: '#64748b', lineHeight: 1.45, marginTop: '2px' }}>
          הגדר את השנה הקרובה ובחר לכל חג האם להפעיל <strong>🔄 רוטציה אוטומטית לשנים הבאות</strong> (היפוך אוטומטי בין ההורים ובפיצולים) או להשאיר <strong>שנה זו בלבד</strong> (כמו חופש גדול). בכל שנה עתידית ניתן לערוך שינוי נקודתי/ויתור בלי לשבור את שאר השנים.
        </div>
      </div>

      {/* Year Switcher */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '0.3rem',
          background: '#f1f5f9',
          padding: '4px',
          borderRadius: '12px',
          border: '1px solid #e2e8f0',
        }}
      >
        {HOLIDAY_SCHOOL_YEARS.map((yr) => {
          const active = selectedYear === yr;
          return (
            <button
              key={yr}
              type="button"
              onClick={() => setSelectedYear(yr)}
              style={{
                padding: '0.4rem 0.25rem',
                borderRadius: '9px',
                border: 'none',
                background: active ? '#ffffff' : 'transparent',
                color: active ? '#3730a3' : '#64748b',
                fontSize: '0.75rem',
                fontWeight: active ? 900 : 700,
                boxShadow: active ? '0 2px 6px rgba(15,23,42,0.08)' : 'none',
                cursor: 'pointer',
              }}
            >
              📅 {yr}
            </button>
          );
        })}
      </div>

      {/* Live Rotation / Future Impact Notice Banner */}
      {rotationNotice && (
        <div
          style={{
            background: '#fffbeb',
            border: '1.5px solid #f59e0b',
            borderRadius: '12px',
            padding: '0.55rem 0.7rem',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '0.5rem',
            fontSize: '0.74rem',
            fontWeight: 800,
            color: '#92400e',
            lineHeight: 1.45,
          }}
        >
          <span>{rotationNotice}</span>
          <button
            type="button"
            onClick={() => setRotationNotice(null)}
            style={{
              border: 'none',
              background: '#fef3c7',
              color: '#92400e',
              borderRadius: '8px',
              padding: '2px 8px',
              fontSize: '0.68rem',
              fontWeight: 900,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            הבנתי ✓
          </button>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {visibleBreaks.map((brk) => {
          const isSplit = brk.assignedParent === 'split';
          const isPast = brk.endDate < todayYMD;
          const isFutureYear = selectedYear !== '2026-2027';
          const segs = isSplit
            ? brk.segments && brk.segments.length > 0
              ? brk.segments
              : buildDefaultBreakSegments(brk)
            : [];
          const isExpanded = Boolean(expandedSplitIds[brk.id]);

          return (
            <div
              key={brk.id}
              style={{
                background: isSplit ? '#f5f3ff' : '#f8fafc',
                border: isSplit ? '1.5px solid #c7d2fe' : '1px solid #e2e8f0',
                borderRadius: '14px',
                padding: '0.6rem 0.65rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
                opacity: isPast ? 0.72 : 1,
              }}
            >
              {/* Header row */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a' }}>{brk.title}</span>
                  {isPast && (
                    <span style={{ fontSize: '0.62rem', fontWeight: 800, background: '#e2e8f0', color: '#475569', padding: '1px 6px', borderRadius: '999px' }}>
                      עבר
                    </span>
                  )}
                  {isFutureYear && brk.isAutoProjected && brk.assignedParent !== 'regular' && (
                    <span style={{ fontSize: '0.62rem', fontWeight: 800, background: '#eef2ff', color: '#4338ca', border: '1px solid #c7d2fe', padding: '1px 6px', borderRadius: '999px' }}>
                      🔄 אוטומטי מרוטציה
                    </span>
                  )}
                  {isFutureYear && !brk.isAutoProjected && !brk.isCustom && (
                    <span style={{ fontSize: '0.62rem', fontWeight: 800, background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a', padding: '1px 6px', borderRadius: '999px' }}>
                      {brk.isOneTimeOverride ? '📌 שינוי נקודתי' : '✏️ מעודכן קדימה'}
                    </span>
                  )}
                  {brk.isCustom && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomBreak(brk.id)}
                      title="מחק תקופה מותאמת"
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#ef4444',
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                        padding: '0 2px',
                      }}
                    >
                      🗑️
                    </button>
                  )}
                </div>
                <span style={{ fontSize: '0.67rem', color: '#64748b', fontWeight: 700, flexShrink: 0 }}>
                  {fmtDateWithYear(brk.startDate)} – {fmtDateWithYear(brk.endDate)}
                </span>
              </div>

              {/* 4-way Mode Buttons */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.25rem' }}>
                {[
                  { id: 'parent_a' as const, label: shortA, color: parentAColor },
                  { id: 'parent_b' as const, label: shortB, color: parentBColor },
                  { id: 'split' as const, label: '✂️ פיצול', color: '#4f46e5' },
                  { id: 'regular' as const, label: 'שגרה', color: '#475569' },
                ].map((opt) => {
                  const active = brk.assignedParent === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (opt.id === 'split' && isSplit) {
                          setExpandedSplitIds((prev) => ({ ...prev, [brk.id]: !prev[brk.id] }));
                        } else {
                          handleSelectMode(brk, opt.id);
                        }
                      }}
                      style={{
                        padding: '0.36rem 0.2rem',
                        borderRadius: '8px',
                        border: active ? `1.5px solid ${opt.color}` : '1px solid #cbd5e1',
                        background: active ? `${opt.color}18` : '#ffffff',
                        color: active ? opt.color : '#475569',
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Per-holiday Yearly Rotation Toggle (Base Year) OR Override Scope (Future Years) */}
              {!brk.isCustom && brk.assignedParent !== 'regular' && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem', flexWrap: 'wrap' }}>
                  {!isFutureYear ? (
                    <button
                      type="button"
                      onClick={() => handleToggleRotateYearly(brk)}
                      style={{
                        border: brk.rotateYearly ? '1px solid #a5b4fc' : '1px solid #cbd5e1',
                        background: brk.rotateYearly ? '#eef2ff' : '#ffffff',
                        color: brk.rotateYearly ? '#3730a3' : '#64748b',
                        borderRadius: '999px',
                        padding: '2px 9px',
                        fontSize: '0.66rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {brk.rotateYearly
                        ? '🔄 רוטציה אוטומטית לשנים הבאות: פעיל (שנה כן / שנה לא)'
                        : '⏸️ שנה זו בלבד (ללא רוטציה אוטומטית)'}
                    </button>
                  ) : !brk.isAutoProjected ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap', width: '100%', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', gap: '0.25rem' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleOverrideScope(brk, true)}
                          style={{
                            border: brk.isOneTimeOverride ? '1.5px solid #d97706' : '1px solid #cbd5e1',
                            background: brk.isOneTimeOverride ? '#fef3c7' : '#ffffff',
                            color: brk.isOneTimeOverride ? '#92400e' : '#64748b',
                            borderRadius: '999px',
                            padding: '2px 8px',
                            fontSize: '0.64rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          📌 נקודתי לשנה זו
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleOverrideScope(brk, false)}
                          style={{
                            border: !brk.isOneTimeOverride ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                            background: !brk.isOneTimeOverride ? '#eef2ff' : '#ffffff',
                            color: !brk.isOneTimeOverride ? '#3730a3' : '#64748b',
                            borderRadius: '999px',
                            padding: '2px 8px',
                            fontSize: '0.64rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          🔄 המשך רוטציה מכאן
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleResetToAutoRotation(brk)}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: '#64748b',
                          fontSize: '0.64rem',
                          fontWeight: 700,
                          textDecoration: 'underline',
                          cursor: 'pointer',
                        }}
                      >
                        אפס לרוטציה
                      </button>
                    </div>
                  ) : null}
                </div>
              )}

              {/* Compact Summary Strip when Split is active but collapsed */}
              {isSplit && !isExpanded && (
                <button
                  type="button"
                  onClick={() => setExpandedSplitIds((prev) => ({ ...prev, [brk.id]: true }))}
                  style={{
                    border: '1px dashed #a5b4fc',
                    background: '#ffffff',
                    borderRadius: '9px',
                    padding: '0.35rem 0.55rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    cursor: 'pointer',
                    textAlign: 'right',
                    gap: '0.4rem',
                  }}
                >
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#3730a3', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {segs
                      .map((s) => {
                        const who = s.assignedParent === 'parent_a' ? shortA : s.assignedParent === 'parent_b' ? shortB : 'שגרה';
                        return `${fmtShortDate(s.startDate)}–${fmtShortDate(s.endDate)}: ${who}`;
                      })
                      .join(' • ')}
                  </span>
                  <span style={{ fontSize: '0.68rem', fontWeight: 900, color: '#4f46e5', flexShrink: 0 }}>
                    ▼ ערוך ({segs.length})
                  </span>
                </button>
              )}

              {/* Granular Split Drawer */}
              {isSplit && isExpanded && (
                <div
                  style={{
                    marginTop: '0.15rem',
                    background: '#ffffff',
                    border: '1px solid #c7d2fe',
                    borderRadius: '11px',
                    padding: '0.55rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 900, color: '#3730a3' }}>
                      ✂️ הגדרת חלקי החופשה ({segs.length} חלקים)
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedSplitIds((prev) => ({ ...prev, [brk.id]: false }))}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#64748b',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      ▲ סגור עריכה
                    </button>
                  </div>

                  {segs.map((seg, idx) => (
                    <div
                      key={seg.id}
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '10px',
                        padding: '0.45rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.35rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <input
                          type="text"
                          value={seg.label || ''}
                          onChange={(e) => handleUpdateSegment(brk, seg.id, { label: e.target.value })}
                          placeholder={`חלק ${idx + 1} (למשל: חג ראשון / חופשה)`}
                          style={{
                            flex: 1,
                            padding: '0.3rem 0.5rem',
                            borderRadius: '7px',
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            color: '#0f172a',
                          }}
                        />
                        {segs.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSegment(brk, seg.id)}
                            title="הסר חלק"
                            style={{
                              border: 'none',
                              background: '#fee2e2',
                              color: '#dc2626',
                              borderRadius: '7px',
                              padding: '0.28rem 0.45rem',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span style={{ fontSize: '0.64rem', fontWeight: 700, color: '#64748b' }}>מתאריך:</span>
                          <input
                            type="date"
                            value={seg.startDate}
                            min={brk.startDate}
                            max={brk.endDate}
                            onChange={(e) => handleUpdateSegment(brk, seg.id, { startDate: e.target.value })}
                            style={{
                              padding: '0.26rem 0.35rem',
                              borderRadius: '7px',
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              color: '#0f172a',
                            }}
                          />
                        </label>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span style={{ fontSize: '0.64rem', fontWeight: 700, color: '#64748b' }}>עד תאריך:</span>
                          <input
                            type="date"
                            value={seg.endDate}
                            min={seg.startDate || brk.startDate}
                            max={brk.endDate}
                            onChange={(e) => handleUpdateSegment(brk, seg.id, { endDate: e.target.value })}
                            style={{
                              padding: '0.26rem 0.35rem',
                              borderRadius: '7px',
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              color: '#0f172a',
                            }}
                          />
                        </label>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.25rem' }}>
                        {[
                          { id: 'parent_a' as const, label: shortA, col: parentAColor },
                          { id: 'parent_b' as const, label: shortB, col: parentBColor },
                          { id: 'regular' as const, label: 'שגרה רגילה', col: '#475569' },
                        ].map((pOpt) => {
                          const pActive = seg.assignedParent === pOpt.id;
                          return (
                            <button
                              key={pOpt.id}
                              type="button"
                              onClick={() => handleUpdateSegment(brk, seg.id, { assignedParent: pOpt.id })}
                              style={{
                                padding: '0.3rem 0.2rem',
                                borderRadius: '7px',
                                border: pActive ? `1.5px solid ${pOpt.col}` : '1px solid #cbd5e1',
                                background: pActive ? `${pOpt.col}1c` : '#ffffff',
                                color: pActive ? pOpt.col : '#475569',
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                              }}
                            >
                              {pActive ? '✓ ' : ''}{pOpt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.1rem' }}>
                    <button
                      type="button"
                      onClick={() => handleAddSegment(brk)}
                      style={{
                        flex: 1,
                        padding: '0.38rem 0.5rem',
                        borderRadius: '8px',
                        border: '1px dashed #6366f1',
                        background: '#eef2ff',
                        color: '#3730a3',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      + הוסף חלק / טיול
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwapAllSegments(brk)}
                      style={{
                        padding: '0.38rem 0.6rem',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        background: '#f8fafc',
                        color: '#334155',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      ⇄ החלף הורים
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add custom vacation / trip / special agreement period */}
      {!showAddCustom ? (
        <button
          type="button"
          onClick={() => setShowAddCustom(true)}
          style={{
            marginTop: '0.2rem',
            padding: '0.55rem 0.75rem',
            borderRadius: '12px',
            border: '1.5px dashed #94a3b8',
            background: '#f8fafc',
            color: '#334155',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          ➕ הוסף חופשה / טיול / תקופה מותאמת ({selectedYear})
        </button>
      ) : (
        <div
          style={{
            marginTop: '0.2rem',
            background: '#eef2ff',
            border: '1.5px solid #c7d2fe',
            borderRadius: '14px',
            padding: '0.7rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <div style={{ fontWeight: 900, fontSize: '0.8rem', color: '#3730a3' }}>
            ➕ תקופת חופשה / טיול חדשה
          </div>
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="שם התקופה (למשל: טיול משפחתי לאילת / גשר ביה״ס)"
            style={{
              padding: '0.45rem 0.6rem',
              borderRadius: '9px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              fontSize: '0.78rem',
              fontWeight: 700,
            }}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#475569' }}>מתאריך:</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => {
                  setCustomStart(e.target.value);
                  if (!customEnd || customEnd < e.target.value) setCustomEnd(e.target.value);
                }}
                style={{ padding: '0.35rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.75rem' }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#475569' }}>עד תאריך:</span>
              <input
                type="date"
                value={customEnd}
                min={customStart}
                onChange={(e) => setCustomEnd(e.target.value)}
                style={{ padding: '0.35rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.75rem' }}
              />
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.3rem' }}>
            {[
              { id: 'parent_a' as const, label: shortA },
              { id: 'parent_b' as const, label: shortB },
              { id: 'split' as const, label: '✂️ פיצול' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCustomParent(opt.id)}
                style={{
                  padding: '0.35rem',
                  borderRadius: '8px',
                  border: customParent === opt.id ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                  background: customParent === opt.id ? '#ffffff' : '#f8fafc',
                  color: customParent === opt.id ? '#3730a3' : '#475569',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.15rem' }}>
            <button
              type="button"
              onClick={handleAddCustomBreak}
              disabled={!customTitle.trim() || !customStart || !customEnd}
              style={{
                flex: 1,
                padding: '0.45rem',
                borderRadius: '9px',
                border: 'none',
                background: !customTitle.trim() || !customStart || !customEnd ? '#94a3b8' : '#4f46e5',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '0.78rem',
                cursor: !customTitle.trim() || !customStart || !customEnd ? 'not-allowed' : 'pointer',
              }}
            >
              ✓ הוסף לרשימה
            </button>
            <button
              type="button"
              onClick={() => setShowAddCustom(false)}
              style={{
                padding: '0.45rem 0.8rem',
                borderRadius: '9px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#475569',
                fontWeight: 800,
                fontSize: '0.78rem',
                cursor: 'pointer',
              }}
            >
              ביטול
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
