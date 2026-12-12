'use client';

import React, { useMemo, useState } from 'react';
import type {
  AppointmentPaymentMethod,
  BookingAppointment,
  BookingBusinessProfile,
} from '@/types/booking';
import {
  buildWhatsAppUrl,
  formatDurationHebrew,
  formatHebrewDate,
  resolveDaySchedule,
  timeToMinutes,
  toLocalIsoDate,
} from '@/utils/bookingSlots';

interface BookingReportsViewProps {
  profile: BookingBusinessProfile;
  appointments: BookingAppointment[];
  onRefresh: () => void;
}

type ReportPeriod = 'day' | 'week' | 'month' | 'custom';
type LedgerFilter = 'all' | 'unpaid' | 'paid' | 'cancelled';

const PAYMENT_METHOD_LABELS: Record<AppointmentPaymentMethod, { label: string; icon: string }> = {
  bit: { label: 'ביט', icon: '📱' },
  paybox: { label: 'פייבוקס', icon: '💙' },
  cash: { label: 'מזומן', icon: '💵' },
  transfer: { label: 'העברה בנקאית', icon: '🏦' },
  card: { label: 'אשראי', icon: '💳' },
};

const HEB_MONTHS = [
  'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
];

function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  dt.setDate(dt.getDate() + delta);
  return toLocalIsoDate(dt);
}

function getWeekBounds(iso: string): { start: string; end: string } {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  const startDt = new Date(dt);
  startDt.setDate(dt.getDate() - dt.getDay());
  const endDt = new Date(startDt);
  endDt.setDate(startDt.getDate() + 6);
  return { start: toLocalIsoDate(startDt), end: toLocalIsoDate(endDt) };
}

function getMonthBounds(year: number, monthIndex: number): { start: string; end: string } {
  const startDt = new Date(year, monthIndex, 1, 12, 0, 0);
  const endDt = new Date(year, monthIndex + 1, 0, 12, 0, 0);
  return { start: toLocalIsoDate(startDt), end: toLocalIsoDate(endDt) };
}

/**
 * Decoupled Apple-style Revenue, Collection & Business Intelligence Reports (`📊 דוחות`).
 * Strictly separated from the operational calendar (Rule 16).
 */
