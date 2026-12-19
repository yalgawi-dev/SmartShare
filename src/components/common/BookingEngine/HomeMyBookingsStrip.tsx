'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/app/context/AuthContext';
import { isAppointmentUpcoming, toLocalIsoDate } from '@/utils/bookingSlots';
import type { EnrichedClientAppointment } from '@/app/api/booking/my-bookings/route';

/**
 * Ultra-compact Apple Live-Activity Home Strip for `/home`.
 * Strictly follows the 48-Hour Rule: ONLY appears when the user has a booking TODAY or TOMORROW
 * (never clutters `/home` for a booking 6 months away!).
 * Users can ALWAYS access all bookings spontaneously via the permanent `🗓️` icon in the top header.
 */
export default function HomeMyBookingsStrip({
  onHasBookingsChange,
}: {
  onHasBookingsChange?: (hasAny: boolean) => void;
} = {}) {
  const { user } = useAuth();
  const [nextAppt, setNextAppt] = useState<EnrichedClientAppointment | null>(null);
  const [soonCount, setSoonCount] = useState(0);

  useEffect(() => {
    const phone = user?.phone;
    if (!phone) return;
    let cancelled = false;
    const now = new Date();
    const todayIso = toLocalIsoDate(now);
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    const tomorrowIso = toLocalIsoDate(tomorrow);

    fetch(`/api/booking/my-bookings?phone=${encodeURIComponent(phone)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const appts: EnrichedClientAppointment[] = Array.isArray(data.appointments) ? data.appointments : [];
        onHasBookingsChange?.(appts.length > 0);
        // Strict 48-hour window: Today (not yet finished!) or Tomorrow ONLY!
        const within48h = appts.filter(
          (a) =>
            a.date <= tomorrowIso &&
            isAppointmentUpcoming(a.date, a.endTime, a.startTime, a.status, now)
        );
        setSoonCount(within48h.length);
        setNextAppt(within48h[0] || null);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [user?.phone]);

  if (!nextAppt) return null;

  const todayIso = toLocalIsoDate(new Date());
  const dayWord = nextAppt.date === todayIso ? 'היום' : 'מחר';

  return (
    <Link
      href="/my-bookings"
      dir="rtl"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.65rem',
        padding: '0.72rem 0.9rem',
        borderRadius: '16px',
        background: 'linear-gradient(135deg, #eff6ff 0%, #f8fafc 100%)',
        border: '1px solid #bfdbfe',
        textDecoration: 'none',
        color: '#0f172a',
        boxShadow: '0 2px 10px rgba(37, 99, 235, 0.06)',
        marginBottom: '0.75rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
        <span style={{ fontSize: '1.3rem', flexShrink: 0 }}>🎟️</span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#1e3a8a', whiteSpace: 'nowrap' }}>
            התור הקרוב: {dayWord} ב-{nextAppt.startTime}
          </div>
          <div
            style={{
              fontSize: '0.74rem',
              color: '#475569',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {nextAppt.businessName} • {nextAppt.serviceName}
          </div>
        </div>
      </div>
      <span
        style={{
          fontSize: '0.74rem',
          fontWeight: 800,
          color: '#1d4ed8',
          background: '#ffffff',
          padding: '0.26rem 0.58rem',
          borderRadius: '999px',
          border: '1px solid #dbeafe',
          whiteSpace: 'nowrap',
          flexShrink: 0,
        }}
      >
        {soonCount > 1 ? `כל התורים (${soonCount}) ‹` : 'לצפייה ‹'}
      </span>
    </Link>
  );
}
