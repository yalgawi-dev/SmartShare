'use client';

import React, { useMemo, useState } from 'react';
import type {
  AppointmentPaymentMethod,
  AppointmentPaymentStatus,
  AppointmentStatus,
  BookingAppointment,
  BookingBusinessProfile,
  CrmClient,
} from '@/types/booking';
import {
  buildWhatsAppUrl,
  formatHebrewDate,
  generateAvailableSlots,
  generateDaySlotGrid,
  getNextDays,
  minutesToTime,
  resolveDaySchedule,
  TIME_PICKER_OPTIONS,
  timeToMinutes,
  toLocalIsoDate,
} from '@/utils/bookingSlots';
import BookingMonthGrid from './BookingMonthGrid';

interface BookingCalendarViewProps {
  profile: BookingBusinessProfile;
  appointments: BookingAppointment[];
  clients?: CrmClient[];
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
  clients = [],
  loading,
  onUpdateStatus,
  onUpdateDelay,
  onRefresh,
}: BookingCalendarViewProps) {
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const days = useMemo(() => getNextDays(14), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [viewMode, setViewMode] = useState<'tiles' | 'month' | 'list' | 'upcoming'>('tiles');
  const showAllUpcoming = viewMode === 'upcoming';
  const [activeTileAppt, setActiveTileAppt] = useState<BookingAppointment | null>(null);
  const [isEditingAppt, setIsEditingAppt] = useState(false);
  const [editDate, setEditDate] = useState('');
  const [editStart, setEditStart] = useState('');
  const [editServiceId, setEditServiceId] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editSavedNotice, setEditSavedNotice] = useState<{ waUrl: string; summary: string } | null>(null);
  const [isCancellingAppt, setIsCancellingAppt] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [payAmountText, setPayAmountText] = useState('');
  const [payMethod, setPayMethod] = useState<AppointmentPaymentMethod>('bit');
  const [paySaving, setPaySaving] = useState(false);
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

  // Quick 2-tap Time Block ("יצאתי להפסקה / סידורים")
  const [showBlock, setShowBlock] = useState(false);
  const [bStart, setBStart] = useState('13:00');
  const [bEnd, setBEnd] = useState('14:00');
  const [bNote, setBNote] = useState('הפסקה / סידורים');
  const [bSaving, setBSaving] = useState(false);
  const [bError, setBError] = useState<string | null>(null);

  const visibleAppointments = useMemo(() => {
    if (showAllUpcoming) {
      return appointments.filter((a) => a.date >= todayIso && a.status !== 'cancelled' && a.status !== 'blocked');
    }
    return appointments.filter((a) => a.date === selectedDate && a.status !== 'cancelled');
  }, [appointments, selectedDate, showAllUpcoming, todayIso]);

  const countByDate = useMemo(() => {
    const map: Record<string, number> = {};
    appointments.forEach((a) => {
      if (a.status !== 'cancelled' && a.status !== 'blocked') {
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
      holidayRules: profile.holidayRules,
      holidayEveHours: profile.holidayEveHours,
      specialDates: profile.specialDates,
      durationMinutes: manualService.durationMinutes,
      bufferMinutes: profile.bufferMinutes || 0,
      occupiedSlots: occupied,
    });
  }, [manualService, appointments, selectedDate, profile.workingHours, profile.holidayMode, profile.holidayRules, profile.holidayEveHours, profile.specialDates, profile.bufferMinutes]);

  const ownerDayTiles = useMemo(() => {
    const occupied = appointments
      .filter((a) => a.status !== 'cancelled')
      .map((a) => ({ date: a.date, startTime: a.startTime, endTime: a.endTime }));
    return generateDaySlotGrid({
      dateIso: selectedDate,
      workingHours: profile.workingHours,
      holidayMode: profile.holidayMode,
      holidayRules: profile.holidayRules,
      holidayEveHours: profile.holidayEveHours,
      specialDates: profile.specialDates,
      durationMinutes: manualService?.durationMinutes || 30,
      bufferMinutes: profile.bufferMinutes || 0,
      occupiedSlots: occupied,
    });
  }, [appointments, selectedDate, profile.workingHours, profile.holidayMode, profile.holidayRules, profile.holidayEveHours, profile.specialDates, profile.bufferMinutes, manualService?.durationMinutes]);

  // Detect live conflicts when provider wants to block time during an existing appointment
  const conflictingBlockAppts = useMemo(() => {
    if (!showBlock || bEnd <= bStart) return [];
    const bs = timeToMinutes(bStart);
    const be = timeToMinutes(bEnd);
    return appointments.filter((a) => {
      if (a.date !== selectedDate || a.status === 'cancelled' || a.status === 'blocked') return false;
      const as = timeToMinutes(a.startTime);
      const ae = timeToMinutes(a.endTime);
      return bs < ae && be > as;
    });
  }, [showBlock, bStart, bEnd, appointments, selectedDate]);

  const handleQuickBlockSubmit = async (e: React.FormEvent, cancelConflicts = false) => {
    e.preventDefault();
    if (bEnd <= bStart) {
      setBError('שעת הסיום חייבת להיות אחרי שעת ההתחלה');
      return;
    }
    setBSaving(true);
    setBError(null);
    try {
      if (cancelConflicts && conflictingBlockAppts.length > 0) {
        for (const conflict of conflictingBlockAppts) {
          await onUpdateStatus(conflict.id, 'cancelled');
        }
      }
      const res = await fetch('/api/booking/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: profile.slug,
          date: selectedDate,
          startTime: bStart,
          endTime: bEnd,
          notes: bNote.trim() || 'זמן חסום / הפסקה',
          isBlock: true,
          source: 'manual',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'שגיאה בחסימת הזמן');
      setShowBlock(false);
      onRefresh();
    } catch (err: any) {
      setBError(err?.message || 'שגיאה');
    } finally {
      setBSaving(false);
    }
  };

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

  const getSourceLabel = (source?: BookingAppointment['source']) => {
    if (source === 'manual') return '✍️ נקבע ידנית ע״י בעל העסק';
    if (source === 'embed') return '🌐 נקבע מהאתר החיצוני';
    return '📲 נקבע ע״י הלקוח';
  };

  const openApptSheet = (appt: BookingAppointment, startInEdit = false) => {
    setActiveTileAppt(appt);
    setIsEditingAppt(startInEdit);
    setIsCancellingAppt(false);
    setCancelReason('');
    setEditDate(appt.date);
    setEditStart(appt.startTime);
    setEditServiceId(appt.serviceId || profile.services?.[0]?.id || '');
    setEditNotes(appt.notes || '');
    setEditReason('');
    setEditSavedNotice(null);
    setPayAmountText(
      typeof appt.paidAmount === 'number' && appt.paidAmount > 0
        ? String(appt.paidAmount)
        : appt.price > 0
        ? String(appt.price)
        : ''
    );
    setPayMethod(appt.paymentMethod || 'bit');
  };

  const handleSavePayment = async (status: AppointmentPaymentStatus, customAmount?: number) => {
    if (!activeTileAppt) return;
    const parsedAmt =
      typeof customAmount === 'number'
        ? customAmount
        : status === 'unpaid'
        ? 0
        : payAmountText.trim() === ''
        ? activeTileAppt.price || 0
        : Math.max(0, parseInt(payAmountText, 10) || 0);

    setPaySaving(true);
    try {
      const res = await fetch('/api/booking/appointments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeTileAppt.id,
          spaceId: profile.spaceId,
          paymentStatus: status,
          paidAmount: parsedAmt,
          paymentMethod: payMethod,
        }),
      });
      if (res.ok) {
        setActiveTileAppt({
          ...activeTileAppt,
          paymentStatus: status,
          paidAmount: parsedAmt,
          paymentMethod: payMethod,
        });
        if (parsedAmt > 0) setPayAmountText(String(parsedAmt));
        onRefresh();
      }
    } finally {
      setPaySaving(false);
    }
  };

  const handleConfirmCancelWithReason = async () => {
    if (!activeTileAppt) return;
    setBusyId(activeTileAppt.id);
    try {
      const res = await fetch('/api/booking/appointments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeTileAppt.id,
          spaceId: profile.spaceId,
          status: 'cancelled',
          ...(cancelReason.trim() ? { cancelReason: cancelReason.trim() } : {}),
        }),
      });
      if (res.ok) {
        const waMsg = `היי ${activeTileAppt.clientName}, לצערי נאלץ ${activeTileAppt.status === 'pending' ? 'לדחות את בקשת התור' : 'לבטל את התור'} ב-${profile.businessName} (${formatHebrewDate(activeTileAppt.date)} בשעה ${activeTileAppt.startTime}).${
          cancelReason.trim() ? `\nסיבה: ${cancelReason.trim()}` : ''
        }`;
        const waUrl = activeTileAppt.clientPhone ? buildWhatsAppUrl(activeTileAppt.clientPhone, waMsg) : '';
        setIsCancellingAppt(false);
        onRefresh();
        if (waUrl && activeTileAppt.status !== 'blocked') {
          setEditSavedNotice({
            waUrl,
            summary: activeTileAppt.status === 'pending' ? '❌ הבקשה נדחתה' : '❌ התור בוטל',
          });
        } else {
          setActiveTileAppt(null);
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveApptEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTileAppt) return;
    const srv = profile.services.find((s) => s.id === editServiceId) || profile.services[0];
    const dur = activeTileAppt.status === 'blocked' ? activeTileAppt.durationMinutes : srv?.durationMinutes || activeTileAppt.durationMinutes;
    const nextEnd = minutesToTime(timeToMinutes(editStart) + dur);

    setEditSaving(true);
    try {
      const res = await fetch('/api/booking/appointments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeTileAppt.id,
          spaceId: profile.spaceId,
          date: editDate,
          startTime: editStart,
          endTime: nextEnd,
          ...(activeTileAppt.status !== 'blocked' && srv
            ? { serviceId: srv.id, serviceName: srv.name, durationMinutes: srv.durationMinutes, price: srv.price }
            : {}),
          notes: editNotes,
          ...(editReason.trim() ? { rescheduleReason: editReason.trim() } : {}),
        }),
      });
      if (res.ok) {
        const waMsg = `היי ${activeTileAppt.clientName}, התור שלך ב-${profile.businessName} עודכן ל-${formatHebrewDate(editDate)} בשעה ${editStart}.${
          editReason.trim() ? `\nסיבה: ${editReason.trim()}` : ''
        }`;
        const waUrl = activeTileAppt.clientPhone ? buildWhatsAppUrl(activeTileAppt.clientPhone, waMsg) : '';
        setIsEditingAppt(false);
        setActiveTileAppt({
          ...activeTileAppt,
          date: editDate,
          startTime: editStart,
          endTime: nextEnd,
          notes: editNotes,
        });
        if (waUrl) {
          setEditSavedNotice({
            waUrl,
            summary: `✅ התור עודכן ל-${formatHebrewDate(editDate)} בשעה ${editStart}`,
          });
        } else {
          setActiveTileAppt(null);
        }
        onRefresh();
      }
    } finally {
      setEditSaving(false);
    }
  };

  const showLiveDelayBar = useMemo(() => {
    if ((profile.liveDelayMinutes || 0) > 0) return true;
    if (selectedDate !== todayIso) return false;
    const todaySchedule = resolveDaySchedule({
      dateIso: todayIso,
      workingHours: profile.workingHours,
      holidayMode: profile.holidayMode,
      holidayRules: profile.holidayRules,
      holidayEveHours: profile.holidayEveHours,
      specialDates: profile.specialDates,
    });
    if (!todaySchedule.enabled) return false;
    const hasTodayClientAppt = appointments.some(
      (a) => a.date === todayIso && a.status !== 'cancelled' && a.status !== 'blocked' && a.status !== 'completed'
    );
    return hasTodayClientAppt;
  }, [
    profile.liveDelayMinutes,
    selectedDate,
    todayIso,
    profile.workingHours,
    profile.holidayMode,
    profile.holidayRules,
    profile.holidayEveHours,
    profile.specialDates,
    appointments,
  ]);

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Live Delay Bar — ONLY shown when TODAY is a working day with active client appointments (or active delay) */}
      {showLiveDelayBar && (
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
              ⏱️ סטטוס זמנים חי להיום
            </span>
            {profile.liveDelayMinutes > 0 && (
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#b45309' }}>
                עיכוב פעיל עכשיו: +{profile.liveDelayMinutes} דק׳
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
      )}

      {/* View Switcher (Tiles / Month / List / Upcoming) + Quick Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
        <div
          style={{
            display: 'inline-flex',
            background: '#e2e8f0',
            padding: '3px',
            borderRadius: '12px',
          }}
        >
          {[
            { id: 'tiles' as const, label: 'קוביות' },
            { id: 'month' as const, label: 'חודשי' },
            { id: 'list' as const, label: 'רשימה' },
            { id: 'upcoming' as const, label: `קרובים (${appointments.filter((a) => a.date >= todayIso && a.status !== 'cancelled' && a.status !== 'blocked').length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewMode(tab.id)}
              style={{
                padding: '0.38rem 0.58rem',
                borderRadius: '9px',
                border: 'none',
                background: viewMode === tab.id ? '#ffffff' : 'transparent',
                color: '#0f172a',
                fontWeight: 700,
                fontSize: '0.76rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '0.4rem' }}>
          <button
            type="button"
            onClick={() => {
              setShowBlock((v) => !v);
              setShowManual(false);
            }}
            style={{
              padding: '0.48rem 0.72rem',
              borderRadius: '11px',
              border: '1px solid #fcd34d',
              background: showBlock ? '#d97706' : '#fffbeb',
              color: showBlock ? '#ffffff' : '#92400e',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {showBlock ? 'סגור' : '🚫 חסום זמן'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowManual((v) => !v);
              setShowBlock(false);
            }}
            style={{
              padding: '0.48rem 0.78rem',
              borderRadius: '11px',
              border: 'none',
              background: '#0f172a',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {showManual ? 'סגור' : '+ תור ידני'}
          </button>
        </div>
      </div>

      {/* Apple iOS Bottom Sheet Modal: Quick 2-Tap Block Time ("יצאתי להפסקה / סידורים") */}
      {showBlock && (
        <div
          onClick={() => setShowBlock(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.48)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '0.6rem',
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleQuickBlockSubmit}
            style={{
              width: '100%',
              maxWidth: '480px',
              background: '#ffffff',
              borderRadius: '24px',
              padding: '0.9rem 1.1rem 1.15rem',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.28)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            <div style={{ width: '38px', height: '4px', borderRadius: '999px', background: '#cbd5e1', margin: '0 auto 0.1rem' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#92400e' }}>
                🚫 חסימת זמן מהירה • {formatHebrewDate(selectedDate)}
              </div>
              <button
                type="button"
                onClick={() => setShowBlock(false)}
                aria-label="סגור"
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  border: 'none',
                  background: '#f1f5f9',
                  color: '#475569',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '0.4rem' }}>
              <select
                value={bStart}
                onChange={(e) => setBStart(e.target.value)}
                style={{ padding: '0.55rem', borderRadius: '11px', border: '1px solid #fcd34d', background: '#fffbeb', fontWeight: 700, textAlign: 'center' }}
              >
                {TIME_PICKER_OPTIONS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#92400e' }}>עד</span>
              <select
                value={bEnd}
                onChange={(e) => setBEnd(e.target.value)}
                style={{ padding: '0.55rem', borderRadius: '11px', border: '1px solid #fcd34d', background: '#fffbeb', fontWeight: 700, textAlign: 'center' }}
              >
                {TIME_PICKER_OPTIONS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <input
              type="text"
              value={bNote}
              onChange={(e) => setBNote(e.target.value)}
              placeholder="סיבה (ארוחת צהריים / סידורים / רופא...)"
              style={{ width: '100%', boxSizing: 'border-box', padding: '0.68rem 0.8rem', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.88rem' }}
            />
            {conflictingBlockAppts.length > 0 && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fca5a5',
                  borderRadius: '13px',
                  padding: '0.7rem 0.8rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                }}
              >
                <div style={{ fontWeight: 800, fontSize: '0.8rem', color: '#991b1b' }}>
                  ⚠️ יש פגישה חופפת בזמן שבחרת:
                </div>
                {conflictingBlockAppts.map((c) => {
                  const waUrl = buildWhatsAppUrl(
                    c.clientPhone,
                    `היי ${c.clientName}, עקב אילוץ בלתי צפוי נאלץ להזיז את התור שלנו ב-${formatHebrewDate(c.date)} בשעה ${c.startTime}. מתי נוח לך לתאם מועד חלופי?`
                  );
                  return (
                    <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem' }}>
                      <span style={{ fontWeight: 700, color: '#7f1d1d' }}>
                        📅 {c.clientName} ({c.startTime}–{c.endTime})
                      </span>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            padding: '0.3rem 0.55rem',
                            borderRadius: '8px',
                            background: '#16a34a',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: '0.72rem',
                            textDecoration: 'none',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          💬 הודע בוואטסאפ
                        </a>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  disabled={bSaving}
                  onClick={(e) => handleQuickBlockSubmit(e, true)}
                  style={{
                    width: '100%',
                    padding: '0.58rem',
                    borderRadius: '10px',
                    border: 'none',
                    background: '#dc2626',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  {bSaving ? 'מעדכן...' : '🚫 בטל פגישה חופפת וחסום את הזמן'}
                </button>
              </div>
            )}

            {bError && <div style={{ color: '#dc2626', fontSize: '0.8rem', fontWeight: 700 }}>{bError}</div>}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="submit"
                disabled={bSaving}
                style={{
                  flex: 1.5,
                  padding: '0.78rem',
                  borderRadius: '13px',
                  border: 'none',
                  background: '#d97706',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.92rem',
                  cursor: 'pointer',
                }}
              >
                {bSaving ? 'חוסם...' : '🚫 חסום שעות אלו'}
              </button>
              <button
                type="button"
                onClick={() => setShowBlock(false)}
                style={{
                  flex: 1,
                  padding: '0.78rem',
                  borderRadius: '13px',
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#334155',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                }}
              >
                ביטול
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Horizontal Day Selector (hidden in `חודשי` and `קרובים` modes so Month Grid fits cleanly above bottom bar!) */}
      {!showAllUpcoming && viewMode !== 'month' && (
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

      {/* Apple iOS Bottom Sheet Modal: Manual Quick Booking (never pushes tiles away; instant ✕ / ביטול / backdrop dismiss!) */}
      {showManual && (
        <div
          onClick={() => setShowManual(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.48)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '0.6rem',
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleManualSubmit}
            style={{
              width: '100%',
              maxWidth: '480px',
              maxHeight: '88dvh',
              overflowY: 'auto',
              background: '#ffffff',
              borderRadius: '24px',
              padding: '0.9rem 1.1rem 1.15rem',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.28)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            <div style={{ width: '38px', height: '4px', borderRadius: '999px', background: '#cbd5e1', margin: '0 auto 0.1rem' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 800, fontSize: '0.98rem', color: '#0f172a' }}>
                📅 תור ידני • {formatHebrewDate(selectedDate)}{mTime ? ` • ${mTime}` : ''}
              </div>
              <button
                type="button"
                onClick={() => setShowManual(false)}
                aria-label="סגור"
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  border: 'none',
                  background: '#f1f5f9',
                  color: '#475569',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>

            <select
              value={manualService?.id || ''}
              onChange={(e) => setMServiceId(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', padding: '0.68rem', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.88rem', background: '#f8fafc' }}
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
              style={{ width: '100%', boxSizing: 'border-box', padding: '0.68rem', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.88rem', background: '#f8fafc' }}
            >
              <option value="">בחר שעה פנויה...</option>
              {manualSlots.map((slot) => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>

            {/* 1-Tap Quick Pick from existing CRM Clients */}
            {clients.length > 0 && (
              <div style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto', paddingBottom: '0.15rem' }}>
                {clients.slice(0, 10).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setMName(c.name);
                      setMPhone(c.phone);
                    }}
                    style={{
                      flexShrink: 0,
                      padding: '0.34rem 0.65rem',
                      borderRadius: '999px',
                      border: mPhone === c.phone ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                      background: mPhone === c.phone ? '#eff6ff' : '#f8fafc',
                      color: '#0f172a',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    👤 {c.name}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <input
                type="text"
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                placeholder="שם הלקוח *"
                style={{ width: '100%', boxSizing: 'border-box', padding: '0.68rem 0.85rem', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
              />
              <input
                type="tel"
                value={mPhone}
                onChange={(e) => setMPhone(e.target.value)}
                placeholder="טלפון * (למשל 050-1234567)"
                dir="ltr"
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '0.68rem 0.85rem',
                  borderRadius: '12px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.88rem',
                  textAlign: 'right',
                }}
              />
            </div>

            {mError && <div style={{ color: '#dc2626', fontSize: '0.8rem', fontWeight: 700 }}>{mError}</div>}

            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.15rem' }}>
              <button
                type="submit"
                disabled={mSaving}
                style={{
                  flex: 1.5,
                  padding: '0.78rem',
                  borderRadius: '13px',
                  border: 'none',
                  background: '#2563eb',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.94rem',
                  cursor: 'pointer',
                }}
              >
                {mSaving ? 'שומר...' : '✅ שמור תור'}
              </button>
              <button
                type="button"
                onClick={() => setShowManual(false)}
                style={{
                  flex: 1,
                  padding: '0.78rem',
                  borderRadius: '13px',
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#334155',
                  fontWeight: 700,
                  fontSize: '0.92rem',
                  cursor: 'pointer',
                }}
              >
                ביטול
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Monthly Calendar View (`חודשי`) */}
      {viewMode === 'month' && !loading && (
        <BookingMonthGrid
          selectedDate={selectedDate}
          appointments={appointments}
          onSelectDate={(iso) => {
            setSelectedDate(iso);
            setViewMode('tiles');
          }}
        />
      )}

      {/* Apple iOS Bottom Sheet for Tapped Booked/Blocked Tile (stays on `קוביות שעות`!) */}
      {activeTileAppt && (
        <div
          onClick={() => setActiveTileAppt(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.48)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '0.6rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '480px',
              background: '#ffffff',
              borderRadius: '24px',
              padding: '0.9rem 1.1rem 1.15rem',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.28)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
            }}
          >
            <div style={{ width: '38px', height: '4px', borderRadius: '999px', background: '#cbd5e1', margin: '0 auto 0.1rem' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a' }}>
                {activeTileAppt.status === 'blocked'
                  ? `🚫 ${activeTileAppt.serviceName || 'זמן חסום'}`
                  : `📅 ${activeTileAppt.clientName}`}
              </div>
              <button
                type="button"
                onClick={() => setActiveTileAppt(null)}
                aria-label="סגור"
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  border: 'none',
                  background: '#f1f5f9',
                  color: '#475569',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
            <div style={{ fontSize: '0.86rem', color: '#475569', background: '#f8fafc', padding: '0.65rem 0.8rem', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
              <div>🕒 {activeTileAppt.startTime}–{activeTileAppt.endTime} • {formatHebrewDate(activeTileAppt.date)}</div>
              {activeTileAppt.status !== 'blocked' && (
                <div>
                  {activeTileAppt.serviceName} ({activeTileAppt.durationMinutes} דק׳)
                  {activeTileAppt.price > 0 ? ` • ₪${activeTileAppt.price}` : ''}
                </div>
              )}
              {activeTileAppt.clientPhone && <div>📱 {activeTileAppt.clientPhone}</div>}
              <div style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 700 }}>
                {getSourceLabel(activeTileAppt.source)}
              </div>
              {activeTileAppt.notes && <div style={{ fontSize: '0.8rem', color: '#334155' }}>📝 {activeTileAppt.notes}</div>}
            </div>

            {/* Post-Edit WhatsApp Update Prompt */}
            {editSavedNotice && (
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '12px', padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ fontWeight: 800, fontSize: '0.84rem', color: '#15803d' }}>{editSavedNotice.summary}</div>
                <a
                  href={editSavedNotice.waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    textAlign: 'center',
                    padding: '0.6rem',
                    borderRadius: '10px',
                    background: '#16a34a',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.84rem',
                    textDecoration: 'none',
                  }}
                >
                  💬 שלח עדכון ללקוח בוואטסאפ
                </a>
              </div>
            )}

            {/* Payment Tracking Section (for real client appointments — supports exact custom amount!) */}
            {activeTileAppt.status !== 'blocked' && !isEditingAppt && !isCancellingAppt && (
              <div
                style={{
                  background: activeTileAppt.paymentStatus === 'paid' ? '#f0fdf4' : '#f8fafc',
                  border: activeTileAppt.paymentStatus === 'paid' ? '1px solid #bbf7d0' : '1px solid #e2e8f0',
                  borderRadius: '14px',
                  padding: '0.7rem 0.8rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 800, fontSize: '0.84rem', color: '#0f172a' }}>💳 תשלום לפגישה</span>
                  <span
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      color:
                        activeTileAppt.paymentStatus === 'paid'
                          ? '#15803d'
                          : activeTileAppt.paymentStatus === 'partial'
                          ? '#b45309'
                          : '#64748b',
                    }}
                  >
                    {activeTileAppt.paymentStatus === 'paid'
                      ? `✅ שולם ₪${activeTileAppt.paidAmount ?? activeTileAppt.price}`
                      : activeTileAppt.paymentStatus === 'partial'
                      ? `⏳ שולם חלקית ₪${activeTileAppt.paidAmount || 0}`
                      : 'טרם שולם'}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={payAmountText}
                    onChange={(e) => setPayAmountText(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="סכום ששולם ₪"
                    style={{
                      width: '105px',
                      padding: '0.42rem 0.6rem',
                      borderRadius: '9px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      fontSize: '0.84rem',
                      fontWeight: 700,
                    }}
                  />
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as AppointmentPaymentMethod)}
                    style={{
                      flex: 1,
                      padding: '0.42rem 0.5rem',
                      borderRadius: '9px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                    }}
                  >
                    <option value="bit">ביט</option>
                    <option value="paybox">פייבוקס</option>
                    <option value="cash">מזומן</option>
                    <option value="transfer">העברה</option>
                    <option value="card">אשראי</option>
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.35rem' }}>
                  <button
                    type="button"
                    disabled={paySaving}
                    onClick={() => handleSavePayment('paid')}
                    style={{
                      padding: '0.45rem 0.25rem',
                      borderRadius: '9px',
                      border: activeTileAppt.paymentStatus === 'paid' ? '1.5px solid #16a34a' : '1px solid #bbf7d0',
                      background: activeTileAppt.paymentStatus === 'paid' ? '#16a34a' : '#ffffff',
                      color: activeTileAppt.paymentStatus === 'paid' ? '#ffffff' : '#15803d',
                      fontWeight: 800,
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                    }}
                  >
                    ✅ שולם
                  </button>
                  <button
                    type="button"
                    disabled={paySaving}
                    onClick={() => handleSavePayment('partial')}
                    style={{
                      padding: '0.45rem 0.25rem',
                      borderRadius: '9px',
                      border: activeTileAppt.paymentStatus === 'partial' ? '1.5px solid #d97706' : '1px solid #fde68a',
                      background: activeTileAppt.paymentStatus === 'partial' ? '#d97706' : '#ffffff',
                      color: activeTileAppt.paymentStatus === 'partial' ? '#ffffff' : '#b45309',
                      fontWeight: 800,
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                    }}
                  >
                    חלקי
                  </button>
                  <button
                    type="button"
                    disabled={paySaving}
                    onClick={() => handleSavePayment('unpaid', 0)}
                    style={{
                      padding: '0.45rem 0.25rem',
                      borderRadius: '9px',
                      border: !activeTileAppt.paymentStatus || activeTileAppt.paymentStatus === 'unpaid' ? '1.5px solid #475569' : '1px solid #cbd5e1',
                      background: !activeTileAppt.paymentStatus || activeTileAppt.paymentStatus === 'unpaid' ? '#475569' : '#ffffff',
                      color: !activeTileAppt.paymentStatus || activeTileAppt.paymentStatus === 'unpaid' ? '#ffffff' : '#475569',
                      fontWeight: 800,
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                    }}
                  >
                    טרם שולם
                  </button>
                </div>
              </div>
            )}

            {/* Inline Edit / Reschedule Form (ONLY Edit — separate from Reject/Cancel!) */}
            {isEditingAppt ? (
              <form onSubmit={handleSaveApptEdit} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                  <div>
                    <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>תאריך</div>
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem', borderRadius: '10px', border: '1px solid #cbd5e1' }}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>שעה</div>
                    <select
                      value={editStart}
                      onChange={(e) => setEditStart(e.target.value)}
                      style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700 }}
                    >
                      {TIME_PICKER_OPTIONS.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>
                {activeTileAppt.status !== 'blocked' && (
                  <select
                    value={editServiceId}
                    onChange={(e) => setEditServiceId(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff' }}
                  >
                    {profile.services.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.durationMinutes} דק׳ • ₪{s.price})</option>
                    ))}
                  </select>
                )}
                {(editDate !== activeTileAppt.date || editStart !== activeTileAppt.startTime) && (
                  <input
                    type="text"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    placeholder="הסבר ללקוח על שינוי המועד (אופציונלי)"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '0.6rem 0.75rem', borderRadius: '10px', border: '1px solid #93c5fd', background: '#eff6ff', fontSize: '0.84rem' }}
                  />
                )}
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="הערה פנימית לתור..."
                  style={{ width: '100%', boxSizing: 'border-box', padding: '0.6rem 0.75rem', borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '0.84rem' }}
                />
                <div style={{ display: 'flex', gap: '0.45rem' }}>
                  <button
                    type="submit"
                    disabled={editSaving}
                    style={{ flex: 1.5, padding: '0.7rem', borderRadius: '11px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 800, cursor: 'pointer' }}
                  >
                    {editSaving ? 'שומר...' : '💾 שמור עריכה'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingAppt(false)}
                    style={{ flex: 1, padding: '0.7rem', borderRadius: '11px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', fontWeight: 700, cursor: 'pointer' }}
                  >
                    חזור
                  </button>
                </div>
              </form>
            ) : isCancellingAppt ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', background: '#fef2f2', padding: '0.75rem', borderRadius: '13px', border: '1px solid #fecaca' }}>
                <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#991b1b' }}>
                  {activeTileAppt.status === 'pending' ? '❌ דחיית בקשת תור' : '❌ ביטול תור'}
                </div>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="סיבת הביטול / הדחייה להודעה ללקוח (אופציונלי)"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '0.6rem 0.75rem', borderRadius: '10px', border: '1px solid #fca5a5', background: '#ffffff', fontSize: '0.84rem' }}
                />
                <div style={{ display: 'flex', gap: '0.45rem' }}>
                  <button
                    type="button"
                    disabled={busyId === activeTileAppt.id}
                    onClick={handleConfirmCancelWithReason}
                    style={{ flex: 1.5, padding: '0.68rem', borderRadius: '11px', border: 'none', background: '#dc2626', color: '#fff', fontWeight: 800, cursor: 'pointer' }}
                  >
                    {activeTileAppt.status === 'pending' ? 'אשר דחיית בקשה' : 'אשר ביטול תור'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCancellingAppt(false)}
                    style={{ flex: 1, padding: '0.68rem', borderRadius: '11px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#334155', fontWeight: 700, cursor: 'pointer' }}
                  >
                    חזור
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setIsEditingAppt(true)}
                  style={{ flex: 1, minWidth: '110px', padding: '0.7rem', borderRadius: '12px', border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8', fontWeight: 800, cursor: 'pointer' }}
                >
                  ✏️ ערוך פגישה
                </button>
                {activeTileAppt.status === 'pending' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await handleStatusClick(activeTileAppt.id, 'confirmed');
                      setActiveTileAppt(null);
                    }}
                    style={{ flex: 1, padding: '0.7rem', borderRadius: '12px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 800, cursor: 'pointer' }}
                  >
                    ✅ אשר תור
                  </button>
                )}
                {activeTileAppt.status === 'confirmed' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await handleStatusClick(activeTileAppt.id, 'completed');
                      setActiveTileAppt(null);
                    }}
                    style={{ flex: 1, padding: '0.7rem', borderRadius: '12px', border: '1px solid #bbf7d0', background: '#f0fdf4', color: '#15803d', fontWeight: 800, cursor: 'pointer' }}
                  >
                    ✓ סמן כבוצע
                  </button>
                )}
                {activeTileAppt.status !== 'blocked' && activeTileAppt.clientPhone && (
                  <a
                    href={buildWhatsAppUrl(
                      activeTileAppt.clientPhone,
                      `היי ${activeTileAppt.clientName}, לגבי התור שלך ב-${profile.businessName} (${formatHebrewDate(activeTileAppt.date)} בשעה ${activeTileAppt.startTime}): `
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ flex: 1, textAlign: 'center', padding: '0.7rem', borderRadius: '12px', background: '#dcfce7', color: '#15803d', fontWeight: 800, textDecoration: 'none' }}
                  >
                    💬 וואטסאפ
                  </a>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    if (activeTileAppt.status === 'blocked') {
                      await handleStatusClick(activeTileAppt.id, 'cancelled');
                      setActiveTileAppt(null);
                    } else {
                      setIsCancellingAppt(true);
                    }
                  }}
                  style={{ flex: 1, padding: '0.7rem', borderRadius: '12px', border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontWeight: 800, cursor: 'pointer' }}
                >
                  {activeTileAppt.status === 'blocked'
                    ? 'שחרר זמן'
                    : activeTileAppt.status === 'pending'
                    ? '❌ דחה בקשה'
                    : 'בטל תור'}
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setActiveTileAppt(null)}
              style={{ width: '100%', padding: '0.68rem', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', fontWeight: 700, cursor: 'pointer' }}
            >
              חזרה ללוח הקוביות
            </button>
          </div>
        </div>
      )}

      {/* Visual Hourly Tile Grid for Provider (`קוביות שעות` mode) */}
      {viewMode === 'tiles' && !loading && (
        <div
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.3rem' }}>
            <span style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>
              לוח שעות • {formatHebrewDate(selectedDate)}
            </span>
            <div style={{ display: 'flex', gap: '0.5rem', fontSize: '0.7rem', fontWeight: 700 }}>
              <span style={{ color: '#166534' }}>🟢 פנוי</span>
              <span style={{ color: '#1d4ed8' }}>🔵 פגישה</span>
              <span style={{ color: '#b45309' }}>🟠 הפסקה/חסום</span>
            </div>
          </div>
          {ownerDayTiles.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b', fontSize: '0.84rem' }}>
              העסק סגור או שאין שעות עבודה נותרות ב-{formatHebrewDate(selectedDate)}.
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '0.45rem',
              }}
            >
              {ownerDayTiles.map((tile) => {
                const isOccupied = tile.status === 'occupied';
                const isBreak = tile.status === 'break';
                const matchingAppt = isOccupied
                  ? visibleAppointments.find((a) => a.startTime < tile.endTime && a.endTime > tile.time)
                  : null;
                const isBlockedSlot = matchingAppt?.status === 'blocked';
                const isClientAppt = isOccupied && !isBlockedSlot;

                return (
                  <button
                    key={tile.time}
                    type="button"
                    disabled={isBreak}
                    onClick={() => {
                      if (tile.status === 'available') {
                        setMTime(tile.time);
                        setShowManual(true);
                        setShowBlock(false);
                      } else if (matchingAppt) {
                        openApptSheet(matchingAppt, false);
                      }
                    }}
                    style={{
                      padding: '0.55rem 0.3rem',
                      borderRadius: '13px',
                      border: isClientAppt
                        ? '1.5px solid #93c5fd'
                        : isBlockedSlot || isBreak
                        ? '1.5px dashed #fcd34d'
                        : '1px solid #bbf7d0',
                      background: isClientAppt
                        ? '#eff6ff'
                        : isBlockedSlot || isBreak
                        ? '#fffbeb'
                        : '#f0fdf4',
                      color: isClientAppt
                        ? '#1d4ed8'
                        : isBlockedSlot || isBreak
                        ? '#b45309'
                        : '#166534',
                      cursor: isBreak ? 'default' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '0.14rem',
                    }}
                  >
                    <span style={{ fontWeight: 800, fontSize: '0.8rem', direction: 'ltr' }}>
                      {tile.time}–{tile.endTime}
                    </span>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        padding: '0 3px',
                      }}
                    >
                      {isClientAppt
                        ? `📅 ${matchingAppt?.clientName || 'פגישה'}`
                        : isBlockedSlot
                        ? `🚫 ${matchingAppt?.serviceName || 'חסום'}`
                        : isBreak
                        ? '☕ הפסקה'
                        : 'פנוי'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Appointments List — ONLY rendered in `רשימה` or `קרובים` modes (NEVER duplicated below Tiles/Month!) */}
      {(viewMode === 'list' || viewMode === 'upcoming') && (loading ? (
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
            if (appt.status === 'blocked') {
              return (
                <div
                  key={appt.id}
                  style={{
                    background: '#fffbeb',
                    borderRadius: '15px',
                    padding: '0.78rem 0.95rem',
                    border: '1px solid #fcd34d',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#92400e' }}>
                      🚫 {appt.startTime}–{appt.endTime} • {appt.serviceName || 'זמן חסום'}
                    </div>
                    {showAllUpcoming && (
                      <div style={{ fontSize: '0.76rem', color: '#b45309' }}>{formatHebrewDate(appt.date)}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busyId === appt.id}
                    onClick={() => handleStatusClick(appt.id, 'cancelled')}
                    style={{
                      padding: '0.38rem 0.7rem',
                      borderRadius: '9px',
                      border: '1px solid #fcd34d',
                      background: '#ffffff',
                      color: '#92400e',
                      fontWeight: 700,
                      fontSize: '0.76rem',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    שחרר זמן
                  </button>
                </div>
              );
            }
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
                      {appt.paymentStatus === 'paid' && (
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
                          💳 שולם ₪{appt.paidAmount ?? appt.price}
                        </span>
                      )}
                      {appt.paymentStatus === 'partial' && (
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
                          💳 חלקי ₪{appt.paidAmount || 0}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '0.25rem' }}>
                      {showAllUpcoming ? `${formatHebrewDate(appt.date)} • ` : ''}
                      {appt.serviceName} ({appt.durationMinutes} דק׳)
                      {appt.price > 0 ? ` • ₪${appt.price}` : ''}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700, marginTop: '0.18rem' }}>
                      {getSourceLabel(appt.source)}
                    </div>
                    {appt.notes && (
                      <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '0.25rem' }}>📝 {appt.notes}</div>
                    )}
                  </div>
                </div>

                {/* 1-Tap Actions */}
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => openApptSheet(appt, false)}
                    style={{
                      padding: '0.4rem 0.72rem',
                      borderRadius: '10px',
                      border: '1px solid #bfdbfe',
                      background: '#eff6ff',
                      color: '#1d4ed8',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    ✏️ עריכה ותשלום
                  </button>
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
      ))}
    </div>
  );
}
