'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { createPortal } from 'react-dom';
import { useAuth } from '@/app/context/AuthContext';
import { useSpaces } from '@/app/context/SpacesContext';
import { getSharedContactsForUser } from '@/utils/partnerUtils';
import { triggerPushNotification } from '@/utils/notifications';
import {
  CalendarEventItem,
  CalendarPersonProfile,
  ParentRole,
  SmartCalendarConfig,
  SwapRequestItem,
} from '@/types/calendar';
import {
  buildWhatsAppLink,
  createDefaultCalendarConfig,
  HEBREW_DAYS_FULL,
  HEBREW_MONTHS,
  parseYMD,
  resolveDayCustody,
  toYMD,
} from '@/utils/calendarCustodyEngine';
import { CalendarUnifiedHeader } from './CalendarUnifiedHeader';
import {
  createCalendarEvent,
  createPersonalCalendarEvent,
  deleteCalendarEvent,
  deletePersonalCalendarEvent,
  deleteSwapRequest,
  requestCustodySwap,
  respondToCustodySwap,
  saveCalendarConfig,
  softDeleteCalendarEvent,
  subscribeCalendarConfig,
  subscribeCalendarEvents,
  subscribeCalendarSwaps,
  subscribePersonalCalendarEvents,
  toggleCalendarEventCompleted,
  updateCalendarEvent,
} from '@/services/calendarService';
import {
  subscribeUserCalendarPeople,
  syncChildrenToUserPeople,
  upsertUserCalendarPerson,
} from '@/services/calendarPeopleService';
import {
  contributeWordsToCommunityBank,
  deduplicateVocabPairs,
} from '@/services/kidsCommunityVocabService';
import {
  addDirectPartnerToCalendarLayer,
  awardKidsLayerXp,
  claimKidsDailyChest,
  claimKidsExamMilestoneChest,
  completeCurriculumUnit,
  completeKidsArenaBattle,
  completeKidsStudySession,
  computeEventKidsXp,
  createLayerCalendarEvent,
  createStandaloneCalendarLayer,
  deleteLayerCalendarEvent,
  deleteStandaloneCalendarLayer,
  joinCalendarLayerByInviteCode,
  removePartnerFromCalendarLayer,
  renameCalendarLayerMember,
  resetKidsChallengeRound,
  saveKidsAdventurePurchase,
  softDeleteLayerCalendarEvent,
  StandaloneCalendarLayer,
  subscribeLayerCalendarEvents,
  subscribeUserCalendarLayers,
  syncMemberDisplayNameInLayers,
  updateKidsProfileStyle,
  updateLayerCalendarEvent,
  updateStandaloneCalendarLayer,
} from '@/services/calendarLayerService';
import { playXpCoinSound } from '@/utils/kidsSoundEngine';
import { logCalendarVisit, startCalendarDwellTracker } from '@/services/calendarAnalyticsService';
import { CalendarKidsStreakBanner } from './CalendarKidsStreakBanner';
import { CalendarKidsCelebrationModal } from './CalendarKidsCelebrationModal';
import { CalendarKidsChestModal } from './CalendarKidsChestModal';
import { CalendarKidsParentApprovalBar } from './CalendarKidsParentApprovalBar';
import { CalendarKidsStudyModal } from './CalendarKidsStudyModal';
import { CalendarKidsVocabBankModal } from './CalendarKidsVocabBankModal';
import { CalendarKidsWordMatchModal } from './CalendarKidsWordMatchModal';
import { CalendarKidsSpellingModal } from './CalendarKidsSpellingModal';
import { CalendarKidsMockDictationModal } from './CalendarKidsMockDictationModal';
import { CalendarKidsLeaderboardModal } from './CalendarKidsLeaderboardModal';

// Code-split heavy 3D / Three.js & Game Engines on-demand so `/calendar` boots in <1s even on weak cellular!
const CalendarKidsArenaModal = dynamic(
  () => import('./CalendarKidsArenaModal').then((m) => m.CalendarKidsArenaModal),
  { ssr: false }
);
const CalendarKidsCurriculumModal = dynamic(
  () => import('./CalendarKidsCurriculumModal').then((m) => m.CalendarKidsCurriculumModal),
  { ssr: false }
);
const CalendarKidsDuelModal = dynamic(
  () => import('./CalendarKidsDuelModal').then((m) => m.CalendarKidsDuelModal),
  { ssr: false }
);
const CalendarKidsAdventureModal = dynamic(
  () => import('./CalendarKidsAdventureModal').then((m) => m.CalendarKidsAdventureModal),
  { ssr: false }
);
const CalendarKidsRobloxStageHub = dynamic(
  () => import('./CalendarKidsRobloxStageHub').then((m) => m.CalendarKidsRobloxStageHub),
  { ssr: false }
);
import { computeLearningCurve } from '@/utils/learningCurveEngine';
import { CalendarParentCommandHubModal } from './CalendarParentCommandHubModal';
import type { AdventureEmoteId } from '@/utils/kidsAdventureEngine';
import { purchaseOrEquipKidsHero } from '@/services/calendarLayerService';
import { CalendarKidsQuickSetupModal } from './CalendarKidsQuickSetupModal';
import { CalendarClassHubModal } from './CalendarClassHubModal';
import { subscribeMyClasses, type KidsClassDoc } from '@/services/kidsClassService';
import { syncKidsLeaderboardStats } from '@/services/kidsLeaderboardService';
import {
  activateKidsSupercharge,
  applyKidsSupercharge,
} from '@/utils/kidsEconomyEngine';
import {
  dismissKidsDuelChallenge,
  fetchKidsDuelByIdOrCode,
  subscribeIncomingDuelsForUser,
  type KidsDuelChallenge,
} from '@/services/kidsDuelService';
import { authedFetch } from '@/utils/authedFetch';
import {
  CUSTOM_PARENT_VOCAB_UNIT_ID,
  normalizeFocusUnitIds,
} from '@/utils/kidsExamPriorityEngine';
import { isCleanEnglishVocabWord } from '@/utils/kidsStudyEngine';
import {
  addDirectSpaceCalendarGuest,
  ensureSpaceCalendarInviteCode,
  joinSpaceCalendarByInviteCode,
  removeSpaceCalendarGuest,
  SpaceCalendarGuestDoc,
  subscribeGuestSpaceCalendars,
  subscribeSpaceCalendarGuestDoc,
} from '@/services/spaceCalendarGuestService';
import { CalendarMonthGrid } from './CalendarMonthGrid';
import { CalendarWeekView } from './CalendarWeekView';
import { CalendarDayDrawer } from './CalendarDayDrawer';
import { CalendarEventApprovalPopup } from './CalendarEventApprovalPopup';
import { SwapRequestModal } from './SwapRequestModal';
import { FamilySetupModal } from './FamilySetupModal';
import { ActivitiesAndAlimonyTab } from './ActivitiesAndAlimonyTab';
import { CalendarLayersDrawer, CalendarLayerDescriptor } from './CalendarLayersDrawer';
import { CalendarSettingsSheet } from './CalendarSettingsSheet';
import { CalendarQuickToolbar } from './CalendarQuickToolbar';
import { CalendarAlarmOverlay } from './CalendarAlarmOverlay';
import { useCalendarEventReminders } from '@/hooks/useCalendarEventReminders';
import { useHorizontalSwipe } from '@/hooks/useHorizontalSwipe';

type CalendarResolution = 'month' | 'week' | 'day';

const LAYER_COLORS = ['#2563eb', '#059669', '#ea580c', '#0891b2', '#ec4899', '#d97706'];

interface SmartCalendarWidgetProps {
  /** Optional: omitted when opened from standalone `/calendar` page (works even with ZERO spaces!) */
  space?: any;
  /** Optional list of all user spaces with smart_calendar enabled for multi-layer viewing (keeps widget 100% decoupled from SpacesContext!) */
  allCalendarSpaces?: any[];
  onOpenFinanceTab?: () => void;
}

