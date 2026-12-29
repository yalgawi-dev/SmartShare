'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/app/context/AuthContext';
import type { BookingAppointment, BookingBusinessProfile, BookingService, CrmClient } from '@/types/booking';
import {
  buildCustomerDaySchedule,
  buildWazeUrl,
  buildWhatsAppUrl,
  formatHebrewDate,
  formatHebrewMonthYear,
  getNextDays,
  resolveDaySchedule,
  toLocalIsoDate,
  validateIsraeliPhone,
  type OccupiedSlot,
} from '@/utils/bookingSlots';
import { BUSINESS_CATEGORIES, resolveClientServicePrice } from '@/types/booking';
import BookingMonthPicker from './BookingMonthPicker';

interface PublicBookingFlowProps {
  slug: string;
  embedMode?: boolean;
  returnTo?: string;
}

const CLIENT_STORAGE_KEY = 'myspace_booking_client_v1';

/**
 * Standalone 3-Tap Apple Public Booking Engine (`/b/[slug]` & `?embed=1`).
 */
export default function PublicBookingFlow({ slug, embedMode = false, returnTo = '' }: PublicBookingFlowProps) {
  const { user } = useAuth();
  const [profile, setProfile] = useState<BookingBusinessProfile | null>(null);
  const [occupiedSlots, setOccupiedSlots] = useState<OccupiedSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // 3-step selection state
  const [selectedService, setSelectedService] = useState<BookingService | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('any');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [showOccupiedBlocks, setShowOccupiedBlocks] = useState(false);
  const [tappedOccupiedTime, setTappedOccupiedTime] = useState<string | null>(null);

  // Client details (auto-filled from verified MySpace account OR remembered for 2-tap return visits!)
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [backupPhone, setBackupPhone] = useState('');
  const [showBackupPhone, setShowBackupPhone] = useState(false);
  const [personalCustomPrices, setPersonalCustomPrices] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmedAppt, setConfirmedAppt] = useState<BookingAppointment | null>(null);

  // Waitlist form state ("לא מצאת שעה מתאימה?")
  const [showWaitlistForm, setShowWaitlistForm] = useState(false);
  const [wlWindow, setWlWindow] = useState<'morning' | 'noon' | 'evening' | 'any'>('any');
  const [wlNote, setWlNote] = useState('');
  const [wlSaving, setWlSaving] = useState(false);
  const [wlError, setWlError] = useState<string | null>(null);
  const [wlJoined, setWlJoined] = useState(false);

  // Monthly calendar jump picker + dynamic 14-day horizontal strip anchor
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [stripStartIso, setStripStartIso] = useState<string>('');

  // Owner-Aware Mode (when business owner opens `/b/[slug]` directly or from `/my-bookings`)
  const [ownerPreviewAsClient, setOwnerPreviewAsClient] = useState(false);
  const [crmClients, setCrmClients] = useState<CrmClient[]>([]);
  const [crmSearch, setCrmSearch] = useState('');

  const isBusinessOwner = Boolean(user?.id && profile?.ownerId && user.id === profile.ownerId);
  const isOwnerMode = isBusinessOwner && !ownerPreviewAsClient;
  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);

  const upcomingDays = useMemo(() => getNextDays(14, stripStartIso || undefined), [stripStartIso]);

  // Load CRM clients list ONLY when verified owner is booking for a client
  useEffect(() => {
    if (!isOwnerMode || !profile?.spaceId) return;
    let cancelled = false;
    fetch(`/api/booking/clients?spaceId=${encodeURIComponent(profile.spaceId)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.clients)) {
          setCrmClients(data.clients);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOwnerMode, profile?.spaceId]);

  // Clear owner's own auto-filled identity when entering Owner Mode so they don't accidentally book themselves!
  const prevOwnerModeRef = useRef<boolean>(false);
  useEffect(() => {
    if (isOwnerMode && !prevOwnerModeRef.current) {
      setClientName('');
      setClientPhone('');
      setBackupPhone('');
      setNotes('');
    } else if (!isOwnerMode && prevOwnerModeRef.current) {
      if (user?.realName) setClientName(user.realName);
      if (user?.phone) setClientPhone(user.phone);
    }
    prevOwnerModeRef.current = isOwnerMode;
  }, [isOwnerMode, user?.realName, user?.phone]);

  // Auto-fill ONCE from verified logged-in MySpace profile first, fallback to localStorage
  // (NEVER auto-fill when the logged-in user IS the business owner booking for a client!)
  const hasAutoFilledUserRef = useRef(false);
  useEffect(() => {
    if (hasAutoFilledUserRef.current || isOwnerMode) return;
    if (user?.realName || user?.phone) {
      hasAutoFilledUserRef.current = true;
      if (user?.realName) setClientName((prev) => prev || user.realName);
      if (user?.phone) setClientPhone((prev) => prev || user.phone || '');
    }
  }, [user?.realName, user?.phone, isOwnerMode]);

  useEffect(() => {
    if (isOwnerMode) return;
    try {
      const saved = localStorage.getItem(CLIENT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.name && !user?.realName) setClientName(parsed.name);
        if (parsed?.phone && !user?.phone) setClientPhone(parsed.phone);
      }
    } catch {
      // ignore storage errors in restricted iframes
    }
  }, [user?.realName, user?.phone, isOwnerMode]);

  const fetchProfile = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/booking/profile?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data?.profile) {
        throw new Error(data?.error || 'העסק לא נמצא או שהקישור אינו פעיל');
      }
      const p = data.profile as BookingBusinessProfile;
      setProfile(p);
      setOccupiedSlots(Array.isArray(data.occupiedSlots) ? data.occupiedSlots : []);

      // Auto-select first active service immediately so Step 2 (date + hourly tiles toggle) is visible right away!
      const activeServices = (p.services || []).filter((s) => s.active !== false);
      if (activeServices.length >= 1) {
        setSelectedService(activeServices[0]);
      }

      // Auto-select first open day (respecting holidays & special dates!)
      const firstOpenDay = upcomingDays.find(
        (d) =>
          resolveDaySchedule({
            dateIso: d.iso,
            workingHours: p.workingHours,
            holidayMode: p.holidayMode,
            holidayRules: p.holidayRules,
            holidayEveHours: p.holidayEveHours,
            specialDates: p.specialDates,
          }).enabled
      );
      if (firstOpenDay) {
        setSelectedDate(firstOpenDay.iso);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'שגיאה בטעינת דף העסק');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (slug) fetchProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  // Privacy-safe personal price lookup: ONLY fetches customPrices for THIS verified phone!
  useEffect(() => {
    if (!profile?.slug || !clientPhone) {
      setPersonalCustomPrices({});
      return;
    }
    const check = validateIsraeliPhone(clientPhone);
    if (!check.valid) return;

    let cancelled = false;
    fetch('/api/booking/client-price', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: profile.slug, phone: check.normalized }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.customPrices && typeof data.customPrices === 'object') {
          setPersonalCustomPrices(data.customPrices);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [profile?.slug, clientPhone]);

  const minServiceDuration = useMemo(() => {
    const active = (profile?.services || []).filter((s) => s.active !== false);
    if (active.length === 0) return 30;
    return Math.min(...active.map((s) => Math.max(15, Number(s.durationMinutes) || 30)));
  }, [profile?.services]);

  const activeStaffMembers = useMemo(
    () => (profile?.staffMembers || []).filter((m) => m && m.active),
    [profile?.staffMembers]
  );

  const selectedStaffMember = useMemo(
    () => (selectedStaffId === 'any' ? null : activeStaffMembers.find((m) => m.id === selectedStaffId) || null),
    [selectedStaffId, activeStaffMembers]
  );

  const scopedOccupiedSlots = useMemo(() => {
    if (!selectedStaffMember) return occupiedSlots;
    return occupiedSlots.filter(
      (s) => s.kind === 'blocked' || !s.staffId || s.staffId === selectedStaffMember.id
    );
  }, [occupiedSlots, selectedStaffMember]);

  const customerDaySchedule = useMemo(() => {
    if (!profile || !selectedService || !selectedDate) {
      return { availableStarts: [], occupiedBlocks: [] };
    }
    return buildCustomerDaySchedule({
      dateIso: selectedDate,
      workingHours: profile.workingHours,
      holidayMode: profile.holidayMode,
      holidayRules: profile.holidayRules,
      holidayEveHours: profile.holidayEveHours,
      specialDates: profile.specialDates,
      durationMinutes: selectedService.durationMinutes,
      bufferMinutes: profile.bufferMinutes || 0,
      occupiedSlots: scopedOccupiedSlots,
      gapPolicy: profile.gapPolicy || 'smart_gap_free',
      minServiceDuration,
    });
  }, [profile, selectedService, selectedDate, scopedOccupiedSlots, minServiceDuration]);

  const handleJoinWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !selectedService || !selectedDate) return;
    if (!clientName.trim() || !clientPhone.trim()) {
      setWlError('נא להזין שם מלא ומספר טלפון כדי שבעל העסק יוכל לחזור אליך.');
      return;
    }
    const phoneCheck = validateIsraeliPhone(clientPhone);
    if (!phoneCheck.valid) {
      setWlError(phoneCheck.error || 'מספר טלפון אינו תקין');
      return;
    }
    setWlSaving(true);
    setWlError(null);
    try {
      const res = await fetch('/api/booking/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: profile.slug,
          serviceId: selectedService.id,
          preferredDate: selectedDate,
          preferredWindow: wlWindow,
          clientName: clientName.trim(),
          clientPhone: phoneCheck.normalized,
          notes: wlNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'שגיאה ברישום להמתנה');
      setWlJoined(true);
      setShowWaitlistForm(false);
      setWlNote('');
    } catch (err: any) {
      setWlError(err?.message || 'שגיאה');
    } finally {
      setWlSaving(false);
    }
  };

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !selectedService || !selectedDate || !selectedTime) return;
    if (!clientName.trim() || !clientPhone.trim()) {
      setSubmitError('נא להזין שם מלא ומספר טלפון');
      return;
    }
    const phoneCheck = validateIsraeliPhone(clientPhone);
    if (!phoneCheck.valid) {
      setSubmitError(phoneCheck.error || 'מספר טלפון אינו תקין');
      return;
    }
    if (!isOwnerMode && !agreedTerms) {
      setSubmitError('נא לאשר את תנאי השימוש כדי לקבוע תור');
      return;
    }

    const combinedNotes = [
      notes.trim(),
      backupPhone.trim() ? `טלפון גיבוי: ${backupPhone.trim()}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/booking/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: profile.slug,
          serviceId: selectedService.id,
          ...(selectedStaffMember ? { staffId: selectedStaffMember.id, staffName: selectedStaffMember.name } : {}),
          date: selectedDate,
          startTime: selectedTime,
          clientName: clientName.trim(),
          clientPhone: phoneCheck.normalized,
          notes: combinedNotes,
          source: isOwnerMode ? 'manual' : embedMode ? 'embed' : 'public_link',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'לא ניתן היה לקבוע את התור');
      }
      if (!isOwnerMode) {
        try {
          localStorage.setItem(
            CLIENT_STORAGE_KEY,
            JSON.stringify({ name: clientName.trim(), phone: clientPhone.trim() })
          );
        } catch {
          // ignore
        }
      }
      setConfirmedAppt(data.appointment);
    } catch (err: any) {
      setSubmitError(err?.message || 'שגיאה בקביעת התור');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div dir="rtl" style={{ padding: '3rem 1rem', textAlign: 'center', color: '#64748b', fontFamily: 'system-ui, sans-serif' }}>
        טוען יומן תורים...
      </div>
    );
  }

  if (loadError || !profile) {
    return (
      <div dir="rtl" style={{ padding: '3rem 1.25rem', textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>📅</div>
        <h2 style={{ margin: '0 0 0.5rem', color: '#0f172a' }}>העמוד לא נמצא</h2>
        <p style={{ color: '#64748b', fontSize: '0.92rem' }}>{loadError || 'הקישור אינו תקין או שהעסק טרם פורסם.'}</p>
      </div>
    );
  }

  const categoryMeta = BUSINESS_CATEGORIES.find((c) => c.id === profile.category) || BUSINESS_CATEGORIES[0];
  const activeServices = (profile.services || []).filter((s) => s.active !== false);
  const wazeUrl = buildWazeUrl(profile.address);
  const waUrl = buildWhatsAppUrl(profile.whatsapp || profile.phone, `שלום ${profile.businessName}, `);

  // Success Confirmation Screen
  if (confirmedAppt) {
    const isPending = confirmedAppt.status === 'pending';
    return (
      <div
        dir="rtl"
        style={{
          minHeight: embedMode ? 'auto' : '100dvh',
          background: embedMode ? 'transparent' : '#f8fafc',
          padding: embedMode ? '0.5rem' : '1.5rem 1rem',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div
          style={{
            maxWidth: '480px',
            margin: '0 auto',
            background: '#ffffff',
            borderRadius: '24px',
            padding: '1.8rem 1.4rem',
            boxShadow: '0 10px 30px rgba(15, 23, 42, 0.08)',
            textAlign: 'center',
            border: '1px solid #e2e8f0',
          }}
        >
          <div style={{ fontSize: '3rem', marginBottom: '0.4rem' }}>{isPending ? '⏳' : '✅'}</div>
          <h1 style={{ margin: '0 0 0.35rem', fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>
            {isOwnerMode
              ? `התור נקבע עבור ${confirmedAppt.clientName}!`
              : isPending
              ? 'בקשת התור נשלחה לאישור'
              : 'התור שלך אושר!'}
          </h1>
          <p style={{ margin: '0 0 1.25rem', color: '#64748b', fontSize: '0.9rem' }}>
            {profile.businessName} • {confirmedAppt.serviceName}
          </p>

          <div
            style={{
              background: '#f8fafc',
              borderRadius: '16px',
              padding: '1rem',
              border: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.4rem',
              marginBottom: '1.25rem',
              textAlign: 'right',
            }}
          >
            {isOwnerMode && (
              <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.92rem' }}>
                👤 לקוח: {confirmedAppt.clientName} ({confirmedAppt.clientPhone})
              </div>
            )}
            <div style={{ fontWeight: 700, color: '#0f172a' }}>
              📅 {formatHebrewDate(confirmedAppt.date)} ({formatHebrewMonthYear(confirmedAppt.date)})
            </div>
            <div style={{ fontWeight: 700, color: '#2563eb', fontSize: '1.05rem' }}>
              🕒 {confirmedAppt.startTime} – {confirmedAppt.endTime} ({confirmedAppt.durationMinutes} דק׳)
            </div>
            {confirmedAppt.price > 0 && (isOwnerMode || profile.showPricesPublicly !== false) && (
              <div style={{ color: '#334155', fontSize: '0.88rem' }}>💳 מחיר שירות: ₪{confirmedAppt.price}</div>
            )}
            {profile.address && !isOwnerMode && (
              <div style={{ color: '#475569', fontSize: '0.86rem' }}>📍 {profile.address}</div>
            )}
          </div>

          {isOwnerMode ? (
            <>
              <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                {confirmedAppt.clientPhone && (
                  <a
                    href={buildWhatsAppUrl(
                      confirmedAppt.clientPhone,
                      `היי ${confirmedAppt.clientName}, קבעתי לך תור ל-${confirmedAppt.serviceName} אצל ${profile.businessName} בתאריך ${formatHebrewDate(confirmedAppt.date)} בשעה ${confirmedAppt.startTime} 📅✨`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      flex: 1,
                      minWidth: '150px',
                      padding: '0.78rem 1rem',
                      borderRadius: '14px',
                      background: '#16a34a',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                      textDecoration: 'none',
                    }}
                  >
                    💬 שלח אישור ללקוח בוואטסאפ
                  </a>
                )}
              </div>
              <Link
                href={`/space/${profile.spaceId}`}
                style={{
                  display: 'block',
                  marginTop: '0.75rem',
                  padding: '0.72rem 1rem',
                  borderRadius: '14px',
                  background: '#0f172a',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  textDecoration: 'none',
                }}
              >
                🏪 לניהול העסק והיומן
              </Link>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                {wazeUrl && (
                  <a
                    href={wazeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      flex: 1,
                      minWidth: '130px',
                      padding: '0.78rem 1rem',
                      borderRadius: '14px',
                      background: '#0ea5e9',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                      textDecoration: 'none',
                    }}
                  >
                    🚗 נווט ב-Waze
                  </a>
                )}
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      flex: 1,
                      minWidth: '130px',
                      padding: '0.78rem 1rem',
                      borderRadius: '14px',
                      background: '#16a34a',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                      textDecoration: 'none',
                    }}
                  >
                    💬 הודעה לעסק
                  </a>
                )}
              </div>

              <Link
                href="/my-bookings"
                style={{
                  display: 'block',
                  marginTop: '0.75rem',
                  padding: '0.72rem 1rem',
                  borderRadius: '14px',
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  color: '#1d4ed8',
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  textDecoration: 'none',
                }}
              >
                📅 לכל התורים שלי (נהל / בטל תור)
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setConfirmedAppt(null);
              setSelectedTime('');
              if (isOwnerMode) {
                setClientName('');
                setClientPhone('');
                setNotes('');
              }
              fetchProfile();
            }}
            style={{
              marginTop: '1rem',
              background: 'none',
              border: 'none',
              color: '#64748b',
              fontSize: '0.84rem',
              textDecoration: 'underline',
              cursor: 'pointer',
            }}
          >
            {isOwnerMode ? '➕ קבע תור נוסף ללקוח' : 'קבע תור נוסף'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      style={{
        minHeight: embedMode ? 'auto' : '100dvh',
        background: embedMode ? 'transparent' : 'linear-gradient(180deg, #f8fafc 0%, #eef2f7 100%)',
        padding: embedMode ? '0.4rem' : '0 0.9rem 6rem',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      {/* Apple Frosted-Glass Sticky Business Identity Bar (ALWAYS reminds client WHO they are booking with + exact Return button!) */}
      {!embedMode && (
        <div
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 35,
            margin: '0 -0.9rem 0.85rem',
            padding: '0.62rem 0.9rem 0.62rem 4.3rem',
            background: 'rgba(255, 255, 255, 0.92)',
            backdropFilter: 'blur(14px)',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <div
            style={{
              maxWidth: '520px',
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: '#0f172a',
                  color: '#ffffff',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.05rem',
                  flexShrink: 0,
                }}
              >
                {profile.logoUrl ? (
                  <img src={profile.logoUrl} alt={profile.businessName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  categoryMeta.icon
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: isOwnerMode ? '#1d4ed8' : '#64748b' }}>
                  {isOwnerMode ? '👑 קביעת תור ללקוח • בעל העסק' : 'קביעת תור אצל'}
                </div>
                <div
                  style={{
                    fontWeight: 900,
                    fontSize: '0.92rem',
                    color: '#0f172a',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {profile.businessName}
                </div>
              </div>
            </div>

            {returnTo ? (
              <Link
                href={returnTo}
                style={{
                  padding: '0.38rem 0.65rem',
                  borderRadius: '999px',
                  background: '#0f172a',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.74rem',
                  textDecoration: 'none',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                ← חזרה
              </Link>
            ) : (
              user?.phone && (
                <Link
                  href="/my-bookings"
                  style={{
                    padding: '0.4rem 0.68rem',
                    borderRadius: '999px',
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    fontWeight: 800,
                    fontSize: '0.74rem',
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  📅 התורים שלי
                </Link>
              )
            )}
          </div>
        </div>
      )}

      <div style={{ maxWidth: '520px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        {/* Owner Mode Command Bar (ONLY visible to the verified business owner!) */}
        {isBusinessOwner && !embedMode && (
          <div
            style={{
              background: isOwnerMode ? '#eff6ff' : '#fefce8',
              border: isOwnerMode ? '1.5px solid #93c5fd' : '1.5px solid #fde047',
              borderRadius: '16px',
              padding: '0.7rem 0.9rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 800, color: isOwnerMode ? '#1e40af' : '#854d0e' }}>
              {isOwnerMode
                ? '👑 מצב בעל עסק — קובע תור עבור לקוח'
                : '👁️ תצוגה מקדימה כלקוח'}
            </div>
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              <Link
                href={`/space/${profile.spaceId}`}
                style={{
                  padding: '0.35rem 0.68rem',
                  borderRadius: '999px',
                  background: '#0f172a',
                  color: '#ffffff',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
              >
                🏪 לניהול העסק
              </Link>
              <button
                type="button"
                onClick={() => setOwnerPreviewAsClient((v) => !v)}
                style={{
                  padding: '0.35rem 0.68rem',
                  borderRadius: '999px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#334155',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {isOwnerMode ? '👁️ צפה כלקוח' : '👑 חזור למצב בעל עסק'}
              </button>
            </div>
          </div>
        )}

        {/* Clean Business Header Card (shows real Business Logo or Category Icon) */}
        <header
          style={{
            background: '#0f172a',
            color: '#ffffff',
            borderRadius: '22px',
            padding: embedMode ? '1rem 1.15rem' : '1.2rem 1.2rem',
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.14)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '52px',
                height: '52px',
                borderRadius: '15px',
                background: 'rgba(255,255,255,0.14)',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.6rem',
                flexShrink: 0,
                border: profile.logoUrl ? '1.5px solid rgba(255,255,255,0.3)' : 'none',
              }}
            >
              {profile.logoUrl ? (
                <img src={profile.logoUrl} alt={profile.businessName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                categoryMeta.icon
              )}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, lineHeight: 1.2 }}>
                {profile.businessName}
              </h1>
              {profile.tagline && (
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'rgba(255,255,255,0.78)' }}>
                  {profile.tagline}
                </p>
              )}
            </div>
          </div>

          {/* Quick Contact / Navigation Pills (hidden in Owner Mode so owner doesn't message themselves!) */}
          {!isOwnerMode && (wazeUrl || waUrl || profile.websiteUrl) && (
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.85rem' }}>
              {wazeUrl && (
                <a
                  href={wazeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    padding: '0.38rem 0.75rem',
                    borderRadius: '999px',
                    background: 'rgba(56, 189, 248, 0.2)',
                    color: '#e0f2fe',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    textDecoration: 'none',
                  }}
                >
                  📍 Waze • {profile.address}
                </a>
              )}
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    padding: '0.38rem 0.75rem',
                    borderRadius: '999px',
                    background: 'rgba(34, 197, 94, 0.22)',
                    color: '#dcfce7',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    textDecoration: 'none',
                  }}
                >
                  💬 וואטסאפ
                </a>
              )}
            </div>
          )}
        </header>

        {/* Live Delay Alert Banner (only shown when provider reports a delay!) */}
        {profile.liveDelayMinutes > 0 && (
          <div
            style={{
              background: '#fffbeb',
              border: '1px solid #fcd34d',
              color: '#92400e',
              borderRadius: '16px',
              padding: '0.75rem 1rem',
              fontSize: '0.86rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span>⏱️</span>
            <span>עדכון חי מהעסק: כרגע יש עיכוב משוער של כ-{profile.liveDelayMinutes} דקות. תודה על הסבלנות!</span>
          </div>
        )}

        {/* STEP 1: Choose Service */}
        <section
          style={{
            background: '#ffffff',
            borderRadius: '20px',
            padding: '1rem',
            border: '1px solid #e2e8f0',
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a', marginBottom: '0.65rem' }}>
            1. בחר שירות
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {activeServices.map((srv) => {
              const isSelected = selectedService?.id === srv.id;
              return (
                <button
                  key={srv.id}
                  type="button"
                  onClick={() => {
                    setSelectedService(srv);
                    setSelectedTime('');
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'right',
                    padding: '0.85rem 1rem',
                    borderRadius: '14px',
                    border: isSelected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                    background: isSelected ? '#eff6ff' : '#f8fafc',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.94rem', color: '#0f172a' }}>{srv.name}</div>
                    <div style={{ fontSize: '0.8rem', color: '#64748b' }}>⏱️ {srv.durationMinutes} דקות</div>
                  </div>
                  {(() => {
                    const resolvedPrice = resolveClientServicePrice(srv, personalCustomPrices);
                    const canShowPrice = resolvedPrice.isCustom || profile.showPricesPublicly !== false;
                    if (!canShowPrice || resolvedPrice.price <= 0) return null;
                    return (
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontWeight: 800, fontSize: '0.98rem', color: resolvedPrice.isCustom ? '#7e22ce' : '#1d4ed8' }}>
                          ₪{resolvedPrice.price}
                        </div>
                        {resolvedPrice.isCustom && (
                          <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#7e22ce' }}>מחיר אישי</div>
                        )}
                      </div>
                    );
                  })()}
                </button>
              );
            })}
          </div>
        </section>

        {/* Optional Multi-Staff Picker (ONLY shown when business has 2+ active staff / substitutes — zero clutter for solo owners!) */}
        {activeStaffMembers.length >= 2 && (
          <section
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              padding: '0.9rem 1rem',
              border: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>
              👥 בחר נותן שירות
            </div>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setSelectedStaffId('any');
                  setSelectedTime('');
                }}
                style={{
                  padding: '0.44rem 0.82rem',
                  borderRadius: '999px',
                  border: selectedStaffId === 'any' ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                  background: selectedStaffId === 'any' ? '#eff6ff' : '#ffffff',
                  color: selectedStaffId === 'any' ? '#1d4ed8' : '#334155',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                ✨ כל אחד פנוי
              </button>
              {activeStaffMembers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSelectedStaffId(m.id);
                    setSelectedTime('');
                  }}
                  style={{
                    padding: '0.44rem 0.82rem',
                    borderRadius: '999px',
                    border: selectedStaffId === m.id ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                    background: selectedStaffId === m.id ? '#eff6ff' : '#ffffff',
                    color: selectedStaffId === m.id ? '#1d4ed8' : '#334155',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  👤 {m.name}{m.isSubstitute ? ' (מחליף)' : ''}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* STEP 2: Choose Day & Available Slot */}
        {selectedService && (
          <section
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              padding: '1rem',
              border: '1px solid #e2e8f0',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.55rem', flexWrap: 'wrap' }}>
              <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>
                2. בחר יום ושעה
              </div>
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b' }}>
                ⏱️ {selectedService.durationMinutes} דק׳
              </span>
            </div>

            {/* Clear Time Orientation Bar: Active Month + Year + Monthly Calendar Jump Picker */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.45rem',
                marginBottom: '0.6rem',
                padding: '0.45rem 0.65rem',
                borderRadius: '12px',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <span style={{ fontWeight: 900, fontSize: '0.88rem', color: '#0f172a' }}>
                  🗓️ {formatHebrewMonthYear(selectedDate || todayIso)}
                </span>
                {stripStartIso && stripStartIso > todayIso && (
                  <button
                    type="button"
                    onClick={() => {
                      setStripStartIso('');
                      setSelectedDate(todayIso);
                      setSelectedTime('');
                    }}
                    style={{
                      padding: '0.2rem 0.5rem',
                      borderRadius: '999px',
                      border: '1px solid #bfdbfe',
                      background: '#eff6ff',
                      color: '#1d4ed8',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    ↩ חזור להיום
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowMonthPicker((v) => !v)}
                style={{
                  padding: '0.32rem 0.65rem',
                  borderRadius: '10px',
                  border: showMonthPicker ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                  background: showMonthPicker ? '#2563eb' : '#ffffff',
                  color: showMonthPicker ? '#ffffff' : '#1d4ed8',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {showMonthPicker ? '✕ סגור לוח שנה' : '📅 בחר בלוח שנה'}
              </button>
            </div>

            {showMonthPicker && (
              <BookingMonthPicker
                profile={profile}
                selectedDate={selectedDate || todayIso}
                onSelectDate={(iso) => {
                  setSelectedDate(iso);
                  setSelectedTime('');
                  setTappedOccupiedTime(null);
                  // If jumped outside the current 14-day strip, anchor the strip cleanly around the chosen date
                  const inCurrentStrip = upcomingDays.some((d) => d.iso === iso);
                  if (!inCurrentStrip) {
                    setStripStartIso(iso > todayIso ? iso : '');
                  }
                }}
                onClose={() => setShowMonthPicker(false)}
              />
            )}

            {/* Horizontal Day Strip */}
            <div
              style={{
                display: 'flex',
                gap: '0.45rem',
                overflowX: 'auto',
                paddingBottom: '0.45rem',
                marginBottom: '0.75rem',
              }}
            >
              {upcomingDays.map((d) => {
                const resolved = resolveDaySchedule({
                  dateIso: d.iso,
                  workingHours: profile.workingHours,
                  holidayMode: profile.holidayMode,
                  holidayRules: profile.holidayRules,
                  holidayEveHours: profile.holidayEveHours,
                  specialDates: profile.specialDates,
                });
                const enabled = resolved.enabled;
                const isSelected = selectedDate === d.iso;
                return (
                  <button
                    key={d.iso}
                    type="button"
                    disabled={!enabled}
                    title={resolved.reason || d.holiday?.name || ''}
                    onClick={() => {
                      setSelectedDate(d.iso);
                      setSelectedTime('');
                      setTappedOccupiedTime(null);
                    }}
                    style={{
                      minWidth: '62px',
                      padding: '0.52rem 0.35rem',
                      borderRadius: '14px',
                      border: isSelected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                      background: !enabled ? '#f1f5f9' : isSelected ? '#2563eb' : '#ffffff',
                      color: !enabled ? '#94a3b8' : isSelected ? '#ffffff' : '#0f172a',
                      cursor: enabled ? 'pointer' : 'not-allowed',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '0.12rem',
                      flexShrink: 0,
                    }}
                  >
                    <span style={{ fontSize: '0.72rem', fontWeight: 600 }}>
                      {d.holiday ? `${d.holiday.icon} ` : ''}
                      {d.isToday ? 'היום' : d.dayShort}
                    </span>
                    <span style={{ fontSize: '1rem', fontWeight: 800 }}>{d.dayNum}</span>
                    <span style={{ fontSize: '0.66rem', opacity: 0.8 }}>
                      {!enabled && resolved.reason ? 'סגור' : `${d.dayNum}/${d.monthNum}`}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* True Gap-Based Customer Schedule (exact valid starts for selected service + real occupied blocks) */}
            {customerDaySchedule.availableStarts.length === 0 && customerDaySchedule.occupiedBlocks.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b', fontSize: '0.86rem' }}>
                אין שעות פנויות ביום זה לשירות ({selectedService.durationMinutes} דק׳) — בחר יום אחר למעלה.
              </div>
            ) : (
              <>
                {customerDaySchedule.availableStarts.length > 0 ? (
                  (() => {
                    const groups = [
                      {
                        id: 'morning',
                        label: '☀️ בוקר',
                        items: customerDaySchedule.availableStarts.filter((s) => s.startTime < '12:00'),
                      },
                      {
                        id: 'noon',
                        label: '🌤️ צהריים',
                        items: customerDaySchedule.availableStarts.filter((s) => s.startTime >= '12:00' && s.startTime < '16:00'),
                      },
                      {
                        id: 'evening',
                        label: '🌙 אחה״צ וערב',
                        items: customerDaySchedule.availableStarts.filter((s) => s.startTime >= '16:00'),
                      },
                    ].filter((g) => g.items.length > 0);

                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                        {groups.map((grp) => (
                          <div key={grp.id}>
                            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#64748b', marginBottom: '0.38rem' }}>
                              {grp.label}
                            </div>
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                                gap: '0.45rem',
                              }}
                            >
                              {grp.items.map((slot) => {
                                const isSelected = selectedTime === slot.startTime;
                                return (
                                  <button
                                    key={slot.startTime}
                                    type="button"
                                    onClick={() => {
                                      setSelectedTime(slot.startTime);
                                      setTappedOccupiedTime(null);
                                    }}
                                    style={{
                                      padding: '0.58rem 0.25rem',
                                      borderRadius: '13px',
                                      border: isSelected
                                        ? '2px solid #2563eb'
                                        : slot.recommended
                                        ? '1.5px solid #93c5fd'
                                        : '1px solid #cbd5e1',
                                      background: isSelected ? '#2563eb' : slot.recommended ? '#eff6ff' : '#ffffff',
                                      color: isSelected ? '#ffffff' : '#0f172a',
                                      cursor: 'pointer',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      alignItems: 'center',
                                      gap: '0.08rem',
                                    }}
                                  >
                                    <span style={{ fontWeight: 900, fontSize: '0.94rem', direction: 'ltr' }}>
                                      {slot.startTime}
                                    </span>
                                    <span
                                      style={{
                                        fontSize: '0.64rem',
                                        fontWeight: 700,
                                        color: isSelected ? 'rgba(255,255,255,0.9)' : slot.recommended ? '#2563eb' : '#64748b',
                                      }}
                                    >
                                      {slot.recommended ? `✨ עד ${slot.endTime}` : `עד ${slot.endTime}`}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()
                ) : (
                  <div style={{ textAlign: 'center', padding: '0.75rem', color: '#64748b', fontSize: '0.84rem' }}>
                    כל השעות ביום זה תפוסות עבור שירות של {selectedService.durationMinutes} דק׳.
                  </div>
                )}

                {/* Collapsible Real Client Occupied Blocks (NEVER shows owner's breaks/blocks!) */}
                {customerDaySchedule.occupiedBlocks.length > 0 && (
                  <div style={{ marginTop: '0.75rem', paddingTop: '0.65rem', borderTop: '1px dashed #e2e8f0' }}>
                    <button
                      type="button"
                      onClick={() => setShowOccupiedBlocks((v) => !v)}
                      style={{
                        width: '100%',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '11px',
                        padding: '0.5rem 0.75rem',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        color: '#475569',
                        cursor: 'pointer',
                      }}
                    >
                      <span>
                        🔒{' '}
                        {customerDaySchedule.occupiedBlocks.length === 1
                          ? 'תור 1 תפוס ביום זה'
                          : `${customerDaySchedule.occupiedBlocks.length} תורים תפוסים ביום זה`}{' '}
                        (לבקשת החלפה)
                      </span>
                      <span>{showOccupiedBlocks ? '▲' : '▼'}</span>
                    </button>
                    {showOccupiedBlocks && (
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.45rem' }}>
                        {customerDaySchedule.occupiedBlocks.map((occ) => {
                          const key = `${occ.startTime}–${occ.endTime}`;
                          const active = tappedOccupiedTime === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setTappedOccupiedTime(active ? null : key)}
                              style={{
                                padding: '0.4rem 0.7rem',
                                borderRadius: '10px',
                                border: active ? '1.5px solid #d97706' : '1px solid #fecaca',
                                background: '#fef2f2',
                                color: '#991b1b',
                                fontSize: '0.76rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                                direction: 'ltr',
                              }}
                            >
                              🔒 {key} • תפוס
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Smart Swap / Waitlist Helper when client taps an occupied block */}
                {tappedOccupiedTime && (
                  <div
                    style={{
                      marginTop: '0.7rem',
                      background: '#fffbeb',
                      border: '1px solid #fcd34d',
                      borderRadius: '14px',
                      padding: '0.75rem 0.85rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                    }}
                  >
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#92400e' }}>
                      🔒 הטווח {tappedOccupiedTime} תפוס כרגע. רוצה לבדוק עם בעל העסק אם אפשר להחליף או להיכנס להמתנה?
                    </div>
                    {profile.whatsapp || profile.phone ? (
                      <a
                        href={buildWhatsAppUrl(
                          profile.whatsapp || profile.phone,
                          `היי ${profile.businessName}, ראיתי שהשעה ${tappedOccupiedTime} ב-${formatHebrewDate(selectedDate)} תפוסה. אם מתפנה או שאפשר להחליף — אשמח לשמוע!`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          alignSelf: 'flex-start',
                          padding: '0.45rem 0.85rem',
                          borderRadius: '10px',
                          background: '#16a34a',
                          color: '#ffffff',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          textDecoration: 'none',
                        }}
                      >
                        💬 שאל את בעל העסק בוואטסאפ על {tappedOccupiedTime}
                      </a>
                    ) : (
                      <div style={{ fontSize: '0.76rem', color: '#78350f' }}>
                        ניתן לבחור שעה פנויה אחרת למעלה.
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Waitlist & Direct Owner Contact Card ("לא מצאת שעה שמתאימה לך?" — client-only, hidden in Owner Mode!) */}
            {!isOwnerMode && (
            <div
              style={{
                marginTop: '0.85rem',
                paddingTop: '0.75rem',
                borderTop: '1px solid #f1f5f9',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#334155' }}>
                לא מצאת שעה שמתאימה לך ב-{formatHebrewDate(selectedDate)}?
              </div>
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowWaitlistForm((v) => !v);
                    setWlJoined(false);
                    setWlError(null);
                  }}
                  style={{
                    flex: 1,
                    minWidth: '140px',
                    padding: '0.58rem 0.7rem',
                    borderRadius: '11px',
                    border: '1px solid #bfdbfe',
                    background: showWaitlistForm ? '#2563eb' : '#eff6ff',
                    color: showWaitlistForm ? '#ffffff' : '#1d4ed8',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  🔔 כניסה לרשימת המתנה
                </button>
                {(profile.whatsapp || profile.phone) && (
                  <a
                    href={buildWhatsAppUrl(
                      profile.whatsapp || profile.phone,
                      `היי ${profile.businessName}, אשמח לתאם ${selectedService.name} ב-${formatHebrewDate(selectedDate)}, אך לא מצאתי שעה מתאימה ביומן. אפשר לבדוק אם יש אפשרות לסדר משהו?`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      flex: 1,
                      minWidth: '140px',
                      padding: '0.58rem 0.7rem',
                      borderRadius: '11px',
                      background: '#dcfce7',
                      color: '#15803d',
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      textDecoration: 'none',
                      textAlign: 'center',
                    }}
                  >
                    💬 בקש מבעל העסק לסדר שעה
                  </a>
                )}
              </div>

              {wlJoined && (
                <div
                  style={{
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    color: '#15803d',
                    borderRadius: '11px',
                    padding: '0.6rem 0.75rem',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                  }}
                >
                  ✅ נרשמת לרשימת ההמתנה אצל {profile.businessName} ל-{formatHebrewDate(selectedDate)}! בעל העסק קיבל התראה ויפנה אליך מיד אם יתפנה תור.
                </div>
              )}

              {showWaitlistForm && (
                <form
                  onSubmit={handleJoinWaitlist}
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderRadius: '14px',
                    padding: '0.75rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a' }}>
                    באיזה חלק של היום הכי נוח לך?
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.3rem' }}>
                    {[
                      { id: 'morning' as const, label: '☀️ בוקר' },
                      { id: 'noon' as const, label: '🌤️ צהריים' },
                      { id: 'evening' as const, label: '🌙 ערב' },
                      { id: 'any' as const, label: 'הכל' },
                    ].map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setWlWindow(w.id)}
                        style={{
                          padding: '0.4rem 0.2rem',
                          borderRadius: '9px',
                          border: wlWindow === w.id ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                          background: wlWindow === w.id ? '#eff6ff' : '#ffffff',
                          color: wlWindow === w.id ? '#1d4ed8' : '#334155',
                          fontWeight: 700,
                          fontSize: '0.72rem',
                          cursor: 'pointer',
                        }}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="שם מלא *"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                  />
                  <input
                    type="tel"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    placeholder="טלפון * (למשל 050-1234567)"
                    dir="ltr"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.84rem', textAlign: 'right' }}
                  />
                  <input
                    type="text"
                    value={wlNote}
                    onChange={(e) => setWlNote(e.target.value)}
                    placeholder="הערה אופציונלית (למשל: פנוי אחרי 14:00)"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                  />
                  {wlError && <div style={{ color: '#dc2626', fontSize: '0.76rem', fontWeight: 700 }}>{wlError}</div>}
                  <button
                    type="submit"
                    disabled={wlSaving}
                    style={{
                      padding: '0.62rem',
                      borderRadius: '11px',
                      border: 'none',
                      background: '#2563eb',
                      color: '#ffffff',
                      fontWeight: 800,
                      fontSize: '0.84rem',
                      cursor: wlSaving ? 'wait' : 'pointer',
                    }}
                  >
                    {wlSaving ? 'רושם להמתנה...' : '🔔 הצטרף לרשימת ההמתנה'}
                  </button>
                </form>
              )}
            </div>
            )}
          </section>
        )}

        {/* STEP 3: Quick Client Confirm (or Owner CRM Client Picker when Owner Mode is active!) */}
        {selectedService && selectedDate && selectedTime && (
          <form
            onSubmit={handleBook}
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              padding: '1rem',
              border: isOwnerMode ? '1.5px solid #93c5fd' : '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>
              {isOwnerMode
                ? `3. פרטי הלקוח • ${formatHebrewDate(selectedDate)} (${formatHebrewMonthYear(selectedDate)}) בשעה ${selectedTime}`
                : `3. אישור מהיר • ${formatHebrewDate(selectedDate)} בשעה ${selectedTime}`}
            </div>

            {isOwnerMode && crmClients.length > 0 && (
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '14px',
                  padding: '0.65rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                }}
              >
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155' }}>
                  👥 בחירה מהירה מלקוחות העסק ({crmClients.length})
                </div>
                {crmClients.length > 5 && (
                  <input
                    type="text"
                    value={crmSearch}
                    onChange={(e) => setCrmSearch(e.target.value)}
                    placeholder="חפש לקוח לפי שם או טלפון..."
                    style={{
                      padding: '0.48rem 0.7rem',
                      borderRadius: '10px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      background: '#ffffff',
                    }}
                  />
                )}
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', maxHeight: '110px', overflowY: 'auto' }}>
                  {crmClients
                    .filter((c) => {
                      const q = crmSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        String(c.name || '').toLowerCase().includes(q) ||
                        String(c.phone || '').includes(q)
                      );
                    })
                    .slice(0, 12)
                    .map((c) => {
                      const isPicked = clientPhone && c.phone && clientPhone === c.phone;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setClientName(c.name || '');
                            setClientPhone(c.phone || '');
                          }}
                          style={{
                            padding: '0.36rem 0.65rem',
                            borderRadius: '999px',
                            border: isPicked ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                            background: isPicked ? '#eff6ff' : '#ffffff',
                            color: isPicked ? '#1d4ed8' : '#0f172a',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          👤 {c.name}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder={isOwnerMode ? 'שם הלקוח *' : 'שם מלא *'}
              required
              style={{ padding: '0.75rem 0.9rem', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.92rem' }}
            />
            <input
              type="tel"
              value={clientPhone}
              onChange={(e) => setClientPhone(e.target.value)}
              placeholder={isOwnerMode ? 'טלפון הלקוח * (למשל 050-1234567)' : 'טלפון נייד * (למשל 050-1234567)'}
              dir="ltr"
              required
              style={{
                padding: '0.75rem 0.9rem',
                borderRadius: '12px',
                border: '1px solid #cbd5e1',
                fontSize: '0.92rem',
                textAlign: 'right',
              }}
            />
            {!showBackupPhone ? (
              <button
                type="button"
                onClick={() => setShowBackupPhone(true)}
                style={{
                  alignSelf: 'flex-start',
                  background: 'none',
                  border: 'none',
                  color: '#2563eb',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                + הוסף מספר טלפון נוסף לגיבוי
              </button>
            ) : (
              <input
                type="tel"
                value={backupPhone}
                onChange={(e) => setBackupPhone(e.target.value)}
                placeholder="טלפון גיבוי נוסף (אופציונלי)"
                dir="ltr"
                style={{
                  padding: '0.68rem 0.9rem',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  fontSize: '0.88rem',
                  textAlign: 'right',
                }}
              />
            )}
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isOwnerMode ? 'הערה פנימית לתור (אופציונלי)' : 'הערה לבעל המקצוע (אופציונלי)'}
              style={{ padding: '0.7rem 0.9rem', borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '0.88rem' }}
            />

            {!isOwnerMode && (profile.cancellationPolicy || profile.depositNote) && (
              <div
                style={{
                  background: '#f8fafc',
                  borderRadius: '12px',
                  padding: '0.65rem 0.8rem',
                  fontSize: '0.78rem',
                  color: '#475569',
                  lineHeight: 1.45,
                }}
              >
                {profile.cancellationPolicy && <div>ℹ️ {profile.cancellationPolicy}</div>}
                {profile.depositNote && <div style={{ marginTop: '0.2rem' }}>💳 {profile.depositNote}</div>}
              </div>
            )}

            {!isOwnerMode && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', color: '#475569' }}>
                <input
                  type="checkbox"
                  checked={agreedTerms}
                  onChange={(e) => setAgreedTerms(e.target.checked)}
                  style={{ width: '16px', height: '16px', accentColor: '#2563eb' }}
                />
                <span>
                  אני מאשר/ת את{' '}
                  <Link href="/legal" target="_blank" style={{ color: '#2563eb', fontWeight: 700 }}>
                    תנאי השימוש ומדיניות הפרטיות
                  </Link>
                </span>
              </label>
            )}

            {submitError && (
              <div style={{ color: '#dc2626', fontSize: '0.84rem', fontWeight: 700 }}>{submitError}</div>
            )}

            <button
              type="submit"
              disabled={submitting}
              style={{
                width: '100%',
                padding: '0.92rem',
                borderRadius: '14px',
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '1rem',
                cursor: submitting ? 'wait' : 'pointer',
                boxShadow: '0 6px 18px rgba(37, 99, 235, 0.28)',
              }}
            >
              {submitting
                ? 'שומר תור...'
                : isOwnerMode
                ? '✅ קבע תור ללקוח'
                : profile.requireApproval
                ? '⏳ שלח בקשה לתור'
                : '✅ אשר וקבע תור'}
            </button>
          </form>
        )}

        {!embedMode && (
          <footer style={{ textAlign: 'center', fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.4rem' }}>
            מופעל ע״י <strong>MySpace</strong> •{' '}
            <Link href="/legal" style={{ color: '#64748b' }}>
              תנאי שימוש ופרטיות
            </Link>
          </footer>
        )}
      </div>
    </div>
  );
}
