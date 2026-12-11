'use client';

import React, { useMemo, useState } from 'react';
import type { AppointmentStatus, BookingAppointment, BookingBusinessProfile } from '@/types/booking';
import {
  buildWhatsAppUrl,
  formatHebrewDate,
  generateAvailableSlots,
  getNextDays,
  toLocalIsoDate,
} from '@/utils/bookingSlots';

interface BookingCalendarViewProps {
  profile: BookingBusinessProfile;
  appointments: BookingAppointment[];
  loading?: boolean;
  onUpdateStatus: (id: string, status: AppointmentStatus) => Promise<void>;
  onUpdateDelay: (minutes: number) => Promise<void>;
  onRefresh: () => void;
}

const DELAY_OPTIONS = [
  { minutes: 0, label: 'בזמן ✓' },
  { minutes: 10, label: '+10 דק׳' },
  { minutes: 15, label: '+15 דק׳' },
  { minutes: 30, label: '+30 דק׳' },
];

export default function BookingCalendarView({
  profile,
  appointments,
  loading,
  onUpdateStatus,
  onUpdateDelay,
  onRefresh,
}: BookingCalendarViewProps) {
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const days = useMemo(() => getNextDays(14), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [showAllUpcoming, setShowAllUpcoming] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [delaySaving, setDelaySaving] = useState(false);

  // Manual quick booking form
  const [showManual, setShowManual] = useState(false);
  const [mServiceId, setMServiceId] = useState(profile.services?.[0]?.id || '');
  const [mTime, setMTime] = useState('');
  const [mName, setMName] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mSaving, setMSaving] = useState(false);
  const [mError, setMError] = useState<string | null>(null);

  const visibleAppointments = useMemo(() => {
    if (showAllUpcoming) {
      return appointments.filter((a) => a.date >= todayIso && a.status !== 'cancelled');
    }
    return appointments.filter((a) => a.date === selectedDate && a.status !== 'cancelled');
  }, [appointments, selectedDate, showAllUpcoming, todayIso]);

  const countByDate = useMemo(() => {
    const map: Record<string, number> = {};
    appointments.forEach((a) => {
      if (a.status !== 'cancelled') {
        map[a.date] = (map[a.date] || 0) + 1;
      }
    });
    return map;
  }, [appointments]);

  const manualService = useMemo(
    () => profile.services.find((s) => s.id === mServiceId) || profile.services[0],
    [profile.services, mServiceId]
  );

  const manualSlots = useMemo(() => {
    if (!manualService) return [];
    const occupied = appointments
      .filter((a) => a.status !== 'cancelled')
      .map((a) => ({ date: a.date, startTime: a.startTime, endTime: a.endTime }));
    return generateAvailableSlots({
      dateIso: selectedDate,
      workingHours: profile.workingHours,
      holidayMode: profile.holidayMode,
      specialDates: profile.specialDates,
      durationMinutes: manualService.durationMinutes,
      bufferMinutes: profile.bufferMinutes || 0,
      occupiedSlots: occupied,
    });
  }, [manualService, appointments, selectedDate, profile.workingHours, profile.holidayMode, profile.specialDates, profile.bufferMinutes]);

  const handleStatusClick = async (id: string, status: AppointmentStatus) => {
    setBusyId(id);
    try {
      await onUpdateStatus(id, status);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelayClick = async (minutes: number) => {
    setDelaySaving(true);
    try {
      await onUpdateDelay(minutes);
    } finally {
      setDelaySaving(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualService || !mTime || !mName.trim() || !mPhone.trim()) {
      setMError('נא לבחור שעה ולהזין שם וטלפון');
      return;
    }
    setMSaving(true);
    setMError(null);
    try {
      const res = await fetch('/api/booking/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: profile.slug,
          serviceId: manualService.id,
          date: selectedDate,
          startTime: mTime,
          clientName: mName.trim(),
          clientPhone: mPhone.trim(),
          source: 'manual',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'שגיאה ביצירת תור');
      setMName('');
      setMPhone('');
      setMTime('');
      setShowManual(false);
      onRefresh();
    } catch (err: any) {
      setMError(err?.message || 'שגיאה');
    } finally {
      setMSaving(false);
    }
  };

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Live Delay Bar (1-Tap Apple Control) */}
      <div
        style={{
          background: profile.liveDelayMinutes > 0 ? '#fffbeb' : '#ffffff',
          border: profile.liveDelayMinutes > 0 ? '1px solid #fcd34d' : '1px solid #e2e8f0',
          borderRadius: '16px',
          padding: '0.75rem 0.9rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a' }}>
            ⏱️ סטטוס זמנים חי ללקוחות
          </span>
          {profile.liveDelayMinutes > 0 && (
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#b45309' }}>
              עיכוב פעיל: +{profile.liveDelayMinutes} דק׳
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {DELAY_OPTIONS.map((opt) => {
            const active = (profile.liveDelayMinutes || 0) === opt.minutes;
            return (
              <button
                key={opt.minutes}
                type="button"
                disabled={delaySaving}
                onClick={() => handleDelayClick(opt.minutes)}
                style={{
                  flex: 1,
                  minWidth: '68px',
                  padding: '0.42rem 0.5rem',
                  borderRadius: '10px',
                  border: active ? '1.5px solid #0f172a' : '1px solid #e2e8f0',
                  background: active ? (opt.minutes === 0 ? '#059669' : '#d97706') : '#f8fafc',
                  color: active ? '#ffffff' : '#334155',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* View Switcher + Add Manual Button */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
        <div
          style={{
            display: 'inline-flex',
            background: '#e2e8f0',
            padding: '3px',
            borderRadius: '12px',
          }}
        >
          <button
            type="button"
            onClick={() => setShowAllUpcoming(false)}
            style={{
              padding: '0.4rem 0.8rem',
              borderRadius: '9px',
              border: 'none',
              background: !showAllUpcoming ? '#ffffff' : 'transparent',
              color: '#0f172a',
              fontWeight: 700,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            לפי יום
          </button>
          <button
            type="button"
            onClick={() => setShowAllUpcoming(true)}
            style={{
              padding: '0.4rem 0.8rem',
              borderRadius: '9px',
              border: 'none',
              background: showAllUpcoming ? '#ffffff' : 'transparent',
              color: '#0f172a',
              fontWeight: 700,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            כל הקרובים ({appointments.filter((a) => a.date >= todayIso && a.status !== 'cancelled').length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowManual((v) => !v)}
          style={{
            padding: '0.5rem 0.9rem',
            borderRadius: '12px',
            border: 'none',
            background: '#0f172a',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: '0.84rem',
            cursor: 'pointer',
          }}
        >
          {showManual ? 'סגור' : '+ תור ידני'}
        </button>
      </div>

      {/* Horizontal Day Selector */}
      {!showAllUpcoming && (
        <div style={{ display: 'flex', gap: '0.45rem', overflowX: 'auto', paddingBottom: '0.25rem' }}>
          {days.map((d) => {
            const isSelected = selectedDate === d.iso;
            const count = countByDate[d.iso] || 0;
            return (
              <button
                key={d.iso}
                type="button"
                onClick={() => setSelectedDate(d.iso)}
                style={{
                  minWidth: '58px',
                  padding: '0.5rem 0.35rem',
                  borderRadius: '14px',
                  border: isSelected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                  background: isSelected ? '#2563eb' : '#ffffff',
                  color: isSelected ? '#ffffff' : '#0f172a',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.12rem',
                  flexShrink: 0,
                }}
              >
                <span style={{ fontSize: '0.7rem', fontWeight: 600 }}>{d.isToday ? 'היום' : d.dayShort}</span>
                <span style={{ fontSize: '0.98rem', fontWeight: 800 }}>{d.dayNum}</span>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '0 6px',
                    borderRadius: '999px',
                    background: count > 0 ? (isSelected ? 'rgba(255,255,255,0.25)' : '#dbeafe') : 'transparent',
                    color: count > 0 ? (isSelected ? '#ffffff' : '#1d4ed8') : 'transparent',
                  }}
                >
                  {count || '·'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Manual Quick Add Form */}
      {showManual && (
        <form
          onSubmit={handleManualSubmit}
          style={{
            background: '#ffffff',
            borderRadius: '18px',
            padding: '1rem',
            border: '1px solid #cbd5e1',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a' }}>
            תור ידני חדש • {formatHebrewDate(selectedDate)}
          </div>
          <select
            value={manualService?.id || ''}
            onChange={(e) => setMServiceId(e.target.value)}
            style={{ padding: '0.65rem', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
          >
            {profile.services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.durationMinutes} דק׳ • ₪{s.price})
              </option>
            ))}
          </select>

          <select
            value={mTime}
            onChange={(e) => setMTime(e.target.value)}
            style={{ padding: '0.65rem', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
          >
            <option value="">בחר שעה פנויה...</option>
            {manualSlots.map((slot) => (
              <option key={slot} value={slot}>
                {slot}
              </option>
            ))}
          </select>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              type="text"
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              placeholder="שם הלקוח *"
              style={{ flex: 1, padding: '0.65rem', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
            />
            <input
              type="tel"
              value={mPhone}
              onChange={(e) => setMPhone(e.target.value)}
              placeholder="טלפון *"
              dir="ltr"
              style={{
                flex: 1,
                padding: '0.65rem',
                borderRadius: '12px',
                border: '1px solid #cbd5e1',
                fontSize: '0.88rem',
                textAlign: 'right',
              }}
            />
          </div>

          {mError && <div style={{ color: '#dc2626', fontSize: '0.8rem', fontWeight: 700 }}>{mError}</div>}

          <button
            type="submit"
            disabled={mSaving}
            style={{
              padding: '0.72rem',
              borderRadius: '12px',
              border: 'none',
              background: '#2563eb',
              color: '#ffffff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {mSaving ? 'שומר...' : 'שמור תור'}
          </button>
        </form>
      )}

      {/* Appointments List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>טוען תורים...</div>
      ) : visibleAppointments.length === 0 ? (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '18px',
            padding: '2rem 1.2rem',
            textAlign: 'center',
            border: '1px dashed #cbd5e1',
            color: '#64748b',
          }}
        >
          <div style={{ fontSize: '2rem', marginBottom: '0.35rem' }}>📅</div>
          <div style={{ fontWeight: 700, color: '#334155' }}>
            {showAllUpcoming ? 'אין תורים קרובים כרגע' : `אין תורים ל-${formatHebrewDate(selectedDate)}`}
          </div>
          <div style={{ fontSize: '0.82rem', marginTop: '0.2rem' }}>
            שתף את קישור העסק מראש המסך או הוסף תור ידני.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {visibleAppointments.map((appt) => {
            const isPending = appt.status === 'pending';
            const isCompleted = appt.status === 'completed';
            const waUrl = buildWhatsAppUrl(
              appt.clientPhone,
              `היי ${appt.clientName}, תזכורת לתור שלך ב-${profile.businessName} (${formatHebrewDate(appt.date)} בשעה ${appt.startTime}).`
            );
            return (
              <div
                key={appt.id}
                style={{
                  background: '#ffffff',
                  borderRadius: '16px',
                  padding: '0.9rem 1rem',
                  border: isPending ? '1.5px solid #f59e0b' : '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontWeight: 800,
                          fontSize: '1rem',
                          color: '#2563eb',
                          background: '#eff6ff',
                          padding: '0.18rem 0.55rem',
                          borderRadius: '8px',
                        }}
                      >
                        {appt.startTime}
                      </span>
                      <span style={{ fontWeight: 800, fontSize: '0.96rem', color: '#0f172a' }}>{appt.clientName}</span>
                      {isPending && (
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            background: '#fef3c7',
                            color: '#b45309',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '999px',
                          }}
                        >
                          ממתין לאישור
                        </span>
                      )}
                      {isCompleted && (
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            background: '#dcfce7',
                            color: '#15803d',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '999px',
                          }}
                        >
                          בוצע ✓
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '0.25rem' }}>
                      {showAllUpcoming ? `${formatHebrewDate(appt.date)} • ` : ''}
                      {appt.serviceName} ({appt.durationMinutes} דק׳)
                      {appt.price > 0 ? ` • ₪${appt.price}` : ''}
                    </div>
                    {appt.notes && (
                      <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '0.25rem' }}>📝 {appt.notes}</div>
                    )}
                  </div>
                </div>

                {/* 1-Tap Actions */}
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {isPending && (
                    <button
                      type="button"
                      disabled={busyId === appt.id}
                      onClick={() => handleStatusClick(appt.id, 'confirmed')}
                      style={{
                        padding: '0.4rem 0.75rem',
                        borderRadius: '10px',
                        border: 'none',
                        background: '#16a34a',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                      }}
                    >
                      ✅ אשר תור
                    </button>
                  )}
                  {!isCompleted && !isPending && (
                    <button
                      type="button"
                      disabled={busyId === appt.id}
                      onClick={() => handleStatusClick(appt.id, 'completed')}
                      style={{
                        padding: '0.4rem 0.75rem',
                        borderRadius: '10px',
                        border: '1px solid #bbf7d0',
                        background: '#f0fdf4',
                        color: '#15803d',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                      }}
                    >
                      ✓ סמן כבוצע
                    </button>
                  )}
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        padding: '0.4rem 0.75rem',
                        borderRadius: '10px',
                        background: '#dcfce7',
                        color: '#15803d',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        textDecoration: 'none',
                      }}
                    >
                      💬 וואטסאפ
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={busyId === appt.id}
                    onClick={() => handleStatusClick(appt.id, 'cancelled')}
                    style={{
                      padding: '0.4rem 0.7rem',
                      borderRadius: '10px',
                      border: '1px solid #fecaca',
                      background: '#fef2f2',
                      color: '#dc2626',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    בטל
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
