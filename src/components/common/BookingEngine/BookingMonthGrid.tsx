'use client';

import React, { useMemo, useState } from 'react';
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

  const statsByDate = useMemo(() => {
    const map: Record<string, { appts: number; blocks: number }> = {};
    appointments.forEach((a) => {
      if (a.status === 'cancelled') return;
      if (!map[a.date]) map[a.date] = { appts: 0, blocks: 0 };
      if (a.status === 'blocked') map[a.date].blocks += 1;
      else map[a.date].appts += 1;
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

  return (
    <div
      dir="rtl"
      style={{
        background: '#ffffff',
        borderRadius: '18px',
        padding: '0.9rem',
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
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
          const stat = statsByDate[cell.iso];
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
                {stat && stat.appts > 0 && (
                  <span
                    style={{
                      fontSize: '0.64rem',
                      fontWeight: 800,
                      padding: '0 4px',
                      borderRadius: '999px',
                      background: isSelected ? 'rgba(255,255,255,0.28)' : '#dbeafe',
                      color: isSelected ? '#ffffff' : '#1d4ed8',
                    }}
                  >
                    {stat.appts}
                  </span>
                )}
                {stat && stat.blocks > 0 && (
                  <span
                    style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      background: isSelected ? '#fde68a' : '#d97706',
                    }}
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: '0.85rem', justifyContent: 'center', fontSize: '0.72rem', color: '#64748b', paddingTop: '0.2rem' }}>
        <span>🔵 מספר פגישות</span>
        <span>🟠 זמן חסום / הפסקה</span>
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
