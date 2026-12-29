'use client';

import React, { useMemo, useState } from 'react';
import type { BookingBusinessProfile } from '@/types/booking';
import {
  HEB_MONTHS_FULL,
  resolveDaySchedule,
  toLocalIsoDate,
} from '@/utils/bookingSlots';
import { getIsraeliHoliday } from '@/utils/israeliHolidays';

interface BookingMonthPickerProps {
  profile: BookingBusinessProfile;
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  onClose: () => void;
}

const WEEKDAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

/**
 * Reusable Apple-style Monthly Calendar & Quick-Jump Picker for Booking Flow.
 * Allows selecting any open date up to 12 months ahead with clear Month + Year orientation.
 */
export default function BookingMonthPicker({
  profile,
  selectedDate,
  onSelectDate,
  onClose,
}: BookingMonthPickerProps) {
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    return d;
  }, []);
  const todayIso = useMemo(() => toLocalIsoDate(today), [today]);

  const initialParts = useMemo(() => {
    if (selectedDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      return {
        year: Number(selectedDate.slice(0, 4)),
        month: Number(selectedDate.slice(5, 7)) - 1,
      };
    }
    return { year: today.getFullYear(), month: today.getMonth() };
  }, [selectedDate, today]);

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);

  const minMonthKey = today.getFullYear() * 12 + today.getMonth();
  const maxMonthKey = minMonthKey + 12; // up to 12 months ahead
  const curMonthKey = viewYear * 12 + viewMonth;

  const canGoPrev = curMonthKey > minMonthKey;
  const canGoNext = curMonthKey < maxMonthKey;

  const goPrevMonth = () => {
    if (!canGoPrev) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (!canGoNext) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleQuickJump = (daysAhead: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + daysAhead);
    // Find nearest enabled date from target (up to 7 days scan)
    for (let offset = 0; offset < 10; offset++) {
      const cand = new Date(d);
      cand.setDate(d.getDate() + offset);
      const iso = toLocalIsoDate(cand);
      const resolved = resolveDaySchedule({
        dateIso: iso,
        workingHours: profile.workingHours,
        holidayMode: profile.holidayMode,
        holidayRules: profile.holidayRules,
        holidayEveHours: profile.holidayEveHours,
        specialDates: profile.specialDates,
      });
      if (resolved.enabled) {
        setViewYear(cand.getFullYear());
        setViewMonth(cand.getMonth());
        onSelectDate(iso);
        onClose();
        return;
      }
    }
    // Fallback: just switch calendar view to that month
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1, 12, 0, 0, 0);
    const startDow = firstDay.getDay(); // 0=Sunday ... 6=Saturday
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: Array<{
      iso: string;
      dayNum: number;
      enabled: boolean;
      isPast: boolean;
      isToday: boolean;
      holidayIcon?: string;
      reason?: string;
    } | null> = [];

    for (let i = 0; i < startDow; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(viewYear, viewMonth, day, 12, 0, 0, 0);
      const iso = toLocalIsoDate(d);
      const isPast = iso < todayIso;
      const resolved = resolveDaySchedule({
        dateIso: iso,
        workingHours: profile.workingHours,
        holidayMode: profile.holidayMode,
        holidayRules: profile.holidayRules,
        holidayEveHours: profile.holidayEveHours,
        specialDates: profile.specialDates,
      });
      const holiday = getIsraeliHoliday(iso);
      cells.push({
        iso,
        dayNum: day,
        enabled: !isPast && resolved.enabled,
        isPast,
        isToday: iso === todayIso,
        holidayIcon: holiday?.icon,
        reason: resolved.reason || holiday?.name,
      });
    }
    return cells;
  }, [viewYear, viewMonth, todayIso, profile]);

  return (
    <div
      style={{
        background: '#f8fafc',
        border: '1px solid #cbd5e1',
        borderRadius: '16px',
        padding: '0.8rem',
        marginBottom: '0.8rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
      }}
    >
      {/* Quick Jump Pills */}
      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
        {[
          { label: 'היום', days: 0 },
          { label: '+שבוע', days: 7 },
          { label: '+שבועיים', days: 14 },
          { label: '+חודש', days: 30 },
          { label: '+3 חודשים', days: 90 },
        ].map((q) => (
          <button
            key={q.label}
            type="button"
            onClick={() => handleQuickJump(q.days)}
            style={{
              padding: '0.32rem 0.62rem',
              borderRadius: '999px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              fontSize: '0.73rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {q.label}
          </button>
        ))}
      </div>

      {/* Month & Year Navigation */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <button
          type="button"
          onClick={goPrevMonth}
          disabled={!canGoPrev}
          aria-label="חודש קודם"
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            background: canGoPrev ? '#ffffff' : '#e2e8f0',
            color: canGoPrev ? '#0f172a' : '#94a3b8',
            fontWeight: 900,
            cursor: canGoPrev ? 'pointer' : 'not-allowed',
          }}
        >
          ▶
        </button>
        <div style={{ fontWeight: 900, fontSize: '0.94rem', color: '#0f172a' }}>
          {HEB_MONTHS_FULL[viewMonth]} {viewYear}
        </div>
        <button
          type="button"
          onClick={goNextMonth}
          disabled={!canGoNext}
          aria-label="חודש הבא"
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            background: canGoNext ? '#ffffff' : '#e2e8f0',
            color: canGoNext ? '#0f172a' : '#94a3b8',
            fontWeight: 900,
            cursor: canGoNext ? 'pointer' : 'not-allowed',
          }}
        >
          ◀
        </button>
      </div>

      {/* Weekday Headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '0.2rem', textAlign: 'center' }}>
        {WEEKDAYS_SHORT.map((w) => (
          <div key={w} style={{ fontSize: '0.72rem', fontWeight: 800, color: '#64748b', paddingBottom: '0.15rem' }}>
            {w}
          </div>
        ))}
      </div>

      {/* Days Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '0.25rem' }}>
        {calendarCells.map((cell, idx) => {
          if (!cell) {
            return <div key={`empty-${idx}`} />;
          }
          const isSelected = selectedDate === cell.iso;
          return (
            <button
              key={cell.iso}
              type="button"
              disabled={!cell.enabled}
              title={cell.reason || ''}
              onClick={() => {
                onSelectDate(cell.iso);
                onClose();
              }}
              style={{
                height: '36px',
                borderRadius: '10px',
                border: isSelected
                  ? '2px solid #2563eb'
                  : cell.isToday
                  ? '1.5px solid #60a5fa'
                  : '1px solid transparent',
                background: isSelected
                  ? '#2563eb'
                  : cell.enabled
                  ? '#ffffff'
                  : 'transparent',
                color: isSelected
                  ? '#ffffff'
                  : cell.enabled
                  ? '#0f172a'
                  : '#cbd5e1',
                fontWeight: isSelected || cell.isToday ? 900 : 700,
                fontSize: '0.82rem',
                cursor: cell.enabled ? 'pointer' : 'not-allowed',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1,
                position: 'relative',
              }}
            >
              <span>{cell.dayNum}</span>
              {cell.holidayIcon && (
                <span style={{ fontSize: '0.52rem', position: 'absolute', top: '2px', left: '3px' }}>
                  {cell.holidayIcon}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