export const SmartCalendarWidget: React.FC<SmartCalendarWidgetProps> = ({
  space,
  allCalendarSpaces,
}) => {
  const { user } = useAuth();
  const { spaces: allSpacesForContacts } = useSpaces();
  const knownContacts = useMemo(() => {
    try {
      const list = getSharedContactsForUser(user, allSpacesForContacts || []);
      return list
        .filter((c) => c.id && c.name)
        .map((c) => ({ id: c.id, name: c.name, phone: c.phone }));
    } catch {
      return [];
    }
  }, [user, allSpacesForContacts]);
  const [resolution, setResolution] = useState<CalendarResolution>('month');
  const [config, setConfig] = useState<SmartCalendarConfig | null>(null);
  const [configsBySpaceId, setConfigsBySpaceId] = useState<Record<string, SmartCalendarConfig | null>>({});
  const [eventsBySpaceId, setEventsBySpaceId] = useState<Record<string, CalendarEventItem[]>>({});
  const [personalEvents, setPersonalEvents] = useState<CalendarEventItem[]>([]);
  const [userPeople, setUserPeople] = useState<CalendarPersonProfile[]>([]);
  const [swaps, setSwaps] = useState<SwapRequestItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Normalized list of all available Calendar Spaces (current space always first if provided)
  const calendarSpaces = useMemo(() => {
    const raw = Array.isArray(allCalendarSpaces) ? allCalendarSpaces : [];
    const seen = new Set<string>();
    const list: any[] = [];
    if (space?.id) {
      seen.add(space.id);
      list.push(space);
    }
    raw.forEach((sp) => {
      // Strict Decoupling (Rule 16): Booking Studio spaces have their own dedicated Booking Engine
      // and must NEVER leak into the personal SmartCalendar as an empty/co-parenting layer!
      const isBookingSpace =
        (sp as any)?.templateId === 'booking_studio' ||
        (Array.isArray(sp?.features) && sp.features.includes('booking'));
      if (isBookingSpace) return;
      if (sp?.id && !seen.has(sp.id)) {
        seen.add(sp.id);
        list.push(sp);
      }
    });
    return list;
  }, [allCalendarSpaces, space]);

  // Multi-Select Calendar Layers + User-Configurable Default Startup View (persisted in localStorage for standalone `/calendar`!):
  const storageKey = !space?.id && user?.id ? `smartshare_calendar_layers_${user.id}` : null;
  const defaultOpenKey = !space?.id && user?.id ? `smartshare_calendar_default_open_${user.id}` : null;
  const hasSavedLayerPrefRef = React.useRef(false);
  const [defaultOpenMode, setDefaultOpenMode] = useState<string>('last');

  const [selectedLayerIds, setSelectedLayerIds] = useState<string[]>(() => {
    if (space?.id) {
      const tpl = (space as any)?.templateId;
      return tpl === 'coparenting' || tpl === 'rental' ? [space.id] : ['personal', space.id];
    }
    const spaceIds = (Array.isArray(allCalendarSpaces) ? allCalendarSpaces : [])
      .map((s: any) => s?.id)
      .filter(Boolean);
    return ['personal', ...spaceIds];
  });

  // Restore user's startup preference (`all` / `personal` / specific layerId / `last`) on standalone `/calendar`
  useEffect(() => {
    if (!storageKey || !defaultOpenKey || typeof window === 'undefined') return;
    try {
      const savedMode = window.localStorage.getItem(defaultOpenKey) || 'last';
      setDefaultOpenMode(savedMode);
      if (savedMode === 'personal') {
        hasSavedLayerPrefRef.current = true;
        setSelectedLayerIds(['personal']);
        return;
      }
      if (savedMode !== 'last' && savedMode !== 'all') {
        hasSavedLayerPrefRef.current = true;
        setSelectedLayerIds([savedMode]);
        return;
      }
      if (savedMode === 'all') {
        // Let standaloneLayers + calendarSpaces listeners include all layers
        hasSavedLayerPrefRef.current = false;
        return;
      }
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          hasSavedLayerPrefRef.current = true;
          setSelectedLayerIds(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, [storageKey, defaultOpenKey]);

  const handleChangeDefaultOpenMode = (nextMode: string) => {
    setDefaultOpenMode(nextMode);
    if (defaultOpenKey && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(defaultOpenKey, nextMode);
      } catch {}
    }
    if (nextMode === 'all') {
      const allIds = ['personal', ...standaloneLayers.map((l) => `layer:${l.id}`), ...calendarSpaces.map((s) => s.id)];
      setSelectedLayerIds(allIds);
    } else if (nextMode === 'personal') {
      setSelectedLayerIds(['personal']);
    } else if (nextMode !== 'last') {
      setSelectedLayerIds([nextMode]);
    }
    showToast('✅ ברירת המחדל בפתיחת היומן נשמרה!');
  };

  const updateSelectedLayers = React.useCallback(
    (updater: string[] | ((prev: string[]) => string[])) => {
      setSelectedLayerIds((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (storageKey && typeof window !== 'undefined') {
          try {
            hasSavedLayerPrefRef.current = true;
            window.localStorage.setItem(storageKey, JSON.stringify(next));
          } catch {
            // ignore
          }
        }
        return next;
      });
    },
    [storageKey]
  );

  // Auto-sync layers on first visit when no saved preference exists yet
  const initializedStandaloneRef = React.useRef(false);
  useEffect(() => {
    if (space?.id) {
      setSelectedLayerIds((prev) => (prev.includes(space.id) ? prev : [...prev, space.id]));
    } else if (!hasSavedLayerPrefRef.current && !initializedStandaloneRef.current && calendarSpaces.length > 0) {
      initializedStandaloneRef.current = true;
      setSelectedLayerIds((prev) => Array.from(new Set([...prev, 'personal', ...calendarSpaces.map((s) => s.id)])));
    }
  }, [space?.id, calendarSpaces]);

  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState(toYMD(now));
  const [showDaySheet, setShowDaySheet] = useState(false);
  const [daySheetAutoAdd, setDaySheetAutoAdd] = useState(false);

  // Drawers triggered cleanly from the Bottom Floating Bar!
  const [showLayersDrawer, setShowLayersDrawer] = useState(false);
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [showSwapsDrawer, setShowSwapsDrawer] = useState(false);
  const [showLifeDrawer, setShowLifeDrawer] = useState(false);

  // Manual Swap Modal state
  const [swapModalState, setSwapModalState] = useState<{
    fromParent: ParentRole;
    initialDate: string;
    initialReturnDate?: string;
  } | null>(null);

  // Visual Interactive Swap Mode directly on the Calendar!
  const [visualSwapMode, setVisualSwapMode] = useState(false);
  const [lastCreatedSwapUndo, setLastCreatedSwapUndo] = useState<{ hostId: string; swapId: string; label: string } | null>(null);
  const [swapFirstDate, setSwapFirstDate] = useState<string | null>(null);
  const [swapSecondDate, setSwapSecondDate] = useState<string | null>(null);
  const [visualSwapSaving, setVisualSwapSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3200);
  };

  // Standalone Independent Calendar Layers (First-class entities independent of Spaces — ADR-017!)
  const [standaloneLayers, setStandaloneLayers] = useState<StandaloneCalendarLayer[]>([]);
  const [eventsByStandaloneLayerId, setEventsByStandaloneLayerId] = useState<Record<string, CalendarEventItem[]>>({});
  // Space Calendar-Only External Guests (Zero access to Space/Vault/Finance!)
  const [guestSpaceCalendars, setGuestSpaceCalendars] = useState<SpaceCalendarGuestDoc[]>([]);
  const [guestDocsBySpaceId, setGuestDocsBySpaceId] = useState<Record<string, SpaceCalendarGuestDoc | null>>({});

  // Instant 0ms Cold-Boot Calendar Paint Cache (eliminates empty-grid flash while Firestore connects!)
  const calendarCacheKey = user?.id ? `smartshare_calendar_cache_v1_${user.id}` : null;
  const calendarCacheHydratedForRef = React.useRef<string | null>(null);
  const calendarLiveArrivedRef = React.useRef(false);

  useEffect(() => {
    if (!calendarCacheKey || typeof window === 'undefined') return;
    if (calendarCacheHydratedForRef.current === calendarCacheKey) return;
    calendarCacheHydratedForRef.current = calendarCacheKey;
    try {
      const raw = window.localStorage.getItem(calendarCacheKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      if (Array.isArray(parsed.standaloneLayers) && parsed.standaloneLayers.length > 0) {
        setStandaloneLayers((prev) => (prev.length > 0 ? prev : parsed.standaloneLayers));
      }
      if (Array.isArray(parsed.personalEvents) && parsed.personalEvents.length > 0) {
        setPersonalEvents((prev) => (prev.length > 0 ? prev : parsed.personalEvents));
      }
      if (parsed.eventsBySpaceId && typeof parsed.eventsBySpaceId === 'object') {
        setEventsBySpaceId((prev) => (Object.keys(prev).length > 0 ? prev : parsed.eventsBySpaceId));
      }
      if (parsed.eventsByStandaloneLayerId && typeof parsed.eventsByStandaloneLayerId === 'object') {
        setEventsByStandaloneLayerId((prev) => (Object.keys(prev).length > 0 ? prev : parsed.eventsByStandaloneLayerId));
      }
      if (parsed.configsBySpaceId && typeof parsed.configsBySpaceId === 'object') {
        setConfigsBySpaceId((prev) => (Object.keys(prev).length > 0 ? prev : parsed.configsBySpaceId));
      }
      if (parsed.config && typeof parsed.config === 'object') {
        setConfig((prev) => prev || parsed.config);
      }
      if (Array.isArray(parsed.swaps) && parsed.swaps.length > 0) {
        setSwaps((prev) => (prev.length > 0 ? prev : parsed.swaps));
      }
      setLoaded(true);
    } catch {}
  }, [calendarCacheKey]);

  // Debounced background writeback of compact Calendar snapshot after live Firestore data arrives
  useEffect(() => {
    if (!calendarCacheKey || typeof window === 'undefined' || !calendarLiveArrivedRef.current) return;
    const timer = window.setTimeout(() => {
      try {
        const trimMap = (m: Record<string, CalendarEventItem[]>) => {
          const out: Record<string, CalendarEventItem[]> = {};
          Object.keys(m).forEach((k) => {
            if (Array.isArray(m[k])) out[k] = m[k].slice(0, 120);
          });
          return out;
        };
        const snapshot = {
          ts: Date.now(),
          standaloneLayers: standaloneLayers.slice(0, 20),
          personalEvents: personalEvents.slice(0, 120),
          eventsBySpaceId: trimMap(eventsBySpaceId),
          eventsByStandaloneLayerId: trimMap(eventsByStandaloneLayerId),
          configsBySpaceId,
          config,
          swaps: swaps.slice(0, 60),
        };
        window.localStorage.setItem(calendarCacheKey, JSON.stringify(snapshot));
      } catch {}
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    calendarCacheKey,
    standaloneLayers,
    personalEvents,
    eventsBySpaceId,
    eventsByStandaloneLayerId,
    configsBySpaceId,
    config,
    swaps,
  ]);

  // Explicit parenting host override (ONLY set when user actively opens a parenting modal for a specific parenting layer)
  const [manualHostId, setManualHostId] = useState<string | null>(null);
  // Completely decoupled Settings Sheet target (editing another layer's name/color NEVER alters calendar custody background!)
  const [settingsLayerId, setSettingsLayerId] = useState<string | null>(null);

  // Managed Read-Only Mirror Layer (`📅 תורים`) — ONLY in Personal Calendar (`/calendar`), 100% private to user!
  const [syncedBookingEvents, setSyncedBookingEvents] = useState<CalendarEventItem[]>([]);
  const loadSyncedBookings = useCallback(async () => {
    if (space?.id || (!user?.phone && !user?.id)) {
      setSyncedBookingEvents([]);
      return;
    }
    try {
      const qs = new URLSearchParams();
      if (user?.phone) qs.set('phone', user.phone);
      if (user?.id) qs.set('includeOwnerId', user.id);
      const res = await fetch(`/api/booking/my-bookings?${qs.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      const appts = Array.isArray(data?.appointments) ? data.appointments : [];
      const mapped: CalendarEventItem[] = appts
        .filter((a: any) => a && a.status !== 'cancelled' && a.status !== 'blocked' && a.date)
        .map((a: any) => ({
          id: `synced_booking_${a.id}`,
          spaceId: 'synced_bookings',
          title: a.isOwnerBooking
            ? `${a.clientName || 'לקוח'} • ${a.serviceName || 'תור'}`.trim()
            : `${a.serviceName || 'תור'} • ${a.businessName || ''}`.trim(),
          date: a.date,
          time: a.startTime || undefined,
          endTime: a.endTime || undefined,
          category: 'meeting' as const,
          customCategoryIcon: '💈',
          customCategoryLabel: a.businessName || 'תור',
          visibility: 'private' as const,
          childIds: 'all' as const,
          location: a.businessAddress || undefined,
          notes: a.notes || undefined,
          createdBy: user.id || 'me',
          createdAt: a.createdAt ? new Date(a.createdAt).toISOString() : new Date().toISOString(),
          syncedBooking: {
            appointmentId: a.id,
            slug: a.slug || '',
            spaceId: a.spaceId || '',
            businessName: a.businessName || 'עסק',
            serviceName: a.serviceName || 'תור',
            isOwnerBooking: Boolean(a.isOwnerBooking),
            clientName: a.clientName || '',
            clientPhone: a.clientPhone || '',
            notes: a.notes || '',
            address: a.businessAddress || '',
            whatsapp: a.isOwnerBooking ? (a.clientPhone || '') : (a.businessWhatsapp || a.businessPhone || ''),
            phone: a.isOwnerBooking ? (a.clientPhone || '') : (a.businessPhone || ''),
            liveDelayMinutes: Number(a.liveDelayMinutes) || 0,
            price: Number(a.price) || 0,
          },
        }));
      setSyncedBookingEvents(mapped);
      if (mapped.length > 0) {
        setSelectedLayerIds((prev) => (prev.includes('synced_bookings') ? prev : [...prev, 'synced_bookings']));
      }
    } catch {
      // non-fatal
    }
  }, [space?.id, user?.phone, user?.id]);

  useEffect(() => {
    loadSyncedBookings();
  }, [loadSyncedBookings]);

  const handleCancelSyncedBooking = useCallback(
    async (appointmentId: string) => {
      if (!user?.phone && !user?.id) return;
      const res = await fetch('/api/booking/my-bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: appointmentId, phone: user?.phone || '', ownerId: user?.id || '', action: 'cancel' }),
      });
      if (res.ok) {
        showToast('✅ התור בוטל והוסר מהיומן');
        await loadSyncedBookings();
      } else {
        showToast('לא ניתן היה לבטל את התור כרגע — נסה שוב.');
      }
    },
    [user?.phone, user?.id, loadSyncedBookings]
  );

  // Subscribe to all standalone Calendar Layers where user is owner or partner (skipped in dedicated Co-Parenting / Rental spaces for instant load & isolation!)
  const isDedicatedCoParenting = (space as any)?.templateId === 'coparenting';
  const isDedicatedRental = (space as any)?.templateId === 'rental';
  const isDedicatedIsolatedSpace = isDedicatedCoParenting || isDedicatedRental;
  useEffect(() => {
    if (!user?.id || isDedicatedIsolatedSpace) {
      setStandaloneLayers([]);
      return;
    }
    return subscribeUserCalendarLayers(user.id, (list) => {
      calendarLiveArrivedRef.current = true;
      setStandaloneLayers(list);
      // Only auto-check standalone layers if the user hasn't saved a custom layer selection yet
      if (!space?.id && !hasSavedLayerPrefRef.current && list.length > 0) {
        setSelectedLayerIds((prev) => {
          const next = new Set(prev);
          list.forEach((l) => next.add(`layer:${l.id}`));
          return Array.from(next);
        });
      }
    });
  }, [user?.id, space?.id, isDedicatedIsolatedSpace]);

  // Subscribe to Space Calendars where current user is an external Calendar-Only Guest (skipped in dedicated Co-Parenting / Rental spaces!)
  useEffect(() => {
    if (!user?.id || isDedicatedIsolatedSpace) {
      setGuestSpaceCalendars([]);
      return;
    }
    return subscribeGuestSpaceCalendars(user.id, (list) => {
      setGuestSpaceCalendars(list);
      if (!space?.id && !hasSavedLayerPrefRef.current && list.length > 0) {
        setSelectedLayerIds((prev) => {
          const next = new Set(prev);
          list.forEach((g) => next.add(g.spaceId));
          return Array.from(next);
        });
      }
    });
  }, [user?.id, space?.id, isDedicatedIsolatedSpace]);

  // Subscribe to external Calendar-Only Guest docs for spaces the user belongs to (in Co-Parenting / Rental, ONLY subscribe to this space!)
  const memberSpaceIdsKey = useMemo(
    () => (isDedicatedIsolatedSpace && space?.id ? space.id : calendarSpaces.map((s) => s.id).join(',')),
    [calendarSpaces, isDedicatedIsolatedSpace, space?.id]
  );
  useEffect(() => {
    if (isDedicatedIsolatedSpace) return;
    const unsubs: Array<() => void> = [];
    calendarSpaces.forEach((sp) => {
      const unsub = subscribeSpaceCalendarGuestDoc(sp.id, (docData) => {
        setGuestDocsBySpaceId((prev) => ({ ...prev, [sp.id]: docData }));
      });
      unsubs.push(unsub);
    });
    return () => unsubs.forEach((fn) => fn());
  }, [memberSpaceIdsKey, isDedicatedIsolatedSpace]);

  // Only expose guest space calendars that the user is NOT already a full Space member of
  const guestSpaceCalendarsOnly = useMemo(() => {
    const memberSet = new Set(calendarSpaces.map((s) => s.id));
    return guestSpaceCalendars.filter((g) => g.spaceId && !memberSet.has(g.spaceId));
  }, [guestSpaceCalendars, calendarSpaces]);

  // Handle direct layer invite link (`/calendar?joinLayer=<inviteCode>`) OR space calendar guest link (`/calendar?joinSpaceCal=<code>`)
  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id) return;
    const params = new URLSearchParams(window.location.search);
    const joinCode = params.get('joinLayer');
    const joinSpaceCalCode = params.get('joinSpaceCal');

    if (joinCode) {
      joinCalendarLayerByInviteCode(joinCode, {
        id: user.id,
        name: user.realName || user.email || 'שותף',
        phone: user.phone,
      }).then((res) => {
        if (res.joined && res.layerId) {
          setSelectedLayerIds((prev) => (prev.includes(`layer:${res.layerId}`) ? prev : [...prev, `layer:${res.layerId}`]));
          showToast(`✅ הצטרפת ליומן "${res.layerTitle || 'חדש'}"!`);
        }
        const url = new URL(window.location.href);
        url.searchParams.delete('joinLayer');
        window.history.replaceState({}, '', url.toString());
      });
    }

    if (joinSpaceCalCode) {
      joinSpaceCalendarByInviteCode(joinSpaceCalCode, {
        id: user.id,
        name: user.realName || user.email || 'שותף יומן',
        phone: user.phone,
      }).then((res) => {
        if (res.joined && res.spaceId) {
          setSelectedLayerIds((prev) => (prev.includes(res.spaceId!) ? prev : [...prev, res.spaceId!]));
          showToast(`📅 הצטרפת ליומן "${res.spaceTitle || 'מרחב'}" (גישה ליומן בלבד)!`);
        }
        const url = new URL(window.location.href);
        url.searchParams.delete('joinSpaceCal');
        window.history.replaceState({}, '', url.toString());
      });
    }
  }, [user?.id]);

  // Active space layer driving custody coloring / swaps / settings (works identically from `/calendar` AND `/space/[id]`!)
  const activeSpaceLayerIds = useMemo(
    () => selectedLayerIds.filter((id) => id !== 'personal' && !id.startsWith('layer:')),
    [selectedLayerIds]
  );

  const activeStandaloneLayerIds = useMemo(
    () =>
      selectedLayerIds
        .filter((id) => id.startsWith('layer:'))
        .map((id) => id.replace(/^layer:/, '')),
    [selectedLayerIds]
  );

  // Subscribe to calendar config for EVERY checked Space layer so multi-layer selection
  // ALWAYS detects & preserves any checked Parenting/Custody Space (e.g. גירושים + איתי והילי)!
  useEffect(() => {
    const unsubs: Array<() => void> = [];
    activeSpaceLayerIds.forEach((spId) => {
      const unsub = subscribeCalendarConfig(spId, (cfg) => {
        setConfigsBySpaceId((prev) => ({ ...prev, [spId]: cfg }));
      });
      unsubs.push(unsub);
    });
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [activeSpaceLayerIds.join(',')]);

  const activeParentingSpaceId = useMemo(
    () => activeSpaceLayerIds.find((spId) => configsBySpaceId[spId]?.mode === 'parenting') || null,
    [activeSpaceLayerIds, configsBySpaceId]
  );

  const activeHostSpace = useMemo(() => {
    if (space?.id && activeSpaceLayerIds.includes(space.id)) return space;
    const preferredId = activeParentingSpaceId || activeSpaceLayerIds[0];
    if (!preferredId) return null;
    return calendarSpaces.find((s) => s.id === preferredId) || null;
  }, [space, activeSpaceLayerIds, activeParentingSpaceId, calendarSpaces]);

  // Standalone layer driving custody settings / swaps when operating in the Central Calendar (ZERO Space dependency!)
  const activeHostStandaloneLayer = useMemo(() => {
    const checkedStandalone = standaloneLayers.filter((l) => activeStandaloneLayerIds.includes(l.id));
    if (checkedStandalone.length === 0) return null;
    // Prefer a standalone co-parenting layer if checked, otherwise the first checked standalone layer
    return checkedStandalone.find((l) => l.mode === 'parenting') || checkedStandalone[0];
  }, [standaloneLayers, activeStandaloneLayerIds]);

  // Unified host ID: supports explicit manual selection, standalone layers ('layer:<id>'), AND Spaces ('<spaceId>')!
  // Multi-layer rule: if ANY checked layer (standalone OR space) is in 'parenting' custody mode,
  // it drives the day custody coloring & swaps while ALL checked layers' events merge on top!
  const activeHostId = useMemo(() => {
    // 1. Respect explicit user selection (from Settings picker or ⚙️ on a layer card) if still valid/checked
    if (manualHostId && selectedLayerIds.includes(manualHostId)) {
      if (manualHostId.startsWith('layer:')) {
        const lid = manualHostId.slice('layer:'.length);
        if (standaloneLayers.some((l) => l.id === lid)) return manualHostId;
      } else if (calendarSpaces.some((s) => s.id === manualHostId)) {
        return manualHostId;
      }
    }
    // 2. Inside a specific Space with that Space checked -> host is that Space
    if (space?.id && activeSpaceLayerIds.includes(space.id)) return space.id;
    // 3. Prefer ANY checked standalone Parenting/Custody layer
    if (activeHostStandaloneLayer?.mode === 'parenting') return `layer:${activeHostStandaloneLayer.id}`;
    // 4. Prefer ANY checked Space Parenting/Custody layer (so General standalone + Parenting Space preserves custody!)
    if (activeParentingSpaceId) return activeParentingSpaceId;
    // 5. Fallback to first checked standalone layer or space layer
    if (activeHostStandaloneLayer) return `layer:${activeHostStandaloneLayer.id}`;
    return activeHostSpace?.id || null;
  }, [manualHostId, selectedLayerIds, standaloneLayers, calendarSpaces, space?.id, activeSpaceLayerIds, activeHostStandaloneLayer, activeParentingSpaceId, activeHostSpace?.id]);

  // Active standalone layer matching activeHostId (handles manual selection too!)
  const resolvedHostStandaloneLayer = useMemo(() => {
    if (!activeHostId?.startsWith('layer:')) return null;
    const lid = activeHostId.slice('layer:'.length);
    return standaloneLayers.find((l) => l.id === lid) || null;
  }, [activeHostId, standaloneLayers]);

  // 3-Month Sliding Window around current viewMonth (saves 90%+ Firestore reads, slides seamlessly to any month/year!)
  const slidingDateRange = useMemo(() => {
    const startDt = new Date(viewYear, viewMonth - 1, 1, 12);
    const endDt = new Date(viewYear, viewMonth + 2, 0, 12);
    return {
      startDate: toYMD(startDt),
      endDate: toYMD(endDt),
    };
  }, [viewYear, viewMonth]);

  const firstPartner = useMemo(() => {
    if (activeHostId?.startsWith('layer:') && resolvedHostStandaloneLayer) {
      const partner = (resolvedHostStandaloneLayer.members || []).find(
        (m) => m && m.id !== user?.id && m.role !== 'owner'
      );
      return partner ? { name: partner.name, userId: partner.id } : null;
    }
    const members = (activeHostSpace?.members || []).filter(
      (m: any) => m && m.userId && m.userId !== user?.id && m.isActive !== false && m.status !== 'removed'
    );
    return members[0] || null;
  }, [activeHostId, resolvedHostStandaloneLayer, activeHostSpace?.members, user?.id]);

  const effectiveConfig: SmartCalendarConfig = useMemo(() => {
    if (!activeHostId) {
      // Pure Personal Calendar Mode (no standalone/space layer selected -> clean calendar without parent coloring!)
      return {
        ...createDefaultCalendarConfig(user?.realName || 'אני', user?.id),
        mode: 'general',
      };
    }
    const hostTemplateId = (activeHostSpace as any)?.templateId || (space as any)?.templateId;
    if (config) {
      // Always honor standalone layer's authoritative mode if user toggled General <-> Parenting
      if (resolvedHostStandaloneLayer) {
        return { ...config, mode: resolvedHostStandaloneLayer.mode };
      }
      // Strict isolation: Rental & Booking spaces must NEVER turn into Co-Parenting/Divorce calendars!
      if (hostTemplateId === 'rental' || hostTemplateId === 'booking_studio') {
        return { ...config, mode: 'general', isSoloMode: true };
      }
      return config;
    }
    const baseCfg = createDefaultCalendarConfig(
      user?.realName || 'אני',
      user?.id,
      firstPartner?.name || 'הורה ב׳',
      firstPartner?.userId
    );
    if (resolvedHostStandaloneLayer) {
      return {
        ...baseCfg,
        mode: resolvedHostStandaloneLayer.mode,
      };
    }
    if (hostTemplateId === 'coparenting') {
      return { ...baseCfg, mode: 'parenting', isSoloMode: false };
    }
    // Safe default for ALL non-coparenting spaces (rental, renovation, health, general, etc.): ALWAYS 'general'!
    return { ...baseCfg, mode: 'general', isSoloMode: true };
  }, [activeHostId, activeHostSpace, resolvedHostStandaloneLayer, config, user?.realName, user?.id, firstPartner?.name, firstPartner?.userId, space]);

  // Subscribe to user's private cross-calendar People Directory (users/{uid}/calendarPeople)
  useEffect(() => {
    if (!user?.id) {
      setUserPeople([]);
      return;
    }
    return subscribeUserCalendarPeople(user.id, setUserPeople);
  }, [user?.id]);

  // Auto-mirror existing children (e.g. הילי, איתי) into the user's private People Directory so they're reusable across ALL calendars!
  useEffect(() => {
    if (!user?.id || !effectiveConfig.children || effectiveConfig.children.length === 0) return;
    void syncChildrenToUserPeople(user.id, effectiveConfig.children, userPeople);
  }, [user?.id, effectiveConfig.children]);

  // Broadcast active mode to the decoupled Bottom Floating Bar (show 🔄 החלף יום ONLY in parenting mode!)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isParenting = effectiveConfig.mode === 'parenting';
    const fire = () =>
      window.dispatchEvent(
        new CustomEvent('smartshare:calendar_mode_change', {
          detail: { isParenting },
        })
      );
    fire();
    const t = window.setTimeout(fire, 60);
    return () => window.clearTimeout(t);
  }, [effectiveConfig.mode]);

  // Subscribe to active host (standalone layer OR space) config + swaps
  useEffect(() => {
    if (!activeHostId) {
      setConfig(null);
      setSwaps([]);
      setLoaded(true);
      return;
    }
    const unsubConfig = subscribeCalendarConfig(activeHostId, (cfg) => {
      calendarLiveArrivedRef.current = true;
      setConfig(cfg);
      setLoaded(true);
    });
    const unsubSwaps = subscribeCalendarSwaps(activeHostId, setSwaps);
    return () => {
      unsubConfig();
      unsubSwaps();
    };
  }, [activeHostId]);

  // Subscribe to events for EVERY checked space layer (3-month sliding window!)
  useEffect(() => {
    const unsubs: Array<() => void> = [];
    activeSpaceLayerIds.forEach((spId) => {
      const unsub = subscribeCalendarEvents(
        spId,
        (evList) => {
          calendarLiveArrivedRef.current = true;
          setEventsBySpaceId((prev) => ({ ...prev, [spId]: evList }));
        },
        slidingDateRange
      );
      unsubs.push(unsub);
    });
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [activeSpaceLayerIds.join(','), slidingDateRange.startDate, slidingDateRange.endDate]);

  // Subscribe to events for EVERY checked standalone Calendar Layer (3-month sliding window!)
  useEffect(() => {
    const unsubs: Array<() => void> = [];
    activeStandaloneLayerIds.forEach((layId) => {
      const unsub = subscribeLayerCalendarEvents(
        layId,
        (evList) => {
          calendarLiveArrivedRef.current = true;
          setEventsByStandaloneLayerId((prev) => ({ ...prev, [layId]: evList }));
        },
        slidingDateRange
      );
      unsubs.push(unsub);
    });
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [activeStandaloneLayerIds.join(','), slidingDateRange.startDate, slidingDateRange.endDate]);

  // Subscribe to Private Personal Calendar Layer (`users/{uid}/personalCalendarEvents`, 3-month sliding window!)
  useEffect(() => {
    if (!user?.id) {
      setPersonalEvents([]);
      return;
    }
    const unsubPersonal = subscribePersonalCalendarEvents(
      user.id,
      (list) => {
        calendarLiveArrivedRef.current = true;
        setPersonalEvents(list);
      },
      slidingDateRange
    );
    return () => unsubPersonal();
  }, [user?.id, slidingDateRange.startDate, slidingDateRange.endDate]);

  // Auto-open Add Event form directly when navigated from Co-Parenting Home "+ הוסף אירוע / חוג"
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const pendingDate = window.sessionStorage.getItem('smartshare_pending_add_event_date');
      if (pendingDate) {
        window.sessionStorage.removeItem('smartshare_pending_add_event_date');
        setSelectedDate(pendingDate);
        setVisualSwapMode(false);
        setDaySheetAutoAdd(true);
        setShowDaySheet(true);
      }
    } catch {}
  }, []);

  // Listen to decoupled Bottom Floating Bar events (Rule 16!)
  const isSyncedBookingsOnly =
    !space?.id && selectedLayerIds.length === 1 && selectedLayerIds[0] === 'synced_bookings';

  useEffect(() => {
    const onQuickAdd = (evt?: Event) => {
      if (isSyncedBookingsOnly) {
        showToast('🔒 שכבת התורים מסונכרנת אוטומטית מול בעלי המקצוע — להוספת משימה עבור לשכבת "🔒 אישי".');
        return;
      }
      const detailDate = (evt as CustomEvent<{ date?: string }> | undefined)?.detail?.date;
      if (detailDate) {
        setSelectedDate(detailDate);
      }
      setVisualSwapMode(false);
      setDaySheetAutoAdd(true);
      setShowDaySheet(true);
    };
    const onOpenLayers = () => setShowLayersDrawer(true);
    const onToggleSwap = () => {
      setVisualSwapMode((prev) => {
        if (prev) {
          setSwapFirstDate(null);
          setSwapSecondDate(null);
          return false;
        }
        setSwapFirstDate(null);
        setSwapSecondDate(null);
        if (resolution === 'day') setResolution('month');
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return true;
      });
    };
    const onOpenSettings = () => {
      // Context-Aware Settings: if user is viewing a single configurable calendar (e.g. Divorce or Kids),
      // jump straight into THAT calendar's settings (with a "→ כל היומנים" back button!).
      const singleSelected = selectedLayerIds.length === 1 ? selectedLayerIds[0] : null;
      const isConfigurable = singleSelected && singleSelected !== 'personal';
      setSettingsLayerId(isConfigurable ? singleSelected : null);
      setShowSettingsSheet(true);
    };
    const onGoToday = () => {
      const d = new Date();
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
      setSelectedDate(toYMD(d));
    };
    const onOpenLearningHub = () => {
      const ownedKids = user?.id
        ? standaloneLayers.filter((l) => l.isKidsLayer && l.ownerId === user.id)
        : [];
      if (ownedKids.length > 0) {
        setParentCommandHubLayer(ownedKids[0]);
      } else {
        setClassHubState({ open: true });
      }
    };

    window.addEventListener('smartshare:calendar_quick_add', onQuickAdd);
    window.addEventListener('smartshare:calendar_open_layers', onOpenLayers);
    window.addEventListener('smartshare:calendar_toggle_swap', onToggleSwap);
    window.addEventListener('smartshare:calendar_open_settings', onOpenSettings);
    window.addEventListener('smartshare:calendar_go_today', onGoToday);
    window.addEventListener('smartshare:calendar_open_learning_hub', onOpenLearningHub);
    return () => {
      window.removeEventListener('smartshare:calendar_quick_add', onQuickAdd);
      window.removeEventListener('smartshare:calendar_open_layers', onOpenLayers);
      window.removeEventListener('smartshare:calendar_toggle_swap', onToggleSwap);
      window.removeEventListener('smartshare:calendar_open_settings', onOpenSettings);
      window.removeEventListener('smartshare:calendar_go_today', onGoToday);
      window.removeEventListener('smartshare:calendar_open_learning_hub', onOpenLearningHub);
    };
  }, [resolution, selectedLayerIds, standaloneLayers, user?.id]);

  // User-customizable layer pill order (Long-Press & Drag in CalendarQuickToolbar, persisted in localStorage)
  const [customLayerOrder, setCustomLayerOrder] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('smartshare_calendar_layer_order_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  const handleReorderLayers = useCallback((orderedIds: string[]) => {
    setCustomLayerOrder(orderedIds);
    try {
      window.localStorage.setItem('smartshare_calendar_layer_order_v1', JSON.stringify(orderedIds));
    } catch {}
  }, []);

  // Build Layer Descriptors for CalendarLayersDrawer
  const layerDescriptors: CalendarLayerDescriptor[] = useMemo(() => {
    const list: CalendarLayerDescriptor[] = [
      {
        id: 'personal',
        title: 'היומן האישי שלי',
        color: '#7c3aed',
        icon: '🔒',
        isPersonal: true,
        partnerNames: [],
        eventCount: personalEvents.length,
      },
      ...(!space?.id && syncedBookingEvents.length > 0
        ? [
            {
              id: 'synced_bookings',
              title: 'תורים (בעלי מקצוע)',
              color: '#0284c7',
              icon: '💈',
              isPersonal: true,
              partnerNames: [],
              eventCount: syncedBookingEvents.length,
            },
          ]
        : []),
    ];
    standaloneLayers.forEach((lay) => {
      // Only count actual invited partners — never count the owner himself as a "partner"
      const pNames = (lay.members || [])
        .filter((m) => m && m.role !== 'owner' && m.id !== user?.id)
        .map((m) => m.name)
        .filter(Boolean);
      list.push({
        id: `layer:${lay.id}`,
        title: lay.title,
        color: lay.color || '#4f46e5',
        icon: lay.icon || '📅',
        isStandalone: true,
        standaloneLayerId: lay.id,
        mode: lay.mode,
        enableTaskAssignee: lay.enableTaskAssignee,
        autoRolloverIncompleteTasks: lay.autoRolloverIncompleteTasks,
        isKidsLayer: Boolean(lay.isKidsLayer),
        kidsRewardGoalXp: lay.kidsRewardGoalXp,
        kidsRewardTitle: lay.kidsRewardTitle,
        kidsRewardDeadline: lay.kidsRewardDeadline,
        kidsRequireParentApproval: lay.kidsRequireParentApproval,
        kidsXpRules: lay.kidsXpRules,
        kidsStudyEnabled: lay.kidsStudyEnabled,
        kidsStudyGrade: lay.kidsStudyGrade,
        kidsStudySubject: lay.kidsStudySubject,
        kidsStudyQuestionCount: lay.kidsStudyQuestionCount,
        kidsFocusUnitId: lay.kidsFocusUnitId,
        kidsFocusUnitIds: lay.kidsFocusUnitIds,
        kidsCustomVocab: lay.kidsCustomVocab,
        kidsOverridesByUser: lay.kidsOverridesByUser,
        kidsProgressByUser: lay.kidsProgressByUser,
        isOwner: lay.ownerId === user?.id,
        inviteCode: lay.inviteCode,
        members: lay.members || [],
        partnerNames: pNames,
        eventCount: (eventsByStandaloneLayerId[lay.id] || []).length,
      });
    });
    calendarSpaces.forEach((sp, idx) => {
      const partners = (sp.members || [])
        .filter((m: any) => m && m.userId !== user?.id && m.isActive !== false && m.status !== 'removed')
        .map((m: any) => m.name || m.realName)
        .filter(Boolean);
      const memberIds = (sp.members || [])
        .filter((m: any) => m && m.userId && m.isActive !== false && m.status !== 'removed')
        .map((m: any) => String(m.userId));
      const guestDoc = guestDocsBySpaceId[sp.id];
      list.push({
        id: sp.id,
        title: sp.title || 'מרחב',
        color: LAYER_COLORS[idx % LAYER_COLORS.length],
        icon: sp.icon || '📅',
        isCurrentSpace: sp.id === space?.id,
        partnerNames: partners,
        spaceMemberIds: memberIds,
        calendarGuests: guestDoc?.guests || [],
        inviteCode: guestDoc?.inviteCode,
        eventCount: (eventsBySpaceId[sp.id] || []).length,
      });
    });
    // External Calendar-Only Guest Spaces (NEVER exposed in Spaces list; finance events stripped!)
    guestSpaceCalendarsOnly.forEach((g, idx) => {
      const visibleEvs = (eventsBySpaceId[g.spaceId] || []).filter(
        (ev) => !ev.spaceMembersOnly && ev.linkedEntityType !== 'invoice'
      );
      list.push({
        id: g.spaceId,
        title: g.spaceTitle || 'יומן משותף',
        color: LAYER_COLORS[(calendarSpaces.length + idx) % LAYER_COLORS.length],
        icon: g.spaceIcon || '📅',
        isCalendarGuestOnly: true,
        partnerNames: [],
        eventCount: visibleEvs.length,
      });
    });
    if (customLayerOrder.length > 0) {
      const orderIndex = new Map<string, number>();
      customLayerOrder.forEach((id, idx) => orderIndex.set(id, idx));
      list.sort((a, b) => {
        const ia = orderIndex.has(a.id) ? orderIndex.get(a.id)! : 9999;
        const ib = orderIndex.has(b.id) ? orderIndex.get(b.id)! : 9999;
        return ia - ib;
      });
    }
    return list;
  }, [standaloneLayers, eventsByStandaloneLayerId, calendarSpaces, guestDocsBySpaceId, guestSpaceCalendarsOnly, eventsBySpaceId, personalEvents.length, syncedBookingEvents.length, space?.id, user?.id, customLayerOrder]);

  // Quick lookup of layer color/icon/title for colored dots on Month Grid & badges in Day Drawer
  const layerMetaMap = useMemo(() => {
    const map: Record<string, { title: string; color: string; icon: string }> = {};
    layerDescriptors.forEach((l) => {
      map[l.id] = { title: l.title, color: l.color, icon: l.icon };
    });
    return map;
  }, [layerDescriptors]);

  // All configurable layers (standalone + space) for the explicit Settings Layer Directory
  const allConfigurableLayers = useMemo(
    () => layerDescriptors.filter((l) => !l.isPersonal),
    [layerDescriptors]
  );

  // Merged visible events across ALL selected layers (Personal + Standalone Layers + Space Layers!)
  const events = useMemo(() => {
    const merged: CalendarEventItem[] = [];
    if (selectedLayerIds.includes('personal')) {
      merged.push(...personalEvents);
    }
    if (!space?.id && selectedLayerIds.includes('synced_bookings')) {
      merged.push(...syncedBookingEvents);
    }
    activeStandaloneLayerIds.forEach((layId) => {
      const layEvents = eventsByStandaloneLayerId[layId] || [];
      merged.push(...layEvents);
    });
    const guestOnlySet = new Set(guestSpaceCalendarsOnly.map((g) => g.spaceId));
    activeSpaceLayerIds.forEach((spId) => {
      const spEvents = eventsBySpaceId[spId] || [];
      if (guestOnlySet.has(spId)) {
        // Strict privacy guard: External Calendar-Only Guests NEVER see partner expenses/receipts!
        merged.push(...spEvents.filter((ev) => !ev.spaceMembersOnly && ev.linkedEntityType !== 'invoice'));
      } else {
        merged.push(...spEvents);
      }
    });
    return merged.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  }, [selectedLayerIds, personalEvents, syncedBookingEvents, space?.id, activeStandaloneLayerIds, eventsByStandaloneLayerId, activeSpaceLayerIds, eventsBySpaceId, guestSpaceCalendarsOnly]);

  const pendingSwapsCount = swaps.filter((s) => s.status === 'pending').length;

  const shiftSelectedDateBy = (deltaDays: number) => {
    const dt = parseYMD(selectedDate);
    dt.setDate(dt.getDate() + deltaDays);
    setSelectedDate(toYMD(dt));
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleToday = () => {
    const d = new Date();
    const todayStr = toYMD(d);
    const alreadyOnCurrentMonth = viewYear === d.getFullYear() && viewMonth === d.getMonth();
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDate(todayStr);
    // If user is already viewing the current month in Month view, tapping "היום" opens today's Day Sheet immediately!
    if (resolution === 'month' && alreadyOnCurrentMonth && !visualSwapMode) {
      setDaySheetAutoAdd(false);
      setShowDaySheet(true);
    }
  };

  const handleSaveConfig = async (next: SmartCalendarConfig) => {
    if (!activeHostId) {
      showToast('במצב אישי טהור אין הגדרות הורות — צור שכבה עצמאית ב-📚 שכבות כדי להגדיר הורות והחלפות.');
      return;
    }
    await saveCalendarConfig(activeHostId, next);
    showToast('✅ הגדרות לוח השנה נשמרו והלוח עודכן!');
  };

  const handleUpdateAlimonyRecord = async (
    ym: string,
    record: any | null,
    eventType: 'paid' | 'confirmed' | 'unpaid'
  ) => {
    if (!activeHostId) return;
    const baseAlimony = effectiveConfig.alimony || {
      enabled: true,
      payingParent: 'parent_a' as ParentRole,
      dueDayOfMonth: 10,
      paidMonths: {},
    };
    const nextPaidMonths = { ...(baseAlimony.paidMonths || {}) };
    if (record) nextPaidMonths[ym] = record;
    else delete nextPaidMonths[ym];

    const nextConfig: SmartCalendarConfig = {
      ...effectiveConfig,
      alimony: { ...baseAlimony, paidMonths: nextPaidMonths },
    };
    await saveCalendarConfig(activeHostId, nextConfig);

    const otherPartnerIds = (space?.members || [])
      .filter((m: any) => m?.userId && m.userId !== user?.id && m.isActive !== false && m.status !== 'removed')
      .map((m: any) => String(m.userId));

    const actor = user?.realName || user?.nickname || 'ההורה השני';
    if (otherPartnerIds.length > 0 && (eventType === 'paid' || eventType === 'confirmed')) {
      const amountLabel = record?.amount ? ` (₪${Number(record.amount).toLocaleString('he-IL')})` : '';
      const title =
        eventType === 'paid'
          ? `💳 דווח תשלום מזונות — ${space?.title || 'הורות משותפת'}`
          : `✅ אושרה קבלת מזונות — ${space?.title || 'הורות משותפת'}`;
      const body =
        eventType === 'paid'
          ? `${actor} סימן/ה שתשלום המזונות${amountLabel} בוצע${record?.receiptUrl ? ' וצורפה אסמכתא' : ''} — לחץ לאישור קבלה.`
          : `${actor} אישר/ה את קבלת תשלום המזונות לחודש ${ym}!`;
      triggerPushNotification(
        otherPartnerIds,
        title,
        body,
        space?.id ? `/space/${space.id}?tab=smart_calendar` : '/calendar'
      ).catch(() => {});
    }

    showToast(
      eventType === 'paid'
        ? '✅ תשלום המזונות נשמר ונשלחה התראת Push להורה השני!'
        : eventType === 'confirmed'
        ? '🤝 קבלת המזונות אושרה ונשמרה בתיעוד!'
        : '↩️ סימון התשלום בוטל.'
    );
  };

  const handleToggleBagItem = async (bagId: string) => {
    if (!activeHostId) return;
    const nextBag = (effectiveConfig.handoverBag || []).map((b) =>
      b.id === bagId ? { ...b, checked: !b.checked } : b
    );
    await saveCalendarConfig(activeHostId, { ...effectiveConfig, handoverBag: nextBag });
  };

  const handleAddBagItem = async (label: string) => {
    if (!activeHostId) return;
    const nextBag = [
      ...(effectiveConfig.handoverBag || []),
      { id: `bag_${Date.now()}`, label, checked: false },
    ];
    await saveCalendarConfig(activeHostId, { ...effectiveConfig, handoverBag: nextBag });
  };

  const handleRemoveBagItem = async (bagId: string) => {
    if (!activeHostId) return;
    const nextBag = (effectiveConfig.handoverBag || []).filter((b) => b.id !== bagId);
    await saveCalendarConfig(activeHostId, { ...effectiveConfig, handoverBag: nextBag });
  };

  // Horizontal Swipe Gesture for Month / Week / Day navigation (Natural RTL Hebrew calendar swipe:
  // swipe right -> next month/week/day from the left, swipe left -> previous month/week/day from the right!)
  const swipeHandlers = useHorizontalSwipe({
    onSwipeLeft: () => {
      if (resolution === 'month') handlePrevMonth();
      else if (resolution === 'week') shiftSelectedDateBy(-7);
      else shiftSelectedDateBy(-1);
    },
    onSwipeRight: () => {
      if (resolution === 'month') handleNextMonth();
      else if (resolution === 'week') shiftSelectedDateBy(7);
      else shiftSelectedDateBy(1);
    },
  });

  const handleCalendarDateTap = (ymd: string) => {
    if (!visualSwapMode) {
      setSelectedDate(ymd);
      const dt = parseYMD(ymd);
      setViewYear(dt.getFullYear());
      setViewMonth(dt.getMonth());
      setDaySheetAutoAdd(false);
      setShowDaySheet(true);
      return;
    }
    const todayStr = toYMD(new Date());
    if (ymd < todayStr) {
      showToast('⏳ לא ניתן לבקש החלפת יום על תאריך שכבר עבר.');
      return;
    }
    if (!swapFirstDate) {
      setSwapFirstDate(ymd);
      return;
    }
    if (swapFirstDate === ymd) {
      setSwapFirstDate(null);
      setSwapSecondDate(null);
      return;
    }
    if (swapSecondDate === ymd) {
      setSwapSecondDate(null);
      return;
    }
    setSwapSecondDate(ymd);
  };

  const exitVisualSwap = () => {
    setVisualSwapMode(false);
    setSwapFirstDate(null);
    setSwapSecondDate(null);
  };

  const handleConfirmVisualSwap = async () => {
    if (!swapFirstDate || !activeHostId) {
      showToast('כדי לבצע החלפת ימים יש לסמן שכבת יומן ב-📚 שכבות.');
      return;
    }
    setVisualSwapSaving(true);
    try {
      const firstRes = resolveDayCustody(swapFirstDate, effectiveConfig, swaps);
      const fromParent: ParentRole = firstRes.overallParent === 'parent_b' ? 'parent_b' : 'parent_a';
      const toParent: ParentRole = fromParent === 'parent_a' ? 'parent_b' : 'parent_a';
      const isTwoWay = Boolean(swapSecondDate);
      const isPendingApproval = !effectiveConfig.isSoloMode;

      await requestCustodySwap(activeHostId, {
        type: isTwoWay ? 'two_way' : 'one_time',
        targetDate: swapFirstDate,
        endDate: swapFirstDate,
        ...(isTwoWay && swapSecondDate
          ? { returnDate: swapSecondDate, returnEndDate: swapSecondDate }
          : {}),
        fromParent,
        toParent,
        childIds: 'all',
        status: isPendingApproval ? 'pending' : 'recorded_solo',
        requestedBy: user?.id || 'me',
        requestedByName: user?.realName || 'הורה',
      });
      if (isPendingApproval) {
        notifyOtherParentOfSwap('requested', {
          targetDate: swapFirstDate,
          returnDate: swapSecondDate || undefined,
          type: isTwoWay ? 'two_way' : 'one_time',
        });
      }
      showToast(
        isPendingApproval
          ? '⏳ בקשת ההחלפה נשלחה להורה השני ומסומנת כממתינה לאישור!'
          : isTwoWay
          ? '🔄 ההחלפה בין שני הימים בוצעה ועודכנה בלוח!'
          : '🔄 העברת היום בוצעה ועודכנה בלוח!'
      );
      exitVisualSwap();
    } finally {
      setVisualSwapSaving(false);
    }
  };

  /** DRY Push Notification dispatcher for Custody Swap requests & responses (Full-Picture Transparency!) */
  const notifyOtherParentOfSwap = (
    kind: 'requested' | 'approved' | 'declined',
    details: { targetDate: string; returnDate?: string; requestedBy?: string; type?: SwapRequestItem['type'] }
  ) => {
    const myUid = user?.id || '';
    const myName = user?.realName || user?.nickname || 'הורה';
    const targetSet = new Set<string>();

    if (kind === 'approved' || kind === 'declined') {
      if (details.requestedBy && details.requestedBy !== myUid && details.requestedBy !== 'me') {
        targetSet.add(details.requestedBy);
      }
    } else {
      const pAId = effectiveConfig.parents.parent_a?.userId;
      const pBId = effectiveConfig.parents.parent_b?.userId;
      if (pAId && pAId !== myUid) targetSet.add(pAId);
      if (pBId && pBId !== myUid) targetSet.add(pBId);

      // Also include co-parent from active Space or standalone layer if userIds weren't manually linked yet
      const activeSp = calendarSpaces.find((s) => s.id === activeHostId);
      if (activeSp) {
        if (activeSp.creatorId && activeSp.creatorId !== myUid) targetSet.add(activeSp.creatorId);
        (activeSp.members || []).forEach((m: any) => {
          if (m?.userId && m.userId !== myUid && m.status !== 'inactive') targetSet.add(m.userId);
        });
      }
      const activeLayerObj = standaloneLayers.find((l) => `layer:${l.id}` === activeHostId);
      if (activeLayerObj) {
        (activeLayerObj.memberIds || []).forEach((uid: string) => {
          if (uid && uid !== myUid) targetSet.add(uid);
        });
      }
    }

    const targets = Array.from(targetSet);
    if (targets.length === 0) return;

    const dateDesc = details.returnDate
      ? `${details.targetDate} תמורת ${details.returnDate}`
      : details.targetDate;
    const isShiftForward = details.type === 'shift_forward';
    const isTwoWay = details.type === 'two_way' || Boolean(details.returnDate);

    if (kind === 'requested') {
      const title = isShiftForward
        ? '⚠️ בקשה להיפוך מחזור השבתות קדימה (ממתין לאישור)'
        : isTwoWay
          ? '🔄 בקשת החלפת יום הדדית נקודתית (ממתין לאישור)'
          : '📌 בקשה להעברת יום נקודתית (ממתין לאישור)';
      const body = isShiftForward
        ? `${myName} מבקש/ת להפוך את כל סבב השבתות מכאן והלאה החל מ-${details.targetDate}. שימו לב: אישור הבקשה ישנה את כל השבתות העתידיות!`
        : isTwoWay
          ? `${myName} ביקש/ה להחליף את ${dateDesc} (שינוי נקודתי בלבד — לאחר מכן הרוטציה הרגילה חוזרת כרגיל).`
          : `${myName} ביקש/ה להעביר את ${details.targetDate} (שינוי נקודתי ללא תמורה וללא שינוי בסבב השבתות בהמשך).`;
      void triggerPushNotification(targets, title, body, {
        tag: 'calendar_swap_request',
        icon: '/icons/calendar-192x192.png',
      });
    } else if (kind === 'approved') {
      void triggerPushNotification(
        targets,
        isShiftForward ? '✅ היפוך מחזור השבתות אושר!' : '✅ החלפת היום אושרה!',
        isShiftForward
          ? `${myName} אישר/ה את היפוך סבב השבתות החל מ-${details.targetDate}.`
          : `${myName} אישר/ה את בקשת ההחלפה לתאריך ${dateDesc}.`,
        { tag: 'calendar_swap_response', icon: '/icons/calendar-192x192.png' }
      );
    } else {
      void triggerPushNotification(
        targets,
        '❌ בקשת החלפת היום נדחתה',
        `${myName} דחה/תה את בקשת ההחלפה לתאריך ${dateDesc}.`,
        { tag: 'calendar_swap_response', icon: '/icons/calendar-192x192.png' }
      );
    }
  };

  const isCoParentingSpace = (space as any)?.templateId === 'coparenting';

  // Active Calendar Alarm Clock Engine for all non-CoParenting calendars (CoParentingHub runs its own)
  const {
    activeReminder: calActiveReminder,
    dismissReminder: dismissCalReminder,
    snoozeReminder: snoozeCalReminder,
  } = useCalendarEventReminders({
    events: isCoParentingSpace ? [] : events,
    currentUserId: user?.id,
    spaceTitle: space?.title || 'היומן שלי',
  });

  const sharedSpaceOptions = useMemo(() => {
    if ((isCoParentingSpace || isDedicatedRental) && space?.id) {
      return [{ id: space.id, title: space.title || (isDedicatedRental ? 'שכירות ונכסים' : 'הורות משותפת'), icon: space.icon || (isDedicatedRental ? '🏠' : '👨‍👩‍👧‍👦') }];
    }
    const opts: Array<{ id: string; title: string; icon?: string }> = [];
    // Put currently checked layers FIRST so the active layer is always pre-selected, followed by any other layers
    standaloneLayers
      .filter((l) => activeStandaloneLayerIds.includes(l.id))
      .forEach((l) => opts.push({ id: `layer:${l.id}`, title: l.title, icon: l.icon }));
    calendarSpaces
      .filter((sp) => activeSpaceLayerIds.includes(sp.id))
      .forEach((sp) => opts.push({ id: sp.id, title: sp.title || 'מרחב', icon: sp.icon }));
    standaloneLayers
      .filter((l) => !activeStandaloneLayerIds.includes(l.id))
      .forEach((l) => opts.push({ id: `layer:${l.id}`, title: l.title, icon: l.icon }));
    calendarSpaces
      .filter((sp) => !activeSpaceLayerIds.includes(sp.id))
      .forEach((sp) => opts.push({ id: sp.id, title: sp.title || 'מרחב', icon: sp.icon }));
    return opts;
  }, [isCoParentingSpace, space?.id, space?.title, space?.icon, standaloneLayers, activeStandaloneLayerIds, calendarSpaces, activeSpaceLayerIds]);

  const handleAddCalendarEvent = async (
    ev: Omit<CalendarEventItem, 'id' | 'createdAt'>,
    targetLayerId?: string
  ) => {
    // Hard Read-Only Mirror Guard: NEVER allow manual tasks/events to save or silently fall back
    // into another shared layer (like kids/divorce) when viewing the `💈 תורים` layer!
    if (isSyncedBookingsOnly || targetLayerId === 'synced_bookings') {
      showToast('🔒 שכבת התורים מסונכרנת אוטומטית — לא ניתן להוסיף אליה משימות ידנית.');
      return;
    }
    const authorName = user?.realName || user?.nickname || (user as any)?.displayName || 'שותף';
    const enrichedEv = { ...ev, createdByName: ev.createdByName || authorName };
    const destId = ev.visibility === 'private' ? null : (targetLayerId || activeHostId || sharedSpaceOptions[0]?.id || null);
    if ((ev.visibility === 'private' || !destId) && user?.id) {
      await createPersonalCalendarEvent(user.id, { ...enrichedEv, visibility: 'private' });
      if (!selectedLayerIds.includes('personal')) {
        updateSelectedLayers((prev) => (prev.includes('personal') ? prev : [...prev, 'personal']));
      }
      showToast('🔒 נשמר ביומן האישי שלך בלבד!');
    } else if (destId && destId.startsWith('layer:')) {
      const layId = destId.replace(/^layer:/, '');
      await createLayerCalendarEvent(layId, { ...enrichedEv, visibility: 'shared' });
      if (!selectedLayerIds.includes(destId)) {
        updateSelectedLayers((prev) => (prev.includes(destId) ? prev : [...prev, destId]));
      }
      const layTitle = standaloneLayers.find((l) => l.id === layId)?.title;
      showToast(layTitle ? `📅 נשמר ביומן "${layTitle}"!` : '📅 נשמר ביומן!');
    } else if (destId) {
      await createCalendarEvent(destId, { ...enrichedEv, visibility: 'shared' });
      if (!selectedLayerIds.includes(destId)) {
        updateSelectedLayers((prev) => (prev.includes(destId) ? prev : [...prev, destId]));
      }
      const destSpace = calendarSpaces.find((s) => s.id === destId) || (space?.id === destId ? space : undefined);
      const destTitle = destSpace?.title;
      // Notify other space members / co-parent immediately about the new shared calendar event!
      if (destSpace) {
        const myUid = user?.id || '';
        const targetIds = new Set<string>();
        if (destSpace.creatorId && destSpace.creatorId !== myUid) targetIds.add(destSpace.creatorId);
        (destSpace.members || []).forEach((m: any) => {
          if (m?.userId && m.userId !== myUid && m.status !== 'inactive') targetIds.add(m.userId);
        });
        if (targetIds.size > 0) {
          const timePart = enrichedEv.time ? ` בשעה ${enrichedEv.time}` : '';
          const duePart = enrichedEv.dueDate
            ? ` • ⏳ עד ${enrichedEv.dueDate.split('-').reverse().slice(0, 2).join('/')}${enrichedEv.dueTime ? ` ${enrichedEv.dueTime}` : ''}`
            : '';
          const isAssignedToPartner =
            Boolean(enrichedEv.assigneeUserId && enrichedEv.assigneeUserId !== 'all' && enrichedEv.assigneeUserId !== user?.id);
          const pushTitle = isAssignedToPartner
            ? `👤 הוקצתה לך משימה: ${enrichedEv.title}`
            : `📅 אירוע חדש ביומן: ${enrichedEv.title}`;
          void triggerPushNotification(
            isAssignedToPartner && enrichedEv.assigneeUserId ? [enrichedEv.assigneeUserId] : Array.from(targetIds),
            pushTitle,
            `${authorName} הוסיף/ה ל-${enrichedEv.date}${timePart}${duePart}${enrichedEv.location ? ` • 📍 ${enrichedEv.location}` : ''}.`,
            { tag: `cal_new_event_${destId}`, icon: '/icons/calendar-192x192.png' }
          );
        }
      }
      showToast(destTitle ? `🌐 נשמר ביומן "${destTitle}"!` : '🌐 נשמר ביומן המשותף!');
    }
  };

  const [dismissedApprovalEventIds, setDismissedApprovalEventIds] = useState<Record<string, boolean>>({});

  const pendingApprovalState = useMemo<{ event: CalendarEventItem; mode: 'urgent_update' | 'new_event'; dismissKey: string } | null>(() => {
    if (!user?.id || typeof window === 'undefined') return null;
    const todayIso = toYMD(new Date());

    // Priority 1: On-demand Urgent Highlighted Alert sent by another member (always pops up like 30-min alarm!)
    const urgentEv = events.find((ev) => {
      if (!ev || ev.deletedAt || !ev.urgentAlert?.id || !ev.urgentAlert.highlight) return false;
      if (ev.date < todayIso) return false;
      if (ev.urgentAlert.sentBy === user.id) return false;
      const dismissKey = `ua_${ev.urgentAlert.id}`;
      if (dismissedApprovalEventIds[dismissKey]) return false;
      const alreadyAcked =
        Array.isArray(ev.urgentAlert.ackedBy) && ev.urgentAlert.ackedBy.some((a) => a.userId === user.id);
      return !alreadyAcked;
    });
    if (urgentEv && urgentEv.urgentAlert) {
      return { event: urgentEv, mode: 'urgent_update', dismissKey: `ua_${urgentEv.urgentAlert.id}` };
    }

    // Priority 2: Standard new-event confirmation request (respects user's Calendar Settings toggle)
    try {
      if (localStorage.getItem('smartshare_cal_approval_popup') === '0') return null;
    } catch {}
    const newEv = events.find((ev) => {
      if (!ev || ev.deletedAt || !ev.requireConfirmation) return false;
      if (ev.date < todayIso) return false;
      if (ev.createdBy === user.id) return false;
      if (dismissedApprovalEventIds[ev.id]) return false;
      const alreadyResponded = Array.isArray(ev.confirmations) && ev.confirmations.some((c) => c.userId === user.id);
      return !alreadyResponded;
    });
    return newEv ? { event: newEv, mode: 'new_event', dismissKey: newEv.id } : null;
  }, [events, user?.id, dismissedApprovalEventIds]);

  const handleSendUrgentEventAlert = async (ev: CalendarEventItem, highlight: string) => {
    const cleanHighlight = highlight.trim();
    if (!user?.id || !cleanHighlight) return;
    const myName = user.realName || user.nickname || 'שותף';
    const alertObj = {
      id: `ua_${Date.now()}`,
      highlight: cleanHighlight,
      sentBy: user.id,
      sentByName: myName,
      sentAt: new Date().toISOString(),
      ackedBy: [],
    };
    await handleUpdateCalendarEvent(ev, { urgentAlert: alertObj });

    // Send high-priority Push to all other members of this layer/space
    const targetIds = new Set<string>();
    if (ev.spaceId?.startsWith('layer:')) {
      const layId = ev.spaceId.replace(/^layer:/, '');
      const lay = standaloneLayers.find((l) => l.id === layId);
      if (lay) {
        if (lay.ownerId && lay.ownerId !== user.id) targetIds.add(lay.ownerId);
        (lay.memberIds || []).forEach((mid) => {
          if (mid && mid !== user.id) targetIds.add(mid);
        });
      }
    } else if (ev.spaceId) {
      const sp = calendarSpaces.find((s) => s.id === ev.spaceId) || (space?.id === ev.spaceId ? space : undefined);
      if (sp) {
        if (sp.creatorId && sp.creatorId !== user.id) targetIds.add(sp.creatorId);
        (sp.members || []).forEach((m: any) => {
          if (m?.userId && m.userId !== user.id && m.status !== 'inactive') targetIds.add(m.userId);
        });
      }
    }
    let deliveredCount = 0;
    if (targetIds.size > 0) {
      const pushRes = await triggerPushNotification(
        Array.from(targetIds),
        `🚨 עדכון דחוף: ${ev.title}`,
        `⚡ ${cleanHighlight} (${myName}) — לחץ לאישור שראית!`,
        { url: '/calendar', tag: `cal_urgent_${ev.id}_${alertObj.id}`, icon: '/icons/calendar-192x192.png' }
      );
      deliveredCount = pushRes.sent || 0;
    }
    await handleUpdateCalendarEvent(ev, { urgentAlert: { ...alertObj, pushDeliveredCount: deliveredCount } });
    if (deliveredCount > 0) {
      showToast(`🚨 ההתראה נמסרה ל-${deliveredCount} מכשיר/ים ותקפוץ לאישור!`);
    } else if (targetIds.size > 0) {
      showToast('⚠️ העדכון נשמר ביומן, אך למכשיר השותף אין התראות Push פעילות — שלח לו בוואטסאפ!');
    } else {
      showToast('🚨 העדכון נשמר ביומן.');
    }
  };

  const handleRespondToEventConfirmation = async (
    ev: CalendarEventItem,
    status: 'accepted' | 'declined',
    note?: string,
    mode: 'new_event' | 'urgent_update' = 'new_event'
  ) => {
    if (!user?.id) return;
    const myName = user.realName || user.nickname || 'שותף';

    if (mode === 'urgent_update' && ev.urgentAlert) {
      const prevAcked = Array.isArray(ev.urgentAlert.ackedBy)
        ? ev.urgentAlert.ackedBy.filter((a) => a.userId !== user.id)
        : [];
      const nextUrgentAlert = {
        ...ev.urgentAlert,
        ackedBy: [
          ...prevAcked,
          { userId: user.id, name: myName, ackedAt: new Date().toISOString() },
        ],
      };
      await handleUpdateCalendarEvent(ev, { urgentAlert: nextUrgentAlert });
      setDismissedApprovalEventIds((prev) => ({ ...prev, [`ua_${ev.urgentAlert!.id}`]: true }));
      if (ev.urgentAlert.sentBy && ev.urgentAlert.sentBy !== user.id) {
        void triggerPushNotification(
          [ev.urgentAlert.sentBy],
          status === 'accepted'
            ? `✅ ${myName} אישר/ה את העדכון הדחוף: ${ev.title}`
            : `💬 ${myName} הגיב/ה לעדכון: ${ev.title}`,
          status === 'accepted'
            ? `ראיתי ואישרתי: "${ev.urgentAlert.highlight}"`
            : `${note || 'לא מסתדר כרגע — נדבר.'}`,
          { tag: `cal_urgent_ack_${ev.urgentAlert.id}`, icon: '/icons/calendar-192x192.png' }
        );
      }
      showToast(status === 'accepted' ? '✅ אישור הצפייה נשלח!' : '💬 ההערה נשלחה לשולח העדכון.');
      if (status === 'accepted' && ev.spaceId?.startsWith('layer:')) {
        const layId = ev.spaceId.replace(/^layer:/, '');
        const kidsLay = standaloneLayers.find((l) => l.id === layId && l.isKidsLayer && l.ownerId !== user.id);
        if (kidsLay) {
          const xpRes = await awardKidsLayerXp(kidsLay, user.id, 15);
          showToast(
            xpRes.justReachedGoal
              ? `🏆 יש!! הגעת ליעד (${xpRes.nextXp} נק׳) — מגיע לך: ${kidsLay.kidsRewardTitle || 'פרס'}!`
              : `🔥 +15 נק׳! רצף ${xpRes.nextStreak} ימים • סה״כ ${xpRes.nextXp} נק׳`
          );
          if (xpRes.justReachedGoal && kidsLay.ownerId) {
            void triggerPushNotification(
              [kidsLay.ownerId],
              `🏆 ${myName} הגיע ליעד ביומן!`,
              `${myName} צבר/ה ${xpRes.nextXp} נק׳ בשכבת "${kidsLay.title}" — הפרס המוסכם: ${kidsLay.kidsRewardTitle || 'פרס מיוחד'}!`,
              { url: '/calendar', tag: `kids_goal_${kidsLay.id}_${user.id}`, icon: '/icons/calendar-192x192.png' }
            );
          }
        }
      }
      return;
    }

    const existing = Array.isArray(ev.confirmations) ? ev.confirmations.filter((c) => c.userId !== user.id) : [];
    const nextConfirmations = [
      ...existing,
      {
        userId: user.id,
        name: myName,
        status,
        ...(note ? { note } : {}),
        respondedAt: new Date().toISOString(),
      },
    ];
    await handleUpdateCalendarEvent(ev, { confirmations: nextConfirmations });
    setDismissedApprovalEventIds((prev) => ({ ...prev, [ev.id]: true }));
    if (ev.createdBy && ev.createdBy !== user.id) {
      void triggerPushNotification(
        [ev.createdBy],
        status === 'accepted' ? `✅ ${myName} אישר/ה: ${ev.title}` : `💬 ${myName} שלח/ה הערה: ${ev.title}`,
        status === 'accepted'
          ? `ראיתי ואישרתי את הפגישה ב-${ev.date}${ev.time ? ` בשעה ${ev.time}` : ''}.`
          : `${note || 'לא מסתדר כרגע — נדבר.'}`,
        { tag: `cal_confirm_${ev.id}`, icon: '/icons/calendar-192x192.png' }
      );
    }
    showToast(status === 'accepted' ? '✅ האישור נשלח בהצלחה!' : '💬 ההערה נשלחה ליוצר הפגישה.');
    if (status === 'accepted' && ev.spaceId?.startsWith('layer:')) {
      const layId = ev.spaceId.replace(/^layer:/, '');
      const kidsLay = standaloneLayers.find((l) => l.id === layId && l.isKidsLayer && l.ownerId !== user.id);
      if (kidsLay) {
        const xpRes = await awardKidsLayerXp(kidsLay, user.id, 15);
        showToast(
          xpRes.justReachedGoal
            ? `🏆 יש!! הגעת ליעד (${xpRes.nextXp} נק׳) — מגיע לך: ${kidsLay.kidsRewardTitle || 'פרס'}!`
            : `🔥 +15 נק׳! רצף ${xpRes.nextStreak} ימים • סה״כ ${xpRes.nextXp} נק׳`
        );
        if (xpRes.justReachedGoal && kidsLay.ownerId) {
          void triggerPushNotification(
            [kidsLay.ownerId],
            `🏆 ${myName} הגיע ליעד ביומן!`,
            `${myName} צבר/ה ${xpRes.nextXp} נק׳ בשכבת "${kidsLay.title}" — הפרס המוסכם: ${kidsLay.kidsRewardTitle || 'פרס מיוחד'}!`,
            { url: '/calendar', tag: `kids_goal_${kidsLay.id}_${user.id}`, icon: '/icons/calendar-192x192.png' }
          );
        }
      }
    }
  };

  const [personalAutoRollover, setPersonalAutoRollover] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('smartshare_calendar_auto_rollover_v1') === '1';
    } catch {
      return false;
    }
  });
  const handleTogglePersonalAutoRollover = (next: boolean) => {
    setPersonalAutoRollover(next);
    try {
      window.localStorage.setItem('smartshare_calendar_auto_rollover_v1', next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    showToast(
      next
        ? '🔄 העברה אוטומטית של משימות שלא הסתיימו ליום הבא הופעלה!'
        : '⏸️ העברה אוטומטית של משימות כובתה.'
    );
  };

  // Opt-In Auto-Rollover Engine: strictly rolls over incomplete `category === 'task'` items from past dates to today!
  const rolledOverIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!user?.id || !events || events.length === 0) return;
    const todayStr = toYMD(new Date());
    const enabledLayerIds = new Set(
      standaloneLayers.filter((l) => Boolean(l.autoRolloverIncompleteTasks)).map((l) => `layer:${l.id}`)
    );

    const toRollover = events.filter((ev) => {
      if (!ev?.id || ev.deletedAt || ev.completed || ev.syncedBooking) return false;
      if (ev.category !== 'task') return false; // NEVER move doctor appointments, meetings, school or activities!
      if (!ev.date || ev.date >= todayStr) return false;
      if (rolledOverIdsRef.current.has(ev.id)) return false;

      if (ev.visibility === 'private') {
        return personalAutoRollover;
      }
      if (ev.spaceId && enabledLayerIds.has(ev.spaceId)) {
        return true;
      }
      return false;
    });

    if (toRollover.length === 0) return;
    toRollover.forEach((ev) => rolledOverIdsRef.current.add(ev.id));

    void (async () => {
      for (const ev of toRollover) {
        try {
          const patch = {
            date: todayStr,
            rolledOverFromDate: ev.rolledOverFromDate || ev.date,
          };
          if (ev.spaceId && ev.spaceId.startsWith('layer:')) {
            await updateLayerCalendarEvent(ev.spaceId.replace(/^layer:/, ''), ev.id, patch);
          } else {
            await updateCalendarEvent(activeHostSpace?.id || '', user.id, ev, patch);
          }
        } catch (err) {
          console.error('[SmartCalendar] auto-rollover failed for task:', ev.id, err);
        }
      }
    })();
  }, [events, personalAutoRollover, standaloneLayers, user?.id, activeHostSpace?.id]);

  const handleUpdateCalendarEvent = async (
    ev: CalendarEventItem,
    patch: Partial<Omit<CalendarEventItem, 'id' | 'createdAt'>>
  ) => {
    if (ev.spaceId && ev.spaceId.startsWith('layer:')) {
      await updateLayerCalendarEvent(ev.spaceId.replace(/^layer:/, ''), ev.id, patch);
    } else {
      await updateCalendarEvent(activeHostSpace?.id || '', user?.id || 'me', ev, patch);
    }
    // Targeted Push notification when assigning a task to a partner!
    if (
      patch.assigneeUserId &&
      patch.assigneeUserId !== 'all' &&
      patch.assigneeUserId !== ev.assigneeUserId &&
      patch.assigneeUserId !== user?.id
    ) {
      const dueStr = (patch.dueDate || ev.dueDate)
        ? ` (עד ${(patch.dueDate || ev.dueDate)!.split('-').reverse().slice(0, 2).join('/')})`
        : '';
      void triggerPushNotification(
        [patch.assigneeUserId],
        `👤 הוקצתה לך משימה`,
        `${user?.realName || user?.nickname || 'שותף'} שייך אליך: ${patch.title || ev.title}${dueStr}`,
        { url: '/calendar', tag: `task_assign_${ev.id}`, icon: '/icons/calendar-192x192.png' }
      );
    }
    if (patch.date && patch.date !== ev.date) {
      const targetDt = parseYMD(patch.date);
      const niceDate = `${targetDt.getDate()} ב${HEBREW_MONTHS[targetDt.getMonth()]}`;
      showToast(`📅 ההודעה הועברה בהצלחה ל-${niceDate}!`);
    } else if (patch.assigneeUserId && patch.assigneeUserId !== ev.assigneeUserId) {
      showToast(
        patch.assigneeUserId === user?.id
          ? '🙋 המשימה עברה לאחריותך!'
          : `👤 המשימה שויכה ל-${patch.assigneeName || 'שותף'}!`
      );
    } else {
      showToast('✅ הפרטים עודכנו ונשמרו ביומן!');
    }
  };

  const moveLayerOptions = useMemo(() => {
    const opts: Array<{ id: string; title: string; icon?: string }> = [
      { id: 'personal', title: 'היומן האישי שלי', icon: '🔒' },
    ];
    standaloneLayers.forEach((l) => {
      opts.push({ id: `layer:${l.id}`, title: l.title || 'שכבה', icon: l.icon || '📅' });
    });
    const seen = new Set<string>(opts.map((o) => o.id));
    calendarSpaces.forEach((sp) => {
      if (sp?.id && !seen.has(sp.id)) {
        seen.add(sp.id);
        opts.push({ id: sp.id, title: sp.title || 'מרחב', icon: sp.icon || '🌐' });
      }
    });
    if (space?.id && !seen.has(space.id)) {
      opts.push({ id: space.id, title: space.title || 'מרחב נוכחי', icon: space.icon || '📅' });
    }
    return opts;
  }, [standaloneLayers, calendarSpaces, space?.id, space?.title, space?.icon]);

  const handleMoveCalendarEvent = async (
    ev: CalendarEventItem,
    targetDate: string,
    targetLayerId?: string
  ) => {
    const currentLayerId = ev.visibility === 'private' ? 'personal' : (ev.spaceId || activeHostId || '');
    const resolvedTarget = targetLayerId || currentLayerId;
    const nextDate = targetDate || ev.date;

    // Same layer: lightweight in-place date update
    if (!resolvedTarget || resolvedTarget === currentLayerId) {
      if (nextDate !== ev.date) {
        await handleUpdateCalendarEvent(ev, { date: nextDate });
      }
      return;
    }

    // Cross-layer move: create safely in destination FIRST, then remove from source (Zero Data Loss — Rule 9)
    const { id: _oldId, createdAt: _oldCreatedAt, deletedAt: _oldDel, spaceId: _oldSpaceId, ...rest } = ev as any;
    const destPayload: Omit<CalendarEventItem, 'id' | 'createdAt'> = {
      ...rest,
      date: nextDate,
      visibility: resolvedTarget === 'personal' ? 'private' : 'shared',
    };

    if (resolvedTarget === 'personal' && user?.id) {
      await createPersonalCalendarEvent(user.id, destPayload);
    } else if (resolvedTarget.startsWith('layer:')) {
      await createLayerCalendarEvent(resolvedTarget.replace(/^layer:/, ''), destPayload);
    } else {
      await createCalendarEvent(resolvedTarget, destPayload);
    }

    // Destination confirmed — now delete from old layer
    const deleterId = user?.id || 'me';
    const deleterName = user?.realName || user?.nickname || (user as any)?.displayName || 'שותף';
    if (ev.visibility === 'private' && user?.id) {
      await deletePersonalCalendarEvent(user.id, ev.id);
    } else if (ev.spaceId && ev.spaceId.startsWith('layer:')) {
      await softDeleteLayerCalendarEvent(ev.spaceId.replace(/^layer:/, ''), ev.id, deleterId, deleterName);
    } else if (ev.spaceId || activeHostSpace?.id) {
      await softDeleteCalendarEvent(ev.spaceId || activeHostSpace!.id, ev.id, deleterId, deleterName);
    }

    if (!selectedLayerIds.includes(resolvedTarget)) {
      updateSelectedLayers((prev) => (prev.includes(resolvedTarget) ? prev : [...prev, resolvedTarget]));
    }

    const destLabel = moveLayerOptions.find((o) => o.id === resolvedTarget)?.title || 'השכבה שנבחרה';
    const targetDt = parseYMD(nextDate);
    const niceDate = `${targetDt.getDate()} ב${HEBREW_MONTHS[targetDt.getMonth()]}`;
    showToast(`📚 הועבר בהצלחה אל "${destLabel}" (${niceDate})!`);
  };

  const handleDeleteCalendarEvent = async (ev: CalendarEventItem) => {
    const deleterId = user?.id || 'me';
    const deleterName = user?.realName || user?.nickname || (user as any)?.displayName || 'שותף';
    if (ev.visibility === 'private' && user?.id) {
      await deletePersonalCalendarEvent(user.id, ev.id);
    } else if (ev.spaceId && ev.spaceId.startsWith('layer:')) {
      // Soft-delete with audit trail so partners always see who deleted what & when!
      await softDeleteLayerCalendarEvent(ev.spaceId.replace(/^layer:/, ''), ev.id, deleterId, deleterName);
      showToast('🗑️ נמחק ותועד בהיסטוריית היום.');
    } else if (ev.spaceId || activeHostSpace?.id) {
      await softDeleteCalendarEvent(ev.spaceId || activeHostSpace!.id, ev.id, deleterId, deleterName);
      showToast('🗑️ נמחק ותועד בהיסטוריית היום.');
    }
  };

  const activeKidsLayersInfo = useMemo(
    () =>
      standaloneLayers
        .filter((l) => l.isKidsLayer && selectedLayerIds.includes(`layer:${l.id}`))
        .map((l) => {
          const isOwner = l.ownerId === user?.id;
          const entries = Object.entries(l.kidsProgressByUser || {})
            .filter(([uid]) => uid !== l.ownerId && (isOwner || uid === user?.id))
            .map(([uid, prog]) => ({
              name: l.members?.find((m) => m.id === uid)?.name || 'ילד/ה',
              xp: prog.xp || 0,
              streakDays: prog.streakDays || 0,
            }));
          return {
            id: l.id,
            title: l.title,
            rewardTitle: (l.kidsRewardTitle || 'פרס מיוחד 🏆').trim(),
            goalXp: Number(l.kidsRewardGoalXp || 200),
            deadline: l.kidsRewardDeadline || undefined,
            isOwner,
            customVocabCount: (l.kidsCustomVocab || []).length,
            customVocabItems: (l.kidsCustomVocab || []).map((w) => ({
              examEventId: w.examEventId,
              examDate: w.examDate,
            })),
            progressEntries: entries,
          };
        }),
    [standaloneLayers, selectedLayerIds, user?.id]
  );

  const [kidsCelebration, setKidsCelebration] = useState<{
    layer: StandaloneCalendarLayer;
    rewardTitle: string;
    xp: number;
    goalXp: number;
    streakDays: number;
    challengesWon: number;
  } | null>(null);

  const [kidsChestState, setKidsChestState] = useState<{
    layer: StandaloneCalendarLayer;
    chestType: 'daily' | 'midway' | 'key_vault';
  } | null>(null);

  const [kidsArenaState, setKidsArenaState] = useState<{
    layer: StandaloneCalendarLayer;
    initialTab: 'battle' | 'shop';
  } | null>(null);
  const [kidsStudyState, setKidsStudyState] = useState<{
    layer: StandaloneCalendarLayer;
    mode: 'daily' | 'weekly_boss';
  } | null>(null);

  const [kidsCurriculumLayer, setKidsCurriculumLayer] = useState<StandaloneCalendarLayer | null>(null);
  const [kidsVocabBankState, setKidsVocabBankState] = useState<{
    layer: StandaloneCalendarLayer;
    examDate?: string;
    examTitle?: string;
    examEventId?: string;
  } | null>(null);
  const [kidsWordMatchLayer, setKidsWordMatchLayer] = useState<StandaloneCalendarLayer | null>(null);
  const [kidsSpellingLayer, setKidsSpellingLayer] = useState<StandaloneCalendarLayer | null>(null);
  const [kidsMockDictationLayer, setKidsMockDictationLayer] = useState<StandaloneCalendarLayer | null>(null);
  const [kidsLeaderboardLayer, setKidsLeaderboardLayer] = useState<StandaloneCalendarLayer | null>(null);
  const [kidsAdventureLayer, setKidsAdventureLayer] = useState<StandaloneCalendarLayer | null>(null);
  // DEV/QA ONLY (Admin-gated, Rule 12): lets super-admin preview the exact Child Games UI without touching the child's data
  const [adminPreviewKidMode, setAdminPreviewKidMode] = useState<boolean>(false);
  const [kidsStageHubLayer, setKidsStageHubLayer] = useState<StandaloneCalendarLayer | null>(null);
  const [parentCommandHubLayer, setParentCommandHubLayer] = useState<StandaloneCalendarLayer | null>(null);
  const [lobbySelectedStage, setLobbySelectedStage] = useState<number>(1);
  const [lobbyEmoteId, setLobbyEmoteId] = useState<AdventureEmoteId>('victory_dance');
  const [lobbyAiPartner, setLobbyAiPartner] = useState<boolean>(true);
  const [kidsQuickSetupStep, setKidsQuickSetupStep] = useState<'choose' | 'kid_form' | null>(null);
  const [classHubState, setClassHubState] = useState<{ open: boolean; joinCode?: string; classId?: string }>({ open: false });
  const [myClasses, setMyClasses] = useState<KidsClassDoc[]>([]);

  useEffect(() => {
    if (!user?.id) {
      setMyClasses([]);
      return;
    }
    const unsub = subscribeMyClasses(user.id, setMyClasses);
    return () => unsub();
  }, [user?.id]);

  // Broadcast Learning Hub availability + pending approval count to the standalone Bottom Tab Bar (`🎓 למידה`)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ownedKids = user?.id
      ? standaloneLayers.filter((l) => l.isKidsLayer && l.ownerId === user.id)
      : [];
    const teacherOwned = user?.id
      ? myClasses.filter((c) => Array.isArray(c.teacherUids) && c.teacherUids.includes(user.id))
      : [];
    const pendingCount = ownedKids.reduce((sum, l) => {
      const evs = eventsByStandaloneLayerId[l.id] || [];
      return sum + evs.filter((e) => e && !e.deletedAt && e.kidsCompletionStatus === 'pending_parent').length;
    }, 0);
    window.dispatchEvent(
      new CustomEvent('smartshare:calendar_learning_hub_meta', {
        detail: {
          hasHub: ownedKids.length > 0 || teacherOwned.length > 0,
          pendingCount,
        },
      })
    );
  }, [standaloneLayers, eventsByStandaloneLayerId, myClasses, user?.id]);
  const [kidsDuelState, setKidsDuelState] = useState<{
    layer?: StandaloneCalendarLayer | null;
    initialDuel?: KidsDuelChallenge | null;
  } | null>(null);
  const [incomingDuels, setIncomingDuels] = useState<KidsDuelChallenge[]>([]);

  // Subscribe to incoming 1v1 duels (e.g. Kid challenging Parent!) + auto-open `?duel=<id>` deep-link
  useEffect(() => {
    if (!user?.id) return;
    const unsub = subscribeIncomingDuelsForUser(user.id, setIncomingDuels);
    return () => unsub();
  }, [user?.id]);

  // Auto-open Live Multiplayer Adventure World when opened via Roblox WhatsApp Invite Link (?adventureRoom=XXXX)!
  const autoOpenedAdvRoomRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id || standaloneLayers.length === 0) return;
    const roomCode = new URLSearchParams(window.location.search).get('adventureRoom');
    if (!roomCode || autoOpenedAdvRoomRef.current === roomCode) return;
    const kidsLayer = standaloneLayers.find((l) => l.isKidsLayer) || standaloneLayers[0];
    if (kidsLayer) {
      autoOpenedAdvRoomRef.current = roomCode;
      setKidsAdventureLayer(kidsLayer);
    }
  }, [user?.id, standaloneLayers]);

  // One-time Apple-style Welcome Setup prompt for brand-new parents who have no Kids Layer yet
  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id) return;
    const joinClassCode = new URLSearchParams(window.location.search).get('joinClass');
    if (joinClassCode) {
      setClassHubState({ open: true, joinCode: joinClassCode });
      return;
    }
    if (space?.id) return;
    const seenKey = `smartshare_kids_wizard_seen_v1_${user.id}`;
    if (window.localStorage.getItem(seenKey)) return;
    const timer = window.setTimeout(() => {
      const hasAnyKids = standaloneLayers.some((l) => l.isKidsLayer);
      if (!hasAnyKids && !window.localStorage.getItem(seenKey)) {
        window.localStorage.setItem(seenKey, '1');
        setKidsQuickSetupStep('choose');
      }
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [user?.id, space?.id, standaloneLayers]);

  useEffect(() => {
    if (!user?.id || typeof window === 'undefined') return;
    const duelId = new URLSearchParams(window.location.search).get('duel');
    if (!duelId) return;
    void fetchKidsDuelByIdOrCode(duelId).then((found) => {
      if (found) {
        const matchedLayer = standaloneLayers.find((l) => l.id === found.layerId) || null;
        setKidsDuelState({ layer: matchedLayer, initialDuel: found });
      }
    });
  }, [user?.id, standaloneLayers.length]);

  // Self-heal generic 'שותף' / 'אורח' member names in standalone calendar layers once real name is known
  useEffect(() => {
    const myRealName = (user?.realName || user?.nickname || '').trim();
    if (!user?.id || !myRealName || standaloneLayers.length === 0) return;
    void syncMemberDisplayNameInLayers(standaloneLayers, user.id, myRealName);
  }, [user?.id, user?.realName, user?.nickname, standaloneLayers]);

  // Lightweight throttled (15-min) Calendar Engagement Analytics logger (for Admin Analytics report)
  const activeVisitDocIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    const kidLayer = standaloneLayers.find((l) => l.isKidsLayer && l.ownerId !== user.id);
    const layerMemberName = kidLayer?.members?.find((m) => m.id === user.id)?.name?.trim();
    const generic = new Set(['', 'שותף', 'אורח', 'משתמש']);
    const resolvedName =
      (layerMemberName && !generic.has(layerMemberName) ? layerMemberName : '') ||
      (user.realName || user.nickname || 'משתמש').trim();
    void logCalendarVisit({
      userId: user.id,
      userName: resolvedName,
      isKidAccount: Boolean(kidLayer),
    }).then((docId) => {
      if (docId) activeVisitDocIdRef.current = docId;
    });
  }, [user?.id, user?.realName, user?.nickname, standaloneLayers]);

  useEffect(() => {
    if (!user?.id) return;
    return startCalendarDwellTracker(() => activeVisitDocIdRef.current);
  }, [user?.id]);

  const resolveKidDisplayName = useCallback(
    (layer: StandaloneCalendarLayer) => {
      const memName = (layer.members || []).find((m) => m.id === user?.id)?.name?.trim();
      const generic = new Set(['', 'שותף', 'אורח', 'משתמש']);
      if (memName && !generic.has(memName)) return memName;
      return (user?.realName || user?.nickname || 'הילד/ה').trim();
    },
    [user?.id, user?.realName, user?.nickname]
  );

  const handleToggleEventCompleted = async (ev: CalendarEventItem, completed: boolean) => {
    if (ev.spaceId && ev.spaceId.startsWith('layer:')) {
      const layId = ev.spaceId.replace(/^layer:/, '');
      const kidsLay = user?.id
        ? standaloneLayers.find((l) => l.id === layId && l.isKidsLayer && l.ownerId !== user.id)
        : undefined;

      if (completed && user?.id && kidsLay) {
        const myName = resolveKidDisplayName(kidsLay);
        const xpVal = computeEventKidsXp(ev, kidsLay);
        const needsParentApproval = kidsLay.kidsRequireParentApproval !== false;

        if (needsParentApproval) {
          await updateLayerCalendarEvent(layId, ev.id, {
            completed: true,
            kidsCompletionStatus: 'pending_parent',
            kidsSubmittedBy: user.id,
            kidsSubmittedByName: myName,
            kidsSubmittedAt: new Date().toISOString(),
          });
          showToast(`⏳ כל הכבוד! נשלח לאישור הורה (+${xpVal} ⭐ בהמתנה)`);
          if (kidsLay.ownerId) {
            void triggerPushNotification(
              [kidsLay.ownerId],
              `✋ ${myName} סימן/ה שביצע/ה משימה`,
              `"${ev.title}" — לחץ לאישור +${xpVal} ⭐ בשכבת "${kidsLay.title}"`,
              { url: '/calendar', tag: `kids_approve_${ev.id}`, icon: '/icons/calendar-192x192.png' }
            );
          }
          return;
        }

        const xpRes = await awardKidsLayerXp(kidsLay, user.id, xpVal);
        await updateLayerCalendarEvent(layId, ev.id, {
          completed: true,
          kidsCompletionStatus: 'approved',
          kidsXpAwarded: xpRes.effectiveDeltaXp,
          kidsUsedDoubleXp: xpRes.usedDoubleXp,
        });
        playXpCoinSound(xpRes.usedDoubleXp);
        const override = kidsLay.kidsOverridesByUser?.[user.id];
        const goalXp = Number(override?.goalXp || kidsLay.kidsRewardGoalXp || 200);
        const rewardTitle = (override?.rewardTitle || kidsLay.kidsRewardTitle || 'פרס מיוחד 🏆').trim();

        showToast(
          xpRes.justReachedGoal
            ? `🏆 כל הכבוד!! הגעת ליעד (${xpRes.nextXp} נק׳) — מגיע לך: ${rewardTitle}!`
            : `⭐ +${xpRes.effectiveDeltaXp} נק׳${xpRes.usedDoubleXp ? ' (⚡ כפול 2x!)' : ''}! 🔥 רצף ${xpRes.nextStreak} ימים • ${xpRes.nextXp} נק׳${xpRes.usedStreakFreeze ? ' (🧊 מגן רצף שמר עליך!)' : ''}`
        );
        if (xpRes.justReachedGoal) {
          setKidsCelebration({
            layer: kidsLay,
            rewardTitle,
            xp: xpRes.nextXp,
            goalXp,
            streakDays: xpRes.nextStreak,
            challengesWon: kidsLay.kidsProgressByUser?.[user.id]?.challengesWon || 0,
          });
          if (kidsLay.ownerId) {
            void triggerPushNotification(
              [kidsLay.ownerId],
              `🏆 ${myName} הגיע ליעד ביומן!`,
              `${myName} צבר/ה ${xpRes.nextXp} נק׳ בשכבת "${kidsLay.title}" — הפרס המוסכם: ${rewardTitle}!`,
              { url: '/calendar', tag: `kids_goal_${kidsLay.id}_${user.id}`, icon: '/icons/calendar-192x192.png' }
            );
          }
        }
        return;
      }

      await updateLayerCalendarEvent(layId, ev.id, {
        completed,
        ...(!completed ? { kidsCompletionStatus: undefined } : {}),
      });
    } else {
      await toggleCalendarEventCompleted(activeHostSpace?.id || '', user?.id || 'me', ev, completed);
    }
    // Targeted Push to creator when an assigned partner marks a shared task completed!
    if (completed && ev.assigneeUserId && ev.createdBy && ev.createdBy !== user?.id && ev.visibility !== 'private') {
      void triggerPushNotification(
        [ev.createdBy],
        `✅ המשימה הושלמה`,
        `${user?.realName || user?.nickname || 'שותף'} סיים/ה את המשימה: "${ev.title}"`,
        { url: '/calendar', tag: `task_done_${ev.id}`, icon: '/icons/calendar-192x192.png' }
      );
    }
  };

  const handleApproveKidTask = async (layer: StandaloneCalendarLayer, ev: CalendarEventItem, xpVal: number) => {
    const taggedLower = String(ev.taggedPersonName || '').trim().toLowerCase();
    const kidMember =
      (ev.kidsSubmittedBy ? layer.members?.find((m) => m.id === ev.kidsSubmittedBy) : undefined) ||
      (taggedLower
        ? layer.members?.find((m) => m.role !== 'owner' && m.name.toLowerCase().includes(taggedLower))
        : undefined) ||
      layer.members?.find((m) => m.role !== 'owner');
    const kidUid = ev.kidsSubmittedBy || kidMember?.id;
    const kidLabel = ev.kidsSubmittedByName || kidMember?.name || 'הילד/ה';

    if (kidUid) {
      const xpRes = await awardKidsLayerXp(layer, kidUid, xpVal);
      await updateLayerCalendarEvent(layer.id, ev.id, {
        completed: true,
        kidsCompletionStatus: 'approved',
        kidsXpAwarded: xpRes.effectiveDeltaXp,
        kidsUsedDoubleXp: xpRes.usedDoubleXp,
      });
      playXpCoinSound(xpRes.usedDoubleXp);
      const override = layer.kidsOverridesByUser?.[kidUid];
      const rewardTitle = (override?.rewardTitle || layer.kidsRewardTitle || 'פרס מיוחד 🏆').trim();
      void triggerPushNotification(
        [kidUid],
        xpRes.justReachedGoal
          ? `🏆 יש!! הגעת ליעד הפרס!`
          : `⭐ ההורה אישר לך +${xpRes.effectiveDeltaXp} נק׳${xpRes.usedDoubleXp ? ' (⚡ 2x!)' : ''}!`,
        xpRes.justReachedGoal
          ? `צברת ${xpRes.nextXp} נק׳ — מגיע לך: ${rewardTitle} 🎉`
          : `"${ev.title}" אושר! 🔥 רצף ${xpRes.nextStreak} ימים • סה״כ ${xpRes.nextXp} נק׳`,
        { url: '/calendar', tag: `kids_approved_${ev.id}`, icon: '/icons/calendar-192x192.png' }
      );
      showToast(`✅ אושר! +${xpRes.effectiveDeltaXp} ⭐${xpRes.usedDoubleXp ? ' (⚡ 2x!)' : ''} נוספו ל-${kidLabel}`);
    } else {
      await updateLayerCalendarEvent(layer.id, ev.id, {
        completed: true,
        kidsCompletionStatus: 'approved',
        kidsXpAwarded: xpVal,
      });
      showToast('✅ סומן כבוצע ואושר!');
    }
  };

  const handleParentApproveFromDrawer = async (ev: CalendarEventItem, xpVal: number) => {
    if (!ev.spaceId?.startsWith('layer:')) return;
    const layId = ev.spaceId.replace(/^layer:/, '');
    const lay = standaloneLayers.find((l) => l.id === layId);
    if (lay) await handleApproveKidTask(lay, ev, xpVal);
  };

  const handleParentRejectFromDrawer = async (ev: CalendarEventItem) => {
    if (!ev.spaceId?.startsWith('layer:')) return;
    const layId = ev.spaceId.replace(/^layer:/, '');
    const lay = standaloneLayers.find((l) => l.id === layId);
    if (lay) await handleRejectKidTask(lay, ev);
  };

  const handleExtractKidsExamVocabFromAttachment = async (
    ev: CalendarEventItem,
    fileUrl: string
  ): Promise<{ ok: boolean; message: string; words?: Array<{ en: string; he: string }> }> => {
    if (!ev.spaceId?.startsWith('layer:')) {
      return { ok: false, message: 'אירוע זה אינו שייך לשכבת ילדים.' };
    }
    const layId = ev.spaceId.replace(/^layer:/, '');
    const lay = standaloneLayers.find((l) => l.id === layId);
    if (!lay) {
      return { ok: false, message: 'שכבת הילדים לא נמצאה.' };
    }
    const gradeBand = lay.kidsStudyGrade || 'g3_4';
    const gradeLabelMap: Record<string, string> = {
      g1_2: "כיתות א'-ב'",
      g3_4: "כיתות ג'-ד'",
      g5_6: "כיתות ה'-ו'",
      g7_9: "חטיבה ז'-ט'",
      g10_12: "תיכון י'-י\"ב",
    };

    try {
      const resp = await authedFetch('/api/kids/extract-vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileUrl,
          gradeLabel: gradeLabelMap[gradeBand] || "כיתות ג'-ד'",
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !Array.isArray(data?.words) || data.words.length === 0) {
        return {
          ok: false,
          message: data?.error || 'לא זוהו מילים באנגלית בקובץ. ודא שהתמונה ברורה ונסה שוב.',
        };
      }

      const existingCustom = lay.kidsCustomVocab || [];
      const taggedWords = data.words.map((w: { en: string; he: string }) => ({
        en: w.en,
        he: w.he,
        ...(ev.date ? { examDate: ev.date } : {}),
        ...(ev.title ? { examTitle: ev.title } : {}),
        ...(ev.id ? { examEventId: ev.id } : {}),
        addedAt: new Date().toISOString(),
      }));
      const { merged, added, skippedDuplicates } = deduplicateVocabPairs(existingCustom, taggedWords);
      const normalizedFocus = normalizeFocusUnitIds(lay.kidsFocusUnitIds);
      const nextFocus = normalizedFocus.includes(CUSTOM_PARENT_VOCAB_UNIT_ID)
        ? normalizedFocus
        : [CUSTOM_PARENT_VOCAB_UNIT_ID, ...normalizedFocus];

      await updateStandaloneCalendarLayer(lay.id, {
        kidsCustomVocab: merged,
        kidsFocusUnitIds: nextFocus,
        kidsFocusUnitId: nextFocus[0] || CUSTOM_PARENT_VOCAB_UNIT_ID,
      });

      if (added.length > 0) {
        void contributeWordsToCommunityBank(gradeBand, added, user?.id);
      }

      const msg =
        added.length > 0
          ? `✅ נוספו ${added.length} מילים חדשות למבחן (והוצמדו לתרגול של הילד)!${
              skippedDuplicates > 0 ? ` (${skippedDuplicates} כפילויות סוננו)` : ''
            }`
          : `ℹ️ כל ${skippedDuplicates} המילים מהדף כבר קיימות במאגר (עודכן תאריך המבחן והוצמדו לתרגול)!`;
      showToast(msg);
      return { ok: true, message: msg, words: data.words };
    } catch {
      return { ok: false, message: 'שגיאת תקשורת בעת ניתוח התמונה ב-AI.' };
    }
  };

  const handleOpenKidsCurriculumById = (layerId: string) => {
    const lay = standaloneLayers.find((l) => l.id === layerId);
    if (lay) setKidsCurriculumLayer(lay);
  };

  const handleOpenKidsVocabBank = (layerId: string, ev?: CalendarEventItem) => {
    const lay = standaloneLayers.find((l) => l.id === layerId);
    if (!lay) return;
    setKidsVocabBankState({
      layer: lay,
      examDate: ev?.date,
      examTitle: ev?.title,
      examEventId: ev?.id,
    });
  };

  const handleRejectKidTask = async (layer: StandaloneCalendarLayer, ev: CalendarEventItem) => {
    await updateLayerCalendarEvent(layer.id, ev.id, { completed: false, kidsCompletionStatus: 'rejected' });
    if (ev.kidsSubmittedBy) {
      void triggerPushNotification(
        [ev.kidsSubmittedBy],
        `↩️ משימה הוחזרה להשלמה`,
        `"${ev.title}" עדיין דורשת השלמה קטנה כדי לקבל את הנקודות 💪`,
        { url: '/calendar', tag: `kids_rejected_${ev.id}`, icon: '/icons/calendar-192x192.png' }
      );
    }
    showToast('↩️ המשימה הוחזרה לילד להשלמה.');
  };

  const handleAwardKidsBonus = async (
    standaloneLayerId: string,
    kidUserId: string,
    kidName: string,
    deltaXp: number,
    reason: string
  ) => {
    const lay = standaloneLayers.find((l) => l.id === standaloneLayerId);
    if (!lay) return;
    const xpRes = await awardKidsLayerXp(lay, kidUserId, deltaXp);
    const rewardTitle = (lay.kidsOverridesByUser?.[kidUserId]?.rewardTitle || lay.kidsRewardTitle || 'פרס מיוחד 🏆').trim();
    void triggerPushNotification(
      [kidUserId],
      xpRes.justReachedGoal ? `🏆 בונוס +${deltaXp} ⭐ — הגעת ליעד!` : `⭐ קיבלת בונוס +${deltaXp} נק׳ מההורה!`,
      `${reason} • סה״כ ${xpRes.nextXp} נק׳${xpRes.justReachedGoal ? ` — מגיע לך: ${rewardTitle}!` : ''}`,
      { url: '/calendar', tag: `kids_bonus_${Date.now()}`, icon: '/icons/calendar-192x192.png' }
    );
    showToast(`⭐ נשלחו +${deltaXp} נק׳ בונוס ל-${kidName}!`);
  };

  const handleResetKidsRound = async (standaloneLayerId: string, kidUserId: string, kidName: string) => {
    const lay = standaloneLayers.find((l) => l.id === standaloneLayerId);
    if (!lay) return;
    await resetKidsChallengeRound(lay, kidUserId);
    void triggerPushNotification(
      [kidUserId],
      `🚀 אתגר חדש יצא לדרך!`,
      `כל הכבוד על הפרס! מתחילים סבב חדש בשכבת "${lay.title}" עם הרצף שלך שמור 🔥`,
      { url: '/calendar', tag: `kids_reset_${Date.now()}`, icon: '/icons/calendar-192x192.png' }
    );
    showToast(`🔄 התחיל אתגר חדש עבור ${kidName} (הגביע נשמר בהיסטוריה 🏆)!`);
  };

  const handleCreateStandaloneLayer = async (input: {
    title: string;
    icon: string;
    color: string;
    mode: 'parenting' | 'general';
  }) => {
    if (!user?.id) return;
    const created = await createStandaloneCalendarLayer({
      ...input,
      ownerId: user.id,
      ownerName: user.realName || user.email || 'משתמש',
      ownerPhone: user.phone,
    });
    updateSelectedLayers((prev) => [...prev, `layer:${created.id}`]);
    showToast(`✅ שכבת היומן "${created.icon} ${created.title}" נוצרה!`);
  };

  const handleUpdateStandaloneLayer = async (
    standaloneLayerId: string,
    patch: {
      title?: string;
      icon?: string;
      color?: string;
      mode?: 'parenting' | 'general';
      isKidsLayer?: boolean;
      kidsRewardGoalXp?: number;
      kidsRewardTitle?: string;
      kidsRewardDeadline?: string;
      kidsRequireParentApproval?: boolean;
      kidsXpRules?: { task?: number; homework?: number; lesson?: number };
      kidsStudyEnabled?: boolean;
      kidsStudyGrade?: 'g1_2' | 'g3_4' | 'g5_6' | 'g7_9' | 'g10_12';
      kidsStudySubject?: 'math' | 'english' | 'hebrew' | 'mix';
      kidsStudyQuestionCount?: 3 | 5;
    }
  ) => {
    await updateStandaloneCalendarLayer(standaloneLayerId, patch);
    // Keep the layer's calendar config mode in sync when mode changed
    if (patch.mode && config && activeHostId === `layer:${standaloneLayerId}`) {
      await saveCalendarConfig(`layer:${standaloneLayerId}`, { ...config, mode: patch.mode });
    }
    if (patch.kidsStudyGrade || patch.kidsStudySubject || typeof patch.kidsStudyEnabled === 'boolean') {
      showToast('✅ הגדרות הלימוד והכיתה נשמרו בענן!');
    } else if (typeof patch.isKidsLayer === 'boolean' && !patch.title) {
      showToast(
        patch.isKidsLayer
          ? '🎮 מצב יומן ילדים / נוער הופעל לשכבה זו!'
          : '📅 השכבה הוחזרה למצב יומן רגיל.'
      );
    } else {
      showToast(`✅ שכבת "${patch.icon || ''} ${patch.title || ''}" עודכנה!`);
    }
  };

  const handleRemoveLayerPartner = async (standaloneLayerId: string, partnerId: string) => {
    const target = standaloneLayers.find((l) => l.id === standaloneLayerId);
    if (!target) return;
    await removePartnerFromCalendarLayer(target, partnerId);
    showToast(partnerId === user?.id ? '🚪 עזבת את היומן.' : '👤 השותף הוסר מהיומן.');
  };

  const handleAddDirectPartner = async (
    standaloneLayerId: string,
    partner: { id: string; name: string; phone?: string }
  ) => {
    const target = standaloneLayers.find((l) => l.id === standaloneLayerId);
    if (!target) return;
    await addDirectPartnerToCalendarLayer(target, partner);
    showToast(`✅ ${partner.name} צורף ישירות ליומן "${target.title}"!`);
  };

  const handleAddSpaceCalendarGuest = async (
    spaceId: string,
    partner: { id: string; name: string; phone?: string }
  ) => {
    if (!user?.id) return;
    const sp = calendarSpaces.find((s) => s.id === spaceId);
    if (!sp) return;
    await addDirectSpaceCalendarGuest(
      { id: sp.id, title: sp.title, icon: sp.icon, creatorId: (sp as any).creatorId },
      user.id,
      partner
    );
    showToast(`📅 ${partner.name} צורף כשותף חיצוני ליומן "${sp.title}" בלבד (ללא גישה למרחב ולכספים)!`);
  };

  const handleRemoveSpaceCalendarGuest = async (spaceId: string, guestId: string) => {
    await removeSpaceCalendarGuest(spaceId, guestId);
    if (guestId === user?.id) {
      updateSelectedLayers((prev) => {
        const next = prev.filter((id) => id !== spaceId);
        return next.length > 0 ? next : ['personal'];
      });
      showToast('🚪 עזבת את היומן.');
    } else {
      showToast('👤 השותף החיצוני הוסר מהיומן.');
    }
  };

  const handleEnsureSpaceCalendarInvite = async (spaceId: string): Promise<string> => {
    if (!user?.id) return '';
    const sp = calendarSpaces.find((s) => s.id === spaceId);
    if (!sp) return '';
    return ensureSpaceCalendarInviteCode(
      { id: sp.id, title: sp.title, icon: sp.icon, creatorId: (sp as any).creatorId },
      user.id
    );
  };

  const handleDeleteStandaloneLayer = async (standaloneLayerId: string) => {
    await deleteStandaloneCalendarLayer(standaloneLayerId);
    updateSelectedLayers((prev) => prev.filter((id) => id !== `layer:${standaloneLayerId}`));
    if (manualHostId === `layer:${standaloneLayerId}`) setManualHostId(null);
    showToast('🗑️ שכבת היומן נמחקה.');
  };

  const handleShareSwapLogWhatsApp = () => {
    const lines = ['📋 סיכום החלפות ותיעוד יומן (MySpace):'];
    swaps.slice(0, 12).forEach((s) => {
      const fromName = effectiveConfig.parents[s.fromParent]?.name || s.fromParent;
      const toName = effectiveConfig.parents[s.toParent]?.name || s.toParent;
      const statusLabel =
        s.status === 'approved'
          ? '✅ אושר'
          : s.status === 'recorded_solo'
            ? '📌 תועד'
            : s.status === 'declined'
              ? '❌ נדחה'
              : '⏳ ממתין';
      lines.push(
        `• ${s.targetDate}${s.endDate && s.endDate !== s.targetDate ? `–${s.endDate}` : ''}: ${fromName} → ${toName} (${statusLabel})${s.reason ? ` — ${s.reason}` : ''}`
      );
    });
    window.open(buildWhatsAppLink(undefined, lines.join('\n')), '_blank', 'noopener,noreferrer');
  };

  const formatShortDate = (ymd: string) => {
    const d = parseYMD(ymd);
    return `${d.getDate()}.${d.getMonth() + 1}`;
  };

  const activeNonOwnerKidsLayer = useMemo(
    () =>
      user?.id
        ? standaloneLayers.find(
            (l) => l.isKidsLayer && l.ownerId !== user.id && selectedLayerIds.includes(`layer:${l.id}`)
          ) || null
        : null,
    [standaloneLayers, selectedLayerIds, user?.id]
  );

  // For adults viewing `✨ הכל`, default new events to Private Personal Calendar for safety.
  // For a kid/teen whose Kids Layer (`איתי והילי`) is active, default to that Kids Layer so the parent immediately sees tasks the kid adds!
  const onlyPersonalSelected =
    !space?.id &&
    !activeNonOwnerKidsLayer &&
    (selectedLayerIds.length !== 1 ||
      selectedLayerIds[0] === 'personal' ||
      selectedLayerIds[0] === 'synced_bookings');

  const resolvedDefaultTargetSpaceId = activeNonOwnerKidsLayer
    ? `layer:${activeNonOwnerKidsLayer.id}`
    : activeHostId || '';

  // Compute active shared members & assignee flag (STRICTLY for shared calendars/layers — NEVER personal!)
  const { activeSharedMembers, isTaskAssigneeEnabled } = useMemo(() => {
    if (onlyPersonalSelected) {
      return { activeSharedMembers: [] as Array<{ userId: string; name: string; avatarUrl?: string; phone?: string }>, isTaskAssigneeEnabled: false };
    }
    const memberMap = new Map<string, { userId: string; name: string; avatarUrl?: string; phone?: string }>();
    let anyLayerAllowsAssignee = false;

    const targetLayerId = resolvedDefaultTargetSpaceId || activeHostId || '';
    const activeStandalone = targetLayerId.startsWith('layer:')
      ? standaloneLayers.find((l) => `layer:${l.id}` === targetLayerId)
      : standaloneLayers.find((l) => selectedLayerIds.includes(`layer:${l.id}`));

    if (activeStandalone) {
      if (activeStandalone.enableTaskAssignee !== false) {
        anyLayerAllowsAssignee = true;
      }
      (activeStandalone.members || []).forEach((m) => {
        if (m?.id) {
          memberMap.set(m.id, { userId: m.id, name: m.name || 'שותף', avatarUrl: (m as any).avatarUrl, phone: m.phone });
        }
      });
    } else if (activeHostSpace) {
      anyLayerAllowsAssignee = true;
      if (activeHostSpace.creatorId) {
        memberMap.set(activeHostSpace.creatorId, {
          userId: activeHostSpace.creatorId,
          name: (activeHostSpace as any).creatorName || (activeHostSpace.creatorId === user?.id ? (user?.realName || user?.nickname || 'אני') : 'מנהל'),
          avatarUrl: activeHostSpace.creatorId === user?.id ? user?.avatarUrl : undefined,
        });
      }
      (activeHostSpace.members || []).forEach((m: any) => {
        const uid = m?.userId || m?.id;
        if (uid && m.isActive !== false && m.status !== 'removed') {
          memberMap.set(String(uid), {
            userId: String(uid),
            name: m.name || m.realName || 'שותף',
            avatarUrl: m.avatarUrl,
            phone: m.phone || m.phoneNumber,
          });
        }
      });
    }

    if (user?.id && memberMap.size > 0 && !memberMap.has(user.id)) {
      memberMap.set(user.id, {
        userId: user.id,
        name: user.realName || user.nickname || 'אני',
        avatarUrl: user.avatarUrl,
      });
    }

    const list = Array.from(memberMap.values());
    const hasOtherPartner = list.some((m) => m.userId !== user?.id);
    return {
      activeSharedMembers: hasOtherPartner ? list : [],
      isTaskAssigneeEnabled: Boolean(anyLayerAllowsAssignee && hasOtherPartner),
    };
  }, [onlyPersonalSelected, resolvedDefaultTargetSpaceId, activeHostId, standaloneLayers, selectedLayerIds, activeHostSpace, user?.id, user?.realName, user?.nickname, user?.avatarUrl]);

  return (
    <div
      dir="rtl"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.45rem',
        padding: '0.45rem',
        background: 'linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%)',
        borderRadius: '18px',
        border: '1px solid #e2e8f0',
        marginBottom: '7.5rem',
        position: 'relative',
      }}
    >
      {/* Floating Feedback Toast */}
      {toastMsg && (
        <div
          style={{
            padding: '0.45rem 0.75rem',
            borderRadius: '11px',
            background: '#0f172a',
            color: '#ffffff',
            fontSize: '0.78rem',
            fontWeight: 800,
            textAlign: 'center',
            boxShadow: '0 6px 16px rgba(15,23,42,0.2)',
          }}
        >
          {toastMsg}
        </div>
      )}

      {/* Subtle 1-Line First-Time Setup Nudge (only if activeHostId exists and is unconfigured in parenting mode, not inside Co-Parenting or Rental Hub) */}
      {loaded && activeHostId && !config && effectiveConfig.mode === 'parenting' && (space as any)?.templateId !== 'coparenting' && (space as any)?.templateId !== 'rental' && (
        <button
          type="button"
          onClick={() => setShowSetupModal(true)}
          style={{
            padding: '0.38rem 0.7rem',
            borderRadius: '10px',
            border: '1.5px solid #c7d2fe',
            background: 'linear-gradient(135deg, #eef2ff, #e0e7ff)',
            color: '#312e81',
            fontSize: '0.74rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>✨ הגדר הורים, ילדים וימים קבועים ב-30 שניות</span>
          <span style={{ fontWeight: 900 }}>הגדר ←</span>
        </button>
      )}

      {/* APPLE-STYLE FIXED BOTTOM VISUAL SWAP ACTION SHEET (Always right under the user's thumb — ZERO scrolling up!) */}
      {visualSwapMode &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            dir="rtl"
            style={{
              position: 'fixed',
              bottom: 'max(0.75rem, env(safe-area-inset-bottom))',
              left: '50%',
              transform: 'translateX(-50%)',
              width: 'calc(100vw - 1.25rem)',
              maxWidth: '460px',
              zIndex: 960,
              padding: '0.75rem 0.85rem',
              borderRadius: '20px',
              backgroundColor: 'rgba(15, 23, 42, 0.96)',
              backdropFilter: 'blur(14px)',
              border: '1.5px solid rgba(129, 140, 248, 0.55)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
              boxShadow: '0 18px 46px rgba(15, 23, 42, 0.55)',
              color: '#ffffff',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
              <span style={{ fontSize: '0.84rem', fontWeight: 900, color: '#f8fafc' }}>
                {!swapFirstDate
                  ? '👆 לחץ בלוח על היום הראשון להחלפה'
                  : !swapSecondDate
                    ? `1️⃣ נבחר ${formatShortDate(swapFirstDate)} — לחץ על יום התמורה`
                    : `🔄 החלפה: ${formatShortDate(swapFirstDate)} ↔ ${formatShortDate(swapSecondDate)}`}
              </span>
              <button
                type="button"
                onClick={exitVisualSwap}
                style={{
                  border: 'none',
                  background: 'rgba(255,255,255,0.14)',
                  color: '#f8fafc',
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  fontSize: '0.82rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
                title="בטל מצב החלפה"
              >
                ✕
              </button>
            </div>

            {swapFirstDate && (
              <button
                type="button"
                disabled={visualSwapSaving}
                onClick={handleConfirmVisualSwap}
                style={{
                  width: '100%',
                  padding: '0.72rem 1rem',
                  borderRadius: '13px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  color: '#ffffff',
                  fontSize: '0.92rem',
                  fontWeight: 900,
                  cursor: visualSwapSaving ? 'wait' : 'pointer',
                  boxShadow: '0 6px 18px rgba(16, 185, 129, 0.42)',
                }}
              >
                {visualSwapSaving
                  ? 'שומר ושולח...'
                  : swapSecondDate
                    ? `✅ אשר החלפה (${formatShortDate(swapFirstDate)} ↔ ${formatShortDate(swapSecondDate)})`
                    : `✅ אשר העברה חד-פעמית של ${formatShortDate(swapFirstDate)}`}
              </button>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <button
                type="button"
                onClick={() => {
                  const target = swapFirstDate || selectedDate;
                  const res = resolveDayCustody(target, effectiveConfig, swaps);
                  setSwapModalState({
                    fromParent: res.overallParent === 'parent_b' ? 'parent_b' : 'parent_a',
                    initialDate: target,
                    initialReturnDate: swapSecondDate || undefined,
                  });
                  exitVisualSwap();
                }}
                style={{
                  flex: 1,
                  padding: '0.44rem 0.65rem',
                  borderRadius: '10px',
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(255,255,255,0.09)',
                  color: '#e2e8f0',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                📅 טווח ימים / היפוך מחזור
              </button>
              <button
                type="button"
                onClick={exitVisualSwap}
                style={{
                  padding: '0.44rem 0.8rem',
                  borderRadius: '10px',
                  border: '1px solid rgba(248,113,113,0.45)',
                  background: 'rgba(239,68,68,0.2)',
                  color: '#fecaca',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ביטול
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* 1-TAP QUICK CALENDAR SWITCHER PILLS + DRAG-TO-REORDER + INSTANT EVENT SEARCH BAR */}
      {!isDedicatedIsolatedSpace && (
        <CalendarQuickToolbar
          layers={layerDescriptors}
          selectedLayerIds={selectedLayerIds}
          defaultOpenMode={!space?.id ? defaultOpenMode : undefined}
          events={events}
          layerMetaMap={layerMetaMap}
          myClasses={myClasses.map((c) => ({ id: c.id, name: c.name }))}
          onOpenClass={(classId) => setClassHubState({ open: true, classId })}
          onReorderLayers={handleReorderLayers}
          onSelectSingleLayer={(layerId) => updateSelectedLayers([layerId])}
          onToggleLayer={(layerId) =>
            updateSelectedLayers((prev) =>
              prev.includes(layerId)
                ? prev.length > 1
                  ? prev.filter((id) => id !== layerId)
                  : prev
                : [...prev, layerId]
            )
          }
          onSelectAllLayers={() => updateSelectedLayers(layerDescriptors.map((l) => l.id))}
          onJumpToDate={(ymd) => {
            const dt = parseYMD(ymd);
            setViewYear(dt.getFullYear());
            setViewMonth(dt.getMonth());
            setSelectedDate(ymd);
            setDaySheetAutoAdd(false);
            setShowDaySheet(true);
          }}
        />
      )}

      {/* RESOLUTION 1: GLANCEABLE FULL-MONTH GRID WITH INLINE EVENT TITLES (Swipe Left/Right supported!) */}
      {(() => {
        if (!user?.id) return null;
        // 1. Parent Compact Strip (rendered ONLY when viewing a specific Kids Layer — NEVER bleeds into '✨ הכל'!)
        const parentKidsLayer =
          selectedLayerIds.length === 1
            ? standaloneLayers.find(
                (l) => l.isKidsLayer && l.ownerId === user.id && selectedLayerIds[0] === `layer:${l.id}`
              )
            : undefined;
        if (parentKidsLayer && !adminPreviewKidMode) {
          const pendingForParent = (eventsByStandaloneLayerId[parentKidsLayer.id] || []).filter(
            (e) => e && !e.deletedAt && e.kidsCompletionStatus === 'pending_parent'
          );
          const kidMembers = (parentKidsLayer.members || []).filter((m) => m.role !== 'owner');
          const primaryKid = kidMembers[0];
          const primaryProg = primaryKid ? parentKidsLayer.kidsProgressByUser?.[primaryKid.id] : undefined;
          const primaryXp = Number(primaryProg?.xp || 0);
          const primaryGoal = Number(
            (primaryKid && parentKidsLayer.kidsOverridesByUser?.[primaryKid.id]?.goalXp) ||
              parentKidsLayer.kidsRewardGoalXp ||
              200
          );
          const primaryPct = Math.min(100, Math.round((primaryXp / Math.max(1, primaryGoal)) * 100));
          const primaryAvatar = primaryProg?.avatarEmoji || '🥷';
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {pendingForParent.length > 0 && (
                <CalendarKidsParentApprovalBar
                  layer={parentKidsLayer}
                  pendingEvents={pendingForParent}
                  onApprove={(ev, xpVal) => handleApproveKidTask(parentKidsLayer, ev, xpVal)}
                  onReject={(ev) => handleRejectKidTask(parentKidsLayer, ev)}
                  onApproveAll={async (evList) => {
                    for (const ev of evList) {
                      await handleApproveKidTask(parentKidsLayer, ev, computeEventKidsXp(ev, parentKidsLayer));
                    }
                  }}
                />
              )}
              {/* SINGLE COMPACT APPLE BAR: 1 Entry Point to Unified Parent Hub + Top 10 + Parent Game Preview */}
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem', width: '100%' }}>
                <button
                  type="button"
                  onClick={() => setParentCommandHubLayer(parentKidsLayer)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.4rem',
                    padding: '0.46rem 0.75rem',
                    borderRadius: '14px',
                    border: '1px solid #dbeafe',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: '0.78rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    boxShadow: '0 2px 6px rgba(15, 23, 42, 0.06)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    <span style={{ fontSize: '0.98rem', flexShrink: 0 }}>{primaryAvatar}</span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {kidMembers.length === 1
                        ? `${primaryKid.name || parentKidsLayer.title} • ${primaryPct}%`
                        : kidMembers.length > 1
                        ? `${parentKidsLayer.title} (${kidMembers.length} ילדים)`
                        : parentKidsLayer.title}
                    </span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
                    {pendingForParent.length > 0 && (
                      <span
                        style={{
                          background: '#ef4444',
                          color: '#ffffff',
                          fontSize: '0.65rem',
                          fontWeight: 900,
                          padding: '0.06rem 0.36rem',
                          borderRadius: '999px',
                        }}
                      >
                        {pendingForParent.length}
                      </span>
                    )}
                    <span style={{ color: '#007AFF', fontSize: '0.76rem', fontWeight: 900 }}>מרכז ההורה</span>
                    <span style={{ color: '#94a3b8', fontSize: '0.88rem' }}>‹</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setKidsLeaderboardLayer(parentKidsLayer)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    padding: '0.46rem 0.65rem',
                    borderRadius: '14px',
                    border: '1px solid #f59e0b',
                    background: 'linear-gradient(135deg, #fef3c7, #fde68a)',
                    color: '#92400e',
                    fontSize: '0.74rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    boxShadow: '0 1px 3px rgba(245, 158, 11, 0.18)',
                  }}
                >
                  🏆 טופ 10
                </button>
                <button
                  type="button"
                  onClick={() => setAdminPreviewKidMode(true)}
                  title="מצב התנסות להורה: צפה בדיוק במשחקים שהילד רואה (ללא שינוי בניקוד הילד)"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.22rem',
                    padding: '0.46rem 0.65rem',
                    borderRadius: '14px',
                    border: '1px solid #8b5cf6',
                    background: 'linear-gradient(135deg, #ede9fe, #ddd6fe)',
                    color: '#5b21b6',
                    fontSize: '0.73rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  🎮 משחקי הילד
                </button>
              </div>
            </div>
          );
        }

        // 2. Teen / Kids Motivation Strip (rendered for kids/teens, OR for Parent when Parent Game Preview is toggled ON!)
        const isAdminKidPreview = Boolean(adminPreviewKidMode && parentKidsLayer);
        const activeKidsLayer = isAdminKidPreview
          ? parentKidsLayer!
          : standaloneLayers.find(
              (l) => l.isKidsLayer && l.ownerId !== user.id && selectedLayerIds.includes(`layer:${l.id}`)
            );
        if (!activeKidsLayer) return null;
        const todayIsoStr = toYMD(new Date());
        const kidProg = activeKidsLayer.kidsProgressByUser?.[user.id] || {
          xp: 0,
          streakDays: 0,
          lastActiveDate: '',
          completedCount: 0,
          streakFreezes: 1,
          challengesWon: 0,
        };
        const layerEvs = eventsByStandaloneLayerId[activeKidsLayer.id] || [];
        const pendingApprovalXp = layerEvs
          .filter((e) => e && !e.deletedAt && e.kidsCompletionStatus === 'pending_parent' && e.kidsSubmittedBy === user.id)
          .reduce((sum, e) => sum + computeEventKidsXp(e, activeKidsLayer), 0);
        const nextEv =
          layerEvs.find((e) => e && !e.deletedAt && !e.completed && e.date >= todayIsoStr) || null;
        const override = activeKidsLayer.kidsOverridesByUser?.[user.id];
        const goalXp = Number(override?.goalXp || activeKidsLayer.kidsRewardGoalXp || 200);
        const rewardTitle = (override?.rewardTitle || activeKidsLayer.kidsRewardTitle || 'פרס מיוחד 🏆').trim();

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {isAdminKidPreview && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  padding: '0.38rem 0.7rem',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #4c1d95, #6d28d9)',
                  color: '#ffffff',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                }}
              >
                <span>👁️ תצוגת הורה: משחקי הילד (לא משנה את הניקוד של הילד)</span>
                <button
                  type="button"
                  onClick={() => setAdminPreviewKidMode(false)}
                  style={{
                    border: 'none',
                    borderRadius: '999px',
                    padding: '0.2rem 0.6rem',
                    background: '#facc15',
                    color: '#0f172a',
                    fontSize: '0.7rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  חזור להורה ✕
                </button>
              </div>
            )}
          <CalendarKidsStreakBanner
            layer={activeKidsLayer}
            userId={user.id}
            progress={kidProg}
            pendingApprovalXp={pendingApprovalXp}
            nextUpcomingEvent={nextEv}
            todayIso={todayIsoStr}
            onOpenCelebration={() =>
              setKidsCelebration({
                layer: activeKidsLayer,
                rewardTitle,
                xp: kidProg.xp || 0,
                goalXp,
                streakDays: kidProg.streakDays || 0,
                challengesWon: kidProg.challengesWon || 0,
              })
            }
            onOpenChest={(chestType) => setKidsChestState({ layer: activeKidsLayer, chestType })}
            onOpenStudy={(studyMode) => setKidsStudyState({ layer: activeKidsLayer, mode: studyMode })}
            onOpenCurriculum={() => setKidsCurriculumLayer(activeKidsLayer)}
            onOpenArena={(tab) => setKidsArenaState({ layer: activeKidsLayer, initialTab: tab })}
            onOpenWordMatch={() => setKidsWordMatchLayer(activeKidsLayer)}
            onOpenSpelling={() => setKidsSpellingLayer(activeKidsLayer)}
            onOpenLeaderboard={() => setKidsLeaderboardLayer(activeKidsLayer)}
            onOpenDuel={() => setKidsDuelState({ layer: activeKidsLayer })}
            onOpenStageHub={() => {
              const p = activeKidsLayer.kidsProgressByUser?.[user.id];
              setLobbySelectedStage(Math.max(1, p?.adventureProgress?.stage || 1));
              setKidsStageHubLayer(activeKidsLayer);
            }}
            onOpenAdventure={() => {
              const p = activeKidsLayer.kidsProgressByUser?.[user.id];
              setLobbySelectedStage(Math.max(1, p?.adventureProgress?.stage || 1));
              setKidsStageHubLayer(activeKidsLayer);
            }}
            onOpenVocabBank={
              activeKidsLayer.ownerId === user.id
                ? () => setKidsVocabBankState({ layer: activeKidsLayer })
                : undefined
            }
            onUpdateStyle={(style) => {
              if (!user?.id) return;
              void updateKidsProfileStyle(activeKidsLayer, user.id, style);
            }}
          />
          </div>
        );
      })()}

      {/* Incoming 1v1 Duel Banner (e.g. Kid invited Parent to a Battle!) */}
      {incomingDuels.length > 0 && user?.id && (
        <div
          style={{
            margin: '0.45rem 0.65rem 0.25rem',
            padding: '0.65rem 0.85rem',
            borderRadius: '16px',
            background: 'linear-gradient(135deg, #f97316 0%, #dc2626 100%)',
            color: '#ffffff',
            boxShadow: '0 8px 22px rgba(220, 38, 38, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: '0.82rem', fontWeight: 900 }}>
            ⚔️ {incomingDuels[0].challengerName} הזמין אותך לקרב 1v1! ({incomingDuels[0].challengerScore}/{incomingDuels[0].totalQuestions})
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <button
              type="button"
              onClick={() => {
                const duel = incomingDuels[0];
                const matchedLayer = standaloneLayers.find((l) => l.id === duel.layerId) || null;
                setKidsDuelState({ layer: matchedLayer, initialDuel: duel });
              }}
              style={{
                border: 'none',
                borderRadius: '10px',
                padding: '0.38rem 0.8rem',
                background: '#ffffff',
                color: '#dc2626',
                fontWeight: 900,
                fontSize: '0.78rem',
                cursor: 'pointer',
              }}
            >
              קבל את האתגר! 🏆
            </button>
            <button
              type="button"
              title="סגור התראה"
              onClick={() => {
                const duelId = incomingDuels[0].id;
                setIncomingDuels((prev) => prev.filter((d) => d.id !== duelId));
                void dismissKidsDuelChallenge(duelId);
              }}
              style={{
                border: '1px solid rgba(255,255,255,0.4)',
                borderRadius: '50%',
                width: '28px',
                height: '28px',
                background: 'rgba(255,255,255,0.16)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {resolution === 'month' && (
        <div {...swipeHandlers} style={{ paddingBottom: '5.5rem' }}>
          <CalendarMonthGrid
            year={viewYear}
            monthIndex={viewMonth}
            selectedDate={selectedDate}
            onSelectDate={handleCalendarDateTap}
            onPrevMonth={handlePrevMonth}
            onNextMonth={handleNextMonth}
            onToday={handleToday}
            resolution={resolution}
            onChangeResolution={setResolution}
            config={effectiveConfig}
            events={events}
            swaps={swaps}
            visualSwapMode={visualSwapMode}
            swapFirstDate={swapFirstDate}
            swapSecondDate={swapSecondDate}
            layerMetaMap={layerMetaMap}
            kidsDeadlineDates={standaloneLayers
              .filter((l) => l.isKidsLayer && l.kidsRewardDeadline && selectedLayerIds.includes(`layer:${l.id}`))
              .map((l) => l.kidsRewardDeadline!)
            }
            kidsStreakDates={(() => {
              if (!user?.id) return [];
              const dates = new Set<string>();
              const addProgressDates = (prog?: any) => {
                if (!prog) return;
                if (prog.lastActiveDate) {
                  dates.add(prog.lastActiveDate);
                  // Backfill all consecutive streak days ending on lastActiveDate so 🔥 shows on every active streak day!
                  const streakLen = Math.min(60, Math.max(0, Number(prog.streakDays || 0)));
                  if (streakLen > 1 && /^\d{4}-\d{2}-\d{2}$/.test(prog.lastActiveDate)) {
                    const [yy, mm, dd] = prog.lastActiveDate.split('-').map(Number);
                    for (let i = 1; i < streakLen; i++) {
                      const d = new Date(yy, (mm || 1) - 1, (dd || 1) - i);
                      dates.add(toYMD(d));
                    }
                  }
                }
                if (Array.isArray(prog.xpHistory)) {
                  prog.xpHistory.forEach((h: any) => {
                    if (h?.date && Number(h.delta || 0) > 0) dates.add(h.date);
                  });
                }
              };

              standaloneLayers
                .filter((l) => l.isKidsLayer && selectedLayerIds.includes(`layer:${l.id}`))
                .forEach((l) => {
                  const isParentViewer = l.ownerId === user.id;
                  if (isParentViewer) {
                    // Parent sees the child(ren)'s active streak flames on the calendar!
                    const kidIds = (l.members || []).filter((m) => m.role !== 'owner').map((m) => m.id);
                    kidIds.forEach((kidId) => addProgressDates(l.kidsProgressByUser?.[kidId]));
                  } else {
                    addProgressDates(l.kidsProgressByUser?.[user.id]);
                  }
                  // Also mark any calendar day where a kids task was completed/approved
                  const layerEvents = eventsByStandaloneLayerId[l.id] || [];
                  layerEvents.forEach((ev) => {
                    if (ev && !ev.deletedAt && ev.date && ev.kidsCompletionStatus === 'approved') {
                      dates.add(ev.date);
                    }
                  });
                });
              return Array.from(dates);
            })()}
          />
        </div>
      )}

      {/* RESOLUTION 2: WEEKLY VIEW (Unified Header + 7-Day Strip + Live Selected Day Card right below — zero 7 empty rows!) */}
      {resolution === 'week' && (
        <div {...swipeHandlers} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <CalendarWeekView
            selectedDate={selectedDate}
            onSelectDate={(ymd) => {
              if (visualSwapMode) {
                handleCalendarDateTap(ymd);
              } else {
                setSelectedDate(ymd);
                const dt = parseYMD(ymd);
                setViewYear(dt.getFullYear());
                setViewMonth(dt.getMonth());
              }
            }}
            onPrevWeek={() => shiftSelectedDateBy(-7)}
            onNextWeek={() => shiftSelectedDateBy(7)}
            onToday={handleToday}
            resolution={resolution}
            onChangeResolution={setResolution}
            config={effectiveConfig}
            events={events}
            swaps={swaps}
            visualSwapMode={visualSwapMode}
            swapFirstDate={swapFirstDate}
            swapSecondDate={swapSecondDate}
            layerMetaMap={layerMetaMap}
          />
          <CalendarDayDrawer
            key={`week_day_${selectedDate}`}
            selectedDate={selectedDate}
            kidsLayersInfo={activeKidsLayersInfo}
            onParentApproveKidsEvent={handleParentApproveFromDrawer}
            onParentRejectKidsEvent={handleParentRejectFromDrawer}
            onExtractKidsExamVocabFromAttachment={handleExtractKidsExamVocabFromAttachment}
            onOpenKidsCurriculum={handleOpenKidsCurriculumById}
            onOpenKidsVocabBank={handleOpenKidsVocabBank}
            config={effectiveConfig}
            events={events}
            swaps={swaps}
            currentUserId={user?.id || 'me'}
            currentUserAvatarUrl={user?.avatarUrl}
            lockToCurrentSpace={isDedicatedIsolatedSpace}
            vaultDocuments={(space?.documents || []).filter((d: any) => !d.deletedAt && d.url).map((d: any) => ({ id: d.id, title: d.title, url: d.url, type: d.type, fileSize: d.fileSize }))}
            userPeople={userPeople}
            onCreateUserPerson={user?.id ? (p) => upsertUserCalendarPerson(user.id, p) : undefined}
            defaultVisibility={onlyPersonalSelected ? 'private' : 'shared'}
            sharedSpaceOptions={sharedSpaceOptions}
            moveLayerOptions={moveLayerOptions}
            defaultTargetSpaceId={resolvedDefaultTargetSpaceId}
            layerMetaMap={layerMetaMap}
            sharedMembers={activeSharedMembers}
            enableTaskAssignee={isTaskAssigneeEnabled}
            onAddEvent={handleAddCalendarEvent}
            onUpdateEvent={handleUpdateCalendarEvent}
            onMoveEvent={handleMoveCalendarEvent}
            onDeleteEvent={handleDeleteCalendarEvent}
            onCancelSyncedBooking={handleCancelSyncedBooking}
            readOnlyLayerNotice={
              isSyncedBookingsOnly
                ? 'שכבת התורים מסונכרנת אוטומטית מול בעלי המקצוע ולא ניתן להוסיף אליה משימות ידנית.'
                : undefined
            }
            onSwitchToPersonalLayer={() => setSelectedLayerIds(['personal'])}
            onToggleComplete={handleToggleEventCompleted}
            onOpenSwapModal={(from) =>
              setSwapModalState({ fromParent: from, initialDate: selectedDate })
            }
            onToggleBagItem={handleToggleBagItem}
            onAddBagItem={handleAddBagItem}
            onRemoveBagItem={handleRemoveBagItem}
            spaceId={space?.id}
            onUpdateAlimonyRecord={handleUpdateAlimonyRecord}
                onSendUrgentAlert={handleSendUrgentEventAlert}
          />
        </div>
      )}

      {/* RESOLUTION 3: DAILY VIEW (DRY Unified Header + Visual Day Cube Card!) */}
      {resolution === 'day' && (() => {
        const dt = parseYMD(selectedDate);
        const dailyTitle = `יום ${HEBREW_DAYS_FULL[dt.getDay()]}, ${dt.getDate()} ב${HEBREW_MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
        return (
          <div {...swipeHandlers} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <CalendarUnifiedHeader
              resolution={resolution}
              onChangeResolution={setResolution}
              title={dailyTitle}
              onPrev={() => shiftSelectedDateBy(-1)}
              onNext={() => shiftSelectedDateBy(1)}
              onToday={handleToday}
              prevLabel="יום קודם"
              nextLabel="יום הבא"
            />
            <CalendarDayDrawer
              key={`day_view_${selectedDate}`}
              selectedDate={selectedDate}
              kidsLayersInfo={activeKidsLayersInfo}
              onParentApproveKidsEvent={handleParentApproveFromDrawer}
              onParentRejectKidsEvent={handleParentRejectFromDrawer}
              onExtractKidsExamVocabFromAttachment={handleExtractKidsExamVocabFromAttachment}
              onOpenKidsCurriculum={handleOpenKidsCurriculumById}
              onOpenKidsVocabBank={handleOpenKidsVocabBank}
              config={effectiveConfig}
              events={events}
              swaps={swaps}
              currentUserId={user?.id || 'me'}
              currentUserAvatarUrl={user?.avatarUrl}
              lockToCurrentSpace={isDedicatedIsolatedSpace}
              vaultDocuments={(space?.documents || []).filter((d: any) => !d.deletedAt && d.url).map((d: any) => ({ id: d.id, title: d.title, url: d.url, type: d.type, fileSize: d.fileSize }))}
              userPeople={userPeople}
              onCreateUserPerson={user?.id ? (p) => upsertUserCalendarPerson(user.id, p) : undefined}
              defaultVisibility={onlyPersonalSelected ? 'private' : 'shared'}
              sharedSpaceOptions={sharedSpaceOptions}
            moveLayerOptions={moveLayerOptions}
              defaultTargetSpaceId={resolvedDefaultTargetSpaceId}
            layerMetaMap={layerMetaMap}
              sharedMembers={activeSharedMembers}
              enableTaskAssignee={isTaskAssigneeEnabled}
              onAddEvent={handleAddCalendarEvent}
              onUpdateEvent={handleUpdateCalendarEvent}
            onMoveEvent={handleMoveCalendarEvent}
              onDeleteEvent={handleDeleteCalendarEvent}
            onCancelSyncedBooking={handleCancelSyncedBooking}
            readOnlyLayerNotice={
              isSyncedBookingsOnly
                ? 'שכבת התורים מסונכרנת אוטומטית מול בעלי המקצוע ולא ניתן להוסיף אליה משימות ידנית.'
                : undefined
            }
            onSwitchToPersonalLayer={() => setSelectedLayerIds(['personal'])}
              onToggleComplete={handleToggleEventCompleted}
              onOpenSwapModal={(from) =>
                setSwapModalState({ fromParent: from, initialDate: selectedDate })
              }
              onNavigateDay={(delta) => shiftSelectedDateBy(delta)}
              onQuickCustodyOverride={async (date, toParent) => {
                if (!activeHostId) return;
                const fromParent: ParentRole = toParent === 'parent_a' ? 'parent_b' : 'parent_a';
                const isPendingApproval = !effectiveConfig.isSoloMode;
                await requestCustodySwap(activeHostId, {
                  type: 'one_time',
                  targetDate: date,
                  endDate: date,
                  fromParent,
                  toParent,
                  childIds: 'all',
                  status: isPendingApproval ? 'pending' : 'recorded_solo',
                  requestedBy: user?.id || 'me',
                  requestedByName: user?.realName || 'הורה',
                });
                if (isPendingApproval) {
                  notifyOtherParentOfSwap('requested', { targetDate: date });
                }
                showToast(
                  isPendingApproval
                    ? `⏳ בקשת העברת היום אל ${effectiveConfig.parents[toParent].name} נשלחה לאישור!`
                    : `🏠 היום הועבר אל ${effectiveConfig.parents[toParent].name}!`
                );
              }}
              onToggleBagItem={handleToggleBagItem}
              onAddBagItem={handleAddBagItem}
              onRemoveBagItem={handleRemoveBagItem}
            />
          </div>
        );
      })()}

      {/* FULL-SCREEN DISTRACTION-FREE DAY VIEW — Opens immediately when tapping ANY day or tapping center ➕ FAB! */}
      {showDaySheet &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 999990,
              background: '#f8fafc',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <div
              dir="rtl"
              style={{
                width: '100%',
                maxWidth: '640px',
                height: '100dvh',
                display: 'flex',
                flexDirection: 'column',
                background: '#f8fafc',
              }}
            >
              {/* Clean Minimal Sticky Top Bar */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.7rem 0.9rem',
                  background: '#ffffff',
                  borderBottom: '1px solid #e2e8f0',
                  flexShrink: 0,
                }}
              >
                <span style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f172a', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  {selectedLayerIds.length === 1
                    ? (() => {
                        const lm = layerMetaMap[selectedLayerIds[0]];
                        return lm ? `${lm.icon} ${lm.title}` : '📅 יומן';
                      })()
                    : selectedLayerIds.length === 2
                      ? selectedLayerIds
                          .map((id) => {
                            const lm = layerMetaMap[id];
                            return lm ? `${lm.icon} ${lm.title}` : '';
                          })
                          .filter(Boolean)
                          .join(' + ')
                      : `✨ כל היומנים (${selectedLayerIds.length})`}
                </span>
                <button
                  type="button"
                  onClick={() => setShowDaySheet(false)}
                  aria-label="סגור תצוגת יום"
                  style={{
                    border: 'none',
                    background: '#f1f5f9',
                    color: '#0f172a',
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    fontWeight: 900,
                    fontSize: '0.95rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  ✕
                </button>
              </div>
              {/* Spacious Full-Height Edge-to-Edge Day Canvas */}
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
              <CalendarDayDrawer
                key={`${selectedDate}_${daySheetAutoAdd ? 'add' : 'view'}`}
                selectedDate={selectedDate}
                kidsLayersInfo={activeKidsLayersInfo}
                onParentApproveKidsEvent={handleParentApproveFromDrawer}
                onParentRejectKidsEvent={handleParentRejectFromDrawer}
                onExtractKidsExamVocabFromAttachment={handleExtractKidsExamVocabFromAttachment}
                onOpenKidsCurriculum={handleOpenKidsCurriculumById}
                onOpenKidsVocabBank={handleOpenKidsVocabBank}
                config={effectiveConfig}
                events={events}
                swaps={swaps}
                currentUserId={user?.id || 'me'}
                currentUserName={user?.realName || user?.nickname || ''}
                currentUserAvatarUrl={user?.avatarUrl}
                lockToCurrentSpace={isDedicatedIsolatedSpace}
                vaultDocuments={(space?.documents || []).filter((d: any) => !d.deletedAt && d.url).map((d: any) => ({ id: d.id, title: d.title, url: d.url, type: d.type, fileSize: d.fileSize }))}
                userPeople={userPeople}
                onCreateUserPerson={user?.id ? (p) => upsertUserCalendarPerson(user.id, p) : undefined}
                knownContacts={knownContacts}
                fullScreen={true}
                defaultVisibility={onlyPersonalSelected ? 'private' : 'shared'}
                initialShowAddForm={daySheetAutoAdd}
                sharedSpaceOptions={sharedSpaceOptions}
            moveLayerOptions={moveLayerOptions}
                defaultTargetSpaceId={resolvedDefaultTargetSpaceId}
                layerMetaMap={layerMetaMap}
                sharedMembers={activeSharedMembers}
                enableTaskAssignee={isTaskAssigneeEnabled}
                onAddEvent={handleAddCalendarEvent}
                onUpdateEvent={handleUpdateCalendarEvent}
            onMoveEvent={handleMoveCalendarEvent}
                onDeleteEvent={handleDeleteCalendarEvent}
            onCancelSyncedBooking={handleCancelSyncedBooking}
            readOnlyLayerNotice={
              isSyncedBookingsOnly
                ? 'שכבת התורים מסונכרנת אוטומטית מול בעלי המקצוע ולא ניתן להוסיף אליה משימות ידנית.'
                : undefined
            }
            onSwitchToPersonalLayer={() => setSelectedLayerIds(['personal'])}
                onToggleComplete={handleToggleEventCompleted}
                onOpenSwapModal={() => {
                  // Launch instant 2-tap Visual Swap Mode with this day pre-selected as Day #1!
                  // (Complex date-range modal remains 1 tap away on the visual swap banner)
                  setShowDaySheet(false);
                  setResolution('month');
                  setVisualSwapMode(true);
                  setSwapFirstDate(selectedDate);
                  setSwapSecondDate(null);
                  showToast('🔄 יום 1 סומן! כעת לחץ בלוח על יום היעד להחלפה.');
                }}
                onNavigateDay={(delta) => shiftSelectedDateBy(delta)}
                onQuickCustodyOverride={async (date, toParent) => {
                  if (!activeHostId) return;
                  const fromParent: ParentRole = toParent === 'parent_a' ? 'parent_b' : 'parent_a';
                  const isPendingApproval = !effectiveConfig.isSoloMode;
                  await requestCustodySwap(activeHostId, {
                    type: 'one_time',
                    targetDate: date,
                    endDate: date,
                    fromParent,
                    toParent,
                    childIds: 'all',
                    status: isPendingApproval ? 'pending' : 'recorded_solo',
                    requestedBy: user?.id || 'me',
                    requestedByName: user?.realName || 'הורה',
                  });
                  if (isPendingApproval) {
                    notifyOtherParentOfSwap('requested', { targetDate: date });
                  }
                  showToast(
                    isPendingApproval
                      ? `⏳ בקשת העברת היום אל ${effectiveConfig.parents[toParent].name} נשלחה לאישור!`
                      : `🏠 היום הועבר אל ${effectiveConfig.parents[toParent].name}!`
                  );
                }}
                onToggleBagItem={handleToggleBagItem}
                onAddBagItem={handleAddBagItem}
                onRemoveBagItem={handleRemoveBagItem}
                spaceId={space?.id}
                onUpdateAlimonyRecord={handleUpdateAlimonyRecord}
                onSendUrgentAlert={handleSendUrgentEventAlert}
              />
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MULTI-SELECT CALENDAR LAYERS DRAWER (opened from Bottom Bar 📚 שכבות) */}
      {showLayersDrawer && (
        <CalendarLayersDrawer
          layers={layerDescriptors}
          selectedLayerIds={selectedLayerIds}
          currentUserId={user?.id}
          onToggleLayer={(layerId) =>
            updateSelectedLayers((prev) =>
              prev.includes(layerId)
                ? prev.length > 1
                  ? prev.filter((id) => id !== layerId)
                  : prev
                : [...prev, layerId]
            )
          }
          onSelectAll={() => updateSelectedLayers(layerDescriptors.map((l) => l.id))}
          onSelectOnlyCurrent={() => updateSelectedLayers(space?.id ? [space.id] : ['personal'])}
          onCreateStandaloneLayer={handleCreateStandaloneLayer}
          onRemoveLayerPartner={handleRemoveLayerPartner}
          onAddDirectPartner={handleAddDirectPartner}
          onAddSpaceCalendarGuest={handleAddSpaceCalendarGuest}
          onRemoveSpaceCalendarGuest={handleRemoveSpaceCalendarGuest}
          onEnsureSpaceCalendarInvite={handleEnsureSpaceCalendarInvite}
          knownContacts={knownContacts}
          onDeleteStandaloneLayer={handleDeleteStandaloneLayer}
          onOpenLayerSettings={(layerId) => {
            // Open Settings directly for THIS exact layer without altering calendar background!
            setSettingsLayerId(layerId);
            setShowLayersDrawer(false);
            setShowSettingsSheet(true);
          }}
          onOpenKidsQuickSetup={() => {
            setShowLayersDrawer(false);
            setKidsQuickSetupStep('kid_form');
          }}
          onOpenClassHub={() => {
            setShowLayersDrawer(false);
            setClassHubState({ open: true });
          }}
          defaultOpenMode={!space?.id ? defaultOpenMode : undefined}
          onSetDefaultOpenMode={!space?.id ? handleChangeDefaultOpenMode : undefined}
          onClose={() => setShowLayersDrawer(false)}
        />
      )}

      {/* DECOUPLED MODE-AWARE SETTINGS SHEET (opened from Bottom Bar ⚙️ הגדרות or ⚙️ on any layer card) */}
      {showSettingsSheet && (
        <CalendarSettingsSheet
          allConfigurableLayers={allConfigurableLayers}
          settingsLayerId={settingsLayerId}
          pendingSwapsCount={pendingSwapsCount}
          defaultOpenMode={!space?.id ? defaultOpenMode : undefined}
          onChangeDefaultOpenMode={!space?.id ? handleChangeDefaultOpenMode : undefined}
          personalAutoRollover={personalAutoRollover}
          onTogglePersonalAutoRollover={handleTogglePersonalAutoRollover}
          onSelectSettingsLayer={(layerId) => setSettingsLayerId(layerId)}
          onUpdateStandaloneLayer={handleUpdateStandaloneLayer}
          onOpenParentHub={() => {
            setShowSettingsSheet(false);
            const target =
              standaloneLayers.find((l) => `layer:${l.id}` === settingsLayerId && l.isKidsLayer) ||
              standaloneLayers.find((l) => l.isKidsLayer && l.ownerId === user?.id) ||
              null;
            if (target) setParentCommandHubLayer(target);
          }}
          onAwardKidsBonus={handleAwardKidsBonus}
          onResetKidsRound={handleResetKidsRound}
          onOpenFamilySetup={(layerId) => {
            updateSelectedLayers((prev) => (prev.includes(layerId) ? prev : [...prev, layerId]));
            setManualHostId(layerId);
            setShowSetupModal(true);
          }}
          onOpenSwapsDrawer={(layerId) => {
            updateSelectedLayers((prev) => (prev.includes(layerId) ? prev : [...prev, layerId]));
            setManualHostId(layerId);
            setShowSwapsDrawer(true);
          }}
          onOpenLifeDrawer={(layerId) => {
            updateSelectedLayers((prev) => (prev.includes(layerId) ? prev : [...prev, layerId]));
            setManualHostId(layerId);
            setShowLifeDrawer(true);
          }}
          onOpenManualSwap={(layerId) => {
            updateSelectedLayers((prev) => (prev.includes(layerId) ? prev : [...prev, layerId]));
            setManualHostId(layerId);
            const res = resolveDayCustody(selectedDate, effectiveConfig, swaps);
            setSwapModalState({
              fromParent: res.overallParent === 'parent_b' ? 'parent_b' : 'parent_a',
              initialDate: selectedDate,
            });
          }}
          onOpenLayersDrawer={() => setShowLayersDrawer(true)}
          onClose={() => setShowSettingsSheet(false)}
        />
      )}

      {/* MODAL 1: FAMILY & VISUAL SCHEDULE SETUP */}
      {showSetupModal && (
        <FamilySetupModal
          config={effectiveConfig}
          onClose={() => setShowSetupModal(false)}
          onSave={handleSaveConfig}
        />
      )}

      {/* MODAL 2: MANUAL / ADVANCED SWAP REQUEST */}
      {swapModalState && (
        <SwapRequestModal
          initialDate={swapModalState.initialDate}
          initialReturnDate={swapModalState.initialReturnDate}
          config={effectiveConfig}
          defaultFromParent={swapModalState.fromParent}
          currentUserId={user?.id || 'me'}
          currentUserName={user?.realName || 'הורה'}
          onClose={() => setSwapModalState(null)}
          onSubmit={async (payload) => {
            if (!activeHostId) {
              showToast('כדי לבצע החלפת ימים יש לבחור שכבת יומן ב-📚 שכבות.');
              return;
            }
            const createdSwap = await requestCustodySwap(activeHostId, payload);
            setLastCreatedSwapUndo({
              hostId: activeHostId,
              swapId: createdSwap.id,
              label: `החלפה ב-${payload.targetDate}`,
            });
            setTimeout(() => {
              setLastCreatedSwapUndo((cur) => (cur?.swapId === createdSwap.id ? null : cur));
            }, 8500);
            if (payload.status === 'pending') {
              notifyOtherParentOfSwap('requested', {
                targetDate: payload.targetDate,
                returnDate: payload.returnDate,
                type: payload.type,
              });
              showToast(
                payload.type === 'shift_forward'
                  ? '⚠️ בקשת היפוך מחזור השבתות נשלחה להורה השני עם פירוט מלא לאישור!'
                  : '⏳ בקשת ההחלפה נשלחה להורה השני ומסומנת כממתינה לאישור!'
              );
            } else {
              showToast('🔄 ההחלפה נשמרה ועודכנה בלוח!');
            }
          }}
        />
      )}

      {/* MODAL 3: SWAPS AUDIT LOG DRAWER */}
      {showSwapsDrawer &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 999999, background: 'rgba(15,23,42,0.58)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0.75rem' }}
            onClick={() => setShowSwapsDrawer(false)}
          >
            <div dir="rtl" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '480px', maxHeight: '88dvh', background: '#f8fafc', borderRadius: '20px', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 60px rgba(0,0,0,0.32)' }}>
              <div style={{ padding: '0.9rem 1.1rem', background: '#ffffff', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 900, color: '#0f172a' }}>🔄 יומן החלפות ותיעוד</h3>
                <button type="button" onClick={() => setShowSwapsDrawer(false)} style={{ border: 'none', background: '#f1f5f9', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer' }}>✕</button>
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => { setShowSwapsDrawer(false); setVisualSwapMode(true); }} style={{ padding: '0.48rem 0.85rem', borderRadius: '10px', border: 'none', background: '#4f46e5', color: '#fff', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}>👆 החלף ויזואלית על הלוח</button>
                  <button type="button" onClick={() => { setShowSwapsDrawer(false); setSwapModalState({ fromParent: 'parent_a', initialDate: selectedDate }); }} style={{ padding: '0.48rem 0.85rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}>📅 לפי תאריכים ידנית</button>
                  {swaps.length > 0 && (
                    <button type="button" onClick={handleShareSwapLogWhatsApp} style={{ padding: '0.48rem 0.8rem', borderRadius: '10px', border: '1px solid #86efac', background: '#f0fdf4', color: '#15803d', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer' }}>📤 שתף בוואטסאפ</button>
                  )}
                </div>
                {swaps.length === 0 ? (
                  <div style={{ background: '#fff', padding: '1.5rem', borderRadius: '14px', border: '1px solid #e2e8f0', textAlign: 'center', color: '#64748b', fontSize: '0.84rem' }}>אין עדיין החלפות רשומות.</div>
                ) : (
                  swaps.map((sw) => {
                    const fromName = effectiveConfig.parents[sw.fromParent]?.name || sw.fromParent;
                    const toName = effectiveConfig.parents[sw.toParent]?.name || sw.toParent;
                    return (
                      <div key={sw.id} style={{ background: '#ffffff', borderRadius: '14px', border: sw.status === 'pending' ? '2px solid #f59e0b' : '1px solid #cbd5e1', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>📅 {sw.targetDate}{sw.endDate && sw.endDate !== sw.targetDate ? ` → ${sw.endDate}` : ''}</span>
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: sw.status === 'declined' ? '#dc2626' : '#059669' }}>
                            {sw.status === 'approved' ? '✅ אושר' : sw.status === 'recorded_solo' ? '📌 מתועד' : sw.status === 'declined' ? '❌ נדחה' : '⏳ ממתין'}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#334155', fontWeight: 700 }}>
                          {sw.type === 'shift_forward' ? '⚠️ היפוך מחזור השבתות קדימה (משנה את כל השבתות העתידיות!)' : `עובר מ-${fromName} אל ${toName}`}
                          {sw.type === 'two_way' && sw.returnDate ? ` • בתמורה: ${sw.returnDate} (נקודתי — הרוטציה הרגילה חוזרת בהמשך)` : ''}
                          {sw.type === 'one_time' ? ' • שינוי נקודתי בלבד (ללא שינוי ברוטציה בהמשך)' : ''}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.35rem' }}>
                          {sw.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!activeHostId) return;
                                  await respondToCustodySwap(activeHostId, sw.id, 'approved', user?.id || 'me');
                                  notifyOtherParentOfSwap('approved', { targetDate: sw.targetDate, returnDate: sw.returnDate, requestedBy: sw.requestedBy });
                                  showToast('✅ ההחלפה אושרה והורה המבקש עודכן!');
                                }}
                                style={{ padding: '0.28rem 0.65rem', borderRadius: '8px', border: 'none', background: '#10b981', color: '#fff', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                              >
                                ✅ אשר
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!activeHostId) return;
                                  await respondToCustodySwap(activeHostId, sw.id, 'declined', user?.id || 'me');
                                  notifyOtherParentOfSwap('declined', { targetDate: sw.targetDate, returnDate: sw.returnDate, requestedBy: sw.requestedBy });
                                  showToast('❌ בקשת ההחלפה נדחתה.');
                                }}
                                style={{ padding: '0.28rem 0.65rem', borderRadius: '8px', border: 'none', background: '#ef4444', color: '#fff', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                              >
                                ❌ סרב
                              </button>
                            </>
                          )}
                          <button type="button" onClick={() => activeHostId && deleteSwapRequest(activeHostId, sw.id)} style={{ padding: '0.28rem 0.55rem', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#fff', color: '#64748b', fontSize: '0.72rem', cursor: 'pointer' }}>מחק</button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL 4: ACTIVITIES, HOLIDAYS & SPECIAL PERIODS DRAWER */}
      {showLifeDrawer &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 999999, background: 'rgba(15,23,42,0.58)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0.75rem' }}
            onClick={() => setShowLifeDrawer(false)}
          >
            <div dir="rtl" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '500px', maxHeight: '90dvh', background: '#f8fafc', borderRadius: '20px', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 60px rgba(0,0,0,0.32)' }}>
              <div style={{ padding: '0.9rem 1.1rem', background: '#ffffff', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 900, color: '#0f172a' }}>🏅 חוגים, חופשות ותקופות מיוחדות</h3>
                <button type="button" onClick={() => setShowLifeDrawer(false)} style={{ border: 'none', background: '#f1f5f9', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer' }}>✕</button>
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: '0.9rem' }}>
                <ActivitiesAndAlimonyTab
                  config={effectiveConfig}
                  currentUserId={user?.id || 'me'}
                  currentUserName={user?.realName || 'אני'}
                  onSaveConfig={handleSaveConfig}
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      {kidsCelebration && (
        <CalendarKidsCelebrationModal
          rewardTitle={kidsCelebration.rewardTitle}
          xp={kidsCelebration.xp}
          goalXp={kidsCelebration.goalXp}
          streakDays={kidsCelebration.streakDays}
          challengesWon={kidsCelebration.challengesWon}
          onNotifyParent={() => {
            const myName = resolveKidDisplayName(kidsCelebration.layer);
            if (kidsCelebration.layer.ownerId) {
              void triggerPushNotification(
                [kidsCelebration.layer.ownerId],
                `🎁 ${myName} מוכן/ה לממש את הפרס!`,
                `הושג יעד ${kidsCelebration.xp} ⭐ בשכבת "${kidsCelebration.layer.title}" — הפרס המוסכם: ${kidsCelebration.rewardTitle} 🏆`,
                { url: '/calendar', tag: `kids_claim_${kidsCelebration.layer.id}`, icon: '/icons/calendar-192x192.png' }
              );
              showToast('🎉 נשלחה הודעה להורה על הזכייה בפרס!');
            }
          }}
          onClose={() => setKidsCelebration(null)}
        />
      )}

      {kidsChestState && user?.id && (
        <CalendarKidsChestModal
          chestType={kidsChestState.chestType}
          onClaim={async () => {
            const res = await claimKidsDailyChest(kidsChestState.layer, user.id, kidsChestState.chestType);
            if (res?.justReachedGoal) {
              const ov = kidsChestState.layer.kidsOverridesByUser?.[user.id];
              const gXp = Number(ov?.goalXp || kidsChestState.layer.kidsRewardGoalXp || 200);
              const rTitle = (ov?.rewardTitle || kidsChestState.layer.kidsRewardTitle || 'פרס מיוחד 🏆').trim();
              const prevProg = kidsChestState.layer.kidsProgressByUser?.[user.id];
              const updatedXp = (prevProg?.xp || 0) + (res.xpAwarded || 0);
              setKidsCelebration({
                layer: kidsChestState.layer,
                rewardTitle: rTitle,
                xp: updatedXp,
                goalXp: gXp,
                streakDays: prevProg?.streakDays || 0,
                challengesWon: prevProg?.challengesWon || 0,
              });
              if (kidsChestState.layer.ownerId) {
                const myName = resolveKidDisplayName(kidsChestState.layer);
                void triggerPushNotification(
                  [kidsChestState.layer.ownerId],
                  `🏆 ${myName} הגיע ליעד ביומן!`,
                  `${myName} פתח/ה תיבת הפתעה והגיע/ה ל-${updatedXp} נק׳ בשכבת "${kidsChestState.layer.title}" — הפרס המוסכם: ${rTitle}!`,
                  { url: '/calendar', tag: `kids_goal_${kidsChestState.layer.id}_${user.id}`, icon: '/icons/calendar-192x192.png' }
                );
              }
            }
            return res;
          }}
          onClose={() => setKidsChestState(null)}
        />
      )}

      {kidsArenaState && user?.id && (() => {
        const liveArenaLayer =
          standaloneLayers.find((l) => l.id === kidsArenaState.layer.id) || kidsArenaState.layer;
        const arenaProg = liveArenaLayer.kidsProgressByUser?.[user.id] || {
          xp: 0,
          streakDays: 0,
          lastActiveDate: '',
          completedCount: 0,
          streakFreezes: 1,
          challengesWon: 0,
        };
        return (
          <CalendarKidsArenaModal
            layer={liveArenaLayer}
            userId={user.id}
            progress={arenaProg}
            initialTab={kidsArenaState.initialTab}
            onBattleFinished={(res) => {
              void syncKidsLeaderboardStats(user.id, {
                gradeBand: liveArenaLayer.kidsStudyGrade || 'g5_6',
                heroId: arenaProg.equippedHeroId || 'cyber_ninja',
                globalOptIn: Boolean(liveArenaLayer.kidsLeaderboardGlobalOptIn),
                xpDelta: res.xpAwarded || 0,
                won: res.won,
              });
              if (res.justReachedGoal) {
                const ov = liveArenaLayer.kidsOverridesByUser?.[user.id];
                const gXp = Number(ov?.goalXp || liveArenaLayer.kidsRewardGoalXp || 200);
                const rTitle = (ov?.rewardTitle || liveArenaLayer.kidsRewardTitle || 'פרס מיוחד 🏆').trim();
                setKidsArenaState(null);
                setKidsCelebration({
                  layer: liveArenaLayer,
                  rewardTitle: rTitle,
                  xp: res.nextXp,
                  goalXp: gXp,
                  streakDays: arenaProg.streakDays || 1,
                  challengesWon: arenaProg.challengesWon || 0,
                });
              }
            }}
            onClose={() => setKidsArenaState(null)}
          />
        );
      })()}

      {kidsStudyState && user?.id && (() => {
        const liveStudyLayer = standaloneLayers.find((l) => l.id === kidsStudyState.layer.id) || kidsStudyState.layer;
        const prog = liveStudyLayer.kidsProgressByUser?.[user.id];
        const todayIsoStr = toYMD(new Date());
        const isBoss = kidsStudyState.mode === 'weekly_boss';
        return (
          <CalendarKidsStudyModal
            grade={liveStudyLayer.kidsStudyGrade || 'g5_6'}
            subject={liveStudyLayer.kidsStudySubject || 'mix'}
            skillLevel={Number(prog?.studySkillLevel || 2)}
            questionCount={isBoss ? 5 : liveStudyLayer.kidsStudyQuestionCount === 5 ? 5 : 3}
            mode={kidsStudyState.mode}
            recentPrompts={prog?.recentStudyPrompts || []}
            focusUnitIds={liveStudyLayer.kidsFocusUnitIds}
            weakWords={prog?.weakWords}
            masteredWords={prog?.masteredWords}
            customVocab={liveStudyLayer.kidsCustomVocab}
            isPracticeMode={!isBoss && prog?.lastStudyDate === todayIsoStr}
            onComplete={async (correctCount, totalCount, promptsSeen, attempts) => {
              const res = await completeKidsStudySession(
                liveStudyLayer,
                user.id,
                correctCount,
                totalCount,
                kidsStudyState.mode,
                promptsSeen,
                attempts
              );
              if (correctCount >= Math.ceil(totalCount * 0.6)) {
                // Works even when NO exam is scheduled: Daily Study also lights up 10m ⚡ ×2.5 Supercharged XP!
                const mult = liveStudyLayer.kidsXpRules?.boostMultiplier ?? 2.5;
                activateKidsSupercharge(liveStudyLayer.id, user.id, 'אתגר לימודי יומי', undefined, mult);
                showToast(`⚡ בוסט ×${mult} הופעל ל-15 דקות! שחק עכשיו ותרוויח פי ${mult} נקודות!`);
              }
              if (res.xpAwarded > 0) {
                void syncKidsLeaderboardStats(user.id, {
                  gradeBand: liveStudyLayer.kidsStudyGrade || 'g5_6',
                  heroId: prog?.equippedHeroId || 'cyber_ninja',
                  globalOptIn: Boolean(liveStudyLayer.kidsLeaderboardGlobalOptIn),
                  xpDelta: res.xpAwarded,
                  won: correctCount >= Math.ceil(totalCount * 0.6),
                });
              }
              const myName = resolveKidDisplayName(liveStudyLayer);
              if (isBoss && liveStudyLayer.ownerId && !res.isPractice && correctCount >= Math.ceil(totalCount * 0.8)) {
                void triggerPushNotification(
                  [liveStudyLayer.ownerId],
                  `🏆 ${myName} ניצח/ה את אתגר האלופים השבועי!`,
                  `ציון ${correctCount}/${totalCount} (+${res.xpAwarded} ⭐ + 🔑🔑) — רמת הקושי עלתה ל-${res.nextSkillLevel}/5!`,
                  { url: '/calendar', tag: `kids_boss_${liveStudyLayer.id}_${user.id}`, icon: '/icons/calendar-192x192.png' }
                );
              }
              if (res.justReachedGoal) {
                const ov = liveStudyLayer.kidsOverridesByUser?.[user.id];
                const gXp = Number(ov?.goalXp || liveStudyLayer.kidsRewardGoalXp || 200);
                const rTitle = (ov?.rewardTitle || liveStudyLayer.kidsRewardTitle || 'פרס מיוחד 🏆').trim();
                setKidsCelebration({
                  layer: liveStudyLayer,
                  rewardTitle: rTitle,
                  xp: res.nextXp,
                  goalXp: gXp,
                  streakDays: prog?.streakDays || 1,
                  challengesWon: prog?.challengesWon || 0,
                });
                if (liveStudyLayer.ownerId) {
                  void triggerPushNotification(
                    [liveStudyLayer.ownerId],
                    `🧠🏆 ${myName} השלים את האתגר הלימודי והגיע ליעד!`,
                    `${myName} ענה נכון על ${correctCount}/${totalCount} שאלות והגיע ל-${res.nextXp} נק׳ — הפרס: ${rTitle}!`,
                    { url: '/calendar', tag: `kids_goal_${liveStudyLayer.id}_${user.id}`, icon: '/icons/calendar-192x192.png' }
                  );
                }
              }
              return res;
            }}
            onClose={() => setKidsStudyState(null)}
          />
        );
      })()}

      {kidsCurriculumLayer && user?.id && (() => {
        const liveCurLayer = standaloneLayers.find((l) => l.id === kidsCurriculumLayer.id) || kidsCurriculumLayer;
        const isParentOwner = liveCurLayer.ownerId === user.id;
        const prog = liveCurLayer.kidsProgressByUser?.[user.id];
        return (
          <CalendarKidsCurriculumModal
            isParent={isParentOwner}
            focusUnitId={liveCurLayer.kidsFocusUnitId}
            focusUnitIds={liveCurLayer.kidsFocusUnitIds}
          activeSubject={liveCurLayer.kidsStudySubject || 'mix'}
            completedUnitIds={prog?.completedCurriculumUnits || []}
            gradeBand={liveCurLayer.kidsStudyGrade || 'g5_6'}
            contributorUserId={user?.id}
            customVocab={liveCurLayer.kidsCustomVocab || []}
            onSetFocusUnits={
              isParentOwner
                ? async (unitIds) => {
                    await updateStandaloneCalendarLayer(liveCurLayer.id, {
                      kidsFocusUnitIds: unitIds,
                      kidsFocusUnitId: unitIds[0] || '',
                    });
                    showToast(
                      unitIds.length > 0
                        ? `🎯 עודכנו ${unitIds.length} נושאים מומלצים לילד!`
                        : 'הוסרו הנושאים המומלצים'
                    );
                  }
                : undefined
            }
            onSaveCustomVocab={
              isParentOwner
                ? async (pairs) => {
                    await updateStandaloneCalendarLayer(liveCurLayer.id, { kidsCustomVocab: pairs });
                    showToast('📝 רשימת אוצר המילים נשמרה!');
                  }
                : undefined
            }
            onOpenVocabBank={
              isParentOwner
                ? () => {
                    setKidsCurriculumLayer(null);
                    setKidsVocabBankState({ layer: liveCurLayer });
                  }
                : undefined
            }
            onCompleteUnit={async (unit, correctCount, totalCount, attempts) => {
              const res = await completeCurriculumUnit(
                liveCurLayer,
                user.id,
                unit.id,
                unit.title,
                correctCount,
                totalCount,
                attempts
              );
              const myName = resolveKidDisplayName(liveCurLayer);
              if (res.unlockedChest && liveCurLayer.ownerId) {
                void triggerPushNotification(
                  [liveCurLayer.ownerId],
                  `🧰 ${myName} סיים/ה יחידת לימוד ופתח/ה תיבת אוצר!`,
                  `נושא: "${unit.title}" (${correctCount}/${totalCount}) • +${res.xpAwarded} ⭐ + 🔑!`,
                  { url: '/calendar', tag: `kids_unit_${unit.id}_${user.id}`, icon: '/icons/calendar-192x192.png' }
                );
              }
              if (res.justReachedGoal) {
                const ov = liveCurLayer.kidsOverridesByUser?.[user.id];
                const gXp = Number(ov?.goalXp || liveCurLayer.kidsRewardGoalXp || 200);
                const rTitle = (ov?.rewardTitle || liveCurLayer.kidsRewardTitle || 'פרס מיוחד 🏆').trim();
                setKidsCelebration({
                  layer: liveCurLayer,
                  rewardTitle: rTitle,
                  xp: res.nextXp,
                  goalXp: gXp,
                  streakDays: prog?.streakDays || 1,
                  challengesWon: prog?.challengesWon || 0,
                });
              }
              return res;
            }}
            onClose={() => setKidsCurriculumLayer(null)}
          />
        );
      })()}

      {kidsVocabBankState && user?.id && (() => {
        const liveBankLayer =
          standaloneLayers.find((l) => l.id === kidsVocabBankState.layer.id) || kidsVocabBankState.layer;
        // Aggregate mastered/weak words across the child(ren) in this layer so the parent sees real mastery badges!
        const allProgs = Object.values(liveBankLayer.kidsProgressByUser || {});
        const aggMastered = Array.from(
          new Set(allProgs.flatMap((p) => (Array.isArray(p?.masteredWords) ? p.masteredWords : [])))
        );
        const aggWeak = Array.from(
          new Set(allProgs.flatMap((p) => (Array.isArray(p?.weakWords) ? p.weakWords : [])))
        );
        const kidDisplayName =
          liveBankLayer.members?.find((m) => m.id !== liveBankLayer.ownerId)?.name || liveBankLayer.title || 'הילד';
        const myBankProg = liveBankLayer.kidsProgressByUser?.[user.id];
        return (
          <CalendarKidsVocabBankModal
            kidName={kidDisplayName}
            gradeBand={liveBankLayer.kidsStudyGrade || 'g5_6'}
            contributorUserId={user.id}
            customVocab={liveBankLayer.kidsCustomVocab || []}
            masteredWords={aggMastered}
            weakWords={aggWeak}
            claimedExamMilestones={myBankProg?.claimedExamMilestones || []}
            onClaimMilestoneChest={async (ms, examTitle) => {
              const res = await claimKidsExamMilestoneChest(liveBankLayer, user.id, {
                milestoneKey: ms.milestoneKey,
                tierTitle: ms.tier.title,
                examTitle,
                xpReward: ms.tier.xpReward,
                coinsReward: ms.tier.coinsReward,
              });
              if (res.ok) {
                void syncKidsLeaderboardStats(user.id, {
                  gradeBand: liveBankLayer.kidsStudyGrade || 'g5_6',
                  heroId: myBankProg?.equippedHeroId || 'hero-ninja',
                  globalOptIn: Boolean(liveBankLayer.kidsLeaderboardGlobalOptIn),
                  xpDelta: res.xpAwarded,
                });
                showToast(`🎁 פתחת ${ms.tier.title}! +${res.xpAwarded} ⭐ וגם +${res.coinsAwarded} 🪙!`);
              }
              return res.ok;
            }}
            defaultExamDate={kidsVocabBankState.examDate}
            defaultExamTitle={kidsVocabBankState.examTitle}
            defaultExamEventId={kidsVocabBankState.examEventId}
            onSaveVocab={async (nextVocab) => {
              const normalizedFocus = normalizeFocusUnitIds(liveBankLayer.kidsFocusUnitIds);
              const nextFocus =
                nextVocab.length >= 4 && !normalizedFocus.includes(CUSTOM_PARENT_VOCAB_UNIT_ID)
                  ? [CUSTOM_PARENT_VOCAB_UNIT_ID, ...normalizedFocus]
                  : normalizedFocus;
              await updateStandaloneCalendarLayer(liveBankLayer.id, {
                kidsCustomVocab: nextVocab,
                kidsFocusUnitIds: nextFocus,
                kidsFocusUnitId: nextFocus[0] || '',
              });
            }}
            onLaunchWordMatch={() => setKidsWordMatchLayer(liveBankLayer)}
            onLaunchSpelling={() => setKidsSpellingLayer(liveBankLayer)}
            onClose={() => setKidsVocabBankState(null)}
          />
        );
      })()}

      {kidsWordMatchLayer && user?.id && (() => {
        const liveMatchLayer =
          standaloneLayers.find((l) => l.id === kidsWordMatchLayer.id) || kidsWordMatchLayer;
        const prog = liveMatchLayer.kidsProgressByUser?.[user.id];
        const kidDisplayName = resolveKidDisplayName(liveMatchLayer);
        return (
          <CalendarKidsWordMatchModal
            kidName={kidDisplayName}
            heroId={prog?.equippedHeroId}
            customVocab={liveMatchLayer.kidsCustomVocab || []}
            masteredWords={prog?.masteredWords || []}
            weakWords={prog?.weakWords || []}
            onFinishSession={async (res) => {
              const boostedXp = Math.max(40, Math.round(res.xpEarned * 1.4));
              // Activate 10-minute ⚡ ×2.5 Supercharged XP in Adventure & Arena!
              const mult = liveMatchLayer.kidsXpRules?.boostMultiplier ?? 2.5;
              activateKidsSupercharge(liveMatchLayer.id, user.id, 'חיבור מילים', undefined, mult);
              showToast(`⚡ בוסט ×${mult} הופעל ל-15 דקות! כנס למשחק עכשיו עם שעון העצר!`);
              // Reuse Single-Source-of-Truth mastery + XP + Coins + streak + Parent Report persistence!
              await completeKidsArenaBattle(liveMatchLayer, user.id, {
                won: res.matchedCount >= 6,
                bossName: '🐉 חיבור מילים — אש דרקון',
                correctCount: res.matchedCount,
                totalAnswered: res.matchedCount + res.wrongCount,
                maxCombo: res.maxCombo,
                winCoins: Math.max(25, res.matchedCount * 8),
                winXp: boostedXp,
                correctWords: res.correctWords,
                wrongWords: res.wrongWords,
                isPureStudy: true,
              });
              void syncKidsLeaderboardStats(user.id, {
                gradeBand: liveMatchLayer.kidsStudyGrade || 'g5_6',
                heroId: prog?.equippedHeroId || 'cyber_ninja',
                globalOptIn: Boolean(liveMatchLayer.kidsLeaderboardGlobalOptIn),
                xpDelta: boostedXp,
                won: res.matchedCount >= 6,
                wordMatchScore: res.score,
              });
              showToast(`🐉🔥 כל הכבוד! +${boostedXp} ⭐ • ⚡ ×2.5 Supercharged למשחקים ל-10 דק׳!`);
            }}
            onClose={() => {
              setKidsWordMatchLayer(null);
              setKidsStageHubLayer(liveMatchLayer);
            }}
          />
        );
      })()}

      {kidsSpellingLayer && user?.id && (() => {
        const liveSpellLayer =
          standaloneLayers.find((l) => l.id === kidsSpellingLayer.id) || kidsSpellingLayer;
        const prog = liveSpellLayer.kidsProgressByUser?.[user.id];
        const kidDisplayName = resolveKidDisplayName(liveSpellLayer);
        return (
          <CalendarKidsSpellingModal
            kidName={kidDisplayName}
            customVocab={liveSpellLayer.kidsCustomVocab || []}
            masteredWords={prog?.masteredWords || []}
            weakWords={prog?.weakWords || []}
            initialCoins={Number(prog?.arenaCoins || 0)}
            onSpendCoins={async (cost) => {
              const curCoins = Math.max(0, Number(prog?.arenaCoins || 0));
              if (curCoins < cost) return false;
              const nextCoins = Math.max(0, curCoins - cost);
              await saveKidsAdventurePurchase(
                liveSpellLayer,
                user.id,
                nextCoins,
                prog?.adventureProgress || { stage: 1, unlockedVehicles: [], unlockedWeapons: [], unlockedUpgrades: [] }
              );
              return true;
            }}
            onFinishSession={async (res) => {
              const targetStudyXp = Math.max(40, Number(liveSpellLayer.kidsXpRules?.studyRoundXp ?? 120));
              const boostedXp = res.xpEarned > 0
                ? Math.min(targetStudyXp, Math.max(20, Math.round((res.correctCount / Math.max(1, res.totalCount)) * targetStudyXp)))
                : 0;
              if (boostedXp > 0) {
                const mult = liveSpellLayer.kidsXpRules?.boostMultiplier ?? 2.5;
                activateKidsSupercharge(liveSpellLayer.id, user.id, 'תרגול הכתבה', undefined, mult);
                showToast(`🔤🔥 אלוף ההכתבות! +${boostedXp} ⭐ • ⚡ בוסט ×${mult} למשחקים ל-15 דק׳!`);
              }
              await completeKidsArenaBattle(liveSpellLayer, user.id, {
                won: res.correctCount >= Math.ceil(res.totalCount * 0.6),
                bossName: '🔤 הכתבה באנגלית — הרכב מילה',
                correctCount: res.correctCount,
                totalAnswered: res.totalCount,
                maxCombo: res.maxCombo,
                winCoins: boostedXp > 0 ? Math.max(30, res.correctCount * 10) : 0,
                winXp: boostedXp,
                correctWords: res.correctWords,
                wrongWords: res.wrongWords,
                attempts: res.attempts,
                isPureStudy: true,
              });
              if (boostedXp > 0) {
                void syncKidsLeaderboardStats(user.id, {
                  gradeBand: liveSpellLayer.kidsStudyGrade || 'g5_6',
                  heroId: prog?.equippedHeroId || 'cyber_ninja',
                  globalOptIn: Boolean(liveSpellLayer.kidsLeaderboardGlobalOptIn),
                  xpDelta: boostedXp,
                  won: res.correctCount >= Math.ceil(res.totalCount * 0.6),
                  spellingStreak: res.maxCombo,
                });
              }
            }}
            onClose={() => {
              setKidsSpellingLayer(null);
              setKidsStageHubLayer(liveSpellLayer);
            }}
          />
        );
      })()}

      {kidsMockDictationLayer && user?.id && (() => {
        const liveMockLayer =
          standaloneLayers.find((l) => l.id === kidsMockDictationLayer.id) || kidsMockDictationLayer;
        const prog = liveMockLayer.kidsProgressByUser?.[user.id];
        const kidDisplayName = resolveKidDisplayName(liveMockLayer);
        return (
          <CalendarKidsMockDictationModal
            kidName={kidDisplayName}
            customVocab={liveMockLayer.kidsCustomVocab || []}
            masteredWords={prog?.masteredWords || []}
            weakWords={prog?.weakWords || []}
            onFinishSession={async (res) => {
              const targetStudyXp = Math.max(50, Number(liveMockLayer.kidsXpRules?.studyRoundXp ?? 120));
              const isPerfect = res.correctCount === res.totalCount && res.totalCount > 0;
              const boostedXp = res.xpEarned > 0
                ? Math.min(targetStudyXp + (isPerfect ? 40 : 0), Math.max(25, res.xpEarned))
                : 0;
              if (boostedXp > 0) {
                const mult = liveMockLayer.kidsXpRules?.boostMultiplier ?? 2.5;
                activateKidsSupercharge(liveMockLayer.id, user.id, 'חזרה גנרלית להכתבה', undefined, mult);
                showToast(
                  isPerfect
                    ? `🏆 100% בחזרה הגנרלית! +${boostedXp} ⭐ • ⚡ בוסט ×${mult} למשחקים ל-15 דק׳!`
                    : `🎧 סיימת חזרה גנרלית (${res.correctCount}/${res.totalCount})! +${boostedXp} ⭐`
                );
              }
              await completeKidsArenaBattle(liveMockLayer, user.id, {
                won: res.correctCount >= Math.ceil(res.totalCount * 0.7),
                bossName: '🎧 חזרה גנרלית — מבחן דוגמא',
                correctCount: res.correctCount,
                totalAnswered: res.totalCount,
                maxCombo: res.maxCombo,
                winCoins: boostedXp > 0 ? Math.max(35, res.correctCount * 12) : 0,
                winXp: boostedXp,
                correctWords: res.correctWords,
                wrongWords: res.wrongWords,
                attempts: res.attempts,
                isPureStudy: true,
              });
              if (boostedXp > 0) {
                void syncKidsLeaderboardStats(user.id, {
                  gradeBand: liveMockLayer.kidsStudyGrade || 'g5_6',
                  heroId: prog?.equippedHeroId || 'cyber_ninja',
                  globalOptIn: Boolean(liveMockLayer.kidsLeaderboardGlobalOptIn),
                  xpDelta: boostedXp,
                  won: res.correctCount >= Math.ceil(res.totalCount * 0.7),
                  spellingStreak: res.maxCombo,
                });
              }
            }}
            onClose={() => {
              setKidsMockDictationLayer(null);
              setKidsStageHubLayer(liveMockLayer);
            }}
          />
        );
      })()}

      {parentCommandHubLayer && user?.id && (() => {
        const allOwnedKidsLayers = standaloneLayers.filter(
          (l) => l.isKidsLayer && l.ownerId === user.id
        );
        const teacherClasses = myClasses.filter(
          (c) => Array.isArray(c.teacherUids) && c.teacherUids.includes(user.id)
        );
        const layersForHub = allOwnedKidsLayers.length > 0 ? allOwnedKidsLayers : [parentCommandHubLayer];
        return (
          <CalendarParentCommandHubModal
            ownedKidsLayers={layersForHub}
            teacherClasses={teacherClasses}
            initialLayerId={parentCommandHubLayer.id}
            eventsByLayerId={eventsByStandaloneLayerId}
            todayIso={toYMD(new Date())}
            onOpenTeacherClass={(classId) => setClassHubState({ open: true, classId })}
            onPreviewKidGames={(targetLayer) => {
              updateSelectedLayers([`layer:${targetLayer.id}`]);
              setParentCommandHubLayer(null);
              setAdminPreviewKidMode(true);
            }}
            onApproveEvent={async (targetLayer, ev, xpVal) => {
              await handleApproveKidTask(targetLayer, ev, xpVal);
            }}
            onRejectEvent={async (targetLayer, ev) => {
              await handleRejectKidTask(targetLayer, ev);
            }}
            onResetRound={async (targetLayer, kidUid, kidName) => {
              await resetKidsChallengeRound(targetLayer, kidUid);
              showToast(`🏆 הפרס מומש! סבב אתגר חדש נפתח ל-${kidName}!`);
            }}
            onRenameKid={async (targetLayer, kidUid, newName) => {
              await renameCalendarLayerMember(targetLayer, kidUid, newName);
              showToast(`✅ השם עודכן ל-${newName}!`);
            }}
            onCreateExamForLayers={async ({ targetLayerIds, examDate, examTitle, words }) => {
              for (const layerId of targetLayerIds) {
                const targetLayer = standaloneLayers.find((l) => l.id === layerId);
                if (!targetLayer) continue;
                await handleAddCalendarEvent(
                  {
                    title: examTitle,
                    date: examDate,
                    time: '',
                    category: 'school',
                    priority: 'high',
                    createdBy: user.id,
                    createdByName: user.realName || user.nickname || 'הורה',
                    visibility: 'shared',
                    kidsXpValue: 80,
                  } as any,
                  `layer:${targetLayer.id}`
                );
                const taggedIncoming = words.map((w) => ({
                  en: w.en,
                  he: w.he,
                  examDate,
                  examTitle,
                  addedAt: new Date().toISOString(),
                }));
                const { merged } = deduplicateVocabPairs(
                  targetLayer.kidsCustomVocab || [],
                  taggedIncoming
                );
                const existingFocus = Array.isArray(targetLayer.kidsFocusUnitIds)
                  ? targetLayer.kidsFocusUnitIds
                  : [];
                const nextFocus = existingFocus.includes('eng_custom_vocab')
                  ? existingFocus
                  : ['eng_custom_vocab', ...existingFocus];
                await updateStandaloneCalendarLayer(targetLayer.id, {
                  kidsCustomVocab: merged,
                  kidsFocusUnitIds: nextFocus,
                  kidsFocusUnitId: nextFocus[0] || 'eng_custom_vocab',
                });
              }
              showToast(
                targetLayerIds.length > 1
                  ? `📚 ההכתבה "${examTitle}" (${words.length} מילים) שויכה ל-${targetLayerIds.length} יומנים!`
                  : `📚 נוצרה הכתבה "${examTitle}" (${words.length} מילים) לתאריך ${examDate}!`
              );
            }}
            onSaveLayerVocab={async (layerId, nextVocab) => {
              await updateStandaloneCalendarLayer(layerId, {
                kidsCustomVocab: nextVocab,
              });
            }}
            onSaveLayerSettings={async (layerId, patch) => {
              await updateStandaloneCalendarLayer(layerId, patch);
              showToast('✅ הגדרות היומן נשמרו!');
            }}
            onScanVocabPhoto={(targetLayer) => {
              // Keep Parent Hub open underneath so pressing ✕ returns 1 step back!
              setKidsVocabBankState({ layer: targetLayer });
            }}
            onOpenAdvancedCurriculum={(targetLayer) => {
              // Keep Parent Hub open underneath so pressing ✕ returns 1 step back!
              setKidsCurriculumLayer(targetLayer);
            }}
            onOpenAdvancedLayerSettings={(targetLayer) => {
              // Keep Parent Hub open underneath so pressing ✕ returns 1 step back!
              setSettingsLayerId(`layer:${targetLayer.id}`);
              setShowSettingsSheet(true);
            }}
            onClose={() => setParentCommandHubLayer(null)}
          />
        );
      })()}

      {kidsStageHubLayer && user?.id && (() => {
        const liveHubLayer =
          standaloneLayers.find((l) => l.id === kidsStageHubLayer.id) || kidsStageHubLayer;
        const prog = liveHubLayer.kidsProgressByUser?.[user.id];
        const kidDisplayName = resolveKidDisplayName(liveHubLayer);
        const maxStage = Math.max(1, prog?.adventureProgress?.stage || 1);
        const hubCurve = computeLearningCurve({
          attempts: prog?.studyAttemptLog || [],
          customVocab: liveHubLayer.kidsCustomVocab || [],
          masteredWords: prog?.masteredWords || [],
          weakWords: prog?.weakWords || [],
          topic: 'all',
          todayIso: toYMD(new Date()),
        });
        return (
          <CalendarKidsRobloxStageHub
            layerId={liveHubLayer.id}
            kidName={kidDisplayName}
            coins={typeof prog?.arenaCoins === 'number' ? prog.arenaCoins : 25}
            maxUnlockedStage={maxStage}
            selectedStage={Math.max(1, lobbySelectedStage)}
            onSelectStage={(stNum) => setLobbySelectedStage(stNum)}
            activeHeroId={prog?.equippedHeroId || 'hero-ninja'}
            ownedHeroIds={prog?.ownedHeroIds || ['hero-ninja']}
            learningGrowthMult={hubCurve.growthMultiplier}
            learningMasteryPct={hubCurve.currentMasteryPct}
            upcomingExamQuest={
              hubCurve.upcomingExamReadiness[0]
                ? {
                    examTitle: hubCurve.upcomingExamReadiness[0].examTitle,
                    examDateHebrew: hubCurve.upcomingExamReadiness[0].examDateHebrew,
                    daysUntil: hubCurve.upcomingExamReadiness[0].daysUntil,
                    masteredCount: hubCurve.upcomingExamReadiness[0].independentCount,
                    totalWords: hubCurve.upcomingExamReadiness[0].totalWords,
                    readinessPct: hubCurve.upcomingExamReadiness[0].readinessPct,
                  }
                : null
            }
            onSelectHero={(heroId) => {
              void purchaseOrEquipKidsHero(liveHubLayer, user.id, heroId, 0);
            }}
            onPurchaseHero={async (heroId, costCoins) => {
              return await purchaseOrEquipKidsHero(liveHubLayer, user.id, heroId, costCoins);
            }}
            activeEmoteId={lobbyEmoteId}
            onSelectEmote={(em) => setLobbyEmoteId(em)}
            activeVehicle={(prog?.adventureProgress?.activeVehicle as any) || 'walk'}
            activeWeapon={(prog?.adventureProgress?.activeWeapon as any) || 'slingshot'}
            aiPartnerEnabled={lobbyAiPartner}
            onToggleAiPartner={() => setLobbyAiPartner((v) => !v)}
            myUid={user.id}
            onOpenLiveLobby={() => {
              setKidsStageHubLayer(null);
              setKidsAdventureLayer(liveHubLayer);
            }}
            onLaunchGameMode={(mode, stageNum) => {
              setLobbySelectedStage(stageNum);
              setKidsStageHubLayer(null);
              if (mode === 'adventure') {
                setKidsAdventureLayer(liveHubLayer);
              } else if (mode === 'arena') {
                setKidsArenaState({ layer: liveHubLayer, initialTab: 'battle' });
              } else if (mode === 'word_match') {
                setKidsWordMatchLayer(liveHubLayer);
              } else if (mode === 'spelling') {
                setKidsSpellingLayer(liveHubLayer);
              } else if (mode === 'mock_dictation') {
                setKidsMockDictationLayer(liveHubLayer);
              } else if (mode === 'duel') {
                setKidsDuelState({ layer: liveHubLayer });
              }
            }}
            onOpenLeaderboard={() => {
              setKidsStageHubLayer(null);
              setKidsLeaderboardLayer(liveHubLayer);
            }}
            onOpenCurriculum={() => {
              setKidsStageHubLayer(null);
              setKidsCurriculumLayer(liveHubLayer);
            }}
            onOpenStudy={(studyMode) => {
              setKidsStageHubLayer(null);
              setKidsStudyState({ layer: liveHubLayer, mode: studyMode });
            }}
            ownedPetIds={prog?.adventureProgress?.ownedPetIds || []}
            equippedPetId={prog?.adventureProgress?.equippedPetId || null}
            rescuedPetCounts={prog?.adventureProgress?.rescuedPetCounts || {}}
            onSavePetsState={async (nextCoins, nextOwnedPetIds, nextEquippedPetId) => {
              const prevAdv = prog?.adventureProgress || {
                stage: 1,
                unlockedVehicles: [],
                unlockedWeapons: [],
                unlockedUpgrades: [],
              };
              const nextAdv = {
                ...prevAdv,
                ownedPetIds: nextOwnedPetIds,
                ...(nextEquippedPetId ? { equippedPetId: nextEquippedPetId } : {}),
              };
              if (!nextEquippedPetId) delete nextAdv.equippedPetId;
              await saveKidsAdventurePurchase(liveHubLayer, user.id, nextCoins, nextAdv);
            }}
            onAdminGrantTestCoins={
              user.isAdmin
                ? async () => {
                    const curCoins = typeof prog?.arenaCoins === 'number' ? prog.arenaCoins : 25;
                    const curAdv = prog?.adventureProgress || {
                      stage: 1,
                      unlockedVehicles: ['walk'],
                      activeVehicle: 'walk',
                      unlockedWeapons: ['bolt_blade'],
                      activeWeapon: 'bolt_blade',
                      unlockedUpgrades: [],
                    };
                    await saveKidsAdventurePurchase(liveHubLayer, user.id, curCoins + 50000, curAdv);
                  }
                : undefined
            }
            onExit={() => setKidsStageHubLayer(null)}
          />
        );
      })()}

      {kidsAdventureLayer && user?.id && (() => {
        const liveAdvLayer =
          standaloneLayers.find((l) => l.id === kidsAdventureLayer.id) || kidsAdventureLayer;
        const prog = liveAdvLayer.kidsProgressByUser?.[user.id];
        const kidDisplayName = resolveKidDisplayName(liveAdvLayer);
        const initialRoomFromUrl =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('adventureRoom') || undefined
            : undefined;
        const advCurve = computeLearningCurve({
          attempts: prog?.studyAttemptLog || [],
          customVocab: liveAdvLayer.kidsCustomVocab || [],
          masteredWords: prog?.masteredWords || [],
          weakWords: prog?.weakWords || [],
          topic: 'all',
          todayIso: toYMD(new Date()),
        });
        return (
          <CalendarKidsAdventureModal
            myUid={user.id}
            initialRoomCode={initialRoomFromUrl}
            initialStage={lobbySelectedStage}
            initialEmoteId={lobbyEmoteId}
            initialAiPartnerEnabled={lobbyAiPartner}
            kidName={kidDisplayName}
            initialHeroId={prog?.equippedHeroId || 'cyber_ninja'}
            ownedHeroIds={prog?.ownedHeroIds || ['cyber_ninja']}
            initialCoins={typeof prog?.arenaCoins === 'number' ? prog.arenaCoins : 25}
            initialAdventureProgress={prog?.adventureProgress}
            grade={liveAdvLayer.kidsStudyGrade || 'g5_6'}
            subject={liveAdvLayer.kidsStudySubject || 'mix'}
            skillLevel={prog?.studySkillLevel || 2}
            focusUnitIds={liveAdvLayer.kidsFocusUnitIds}
            customVocab={liveAdvLayer.kidsCustomVocab || []}
            masteredWords={prog?.masteredWords || []}
            weakWords={prog?.weakWords || []}
            targetStageXp={Math.max(25, Number(liveAdvLayer.kidsXpRules?.gameStageXp ?? 100))}
            activeBoostMultiplier={
              applyKidsSupercharge(100, liveAdvLayer.id, user.id).multiplier
            }
            learningGrowthMult={advCurve.growthMultiplier}
            learningMasteryPct={advCurve.currentMasteryPct}
            onInstantSavePurchase={async (exactCoins, advProg) => {
              await saveKidsAdventurePurchase(liveAdvLayer, user.id, exactCoins, advProg);
            }}
            onFinishAdventure={async (res) => {
              // CalendarKidsAdventureModal already scaled res.xpEarned to parent's exact targetStageXp (guaranteeing 100% match with HUD!)
              const sc = applyKidsSupercharge(res.xpEarned, liveAdvLayer.id, user.id);
              await completeKidsArenaBattle(liveAdvLayer, user.id, {
                won: sc.finalXp > 0 || res.bossDefeated || res.chestsOpened > 0,
                bossName: `🌍 עולם ההרפתקאות (שלב ${res.stageCompleted})${sc.bonusXp > 0 ? ` ⚡×${sc.multiplier}` : ''}`,
                // ONLY count genuine answered study/vocab questions — NEVER count shot monsters or chests as 100% correct answers!
                correctCount: res.correctWords.length,
                totalAnswered: res.correctWords.length + res.wrongWords.length,
                maxCombo: Math.max(1, res.enemiesDefeated),
                winCoins: Math.max(0, res.coinsEarned),
                exactCoinsAfterSession: res.exactCoinsAfterSession,
                winXp: sc.finalXp,
                correctWords: res.correctWords,
                wrongWords: res.wrongWords,
                adventureProgress: res.adventureProgress,
              });
              void syncKidsLeaderboardStats(user.id, {
                gradeBand: liveAdvLayer.kidsStudyGrade || 'g5_6',
                heroId: prog?.equippedHeroId || 'cyber_ninja',
                globalOptIn: Boolean(liveAdvLayer.kidsLeaderboardGlobalOptIn),
                xpDelta: sc.finalXp,
                won: res.bossDefeated || res.enemiesDefeated >= 2,
              });
              showToast(
                sc.bonusXp > 0
                  ? `🌍⚡ Supercharged ×2.5! שלב ${res.stageCompleted} • +${sc.finalXp} ⭐ (+${sc.bonusXp} בונוס הכתבה!)`
                  : `🌍 ההתקדמות נשמרה בענן! שלב ${res.stageCompleted} • ${res.exactCoinsAfterSession} 🪙 + ${sc.finalXp} ⭐`
              );
            }}
            onBackToLobby={() => {
              setKidsAdventureLayer(null);
              setKidsStageHubLayer(liveAdvLayer);
            }}
            onClose={() => setKidsAdventureLayer(null)}
          />
        );
      })()}

      {kidsQuickSetupStep && user?.id && (
        <CalendarKidsQuickSetupModal
          ownerId={user.id}
          ownerName={user.realName || user.email || 'הורה'}
          ownerPhone={user.phone}
          initialStep={kidsQuickSetupStep}
          onLayerCreated={(newLayer) => {
            updateSelectedLayers((prev) =>
              prev.includes(`layer:${newLayer.id}`) ? prev : [...prev, `layer:${newLayer.id}`]
            );
            showToast(`🎓 היומן של ${newLayer.title} נוצר בהצלחה!`);
          }}
          onFinishAndOpenLayer={(layer) => {
            if (layer) {
              updateSelectedLayers([`layer:${layer.id}`]);
            }
            setKidsQuickSetupStep(null);
          }}
          onOpenClassHub={() => {
            setKidsQuickSetupStep(null);
            setClassHubState({ open: true });
          }}
          onClose={() => setKidsQuickSetupStep(null)}
        />
      )}

      {classHubState.open && user?.id && (
        <CalendarClassHubModal
          userId={user.id}
          userName={user.realName || user.email || 'משתמש'}
          initialJoinCode={classHubState.joinCode}
          initialClassId={classHubState.classId}
          onClose={() => setClassHubState({ open: false })}
        />
      )}

      {kidsDuelState && user?.id && (() => {
        const liveDuelLayer =
          (kidsDuelState.layer
            ? standaloneLayers.find((l) => l.id === kidsDuelState.layer?.id) || kidsDuelState.layer
            : standaloneLayers.find((l) => l.isKidsLayer)) || null;
        const prog = liveDuelLayer?.kidsProgressByUser?.[user.id];
        const myDisplayName = liveDuelLayer
          ? resolveKidDisplayName(liveDuelLayer)
          : user.nickname || user.realName || 'אלוף';
        const parentUid = liveDuelLayer?.ownerId && liveDuelLayer.ownerId !== user.id ? liveDuelLayer.ownerId : null;
        const parentName = liveDuelLayer?.ownerName || 'ההורה';
        return (
          <CalendarKidsDuelModal
            currentUserId={user.id}
            currentUserName={myDisplayName}
            currentHeroId={prog?.equippedHeroId || (parentUid ? 'cyber_ninja' : 'royal_king')}
            layerId={liveDuelLayer?.id || 'global'}
            parentUid={parentUid}
            parentName={parentName}
            grade={liveDuelLayer?.kidsStudyGrade || 'g5_6'}
            subject={liveDuelLayer?.kidsStudySubject || 'mix'}
            skillLevel={prog?.studySkillLevel || 2}
            focusUnitIds={liveDuelLayer?.kidsFocusUnitIds}
            customVocab={liveDuelLayer?.kidsCustomVocab || []}
            masteredWords={prog?.masteredWords || []}
            weakWords={prog?.weakWords || []}
            initialDuel={kidsDuelState.initialDuel || null}
            onOpenLeaderboard={
              liveDuelLayer ? () => setKidsLeaderboardLayer(liveDuelLayer) : undefined
            }
            onRewardEarned={async (xp, coins, won) => {
              if (!liveDuelLayer) return;
              await completeKidsArenaBattle(liveDuelLayer, user.id, {
                won,
                bossName: '⚔️ קרב 1v1 ראש-בראש',
                correctCount: won ? 4 : 2,
                totalAnswered: 5,
                maxCombo: won ? 4 : 2,
                winCoins: coins,
                winXp: xp,
                correctWords: [],
                wrongWords: [],
              });
              void syncKidsLeaderboardStats(user.id, {
                gradeBand: liveDuelLayer.kidsStudyGrade || 'g5_6',
                heroId: prog?.equippedHeroId || 'cyber_ninja',
                globalOptIn: Boolean(liveDuelLayer.kidsLeaderboardGlobalOptIn),
                xpDelta: xp,
                won,
              });
            }}
            onClose={() => {
              setKidsDuelState(null);
              if (typeof window !== 'undefined' && window.location.search.includes('duel=')) {
                const url = new URL(window.location.href);
                url.searchParams.delete('duel');
                window.history.replaceState({}, '', url.toString());
              }
            }}
          />
        );
      })()}

      {kidsLeaderboardLayer && user?.id && (() => {
        const liveBoardLayer =
          standaloneLayers.find((l) => l.id === kidsLeaderboardLayer.id) || kidsLeaderboardLayer;
        const isParentOwner = liveBoardLayer.ownerId === user.id;
        // When a parent opens Top-10, show the CHILD'S real profile, XP & rank (not the parent's empty UID!)
        const primaryKidMember = isParentOwner
          ? (liveBoardLayer.members || []).find((m) => m.role !== 'owner')
          : null;
        const targetUid = primaryKidMember?.id || user.id;
        const targetDisplayName = primaryKidMember?.name || resolveKidDisplayName(liveBoardLayer);
        const prog = liveBoardLayer.kidsProgressByUser?.[targetUid];
        // Single Source of Truth: compute TRUE consecutive streak days (matching 🔥 flames on the calendar!)
        const trueStreakDays = (() => {
          const activeSet = new Set<string>();
          if (prog?.lastActiveDate) {
            activeSet.add(prog.lastActiveDate);
            const sLen = Math.min(60, Math.max(0, Number(prog.streakDays || 0)));
            if (sLen > 1 && /^\d{4}-\d{2}-\d{2}$/.test(prog.lastActiveDate)) {
              const [sy, sm, sd] = prog.lastActiveDate.split('-').map(Number);
              for (let i = 1; i < sLen; i++) {
                activeSet.add(toYMD(new Date(sy, (sm || 1) - 1, (sd || 1) - i)));
              }
            }
          }
          if (Array.isArray(prog?.xpHistory)) {
            prog.xpHistory.forEach((h: any) => {
              if (h?.date && Number(h.delta || 0) > 0) activeSet.add(h.date);
            });
          }
          const layerEvents = eventsByStandaloneLayerId[liveBoardLayer.id] || [];
          layerEvents.forEach((ev) => {
            if (ev && !ev.deletedAt && ev.date && ev.kidsCompletionStatus === 'approved') {
              activeSet.add(ev.date);
            }
          });
          const anchorYmd =
            prog?.lastActiveDate && /^\d{4}-\d{2}-\d{2}$/.test(prog.lastActiveDate)
              ? prog.lastActiveDate
              : toYMD(new Date());
          const [yy, mm, dd] = anchorYmd.split('-').map(Number);
          let count = 0;
          for (let i = 0; i < 90; i++) {
            const d = new Date(yy, (mm || 1) - 1, (dd || 1) - i);
            if (activeSet.has(toYMD(d))) count++;
            else break;
          }
          return Math.max(1, Number(prog?.streakDays || 0), count);
        })();

        // Single Source of Truth: count ONLY clean unique English vocabulary words (matching Parent Report!)
        const cleanMasteredCount = (() => {
          const raw = Array.isArray(prog?.masteredWords) ? prog.masteredWords : [];
          const seen = new Set<string>();
          for (const w of raw) {
            if (isCleanEnglishVocabWord(w)) seen.add(w.trim().toLowerCase());
          }
          return seen.size;
        })();

        return (
          <CalendarKidsLeaderboardModal
            userId={targetUid}
            playerDisplayName={targetDisplayName}
            fallbackXp={Number(prog?.xp || 0)}
            fallbackWins={Number(prog?.arenaWins || 0)}
            fallbackStreakDays={trueStreakDays}
            fallbackMasteredWords={cleanMasteredCount}
            isParent={isParentOwner}
            gradeBand={liveBoardLayer.kidsStudyGrade || 'g5_6'}
            equippedHeroId={prog?.equippedHeroId || 'cyber_ninja'}
            globalOptIn={Boolean(liveBoardLayer.kidsLeaderboardGlobalOptIn)}
            onParentToggleGlobalOptIn={
              isParentOwner
                ? async (enabled) => {
                    await updateStandaloneCalendarLayer(liveBoardLayer.id, {
                      kidsLeaderboardGlobalOptIn: enabled,
                    });
                    showToast(
                      enabled
                        ? '🏆 אושרה השתתפות אנונימית בליגת 10 האלופים השבועית!'
                        : '🛡️ ההשתתפות בליגה העולמית כובתה.'
                    );
                  }
                : undefined
            }
            onClose={() => setKidsLeaderboardLayer(null)}
          />
        );
      })()}

      {pendingApprovalState && (
        <CalendarEventApprovalPopup
          event={pendingApprovalState.event}
          mode={pendingApprovalState.mode}
          isKidsMode={Boolean(
            pendingApprovalState.event.spaceId?.startsWith('layer:') &&
              standaloneLayers.some(
                (l) =>
                  l.id === pendingApprovalState.event.spaceId?.replace(/^layer:/, '') &&
                  l.isKidsLayer &&
                  l.ownerId !== user?.id
              )
          )}
          recipientName={user?.realName || user?.nickname || 'חבר'}
          onRespond={(status, note) =>
            handleRespondToEventConfirmation(pendingApprovalState.event, status, note, pendingApprovalState.mode)
          }
          onDismissLater={() =>
            setDismissedApprovalEventIds((prev) => ({ ...prev, [pendingApprovalState.dismissKey]: true }))
          }
        />
      )}

      {/* 8-Second Apple Undo Bar after Custody Swap */}
      {lastCreatedSwapUndo && (
        <div
          dir="rtl"
          style={{
            position: 'fixed',
            bottom: '5.5rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 99999,
            background: '#0f172a',
            color: '#ffffff',
            padding: '0.65rem 0.95rem',
            borderRadius: '14px',
            boxShadow: '0 10px 28px rgba(15,23,42,0.34)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            fontSize: '0.82rem',
            fontWeight: 700,
            maxWidth: '92vw',
          }}
        >
          <span>✅ {lastCreatedSwapUndo.label} נשמרה</span>
          <button
            type="button"
            onClick={async () => {
              const target = lastCreatedSwapUndo;
              setLastCreatedSwapUndo(null);
              await deleteSwapRequest(target.hostId, target.swapId);
              showToast('↩️ ההחלפה בוטלה והלוח חזר לקדמותו!');
            }}
            style={{
              border: '1px solid rgba(255,255,255,0.35)',
              background: 'rgba(255,255,255,0.16)',
              color: '#ffffff',
              borderRadius: '9px',
              padding: '0.32rem 0.7rem',
              fontWeight: 800,
              fontSize: '0.78rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            ↩️ בטל פעולה
          </button>
        </div>
      )}

      {calActiveReminder && (
        <CalendarAlarmOverlay
          reminder={calActiveReminder}
          onDismiss={dismissCalReminder}
          onSnooze={(mins) => {
            snoozeCalReminder(mins);
            showToast(`⏰ ההתראה נדחתה ב-${mins} דקות!`);
          }}
        />
      )}
    </div>
  );
};
