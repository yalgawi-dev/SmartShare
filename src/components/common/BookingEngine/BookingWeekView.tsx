'use client';

import React, { useMemo, useState } from 'react';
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
 * True Apple iOS Calendar Weekly View (`שבועי`):
 * - Zero cognitive load, zero nested boxes, zero empty-day clutter!
 * - Compact 7-day dot strip at top shows the full week at a glance (blue dot = has bookings).
 * - Clean focus list below shows ONLY days that have activity, with 3px vertical accent rails
 *   so your eyes lock immediately onto real client appointments.
 */
export default function BookingWeekView({
  appointments,
  selectedDate,
  onSelectDay,
  onTapAppointment,
}: BookingWeekViewProps) {
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const [weekOffset, setWeekOffset] = useState(0);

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

  const apptsByDay = useMemo(() => {
    const map: Record<string, BookingAppointment[]> = {};
    appointments.forEach((a) => {
      if (a.status === 'cancelled') return;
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
      const list = (apptsByDay[d.iso] || []).filter((a) => a.status !== 'blocked');
      count += list.length;
      totalRevenue += list.reduce((s, a) => s + (Number(a.price) || 0), 0);
    });
    return { count, totalRevenue };
  }, [weekDays, apptsByDay]);

  const activeDays = useMemo(
    () => weekDays.filter((d) => (apptsByDay[d.iso] || []).length > 0),
    [weekDays, apptsByDay]
  );

  const rangeLabel =
    weekDays.length === 7
      ? `${weekDays[0].iso.slice(8, 10)}/${weekDays[0].iso.slice(5, 7)} – ${weekDays[6].iso.slice(8, 10)}/${weekDays[6].iso.slice(5, 7)}`
      : '';

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      {/* Unified Apple Week Strip Card (Navigator + 7-Day Dot Overview in ONE clean block) */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '20px',
          padding: '0.85rem',
          border: '1px solid #e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        {/* Top Row: Prev / Range + Total / Next */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
          <button type="button" onClick={() => setWeekOffset((w) => w - 1)} style={navIconBtn} aria-label="שבוע קודם">
            ›
          </button>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a', direction: 'ltr' }}>
              {rangeLabel}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, marginTop: '0.08rem' }}>
              {formatApptCountHebrew(weekSummary.count)}
              {weekSummary.totalRevenue > 0 ? ` • ₪${weekSummary.totalRevenue.toLocaleString('he-IL')}` : ''}
            </div>
          </div>
          <button type="button" onClick={() => setWeekOffset((w) => w + 1)} style={navIconBtn} aria-label="שבוע הבא">
            ‹
          </button>
        </div>

        {/* 7-Day Minimalist Apple Dot Bar (Tap any day to jump directly to its Daily Timeline) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '0.2rem' }}>
          {weekDays.map((day) => {
            const clientCount = (apptsByDay[day.iso] || []).filter((a) => a.status !== 'blocked').length;
            const hasBlockOnly = clientCount === 0 && (apptsByDay[day.iso] || []).length > 0;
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
                    background:
                      clientCount > 0
                        ? day.isToday
                          ? '#ffffff'
                          : '#2563eb'
                        : hasBlockOnly
                        ? '#f59e0b'
                        : 'transparent',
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

      {/* Focused Agenda — ONLY days with scheduled items (zero empty-day visual noise!) */}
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
          <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>השבוע הזה פנוי לגמרי</div>
          <div style={{ fontSize: '0.8rem', marginTop: '0.2rem' }}>
            לחץ על כל יום בשורה למעלה כדי לקבוע תור ידני.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {activeDays.map((day) => {
            const dayItems = apptsByDay[day.iso] || [];
            const clientCount = dayItems.filter((a) => a.status !== 'blocked').length;

            return (
              <section key={day.iso} style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {/* Clean Section Title directly on canvas (Apple iOS Grouped Header) */}
                <button
                  type="button"
                  onClick={() => onSelectDay(day.iso)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: '0 0.35rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    cursor: 'pointer',
                    textAlign: 'right',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontWeight: 800, fontSize: '0.9rem', color: day.isToday ? '#1d4ed8' : '#0f172a' }}>
                      {day.isToday ? 'היום • ' : day.isTomorrow ? 'מחר • ' : ''}
                      {day.dayLabel}
                    </span>
                    {day.holidayName && (
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#92400e' }}>
                        {day.holidayIcon} {day.holidayName}
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>
                    {clientCount > 0 ? formatApptCountHebrew(clientCount) : 'זמן חסום'} ‹
                  </span>
                </button>

                {/* Single Clean White Surface with Hairline Dividers (NO nested boxes!) */}
                <div
                  style={{
                    background: '#ffffff',
                    borderRadius: '18px',
                    border: '1px solid #e2e8f0',
                    overflow: 'hidden',
                  }}
                >
                  {dayItems.map((appt, idx) => {
                    const isBlock = appt.status === 'blocked';
                    return (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => onTapAppointment(appt)}
                        style={{
                          width: '100%',
                          background: '#ffffff',
                          border: 'none',
                          borderBottom: idx < dayItems.length - 1 ? '1px solid #f1f5f9' : 'none',
                          padding: isBlock ? '0.62rem 0.9rem' : '0.82rem 0.9rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.75rem',
                          cursor: 'pointer',
                          textAlign: 'right',
                        }}
                      >
                        {/* 3px Apple Color Accent Rail */}
                        <div
                          style={{
                            width: '3.5px',
                            alignSelf: 'stretch',
                            borderRadius: '999px',
                            background: isBlock ? '#f59e0b' : '#2563eb',
                            flexShrink: 0,
                          }}
                        />

                        {/* Time Column (Fixed width for instant vertical eye alignment!) */}
                        <div style={{ width: '52px', flexShrink: 0, textAlign: 'right', direction: 'ltr' }}>
                          <div
                            style={{
                              fontWeight: 800,
                              fontSize: isBlock ? '0.8rem' : '0.94rem',
                              color: isBlock ? '#b45309' : '#0f172a',
                            }}
                          >
                            {appt.startTime}
                          </div>
                          {!isBlock && (
                            <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 600 }}>
                              {appt.endTime}
                            </div>
                          )}
                        </div>

                        {/* Content Column */}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          {isBlock ? (
                            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#92400e' }}>
                              🚫 {appt.serviceName || 'הפסקה / חסום'} ({appt.startTime}–{appt.endTime})
                            </div>
                          ) : (
                            <>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>
                                  {appt.clientName}
                                </span>
                                {appt.paymentStatus === 'paid' && (
                                  <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#15803d', background: '#dcfce7', padding: '1px 6px', borderRadius: '999px' }}>
                                    שולם ✓
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '0.12rem' }}>
                                {appt.serviceName} • {formatDurationHebrew(appt.durationMinutes)}
                                {appt.price > 0 ? ` • ₪${appt.price}` : ''}
                              </div>
                            </>
                          )}
                        </div>

                        <span style={{ color: '#cbd5e1', fontSize: '1.1rem', fontWeight: 700 }}>‹</span>
                      </button>
                    );
                  })}
                </div>
              </section>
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
