'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Space, useSpaces } from '@/app/context/SpacesContext';
import { useAuth } from '@/app/context/AuthContext';
import { CalendarChild, CalendarEventItem, SmartCalendarConfig, SwapRequestItem } from '@/types/calendar';
import {
  createDefaultCalendarConfig,
  getBirthdaysForDate,
  HEBREW_DAYS_SHORT,
  resolveChildAvatar,
  resolveDayCustody,
  toYMD,
} from '@/utils/calendarCustodyEngine';
import {
  respondToCustodySwap,
  saveCalendarConfig,
  subscribeCalendarConfig,
  subscribeCalendarEvents,
  subscribeCalendarSwaps,
  toggleCalendarEventCompleted,
} from '@/services/calendarService';
import { triggerPushNotification } from '@/utils/notifications';
import { ChildProfileModal } from './ChildProfileModal';
import { CoParentingSettingsModal } from './CoParentingSettingsModal';
import { TwoHomesStageCard } from './TwoHomesStageCard';
import { CoParentingHeaderShell, CoParentingTabId } from './CoParentingHeaderShell';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { AgendaItemView, CoParentingAgendaCard } from './CoParentingAgendaCard';
import { useCalendarEventReminders } from '@/hooks/useCalendarEventReminders';
import { CalendarAlarmOverlay } from '@/components/widgets/Calendar/CalendarAlarmOverlay';
import { syncChildrenToUserPeople } from '@/services/calendarPeopleService';

interface CoParentingHubProps {
  space: Space;
  activePartnersCount: number;
  activeTab: string;
  onSelectTab: (tab: CoParentingTabId) => void;
  onOpenPartnersModal: () => void;
  onOpenChat: () => void;
  onGoHome: () => void;
}

/**
 * Unified Co-Parenting Sanctuary Shell:
 * - Renders ONE compact Midnight Indigo App Bar + ONE 4-Tab switcher across all tabs.
 * - When `activeTab === 'coparent_home'`, renders the full-focus Flagship Home Dashboard:
 *   1. Dynamic Flex Two-Homes Stage (kids physically sit under today's / selected day's parent)
 *   2. Interactive 7-Day Scrubber Strip (tap any day -> kids move live!)
 *   3. "What's happening today & this week" Smart Agenda Feed (activities, appointments, breaks)
 *   4. 2 Clean Summary Tiles (Documents & Monthly Expenses)
 * - When on Calendar / Documents / Expenses tabs, gets out of the way so each tool gets 100% screen focus!
 */
