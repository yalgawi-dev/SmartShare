'use client';

import React, { useMemo } from 'react';
import {
  CalendarEventItem,
  SmartCalendarConfig,
  SwapRequestItem,
} from '@/types/calendar';
import {
  computeMonthlyCustodyStats,
  detectDayTimeConflicts,
  getBirthdaysForDate,
  HEBREW_DAYS_SHORT,
  HEBREW_MONTHS,
  resolveDayCustody,
  SPECIAL_PERIOD_META,
  toYMD,
} from '@/utils/calendarCustodyEngine';
import { CalendarUnifiedHeader } from './CalendarUnifiedHeader';
import { getIsraeliHoliday } from '@/utils/israeliHolidays';

interface CalendarMonthGridProps {
  year: number;
  monthIndex: number; // 0..11
  selectedDate: string;
  onSelectDate: (ymd: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  resolution: 'month' | 'week' | 'day';
  onChangeResolution: (res: 'month' | 'week' | 'day') => void;
  config: SmartCalendarConfig;
  events: CalendarEventItem[];
  swaps: SwapRequestItem[];
  visualSwapMode?: boolean;
  swapFirstDate?: string | null;
  swapSecondDate?: string | null;
  layerMetaMap?: Record<string, { title: string; color: string; icon: string }>;
  kidsDeadlineDates?: string[];
  kidsStreakDates?: string[];
}

export const CalendarMonthGrid: React.FC<CalendarMonthGridProps> = ({
  year,
  monthIndex,
  selectedDate,
  onSelectDate,
  onPrevMonth,
  onNextMonth,
  onToday,
  resolution,
  onChangeResolution,
  config,
  events,
  swaps,
  visualSwapMode = false,
  swapFirstDate = null,
  swapSecondDate = null,
  layerMetaMap = {},
  kidsDeadlineDates = [],
  kidsStreakDates = [],
}) => {
  const todayYMD = toYMD(new Date());

  const stats = useMemo(
    () => computeMonthlyCustodyStats(year, monthIndex, config, swaps),
    [year, monthIndex, config, swaps]
  );

  const cells = useMemo(() => {
    const firstDay = new Date(year, monthIndex, 1);
    const startDow = firstDay.getDay(); // 0=Sun..6=Sat
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const grid: Array<{ ymd: string; day: number; dow: number } | null> = [];
    for (let i = 0; i < startDow; i++) grid.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(year, monthIndex, d, 12);
      grid.push({ ymd: toYMD(dt), day: d, dow: dt.getDay() });
    }
    return grid;
  }, [year, monthIndex]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEventItem[]> = {};
    events.forEach((ev) => {
      if (ev.deletedAt) return;
      if (!map[ev.date]) map[ev.date] = [];
      map[ev.date].push(ev);
    });
    return map;
  }, [events]);

  const pA = config.parents.parent_a;
  const pB = config.parents.parent_b;
  const totalDays = Math.max(1, stats.parentADays + stats.parentBDays + stats.splitDays);
  const pAPct = Math.round((stats.parentADays / totalDays) * 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
      {/* DRY Unified 2-Row Header (Identical eye-line across Month / Week / Day — ZERO truncation!) */}
      <CalendarUnifiedHeader
        resolution={resolution}
        onChangeResolution={onChangeResolution}
        title={`${HEBREW_MONTHS[monthIndex]} ${year}`}
        onPrev={onPrevMonth}
        onNext={onNextMonth}
        onToday={onToday}
        prevLabel="חודש קודם"
        nextLabel="חודש הבא"
      />

      {/* Weekday Headers */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: '4px',
          textAlign: 'center',
          fontSize: '0.74rem',
          fontWeight: 900,
          color: '#475569',
          padding: '0 2px',
        }}
      >
        {HEBREW_DAYS_SHORT.map((d, i) => (
          <div key={d} style={{ color: i === 6 ? '#b45309' : '#475569' }}>
            {d}
          </div>
        ))}
      </div>

      {/* GLANCEABLE FULL-MONTH GRID — Tight 2px gaps give wider readable event titles inside every cell! */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: '2px',
        }}
      >
        {cells.map((cell, idx) => {
          if (!cell) return <div key={`empty_${idx}`} style={{ minHeight: '58px' }} />;

          const isSelected = !visualSwapMode && cell.ymd === selectedDate;
          const isSwapFirst = visualSwapMode && cell.ymd === swapFirstDate;
          const isSwapSecond = visualSwapMode && cell.ymd === swapSecondDate;
          const isToday = cell.ymd === todayYMD;
          const isShabbat = cell.dow === 6;

          const resolutionDay =
            config.mode === 'parenting'
              ? resolveDayCustody(cell.ymd, config, swaps)
              : null;
          const isPendingSwap =
            config.mode === 'parenting' &&
            swaps.some((sw) => {
              if (sw.status !== 'pending') return false;
              const end = sw.endDate || sw.targetDate;
              const inTarget = cell.ymd >= sw.targetDate && cell.ymd <= end;
              const inReturn = Boolean(
                sw.returnDate &&
                  cell.ymd >= sw.returnDate &&
                  cell.ymd <= (sw.returnEndDate || sw.returnDate)
              );
              return inTarget || inReturn;
            });
          const dayEvents = eventsByDate[cell.ymd] || [];
          const hasPrivateEvent = dayEvents.some((ev) => ev.visibility === 'private');
          const hasSharedEvent = dayEvents.some((ev) => ev.visibility !== 'private');
          const hasConflict = detectDayTimeConflicts(dayEvents).size > 0;
          const birthdays = getBirthdaysForDate(cell.ymd, config);
          const hasActivity = (config.activities || []).some((a) => a.daysOfWeek.includes(cell.dow));
          const israeliHoliday = getIsraeliHoliday(cell.ymd);

          // Vivid, alive parent color fills (zero cut-off text!)
          let bg = '#ffffff';
          let topStrip = 'transparent';
          let parentColor = '#94a3b8';

          if (isPendingSwap) {
            bg = 'repeating-linear-gradient(135deg, rgba(245,158,11,0.22) 0px, rgba(245,158,11,0.22) 6px, rgba(254,243,199,0.58) 6px, rgba(254,243,199,0.58) 12px)';
            topStrip = '#f59e0b';
            parentColor = '#d97706';
          } else if (resolutionDay) {
            if (resolutionDay.overallParent === 'parent_a') {
              bg = `linear-gradient(180deg, ${pA.color}28 0%, ${pA.color}12 100%)`;
              topStrip = pA.color;
              parentColor = pA.color;
            } else if (resolutionDay.overallParent === 'parent_b') {
              bg = `linear-gradient(180deg, ${pB.color}28 0%, ${pB.color}12 100%)`;
              topStrip = pB.color;
              parentColor = pB.color;
            } else {
              bg = `linear-gradient(135deg, ${pA.color}28 50%, ${pB.color}28 50%)`;
              topStrip = `linear-gradient(90deg, ${pA.color} 50%, ${pB.color} 50%)`;
              parentColor = '#6d28d9';
            }
          }

          let borderStyle = isPendingSwap ? '2px dashed #d97706' : `1px solid ${parentColor}38`;
          let boxShadowStyle = '0 1px 4px rgba(15,23,42,0.04)';
          if (isSwapFirst) {
            borderStyle = '2.5px solid #4f46e5';
            boxShadowStyle = '0 0 0 2.5px rgba(79,70,229,0.28)';
          } else if (isSwapSecond) {
            borderStyle = '2.5px solid #059669';
            boxShadowStyle = '0 0 0 2.5px rgba(5,150,105,0.28)';
          } else if (isSelected) {
            borderStyle = '2px solid #0f172a';
            boxShadowStyle = '0 4px 10px rgba(15,23,42,0.16)';
          } else if (isToday) {
            borderStyle = '2px solid #2563eb';
            boxShadowStyle = '0 0 0 2px rgba(37,99,235,0.2)';
          }

          return (
            <button
              key={cell.ymd}
              type="button"
              onClick={() => onSelectDate(cell.ymd)}
              style={{
                position: 'relative',
                minHeight: '58px',
                padding: '4px 1px 3px',
                borderRadius: '10px',
                border: borderStyle,
                background: bg,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'stretch',
                justifyContent: 'flex-start',
                gap: '2px',
                overflow: 'hidden',
                boxShadow: boxShadowStyle,
                transform: isSelected || isSwapFirst || isSwapSecond ? 'scale(1.03)' : 'scale(1)',
                transition: 'transform 0.12s ease',
              }}
            >
              {/* Vivid Top Host Bar */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  height: '4px',
                  background: topStrip,
                }}
              />

              {/* Swap Selection Badge */}
              {(isSwapFirst || isSwapSecond) && (
                <span
                  style={{
                    position: 'absolute',
                    top: '5px',
                    left: '2px',
                    fontSize: '0.58rem',
                    fontWeight: 900,
                    background: isSwapFirst ? '#4f46e5' : '#059669',
                    color: '#ffffff',
                    borderRadius: '4px',
                    padding: '0 3px',
                    lineHeight: '13px',
                  }}
                >
                  {isSwapFirst ? '1' : '2'}
                </span>
              )}

              {/* Day Number + Micro Status Icons Row */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '2px', width: '100%' }}>
                <span
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: isToday || isSelected ? 900 : 800,
                    color: isToday ? '#ffffff' : isShabbat ? '#92400e' : '#0f172a',
                    background: isToday ? '#2563eb' : 'transparent',
                    borderRadius: isToday ? '999px' : undefined,
                    padding: isToday ? '1px 6px' : '0px 2px',
                    lineHeight: 1.15,
                  }}
                >
                  {cell.day}
                </span>
                {hasConflict && <span style={{ fontSize: '0.58rem' }} title="התנגשות שעות">⚠️</span>}
                {resolutionDay?.source === 'swap' && <span style={{ fontSize: '0.58rem' }} title="החלפה">🔄</span>}
                {resolutionDay?.activeSpecialPeriod && (
                  <span style={{ fontSize: '0.58rem' }} title={resolutionDay.activeSpecialPeriod.title}>
                    {SPECIAL_PERIOD_META[resolutionDay.activeSpecialPeriod.category].icon}
                  </span>
                )}
                {resolutionDay?.activeSchoolBreak && <span style={{ fontSize: '0.58rem' }} title={resolutionDay.activeSchoolBreak.title}>🏖️</span>}
                {birthdays.length > 0 && <span style={{ fontSize: '0.58rem' }} title="יום הולדת">🎂</span>}
                {hasActivity && <span style={{ fontSize: '0.58rem' }} title="חוג">🏅</span>}
                {kidsStreakDates.includes(cell.ymd) && (
                  <span style={{ fontSize: '0.62rem' }} title="יום רצף פעיל!">🔥</span>
                )}
                {kidsDeadlineDates.includes(cell.ymd) && (
                  <span style={{ fontSize: '0.62rem' }} title="יום יעד לפרס!">🏆</span>
                )}
              </div>

              {kidsDeadlineDates.includes(cell.ymd) && (
                <div
                  title="יום יעד לקבלת הפרס!"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    background: 'linear-gradient(90deg, #fef08a, #fde047)',
                    borderRight: '2px solid #ca8a04',
                    borderRadius: '3px',
                    padding: '0.5px 3px',
                    fontSize: '0.53rem',
                    fontWeight: 900,
                    color: '#713f12',
                    lineHeight: 1.15,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    textAlign: 'right',
                  }}
                >
                  🏆 יום היעד!
                </div>
              )}

              {isPendingSwap && (
                <div
                  title="בקשת החלפת יום — ממתין לאישור ההורה השני"
                  style={{
                    alignSelf: 'center',
                    fontSize: '0.56rem',
                    fontWeight: 900,
                    background: '#f59e0b',
                    color: '#ffffff',
                    borderRadius: '4px',
                    padding: '0 4px',
                    lineHeight: '13px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  ⏳ ממתין
                </div>
              )}

              {/* Monthly Alimony Due-Day Pill (e.g. 10th of every month!) */}
              {config.mode === 'parenting' && config.alimony?.enabled && Number(cell.ymd.slice(8, 10)) === (config.alimony.dueDayOfMonth || 10) && (() => {
                const ymKey = cell.ymd.slice(0, 7);
                const rec = config.alimony?.paidMonths?.[ymKey];
                const confirmed = Boolean(rec?.confirmedAt);
                const paid = Boolean(rec?.paidAt);
                return (
                  <div
                    title={confirmed ? 'מזונות שולמו ואושרו' : paid ? 'מזונות דווחו כשולמו — ממתין לאישור' : 'יום תשלום מזונות חודשי'}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      background: confirmed ? '#dcfce7' : paid ? '#dbeafe' : '#fef3c7',
                      borderRight: `2px solid ${confirmed ? '#16a34a' : paid ? '#2563eb' : '#d97706'}`,
                      borderRadius: '3px',
                      padding: '0.5px 2px',
                      fontSize: '0.54rem',
                      fontWeight: 900,
                      color: confirmed ? '#166534' : paid ? '#1e40af' : '#92400e',
                      lineHeight: 1.12,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      textAlign: 'right',
                    }}
                  >
                    {confirmed ? '✅ מזונות' : paid ? '💳 שולם' : '💳 מזונות'}
                  </div>
                );
              })()}

              {/* Automatic Israeli Holiday OR School Break Name Pill (never an unlabeled 🏖️ icon!) */}
              {(israeliHoliday || resolutionDay?.activeSchoolBreak) && (
                <div
                  title={israeliHoliday ? israeliHoliday.name : resolutionDay?.activeSchoolBreak?.title}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    background: '#fef3c7',
                    borderRight: '2px solid #d97706',
                    borderRadius: '3px',
                    padding: '0.5px 2px',
                    fontSize: '0.54rem',
                    fontWeight: 900,
                    color: '#92400e',
                    lineHeight: 1.12,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    textAlign: 'right',
                  }}
                >
                  {israeliHoliday
                    ? `${israeliHoliday.icon} ${israeliHoliday.name}`
                    : `🏖️ ${resolutionDay?.activeSchoolBreak?.title}`}
                </div>
              )}

              {/* Inline Glanceable Event Title Pills (Up to 2 written directly inside the day cell + "+N" overflow!) */}
              {dayEvents.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                    width: '100%',
                    padding: '0 1px',
                    marginTop: '1px',
                  }}
                >
                  {dayEvents.slice(0, 2).map((ev) => {
                    const key = ev.visibility === 'private' ? 'personal' : (ev.spaceId || 'shared');
                    const meta = layerMetaMap[key];
                    const col = meta?.color || (ev.visibility === 'private' ? '#7c3aed' : '#2563eb');
                    const isSingleEvent = dayEvents.length === 1;
                    return (
                      <div
                        key={ev.id}
                        title={ev.title}
                        style={{
                          width: '100%',
                          boxSizing: 'border-box',
                          background: `${col}1d`,
                          borderRight: `2px solid ${col}`,
                          borderRadius: '3px',
                          padding: '1px 2px',
                          fontSize: '0.58rem',
                          fontWeight: 800,
                          letterSpacing: '-0.02em',
                          color: '#0f172a',
                          lineHeight: 1.15,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          textAlign: 'right',
                          ...(isSingleEvent
                            ? {
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical' as any,
                                whiteSpace: 'normal',
                                wordBreak: 'break-word',
                              }
                            : {
                                whiteSpace: 'nowrap',
                              }),
                        }}
                      >
                        {ev.title}
                      </div>
                    );
                  })}
                  {dayEvents.length > 2 && (
                    <div
                      style={{
                        fontSize: '0.54rem',
                        fontWeight: 900,
                        color: '#475569',
                        textAlign: 'center',
                        lineHeight: 1,
                      }}
                    >
                      +{dayEvents.length - 2} נוספים
                    </div>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* CUSTODY BALANCE & LEGEND BAR — Positioned cleanly BELOW the Month Grid! */}
      {config.mode === 'parenting' && (
        <div
          style={{
            background: '#ffffff',
            padding: '0.45rem 0.7rem',
            borderRadius: '13px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
            marginTop: '0.15rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 800 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: pA.color }}>
              <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: pA.color }} />
              {pA.name}: <strong>{stats.parentADays}</strong> ימים
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: pB.color }}>
              {pB.name}: <strong>{stats.parentBDays}</strong> ימים
              <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: pB.color }} />
            </span>
          </div>
          <div style={{ height: '5px', borderRadius: '999px', background: `${pB.color}40`, overflow: 'hidden', display: 'flex' }}>
            <div style={{ width: `${pAPct}%`, background: pA.color, transition: 'width 0.3s ease' }} />
            <div style={{ flex: 1, background: pB.color }} />
          </div>
        </div>
      )}
    </div>
  );
};
