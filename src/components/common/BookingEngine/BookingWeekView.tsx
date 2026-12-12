'use client';

import React, { useMemo, useRef, useState } from 'react';
import type { BookingAppointment, BookingBusinessProfile } from '@/types/booking';
import {
  formatDurationHebrew,
  formatHebrewDate,
  getDayLabelShort,
  toLocalIsoDate,
} from '@/utils/bookingSlots';
import { getIsraeliHoliday } from '@/utils/israeliHolidays';

interface BookingWeekViewProps {
  profile: BookingBusinessProfile;
  appointments: BookingAppointment[];
  selectedDate: string;
  onSelectDay: (isoDate: string) => void;
  onTapAppointment: (appt: BookingAppointment) => void;
}

function getStartOfHebrewWeek(isoDate: string): Date {
  const parts = isoDate.split('-').map(Number);
  const d = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0) : new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay()); // Sunday = 0
  return d;
}

function formatApptCountHebrew(count: number): string {
  if (count === 0) return 'ללא תורים';
  if (count === 1) return 'תור 1';
  return `${count} תורים`;
}

/**
 * Apple-Grade Weekly Work Plan (`שבועי`):
 * - Displays ONLY real client bookings (ZERO breaks/blocks — breaks live strictly in Daily Timeline!).
 * - High-contrast Day Header Band with bold Date Badge (`13 / א׳`) + generous spacing so each day
 *   is visually unmistakable in 0.1 seconds with zero eye strain.
 */