export const CoParentingHub: React.FC<CoParentingHubProps> = ({
  space,
  activePartnersCount,
  activeTab,
  onSelectTab,
  onOpenPartnersModal,
  onOpenChat,
  onGoHome,
}) => {
  const { user } = useAuth();
  const { addShelf, addDocumentFolder } = useSpaces();

  const todayYMD = useMemo(() => toYMD(new Date()), []);
  const [selectedDateYMD, setSelectedDateYMD] = useState<string>(todayYMD);
  const [config, setConfig] = useState<SmartCalendarConfig | null>(null);
  const [swaps, setSwaps] = useState<SwapRequestItem[]>([]);
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [selectedChildModal, setSelectedChildModal] = useState<{ open: boolean; child: CalendarChild | null }>({
    open: false,
    child: null,
  });
  const [showFamilySettings, setShowFamilySettings] = useState(false);
  useHardwareBack(showFamilySettings, () => setShowFamilySettings(false), 'coparent-family-settings');
  useHardwareBack(selectedChildModal.open, () => setSelectedChildModal({ open: false, child: null }), 'coparent-child-modal');
  const [familySettingsTab, setFamilySettingsTab] = useState<'children' | 'parents' | 'custody' | 'holidays' | 'alimony'>('children');
  const [returnToSettingsAfterChild, setReturnToSettingsAfterChild] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Active Event Reminders Engine (Apple StandBy Alarm Clock Overlay + Real Device Push Notification)
  const { activeReminder, dismissReminder, snoozeReminder, triggerPreviewAlarm } = useCalendarEventReminders({
    events,
    currentUserId: user?.id,
    spaceTitle: space.title || 'הורות משותפת',
    resolveMeta: (ev) => {
      const cid = Array.isArray(ev.childIds) && ev.childIds.length > 0 ? ev.childIds[0] : (ev as any).childId;
      const ch = cid ? (config?.children || []).find((c) => c.id === cid) : undefined;
      const driverName = ev.driverParent
        ? ev.driverParent === 'both'
          ? 'שני ההורים'
          : (config?.parents?.[ev.driverParent]?.name || '').split(' ')[0]
        : undefined;
      return {
        personName: ch?.name || ev.taggedPersonName,
        personAvatar: resolveChildAvatar(ch, user?.id) || ev.taggedPersonAvatar,
        driverName,
      };
    },
  });

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 3200);
  };

  useEffect(() => {
    if (!space?.id) return;
    const unsubCfg = subscribeCalendarConfig(space.id, setConfig);
    const unsubSwaps = subscribeCalendarSwaps(space.id, setSwaps);
    const unsubEvents = subscribeCalendarEvents(space.id, setEvents);
    return () => {
      unsubCfg();
      unsubSwaps();
      unsubEvents();
    };
  }, [space?.id]);

  const effectiveConfig = useMemo<SmartCalendarConfig>(() => {
    if (config) return config;
    const base = createDefaultCalendarConfig(
      user?.nickname || user?.realName || 'הורה א׳',
      user?.id
    );
    return {
      ...base,
      isSoloMode: false,
      parents: {
        ...base.parents,
        parent_a: {
          ...base.parents.parent_a,
          ...(user?.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
        },
      },
    };
  }, [config, user?.realName, user?.nickname, user?.id, user?.avatarUrl]);

  // Build 30-day forward-only horizontal scroll strip starting strictly from today (never backward!)
  const weekDays = useMemo(() => {
    const base = new Date(`${todayYMD}T12:00:00`);
    const list: Array<{ ymd: string; dayNum: number; dow: number; dowShort: string; monthTag?: string }> = [];
    let prevMonth = base.getMonth();
    const shortMonths = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
    for (let i = 0; i < 30; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const m = d.getMonth();
      const monthTag = i > 0 && m !== prevMonth ? shortMonths[m] : undefined;
      prevMonth = m;
      list.push({
        ymd: toYMD(d),
        dayNum: d.getDate(),
        dow: d.getDay(),
        dowShort: HEBREW_DAYS_SHORT[d.getDay()],
        monthTag,
      });
    }
    return list;
  }, [todayYMD]);

  // Build Smart Agenda Feed strictly for the selected day (with real child/parent avatars, filter keys, driver & location)
  const upcomingAgenda = useMemo<AgendaItemView[]>(() => {
    const items: AgendaItemView[] = [];

    const findChildById = (cid?: string) =>
      cid ? effectiveConfig.children.find((c) => c.id === cid) : undefined;

    // 1. Calendar Events STRICTLY for the selected day
    (events || []).forEach((ev) => {
      if ((ev as any).deletedAt) return;
      if (ev.date !== selectedDateYMD) return;
      const cat = String(ev.category || '');
      const linkedChildId = Array.isArray(ev.childIds) && ev.childIds.length > 0 ? ev.childIds[0] : (ev as any).childId;
      const linkedChild = findChildById(linkedChildId);
      let personKey = 'all';
      let personAvatar = resolveChildAvatar(linkedChild, user?.id);
      let personName = linkedChild?.name;
      if (linkedChild) {
        personKey = linkedChild.id;
      } else if (ev.assignedParent) {
        personKey = ev.assignedParent;
        const pr = effectiveConfig.parents[ev.assignedParent];
        personAvatar =
          pr.avatarUrl ||
          (pr.userId && pr.userId === user?.id ? user?.avatarUrl : undefined) ||
          (ev.assignedParent === 'parent_a' && !pr.userId ? user?.avatarUrl : undefined);
        personName = (pr.name || (ev.assignedParent === 'parent_a' ? 'הורה א׳' : 'הורה ב׳')).split(' ')[0];
      }
      const driverName = ev.driverParent
        ? ev.driverParent === 'both'
          ? 'שני ההורים'
          : (effectiveConfig.parents[ev.driverParent]?.name || '').split(' ')[0]
        : undefined;
      const categoryLabel =
        cat === 'health' || cat === 'medical' || cat === 'doctor'
          ? 'רופא / תור'
          : cat === 'activity'
            ? 'חוג / שיעור'
            : cat === 'school'
              ? 'מסגרת'
              : cat === 'meeting'
                ? 'פגישה'
                : 'משימה';
      items.push({
        id: `ev_${ev.id}`,
        rawEvent: ev,
        date: ev.date,
        time: ev.time || (ev as any).startTime,
        icon: cat === 'health' || cat === 'medical' || cat === 'doctor' ? '🩺' : cat === 'activity' ? '🏅' : cat === 'school' ? '🏫' : cat === 'handover' ? '🔄' : '📌',
        categoryLabel,
        title: ev.title,
        location: (ev as any).location,
        driverName,
        accent: cat === 'health' || cat === 'medical' || cat === 'doctor' ? '#dc2626' : cat === 'activity' ? '#059669' : cat === 'school' ? '#2563eb' : '#4f46e5',
        personKey,
        personName,
        personAvatar,
        completed: Boolean(ev.completed),
      });
    });

    // 2. Recurring Kids Activities (חוגים) for the selected day
    const selDateObj = new Date(`${selectedDateYMD}T12:00:00`);
    const selDow = isNaN(selDateObj.getTime()) ? new Date().getDay() : selDateObj.getDay();
    (effectiveConfig.activities || []).forEach((act) => {
      if (act.daysOfWeek.includes(selDow)) {
        const linkedChild = findChildById(act.childId);
        items.push({
          id: `act_${act.id}_${selectedDateYMD}`,
          date: selectedDateYMD,
          time: (act as any).startTime || (act as any).time,
          icon: '🏅',
          categoryLabel: 'חוג קבוע',
          title: act.title,
          location: (act as any).location,
          accent: '#0891b2',
          personKey: linkedChild?.id || 'all',
          personName: linkedChild?.name,
          personAvatar: resolveChildAvatar(linkedChild, user?.id),
        });
      }
    });

    // 3. Birthdays & Alimony due reminder STRICTLY for the selected day
    const bdays = getBirthdaysForDate(selectedDateYMD, effectiveConfig);
    bdays.forEach((b, idx) => {
      items.push({
        id: `bday_${selectedDateYMD}_${idx}`,
        date: selectedDateYMD,
        icon: '🎂',
        categoryLabel: 'יום הולדת',
        title: `יום הולדת שמח ל${b.name}!`,
        accent: '#db2777',
        personKey: 'all',
      });
    });

    if (effectiveConfig.alimony?.enabled && effectiveConfig.alimony?.monthlyAmount) {
      const dueDay = effectiveConfig.alimony.dueDayOfMonth || 10;
      const ym = selectedDateYMD.slice(0, 7);
      const selDayNum = Number(selectedDateYMD.slice(8, 10));
      const alreadyPaid = Boolean(effectiveConfig.alimony.paidMonths?.[ym]);
      if (selDayNum === dueDay && !alreadyPaid) {
        const myRole: 'parent_a' | 'parent_b' =
          effectiveConfig.parents.parent_b?.userId && effectiveConfig.parents.parent_b.userId === user?.id
            ? 'parent_b'
            : 'parent_a';
        const isPayer = effectiveConfig.alimony.payingParent === myRole;
        items.push({
          id: `alimony_${selectedDateYMD}`,
          date: selectedDateYMD,
          icon: '💳',
          categoryLabel: 'מזונות',
          title: isPayer
            ? `תשלום מזונות: ₪${effectiveConfig.alimony.monthlyAmount.toLocaleString('he-IL')}`
            : `מזונות צפויים להתקבל: ₪${effectiveConfig.alimony.monthlyAmount.toLocaleString('he-IL')}`,
          location: effectiveConfig.alimony.notes || `ב-${dueDay} לחודש`,
          accent: isPayer ? '#d97706' : '#059669',
          personKey: 'all',
          isAlimony: true,
        });
      }
    }

    // Sort: incomplete first, then timed chronologically
    items.sort((a, b) => {
      if (Boolean(a.completed) !== Boolean(b.completed)) return a.completed ? 1 : -1;
      return (a.time || '99:99').localeCompare(b.time || '99:99');
    });

    return items;
  }, [events, effectiveConfig, selectedDateYMD, user?.id, user?.avatarUrl]);

  // Live Summary Counts (Documents & Monthly Expenses)
  const docsCount = useMemo(
    () => (space.documents || []).filter((d: any) => !d.deletedAt).length,
    [space.documents]
  );
  const monthlyExpensesTotal = useMemo(() => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return (space.invoices || []).reduce((sum: number, inv: any) => {
      if (inv.deletedAt || inv.isCancelled) return sum;
      const dStr = String(inv.date || inv.createdAt || '');
      if (dStr.startsWith(ym) || dStr.includes(`.${now.getMonth() + 1}.${now.getFullYear()}`)) {
        return sum + (Number(inv.amount) || 0);
      }
      return sum;
    }, 0);
  }, [space.invoices]);

  /** Ensures a dedicated Vault folder exists for this child under the 'מסמכי ילדים' shelf (Rule 20: open to all parents). */
  const ensureChildVaultFolder = (child: CalendarChild): string => {
    const existingById = child.vaultFolderId
      ? (space.documentFolders || []).find((f) => f.id === child.vaultFolderId && !f.deletedAt)
      : null;
    if (existingById) return existingById.id;

    let childrenShelf = (space.shelves || []).find(
      (s) => !s.deletedAt && (s.id.startsWith('shelf-coparent-children') || s.name.includes('מסמכי ילדים'))
    );
    let shelfId = childrenShelf?.id;
    if (!shelfId) {
      shelfId = addShelf(space.id, {
        name: 'מסמכי ילדים',
        icon: '👧',
        color: '#0891b2',
        allowedPartners: [],
      } as any);
    }

    const existingByName = (space.documentFolders || []).find(
      (f) => !f.deletedAt && f.shelfId === shelfId && f.name === child.name
    );
    if (existingByName) return existingByName.id;

    return addDocumentFolder(space.id, {
      name: child.name,
      shelfId,
      parentFolderId: null,
      allowedPartners: [],
    } as any);
  };

  const handleSaveChild = async (savedChild: CalendarChild) => {
    const folderId = ensureChildVaultFolder(savedChild);
    const enrichedChild: CalendarChild = { ...savedChild, vaultFolderId: folderId };
    const exists = effectiveConfig.children.some((c) => c.id === enrichedChild.id);
    const nextChildren = exists
      ? effectiveConfig.children.map((c) => (c.id === enrichedChild.id ? enrichedChild : c))
      : [...effectiveConfig.children, enrichedChild];

    await saveCalendarConfig(space.id, {
      ...effectiveConfig,
      mode: 'parenting',
      children: nextChildren,
    });
    if (user?.id) {
      void syncChildrenToUserPeople(user.id, [enrichedChild]);
    }
    showToast(exists ? `✅ הכרטיס של ${enrichedChild.name} עודכן!` : `🎉 ${enrichedChild.name} נוסף/ה ונפתחה תיקיית מסמכים אוטומטית!`);
  };

  const handleDeleteChild = async (childId: string) => {
    const nextChildren = effectiveConfig.children.filter((c) => c.id !== childId);
    await saveCalendarConfig(space.id, {
      ...effectiveConfig,
      children: nextChildren,
    });
    showToast('כרטיס הילד/ה הוסר.');
  };

  const handleOpenChildVaultFolder = (child: CalendarChild) => {
    ensureChildVaultFolder(child);
    onSelectTab('documents');
  };

  const handleRespondPendingSwap = async (sw: SwapRequestItem, decision: 'approved' | 'declined') => {
    await respondToCustodySwap(space.id, sw.id, decision, user?.id || 'me');
    if (sw.requestedBy && sw.requestedBy !== user?.id && sw.requestedBy !== 'me') {
      const myName = user?.realName || user?.nickname || 'ההורה השני';
      const dateDesc = sw.returnDate ? `${sw.targetDate} תמורת ${sw.returnDate}` : sw.targetDate;
      void triggerPushNotification(
        [sw.requestedBy],
        decision === 'approved' ? '✅ החלפת היום אושרה!' : '❌ בקשת החלפת היום נדחתה',
        `${myName} ${decision === 'approved' ? 'אישר/ה' : 'דחה/תה'} את ההחלפה לתאריך ${dateDesc}.`,
        { tag: 'calendar_swap_response' }
      );
    }
    showToast(decision === 'approved' ? '✅ ההחלפה אושרה ועודכנה ביומן!' : '❌ בקשת ההחלפה נדחתה.');
  };

  const isHomeTab = activeTab === 'coparent_home';

  return (
    <div dir="rtl" style={{ width: '100%' }}>
      {/* Single Compact Header + 4-Tab Switcher (always visible, zero duplicates!) */}
      <CoParentingHeaderShell
        title={space.title || 'הורות משותפת'}
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        onOpenSettings={() => {
          setFamilySettingsTab('children');
          setShowFamilySettings(true);
        }}
        onOpenChat={onOpenChat}
        onGoHome={onGoHome}
      />

      {/* HOME DASHBOARD — ONLY shown on `🏡 בית` tab (never clutters Calendar / Vault / Finance!) */}
      {isHomeTab && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingBottom: '5.5rem' }}>
          {/* 1. Dynamic Spatial Two-Homes Hero Stage */}
          <TwoHomesStageCard
            selectedDateYMD={selectedDateYMD}
            isTodaySelected={selectedDateYMD === todayYMD}
            currentUserId={user?.id}
            currentUserAvatarUrl={user?.avatarUrl}
            activePartnersCount={activePartnersCount}
            config={effectiveConfig}
            swaps={swaps}
            onSelectChild={(child) => setSelectedChildModal({ open: true, child })}
            onOpenFamilySettings={() => {
              setFamilySettingsTab('parents');
              setShowFamilySettings(true);
            }}
            onInviteOtherParent={onOpenPartnersModal}
            onRespondSwap={handleRespondPendingSwap}
          />

          {/* 2. STATIC 3-Column Apple Bento KPI Strip: Alimony | Monthly Expenses | Documents (ALWAYS above the agenda, NEVER pushed down!) */}
          {(() => {
            const al = effectiveConfig.alimony;
            const currentYM = todayYMD.slice(0, 7);
            const isPaid = Boolean(al?.paidMonths?.[currentYM]);
            const myRole: 'parent_a' | 'parent_b' =
              effectiveConfig.parents.parent_b?.userId && effectiveConfig.parents.parent_b.userId === user?.id
                ? 'parent_b'
                : 'parent_a';
            const isPayer = (al?.payingParent || 'parent_a') === myRole;

            return (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.45rem' }}>
                <button
                  type="button"
                  onClick={() => {
                    setFamilySettingsTab('alimony');
                    setShowFamilySettings(true);
                  }}
                  style={{
                    background: al?.enabled ? (isPaid ? '#ecfdf5' : '#fffbeb') : '#ffffff',
                    border: al?.enabled ? (isPaid ? '1px solid #6ee7b7' : '1px solid #fcd34d') : '1px solid #cbd5e1',
                    borderTop: `4px solid ${al?.enabled ? (isPaid ? '#10b981' : '#f59e0b') : '#6366f1'}`,
                    borderRadius: '16px',
                    padding: '0.58rem 0.55rem',
                    textAlign: 'right',
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                  }}
                >
                  <span style={{ fontSize: '0.68rem', fontWeight: 900, color: al?.enabled ? (isPaid ? '#047857' : '#b45309') : '#4f46e5' }}>
                    💳 מזונות
                  </span>
                  <span style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {al?.enabled && al?.monthlyAmount ? `₪${al.monthlyAmount.toLocaleString('he-IL')}` : 'הגדר ←'}
                  </span>
                  <span style={{ fontSize: '0.62rem', fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {al?.enabled && al?.monthlyAmount
                      ? isPaid
                        ? '✅ שולם החודש'
                        : isPayer
                          ? `לתשלום ב-${al.dueDayOfMonth || 10}`
                          : `צפוי ב-${al.dueDayOfMonth || 10}`
                      : 'סכום ותאריך'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTab('summary')}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderTop: '4px solid #059669',
                    borderRadius: '16px',
                    padding: '0.58rem 0.55rem',
                    textAlign: 'right',
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                  }}
                >
                  <span style={{ fontSize: '0.68rem', fontWeight: 900, color: '#059669' }}>💰 הוצאות</span>
                  <span style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    ₪{monthlyExpensesTotal.toLocaleString('he-IL')}
                  </span>
                  <span style={{ fontSize: '0.62rem', fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap' }}>
                    החודש ←
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTab('documents')}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderTop: '4px solid #0891b2',
                    borderRadius: '16px',
                    padding: '0.58rem 0.55rem',
                    textAlign: 'right',
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                  }}
                >
                  <span style={{ fontSize: '0.68rem', fontWeight: 900, color: '#0891b2' }}>📁 מסמכים</span>
                  <span style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap' }}>
                    {docsCount} קבצים
                  </span>
                  <span style={{ fontSize: '0.62rem', fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap' }}>
                    תיקיות ←
                  </span>
                </button>
              </div>
            );
          })()}

          {/* 3. Interactive 30-Day Forward Scrubber Strip + Instant Future Date Checker */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '18px',
              border: '1px solid #cbd5e1',
              padding: '0.7rem 0.75rem',
              boxShadow: '0 4px 14px rgba(15, 23, 42, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.3rem', flexWrap: 'nowrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', minWidth: 0 }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap' }}>
                  📅 הימים הקרובים
                </span>
                {selectedDateYMD !== todayYMD && (
                  <button
                    type="button"
                    onClick={() => setSelectedDateYMD(todayYMD)}
                    style={{
                      border: '1px solid #bae6fd',
                      background: '#e0f2fe',
                      color: '#0369a1',
                      borderRadius: '999px',
                      padding: '2px 7px',
                      fontSize: '0.66rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    ↩️ היום
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.28rem', flexShrink: 0 }}>
                <label
                  style={{
                    position: 'relative',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.2rem',
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#334155',
                    borderRadius: '999px',
                    padding: '2px 8px',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span>🔍 תאריך</span>
                  <input
                    type="date"
                    value={selectedDateYMD}
                    onChange={(e) => {
                      if (e.target.value) setSelectedDateYMD(e.target.value);
                    }}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      opacity: 0,
                      cursor: 'pointer',
                      width: '100%',
                      height: '100%',
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => onSelectTab('smart_calendar')}
                  style={{
                    border: 'none',
                    background: '#eef2ff',
                    color: '#4338ca',
                    borderRadius: '999px',
                    padding: '2px 8px',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  יומן ←
                </button>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'stretch',
                gap: '0.32rem',
                overflowX: 'auto',
                paddingBottom: '4px',
                scrollSnapType: 'x proximity',
                WebkitOverflowScrolling: 'touch',
                scrollbarWidth: 'none',
              }}
            >
              {weekDays.map((w) => {
                const res = resolveDayCustody(w.ymd, effectiveConfig, swaps);
                const isSelected = w.ymd === selectedDateYMD;
                const isPending = swaps.some(
                  (sw) =>
                    sw.status === 'pending' &&
                    ((w.ymd >= sw.targetDate && w.ymd <= (sw.endDate || sw.targetDate)) ||
                      (sw.returnDate && w.ymd >= sw.returnDate && w.ymd <= (sw.returnEndDate || sw.returnDate)))
                );
                const dotColor = isPending
                  ? '#f59e0b'
                  : res.overallParent === 'parent_a'
                  ? '#0284c7'
                  : res.overallParent === 'parent_b'
                  ? '#db2777'
                  : '#7c3aed';
                const hasEvent = events.some((ev) => !(ev as any).deletedAt && ev.date === w.ymd);
                const isWeekend = w.dow === 5 || w.dow === 6;

                return (
                  <React.Fragment key={w.ymd}>
                    {w.monthTag && (
                      <div
                        style={{
                          flexShrink: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '0 0.35rem',
                          borderRadius: '10px',
                          background: '#eef2ff',
                          color: '#4338ca',
                          fontSize: '0.66rem',
                          fontWeight: 900,
                        }}
                      >
                        {w.monthTag}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedDateYMD(w.ymd)}
                      style={{
                        minWidth: '46px',
                        flexShrink: 0,
                        scrollSnapAlign: 'start',
                        border: isSelected
                          ? `2px solid ${dotColor}`
                          : isWeekend
                            ? '1px solid #fcd34d'
                            : '1px solid #e2e8f0',
                        borderRadius: '12px',
                        padding: '0.38rem 0.25rem',
                        background: isSelected
                          ? `${dotColor}18`
                          : isWeekend
                            ? 'linear-gradient(180deg, #fffbeb 0%, #fef3c7 100%)'
                            : '#f8fafc',
                        boxShadow: isSelected ? `0 2px 8px ${dotColor}30` : 'none',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '3px',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '0.66rem',
                          fontWeight: isWeekend || isSelected ? 900 : 700,
                          color: isWeekend ? '#b45309' : '#64748b',
                        }}
                      >
                        {w.dowShort}
                      </span>
                      <span
                        style={{
                          fontSize: '0.84rem',
                          fontWeight: 900,
                          color: isWeekend && !isSelected ? '#78350f' : '#0f172a',
                          lineHeight: 1,
                        }}
                      >
                        {w.dayNum}
                      </span>
                      <span
                        style={{
                          width: hasEvent ? '12px' : '7px',
                          height: '5px',
                          borderRadius: '999px',
                          background: dotColor,
                        }}
                      />
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* 3. Flagship Daily Agenda Timeline Card (High Contrast, Avatars, Person Filter, 1-Tap Checkboxes) */}
          <CoParentingAgendaCard
            selectedDateYMD={selectedDateYMD}
            todayYMD={todayYMD}
            items={upcomingAgenda}
            config={effectiveConfig}
            currentUserId={user?.id}
            currentUserAvatarUrl={user?.avatarUrl}
            onAddEvent={() => {
              try {
                window.sessionStorage.setItem('smartshare_pending_add_event_date', selectedDateYMD);
              } catch {}
              onSelectTab('smart_calendar');
              window.setTimeout(() => {
                window.dispatchEvent(
                  new CustomEvent('smartshare:calendar_quick_add', { detail: { date: selectedDateYMD } })
                );
              }, 60);
            }}
            onOpenCalendar={() => onSelectTab('smart_calendar')}
            onOpenAlimonySettings={() => {
              setFamilySettingsTab('alimony');
              setShowFamilySettings(true);
            }}
            onToggleTaskComplete={async (ev, completed) => {
              await toggleCalendarEventCompleted(space.id, user?.id || 'me', ev, completed);
              showToast(completed ? '✅ המשימה סומנה כהושלמה!' : '↩️ סימון המשימה בוטל.');
            }}
            onPreviewAlarm={(item) => {
              if (!item.time) return;
              const [y, m, d] = item.date.split('-').map(Number);
              const [hh, mm] = item.time.split(':').map(Number);
              const eventMs = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0).getTime();
              triggerPreviewAlarm(
                {
                  eventId: item.rawEvent?.id || item.id,
                  title: item.title,
                  time: item.time,
                  date: item.date,
                  eventTimestampMs: isNaN(eventMs) ? Date.now() + 30 * 60_000 : eventMs,
                  location: item.location,
                  driverName: item.driverName,
                  personName: item.personName,
                  personAvatar: item.personAvatar,
                  minutesBefore: item.rawEvent?.reminderMinutesBefore ?? 30,
                },
                true
              );
            }}
          />
        </div>
      )}

      {/* Full-Screen Apple StandBy Alarm Clock Overlay */}
      {activeReminder && (
        <CalendarAlarmOverlay
          reminder={activeReminder}
          onDismiss={dismissReminder}
          onSnooze={(mins) => {
            snoozeReminder(mins);
            showToast(`⏰ ההתראה נדחתה ב-${mins} דקות!`);
          }}
        />
      )}

      {toastMsg && (
        <div
          style={{
            position: 'fixed',
            bottom: '5.5rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 999999,
            background: '#0f172a',
            color: '#fff',
            padding: '0.55rem 1rem',
            borderRadius: '999px',
            fontSize: '0.8rem',
            fontWeight: 800,
            boxShadow: '0 10px 26px rgba(0,0,0,0.28)',
            whiteSpace: 'nowrap',
          }}
        >
          {toastMsg}
        </div>
      )}

      {/* Child Profile View/Edit Modal */}
      {selectedChildModal.open && (
        <ChildProfileModal
          spaceId={space.id}
          currentUserId={user?.id}
          child={selectedChildModal.child}
          onClose={() => {
            setSelectedChildModal({ open: false, child: null });
            if (returnToSettingsAfterChild) {
              setReturnToSettingsAfterChild(false);
              setShowFamilySettings(true);
            }
          }}
          onSave={handleSaveChild}
          onDelete={handleDeleteChild}
          onOpenChildVaultFolder={(c) => {
            setReturnToSettingsAfterChild(false);
            handleOpenChildVaultFolder(c);
          }}
        />
      )}

      {/* Standalone Family & Custody Settings Modal */}
      {showFamilySettings && (
        <CoParentingSettingsModal
          spaceId={space.id}
          currentUserId={user?.id}
          spaceTitle={space.title || 'הורות משותפת'}
          config={effectiveConfig}
          activePartnersCount={activePartnersCount}
          initialTab={familySettingsTab}
          onClose={() => setShowFamilySettings(false)}
          onSaveConfig={async (next) => {
            const patternChanged = JSON.stringify(effectiveConfig.custodyPattern) !== JSON.stringify(next.custodyPattern);
            const holidaysChanged = JSON.stringify(effectiveConfig.schoolBreaks) !== JSON.stringify(next.schoolBreaks);
            await saveCalendarConfig(space.id, next);

            // Notify the other parent with full transparency whenever custody pattern or holiday rotations changed!
            if (patternChanged || holidaysChanged) {
              const myUid = user?.id || '';
              const myName = user?.nickname || user?.realName || 'ההורה השני';
              const targetIds = new Set<string>();
              if (space.creatorId && space.creatorId !== myUid) targetIds.add(space.creatorId);
              (space.members || []).forEach((m: any) => {
                if (m?.userId && m.userId !== myUid && m.status !== 'inactive') targetIds.add(m.userId);
              });
              if (targetIds.size > 0) {
                const rotatingCount = (next.schoolBreaks || []).filter((b) => b.rotateYearly && b.assignedParent !== 'regular').length;
                const what =
                  patternChanged && holidaysChanged
                    ? 'זמני השהות וחלוקת החגים'
                    : patternChanged
                      ? 'מחזור זמני השהות והשבתות'
                      : `חלוקת החגים${rotatingCount > 0 ? ' (כולל רוטציה אוטומטית לשנים הבאות)' : ''}`;
                void triggerPushNotification(
                  Array.from(targetIds),
                  '📅 עדכון חשוב בהגדרות המשמורת / חגים',
                  `${myName} עדכן/ה את ${what} במרחב "${space.title || 'הורות משותפת'}". כנס/י ליומן לצפייה בתמונה המלאה.`,
                  { tag: 'coparent_schedule_update' }
                );
              }
            }

            showToast(
              patternChanged || holidaysChanged
                ? '✅ ההגדרות נשמרו והשינויים עודכנו ביומן!'
                : '✅ הגדרות המשפחה נשמרו!'
            );
          }}
          onSelectChild={(child) => {
            setShowFamilySettings(false);
            setReturnToSettingsAfterChild(true);
            setSelectedChildModal({ open: true, child });
          }}
          onOpenChildVaultFolder={handleOpenChildVaultFolder}
          onOpenPartnersModal={onOpenPartnersModal}
          onOpenVaultTab={() => onSelectTab('documents')}
        />
      )}
    </div>
  );
};