export default function BookingReportsView({
  profile,
  appointments,
  onRefresh,
}: BookingReportsViewProps) {
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const [period, setPeriod] = useState<ReportPeriod>('month');
  const [anchorDate, setAnchorDate] = useState<string>(todayIso);
  const [customStart, setCustomStart] = useState<string>(() => {
    const now = new Date();
    return toLocalIsoDate(new Date(now.getFullYear(), now.getMonth(), 1, 12, 0, 0));
  });
  const [customEnd, setCustomEnd] = useState<string>(todayIso);
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>('all');
  const [markingPaidId, setMarkingPaidId] = useState<string | null>(null);

  const range = useMemo(() => {
    if (period === 'day') {
      return { start: anchorDate, end: anchorDate, title: formatHebrewDate(anchorDate) };
    }
    if (period === 'week') {
      const wb = getWeekBounds(anchorDate);
      return {
        start: wb.start,
        end: wb.end,
        title: `${wb.start.slice(8, 10)}/${wb.start.slice(5, 7)} – ${wb.end.slice(8, 10)}/${wb.end.slice(5, 7)}`,
      };
    }
    if (period === 'month') {
      const [y, m] = anchorDate.split('-').map(Number);
      const mb = getMonthBounds(y, m - 1);
      return { start: mb.start, end: mb.end, title: `${HEB_MONTHS[m - 1]} ${y}` };
    }
    const s = customStart <= customEnd ? customStart : customEnd;
    const e = customStart <= customEnd ? customEnd : customStart;
    return {
      start: s,
      end: e,
      title: `${s.slice(8, 10)}/${s.slice(5, 7)} – ${e.slice(8, 10)}/${e.slice(5, 7)}`,
    };
  }, [period, anchorDate, customStart, customEnd]);

  const shiftPeriod = (dir: -1 | 1) => {
    if (period === 'day') {
      setAnchorDate((d) => addDays(d, dir));
    } else if (period === 'week') {
      setAnchorDate((d) => addDays(d, dir * 7));
    } else if (period === 'month') {
      const [y, m] = anchorDate.split('-').map(Number);
      const dt = new Date(y, m - 1 + dir, 1, 12, 0, 0);
      setAnchorDate(toLocalIsoDate(dt));
    }
  };

  // All non-block appointments in selected date range
  const periodAppts = useMemo(() => {
    return appointments
      .filter((a) => a.status !== 'blocked' && a.date >= range.start && a.date <= range.end)
      .sort((a, b) => b.date.localeCompare(a.date) || b.startTime.localeCompare(a.startTime));
  }, [appointments, range.start, range.end]);

  // Core Financial & Operational KPIs
  const metrics = useMemo(() => {
    let collected = 0;       // Actually paid
    let openDebt = 0;        // Past / completed appointments with unpaid balance
    let forecast = 0;        // Future confirmed/pending unpaid expected revenue
    let cancelledLoss = 0;   // Cancelled / no_show lost revenue
    let activeCount = 0;
    let cancelledCount = 0;
    let totalBookedMinutes = 0;

    const byPaymentMethod: Record<string, number> = {};
    const byService: Record<string, { name: string; count: number; minutes: number; revenue: number }> = {};
    const byClient: Record<string, { name: string; phone: string; count: number; revenue: number }> = {};

    const clientVisitsAllTime: Record<string, number> = {};
    appointments.forEach((a) => {
      if (a.status !== 'blocked' && a.status !== 'cancelled' && a.clientPhone) {
        clientVisitsAllTime[a.clientPhone] = (clientVisitsAllTime[a.clientPhone] || 0) + 1;
      }
    });

    const periodUniquePhones = new Set<string>();
    const periodReturningPhones = new Set<string>();

    for (const a of periodAppts) {
      const price = Math.max(0, Number(a.price) || 0);
      if (a.status === 'cancelled' || a.status === 'no_show') {
        cancelledCount++;
        cancelledLoss += price;
        continue;
      }

      activeCount++;
      totalBookedMinutes += Math.max(0, Number(a.durationMinutes) || 0);

      const paidAmt =
        a.paymentStatus === 'paid'
          ? typeof a.paidAmount === 'number' && a.paidAmount > 0
            ? a.paidAmount
            : price
          : a.paymentStatus === 'partial'
          ? Math.max(0, Number(a.paidAmount) || 0)
          : 0;

      const remaining = Math.max(0, price - paidAmt);
      collected += paidAmt;

      if (paidAmt > 0) {
        const methodKey = a.paymentMethod || 'cash';
        byPaymentMethod[methodKey] = (byPaymentMethod[methodKey] || 0) + paidAmt;
      }

      const isPastOrCompleted = a.status === 'completed' || a.date < todayIso;
      if (remaining > 0) {
        if (isPastOrCompleted) {
          openDebt += remaining;
        } else {
          forecast += remaining;
        }
      }

      // Service breakdown
      const sKey = a.serviceId || a.serviceName;
      if (!byService[sKey]) {
        byService[sKey] = { name: a.serviceName || 'שירות', count: 0, minutes: 0, revenue: 0 };
      }
      byService[sKey].count++;
      byService[sKey].minutes += Math.max(0, Number(a.durationMinutes) || 0);
      byService[sKey].revenue += price;

      // Client breakdown
      const cKey = a.clientPhone || a.clientName;
      if (!byClient[cKey]) {
        byClient[cKey] = { name: a.clientName || 'לקוח', phone: a.clientPhone || '', count: 0, revenue: 0 };
      }
      byClient[cKey].count++;
      byClient[cKey].revenue += price;

      if (a.clientPhone) {
        periodUniquePhones.add(a.clientPhone);
        if ((clientVisitsAllTime[a.clientPhone] || 0) > 1) {
          periodReturningPhones.add(a.clientPhone);
        }
      }
    }

    // Calculate total available working minutes in period for Occupancy % (capped at 90 days for safety)
    let totalWorkingMinutes = 0;
    let cursor = range.start;
    let safety = 0;
    while (cursor <= range.end && safety < 95) {
      const sched = resolveDaySchedule({
        dateIso: cursor,
        workingHours: profile.workingHours,
        holidayMode: profile.holidayMode,
        holidayRules: profile.holidayRules,
        holidayEveHours: profile.holidayEveHours,
        specialDates: profile.specialDates,
      });
      if (sched.enabled) {
        const shiftMins = sched.shifts.reduce(
          (sum, sh) => sum + Math.max(0, timeToMinutes(sh.end) - timeToMinutes(sh.start)),
          0
        );
        const breakMins = sched.breaks.reduce(
          (sum, br) => sum + Math.max(0, timeToMinutes(br.end) - timeToMinutes(br.start)),
          0
        );
        totalWorkingMinutes += Math.max(0, shiftMins - breakMins);
      }
      cursor = addDays(cursor, 1);
      safety++;
    }

    const occupancyPct =
      totalWorkingMinutes > 0 ? Math.min(100, Math.round((totalBookedMinutes / totalWorkingMinutes) * 100)) : 0;

    const servicesList = Object.values(byService).sort((a, b) => b.revenue - a.revenue || b.count - a.count);
    const totalServiceRevenue = servicesList.reduce((s, x) => s + x.revenue, 0);
    const topClients = Object.values(byClient).sort((a, b) => b.revenue - a.revenue || b.count - a.count).slice(0, 5);

    return {
      collected,
      openDebt,
      forecast,
      totalExpected: collected + openDebt + forecast,
      cancelledLoss,
      activeCount,
      cancelledCount,
      totalBookedMinutes,
      occupancyPct,
      byPaymentMethod,
      servicesList,
      totalServiceRevenue,
      topClients,
      uniqueClientsCount: periodUniquePhones.size,
      returningClientsCount: periodReturningPhones.size,
    };
  }, [
    periodAppts,
    appointments,
    todayIso,
    range.start,
    range.end,
    profile.workingHours,
    profile.holidayMode,
    profile.holidayRules,
    profile.holidayEveHours,
    profile.specialDates,
  ]);

  const filteredLedger = useMemo(() => {
    return periodAppts.filter((a) => {
      if (ledgerFilter === 'cancelled') return a.status === 'cancelled' || a.status === 'no_show';
      if (a.status === 'cancelled' || a.status === 'no_show') return ledgerFilter === 'all';
      if (ledgerFilter === 'paid') return a.paymentStatus === 'paid';
      if (ledgerFilter === 'unpaid') return a.paymentStatus !== 'paid' && (Number(a.price) || 0) > 0;
      return true;
    });
  }, [periodAppts, ledgerFilter]);

  const handleQuickMarkPaid = async (appt: BookingAppointment) => {
    setMarkingPaidId(appt.id);
    try {
      const res = await fetch('/api/booking/appointments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: appt.id,
          spaceId: profile.spaceId,
          paymentStatus: 'paid',
          paidAmount: appt.price || 0,
          paymentMethod: appt.paymentMethod || 'bit',
        }),
      });
      if (res.ok) onRefresh();
    } finally {
      setMarkingPaidId(null);
    }
  };

  const handleExportCsv = () => {
    const header = ['תאריך', 'שעה', 'לקוח', 'טלפון', 'שירות', 'משך (דק׳)', 'מחיר (₪)', 'סטטוס תור', 'סטטוס תשלום', 'סכום ששולם', 'אמצעי תשלום'];
    const rows = periodAppts.map((a) => {
      const paidAmt =
        a.paymentStatus === 'paid'
          ? typeof a.paidAmount === 'number' && a.paidAmount > 0
            ? a.paidAmount
            : a.price
          : a.paymentStatus === 'partial'
          ? Number(a.paidAmount) || 0
          : 0;
      const payStatusHeb = a.paymentStatus === 'paid' ? 'שולם' : a.paymentStatus === 'partial' ? 'חלקי' : 'לא שולם';
      const methodHeb = a.paymentMethod ? PAYMENT_METHOD_LABELS[a.paymentMethod]?.label || a.paymentMethod : '';
      return [
        a.date,
        `${a.startTime}-${a.endTime}`,
        a.clientName,
        a.clientPhone,
        a.serviceName,
        String(a.durationMinutes || 0),
        String(a.price || 0),
        a.status === 'cancelled' ? 'בוטל' : a.status === 'completed' ? 'בוצע' : a.status === 'pending' ? 'ממתין' : 'מאושר',
        payStatusHeb,
        String(paidAmt),
        methodHeb,
      ]
        .map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`)
        .join(',');
    });

    // UTF-8 BOM guarantees clean Hebrew opening in Excel
    const csvContent = '\uFEFF' + [header.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `דוח-תמורות-${profile.slug}-${range.start}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const whatsappSummaryUrl = useMemo(() => {
    const lines = [
      `📊 דוח תמורות — ${profile.businessName}`,
      `תקופה: ${range.title}`,
      `───────────────`,
      `✅ נגבה בפועל: ₪${metrics.collected.toLocaleString('he-IL')}`,
      `⏳ פתוח לגבייה: ₪${metrics.openDebt.toLocaleString('he-IL')}`,
      `📅 צפי קדימה: ₪${metrics.forecast.toLocaleString('he-IL')}`,
      `💰 סה״כ מחזור צפוי: ₪${metrics.totalExpected.toLocaleString('he-IL')}`,
      `📅 תורים פעילים: ${metrics.activeCount} (${formatDurationHebrew(metrics.totalBookedMinutes)})`,
      metrics.cancelledCount > 0
        ? `❌ ביטולים: ${metrics.cancelledCount} (₪${metrics.cancelledLoss.toLocaleString('he-IL')})`
        : '',
    ].filter(Boolean);
    return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  }, [profile.businessName, range.title, metrics]);

  const paymentEntries = Object.entries(metrics.byPaymentMethod).filter(([, v]) => v > 0);

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Period Selector (Apple Segmented Control) */}
      <div style={cardStyle}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            background: '#f1f5f9',
            padding: '3px',
            borderRadius: '12px',
            gap: '2px',
          }}
        >
          {[
            { id: 'day' as const, label: 'יומי' },
            { id: 'week' as const, label: 'שבועי' },
            { id: 'month' as const, label: 'חודשי' },
            { id: 'custom' as const, label: 'טווח' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPeriod(tab.id)}
              style={{
                padding: '0.45rem 0.3rem',
                borderRadius: '9px',
                border: 'none',
                background: period === tab.id ? '#ffffff' : 'transparent',
                color: period === tab.id ? '#0f172a' : '#64748b',
                fontWeight: period === tab.id ? 800 : 600,
                fontSize: '0.8rem',
                cursor: 'pointer',
                boxShadow: period === tab.id ? '0 1px 4px rgba(15,23,42,0.08)' : 'none',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {period !== 'custom' ? (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.2rem' }}>
            <button type="button" onClick={() => shiftPeriod(-1)} style={smallNavBtn}>
              › הקודם
            </button>
            <div style={{ fontWeight: 800, fontSize: '0.94rem', color: '#0f172a' }}>{range.title}</div>
            <button type="button" onClick={() => shiftPeriod(1)} style={smallNavBtn}>
              הבא ‹
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', marginTop: '0.2rem' }}>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', marginBottom: '0.15rem' }}>מתאריך</div>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                style={dateInputStyle}
              />
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', marginBottom: '0.15rem' }}>עד תאריך</div>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                style={dateInputStyle}
              />
            </div>
          </div>
        )}
      </div>

      {/* Hero Financial KPI Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
        <div style={{ ...kpiCard, background: '#f0fdf4', borderColor: '#bbf7d0' }}>
          <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#166534' }}>✅ נגבה בפועל</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 900, color: '#15803d', marginTop: '0.15rem' }}>
            ₪{metrics.collected.toLocaleString('he-IL')}
          </div>
        </div>

        <div style={{ ...kpiCard, background: metrics.openDebt > 0 ? '#fffbeb' : '#ffffff', borderColor: metrics.openDebt > 0 ? '#fde68a' : '#e2e8f0' }}>
          <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#92400e' }}>⏳ פתוח לגבייה</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 900, color: metrics.openDebt > 0 ? '#b45309' : '#64748b', marginTop: '0.15rem' }}>
            ₪{metrics.openDebt.toLocaleString('he-IL')}
          </div>
        </div>

        <div style={{ ...kpiCard, background: '#eff6ff', borderColor: '#bfdbfe' }}>
          <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#1e40af' }}>📅 צפי הכנסות</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#1d4ed8', marginTop: '0.15rem' }}>
            ₪{metrics.forecast.toLocaleString('he-IL')}
          </div>
        </div>

        <div style={{ ...kpiCard, background: metrics.cancelledLoss > 0 ? '#fef2f2' : '#ffffff', borderColor: metrics.cancelledLoss > 0 ? '#fecaca' : '#e2e8f0' }}>
          <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#991b1b' }}>❌ אובדן מביטולים</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 900, color: metrics.cancelledLoss > 0 ? '#dc2626' : '#64748b', marginTop: '0.15rem' }}>
            ₪{metrics.cancelledLoss.toLocaleString('he-IL')}
          </div>
        </div>
      </div>

      {/* Occupancy & Work Hours Strip */}
      <div
        style={{
          ...cardStyle,
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          textAlign: 'center',
          gap: '0.4rem',
        }}
      >
        <div>
          <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#0f172a' }}>{metrics.activeCount}</div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700 }}>תורים פעילים</div>
        </div>
        <div style={{ borderRight: '1px solid #f1f5f9', borderLeft: '1px solid #f1f5f9' }}>
          <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#2563eb' }}>{metrics.occupancyPct}%</div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700 }}>תפוסה ({formatDurationHebrew(metrics.totalBookedMinutes)})</div>
        </div>
        <div>
          <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#0f172a' }}>
            {metrics.returningClientsCount}/{metrics.uniqueClientsCount}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700 }}>לקוחות חוזרים</div>
        </div>
      </div>

      {/* Export Bar (1-Tap Excel + WhatsApp Accountant Summary) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={periodAppts.length === 0}
          style={{
            padding: '0.7rem',
            borderRadius: '13px',
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: '#0f172a',
            fontWeight: 800,
            fontSize: '0.82rem',
            cursor: periodAppts.length === 0 ? 'not-allowed' : 'pointer',
            opacity: periodAppts.length === 0 ? 0.55 : 1,
          }}
        >
          📥 ייצוא לאקסל (CSV)
        </button>
        <a
          href={whatsappSummaryUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            padding: '0.7rem',
            borderRadius: '13px',
            background: '#16a34a',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: '0.82rem',
            textDecoration: 'none',
            textAlign: 'center',
          }}
        >
          💬 שלח סיכום לווטסאפ
        </a>
      </div>

      {/* Payment Methods Breakdown */}
      {paymentEntries.length > 0 && (
        <div style={cardStyle}>
          <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>💳 פילוח לפי אמצעי תשלום</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {paymentEntries.map(([key, amount]) => {
              const meta = PAYMENT_METHOD_LABELS[key as AppointmentPaymentMethod] || { label: key, icon: '💰' };
              const pct = metrics.collected > 0 ? Math.round((amount / metrics.collected) * 100) : 0;
              return (
                <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 700 }}>
                    <span>{meta.icon} {meta.label}</span>
                    <span>₪{amount.toLocaleString('he-IL')} ({pct}%)</span>
                  </div>
                  <div style={{ height: '6px', borderRadius: '999px', background: '#f1f5f9', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: '#16a34a', borderRadius: '999px' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Services Performance Breakdown */}
      {metrics.servicesList.length > 0 && (
        <div style={cardStyle}>
          <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>✂️ פילוח לפי סוג שירות</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {metrics.servicesList.map((s) => {
              const pct = metrics.totalServiceRevenue > 0 ? Math.round((s.revenue / metrics.totalServiceRevenue) * 100) : 0;
              return (
                <div key={s.name} style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 700 }}>
                    <span>{s.name} ({s.count} • {formatDurationHebrew(s.minutes)})</span>
                    <span>₪{s.revenue.toLocaleString('he-IL')}</span>
                  </div>
                  <div style={{ height: '6px', borderRadius: '999px', background: '#f1f5f9', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: '#2563eb', borderRadius: '999px' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Top 5 Clients */}
      {metrics.topClients.length > 0 && (
        <div style={cardStyle}>
          <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>🏆 לקוחות מובילים בתקופה</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            {metrics.topClients.map((c, idx) => (
              <div
                key={`${c.phone}_${idx}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '0.82rem',
                  padding: '0.35rem 0',
                  borderBottom: idx < metrics.topClients.length - 1 ? '1px solid #f1f5f9' : 'none',
                }}
              >
                <span style={{ fontWeight: 700, color: '#0f172a' }}>
                  {idx + 1}. {c.name} <span style={{ color: '#64748b', fontWeight: 600 }}>({c.count} תורים)</span>
                </span>
                <span style={{ fontWeight: 800, color: '#1d4ed8' }}>₪{c.revenue.toLocaleString('he-IL')}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Transactions Ledger + Quick Collection */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
          <span style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>🧾 פירוט תנועות וגבייה</span>
          <div style={{ display: 'flex', gap: '0.25rem' }}>
            {[
              { id: 'all' as const, label: 'הכל' },
              { id: 'unpaid' as const, label: 'לא שולם' },
              { id: 'paid' as const, label: 'שולם' },
              { id: 'cancelled' as const, label: 'בוטל' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setLedgerFilter(f.id)}
                style={{
                  padding: '0.24rem 0.5rem',
                  borderRadius: '8px',
                  border: 'none',
                  background: ledgerFilter === f.id ? '#0f172a' : '#f1f5f9',
                  color: ledgerFilter === f.id ? '#ffffff' : '#475569',
                  fontWeight: 700,
                  fontSize: '0.72rem',
                  cursor: 'pointer',
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredLedger.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '1rem', color: '#94a3b8', fontSize: '0.82rem' }}>
            אין תנועות תואמות בתקופה זו.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {filteredLedger.map((a) => {
              const isCancelled = a.status === 'cancelled' || a.status === 'no_show';
              const isPaid = a.paymentStatus === 'paid';
              const reminderUrl =
                !isPaid && !isCancelled && a.clientPhone
                  ? buildWhatsAppUrl(
                      a.clientPhone,
                      `היי ${a.clientName}, תזכורת עדינה להסדרת התשלום עבור ${a.serviceName} (${formatHebrewDate(a.date)}) ע״ס ₪${a.price} ב-${profile.businessName}. תודה רבה!`
                    )
                  : '';

              return (
                <div
                  key={a.id}
                  style={{
                    padding: '0.6rem 0.7rem',
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    background: isCancelled ? '#fef2f2' : '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#0f172a' }}>
                      {a.clientName} • <span style={{ color: '#475569', fontWeight: 600 }}>{a.serviceName}</span>
                    </div>
                    <div style={{ fontWeight: 900, fontSize: '0.88rem', color: isCancelled ? '#dc2626' : isPaid ? '#15803d' : '#0f172a' }}>
                      ₪{(a.price || 0).toLocaleString('he-IL')}
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.73rem', color: '#64748b', flexWrap: 'wrap', gap: '0.35rem' }}>
                    <span>
                      {formatHebrewDate(a.date)} • {a.startTime}
                      {isCancelled ? ' • ❌ בוטל' : isPaid ? ' • ✅ שולם' : a.paymentStatus === 'partial' ? ` • 🟠 שולם ₪${a.paidAmount || 0}` : ' • ⏳ טרם שולם'}
                    </span>
                    {!isCancelled && !isPaid && (a.price || 0) > 0 && (
                      <div style={{ display: 'flex', gap: '0.3rem' }}>
                        <button
                          type="button"
                          disabled={markingPaidId === a.id}
                          onClick={() => handleQuickMarkPaid(a)}
                          style={{
                            padding: '0.24rem 0.55rem',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#16a34a',
                            color: '#ffffff',
                            fontWeight: 800,
                            fontSize: '0.72rem',
                            cursor: 'pointer',
                          }}
                        >
                          {markingPaidId === a.id ? '...' : '✓ סמן שולם'}
                        </button>
                        {reminderUrl && (
                          <a
                            href={reminderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              padding: '0.24rem 0.5rem',
                              borderRadius: '8px',
                              background: '#dcfce7',
                              color: '#15803d',
                              fontWeight: 800,
                              fontSize: '0.72rem',
                              textDecoration: 'none',
                            }}
                          >
                            💬 תזכורת
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Transparency / Compliance Note (Rule 11 & 22) */}
      <div style={{ fontSize: '0.72rem', color: '#94a3b8', textAlign: 'center', padding: '0 0.5rem', lineHeight: 1.45 }}>
        ℹ️ דוח זה משמש למעקב ניהולי ותפעולי של תמורות וגבייה על בסיס הנתונים שהוזנו באפליקציה, ואינו מהווה חשבונית מס או קבלה רשמית.
      </div>
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: '#ffffff',
  borderRadius: '18px',
  padding: '0.9rem',
  border: '1px solid #e2e8f0',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.6rem',
};

const kpiCard: React.CSSProperties = {
  borderRadius: '16px',
  padding: '0.8rem 0.85rem',
  border: '1px solid #e2e8f0',
};

const smallNavBtn: React.CSSProperties = {
  padding: '0.35rem 0.65rem',
  borderRadius: '9px',
  border: '1px solid #e2e8f0',
  background: '#f8fafc',
  color: '#0f172a',
  fontWeight: 700,
  fontSize: '0.76rem',
  cursor: 'pointer',
};

const dateInputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '0.45rem 0.6rem',
  borderRadius: '10px',
  border: '1px solid #cbd5e1',
  background: '#f8fafc',
  fontSize: '0.82rem',
  fontWeight: 700,
};
