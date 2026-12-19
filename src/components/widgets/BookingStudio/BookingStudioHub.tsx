'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/app/context/AuthContext';
import { APP_VERSION, MAIN_APP_ORIGIN } from '@/constants/version';
import {
  BUSINESS_CATEGORIES,
  createDefaultBookingProfile,
  type AppointmentStatus,
  type BookingAppointment,
  type BookingBusinessProfile,
  type BookingWaitlistEntry,
  type BusinessCategoryId,
  type CrmClient,
} from '@/types/booking';
import BookingCalendarView from '@/components/common/BookingEngine/BookingCalendarView';
import BookingReportsView from '@/components/common/BookingEngine/BookingReportsView';
import BusinessSettingsView from '@/components/common/BookingEngine/BusinessSettingsView';
import ClientCrmEngine from '@/components/common/ClientCrmEngine/ClientCrmEngine';
import { buildWhatsAppUrl, formatHebrewDate, toLocalIsoDate } from '@/utils/bookingSlots';
import { useTabHistoryStack } from '@/hooks/useTabHistoryStack';
import { useCanStepBack, useHardwareBack } from '@/hooks/useHardwareBack';
import { BookingCancellationAckPopup } from './BookingCancellationAckPopup';

interface BookingStudioHubProps {
  space: any;
  onGoHome: () => void;
}

type StudioTab = 'appointments' | 'clients' | 'reports' | 'settings';

/**
 * Flagship Apple 3-Tab Shell for Template #3 (`booking_studio` — עסק, תורים ולקוחות).
 * Strictly decoupled: composes `BookingEngine` + `ClientCrmEngine` with zero clutter!
 */
