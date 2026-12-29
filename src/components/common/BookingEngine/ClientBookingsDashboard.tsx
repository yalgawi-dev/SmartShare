'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/app/context/AuthContext';
import {
  buildWazeUrl,
  buildWhatsAppUrl,
  formatDurationHebrew,
  formatHebrewDate,
  isAppointmentUpcoming,
  toLocalIsoDate,
} from '@/utils/bookingSlots';
import { BUSINESS_CATEGORIES } from '@/types/booking';
import { BookingCancellationAckPopup } from '@/components/widgets/BookingStudio/BookingCancellationAckPopup';
import ClientPrivateRoomModal from '@/components/common/BookingEngine/ClientPrivateRoomModal';
import type {
  ClientProviderSummary,
  EnrichedClientAppointment,
} from '@/app/api/booking/my-bookings/route';

/**
 * Unified Apple Client Dashboard (`/my-bookings` — "התורים והעסקים שלי").
 * Keeps the user's Home screen 100% clean (never spawns a space per barber/trainer!)
 * while giving them one central hub to manage bookings across all providers,
 * filter by specific provider, navigate with Waze, cancel, or re-book in 2 taps.
 */
export default function ClientBookingsDashboard() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'bookings' | 'providers'>('bookings');
  const [timeFilter, setTimeFilter] = useState<'upcoming' | 'past'>('upcoming');
  const [selectedProviderSlug, setSelectedProviderSlug] = useState<string>('all');
  const [appointments, setAppointments] = useState<EnrichedClientAppointment[]>([]);
  const [providers, setProviders] = useState<ClientProviderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [dismissedCancelAckIds, setDismissedCancelAckIds] = useState<Record<string, boolean>>({});
  const [justCancelledBanner, setJustCancelledBanner] = useState<EnrichedClientAppointment | null>(null);
  const [activeRoomProvider, setActiveRoomProvider] = useState<{
    spaceId: string;
    businessName: string;
    logoUrl?: string;
    phone?: string;
  } | null>(null);

  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const phone = user?.phone || '';

  const loadBookings = useCallback(async () => {
    if (!phone) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/booking/my-bookings?phone=${encodeURIComponent(phone)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        setAppointments(Array.isArray(data?.appointments) ? data.appointments : []);
        setProviders(Array.isArray(data?.providers) ? data.providers : []);
      }
    } finally {
      setLoading(false);
    }
  }, [phone]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const filteredAppointments = useMemo(() => {
    const now = new Date();
    return appointments.filter((a) => {
      if (selectedProviderSlug !== 'all' && a.slug !== selectedProviderSlug) return false;
      const isUpcoming = isAppointmentUpcoming(a.date, a.endTime, a.startTime, a.status, now);
      return timeFilter === 'upcoming' ? isUpcoming : !isUpcoming;
    });
  }, [appointments, selectedProviderSlug, timeFilter]);

  const upcomingCount = useMemo(() => {
    const now = new Date();
    return appointments.filter((a) => isAppointmentUpcoming(a.date, a.endTime, a.startTime, a.status, now)).length;
  }, [appointments]);

  const pendingOwnerCancelAck = useMemo(() => {
    return (
      appointments.find(
        (a) =>
          a.status === 'cancelled' &&
          a.cancelledBy === 'owner' &&
          !a.cancellationAck &&
          a.date >= todayIso &&
          !dismissedCancelAckIds[a.id]
      ) || null
    );
  }, [appointments, todayIso, dismissedCancelAckIds]);

  const handleAcknowledgeCancellation = async (appt: EnrichedClientAppointment) => {
    if (!phone) return;
    const res = await fetch('/api/booking/my-bookings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: appt.id,
        phone,
        action: 'acknowledge_cancellation',
        actorName: user?.realName || user?.nickname || appt.clientName || 'הלקוח',
      }),
    });
    if (res.ok) {
      setDismissedCancelAckIds((prev) => ({ ...prev, [appt.id]: true }));
      await loadBookings();
    }
  };

  const handleCancelBooking = async (id: string) => {
    if (!phone) return;
    const targetAppt = appointments.find((a) => a.id === id) || null;
    setCancellingId(id);
    try {
      const res = await fetch('/api/booking/my-bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          phone,
          action: 'cancel',
          actorName: user?.realName || user?.nickname || targetAppt?.clientName || 'הלקוח',
        }),
      });
      if (res.ok) {
        setConfirmCancelId(null);
        if (targetAppt) setJustCancelledBanner(targetAppt);
        await loadBookings();
      }
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div dir="rtl" style={{ minHeight: '100dvh', background: '#f8fafc', paddingBottom: '5rem', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      {/* Sticky Apple Header */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          background: 'rgba(15, 23, 42, 0.96)',
          backdropFilter: 'blur(12px)',
          color: '#ffffff',
          padding: '0.8rem 0.9rem',
          boxShadow: '0 4px 16px rgba(15, 23, 42, 0.14)',
        }}
      >
        <div style={{ maxWidth: '580px', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
            <Link
              href="/home"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '11px',
                border: '1px solid rgba(255,255,255,0.18)',
                background: 'rgba(255,255,255,0.1)',
                color: '#ffffff',
                fontSize: '1rem',
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              🏠
            </Link>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: '0.98rem', whiteSpace: 'nowrap' }}>התורים והעסקים שלי</div>
              <div style={{ fontSize: '0.73rem', color: 'rgba(255,255,255,0.72)' }}>
                {upcomingCount === 1
                  ? 'תור 1 קרוב'
                  : upcomingCount > 1
                  ? `${upcomingCount} תורים קרובים`
                  : 'מרכז ההזמנות האישי שלך'}
              </div>
            </div>
          </div>
          <Link
            href="/calendar"
            style={{
              padding: '0.42rem 0.72rem',
              borderRadius: '999px',
              background: 'rgba(255,255,255,0.14)',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '0.75rem',
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            📅 ליומן האישי
          </Link>
        </div>
      </header>

      <main style={{ maxWidth: '580px', margin: '0 auto', padding: '0.95rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {justCancelledBanner && (
          <div
            style={{
              background: '#fffbeb',
              border: '1px solid #fcd34d',
              borderRadius: '16px',
              padding: '0.85rem 0.95rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 900, fontSize: '0.86rem', color: '#92400e' }}>
                ⏳ התור בוטל — ממתין לאישור צפייה מ-{justCancelledBanner.businessName}
              </span>
              <button
                type="button"
                onClick={() => setJustCancelledBanner(null)}
                style={{ border: 'none', background: 'transparent', color: '#92400e', fontWeight: 900, cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <div style={{ fontSize: '0.78rem', color: '#78350f', lineHeight: 1.4 }}>
              שלחנו התראה ל-{justCancelledBanner.businessName}. רוצה לזרז תגובה ולוודא שראה מיד?
            </div>
            {(justCancelledBanner.businessWhatsapp || justCancelledBanner.businessPhone) && (
              <a
                href={buildWhatsAppUrl(
                  justCancelledBanner.businessWhatsapp || justCancelledBanner.businessPhone || '',
                  `היי ${justCancelledBanner.businessName}, נאלצתי לבטל את התור שלי (${justCancelledBanner.serviceName}) ב-${formatHebrewDate(justCancelledBanner.date)} בשעה ${justCancelledBanner.startTime}. אשמח לאישור שראית 🙏`
                )}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: '0.6rem 0.85rem',
                  borderRadius: '12px',
                  background: '#16a34a',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  textDecoration: 'none',
                  textAlign: 'center',
                }}
              >
                💬 שלח הודעת ביטול בוואטסאפ ל-{justCancelledBanner.businessName}
              </a>
            )}
          </div>
        )}

        {/* Main 2-Tab Segmented Switcher */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', background: '#e2e8f0', padding: '3px', borderRadius: '13px', gap: '3px' }}>
          {[
            { id: 'bookings' as const, label: `📅 התורים שלי (${upcomingCount})` },
            { id: 'providers' as const, label: `⭐ העסקים שלי (${providers.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '0.52rem',
                borderRadius: '10px',
                border: 'none',
                background: activeTab === tab.id ? '#ffffff' : 'transparent',
                color: activeTab === tab.id ? '#0f172a' : '#475569',
                fontWeight: activeTab === tab.id ? 800 : 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
                boxShadow: activeTab === tab.id ? '0 1px 4px rgba(15,23,42,0.08)' : 'none',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>טוען את התורים שלך...</div>
        ) : !phone ? (
          <div style={{ background: '#ffffff', borderRadius: '18px', padding: '2rem 1.2rem', textAlign: 'center', border: '1px solid #e2e8f0', color: '#64748b' }}>
            <div style={{ fontSize: '2rem', marginBottom: '0.35rem' }}>📱</div>
            <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: '0.25rem' }}>יש להתחבר עם מספר טלפון</div>
            <div style={{ fontSize: '0.82rem' }}>כדי לראות את כל התורים שלך מבעלי המקצוע במקום אחד.</div>
          </div>
        ) : activeTab === 'bookings' ? (
          <>
            {/* Time Filter + Provider Filter */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', background: '#f1f5f9', padding: '2px', borderRadius: '10px' }}>
                {[
                  { id: 'upcoming' as const, label: 'קרובים' },
                  { id: 'past' as const, label: 'עבר / בוטלו' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTimeFilter(f.id)}
                    style={{
                      padding: '0.34rem 0.65rem',
                      borderRadius: '8px',
                      border: 'none',
                      background: timeFilter === f.id ? '#ffffff' : 'transparent',
                      color: timeFilter === f.id ? '#0f172a' : '#64748b',
                      fontWeight: 700,
                      fontSize: '0.76rem',
                      cursor: 'pointer',
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {providers.length > 1 && (
                <select
                  value={selectedProviderSlug}
                  onChange={(e) => setSelectedProviderSlug(e.target.value)}
                  style={{
                    padding: '0.36rem 0.65rem',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: '#0f172a',
                  }}
                >
                  <option value="all">כל בעלי המקצוע ({providers.length})</option>
                  {providers.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.businessName}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {filteredAppointments.length === 0 ? (
              <div style={{ background: '#ffffff', borderRadius: '18px', padding: '2rem 1.2rem', textAlign: 'center', border: '1px dashed #cbd5e1', color: '#64748b' }}>
                <div style={{ fontSize: '2rem', marginBottom: '0.3rem' }}>📅</div>
                <div style={{ fontWeight: 800, color: '#0f172a' }}>
                  {timeFilter === 'upcoming' ? 'אין לך תורים קרובים כרגע' : 'אין תורים קודמים'}
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                {filteredAppointments.map((a) => {
                  const catIcon = BUSINESS_CATEGORIES.find((c) => c.id === a.businessCategory)?.icon || '✨';
                  const wazeUrl = buildWazeUrl(a.businessAddress || '');
                  const waUrl = buildWhatsAppUrl(
                    a.businessWhatsapp || a.businessPhone || '',
                    `היי ${a.businessName}, לגבי התור שלי ב-${formatHebrewDate(a.date)} בשעה ${a.startTime}: `
                  );
                  const isCancelled = a.status === 'cancelled';
                  const isUpcoming = isAppointmentUpcoming(a.date, a.endTime, a.startTime, a.status);
                  const isPastCompleted = !isCancelled && !isUpcoming;

                  return (
                    <div
                      key={a.id}
                      style={{
                        background: '#ffffff',
                        borderRadius: '18px',
                        padding: '0.9rem',
                        border: isCancelled ? '1px solid #fecaca' : '1px solid #e2e8f0',
                        boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.6rem',
                        opacity: isCancelled ? 0.72 : 1,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <div
                          style={{
                            width: '42px',
                            height: '42px',
                            borderRadius: '12px',
                            background: '#0f172a',
                            color: '#ffffff',
                            overflow: 'hidden',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '1.25rem',
                            flexShrink: 0,
                          }}
                        >
                          {a.businessLogoUrl ? (
                            <img src={a.businessLogoUrl} alt={a.businessName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            catIcon
                          )}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 900, fontSize: '0.94rem', color: '#0f172a' }}>{a.businessName}</div>
                          <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                            {a.serviceName} • {formatDurationHebrew(a.durationMinutes)}
                            {a.price > 0 && a.showPricesPublicly !== false ? ` • ₪${a.price}` : ''}
                          </div>
                        </div>
                        {isCancelled ? (
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, background: '#fef2f2', color: '#dc2626', padding: '2px 8px', borderRadius: '999px' }}>
                            בוטל
                          </span>
                        ) : isPastCompleted ? (
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, background: '#f0fdf4', color: '#15803d', padding: '2px 8px', borderRadius: '999px' }}>
                            ✓ הסתיים
                          </span>
                        ) : null}
                      </div>

                      <div style={{ background: '#f8fafc', borderRadius: '12px', padding: '0.58rem 0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
                        <span style={{ fontWeight: 800, fontSize: '0.84rem', color: '#0f172a' }}>
                          📅 {formatHebrewDate(a.date)}
                        </span>
                        <span style={{ fontWeight: 900, fontSize: '0.92rem', color: '#1d4ed8', direction: 'ltr' }}>
                          {a.startTime}–{a.endTime}
                        </span>
                      </div>

                      {isCancelled && (
                        <div
                          style={{
                            background: a.cancellationAck ? '#f0fdf4' : '#fffbeb',
                            border: `1px solid ${a.cancellationAck ? '#bbf7d0' : '#fcd34d'}`,
                            borderRadius: '11px',
                            padding: '0.52rem 0.7rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.4rem',
                            fontSize: '0.76rem',
                            fontWeight: 800,
                            color: a.cancellationAck ? '#166534' : '#92400e',
                          }}
                        >
                          {a.cancellationAck ? (
                            <div>✅ {a.cancellationAck.acknowledgedByName} אישר/ה שראה את הביטול</div>
                          ) : a.cancelledBy === 'owner' ? (
                            <>
                              <div>⚠️ {a.businessName} ביטל את התור — אשר שראית כדי לעדכן אותו</div>
                              <button
                                type="button"
                                onClick={() => handleAcknowledgeCancellation(a)}
                                style={{
                                  alignSelf: 'flex-start',
                                  padding: '0.42rem 0.78rem',
                                  borderRadius: '10px',
                                  border: 'none',
                                  background: '#16a34a',
                                  color: '#ffffff',
                                  fontWeight: 800,
                                  fontSize: '0.76rem',
                                  cursor: 'pointer',
                                }}
                              >
                                ✅ הבנתי, התור בוטל
                              </button>
                            </>
                          ) : (
                            <>
                              <div>⏳ ממתין ש-{a.businessName} יאשר שראה את הביטול</div>
                              {(a.businessWhatsapp || a.businessPhone) && (
                                <a
                                  href={buildWhatsAppUrl(
                                    a.businessWhatsapp || a.businessPhone || '',
                                    `היי ${a.businessName}, ביטלתי את התור שלי (${a.serviceName}) ב-${formatHebrewDate(a.date)} בשעה ${a.startTime}. אשמח לאישור שראית 🙏`
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    alignSelf: 'flex-start',
                                    padding: '0.38rem 0.72rem',
                                    borderRadius: '9px',
                                    background: '#16a34a',
                                    color: '#ffffff',
                                    fontWeight: 800,
                                    fontSize: '0.74rem',
                                    textDecoration: 'none',
                                  }}
                                >
                                  💬 שלח תזכורת ביטול בוואטסאפ
                                </a>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {isUpcoming && a.date === todayIso && (a.liveDelayMinutes || 0) > 0 && (
                        <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e', borderRadius: '10px', padding: '0.45rem 0.65rem', fontSize: '0.76rem', fontWeight: 800 }}>
                          ⏱️ עדכון חי מהעסק: יש עיכוב של כ-{a.liveDelayMinutes} דקות היום.
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveRoomProvider({
                              spaceId: a.spaceId,
                              businessName: a.businessName,
                              logoUrl: a.businessLogoUrl,
                              phone: a.businessWhatsapp || a.businessPhone,
                            })
                          }
                          style={{ ...actionPill('#eef2ff', '#4338ca'), border: 'none', cursor: 'pointer' }}
                        >
                          🤝 חדר אישי
                        </button>
                        {wazeUrl && isUpcoming && (
                          <a href={wazeUrl} target="_blank" rel="noopener noreferrer" style={actionPill('#e0f2fe', '#0369a1')}>
                            🚗 Waze
                          </a>
                        )}
                        {waUrl && (
                          <a href={waUrl} target="_blank" rel="noopener noreferrer" style={actionPill('#dcfce7', '#15803d')}>
                            💬 וואטסאפ
                          </a>
                        )}
                        <Link href={`/b/${a.slug}?returnTo=/my-bookings`} style={actionPill('#eff6ff', '#1d4ed8')}>
                          📅 קבע נוסף
                        </Link>
                        {isUpcoming && confirmCancelId !== a.id && (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(a.id)}
                            style={{ ...actionPill('#fef2f2', '#dc2626'), border: 'none', cursor: 'pointer' }}
                          >
                            בטל תור
                          </button>
                        )}
                      </div>

                      {/* Inline Apple Confirmation (Zero `window.confirm` — Rule 22!) */}
                      {confirmCancelId === a.id && (
                        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '12px', padding: '0.65rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                          <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#991b1b' }}>
                            בטוח שברצונך לבטל את התור אצל {a.businessName}?
                          </div>
                          <div style={{ display: 'flex', gap: '0.4rem' }}>
                            <button
                              type="button"
                              disabled={cancellingId === a.id}
                              onClick={() => handleCancelBooking(a.id)}
                              style={{ flex: 1, padding: '0.48rem', borderRadius: '9px', border: 'none', background: '#dc2626', color: '#ffffff', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
                            >
                              {cancellingId === a.id ? 'מבטל...' : 'כן, בטל תור'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(null)}
                              style={{ flex: 1, padding: '0.48rem', borderRadius: '9px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#334155', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}
                            >
                              לא, השאר
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          /* TAB 2: My Providers (`⭐ העסקים שלי` — 2-Tap Re-book + foundation for 1-on-1 private client rooms!) */
          providers.length === 0 ? (
            <div style={{ background: '#ffffff', borderRadius: '18px', padding: '2rem 1.2rem', textAlign: 'center', border: '1px dashed #cbd5e1', color: '#64748b' }}>
              <div style={{ fontSize: '2rem', marginBottom: '0.3rem' }}>⭐</div>
              <div style={{ fontWeight: 800, color: '#0f172a' }}>עדיין לא קבעת תור אצל בעלי מקצוע</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {providers.map((p) => {
                const catIcon = BUSINESS_CATEGORIES.find((c) => c.id === p.category)?.icon || '✨';
                const isMyBusiness = Boolean(user?.id && p.ownerId && user.id === p.ownerId);
                const waUrl = buildWhatsAppUrl(p.whatsapp || p.phone || '', `היי ${p.businessName}, `);
                return (
                  <div
                    key={p.slug}
                    style={{
                      background: '#ffffff',
                      borderRadius: '18px',
                      padding: '0.9rem',
                      border: isMyBusiness ? '1.5px solid #bfdbfe' : '1px solid #e2e8f0',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.6rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                      <div
                        style={{
                          width: '46px',
                          height: '46px',
                          borderRadius: '13px',
                          background: '#0f172a',
                          color: '#ffffff',
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.35rem',
                          flexShrink: 0,
                        }}
                      >
                        {p.logoUrl ? (
                          <img src={p.logoUrl} alt={p.businessName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          catIcon
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 900, fontSize: '0.96rem', color: '#0f172a' }}>{p.businessName}</span>
                          {isMyBusiness && (
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                background: '#eff6ff',
                                color: '#1d4ed8',
                                border: '1px solid #bfdbfe',
                                padding: '2px 7px',
                                borderRadius: '999px',
                              }}
                            >
                              👑 העסק שלי
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                          {isMyBusiness
                            ? 'אתה בעל העסק — לחץ לניהול היומן או לקביעת תור ללקוח'
                            : p.nextBookingDate
                            ? `תור קרוב: ${formatHebrewDate(p.nextBookingDate)} • ${p.nextBookingTime}`
                            : `${p.totalBookings} ביקורים`}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                      {isMyBusiness ? (
                        <>
                          <Link
                            href={`/space/${p.spaceId}`}
                            style={{
                              flex: 1,
                              minWidth: '125px',
                              padding: '0.58rem 0.7rem',
                              borderRadius: '11px',
                              background: '#0f172a',
                              color: '#ffffff',
                              fontWeight: 800,
                              fontSize: '0.8rem',
                              textDecoration: 'none',
                              textAlign: 'center',
                            }}
                          >
                            🏪 לניהול העסק
                          </Link>
                          <Link
                            href={`/b/${p.slug}?returnTo=/my-bookings`}
                            style={{
                              flex: 1,
                              minWidth: '125px',
                              padding: '0.58rem 0.7rem',
                              borderRadius: '11px',
                              background: '#2563eb',
                              color: '#ffffff',
                              fontWeight: 800,
                              fontSize: '0.8rem',
                              textDecoration: 'none',
                              textAlign: 'center',
                            }}
                          >
                            📅 קבע תור ללקוח
                          </Link>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveRoomProvider({
                                spaceId: p.spaceId,
                                businessName: p.businessName,
                                logoUrl: p.logoUrl,
                                phone: p.whatsapp || p.phone,
                              })
                            }
                            style={{
                              flex: 1,
                              minWidth: '125px',
                              padding: '0.58rem 0.7rem',
                              borderRadius: '11px',
                              border: 'none',
                              background: '#0f172a',
                              color: '#ffffff',
                              fontWeight: 800,
                              fontSize: '0.8rem',
                              cursor: 'pointer',
                            }}
                          >
                            🤝 חדר אישי{p.roomItemCount ? ` (${p.roomItemCount})` : ''}
                          </button>
                          <Link
                            href={`/b/${p.slug}?returnTo=/my-bookings`}
                            style={{
                              flex: 1,
                              minWidth: '105px',
                              padding: '0.58rem 0.7rem',
                              borderRadius: '11px',
                              background: '#2563eb',
                              color: '#ffffff',
                              fontWeight: 800,
                              fontSize: '0.8rem',
                              textDecoration: 'none',
                              textAlign: 'center',
                            }}
                          >
                            📅 קבע תור
                          </Link>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                padding: '0.58rem 0.85rem',
                                borderRadius: '11px',
                                background: '#dcfce7',
                                color: '#15803d',
                                fontWeight: 800,
                                fontSize: '0.8rem',
                                textDecoration: 'none',
                              }}
                            >
                              💬 וואטסאפ
                            </a>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </main>

      {activeRoomProvider && phone && (
        <ClientPrivateRoomModal
          spaceId={activeRoomProvider.spaceId}
          businessName={activeRoomProvider.businessName}
          businessLogoUrl={activeRoomProvider.logoUrl}
          clientName={user?.realName || user?.nickname || 'אני'}
          clientPhone={phone}
          viewerRole="client"
          viewerPhone={phone}
          actorName={user?.realName || user?.nickname || 'הלקוח'}
          otherPartyPhone={activeRoomProvider.phone}
          onClose={() => setActiveRoomProvider(null)}
        />
      )}

      {pendingOwnerCancelAck && (
        <BookingCancellationAckPopup
          appointment={pendingOwnerCancelAck}
          viewerRole="client"
          otherPartyName={pendingOwnerCancelAck.businessName}
          otherPartyPhone={pendingOwnerCancelAck.businessWhatsapp || pendingOwnerCancelAck.businessPhone}
          onAcknowledge={() => handleAcknowledgeCancellation(pendingOwnerCancelAck)}
          onDismissLater={() =>
            setDismissedCancelAckIds((prev) => ({ ...prev, [pendingOwnerCancelAck.id]: true }))
          }
        />
      )}
    </div>
  );
}

function actionPill(bg: string, color: string): React.CSSProperties {
  return {
    padding: '0.4rem 0.68rem',
    borderRadius: '10px',
    background: bg,
    color,
    fontWeight: 800,
    fontSize: '0.76rem',
    textDecoration: 'none',
  };
}
