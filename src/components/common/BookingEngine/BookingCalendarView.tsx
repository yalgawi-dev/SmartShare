'use client';

import React, { useMemo, useState } from 'react';
import {
  resolveClientServicePrice,
  type AppointmentPaymentMethod,
  type AppointmentPaymentStatus,
  type AppointmentStatus,
  type BookingAppointment,
  type BookingBusinessProfile,
  type BookingWaitlistEntry,
  type CrmClient,
} from '@/types/booking';
import {
  buildCustomerDaySchedule,
  buildDayTimeline,
  buildWhatsAppUrl,
  checkDeadGapWarning,
  formatHebrewDate,
  getNextDays,
  minutesToTime,
  normalizePhone,
  resolveDaySchedule,
  TIME_PICKER_OPTIONS,
  timeToMinutes,
  toLocalIsoDate,
  validateIsraeliPhone,
} from '@/utils/bookingSlots';
import BookingMonthGrid from './BookingMonthGrid';
import BookingDayTimeline from './BookingDayTimeline';
import BookingWeekView from './BookingWeekView';
import BookingDayOptimizerModal from './BookingDayOptimizerModal';
import { buildDayOptimizationPlan } from '@/utils/bookingDayOptimizer';

interface BookingCalendarViewProps {
  profile: BookingBusinessProfile;
  appointments: BookingAppointment[];
  clients?: CrmClient[];
  waitlist?: BookingWaitlistEntry[];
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
  waitlist = [],
  loading,
  onUpdateStatus,
  onUpdateDelay,
  onRefresh,
}: BookingCalendarViewProps) {
  const [showWaitlistDrawer, setShowWaitlistDrawer] = useState(false);
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const days = useMemo(() => getNextDays(14), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('day');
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
  const [showDayOptimizer, setShowDayOptimizer] = useState(false);
  const [selectedStaffFilter, setSelectedStaffFilter] = useState<string>('all');

  const activeStaffMembers = useMemo(
    () => (profile.staffMembers || []).filter((m) => m && m.active),
    [profile.staffMembers]
  );

  const visibleAppointments = useMemo(() => {
    if (selectedStaffFilter === 'all') return appointments;
    return appointments.filter((a) => a.status === 'blocked' || a.staffId === selectedStaffFilter);
  }, [appointments, selectedStaffFilter]);

  const selectedDayOptPreview = useMemo(() => {
    const dayAppts = visibleAppointments.filter((a) => a.date === selectedDate);
    return buildDayOptimizationPlan({
      dateIso: selectedDate,
      profile,
      dayAppointments: dayAppts,
      strategy: 'pack_start',
    });
  }, [visibleAppointments, selectedDate, profile]);

  // Manual quick booking form
  const [showManual, setShowManual] = useState(false);
  const [mServiceId, setMServiceId] = useState(profile.services?.[0]?.id || '');
  const [mTime, setMTime] = useState('');
  const [mName, setMName] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mSaving, setMSaving] = useState(false);
  const [mError, setMError] = useState<string | null>(null);

  // Quick 2-tap Time Block ("יצאתי להפסקה / סידורים" — supports any future date!)
  const [showBlock, setShowBlock] = useState(false);
  const [bDate, setBDate] = useState(todayIso);
  const [bStart, setBStart] = useState('13:00');
  const [bEnd, setBEnd] = useState('14:00');
  const [bNote, setBNote] = useState('הפסקה / סידורים');
  const [bSaving, setBSaving] = useState(false);
  const [bError, setBError] = useState<string | null>(null);

  const countByDate = useMemo(() => {
    const map: Record<string, number> = {};
    appointments.forEach((a) => {
      if (a.status !== 'cancelled' && a.status !== 'blocked') {
        map[a.date] = (map[a.date] || 0) + 1;
      }
    });
    return map;
  }, [appointments]);

  const minServiceDuration = useMemo(() => {
    const active = (profile.services || []).filter((s) => s.active !== false);
    if (active.length === 0) return 30;
    return Math.min(...active.map((s) => Math.max(15, Number(s.durationMinutes) || 30)));
  }, [profile.services]);

  const manualService = useMemo(
    () => profile.services.find((s) => s.id === mServiceId) || profile.services[0],
    [profile.services, mServiceId]
  );

  // Resolve personal client price if the selected/typed phone matches a CRM client
  const matchedManualClient = useMemo(() => {
    const norm = normalizePhone(mPhone);
    if (!norm || norm.length < 9) return undefined;
    return clients.find((c) => normalizePhone(c.phone) === norm);
  }, [clients, mPhone]);

  const manualResolvedPrice = useMemo(() => {
    if (!manualService) return { price: 0, isCustom: false };
    return resolveClientServicePrice(manualService, matchedManualClient?.customPrices);
  }, [manualService, matchedManualClient]);

  // Unified Apple Smart Time Buttons for manual booking (same smart engine as customer view!)
  const manualSmartSlots = useMemo(() => {
    if (!manualService) return [];
    const occupied = appointments
      .filter((a) => a.status !== 'cancelled')
      .map((a) => ({
        date: a.date,
        startTime: a.startTime,
        endTime: a.endTime,
        kind: (a.status === 'blocked' ? 'blocked' : 'appointment') as 'appointment' | 'blocked',
      }));
    return buildCustomerDaySchedule({
      dateIso: selectedDate,
      workingHours: profile.workingHours,
      holidayMode: profile.holidayMode,
      holidayRules: profile.holidayRules,
      holidayEveHours: profile.holidayEveHours,
      specialDates: profile.specialDates,
      durationMinutes: manualService.durationMinutes,
      bufferMinutes: profile.bufferMinutes || 0,
      occupiedSlots: occupied,
      gapPolicy: profile.gapPolicy || 'smart_gap_free',
      minServiceDuration,
    }).availableStarts;
  }, [manualService, appointments, selectedDate, profile.workingHours, profile.holidayMode, profile.holidayRules, profile.holidayEveHours, profile.specialDates, profile.bufferMinutes, profile.gapPolicy, minServiceDuration]);

  // All non-overlapping flexible times in case owner wants to override manually
  const manualOverrideSlots = useMemo(() => {
    if (!manualService) return [];
    const occupied = appointments
      .filter((a) => a.status !== 'cancelled')
      .map((a) => ({ date: a.date, startTime: a.startTime, endTime: a.endTime }));
    return buildCustomerDaySchedule({
      dateIso: selectedDate,
      workingHours: profile.workingHours,
      holidayMode: profile.holidayMode,
      holidayRules: profile.holidayRules,
      holidayEveHours: profile.holidayEveHours,
      specialDates: profile.specialDates,
      durationMinutes: manualService.durationMinutes,
      bufferMinutes: profile.bufferMinutes || 0,
      occupiedSlots: occupied,
      gapPolicy: 'flexible',
      minServiceDuration,
    }).availableStarts.map((s) => s.startTime);
  }, [manualService, appointments, selectedDate, profile.workingHours, profile.holidayMode, profile.holidayRules, profile.holidayEveHours, profile.specialDates, profile.bufferMinutes, minServiceDuration]);

  const manualDeadGapWarning = useMemo(() => {
    if (!showManual || !manualService || !mTime) return { createsDeadGap: false, deadGapMinutes: 0 };
    const occupied = appointments
      .filter((a) => a.status !== 'cancelled')
      .map((a) => ({ date: a.date, startTime: a.startTime, endTime: a.endTime }));
    return checkDeadGapWarning({
      dateIso: selectedDate,
      startTime: mTime,
      durationMinutes: manualService.durationMinutes,
      minServiceDuration,
      bufferMinutes: profile.bufferMinutes || 0,
      workingHours: profile.workingHours,
      holidayMode: profile.holidayMode,
      holidayRules: profile.holidayRules,
      holidayEveHours: profile.holidayEveHours,
      specialDates: profile.specialDates,
      occupiedSlots: occupied,
    });
  }, [showManual, manualService, mTime, appointments, selectedDate, minServiceDuration, profile.bufferMinutes, profile.workingHours, profile.holidayMode, profile.holidayRules, profile.holidayEveHours, profile.specialDates]);

  const dayTimeline = useMemo(
    () =>
      buildDayTimeline({
        dateIso: selectedDate,
        workingHours: profile.workingHours,
        holidayMode: profile.holidayMode,
        holidayRules: profile.holidayRules,
        holidayEveHours: profile.holidayEveHours,
        specialDates: profile.specialDates,
        minServiceDuration,
        appointments,
      }),
    [
      selectedDate,
      profile.workingHours,
      profile.holidayMode,
      profile.holidayRules,
      profile.holidayEveHours,
      profile.specialDates,
      minServiceDuration,
      appointments,
    ]
  );

  const appointmentsById = useMemo(() => {
    const map: Record<string, BookingAppointment> = {};
    appointments.forEach((a) => {
      map[a.id] = a;
    });
    return map;
  }, [appointments]);

  // Detect live conflicts when provider wants to block time during an existing appointment
  const conflictingBlockAppts = useMemo(() => {
    if (!showBlock || bEnd <= bStart) return [];
    const bs = timeToMinutes(bStart);
    const be = timeToMinutes(bEnd);
    return appointments.filter((a) => {
      if (a.date !== bDate || a.status === 'cancelled' || a.status === 'blocked') return false;
      const as = timeToMinutes(a.startTime);
      const ae = timeToMinutes(a.endTime);
      return bs < ae && be > as;
    });
  }, [showBlock, bDate, bStart, bEnd, appointments]);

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
          date: bDate,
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
      setSelectedDate(bDate);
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
    const phoneCheck = validateIsraeliPhone(mPhone);
    if (!phoneCheck.valid) {
      setMError(phoneCheck.error || 'מספר טלפון אינו תקין');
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

      {/* Active Waitlist Banner — ONLY shown when ≥1 customer is waiting for an opening */}
      {waitlist.length > 0 && (
        <div
          style={{
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: '15px',
            padding: '0.65rem 0.85rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
          }}
        >
          <button
            type="button"
            onClick={() => setShowWaitlistDrawer((v) => !v)}
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              padding: 0,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              cursor: 'pointer',
              color: '#1e40af',
              fontWeight: 800,
              fontSize: '0.84rem',
            }}
          >
            <span>🔔 רשימת המתנה לתור שהתפנה ({waitlist.length})</span>
            <span>{showWaitlistDrawer ? '▲' : '▼'}</span>
          </button>

          {showWaitlistDrawer && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {waitlist.map((w) => {
                const winLabel =
                  w.preferredWindow === 'morning'
                    ? 'בוקר'
                    : w.preferredWindow === 'noon'
                    ? 'צהריים'
                    : w.preferredWindow === 'evening'
                    ? 'ערב'
                    : 'כל שעה';
                const offerUrl = buildWhatsAppUrl(
                  w.clientPhone,
                  `היי ${w.clientName}! התפנה אצלי תור ל-${w.serviceName} ב-${formatHebrewDate(w.preferredDate)} ב-${profile.businessName}. רוצה שאשריין לך אותו?`
                );
                return (
                  <div
                    key={w.id}
                    style={{
                      background: '#ffffff',
                      borderRadius: '12px',
                      padding: '0.6rem 0.72rem',
                      border: '1px solid #dbeafe',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ fontWeight: 800, fontSize: '0.85rem', color: '#0f172a' }}>{w.clientName}</span>
                      <span style={{ fontSize: '0.73rem', fontWeight: 700, color: '#1d4ed8' }}>
                        {formatHebrewDate(w.preferredDate)} • {winLabel}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      {w.serviceName} • {w.clientPhone}
                      {w.notes ? ` • 📝 ${w.notes}` : ''}
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      {offerUrl && (
                        <a
                          href={offerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            flex: 1,
                            padding: '0.38rem 0.6rem',
                            borderRadius: '9px',
                            background: '#16a34a',
                            color: '#ffffff',
                            fontWeight: 800,
                            fontSize: '0.74rem',
                            textDecoration: 'none',
                            textAlign: 'center',
                          }}
                        >
                          💬 הצע תור שהתפנה בוואטסאפ
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch('/api/booking/waitlist', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ id: w.id, spaceId: profile.spaceId, status: 'dismissed' }),
                          });
                          onRefresh();
                        }}
                        style={{
                          padding: '0.38rem 0.6rem',
                          borderRadius: '9px',
                          border: '1px solid #e2e8f0',
                          background: '#f8fafc',
                          color: '#64748b',
                          fontWeight: 700,
                          fontSize: '0.74rem',
                          cursor: 'pointer',
                        }}
                      >
                        הסר
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Clean Apple 3-Mode Calendar Switcher (יומי / שבועי / חודשי) + Quick Actions */}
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
            { id: 'day' as const, label: 'יומי' },
            { id: 'week' as const, label: 'שבועי' },
            { id: 'month' as const, label: 'חודשי' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewMode(tab.id)}
              style={{
                padding: '0.38rem 0.72rem',
                borderRadius: '9px',
                border: 'none',
                background: viewMode === tab.id ? '#ffffff' : 'transparent',
                color: '#0f172a',
                fontWeight: 700,
                fontSize: '0.78rem',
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
              setBDate(selectedDate);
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
                🚫 חסימת זמן • {formatHebrewDate(bDate)}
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
            <div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#92400e', marginBottom: '0.2rem' }}>
                תאריך החסימה (ניתן לבחור גם תאריך עתידי מראש):
              </div>
              <input
                type="date"
                value={bDate}
                min={todayIso}
                onChange={(e) => setBDate(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem 0.7rem', borderRadius: '11px', border: '1px solid #fcd34d', background: '#fffbeb', fontWeight: 700 }}
              />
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

      {/* Horizontal Day Selector (shown in `יומי` mode only!) */}
      {viewMode === 'day' && (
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

            {/* Unified 1-Tap Apple Smart Time Buttons (same clean language as Customer Booking!) */}
            {manualSmartSlots.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b' }}>
                  בחר שעה פנויה ללא חורים (1-Tap):
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.35rem' }}>
                  {manualSmartSlots.map((slot) => {
                    const active = mTime === slot.startTime;
                    return (
                      <button
                        key={slot.startTime}
                        type="button"
                        onClick={() => setMTime(slot.startTime)}
                        style={{
                          padding: '0.45rem 0.2rem',
                          borderRadius: '10px',
                          border: active
                            ? '2px solid #2563eb'
                            : slot.recommended
                            ? '1.5px solid #93c5fd'
                            : '1px solid #cbd5e1',
                          background: active ? '#2563eb' : slot.recommended ? '#eff6ff' : '#ffffff',
                          color: active ? '#ffffff' : '#0f172a',
                          fontWeight: 800,
                          fontSize: '0.8rem',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '0.05rem',
                        }}
                      >
                        <span style={{ direction: 'ltr' }}>{slot.startTime}</span>
                        {slot.recommended && (
                          <span style={{ fontSize: '0.58rem', fontWeight: 700, color: active ? 'rgba(255,255,255,0.9)' : '#2563eb' }}>
                            ✨ מומלץ
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Owner Override Fallback Dropdown (in case owner wants any other custom time) */}
            <select
              value={mTime}
              onChange={(e) => setMTime(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem 0.68rem', borderRadius: '11px', border: '1px solid #e2e8f0', fontSize: '0.82rem', background: '#f8fafc', color: '#475569' }}
            >
              <option value="">או בחר שעה אחרת ידנית...</option>
              {manualOverrideSlots.map((slot) => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>

            {manualDeadGapWarning.createsDeadGap && manualDeadGapWarning.message && (
              <div
                style={{
                  background: '#fffbeb',
                  border: '1px solid #fcd34d',
                  color: '#92400e',
                  borderRadius: '11px',
                  padding: '0.5rem 0.7rem',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  lineHeight: 1.4,
                }}
              >
                ⚠️ {manualDeadGapWarning.message}
              </div>
            )}

            {manualResolvedPrice.isCustom && (
              <div
                style={{
                  background: '#faf5ff',
                  border: '1px solid #e9d5ff',
                  color: '#7e22ce',
                  borderRadius: '11px',
                  padding: '0.45rem 0.7rem',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                }}
              >
                💎 מחיר אישי ללקוח זה: ₪{manualResolvedPrice.price} (גובר על ברירת המחדל ₪{manualService?.price || 0})
              </div>
            )}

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
            setViewMode('day');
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
              סגור
            </button>
          </div>
        </div>
      )}

      {/* Multi-Staff Filter Bar (ONLY shown when business configured staff/substitutes!) */}
      {activeStaffMembers.length > 0 && (
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setSelectedStaffFilter('all')}
            style={{
              padding: '0.34rem 0.72rem',
              borderRadius: '999px',
              border: selectedStaffFilter === 'all' ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
              background: selectedStaffFilter === 'all' ? '#eef2ff' : '#ffffff',
              color: selectedStaffFilter === 'all' ? '#3730a3' : '#475569',
              fontWeight: 800,
              fontSize: '0.74rem',
              cursor: 'pointer',
            }}
          >
            👥 כל הצוות
          </button>
          {activeStaffMembers.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedStaffFilter(m.id)}
              style={{
                padding: '0.34rem 0.72rem',
                borderRadius: '999px',
                border: selectedStaffFilter === m.id ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                background: selectedStaffFilter === m.id ? '#eef2ff' : '#ffffff',
                color: selectedStaffFilter === m.id ? '#3730a3' : '#475569',
                fontWeight: 800,
                fontSize: '0.74rem',
                cursor: 'pointer',
              }}
            >
              👤 {m.name}{m.isSubstitute ? ' (מחליף)' : ''}
            </button>
          ))}
        </div>
      )}

      {/* Apple Proportional Day Timeline (`יומי` — zero distortion for mixed 45/60/90-min services!) */}
      {viewMode === 'day' && !loading && (
        <>
          {selectedDayOptPreview.totalAppointments >= 2 && selectedDayOptPreview.currentDeadGapMinutes >= 20 && (
            <div
              style={{
                background: 'linear-gradient(135deg, #eff6ff 0%, #f5f3ff 100%)',
                border: '1px solid #c7d2fe',
                borderRadius: '14px',
                padding: '0.6rem 0.8rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ fontSize: '0.77rem', fontWeight: 800, color: '#3730a3' }}>
                ✨ זוהו {selectedDayOptPreview.currentDeadGapMinutes} דק׳ של חורים בין תורים ביום זה
              </div>
              <button
                type="button"
                onClick={() => setShowDayOptimizer(true)}
                style={{
                  padding: '0.38rem 0.78rem',
                  borderRadius: '999px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  boxShadow: '0 4px 12px rgba(79, 70, 229, 0.25)',
                }}
              >
                ✨ ארגון יום מחדש
              </button>
            </div>
          )}

          <BookingDayTimeline
            dateIso={selectedDate}
            enabled={dayTimeline.enabled}
            reason={dayTimeline.reason}
            segments={dayTimeline.segments}
            appointmentsById={appointmentsById}
            onTapFreeGap={(startTime) => {
              setMTime(startTime);
              setShowManual(true);
              setShowBlock(false);
            }}
            onTapAppointment={(appt) => openApptSheet(appt, false)}
          />
        </>
      )}

      {showDayOptimizer && (
        <BookingDayOptimizerModal
          dateIso={selectedDate}
          profile={profile}
          dayAppointments={appointments.filter((a) => a.date === selectedDate)}
          onClose={() => setShowDayOptimizer(false)}
          onRefresh={onRefresh}
        />
      )}

      {/* Apple 7-Day Weekly Agenda (`שבועי`) */}
      {viewMode === 'week' && !loading && (
        <BookingWeekView
          profile={profile}
          appointments={appointments}
          selectedDate={selectedDate}
          onSelectDay={(iso) => {
            setSelectedDate(iso);
            setViewMode('day');
          }}
          onTapAppointment={(appt) => openApptSheet(appt, false)}
        />
      )}

      {loading && (
        <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>טוען יומן תורים...</div>
      )}
    </div>
  );
}