export default function BookingWeekView({
  appointments,
  selectedDate,
  onSelectDay,
  onTapAppointment,
}: BookingWeekViewProps) {
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const [weekOffset, setWeekOffset] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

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
    // Trigger only on intentional horizontal swipe (RTL: swipe right = next week, swipe left = prev week)
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      setWeekOffset((w) => (dx > 0 ? w + 1 : w - 1));
    }
  };

  const weekDays = useMemo(() => {
    const start = getStartOfHebrewWeek(selectedDate || todayIso);
    start.setDate(start.getDate() + weekOffset * 7);

    const tomorrowDate = new Date();
    tomorrowDate.setHours(12, 0, 0, 0);
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowIso = toLocalIsoDate(tomorrowDate);

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = toLocalIsoDate(d);
      const hol = getIsraeliHoliday(iso);
      return {
        iso,
        dayNum: d.getDate(),
        dayShort: getDayLabelShort(d.getDay()),
        isToday: iso === todayIso,
        isTomorrow: iso === tomorrowIso,
        dayLabel: formatHebrewDate(iso),
        holidayIcon: hol?.icon,
        holidayName: hol?.name,
      };
    });
  }, [selectedDate, todayIso, weekOffset]);

  // ONLY real client appointments (zero breaks/blocks in weekly work plan!)
  const clientApptsByDay = useMemo(() => {
    const map: Record<string, BookingAppointment[]> = {};
    appointments.forEach((a) => {
      if (a.status === 'cancelled' || a.status === 'blocked') return;
      if (!map[a.date]) map[a.date] = [];
      map[a.date].push(a);
    });
    Object.values(map).forEach((arr) => arr.sort((x, y) => x.startTime.localeCompare(y.startTime)));
    return map;
  }, [appointments]);

  const weekSummary = useMemo(() => {
    let count = 0;
    let totalRevenue = 0;
    weekDays.forEach((d) => {
      const list = clientApptsByDay[d.iso] || [];
      count += list.length;
      totalRevenue += list.reduce((s, a) => s + (Number(a.price) || 0), 0);
    });
    return { count, totalRevenue };
  }, [weekDays, clientApptsByDay]);

  const activeDays = useMemo(
    () => weekDays.filter((d) => (clientApptsByDay[d.iso] || []).length > 0),
    [weekDays, clientApptsByDay]
  );

  const rangeLabel =
    weekDays.length === 7
      ? `${weekDays[0].iso.slice(8, 10)}/${weekDays[0].iso.slice(5, 7)} – ${weekDays[6].iso.slice(8, 10)}/${weekDays[6].iso.slice(5, 7)}`
      : '';

  return (
    <div
      dir="rtl"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      style={{ display: 'flex', flexDirection: 'column', gap: '1.05rem', touchAction: 'pan-y' }}
    >
      {/* Unified Apple Week Strip Card (Navigator + 7-Day Dot Overview) */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '20px',
          padding: '0.85rem',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
          <button type="button" onClick={() => setWeekOffset((w) => w - 1)} style={navIconBtn} aria-label="שבוע קודם">
            ›
          </button>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a', direction: 'ltr' }}>
              {rangeLabel}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700, marginTop: '0.08rem' }}>
              {formatApptCountHebrew(weekSummary.count)}
              {weekSummary.totalRevenue > 0 ? ` • ₪${weekSummary.totalRevenue.toLocaleString('he-IL')}` : ''}
            </div>
          </div>
          <button type="button" onClick={() => setWeekOffset((w) => w + 1)} style={navIconBtn} aria-label="שבוע הבא">
            ‹
          </button>
        </div>

        {/* 7-Day Minimalist Dot Bar (Blue dot = real client appointments ONLY) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '0.2rem' }}>
          {weekDays.map((day) => {
            const clientCount = (clientApptsByDay[day.iso] || []).length;
            return (
              <button
                key={day.iso}
                type="button"
                onClick={() => onSelectDay(day.iso)}
                style={{
                  border: 'none',
                  borderRadius: '12px',
                  padding: '0.42rem 0.1rem',
                  background: day.isToday ? '#2563eb' : clientCount > 0 ? '#eff6ff' : 'transparent',
                  color: day.isToday ? '#ffffff' : '#0f172a',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.18rem',
                }}
              >
                <span style={{ fontSize: '0.68rem', fontWeight: 700, opacity: day.isToday ? 0.9 : 0.6 }}>
                  {day.dayShort}
                </span>
                <span style={{ fontSize: '0.94rem', fontWeight: 800 }}>{day.dayNum}</span>
                <span
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    background: clientCount > 0 ? (day.isToday ? '#ffffff' : '#2563eb') : 'transparent',
                  }}
                />
              </button>
            );
          })}
        </div>

        {weekOffset !== 0 && (
          <button
            type="button"
            onClick={() => setWeekOffset(0)}
            style={{
              alignSelf: 'center',
              padding: '0.26rem 0.75rem',
              borderRadius: '999px',
              border: 'none',
              background: '#eff6ff',
              color: '#1d4ed8',
              fontWeight: 700,
              fontSize: '0.74rem',
              cursor: 'pointer',
            }}
          >
            חזור לשבוע הנוכחי
          </button>
        )}
      </div>

      {/* Focused Client Work Plan — High-Contrast Separated Day Cards */}
      {activeDays.length === 0 ? (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '20px',
            padding: '2.2rem 1.2rem',
            textAlign: 'center',
            border: '1px solid #e2e8f0',
            color: '#64748b',
          }}
        >
          <div style={{ fontSize: '1.8rem', marginBottom: '0.3rem' }}>✨</div>
          <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>אין פגישות לקוחות השבוע</div>
          <div style={{ fontSize: '0.8rem', marginTop: '0.2rem' }}>
            לחץ על כל יום בשורה למעלה כדי לקבוע תור ידני.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          {activeDays.map((day) => {
            const dayAppts = clientApptsByDay[day.iso] || [];

            return (
              <div
                key={day.iso}
                style={{
                  background: '#ffffff',
                  borderRadius: '20px',
                  border: day.isToday ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                  boxShadow: '0 4px 16px rgba(15, 23, 42, 0.06)',
                  overflow: 'hidden',
                }}
              >
                {/* Unmistakable High-Contrast Day Header Band with Apple Date Badge */}
                <button
                  type="button"
                  onClick={() => onSelectDay(day.iso)}
                  style={{
                    width: '100%',
                    background: day.isToday ? '#0f172a' : '#eff6ff',
                    border: 'none',
                    borderBottom: day.isToday ? 'none' : '1px solid #dbeafe',
                    padding: '0.7rem 0.9rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    cursor: 'pointer',
                    textAlign: 'right',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    {/* Bold Calendar Date Badge */}
                    <div
                      style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '11px',
                        background: day.isToday ? '#2563eb' : '#1d4ed8',
                        color: '#ffffff',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        lineHeight: 1.05,
                        flexShrink: 0,
                      }}
                    >
                      <span style={{ fontSize: '0.6rem', fontWeight: 700, opacity: 0.9 }}>{day.dayShort}</span>
                      <span style={{ fontSize: '1rem', fontWeight: 900 }}>{day.dayNum}</span>
                    </div>
                    <div>
                      <div style={{ fontWeight: 900, fontSize: '0.95rem', color: day.isToday ? '#ffffff' : '#0f172a' }}>
                        {day.isToday ? 'היום • ' : day.isTomorrow ? 'מחר • ' : ''}
                        {day.dayLabel}
                      </div>
                      {day.holidayName && (
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: day.isToday ? '#fde68a' : '#92400e', marginTop: '0.08rem' }}>
                          {day.holidayIcon} {day.holidayName}
                        </div>
                      )}
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      padding: '0.24rem 0.6rem',
                      borderRadius: '999px',
                      background: day.isToday ? 'rgba(255,255,255,0.16)' : '#ffffff',
                      color: day.isToday ? '#ffffff' : '#1d4ed8',
                    }}
                  >
                    {formatApptCountHebrew(dayAppts.length)} ‹
                  </span>
                </button>

                {/* Clean Client Rows Only (Hairline dividers, zero clutter!) */}
                <div>
                  {dayAppts.map((appt, idx) => (
                    <button
                      key={appt.id}
                      type="button"
                      onClick={() => onTapAppointment(appt)}
                      style={{
                        width: '100%',
                        background: '#ffffff',
                        border: 'none',
                        borderBottom: idx < dayAppts.length - 1 ? '1px solid #f1f5f9' : 'none',
                        padding: '0.85rem 0.95rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        cursor: 'pointer',
                        textAlign: 'right',
                      }}
                    >
                      {/* Fixed-Width Time Column */}
                      <div style={{ width: '54px', flexShrink: 0, textAlign: 'right', direction: 'ltr' }}>
                        <div style={{ fontWeight: 900, fontSize: '0.98rem', color: '#1d4ed8' }}>{appt.startTime}</div>
                        <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 600 }}>{appt.endTime}</div>
                      </div>

                      {/* Client & Service Column */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800, fontSize: '0.98rem', color: '#0f172a' }}>
                            {appt.clientName}
                          </span>
                          {appt.paymentStatus === 'paid' && (
                            <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#15803d', background: '#dcfce7', padding: '1px 6px', borderRadius: '999px' }}>
                              שולם ✓
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.12rem' }}>
                          {appt.serviceName} • {formatDurationHebrew(appt.durationMinutes)}
                          {appt.price > 0 ? ` • ₪${appt.price}` : ''}
                        </div>
                      </div>

                      <span style={{ color: '#cbd5e1', fontSize: '1.15rem', fontWeight: 700 }}>‹</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const navIconBtn: React.CSSProperties = {
  width: '34px',
  height: '34px',
  borderRadius: '10px',
  border: '1px solid #e2e8f0',
  background: '#f8fafc',
  color: '#0f172a',
  fontWeight: 800,
  fontSize: '1.1rem',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};
