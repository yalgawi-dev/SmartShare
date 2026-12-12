'use client';

import React, { useMemo, useState } from 'react';
import type { BookingAppointment, BookingBusinessProfile } from '@/types/booking';
import {
  formatDurationHebrew,
  formatHebrewDate,
  resolveDaySchedule,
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
  // Sunday = 0 (Israel week starts Sunday)
  d.setDate(d.getDate() - d.getDay());
  return d;
}

/**
 * Clean Apple 7-Day Weekly Agenda (`שבועי`).
 * Replaces the confusing legacy "קרובים" / "רשימה" tabs with crystal-clear chronological weekly visibility.
 */
export default function BookingWeekView({
  profile,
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
    const list: Array<{
      iso: string;
      isToday: boolean;
      isTomorrow: boolean;
      dayLabel: string;
      holidayIcon?: string;
      holidayName?: string;
      enabled: boolean;
    }> = [];

    const tomorrowDate = new Date();
    tomorrowDate.setHours(12, 0, 0, 0);
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowIso = toLocalIsoDate(tomorrowDate);

    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = toLocalIsoDate(d);
      const hol = getIsraeliHoliday(iso);
      const sched = resolveDaySchedule({
        dateIso: iso,
        workingHours: profile.workingHours,
        holidayMode: profile.holidayMode,
        holidayRules: profile.holidayRules,
        holidayEveHours: profile.holidayEveHours,
        specialDates: profile.specialDates,
      });
      list.push({
        iso,
        isToday: iso === todayIso,
        isTomorrow: iso === tomorrowIso,
        dayLabel: formatHebrewDate(iso),
        holidayIcon: hol?.icon,
        holidayName: hol?.name,
        enabled: sched.enabled,
      });
    }
    return list;
  }, [
    selectedDate,
    todayIso,
    weekOffset,
    profile.workingHours,
    profile.holidayMode,
    profile.holidayRules,
    profile.holidayEveHours,
    profile.specialDates,
  ]);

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

  const rangeLabel =
    weekDays.length === 7
      ? `${weekDays[0].iso.slice(8, 10)}/${weekDays[0].iso.slice(5, 7)} – ${weekDays[6].iso.slice(8, 10)}/${weekDays[6].iso.slice(5, 7)}`
      : '';

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
      {/* Week Header Navigator */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '16px',
          padding: '0.7rem 0.85rem',
          border: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.4rem',
        }}
      >
        <button
          type="button"
          onClick={() => setWeekOffset((w) => w - 1)}
          style={navBtn}
        >
          › שבוע קודם
        </button>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a', direction: 'ltr' }}>
            {rangeLabel}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700 }}>
            {weekSummary.count} תורים{weekSummary.totalRevenue > 0 ? ` • ₪${weekSummary.totalRevenue.toLocaleString('he-IL')}` : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setWeekOffset((w) => w + 1)}
          style={navBtn}
        >
          שבוע הבא ‹
        </button>
      </div>

      {weekOffset !== 0 && (
        <button
          type="button"
          onClick={() => setWeekOffset(0)}
          style={{
            alignSelf: 'center',
            padding: '0.3rem 0.8rem',
            borderRadius: '999px',
            border: '1px solid #bfdbfe',
            background: '#eff6ff',
            color: '#1d4ed8',
            fontWeight: 700,
            fontSize: '0.75rem',
            cursor: 'pointer',
          }}
        >
          חזור לשבוע הנוכחי
        </button>
      )}

      {/* 7 Days Stack */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        {weekDays.map((day) => {
          const dayItems = apptsByDay[day.iso] || [];
          const clientAppts = dayItems.filter((a) => a.status !== 'blocked');
          const daySum = clientAppts.reduce((s, a) => s + (Number(a.price) || 0), 0);

          return (
            <div
              key={day.iso}
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                border: day.isToday ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                overflow: 'hidden',
              }}
            >
              {/* Day Header — Tap to jump straight to Daily Timeline */}
              <button
                type="button"
                onClick={() => onSelectDay(day.iso)}
                style={{
                  width: '100%',
                  background: day.isToday ? '#eff6ff' : '#f8fafc',
                  border: 'none',
                  borderBottom: dayItems.length > 0 ? '1px solid #e2e8f0' : 'none',
                  padding: '0.6rem 0.85rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  textAlign: 'right',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 800, fontSize: '0.86rem', color: day.isToday ? '#1d4ed8' : '#0f172a' }}>
                    {day.isToday ? 'היום • ' : day.isTomorrow ? 'מחר • ' : ''}
                    {day.dayLabel}
                  </span>
                  {day.holidayName && (
                    <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#92400e', background: '#fef3c7', padding: '1px 6px', borderRadius: '999px' }}>
                      {day.holidayIcon} {day.holidayName}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.74rem', fontWeight: 700 }}>
                  {clientAppts.length > 0 ? (
                    <span style={{ color: '#1d4ed8' }}>
                      {clientAppts.length} תורים{daySum > 0 ? ` • ₪${daySum.toLocaleString('he-IL')}` : ''}
                    </span>
                  ) : (
                    <span style={{ color: '#94a3b8' }}>{day.enabled ? 'פנוי' : 'סגור'}</span>
                  )}
                  <span style={{ color: '#94a3b8' }}>‹</span>
                </div>
              </button>

              {dayItems.length > 0 && (
                <div style={{ padding: '0.5rem 0.65rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {dayItems.map((appt) => {
                    const isBlock = appt.status === 'blocked';
                    return (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => onTapAppointment(appt)}
                        style={{
                          width: '100%',
                          padding: '0.55rem 0.7rem',
                          borderRadius: '12px',
                          border: isBlock ? '1px dashed #fcd34d' : '1px solid #dbeafe',
                          background: isBlock ? '#fffbeb' : '#f8fafc',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.5rem',
                          cursor: 'pointer',
                          textAlign: 'right',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 800, fontSize: '0.82rem', color: isBlock ? '#92400e' : '#1d4ed8', direction: 'ltr' }}>
                              {appt.startTime}–{appt.endTime}
                            </span>
                            <span style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a' }}>
                              {isBlock ? `🚫 ${appt.serviceName}` : appt.clientName}
                            </span>
                            {!isBlock && appt.paymentStatus === 'paid' && (
                              <span style={{ fontSize: '0.66rem', fontWeight: 800, background: '#dcfce7', color: '#15803d', padding: '1px 6px', borderRadius: '999px' }}>
                                💳 שולם
                              </span>
                            )}
                          </div>
                          {!isBlock && (
                            <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '0.1rem' }}>
                              {appt.serviceName} • {formatDurationHebrew(appt.durationMinutes)}
                              {appt.price > 0 ? ` • ₪${appt.price}` : ''}
                            </div>
                          )}
                        </div>
                        <span style={{ color: '#94a3b8', fontWeight: 800 }}>‹</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const navBtn: React.CSSProperties = {
  padding: '0.42rem 0.65rem',
  borderRadius: '10px',
  border: '1px solid #e2e8f0',
  background: '#f8fafc',
  color: '#0f172a',
  fontWeight: 700,
  fontSize: '0.76rem',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};
