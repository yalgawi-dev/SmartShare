'use client';

import React, { useMemo, useRef, useState } from 'react';
import type { BookingAppointment } from '@/types/booking';
import { getDayLabelShort, toLocalIsoDate } from '@/utils/bookingSlots';
import { getIsraeliHoliday } from '@/utils/israeliHolidays';

interface BookingMonthGridProps {
  selectedDate: string;
  appointments: BookingAppointment[];
  onSelectDate: (iso: string) => void;
}

const HEB_MONTHS = [
  'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
];

/**
 * Clean Apple Monthly Calendar Grid for Booking Studio (`חודשי` view).
 * Shows appointments count (blue badge), blocked slots (amber dot), and Israeli holidays.
 * Tapping any day jumps straight to that day's hourly tiles!
 */
export default function BookingMonthGrid({
  selectedDate,
  appointments,
  onSelectDate,
}: BookingMonthGridProps) {
  const initialDate = useMemo(() => {
    const parts = (selectedDate || toLocalIsoDate(new Date())).split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, 1);
  }, [selectedDate]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Count ONLY real client appointments (zero breaks/blocks in monthly work plan!)
  const statsByDate = useMemo(() => {
    const map: Record<string, number> = {};
    appointments.forEach((a) => {
      if (a.status === 'cancelled' || a.status === 'blocked') return;
      map[a.date] = (map[a.date] || 0) + 1;
    });
    return map;
  }, [appointments]);

  const cells = useMemo(() => {
    const firstDow = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < firstDow; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      list.push({ iso, day: d });
    }
    return list;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    const t = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx > 0) nextMonth();
      else prevMonth();
    }
  };

  return (
    <div
      dir="rtl"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      style={{
        background: '#ffffff',
        borderRadius: '18px',
        padding: '0.9rem',
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
        touchAction: 'pan-y',
      }}
    >
      {/* Month Navigation Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button type="button" onClick={prevMonth} style={navBtnStyle} aria-label="חודש קודם">
          ›
        </button>
        <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#0f172a' }}>
          {HEB_MONTHS[viewMonth]} {viewYear}
        </div>
        <button type="button" onClick={nextMonth} style={navBtnStyle} aria-label="חודש הבא">
          ‹
        </button>
      </div>

      {/* Day-of-week header */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '0.25rem', textAlign: 'center' }}>
        {[0, 1, 2, 3, 4, 5, 6].map((dow) => (
          <div key={dow} style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', paddingBottom: '0.2rem' }}>
            {getDayLabelShort(dow)}
          </div>
        ))}
      </div>

      {/* Calendar Days Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '0.28rem' }}>
        {cells.map((cell, idx) => {
          if (!cell) return <div key={`empty_${idx}`} />;
          const isSelected = cell.iso === selectedDate;
          const isToday = cell.iso === todayIso;
          const apptCount = statsByDate[cell.iso] || 0;
          const holiday = getIsraeliHoliday(cell.iso);
          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => onSelectDate(cell.iso)}
              title={holiday ? `${holiday.icon} ${holiday.name}` : undefined}
              style={{
                minHeight: '50px',
                padding: '0.3rem 0.15rem',
                borderRadius: '12px',
                border: isSelected
                  ? '2px solid #2563eb'
                  : isToday
                  ? '1.5px solid #93c5fd'
                  : '1px solid #f1f5f9',
                background: isSelected ? '#2563eb' : isToday ? '#eff6ff' : '#f8fafc',
                color: isSelected ? '#ffffff' : '#0f172a',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.12rem',
              }}
            >
              <span style={{ fontSize: '0.82rem', fontWeight: 800 }}>
                {cell.day}
                {holiday ? <span style={{ fontSize: '0.62rem', marginRight: '1px' }}>{holiday.icon}</span> : null}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px', minHeight: '14px' }}>
                {apptCount > 0 && (
                  <span
                    style={{
                      fontSize: '0.64rem',
                      fontWeight: 800,
                      padding: '0 5px',
                      borderRadius: '999px',
                      background: isSelected ? 'rgba(255,255,255,0.28)' : '#dbeafe',
                      color: isSelected ? '#ffffff' : '#1d4ed8',
                    }}
                  >
                    {apptCount}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: '0.85rem', justifyContent: 'center', fontSize: '0.72rem', color: '#64748b', paddingTop: '0.2rem' }}>
        <span>🔵 מספר פגישות לקוחות • לחץ על יום לציר הזמן</span>
      </div>
    </div>
  );
}

const navBtnStyle: React.CSSProperties = {
  width: '32px',
  height: '32px',
  borderRadius: '10px',
  border: '1px solid #e2e8f0',
  background: '#f8fafc',
  color: '#0f172a',
  fontWeight: 800,
  fontSize: '1.1rem',
  cursor: 'pointer',
};