export default function BookingStudioHub({ space, onGoHome }: BookingStudioHubProps) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useTabHistoryStack<StudioTab>('appointments', 'bookingStudioTab');
  const [profile, setProfile] = useState<BookingBusinessProfile | null>(null);
  const [appointments, setAppointments] = useState<BookingAppointment[]>([]);
  const [clients, setClients] = useState<CrmClient[]>([]);
  const [waitlist, setWaitlist] = useState<BookingWaitlistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showShareSheet, setShowShareSheet] = useState(false);
  const [dismissedCancelAckIds, setDismissedCancelAckIds] = useState<Record<string, boolean>>({});
  const canStepBack = useCanStepBack();
  useHardwareBack(showShareSheet, () => setShowShareSheet(false), 'booking_share_sheet');

  const ownerId = String(user?.id || space?.creatorId || '');
  const spaceId = String(space?.id || '');

  const loadAll = useCallback(async () => {
    if (!spaceId) return;
    setLoading(true);
    try {
      const [profRes, apptRes, cliRes, wlRes] = await Promise.all([
        fetch(`/api/booking/profile?spaceId=${encodeURIComponent(spaceId)}`, { cache: 'no-store' }),
        fetch(`/api/booking/appointments?spaceId=${encodeURIComponent(spaceId)}`, { cache: 'no-store' }),
        fetch(`/api/booking/clients?spaceId=${encodeURIComponent(spaceId)}`, { cache: 'no-store' }),
        fetch(`/api/booking/waitlist?spaceId=${encodeURIComponent(spaceId)}`, { cache: 'no-store' }),
      ]);

      const profData = await profRes.json();
      let currentProfile: BookingBusinessProfile | null = profData?.profile || null;

      // First-time auto-bootstrap so the public booking link works immediately!
      if (!currentProfile && ownerId) {
        const defaultProf = createDefaultBookingProfile({
          spaceId,
          ownerId,
          businessName: space?.title || 'העסק שלי',
          category: (space?.settings?.businessCategory as BusinessCategoryId) || 'barber_beauty',
          phone: user?.phone || '',
        });
        const initRes = await fetch('/api/booking/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profile: defaultProf }),
        });
        if (initRes.ok) {
          const initData = await initRes.json();
          currentProfile = initData?.profile || defaultProf;
        } else {
          currentProfile = defaultProf;
        }
      }

      // Auto-heal generic default businessName if user renamed the Space in `/home` (Single Source of Truth!)
      if (
        currentProfile &&
        space?.title &&
        space.title.trim() &&
        space.title.trim() !== 'עסק, תורים ולקוחות' &&
        (currentProfile.businessName === 'עסק, תורים ולקוחות' || !currentProfile.businessName?.trim())
      ) {
        const syncedProfile: BookingBusinessProfile = {
          ...currentProfile,
          businessName: space.title.trim(),
        };
        currentProfile = syncedProfile;
        fetch('/api/booking/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profile: syncedProfile, previousSlug: syncedProfile.slug }),
        }).catch(() => {});
      }

      // Auto-sync Space icon with business category (e.g. 📚 for Private Tutor instead of default 💈!)
      if (currentProfile && spaceId) {
        const catIcon = BUSINESS_CATEGORIES.find((c) => c.id === currentProfile?.category)?.icon;
        if (catIcon && space?.icon !== catIcon) {
          updateDoc(doc(db, 'spaces', spaceId), { icon: catIcon }).catch(() => {});
        }
      }

      setProfile(currentProfile);

      if (apptRes.ok) {
        const aData = await apptRes.json();
        setAppointments(Array.isArray(aData?.appointments) ? aData.appointments : []);
      }
      if (cliRes.ok) {
        const cData = await cliRes.json();
        setClients(Array.isArray(cData?.clients) ? cData.clients : []);
      }
      if (wlRes.ok) {
        const wData = await wlRes.json();
        setWaitlist(Array.isArray(wData?.entries) ? wData.entries : []);
      }
    } catch (err) {
      console.error('[BookingStudioHub] load error:', err);
    } finally {
      setLoading(false);
    }
  }, [spaceId, ownerId, space?.title, space?.settings?.businessCategory, user?.phone]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveProfile = async (updated: BookingBusinessProfile, previousSlug: string): Promise<boolean> => {
    const res = await fetch('/api/booking/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile: updated, previousSlug }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'שגיאה בשמירת הגדרות');
    }
    setProfile(data.profile);
    // Keep Space title & icon in `/home` 100% synced with business profile (Single Source of Truth!)
    if (spaceId) {
      const catIcon = BUSINESS_CATEGORIES.find((c) => c.id === updated.category)?.icon || '💈';
      updateDoc(doc(db, 'spaces', spaceId), {
        title: updated.businessName,
        icon: catIcon,
      }).catch(() => {});
    }
    return true;
  };

  const handleUpdateDelay = async (minutes: number) => {
    if (!profile) return;
    const updated: BookingBusinessProfile = {
      ...profile,
      liveDelayMinutes: minutes,
      liveDelayUpdatedAt: minutes > 0 ? Date.now() : null,
    };
    await handleSaveProfile(updated, profile.slug);
  };

  const handleUpdateAppointmentStatus = async (id: string, status: AppointmentStatus) => {
    const actorName = profile?.businessName || user?.realName || user?.nickname || 'בעל העסק';
    const res = await fetch('/api/booking/appointments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, spaceId, status, actorName }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      setAppointments((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status, ...(data?.updates || {}) } : a))
      );
    }
  };

  const handleAcknowledgeClientCancellation = async (appt: BookingAppointment) => {
    const actorName = profile?.businessName || user?.realName || user?.nickname || 'בעל העסק';
    const res = await fetch('/api/booking/appointments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: appt.id, spaceId, action: 'acknowledge_cancellation', actorName }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      setDismissedCancelAckIds((prev) => ({ ...prev, [appt.id]: true }));
      setAppointments((prev) =>
        prev.map((a) => (a.id === appt.id ? { ...a, cancellationAck: data?.cancellationAck } : a))
      );
    }
  };

  const todayIso = toLocalIsoDate(new Date());
  const todayCount = appointments.filter((a) => a.date === todayIso && a.status !== 'cancelled').length;
  const pendingCount = appointments.filter((a) => a.status === 'pending').length;
  const pendingClientCancelAck =
    appointments.find(
      (a) =>
        a.status === 'cancelled' &&
        a.cancelledBy === 'client' &&
        !a.cancellationAck &&
        a.date >= todayIso &&
        !dismissedCancelAckIds[a.id]
    ) || null;
  const unackedOwnerCancels = appointments.filter(
    (a) => a.status === 'cancelled' && a.cancelledBy === 'owner' && !a.cancellationAck && a.date >= todayIso
  );
  const publicUrl = profile ? `${MAIN_APP_ORIGIN}/b/${profile.slug}` : '';

  const handleCopyPublicLink = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100dvh',
        background: '#f8fafc',
        paddingBottom: '6.8rem',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Sticky Apple Top Header (clean full-width layout so full business name is never crushed!) */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          background: 'rgba(15, 23, 42, 0.96)',
          backdropFilter: 'blur(12px)',
          color: '#ffffff',
          padding: '0.78rem 0.9rem',
          boxShadow: '0 4px 16px rgba(15, 23, 42, 0.14)',
        }}
      >
        <div
          style={{
            maxWidth: '640px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
            <button
              type="button"
              onClick={onGoHome}
              title={canStepBack ? 'חזרה צעד אחד אחורה' : 'חזרה לבית'}
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '11px',
                border: canStepBack ? '1.5px solid rgba(255,255,255,0.5)' : '1px solid rgba(255,255,255,0.18)',
                background: canStepBack ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.1)',
                color: '#ffffff',
                fontSize: '1.05rem',
                fontWeight: 900,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              {canStepBack ? '↩' : '🏠'}
            </button>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 800,
                  fontSize: '1rem',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {profile?.businessName || space?.title || 'ניהול העסק'}
              </div>
              <div style={{ fontSize: '0.73rem', color: 'rgba(255,255,255,0.72)' }}>
                {todayCount} תורים היום{pendingCount > 0 ? ` • ${pendingCount} ממתינים` : ''} • {APP_VERSION}
              </div>
            </div>
          </div>

          {publicUrl && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
              {/* DEV TESTING SHORTCUT (Rule 12 — temporary 1-tap customer preview button, remind user before production!) */}
              <Link
                href={`/b/${profile?.slug}?returnTo=${encodeURIComponent(`/space/${spaceId}`)}`}
                title="תצוגת לקוח (זמני לבדיקה)"
                style={{
                  padding: '0.45rem 0.62rem',
                  borderRadius: '999px',
                  border: '1px solid rgba(255,255,255,0.28)',
                  background: 'rgba(255,255,255,0.14)',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.74rem',
                  textDecoration: 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                👁️ לקוח
              </Link>
              <button
                type="button"
                onClick={() => setShowShareSheet(true)}
                style={{
                  padding: '0.45rem 0.72rem',
                  borderRadius: '999px',
                  border: 'none',
                  background: '#2563eb',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.76rem',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                🔗 שתף
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main style={{ width: '100%', maxWidth: '640px', margin: '0 auto', padding: '0.9rem' }}>
        {loading && !profile ? (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b' }}>טוען את מרחב העסק...</div>
        ) : !profile ? (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#dc2626' }}>לא ניתן לטעון את פרופיל העסק.</div>
        ) : (
          <>
            {activeTab === 'appointments' && (
              <>
                {unackedOwnerCancels.length > 0 && (
                  <div
                    style={{
                      background: '#fffbeb',
                      border: '1px solid #fcd34d',
                      borderRadius: '16px',
                      padding: '0.75rem 0.9rem',
                      marginBottom: '0.8rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                    }}
                  >
                    <div style={{ fontWeight: 900, fontSize: '0.83rem', color: '#92400e' }}>
                      ⏳ ממתין שהלקוח יאשר שראה את הביטול ({unackedOwnerCancels.length})
                    </div>
                    {unackedOwnerCancels.slice(0, 3).map((appt) => {
                      const waUrl = appt.clientPhone
                        ? buildWhatsAppUrl(
                            appt.clientPhone,
                            `היי ${appt.clientName}, נאלצתי לבטל את התור שלך (${appt.serviceName}) ב-${formatHebrewDate(appt.date)} בשעה ${appt.startTime}. אשמח לאישור שראית את ההודעה 🙏`
                          )
                        : '';
                      return (
                        <div
                          key={appt.id}
                          style={{
                            background: '#ffffff',
                            border: '1px solid #fde68a',
                            borderRadius: '12px',
                            padding: '0.55rem 0.7rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.5rem',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ fontSize: '0.78rem', color: '#0f172a', fontWeight: 700 }}>
                            {appt.clientName} • {formatHebrewDate(appt.date)} ({appt.startTime})
                          </div>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                padding: '0.35rem 0.7rem',
                                borderRadius: '9px',
                                background: '#16a34a',
                                color: '#ffffff',
                                fontWeight: 800,
                                fontSize: '0.74rem',
                                textDecoration: 'none',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              💬 שלח וואטסאפ ללקוח
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <BookingCalendarView
                  profile={profile}
                  appointments={appointments}
                  clients={clients}
                  waitlist={waitlist}
                  loading={loading}
                  onUpdateStatus={handleUpdateAppointmentStatus}
                  onUpdateDelay={handleUpdateDelay}
                  onRefresh={loadAll}
                />
              </>
            )}

            {activeTab === 'clients' && (
              <ClientCrmEngine
                spaceId={spaceId}
                ownerId={ownerId}
                clients={clients}
                appointments={appointments}
                services={profile.services}
                loading={loading}
                publicBookingUrl={publicUrl}
                businessName={profile.businessName}
                onRefresh={loadAll}
              />
            )}

            {activeTab === 'reports' && (
              <BookingReportsView
                profile={profile}
                appointments={appointments}
                onRefresh={loadAll}
              />
            )}

            {activeTab === 'settings' && (
              <BusinessSettingsView profile={profile} onSaveProfile={handleSaveProfile} />
            )}
          </>
        )}
      </main>

      {/* Clean Apple Share Sheet for Public Booking Page (`/b/[slug]`) */}
      {showShareSheet && publicUrl && (
        <div
          onClick={() => setShowShareSheet(false)}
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
              padding: '0.95rem 1.15rem 1.2rem',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.28)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
            }}
          >
            <div style={{ width: '38px', height: '4px', borderRadius: '999px', background: '#cbd5e1', margin: '0 auto' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a' }}>🔗 שיתוף דף קביעת התורים שלך</div>
              <button
                type="button"
                onClick={() => setShowShareSheet(false)}
                style={{ width: '30px', height: '30px', borderRadius: '50%', border: 'none', background: '#f1f5f9', color: '#475569', fontWeight: 800, cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <div style={{ fontSize: '0.82rem', color: '#475569', lineHeight: 1.5, background: '#f8fafc', padding: '0.7rem 0.85rem', borderRadius: '12px' }}>
              זהו <strong>דף ההזמנה הציבורי של העסק שלך</strong>. כל לקוח (גם חדש לגמרי מוואטסאפ, פייסבוק או אינסטגרם) שילחץ על הקישור יוכל לראות <strong>שעות פנויות/תפוסות בלבד</strong> (ללא שמות של לקוחות אחרים!) ולקבוע תור ב-3 קליקים.
            </div>
            <div
              dir="ltr"
              style={{
                background: '#f1f5f9',
                padding: '0.6rem 0.75rem',
                borderRadius: '11px',
                fontSize: '0.8rem',
                color: '#0f172a',
                wordBreak: 'break-all',
                fontFamily: 'monospace',
              }}
            >
              {publicUrl}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={handleCopyPublicLink}
                style={{
                  padding: '0.75rem',
                  borderRadius: '12px',
                  border: 'none',
                  background: copiedLink ? '#16a34a' : '#2563eb',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                }}
              >
                {copiedLink ? '✓ הועתק!' : '📋 העתק קישור'}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`היי! מוזמנים לקבוע תור בקלות ב-${profile?.businessName || 'העסק שלי'}:\n${publicUrl}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: '0.75rem',
                  borderRadius: '12px',
                  background: '#16a34a',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  textDecoration: 'none',
                  textAlign: 'center',
                }}
              >
                💬 שלח בוואטסאפ
              </a>
            </div>
            <Link
              href={`/b/${profile?.slug}?returnTo=${encodeURIComponent(`/space/${spaceId}`)}`}
              onClick={() => setShowShareSheet(false)}
              style={{
                padding: '0.7rem',
                borderRadius: '12px',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                color: '#0f172a',
                fontWeight: 700,
                fontSize: '0.86rem',
                textDecoration: 'none',
                textAlign: 'center',
              }}
            >
              👁️ פתח וצפה איך הלקוח רואה את הדף
            </Link>
          </div>
        </div>
      )}

      {pendingClientCancelAck && (
        <BookingCancellationAckPopup
          appointment={pendingClientCancelAck}
          viewerRole="owner"
          otherPartyName={pendingClientCancelAck.clientName}
          otherPartyPhone={pendingClientCancelAck.clientPhone}
          onAcknowledge={() => handleAcknowledgeClientCancellation(pendingClientCancelAck)}
          onDismissLater={() =>
            setDismissedCancelAckIds((prev) => ({ ...prev, [pendingClientCancelAck.id]: true }))
          }
        />
      )}

      {/* Clean Apple 3-Tab Bottom Dock (Zero Clutter!) */}
      <nav
        aria-label="ניווט עסק"
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 50,
          background: 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(14px)',
          borderTop: '1px solid #e2e8f0',
          padding: '0.45rem 0.75rem calc(0.45rem + env(safe-area-inset-bottom))',
        }}
      >
        <div
          style={{
            maxWidth: '520px',
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '0.35rem',
          }}
        >
          {[
            { id: 'appointments' as StudioTab, icon: '📅', label: 'תורים', badge: pendingCount },
            { id: 'clients' as StudioTab, icon: '👥', label: 'לקוחות', badge: clients.length },
            { id: 'reports' as StudioTab, icon: '📊', label: 'דוחות', badge: 0 },
            { id: 'settings' as StudioTab, icon: '⚙️', label: 'העסק', badge: 0 },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                style={{
                  border: 'none',
                  borderRadius: '14px',
                  padding: '0.48rem 0.3rem',
                  background: active ? '#eff6ff' : 'transparent',
                  color: active ? '#1d4ed8' : '#64748b',
                  fontWeight: active ? 800 : 600,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.12rem',
                  position: 'relative',
                }}
              >
                <span style={{ fontSize: '1.15rem' }}>{tab.icon}</span>
                <span>
                  {tab.label}
                  {tab.badge > 0 ? ` (${tab.badge})` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
