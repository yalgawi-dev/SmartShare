'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/app/context/AuthContext';
import { formatHebrewDate, toLocalIsoDate } from '@/utils/bookingSlots';
import type { EnrichedClientAppointment } from '@/app/api/booking/my-bookings/route';

/**
 * Ultra-compact Apple Home Strip for `/home`.
 * Renders ONLY when the logged-in user has ≥1 upcoming booking or saved provider (0 clutter otherwise!).
 */
export default function HomeMyBookingsStrip() {
  const { user } = useAuth();
  const [nextAppt, setNextAppt] = useState<EnrichedClientAppointment | null>(null);
  const [upcomingCount, setUpcomingCount] = useState(0);
  const [providersCount, setProvidersCount] = useState(0);

  useEffect(() => {
    const phone = user?.phone;
    if (!phone) return;
    let cancelled = false;
    const todayIso = toLocalIsoDate(new Date());

    fetch(`/api/booking/my-bookings?phone=${encodeURIComponent(phone)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const appts: EnrichedClientAppointment[] = Array.isArray(data.appointments) ? data.appointments : [];
        const provs = Array.isArray(data.providers) ? data.providers : [];
        const upcoming = appts.filter(
          (a) => a.date >= todayIso && a.status !== 'cancelled' && a.status !== 'completed'
        );
        setUpcomingCount(upcoming.length);
        setProvidersCount(provs.length);
        setNextAppt(upcoming[0] || null);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [user?.phone]);

  if (upcomingCount === 0 && providersCount === 0) return null;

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
        <span style={{ fontSize: '1.25rem', flexShrink: 0 }}>📅</span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: '0.84rem', color: '#1e3a8a' }}>
            {nextAppt
              ? `התור הבא שלך: ${formatHebrewDate(nextAppt.date)} • ${nextAppt.startTime}`
              : 'התורים והעסקים שלי'}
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
            {nextAppt
              ? `${nextAppt.businessName} • ${nextAppt.serviceName}`
              : `${providersCount} בעלי מקצוע שמורים`}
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
        {upcomingCount > 1 ? `כל התורים (${upcomingCount}) ‹` : 'לצפייה ‹'}
      </span>
    </Link>
  );
}
