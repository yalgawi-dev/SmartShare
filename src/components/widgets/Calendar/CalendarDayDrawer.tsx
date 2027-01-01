'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { buildWazeUrl, buildWhatsAppUrl } from '@/utils/bookingSlots';
import { useSpeechToText } from '@/hooks/useSpeechToText';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { CalendarMoveEventSheet } from './CalendarMoveEventSheet';
import {
  CalendarEventAttachment,
  CalendarEventCategory,
  CalendarEventItem,
  CalendarEventPriority,
  CalendarEventVisibility,
  CalendarPersonProfile,
  CustomCalendarCategory,
  ParentRole,
  SmartCalendarConfig,
  SwapRequestItem,
} from '@/types/calendar';
import {
  buildKidDailyMessage,
  buildWhatsAppLink,
  detectDayTimeConflicts,
  getBirthdaysForDate,
  HEBREW_DAYS_FULL,
  HEBREW_MONTHS,
  parseYMD,
  resolveChildAvatar,
  resolveDayCustody,
  SPECIAL_PERIOD_META,
} from '@/utils/calendarCustodyEngine';
import { HebrewTimeSelect } from './HebrewTimeSelect';
import { extractSmartTimeFromText } from '@/utils/smartTimeParser';
import { getIsraeliHoliday } from '@/utils/israeliHolidays';
import { formatReminderLabel } from '@/hooks/useCalendarEventReminders';
import {
  CalendarEventAttachmentsComposer,
  CalendarEventAttachmentsViewer,
  VaultDocOption,
} from './CalendarEventAttachmentsBar';
import { CalendarPersonPicker, SelectedPersonValue } from './CalendarPersonPicker';
import { CalendarTaskAssigneePicker, SharedAssigneeMember } from './CalendarTaskAssigneePicker';
import { CalendarTaskTimePopover } from './CalendarTaskTimePopover';
import { AlimonyCalendarActionCard } from '../CoParenting/AlimonyCalendarActionCard';
import type { AlimonyPaymentRecord } from '@/types/calendar';
import { computeEventKidsXp } from '@/services/calendarLayerService';

export interface KidsLayerDayBannerInfo {
  id: string;
  title: string;
  rewardTitle: string;
  goalXp: number;
  deadline?: string;
  isOwner: boolean;
  customVocabCount?: number;
  customVocabItems?: Array<{ examEventId?: string; examDate?: string }>;
  progressEntries: Array<{ name: string; xp: number; streakDays: number }>;
}

interface CalendarDayDrawerProps {
  selectedDate: string;
  config: SmartCalendarConfig;
  events: CalendarEventItem[];
  swaps: SwapRequestItem[];
  currentUserId: string;
  currentUserName?: string;
  currentUserAvatarUrl?: string;
  lockToCurrentSpace?: boolean;
  vaultDocuments?: VaultDocOption[];
  userPeople?: CalendarPersonProfile[];
  onCreateUserPerson?: (person: CalendarPersonProfile) => Promise<void>;
  knownContacts?: Array<{ id: string; name: string; phone?: string }>;
  fullScreen?: boolean;
  defaultVisibility?: CalendarEventVisibility;
  initialShowAddForm?: boolean;
  sharedSpaceOptions?: Array<{ id: string; title: string; icon?: string }>;
  moveLayerOptions?: Array<{ id: string; title: string; icon?: string }>;
  defaultTargetSpaceId?: string;
  layerMetaMap?: Record<string, { title: string; color: string; icon: string }>;
  onAddEvent: (ev: Omit<CalendarEventItem, 'id' | 'createdAt'>, targetSpaceId?: string) => Promise<void>;
  onUpdateEvent?: (ev: CalendarEventItem, patch: Partial<Omit<CalendarEventItem, 'id' | 'createdAt'>>) => Promise<void>;
  onSendUrgentAlert?: (ev: CalendarEventItem, highlight: string) => Promise<void>;
  onMoveEvent?: (ev: CalendarEventItem, targetDate: string, targetLayerId?: string) => Promise<void>;
  onDeleteEvent: (ev: CalendarEventItem) => Promise<void>;
  onCancelSyncedBooking?: (appointmentId: string) => Promise<void>;
  readOnlyLayerNotice?: string;
  onSwitchToPersonalLayer?: () => void;
  onToggleComplete?: (ev: CalendarEventItem, completed: boolean) => Promise<void>;
  onOpenSwapModal: (defaultFrom: ParentRole) => void;
  onNavigateDay?: (delta: number) => void;
  onQuickCustodyOverride?: (date: string, toParent: ParentRole) => Promise<void>;
  onToggleBagItem: (bagId: string) => Promise<void>;
  onAddBagItem?: (label: string) => Promise<void>;
  onRemoveBagItem?: (bagId: string) => Promise<void>;
  spaceId?: string;
  /** Shared calendar/layer members available for task execution assignment ("אחראי לביצוע") */
  sharedMembers?: SharedAssigneeMember[];
  /** Controls whether task assignee UI is shown (ONLY on shared calendars, never personal!) */
  enableTaskAssignee?: boolean;
  /** Active Kids/Teens layers metadata (for Golden 🏆 Deadline Banner + Custom XP picker per task/lesson!) */
  kidsLayersInfo?: KidsLayerDayBannerInfo[];
  onParentApproveKidsEvent?: (ev: CalendarEventItem, xpVal: number) => Promise<void>;
  onParentRejectKidsEvent?: (ev: CalendarEventItem) => Promise<void>;
  onExtractKidsExamVocabFromAttachment?: (
    ev: CalendarEventItem,
    fileUrl: string
  ) => Promise<{ ok: boolean; message: string; words?: Array<{ en: string; he: string }> }>;
  onOpenKidsVocabBank?: (layerId: string, ev?: CalendarEventItem) => void;
  onOpenKidsCurriculum?: (layerId: string) => void;
  onUpdateAlimonyRecord?: (
    ym: string,
    record: AlimonyPaymentRecord | null,
    eventType: 'paid' | 'confirmed' | 'unpaid'
  ) => Promise<void>;
}

const CUSTOM_CATS_KEY = 'smartshare_calendar_custom_cats_v1';
const EVENT_DRAFT_KEY = 'smartshare_calendar_event_draft_v1';
const QUICK_DRAFT_KEY = 'smartshare_calendar_quick_draft_v1';
const CUSTOM_EMOJIS = ['✨', '🏗️', '🚗', '🏋️', '💼', '🏠', '📞', '🎉'];

interface SavedCalendarDraft {
  title: string;
  notes?: string;
  location?: string;
  hasTime?: boolean;
  time?: string;
  category?: CalendarEventCategory;
  priority?: CalendarEventPriority;
  savedAt: number;
}

function loadSavedEventDraft(): SavedCalendarDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(EVENT_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedCalendarDraft;
    if (!parsed || (!parsed.title?.trim() && !parsed.notes?.trim() && !parsed.location?.trim())) return null;
    // Expire stale drafts older than 7 days
    if (parsed.savedAt && Date.now() - parsed.savedAt > 7 * 24 * 60 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

function clearSavedEventDraft() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(EVENT_DRAFT_KEY);
  } catch {}
}

function loadSavedQuickDraft(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(QUICK_DRAFT_KEY) || '';
  } catch {
    return '';
  }
}

const EVENT_CAT_META: Record<CalendarEventCategory, { label: string; icon: string; color: string }> = {
  task: { label: 'משימה', icon: '✅', color: '#059669' },
  meeting: { label: 'פגישה', icon: '🤝', color: '#4f46e5' },
  note: { label: 'הערה', icon: '📝', color: '#d97706' },
  doctor: { label: 'רופא / תור', icon: '🩺', color: '#dc2626' },
  school: { label: 'בית ספר / גן', icon: '🏫', color: '#2563eb' },
  activity: { label: 'חוג / פעילות', icon: '🏅', color: '#7c3aed' },
  general: { label: 'כללי', icon: '📌', color: '#0f766e' },
};

const PRIORITY_META: Record<CalendarEventPriority, { label: string; icon: string; color: string; bg: string; border: string; rank: number }> = {
  urgent: { label: 'דחוף', icon: '🔴', color: '#dc2626', bg: '#fef2f2', border: '#fca5a5', rank: 0 },
  high: { label: 'חשוב', icon: '🟠', color: '#d97706', bg: '#fffbeb', border: '#fcd34d', rank: 1 },
  normal: { label: 'רגיל', icon: '⚪', color: '#475569', bg: '#f8fafc', border: '#cbd5e1', rank: 2 },
};

function loadSavedCustomCategories(): CustomCalendarCategory[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_CATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const CalendarDayDrawer: React.FC<CalendarDayDrawerProps> = ({
  selectedDate,
  config,
  events,
  swaps,
  currentUserId,
  currentUserName,
  currentUserAvatarUrl,
  lockToCurrentSpace = false,
  vaultDocuments = [],
  userPeople = [],
  onCreateUserPerson,
  knownContacts = [],
  fullScreen = false,
  defaultVisibility = 'shared',
  initialShowAddForm = false,
  sharedSpaceOptions,
  moveLayerOptions = [],
  defaultTargetSpaceId,
  layerMetaMap = {},
  onAddEvent,
  onUpdateEvent,
  onMoveEvent,
  onDeleteEvent,
  onCancelSyncedBooking,
  readOnlyLayerNotice,
  onSwitchToPersonalLayer,
  onToggleComplete,
  onOpenSwapModal,
  onNavigateDay,
  onQuickCustodyOverride,
  onToggleBagItem,
  onAddBagItem,
  onRemoveBagItem,
  spaceId,
  sharedMembers = [],
  enableTaskAssignee = false,
  kidsLayersInfo = [],
  onParentApproveKidsEvent,
  onParentRejectKidsEvent,
  onExtractKidsExamVocabFromAttachment,
  onOpenKidsVocabBank,
  onOpenKidsCurriculum,
  onUpdateAlimonyRecord,
  onSendUrgentAlert,
}) => {
  const [confirmCancelSyncedId, setConfirmCancelSyncedId] = useState<string | null>(null);
  const [cancellingSyncedId, setCancellingSyncedId] = useState<string | null>(null);
  const [urgentAlertEventId, setUrgentAlertEventId] = useState<string | null>(null);
  const [urgentAlertText, setUrgentAlertText] = useState('');
  const [sendingUrgentAlert, setSendingUrgentAlert] = useState(false);
  const [attachingEventId, setAttachingEventId] = useState<string | null>(null);
  const [extractingVocabEventId, setExtractingVocabEventId] = useState<string | null>(null);
  const [extractVocabResultByEventId, setExtractVocabResultByEventId] = useState<
    Record<string, { ok: boolean; message: string; words?: Array<{ en: string; he: string }> }>
  >({});
  const [showAddForm, setShowAddForm] = useState(initialShowAddForm && !readOnlyLayerNotice);
  const [showAdvancedEditor, setShowAdvancedEditor] = useState(false);

  const handleCloseEditor = React.useCallback(() => {
    setShowAddForm(false);
    setEditingEvent(null);
    setShowAdvancedEditor(false);
  }, []);

  useHardwareBack(showAddForm, handleCloseEditor, 'calendar_event_editor_sheet');

  React.useEffect(() => {
    if (readOnlyLayerNotice && showAddForm) {
      setShowAddForm(false);
    }
  }, [readOnlyLayerNotice, showAddForm]);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showCustodyTools, setShowCustodyTools] = useState(false);
  const initialDraft = React.useMemo(() => loadSavedEventDraft(), []);
  const [editingEvent, setEditingEvent] = useState<CalendarEventItem | null>(null);
  const [title, setTitle] = useState(() => initialDraft?.title || '');
  const [hasTime, setHasTime] = useState(() => Boolean(initialDraft?.hasTime));
  const [time, setTime] = useState(() => initialDraft?.time || '16:00');
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(30);
  const [kidsXpValue, setKidsXpValue] = useState<number | ''>('');
  const [expandedActionsEventId, setExpandedActionsEventId] = useState<string | null>(null);
  const [category, setCategory] = useState<CalendarEventCategory>(() => initialDraft?.category || 'task');
  const [priority, setPriority] = useState<CalendarEventPriority>(() => initialDraft?.priority || 'normal');
  const [hasRestoredDraft, setHasRestoredDraft] = useState<boolean>(() => Boolean(initialDraft));
  const [selectedCustomCat, setSelectedCustomCat] = useState<CustomCalendarCategory | null>(null);
  const [customCategories, setCustomCategories] = useState<CustomCalendarCategory[]>(() =>
    loadSavedCustomCategories()
  );
  const [showNewCatForm, setShowNewCatForm] = useState(false);
  const [newCatLabel, setNewCatLabel] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('✨');

  const [visibility, setVisibility] = useState<CalendarEventVisibility>(defaultVisibility);
  const [targetSpaceId, setTargetSpaceId] = useState<string>(
    defaultTargetSpaceId || sharedSpaceOptions?.[0]?.id || ''
  );

  // Sync default target layer if standaloneLayers finish loading after drawer mount
  React.useEffect(() => {
    if (!editingEvent && defaultVisibility === 'shared' && !targetSpaceId) {
      const nextId = defaultTargetSpaceId || sharedSpaceOptions?.[0]?.id || '';
      if (nextId) {
        setTargetSpaceId(nextId);
        setVisibility('shared');
      }
    }
  }, [defaultVisibility, defaultTargetSpaceId, sharedSpaceOptions, targetSpaceId, editingEvent]);
  const [childScope, setChildScope] = useState<string>('all');
  const [assignedParentScope, setAssignedParentScope] = useState<ParentRole | ''>('');
  const [taggedPerson, setTaggedPerson] = useState<{ id?: string; name?: string; avatarUrl?: string } | null>(null);
  const [attachments, setAttachments] = useState<CalendarEventAttachment[]>([]);
  const [location, setLocation] = useState(() => initialDraft?.location || '');
  const [locatingGps, setLocatingGps] = useState(false);
  const [driverParent, setDriverParent] = useState<ParentRole | 'both' | ''>('');
  const [assigneeUserId, setAssigneeUserId] = useState<string>('');
  const [assigneeName, setAssigneeName] = useState<string>('');
  const [assigneeAvatar, setAssigneeAvatar] = useState<string>('');
  const [hasDueDate, setHasDueDate] = useState<boolean>(false);
  const [dueDate, setDueDate] = useState<string>('');
  const [dueTime, setDueTime] = useState<string>('');
  const [assigneeFilter, setAssigneeFilter] = useState<'all' | 'mine'>('all');
  const [inlineAssignEventId, setInlineAssignEventId] = useState<string | null>(null);
  const [notes, setNotes] = useState(() => initialDraft?.notes || '');

  // Auto-save new event draft on every keystroke so accidental swipes/closes NEVER lose typed text!
  React.useEffect(() => {
    if (editingEvent || typeof window === 'undefined') return;
    if (title.trim() || notes.trim() || location.trim()) {
      try {
        const draft: SavedCalendarDraft = {
          title,
          notes,
          location,
          hasTime,
          time,
          category,
          priority,
          savedAt: Date.now(),
        };
        localStorage.setItem(EVENT_DRAFT_KEY, JSON.stringify(draft));
      } catch {}
    } else {
      clearSavedEventDraft();
      setHasRestoredDraft(false);
    }
  }, [editingEvent, title, notes, location, hasTime, time, category, priority]);
  const [requireConfirmation, setRequireConfirmation] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showBag, setShowBag] = useState(false);
  const [showKidsNotify, setShowKidsNotify] = useState(false);
  const [newBagItemLabel, setNewBagItemLabel] = useState('');
  const [activeVoiceField, setActiveVoiceField] = useState<'title' | 'location' | null>(null);

  const { isListening, isSupported: isVoiceSupported, startListening, stopListening } = useSpeechToText({
    lang: 'he-IL',
    onTranscript: (liveText) => {
      if (activeVoiceField === 'location') {
        setLocation(liveText);
      } else {
        setTitle(liveText);
      }
    },
  });

  const handleToggleVoiceForField = (field: 'title' | 'location') => {
    if (isListening && activeVoiceField === field) {
      stopListening();
      setActiveVoiceField(null);
      return;
    }
    setActiveVoiceField(field);
    startListening(field === 'location' ? location : title);
  };

  const dateObj = parseYMD(selectedDate);
  const dayName = HEBREW_DAYS_FULL[dateObj.getDay()];
  const monthName = HEBREW_MONTHS[dateObj.getMonth()];
  const dayNum = dateObj.getDate();
  const formattedDate = `${dayNum}.${dateObj.getMonth() + 1}.${dateObj.getFullYear()}`;
  const dow = dateObj.getDay();

  const resolution =
    config.mode === 'parenting'
      ? resolveDayCustody(selectedDate, config, swaps)
      : null;
  const birthdays = getBirthdaysForDate(selectedDate, config);
  const dayEvents = events
    .filter((e) => e.date === selectedDate && !e.deletedAt)
    .sort((a, b) => {
      // Keep items stable in place when toggling completion checkbox (never jump rows out from under the user's finger!)
      // 1. Priority: urgent (0) -> high (1) -> normal (2)
      const pA = PRIORITY_META[a.priority || 'normal']?.rank ?? 2;
      const pB = PRIORITY_META[b.priority || 'normal']?.rank ?? 2;
      if (pA !== pB) return pA - pB;
      // 2. Timed items chronologically
      if (a.time && b.time) return a.time.localeCompare(b.time);
      if (a.time) return -1;
      if (b.time) return 1;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

  const resolveAuthorName = (ev: CalendarEventItem): string => {
    if (ev.createdBy) {
      if (config.parents.parent_a.userId === ev.createdBy && config.parents.parent_a.name) return config.parents.parent_a.name;
      if (config.parents.parent_b.userId === ev.createdBy && config.parents.parent_b.name) return config.parents.parent_b.name;
      if (ev.createdBy === currentUserId && config.mode === 'parenting' && config.parents.parent_a.name && !config.parents.parent_a.userId) {
        return config.parents.parent_a.name;
      }
      if (ev.createdBy === currentUserId && currentUserName) return currentUserName;
      const match = knownContacts.find((c) => c.id === ev.createdBy);
      if (match?.name) return match.name;
    }
    if (ev.createdByName && ev.createdByName.trim()) return ev.createdByName.trim();
    return '';
  };

  const resolveAuthorAvatar = (ev: CalendarEventItem): string | undefined => {
    if (ev.createdBy) {
      if (config.parents.parent_a.userId === ev.createdBy && config.parents.parent_a.avatarUrl) return config.parents.parent_a.avatarUrl;
      if (config.parents.parent_b.userId === ev.createdBy && config.parents.parent_b.avatarUrl) return config.parents.parent_b.avatarUrl;
      if (ev.createdBy === currentUserId) {
        return config.parents.parent_a.avatarUrl || currentUserAvatarUrl;
      }
    }
    return undefined;
  };
  const deletedDayEvents = events.filter((e) => e.date === selectedDate && Boolean(e.deletedAt));
  const conflictIds = detectDayTimeConflicts(dayEvents);
  const dayActivities = (config.activities || []).filter((a) => a.daysOfWeek.includes(dow));

  const pA = config.parents.parent_a;
  const pB = config.parents.parent_b;

  const handleAddCustomCategory = () => {
    const lbl = newCatLabel.trim();
    if (!lbl) return;
    const item: CustomCalendarCategory = {
      id: `cc_${Date.now()}`,
      label: lbl,
      icon: newCatEmoji,
      color: '#0f766e',
    };
    const next = [...customCategories, item];
    setCustomCategories(next);
    try {
      localStorage.setItem(CUSTOM_CATS_KEY, JSON.stringify(next));
    } catch {}
    setCategory('general');
    setSelectedCustomCat(item);
    setNewCatLabel('');
    setShowNewCatForm(false);
  };

  const handleRemoveCustomCategory = (id: string) => {
    const next = customCategories.filter((c) => c.id !== id);
    setCustomCategories(next);
    if (selectedCustomCat?.id === id) setSelectedCustomCat(null);
    try {
      localStorage.setItem(CUSTOM_CATS_KEY, JSON.stringify(next));
    } catch {}
  };

  const handleStartEditEvent = (ev: CalendarEventItem) => {
    setEditingEvent(ev);
    setTitle(ev.title || '');
    setHasTime(Boolean(ev.time));
    setTime(ev.time || '16:00');
    setReminderMinutes(ev.reminderMinutesBefore === undefined ? 30 : ev.reminderMinutesBefore);
    setKidsXpValue(typeof ev.kidsXpValue === 'number' ? ev.kidsXpValue : '');
    setCategory(ev.category || 'task');
    setPriority(ev.priority || 'normal');
    setSelectedCustomCat(
      ev.customCategoryLabel
        ? { id: `edit_${ev.id}`, label: ev.customCategoryLabel, icon: ev.customCategoryIcon || '✨', color: '#0f766e' }
        : null
    );
    setVisibility(ev.visibility || defaultVisibility);
    if (ev.spaceId) {
      setTargetSpaceId(ev.spaceId);
    } else if (defaultTargetSpaceId) {
      setTargetSpaceId(defaultTargetSpaceId);
    }
    const explicitChildId = Array.isArray(ev.childIds) && ev.childIds.length > 0 ? ev.childIds[0] : 'all';
    const evTitleLower = String(ev.title || '').toLowerCase();
    const matchedChildFromTitle =
      explicitChildId === 'all' && !ev.taggedPersonName
        ? config.children.find((c) => c.name && evTitleLower.includes(c.name.trim().toLowerCase()))
        : undefined;
    const matchedUserPersonFromTitle =
      explicitChildId === 'all' && !ev.taggedPersonName && !matchedChildFromTitle
        ? userPeople.find((p) => p.name && evTitleLower.includes(p.name.trim().toLowerCase()))
        : undefined;
    setChildScope(matchedChildFromTitle ? matchedChildFromTitle.id : explicitChildId);
    setAssignedParentScope(ev.assignedParent || '');
    setTaggedPerson(
      ev.taggedPersonName
        ? { id: ev.taggedPersonId, name: ev.taggedPersonName, avatarUrl: ev.taggedPersonAvatar }
        : matchedUserPersonFromTitle
          ? { id: matchedUserPersonFromTitle.id, name: matchedUserPersonFromTitle.name, avatarUrl: matchedUserPersonFromTitle.avatarUrl }
          : null
    );
    setAttachments(Array.isArray(ev.attachments) ? ev.attachments : []);
    setLocation(ev.location || '');
    setDriverParent(ev.driverParent || '');
    setAssigneeUserId(ev.assigneeUserId || '');
    setAssigneeName(ev.assigneeName || '');
    setAssigneeAvatar(ev.assigneeAvatar || '');
    setHasDueDate(Boolean(ev.dueDate));
    setDueDate(ev.dueDate || selectedDate);
    setDueTime(ev.dueTime || '');
    setNotes(ev.notes || '');
    setRequireConfirmation(Boolean(ev.requireConfirmation));
    // Apple HIG: Always keep "More Options" collapsed by default (active items shown as summary badges on header!)
    setShowAdvancedEditor(false);
    setShowAddForm(true);
  };

  const effectiveDestinationLayerId =
    visibility === 'private'
      ? 'personal'
      : (editingEvent?.spaceId || targetSpaceId || defaultTargetSpaceId || sharedSpaceOptions?.[0]?.id || '');
  const isDestinationKidsLayer =
    (Boolean(editingEvent?.spaceId) &&
      kidsLayersInfo.some((kl) => kl.isOwner && `layer:${kl.id}` === editingEvent?.spaceId)) ||
    (visibility !== 'private' &&
      kidsLayersInfo.some((kl) => kl.isOwner && `layer:${kl.id}` === effectiveDestinationLayerId));
  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveTitle = title.trim() || (attachments.length > 0 ? attachments[0].name : '');
    if (!effectiveTitle) return;
    setSaving(true);
    try {
      const payload = {
        title: effectiveTitle,
        date: selectedDate,
        time: hasTime ? time : '',
        reminderMinutesBefore: hasTime ? reminderMinutes : null,
        ...(isDestinationKidsLayer && typeof kidsXpValue === 'number' && kidsXpValue >= 0 ? { kidsXpValue } : {}),
        category,
        priority,
        ...(selectedCustomCat
          ? {
              customCategoryLabel: selectedCustomCat.label,
              customCategoryIcon: selectedCustomCat.icon,
            }
          : {}),
        visibility: lockToCurrentSpace ? 'shared' : visibility,
        childIds: (visibility === 'private' || childScope === 'all' ? 'all' : [childScope]) as 'all' | string[],
        assignedParent: assignedParentScope || undefined,
        taggedPersonId: taggedPerson?.id || undefined,
        taggedPersonName: taggedPerson?.name || undefined,
        taggedPersonAvatar: taggedPerson?.avatarUrl || undefined,
        assigneeUserId: visibility === 'private' ? undefined : (assigneeUserId || undefined),
        assigneeName: visibility === 'private' ? undefined : (assigneeUserId ? (assigneeName || undefined) : undefined),
        assigneeAvatar: visibility === 'private' ? undefined : (assigneeUserId ? (assigneeAvatar || undefined) : undefined),
        dueDate: hasDueDate && dueDate ? dueDate : undefined,
        dueTime: hasDueDate && dueDate && dueTime ? dueTime : undefined,
        location: location.trim() || undefined,
        driverParent: visibility === 'private' ? undefined : (driverParent || undefined),
        notes: notes.trim() || undefined,
        attachments: attachments.length > 0 ? attachments : undefined,
        ...(visibility === 'shared' && requireConfirmation ? { requireConfirmation: true } : {}),
      };
      if (editingEvent && onUpdateEvent) {
        await onUpdateEvent(editingEvent, payload);
      } else {
        await onAddEvent(
          {
            ...payload,
            time: hasTime ? time : undefined,
            completed: false,
            createdBy: currentUserId,
          },
          visibility === 'shared' ? (targetSpaceId || defaultTargetSpaceId || sharedSpaceOptions?.[0]?.id) : undefined
        );
      }
      setEditingEvent(null);
      clearSavedEventDraft();
      setHasRestoredDraft(false);
      setTitle('');
      setPriority('normal');
      setChildScope('all');
      setAssignedParentScope('');
      setTaggedPerson(null);
      setAssigneeUserId('');
      setAssigneeName('');
      setAssigneeAvatar('');
      setHasDueDate(false);
      setDueDate('');
      setDueTime('');
      setAttachments([]);
      setHasTime(false);
      setLocation('');
      setNotes('');
      setRequireConfirmation(false);
      setShowAddForm(false);
    } finally {
      setSaving(false);
    }
  };

  const handleAddBag = async () => {
    const lbl = newBagItemLabel.trim();
    if (!lbl || !onAddBagItem) return;
    setNewBagItemLabel('');
    await onAddBagItem(lbl);
  };

  const handleNotifyChild = (child: SmartCalendarConfig['children'][number] | null) => {
    if (!resolution) return;
    const msg = buildKidDailyMessage(child, selectedDate, resolution, config, dayEvents);
    const url = buildWhatsAppLink(child?.phone, msg);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const [overridingCustody, setOverridingCustody] = useState(false);
  const [loggingHandoff, setLoggingHandoff] = useState(false);
  const [showDeletedHistory, setShowDeletedHistory] = useState(false);
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [personFilter, setPersonFilter] = useState<string>('all');
  const [quickText, setQuickText] = useState(() => loadSavedQuickDraft());

  // Auto-save quick-add bar draft so accidental day swipes or app closes NEVER lose typed text!
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (quickText.trim()) {
        localStorage.setItem(QUICK_DRAFT_KEY, quickText);
      } else {
        localStorage.removeItem(QUICK_DRAFT_KEY);
      }
    } catch {}
  }, [quickText]);
  const [quickTime, setQuickTime] = useState<string>('');
  const [quickEndTime, setQuickEndTime] = useState<string>('');
  const [quickDueDate, setQuickDueDate] = useState<string>('');
  const [quickDueTime, setQuickDueTime] = useState<string>('');
  const [quickTimeDismissed, setQuickTimeDismissed] = useState(false);
  const [showQuickTimePicker, setShowQuickTimePicker] = useState(false);
  const [quickAttachments, setQuickAttachments] = useState<CalendarEventAttachment[]>([]);
  const [showQuickAttachTray, setShowQuickAttachTray] = useState(false);
  const [quickAssignee, setQuickAssignee] = useState<{ userId: string; name?: string; avatarUrl?: string }>({ userId: '' });
  const [showQuickAssigneeTray, setShowQuickAssigneeTray] = useState(false);
  const [snoozeEventId, setSnoozeEventId] = useState<string | null>(null);
  const [quickSaving, setQuickSaving] = useState(false);

  const addDaysToYMD = (ymd: string, days: number): string => {
    const dt = parseYMD(ymd);
    dt.setDate(dt.getDate() + days);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };
  const [inlineTimeEditEventId, setInlineTimeEditEventId] = useState<string | null>(null);
  const [inlineXpEditEventId, setInlineXpEditEventId] = useState<string | null>(null);
  const [inlineXpDraft, setInlineXpDraft] = useState<string>('');
  const [inlineTimeEditTab, setInlineTimeEditTab] = useState<'time' | 'deadline'>('time');
  const touchStartRef = React.useRef<{ x: number; y: number } | null>(null);

  const parsedQuickTime = React.useMemo(() => extractSmartTimeFromText(quickText), [quickText]);
  const effectiveQuickTime = quickTime || (!quickTimeDismissed ? parsedQuickTime.time || '' : '');

  const distinctAuthors = React.useMemo(() => {
    const map = new Map<string, string>();
    dayEvents.forEach((ev) => {
      if (ev.visibility === 'private') return;
      const name = resolveAuthorName(ev);
      if (name) {
        map.set(ev.createdBy || name, name);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [dayEvents]);

  const resolveEventPersonTag = (ev: CalendarEventItem): { key: string; name: string; avatar?: string } | null => {
    if (Array.isArray(ev.childIds) && ev.childIds.length > 0) {
      const ch = config.children.find((c) => c.id === ev.childIds[0]);
      if (ch) return { key: `child_${ch.id}`, name: ch.name, avatar: resolveChildAvatar(ch, currentUserId) };
    }
    if (ev.taggedPersonName) {
      return {
        key: `person_${ev.taggedPersonId || ev.taggedPersonName}`,
        name: ev.taggedPersonName,
        avatar: ev.taggedPersonAvatar,
      };
    }
    if (ev.assignedParent) {
      const pr = config.parents[ev.assignedParent];
      const pAvatar =
        pr.avatarUrl ||
        (pr.userId && pr.userId === currentUserId ? currentUserAvatarUrl : undefined) ||
        (ev.assignedParent === 'parent_a' && !pr.userId ? currentUserAvatarUrl : undefined);
      const shortName = (pr.name || (ev.assignedParent === 'parent_a' ? 'הורה א׳' : 'הורה ב׳')).split(' ')[0];
      return { key: `parent_${ev.assignedParent}`, name: shortName, avatar: pAvatar };
    }
    return null;
  };

  const distinctTaggedPeople = React.useMemo(() => {
    const map = new Map<string, { key: string; name: string; avatar?: string; count: number }>();
    dayEvents.forEach((ev) => {
      const tag = resolveEventPersonTag(ev);
      if (!tag) return;
      const prev = map.get(tag.key);
      if (prev) prev.count += 1;
      else map.set(tag.key, { ...tag, count: 1 });
    });
    return Array.from(map.values());
  }, [dayEvents, config.children, config.parents, currentUserId, currentUserAvatarUrl]);

  const myAssignedCount = React.useMemo(() => {
    return dayEvents.filter(
      (ev) => !ev.completed && (ev.assigneeUserId === currentUserId || ev.assigneeUserId === 'all')
    ).length;
  }, [dayEvents, currentUserId]);

  const filteredDayEvents = React.useMemo(() => {
    return dayEvents.filter((ev) => {
      if (authorFilter !== 'all' && (ev.createdBy || resolveAuthorName(ev)) !== authorFilter) return false;
      if (assigneeFilter === 'mine' && ev.assigneeUserId !== currentUserId && ev.assigneeUserId !== 'all') return false;
      if (personFilter !== 'all') {
        const tag = resolveEventPersonTag(ev);
        if (!tag || tag.key !== personFilter) return false;
      }
      return true;
    });
  }, [dayEvents, authorFilter, assigneeFilter, personFilter, currentUserId]);

  const [highlightedEventId, setHighlightedEventId] = useState<string | null>(null);
  const eventCardRefs = React.useRef<Record<string, HTMLDivElement | null>>({});

  const handleCyclePriority = async (ev: CalendarEventItem) => {
    if (!onUpdateEvent) return;
    const cur: CalendarEventPriority = ev.priority || 'normal';
    const next: CalendarEventPriority = cur === 'normal' ? 'high' : cur === 'high' ? 'urgent' : 'normal';
    setHighlightedEventId(ev.id);
    await onUpdateEvent(ev, { priority: next });
    window.setTimeout(() => {
      eventCardRefs.current[ev.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    window.setTimeout(() => {
      setHighlightedEventId((prev) => (prev === ev.id ? null : prev));
    }, 2400);
  };

  const [movingEventId, setMovingEventId] = useState<string | null>(null);
  const [moveTargetDate, setMoveTargetDate] = useState<string>('');
  const [moveTargetLayerId, setMoveTargetLayerId] = useState<string>('');
  const [movingBusy, setMovingBusy] = useState(false);

  const resolveEventLayerId = (ev: CalendarEventItem): string => {
    if (ev.visibility === 'private') return 'personal';
    return ev.spaceId || defaultTargetSpaceId || '';
  };

  const shiftYMD = (baseYmd: string, deltaDays: number): string => {
    const dt = parseYMD(baseYmd || selectedDate);
    dt.setDate(dt.getDate() + deltaDays);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const handleOpenMovePanel = (ev: CalendarEventItem) => {
    if (!onUpdateEvent && !onMoveEvent) return;
    if (movingEventId === ev.id) {
      setMovingEventId(null);
      return;
    }
    setMovingEventId(ev.id);
    setMoveTargetDate(ev.date || selectedDate);
    setMoveTargetLayerId(resolveEventLayerId(ev));
  };

  const handleConfirmMoveEvent = async (
    ev: CalendarEventItem,
    nextDateYMD: string,
    nextLayerId?: string
  ) => {
    const curLayerId = resolveEventLayerId(ev);
    const resolvedLayer = nextLayerId ?? moveTargetLayerId ?? curLayerId;
    const dateChanged = Boolean(nextDateYMD && nextDateYMD !== ev.date);
    const layerChanged = Boolean(resolvedLayer && resolvedLayer !== curLayerId);

    if (!dateChanged && !layerChanged) {
      setMovingEventId(null);
      return;
    }
    setMovingBusy(true);
    try {
      if (onMoveEvent) {
        await onMoveEvent(ev, nextDateYMD || ev.date, resolvedLayer);
      } else if (onUpdateEvent && dateChanged) {
        await onUpdateEvent(ev, { date: nextDateYMD });
      }
      setMovingEventId(null);
    } finally {
      setMovingBusy(false);
    }
  };

  const handleQuickAddSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const txt = quickText.trim();
    if ((!txt && quickAttachments.length === 0) || quickSaving) return;
    const usedAutoTime = !quickTime && !quickTimeDismissed && Boolean(parsedQuickTime.time);
    const finalTitle = txt
      ? (usedAutoTime ? (parsedQuickTime.cleanedText || txt) : txt)
      : (quickAttachments[0]?.name || 'קובץ מצורף');
    const finalTime = effectiveQuickTime || undefined;
    setQuickSaving(true);
    try {
      await onAddEvent(
        {
          title: finalTitle,
          date: selectedDate,
          ...(finalTime ? { time: finalTime } : {}),
          ...(finalTime && quickEndTime ? { endTime: quickEndTime } : {}),
          ...(quickDueDate ? { dueDate: quickDueDate } : {}),
          ...(quickDueDate && quickDueTime ? { dueTime: quickDueTime } : {}),
          ...(quickAttachments.length > 0 ? { attachments: quickAttachments } : {}),
          ...(visibility !== 'private' && quickAssignee.userId
            ? {
                assigneeUserId: quickAssignee.userId,
                assigneeName: quickAssignee.name || undefined,
                assigneeAvatar: quickAssignee.avatarUrl || undefined,
              }
            : {}),
          category: 'task',
          priority: 'normal',
          visibility,
          childIds: 'all',
          completed: false,
          createdBy: currentUserId,
        },
        visibility === 'shared' ? (targetSpaceId || defaultTargetSpaceId || sharedSpaceOptions?.[0]?.id) : undefined
      );
      setQuickText('');
      setQuickTime('');
      setQuickEndTime('');
      setQuickDueDate('');
      setQuickDueTime('');
      setQuickTimeDismissed(false);
      setShowQuickTimePicker(false);
      setQuickAttachments([]);
      setShowQuickAttachTray(false);
      setQuickAssignee({ userId: '' });
      setShowQuickAssigneeTray(false);
    } finally {
      setQuickSaving(false);
    }
  };
  const israeliHoliday = getIsraeliHoliday(selectedDate);

  const cubeColor = !resolution
    ? '#4f46e5'
    : resolution.overallParent === 'parent_a'
      ? pA.color
      : resolution.overallParent === 'parent_b'
        ? pB.color
        : '#7c3aed';

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!onNavigateDay || showAddForm || e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!onNavigateDay || showAddForm || quickText.trim().length > 0 || !touchStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      // RTL natural swipe: swipe right -> next day (+1), swipe left -> previous day (-1)
      onNavigateDay(dx > 0 ? 1 : -1);
    }
  };

  const handleQuickLogHandoff = async (kind: 'pickup' | 'dropoff') => {
    setLoggingHandoff(true);
    try {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const label = kind === 'pickup' ? `🚗 נאסף (${hh}:${mm})` : `🏠 הוחזר (${hh}:${mm})`;
      await onAddEvent(
        {
          title: label,
          date: selectedDate,
          time: `${hh}:${mm}`,
          category: 'note',
          visibility: 'shared',
          childIds: 'all',
          completed: true,
          createdBy: currentUserId,
        },
        defaultTargetSpaceId || sharedSpaceOptions?.[0]?.id
      );
    } finally {
      setLoggingHandoff(false);
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      style={
        fullScreen
          ? {
              background: '#f8fafc',
              padding: '0.85rem 0.9rem 0',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              flex: 1,
              minHeight: '100%',
            }
          : {
              background: '#ffffff',
              borderRadius: '18px',
              border: `1.5px solid ${cubeColor}33`,
              padding: '0.85rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.68rem',
              boxShadow: '0 4px 16px rgba(15, 23, 42, 0.05)',
            }
      }
    >
      {/* CLEAN COMPACT DATE HEADER (No duplicate date cube, zero clutter!) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
            {onNavigateDay && (
              <button
                type="button"
                onClick={() => onNavigateDay(-1)}
                title="יום קודם"
                aria-label="יום קודם"
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  color: '#334155',
                  fontWeight: 900,
                  fontSize: '0.72rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                ▶
              </button>
            )}
            <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap' }}>
              יום {dayName}, {dayNum} ב{monthName}
            </div>
            {onNavigateDay && (
              <button
                type="button"
                onClick={() => onNavigateDay(1)}
                title="יום הבא"
                aria-label="יום הבא"
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  color: '#334155',
                  fontWeight: 900,
                  fontSize: '0.72rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                ◀
              </button>
            )}
          </div>

          {!readOnlyLayerNotice && !(initialShowAddForm && showAddForm) && (
            <button
              type="button"
              onClick={() => {
                setEditingEvent(null);
                const savedDraft = loadSavedEventDraft();
                if (savedDraft) {
                  setTitle(savedDraft.title || '');
                  setNotes(savedDraft.notes || '');
                  setLocation(savedDraft.location || '');
                  setHasTime(Boolean(savedDraft.hasTime));
                  if (savedDraft.time) setTime(savedDraft.time);
                  if (savedDraft.category) setCategory(savedDraft.category);
                  if (savedDraft.priority) setPriority(savedDraft.priority);
                  setHasRestoredDraft(true);
                } else {
                  setTitle('');
                  setHasRestoredDraft(false);
                }
                setKidsXpValue('');
                setShowAdvancedEditor(false);
                setShowAddForm(true);
              }}
              style={{
                padding: '0.38rem 0.72rem',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontSize: '0.75rem',
                fontWeight: 800,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              ➕ הוסף
            </button>
          )}
        </div>

        {readOnlyLayerNotice && dayEvents.length > 0 && (
          <div
            style={{
              background: '#f0f9ff',
              border: '1px solid #bae6fd',
              borderRadius: '12px',
              padding: '0.55rem 0.75rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              flexWrap: 'wrap',
              fontSize: '0.75rem',
              color: '#0369a1',
              fontWeight: 700,
            }}
          >
            <span>🔒 {readOnlyLayerNotice}</span>
            {onSwitchToPersonalLayer && (
              <button
                type="button"
                onClick={onSwitchToPersonalLayer}
                style={{
                  padding: '0.3rem 0.6rem',
                  borderRadius: '8px',
                  border: '1px solid #7dd3fc',
                  background: '#ffffff',
                  color: '#0369a1',
                  fontWeight: 800,
                  fontSize: '0.72rem',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                עבור לשכבת אישי
              </button>
            )}
          </div>
        )}

        {/* Context Row: Holiday Badge + Active Target Layer Indicator when adding + Collapsible Custody Pill (ONLY in Parenting mode & NOT while adding!) */}
        {(israeliHoliday || showAddForm || (config.mode === 'parenting' && resolution)) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.38rem', flexWrap: 'wrap' }}>
            {/* Interactive Monthly Alimony Card (automatically shown on the due day of every month, e.g. 10th!) */}
          {!showAddForm &&
            config.mode === 'parenting' &&
            config.alimony?.enabled &&
            onUpdateAlimonyRecord &&
            parseYMD(selectedDate).getDate() === (config.alimony.dueDayOfMonth || 10) && (
              <div style={{ marginTop: '0.55rem', width: '100%' }}>
                <AlimonyCalendarActionCard
                  spaceId={spaceId}
                  dateYmd={selectedDate}
                  config={config}
                  currentUserId={currentUserId}
                  currentUserName={currentUserName}
                  onUpdateAlimonyRecord={onUpdateAlimonyRecord}
                />
              </div>
            )}

            {israeliHoliday && (
              <span style={{ fontSize: '0.72rem', fontWeight: 900, background: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', padding: '2px 8px', borderRadius: '999px' }}>
                {israeliHoliday.icon} {israeliHoliday.name}
              </span>
            )}

            {!showAddForm && config.mode === 'parenting' && resolution && (
              <button
                type="button"
                onClick={() => setShowCustodyTools((prev) => !prev)}
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 900,
                  background: `${cubeColor}16`,
                  color: cubeColor,
                  border: `1px solid ${cubeColor}44`,
                  padding: '3px 10px',
                  borderRadius: '999px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                }}
              >
                <span>
                  {resolution.overallParent === 'split'
                    ? '⚖️ מפוצל'
                    : `🏠 אצל ${config.parents[resolution.overallParent].name}`}
                  {resolution.source === 'swap' ? ' • 🔄 החלפה' : ''}
                </span>
                <span style={{ fontSize: '0.66rem', opacity: 0.85 }}>
                  • כלי משמורת {showCustodyTools ? '▲' : '▼'}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Collapsible Custody Actions Panel (ONLY in Parenting mode, NEVER cluttering Add Form or other layers!) */}
        {!showAddForm && config.mode === 'parenting' && resolution && showCustodyTools && (
          <div
            style={{
              display: 'flex',
              gap: '0.38rem',
              flexWrap: 'wrap',
              padding: '0.5rem',
              borderRadius: '12px',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
            }}
          >
            <button
              type="button"
              onClick={() =>
                onOpenSwapModal(
                  resolution.overallParent === 'parent_b' ? 'parent_b' : 'parent_a'
                )
              }
              style={{
                padding: '0.38rem 0.65rem',
                borderRadius: '10px',
                border: `1px solid ${cubeColor}44`,
                background: `${cubeColor}12`,
                color: cubeColor,
                fontSize: '0.73rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              🔄 {config.isSoloMode ? 'החלף יום' : 'בקש החלפה'}
            </button>
            {onQuickCustodyOverride && resolution.overallParent !== 'split' && (
              <button
                type="button"
                disabled={overridingCustody}
                onClick={async () => {
                  const nextParent: ParentRole = resolution.overallParent === 'parent_a' ? 'parent_b' : 'parent_a';
                  setOverridingCustody(true);
                  try {
                    await onQuickCustodyOverride(selectedDate, nextParent);
                  } finally {
                    setOverridingCustody(false);
                  }
                }}
                style={{
                  padding: '0.38rem 0.62rem',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#334155',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: overridingCustody ? 'wait' : 'pointer',
                }}
              >
                🏠 העבר ל{config.parents[resolution.overallParent === 'parent_a' ? 'parent_b' : 'parent_a'].name}
              </button>
            )}
            <button
              type="button"
              disabled={loggingHandoff}
              onClick={() => handleQuickLogHandoff('pickup')}
              style={{
                padding: '0.38rem 0.62rem',
                borderRadius: '10px',
                border: '1px solid #a7f3d0',
                background: '#ecfdf5',
                color: '#047857',
                fontSize: '0.72rem',
                fontWeight: 800,
                cursor: loggingHandoff ? 'wait' : 'pointer',
              }}
            >
              🚗 תעד איסוף
            </button>
          </div>
        )}
      </div>

      {/* Golden Trophy Deadline Card when tapping a 🏆 Reward Deadline Day! */}
      {kidsLayersInfo
        .filter((kl) => kl.deadline === selectedDate)
        .map((kl) => (
          <div
            key={`deadline_${kl.id}`}
            style={{
              background: 'linear-gradient(135deg, #fefce8 0%, #fef08a 100%)',
              border: '1.5px solid #eab308',
              borderRadius: '16px',
              padding: '0.85rem 0.95rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.42rem',
              boxShadow: '0 4px 14px rgba(202, 138, 4, 0.16)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <span style={{ fontWeight: 900, fontSize: '0.94rem', color: '#713f12' }}>
                🏆 יום היעד לפרס! • {kl.title}
              </span>
              <span
                style={{
                  background: '#ca8a04',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.72rem',
                  padding: '2px 9px',
                  borderRadius: '999px',
                  whiteSpace: 'nowrap',
                }}
              >
                יעד: {kl.goalXp} ⭐
              </span>
            </div>
            <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#854d0e' }}>
              🎁 הפרס המוסכם: {kl.rewardTitle}
            </div>
            {kl.progressEntries.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', marginTop: '0.15rem' }}>
                {kl.progressEntries.map((pe, idx) => {
                  const pct = Math.min(100, Math.round((pe.xp / Math.max(1, kl.goalXp)) * 100));
                  return (
                    <div
                      key={idx}
                      style={{
                        background: 'rgba(255,255,255,0.75)',
                        borderRadius: '10px',
                        padding: '0.4rem 0.6rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.22rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', fontWeight: 800, color: '#713f12' }}>
                        <span>👤 {pe.name}</span>
                        <span>⭐ {pe.xp} / {kl.goalXp} ({pct}%) • 🔥 {pe.streakDays} ימים</span>
                      </div>
                      <div style={{ height: '6px', borderRadius: '999px', background: '#fde68a', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: pct >= 100 ? '#16a34a' : '#ca8a04', borderRadius: '999px' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ fontSize: '0.75rem', color: '#854d0e' }}>
                סמנו משימות ושיעורים כבוצעו כדי לצבור נקודות עד יום היעד!
              </div>
            )}
          </div>
        ))}

      {/* DEDICATED APPLE MODAL SHEET FOR ADD / EDIT (Zero Scroll-Jump! Renders ABOVE floating Dana bubble!) */}
      {showAddForm && typeof document !== 'undefined' && createPortal(
        <div
          dir="rtl"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) handleCloseEditor();
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000010,
            background: 'rgba(15, 23, 42, 0.48)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
        <form
          onSubmit={handleSaveEvent}
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: '560px',
            height: '92dvh',
            maxHeight: '92dvh',
            background: '#F2F2F7',
            borderTopLeftRadius: '24px',
            borderTopRightRadius: '24px',
            boxShadow: '0 -12px 44px rgba(15, 23, 42, 0.28)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* iOS Grabber Handle */}
          <div style={{ background: '#ffffff', display: 'flex', justifyContent: 'center', paddingTop: '8px' }}>
            <div style={{ width: '36px', height: '4px', borderRadius: '999px', background: '#D1D1D6' }} />
          </div>

          {/* STICKY APPLE NAVIGATION HEADER — Save & Cancel ALWAYS 1 tap away without scrolling! */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.55rem 1rem 0.78rem',
              background: '#ffffff',
              borderBottom: '0.5px solid #E5E5EA',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              disabled={saving}
              onClick={handleCloseEditor}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#64748b',
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: 'pointer',
                padding: '0.25rem 0.35rem',
              }}
            >
              ביטול
            </button>
            <div style={{ textAlign: 'center', minWidth: 0, flex: 1, padding: '0 0.4rem' }}>
              <div style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0f172a' }}>
                {editingEvent ? '✏️ עריכת משימה' : '✨ אירוע / משימה חדשה'}
              </div>
              {(() => {
                const activeTarget =
                  visibility === 'private'
                    ? { icon: '🔒', title: 'היומן האישי שלי', color: '#7c3aed' }
                    : (() => {
                        const opt = (sharedSpaceOptions || []).find((o) => o.id === targetSpaceId);
                        const lm = layerMetaMap[targetSpaceId];
                        return {
                          icon: opt?.icon || lm?.icon || '📅',
                          title: opt?.title || lm?.title || 'יומן משותף',
                          color: lm?.color || '#2563eb',
                        };
                      })();
                return (
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: activeTarget.color }}>
                    {activeTarget.icon} {activeTarget.title} • {dayNum} ב{monthName}
                  </div>
                );
              })()}
            </div>
            <button
              type="submit"
              disabled={saving || (!title.trim() && attachments.length === 0)}
              style={{
                border: 'none',
                background:
                  !title.trim() && attachments.length === 0
                    ? '#e2e8f0'
                    : visibility === 'private'
                      ? '#7c3aed'
                      : '#2563eb',
                color: !title.trim() && attachments.length === 0 ? '#94a3b8' : '#ffffff',
                fontSize: '0.84rem',
                fontWeight: 900,
                padding: '0.4rem 0.9rem',
                borderRadius: '999px',
                cursor: saving ? 'wait' : 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {saving ? 'שומר...' : 'שמור'}
            </button>
          </div>

          {/* SCROLLABLE APPLE SHEET BODY */}
          <div
            style={{
              padding: '0.85rem 1rem max(1.2rem, env(safe-area-inset-bottom))',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
            }}
          >
          {/* Auto-Restored Draft Banner (never lose typed text on accidental swipe/close!) */}
          {!editingEvent && hasRestoredDraft && (title.trim() || notes.trim() || location.trim()) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                padding: '0.45rem 0.7rem',
                borderRadius: '11px',
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                fontSize: '0.75rem',
                fontWeight: 800,
                color: '#1d4ed8',
              }}
            >
              <span>📝 שוחזרה טיוטה שלא נשמרה</span>
              <button
                type="button"
                onClick={() => {
                  clearSavedEventDraft();
                  setTitle('');
                  setNotes('');
                  setLocation('');
                  setHasTime(false);
                  setHasRestoredDraft(false);
                }}
                style={{
                  border: 'none',
                  background: '#ffffff',
                  color: '#dc2626',
                  borderRadius: '8px',
                  padding: '2px 8px',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                🗑️ נקה טיוטה
              </button>
            </div>
          )}

          {/* 1. HERO TEXTAREA FIRST — Spacious 3-line input so even a 12-year-old writes effortlessly! */}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-start', gap: '0.4rem' }}>
            <textarea
              required
              rows={3}
              autoFocus={initialShowAddForm}
              placeholder="כתוב כאן משימה, אירוע, תזכורת או הודעה..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{
                flex: 1,
                minWidth: 0,
                padding: '0.65rem 0.78rem',
                borderRadius: '12px',
                border: isListening && activeVoiceField === 'title' ? '2px solid #ef4444' : '1.5px solid #cbd5e1',
                fontSize: '0.94rem',
                lineHeight: 1.45,
                resize: 'vertical',
                fontFamily: 'inherit',
                background: '#f8fafc',
                color: '#0f172a',
                boxSizing: 'border-box',
              }}
            />
            {isVoiceSupported && (
              <button
                type="button"
                onClick={() => handleToggleVoiceForField('title')}
                title={isListening && activeVoiceField === 'title' ? 'עצור הכתבה קולית' : 'הכתבה קולית חיה'}
                aria-label="הכתבה קולית"
                style={{
                  border: 'none',
                  borderRadius: '12px',
                  width: '42px',
                  height: '42px',
                  flexShrink: 0,
                  cursor: 'pointer',
                  fontSize: '1.15rem',
                  background: isListening && activeVoiceField === 'title' ? '#ef4444' : '#eef2ff',
                  color: isListening && activeVoiceField === 'title' ? '#ffffff' : '#4338ca',
                  boxShadow: isListening && activeVoiceField === 'title' ? '0 0 0 4px rgba(239,68,68,0.22)' : 'none',
                }}
              >
                {isListening && activeVoiceField === 'title' ? '⏹️' : '🎙️'}
              </button>
            )}
          </div>

          {/* 2. ONE COMPACT CONTROLS ROW: Unified Calendar Layer Picker (hidden when locked to Co-Parenting space) + Time + Optional Category/Location Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            {!editingEvent && !lockToCurrentSpace && (
              <select
                aria-label="בחר יומן לשמירה"
                value={visibility === 'private' ? '__personal__' : (targetSpaceId || sharedSpaceOptions?.[0]?.id || '__personal__')}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__personal__') {
                    setVisibility('private');
                  } else {
                    setVisibility('shared');
                    setTargetSpaceId(val);
                  }
                }}
                style={{
                  flex: 1,
                  minWidth: '140px',
                  padding: '0.46rem 0.6rem',
                  borderRadius: '10px',
                  border: visibility === 'private' ? '1.5px solid #c084fc' : '1.5px solid #93c5fd',
                  background: visibility === 'private' ? '#f3e8ff' : '#eff6ff',
                  color: visibility === 'private' ? '#6d28d9' : '#1e3a8a',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                }}
              >
                <option value="__personal__">🔒 היומן האישי שלי</option>
                {(sharedSpaceOptions || []).map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.icon ? `${sp.icon} ` : '📅 '}{sp.title}
                  </option>
                ))}
              </select>
            )}

            {!hasTime ? (
              <button
                type="button"
                onClick={() => setHasTime(true)}
                style={{
                  padding: '0.46rem 0.62rem',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#334155',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                🕒 שעה
              </button>
            ) : (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', background: '#f8fafc', padding: '0.22rem 0.42rem', borderRadius: '10px', border: '1px solid #c7d2fe', flexWrap: 'wrap' }}>
                <HebrewTimeSelect value={time} onChange={setTime} compact />
                <select
                  aria-label="תזכורת לפני האירוע"
                  value={reminderMinutes === null ? 'none' : String(reminderMinutes)}
                  onChange={(e) => setReminderMinutes(e.target.value === 'none' ? null : Number(e.target.value))}
                  style={{
                    border: '1px solid #c7d2fe',
                    background: reminderMinutes !== null ? '#eef2ff' : '#ffffff',
                    color: reminderMinutes !== null ? '#3730a3' : '#64748b',
                    borderRadius: '8px',
                    padding: '0.22rem 0.35rem',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  <option value="0">🔔 בזמן האירוע</option>
                  <option value="15">🔔 15 דק׳ לפני</option>
                  <option value="30">🔔 30 דק׳ לפני</option>
                  <option value="60">🔔 שעה לפני</option>
                  <option value="1440">🔔 יום לפני</option>
                  <option value="none">🔕 ללא תזכורת</option>
                </select>
                <button
                  type="button"
                  onClick={() => setHasTime(false)}
                  style={{ border: 'none', background: '#fee2e2', color: '#dc2626', width: '22px', height: '22px', borderRadius: '50%', fontSize: '0.68rem', cursor: 'pointer' }}
                  title="הסר שעה"
                >
                  ✕
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowMoreOptions((v) => !v)}
              style={{
                padding: '0.46rem 0.62rem',
                borderRadius: '10px',
                border: showMoreOptions ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                background: showMoreOptions ? '#eef2ff' : '#f8fafc',
                color: showMoreOptions ? '#3730a3' : '#475569',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {showMoreOptions ? '▲ פחות' : '🏷️ קטגוריה / מיקום'}
            </button>
          </div>

          {/* 2B. APPLE iOS SEGMENTED CONTROL FOR KIDS REWARD XP (Shown ONLY to Parent/Owner!) */}
          {isDestinationKidsLayer && (
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                padding: '0.7rem 0.78rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 800, color: kidsXpValue === 0 ? '#64748b' : '#1e1b4b' }}>
                  {kidsXpValue === 0
                    ? 'נקודות לפרס • לא נכלל'
                    : `נקודות לפרס • +${typeof kidsXpValue === 'number' ? kidsXpValue : computeEventKidsXp({ title })} ⭐`}
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1000}
                  value={kidsXpValue === '' || kidsXpValue === 0 ? '' : kidsXpValue}
                  onChange={(e) => setKidsXpValue(e.target.value ? Math.max(1, Number(e.target.value)) : '')}
                  placeholder="אחר..."
                  style={{
                    width: '62px',
                    padding: '0.2rem 0.35rem',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#F2F2F7',
                    fontSize: '0.73rem',
                    fontWeight: 800,
                    textAlign: 'center',
                    color: '#1e1b4b',
                  }}
                />
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, 1fr)',
                  gap: '2px',
                  background: '#E5E5EA',
                  padding: '2.5px',
                  borderRadius: '10px',
                }}
              >
                {[
                  { val: 0, label: 'ללא' },
                  { val: 10, label: '+10' },
                  { val: 20, label: '+20' },
                  { val: 30, label: '+30' },
                  { val: 50, label: '+50' },
                ].map((opt) => {
                  const effectiveSelected =
                    kidsXpValue === opt.val ||
                    (kidsXpValue === '' && opt.val === computeEventKidsXp({ title }));
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setKidsXpValue(opt.val)}
                      style={{
                        padding: '0.36rem 0.2rem',
                        borderRadius: '8px',
                        border: 'none',
                        background: effectiveSelected ? '#ffffff' : 'transparent',
                        color: effectiveSelected ? (opt.val === 0 ? '#64748b' : '#007AFF') : '#3c3c43',
                        fontWeight: effectiveSelected ? 900 : 700,
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        boxShadow: effectiveSelected ? '0 1px 3px rgba(0, 0, 0, 0.14)' : 'none',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. OPTIONAL EXPANDABLE DETAILS (Hidden by default so form stays calm & clutter-free!) */}
          {showMoreOptions && (
            <div
              style={{
                padding: '0.62rem',
                borderRadius: '12px',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              {/* Categories */}
              <div style={{ display: 'flex', gap: '0.32rem', flexWrap: 'wrap' }}>
                {(['task', 'meeting', 'note', 'doctor', 'school', 'activity'] as CalendarEventCategory[]).map((cat) => {
                  const m = EVENT_CAT_META[cat];
                  const active = !selectedCustomCat && category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCategory(cat);
                        setSelectedCustomCat(null);
                      }}
                      style={{
                        padding: '0.26rem 0.52rem',
                        borderRadius: '999px',
                        border: active ? `2px solid ${m.color}` : '1px solid #cbd5e1',
                        background: active ? `${m.color}18` : '#ffffff',
                        color: active ? m.color : '#475569',
                        fontSize: '0.71rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {m.icon} {m.label}
                    </button>
                  );
                })}

                {customCategories.map((cc) => {
                  const active = selectedCustomCat?.id === cc.id;
                  return (
                    <span key={cc.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setCategory('general');
                          setSelectedCustomCat(cc);
                        }}
                        style={{
                          padding: '0.26rem 0.52rem',
                          borderRadius: '999px',
                          border: active ? `2px solid ${cc.color}` : '1px solid #cbd5e1',
                          background: active ? `${cc.color}18` : '#ffffff',
                          color: active ? cc.color : '#334155',
                          fontSize: '0.71rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {cc.icon} {cc.label}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomCategory(cc.id)}
                        style={{ border: 'none', background: 'none', color: '#94a3b8', fontSize: '0.68rem', cursor: 'pointer', padding: '0 2px' }}
                        title="הסר קטגוריה"
                      >
                        ✕
                      </button>
                    </span>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setShowNewCatForm((v) => !v)}
                  style={{
                    padding: '0.26rem 0.55rem',
                    borderRadius: '999px',
                    border: '1.5px dashed #6366f1',
                    background: '#eef2ff',
                    color: '#4338ca',
                    fontSize: '0.71rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  ➕ קטגוריה חדשה
                </button>
              </div>

              {/* Inline Custom Category Creator */}
              {showNewCatForm && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', background: '#ffffff', padding: '0.5rem', borderRadius: '10px', border: '1px solid #c7d2fe' }}>
                  <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                    {CUSTOM_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setNewCatEmoji(em)}
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '8px',
                          border: newCatEmoji === em ? '2px solid #4f46e5' : '1px solid #e2e8f0',
                          background: newCatEmoji === em ? '#eef2ff' : '#f8fafc',
                          cursor: 'pointer',
                          fontSize: '0.9rem',
                        }}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <input
                      type="text"
                      placeholder="שם הקטגוריה (למשל: קבלן, מוסך, אימון)..."
                      value={newCatLabel}
                      onChange={(e) => setNewCatLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomCategory();
                        }
                      }}
                      style={{ flex: 1, padding: '0.42rem 0.55rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomCategory}
                      style={{ padding: '0.42rem 0.7rem', borderRadius: '8px', border: 'none', background: '#4f46e5', color: '#fff', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer' }}
                    >
                      הוסף
                    </button>
                  </div>
                </div>
              )}

              {/* Location / Address with 1-Tap GPS & Waze Navigation */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.3rem' }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569' }}>
                    📍 מיקום / כתובת (לניווט ב-Waze)
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.28rem' }}>
                    <button
                      type="button"
                      disabled={locatingGps}
                      onClick={() => {
                        if (typeof navigator === 'undefined' || !navigator.geolocation) return;
                        setLocatingGps(true);
                        navigator.geolocation.getCurrentPosition(
                          async (pos) => {
                            const { latitude, longitude } = pos.coords;
                            try {
                              const r = await fetch(
                                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=he`
                              );
                              const data = await r.json();
                              const addr = data?.address || {};
                              const parts = [
                                addr.road ? `${addr.road}${addr.house_number ? ` ${addr.house_number}` : ''}` : '',
                                addr.city || addr.town || addr.village || '',
                              ].filter(Boolean);
                              setLocation(parts.join(', ') || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
                            } catch {
                              setLocation(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
                            } finally {
                              setLocatingGps(false);
                            }
                          },
                          () => setLocatingGps(false),
                          { enableHighAccuracy: true, timeout: 8000 }
                        );
                      }}
                      style={{
                        border: '1px solid #bae6fd',
                        background: '#e0f2fe',
                        color: '#0369a1',
                        borderRadius: '999px',
                        padding: '2px 8px',
                        fontSize: '0.66rem',
                        fontWeight: 800,
                        cursor: locatingGps ? 'wait' : 'pointer',
                      }}
                    >
                      {locatingGps ? 'מאתר...' : '🎯 המיקום שלי'}
                    </button>
                    {location.trim() && (
                      <a
                        href={`https://waze.com/ul?q=${encodeURIComponent(location.trim())}&navigate=yes`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          border: '1px solid #c7d2fe',
                          background: '#eef2ff',
                          color: '#3730a3',
                          borderRadius: '999px',
                          padding: '2px 8px',
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          textDecoration: 'none',
                        }}
                      >
                        🧭 בדוק ב-Waze
                      </a>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <input
                    type="text"
                    placeholder="הקלד כתובת או שם מקום (למשל: מתנ״ס חדרה)"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    style={{ flex: 1, minWidth: 0, padding: '0.46rem 0.6rem', borderRadius: '10px', border: isListening && activeVoiceField === 'location' ? '2px solid #ef4444' : '1px solid #cbd5e1', fontSize: '0.8rem', background: '#ffffff' }}
                  />
                  {isVoiceSupported && (
                    <button
                      type="button"
                      onClick={() => handleToggleVoiceForField('location')}
                      title={isListening && activeVoiceField === 'location' ? 'עצור הכתבה קולית' : 'הכתבה קולית למיקום'}
                      aria-label="הכתבה קולית למיקום"
                      style={{
                        border: 'none',
                        borderRadius: '10px',
                        width: '34px',
                        height: '34px',
                        flexShrink: 0,
                        cursor: 'pointer',
                        fontSize: '0.92rem',
                        background: isListening && activeVoiceField === 'location' ? '#ef4444' : '#e2e8f0',
                        color: isListening && activeVoiceField === 'location' ? '#ffffff' : '#475569',
                      }}
                    >
                      {isListening && activeVoiceField === 'location' ? '⏹️' : '🎙️'}
                    </button>
                  )}
                </div>
              </div>

              {visibility === 'shared' && config.mode === 'parenting' && (
                <select
                  value={driverParent}
                  onChange={(e) => setDriverParent(e.target.value as any)}
                  style={{ width: '100%', padding: '0.45rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.78rem' }}
                >
                  <option value="">🚗 מי מסיע / מלווה?</option>
                  <option value="parent_a">{pA.name}</option>
                  <option value="parent_b">{pB.name}</option>
                  <option value="both">שני ההורים</option>
                </select>
              )}
            </div>
          )}

          {/* 3.1 ESSENTIAL 1-TAP FILE / PHOTO / EXAM MATERIAL ATTACHMENT (Always visible — NEVER hidden inside accordion!) */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              padding: '0.65rem 0.8rem',
              boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
            }}
          >
            <CalendarEventAttachmentsComposer
              spaceId={targetSpaceId || defaultTargetSpaceId || 'calendar'}
              attachments={attachments}
              onChange={setAttachments}
              vaultDocuments={vaultDocuments}
            />
          </div>

          {/* 3.5 APPLE PROGRESSIVE DISCLOSURE: All secondary options cleanly collapsed by default (zero cognitive overload!) */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              overflow: 'hidden',
              boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
              marginBottom: '0.35rem',
            }}
          >
            <button
              type="button"
              onClick={() => setShowAdvancedEditor((v) => !v)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.45rem',
                width: '100%',
                padding: '0.72rem 0.85rem',
                border: 'none',
                background: 'transparent',
                color: '#1c1c1e',
                fontSize: '0.8rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <span>עוד אפשרויות (שיוך, אחראי, תאריך יעד, עדיפות)</span>
                {priority !== 'normal' && (
                  <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '1px 7px', borderRadius: '999px', background: PRIORITY_META[priority].bg, color: PRIORITY_META[priority].color }}>
                    {PRIORITY_META[priority].icon} {PRIORITY_META[priority].label}
                  </span>
                )}
                {hasDueDate && (
                  <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '1px 7px', borderRadius: '999px', background: '#fef3c7', color: '#b45309' }}>
                    ⏳ יעד
                  </span>
                )}
                {requireConfirmation && (
                  <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '1px 7px', borderRadius: '999px', background: '#dbeafe', color: '#1d4ed8' }}>
                    אישור קבלה
                  </span>
                )}
              </div>
              <span style={{ fontSize: '0.72rem', color: '#8e8e93' }}>{showAdvancedEditor ? '▲' : '▼'}</span>
            </button>

          {showAdvancedEditor && (
            <div
              style={{
                borderTop: '0.5px solid #E5E5EA',
                padding: '0.75rem 0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              {/* UNIVERSAL VISUAL AVATAR PICKER ("למי שייך האירוע?") */}
              <CalendarPersonPicker
                config={config}
                currentUserId={currentUserId}
                currentUserAvatarUrl={currentUserAvatarUrl}
                userPeople={userPeople}
                value={
                  assignedParentScope
                    ? { kind: 'parent', id: assignedParentScope }
                    : childScope !== 'all'
                      ? { kind: 'child', id: childScope }
                      : taggedPerson?.name
                        ? { kind: 'person', id: taggedPerson.id, name: taggedPerson.name, avatarUrl: taggedPerson.avatarUrl }
                        : { kind: 'general' }
                }
                onChange={(next: SelectedPersonValue) => {
                  if (next.kind === 'child' && next.id) {
                    setChildScope(next.id);
                    setAssignedParentScope('');
                    setTaggedPerson({ id: next.id, name: next.name, avatarUrl: next.avatarUrl });
                  } else if (next.kind === 'parent' && (next.id === 'parent_a' || next.id === 'parent_b')) {
                    setAssignedParentScope(next.id);
                    setChildScope('all');
                    setTaggedPerson(null);
                  } else if (next.kind === 'person' && next.name) {
                    setChildScope('all');
                    setAssignedParentScope('');
                    setTaggedPerson({ id: next.id, name: next.name, avatarUrl: next.avatarUrl });
                  } else {
                    setChildScope('all');
                    setAssignedParentScope('');
                    setTaggedPerson(null);
                  }
                }}
                onCreatePerson={onCreateUserPerson}
              />

              {/* SHARED CALENDAR TASK ASSIGNEE ("אחראי לביצוע") */}
              {enableTaskAssignee && sharedMembers.length > 0 && visibility !== 'private' && (
                <CalendarTaskAssigneePicker
                  members={sharedMembers}
                  currentUserId={currentUserId}
                  selectedUserId={assigneeUserId}
                  onChange={(next) => {
                    setAssigneeUserId(next.userId);
                    setAssigneeName(next.name || '');
                    setAssigneeAvatar(next.avatarUrl || '');
                  }}
                />
              )}

              {/* OPTIONAL DEADLINE ("עד מתי לסיים?") */}
              <div
                style={{
                  background: '#f8fafc',
                  borderRadius: '14px',
                  padding: '0.5rem 0.72rem',
                  border: hasDueDate ? '1.5px solid #f59e0b' : '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.76rem', fontWeight: 900, color: '#0f172a' }}>
                    ⏳ עד מתי לסיים? <span style={{ fontWeight: 600, color: '#64748b', fontSize: '0.68rem' }}>(אופציונלי)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (hasDueDate) {
                        setHasDueDate(false);
                        setDueDate('');
                        setDueTime('');
                      } else {
                        setHasDueDate(true);
                        setDueDate(dueDate || selectedDate);
                      }
                    }}
                    style={{
                      border: 'none',
                      borderRadius: '999px',
                      padding: '3px 10px',
                      background: hasDueDate ? '#fef3c7' : '#e2e8f0',
                      color: hasDueDate ? '#b45309' : '#475569',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {hasDueDate ? '✕ ללא תאריך יעד' : '+ הגדר יעד'}
                  </button>
                </div>
                {hasDueDate && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '0.45rem', alignItems: 'center' }}>
                    <input
                      type="date"
                      value={dueDate || selectedDate}
                      min={selectedDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.42rem 0.55rem',
                        borderRadius: '10px',
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#0f172a',
                        fontSize: '0.8rem',
                        fontWeight: 800,
                      }}
                    />
                    <input
                      type="time"
                      value={dueTime}
                      onChange={(e) => setDueTime(e.target.value)}
                      title="שעת יעד (אופציונלי)"
                      style={{
                        padding: '0.42rem 0.5rem',
                        borderRadius: '10px',
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#0f172a',
                        fontSize: '0.8rem',
                        fontWeight: 800,
                      }}
                    />
                  </div>
                )}
              </div>

              {/* ONE-TAP PRIORITY SELECTOR (Normal / Important / Urgent) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', flexShrink: 0 }}>עדיפות:</span>
                {(['normal', 'high', 'urgent'] as CalendarEventPriority[]).map((pKey) => {
                  const pm = PRIORITY_META[pKey];
                  const active = priority === pKey;
                  return (
                    <button
                      key={pKey}
                      type="button"
                      onClick={() => setPriority(pKey)}
                      style={{
                        flex: 1,
                        padding: '0.34rem 0.45rem',
                        borderRadius: '10px',
                        border: active ? `1.5px solid ${pm.color}` : 'none',
                        background: active ? pm.bg : '#F2F2F7',
                        color: active ? pm.color : '#475569',
                        fontSize: '0.74rem',
                        fontWeight: active ? 900 : 700,
                        cursor: 'pointer',
                      }}
                    >
                      {pm.icon} {pm.label}
                    </button>
                  );
                })}
              </div>

              {/* Apple iOS Toggle Switch for 1-Tap Confirmation Request */}
              {(lockToCurrentSpace || visibility === 'shared') && (
                <div
                  onClick={() => setRequireConfirmation((v) => !v)}
                  role="switch"
                  aria-checked={requireConfirmation}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.65rem',
                    padding: '0.55rem 0.65rem',
                    borderRadius: '12px',
                    background: '#F2F2F7',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#1c1c1e' }}>
                      בקש אישור קבלה מהשותף / הילד
                    </div>
                    <div style={{ fontSize: '0.67rem', color: '#64748b' }}>
                      יקפיץ הודעת אישור בנגיעה אחת ויעדכן אותך כשיאשר
                    </div>
                  </div>
                  <div
                    style={{
                      width: '44px',
                      height: '26px',
                      borderRadius: '999px',
                      background: requireConfirmation ? '#34C759' : '#D1D1D6',
                      position: 'relative',
                      flexShrink: 0,
                      transition: 'background 0.2s ease',
                    }}
                  >
                    <div
                      style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        background: '#ffffff',
                        position: 'absolute',
                        top: '2px',
                        left: requireConfirmation ? '20px' : '2px',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                        transition: 'left 0.2s ease',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          </div>

          </div>

          {/* Apple-Grade Sticky Primary Save Footer (NEVER clipped at bottom, NEVER covered by Dana!) */}
          <div
            style={{
              padding: '0.65rem 0.9rem calc(0.75rem + env(safe-area-inset-bottom))',
              background: '#ffffff',
              borderTop: '1px solid #e2e8f0',
              flexShrink: 0,
            }}
          >
            <button
              type="submit"
              disabled={saving || !title.trim()}
              style={{
                width: '100%',
                border: 'none',
                borderRadius: '14px',
                padding: '0.78rem',
                background: !title.trim() ? '#cbd5e1' : '#007AFF',
                color: '#ffffff',
                fontSize: '0.94rem',
                fontWeight: 900,
                cursor: !title.trim() ? 'not-allowed' : 'pointer',
                boxShadow: !title.trim() ? 'none' : '0 6px 16px rgba(0,122,255,0.28)',
              }}
            >
              {saving ? '⏳ שומר...' : editingEvent ? '✅ שמור שינויים' : '✅ שמור משימה'}
            </button>
          </div>
        </form>
        </div>,
        document.body
      )}

      {/* Time Conflict Warning Banner */}
      {conflictIds.size > 0 && (
        <div
          style={{
            padding: '0.52rem 0.72rem',
            borderRadius: '12px',
            background: '#fef2f2',
            border: '1.5px solid #fca5a5',
            color: '#991b1b',
            fontSize: '0.78rem',
            fontWeight: 900,
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <span>⚠️</span>
          <span>שים לב! ישנה התנגשות שעות בין {conflictIds.size} פריטים ביום זה.</span>
        </div>
      )}

      {/* Special / Emergency Period Banner */}
      {resolution?.activeSpecialPeriod && (
        <div
          style={{
            padding: '0.55rem 0.72rem',
            borderRadius: '12px',
            background: SPECIAL_PERIOD_META[resolution.activeSpecialPeriod.category].bg,
            color: SPECIAL_PERIOD_META[resolution.activeSpecialPeriod.category].color,
            border: '1px solid currentColor',
            fontSize: '0.8rem',
            fontWeight: 800,
          }}
        >
          {SPECIAL_PERIOD_META[resolution.activeSpecialPeriod.category].icon}{' '}
          {resolution.activeSpecialPeriod.title}
          {resolution.activeSpecialPeriod.notes ? ` — ${resolution.activeSpecialPeriod.notes}` : ''}
        </div>
      )}

      {/* School Break Banner */}
      {resolution?.activeSchoolBreak && (
        <div style={{ padding: '0.48rem 0.72rem', borderRadius: '10px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.78rem', fontWeight: 800 }}>
          🏖️ {resolution.activeSchoolBreak.title}
        </div>
      )}

      {/* Birthdays Banner */}
      {birthdays.length > 0 && (
        <div style={{ padding: '0.52rem 0.72rem', borderRadius: '12px', background: 'linear-gradient(135deg, #fdf2f8, #fef3c7)', border: '1px solid #fbcfe8', color: '#9d174d', fontSize: '0.82rem', fontWeight: 800 }}>
          {birthdays.map((b, i) => (
            <div key={i}>
              {b.emoji} יום הולדת שמח ל<strong>{b.name}</strong>
              {b.age !== null ? ` (גיל ${b.age})` : ''}!
            </div>
          ))}
        </div>
      )}

      {/* Scheduled Activities for this day of week */}
      {dayActivities.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#6d28d9' }}>🏅 חוגים קבועים היום:</div>
          {dayActivities.map((act) => {
            const child = config.children.find((c) => c.id === act.childId);
            return (
              <div key={act.id} style={{ padding: '0.5rem 0.7rem', borderRadius: '10px', background: '#f5f3ff', border: '1px solid #ddd6fe', fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{act.title}</strong>
                  {child && <span style={{ color: '#6d28d9' }}> • {child.name}</span>}
                  {act.location && <span style={{ color: '#64748b' }}> ({act.location})</span>}
                </div>
                {act.time && <span style={{ fontWeight: 800, color: '#5b21b6' }}>🕒 {act.time}</span>}
              </div>
            );
          })}
        </div>
      )}

      {/* Day Tasks, Meetings, Notes & Events List */}
      {dayEvents.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: fullScreen ? 1 : undefined }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#334155' }}>
              📋 משימות, פגישות והודעות ({filteredDayEvents.length})
            </div>
            {enableTaskAssignee && myAssignedCount > 0 && (
              <button
                type="button"
                onClick={() => setAssigneeFilter((cur) => (cur === 'mine' ? 'all' : 'mine'))}
                style={{
                  border: assigneeFilter === 'mine' ? '1.5px solid #4f46e5' : '1px solid #c7d2fe',
                  background: assigneeFilter === 'mine' ? '#4f46e5' : '#eef2ff',
                  color: assigneeFilter === 'mine' ? '#ffffff' : '#4338ca',
                  borderRadius: '999px',
                  padding: '2px 9px',
                  fontSize: '0.69rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                }}
              >
                <span>👤</span>
                <span>באחריותי ({myAssignedCount})</span>
              </button>
            )}
            {distinctTaggedPeople.length >= 1 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.28rem', flexWrap: 'wrap', width: '100%' }}>
                <button
                  type="button"
                  onClick={() => setPersonFilter('all')}
                  style={{
                    border: personFilter === 'all' ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                    background: personFilter === 'all' ? '#eef2ff' : '#ffffff',
                    color: personFilter === 'all' ? '#3730a3' : '#475569',
                    borderRadius: '999px',
                    padding: '2px 8px',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  הכל ({dayEvents.length})
                </button>
                {distinctTaggedPeople.map((tp) => {
                  const active = personFilter === tp.key;
                  return (
                    <button
                      key={tp.key}
                      type="button"
                      onClick={() => setPersonFilter(active ? 'all' : tp.key)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.24rem',
                        border: active ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                        background: active ? '#e0f2fe' : '#ffffff',
                        color: active ? '#0369a1' : '#334155',
                        borderRadius: '999px',
                        padding: '1px 7px 1px 2px',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {tp.avatar ? (
                        <img src={tp.avatar} alt={tp.name} style={{ width: '17px', height: '17px', borderRadius: '50%', objectFit: 'cover' }} />
                      ) : (
                        <span>👤</span>
                      )}
                      <span>{tp.name} ({tp.count})</span>
                    </button>
                  );
                })}
              </div>
            )}
            {distinctAuthors.length >= 2 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setAuthorFilter('all')}
                  style={{
                    border: authorFilter === 'all' ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                    background: authorFilter === 'all' ? '#eef2ff' : '#ffffff',
                    color: authorFilter === 'all' ? '#3730a3' : '#475569',
                    borderRadius: '999px',
                    padding: '2px 8px',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  הכל
                </button>
                {distinctAuthors.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setAuthorFilter(a.id)}
                    style={{
                      border: authorFilter === a.id ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                      background: authorFilter === a.id ? '#eef2ff' : '#ffffff',
                      color: authorFilter === a.id ? '#3730a3' : '#475569',
                      borderRadius: '999px',
                      padding: '2px 8px',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {a.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          {filteredDayEvents.map((ev) => {
            // Read-Only Managed Mirror Card for Synced Business Bookings (`📅 תורים` layer)
            // Strictly non-editable locally: changes & cancellations go directly through the business engine!
            if (ev.syncedBooking) {
              const sb = ev.syncedBooking;
              const isOwner = Boolean(sb.isOwnerBooking);
              const navTarget = sb.address || ev.location || '';
              const wazeUrl = buildWazeUrl(navTarget);
              const targetPhone = isOwner ? (sb.clientPhone || sb.phone || '') : (sb.whatsapp || sb.phone || '');
              const cleanTel = targetPhone.replace(/[^\d+]/g, '');
              const waUrl = buildWhatsAppUrl(
                targetPhone,
                isOwner
                  ? `היי ${sb.clientName || ''}, לגבי התור (${sb.serviceName}) ב-${ev.date}${ev.time ? ` בשעה ${ev.time}` : ''}: `
                  : `היי ${sb.businessName}, לגבי התור שלי (${sb.serviceName}) ב-${ev.date}${ev.time ? ` בשעה ${ev.time}` : ''}: `
              );
              const isConfirmingCancel = confirmCancelSyncedId === sb.appointmentId;
              return (
                <div
                  key={ev.id}
                  style={{
                    padding: '0.78rem 0.85rem',
                    borderRadius: '15px',
                    background: 'linear-gradient(135deg, #f0f9ff 0%, #ffffff 100%)',
                    border: '1.5px solid #bae6fd',
                    borderRight: '4px solid #0284c7',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.45rem' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0c4a6e' }}>
                          {isOwner ? `👤 ${sb.clientName || 'לקוח'}` : `💈 ${sb.businessName}`}
                        </span>
                        <span
                          style={{
                            fontSize: '0.66rem',
                            fontWeight: 800,
                            background: isOwner ? '#eef2ff' : '#e0f2fe',
                            color: isOwner ? '#3730a3' : '#0369a1',
                            padding: '1px 7px',
                            borderRadius: '999px',
                          }}
                        >
                          {isOwner ? `💈 ${sb.businessName}` : '🔒 מסונכרן מול העסק'}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginTop: '0.18rem' }}>
                        {sb.serviceName}
                        {sb.price && sb.price > 0 ? ` • ₪${sb.price}` : ''}
                        {isOwner && sb.clientPhone ? ` • 📞 ${sb.clientPhone}` : ''}
                      </div>
                    </div>
                    {ev.time && (
                      <span
                        style={{
                          fontWeight: 900,
                          fontSize: '0.86rem',
                          color: '#0369a1',
                          background: '#ffffff',
                          border: '1px solid #bae6fd',
                          padding: '0.2rem 0.5rem',
                          borderRadius: '9px',
                          direction: 'ltr',
                          flexShrink: 0,
                        }}
                      >
                        {ev.time}{ev.endTime ? `–${ev.endTime}` : ''}
                      </span>
                    )}
                  </div>

                  {navTarget && (
                    <div style={{ fontSize: '0.76rem', color: '#334155', fontWeight: 600 }}>📍 {navTarget}</div>
                  )}

                  {(sb.notes || ev.notes) && (
                    <div style={{ fontSize: '0.76rem', color: '#475569', background: '#f8fafc', borderRadius: '8px', padding: '0.35rem 0.55rem', border: '1px solid #e2e8f0' }}>
                      📝 {sb.notes || ev.notes}
                    </div>
                  )}

                  {(sb.liveDelayMinutes || 0) > 0 && (
                    <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#92400e', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '9px', padding: '0.35rem 0.55rem' }}>
                      ⏱️ עדכון חי מהעסק: עיכוב של כ-{sb.liveDelayMinutes} דק׳
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {wazeUrl && (
                      <a
                        href={wazeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ padding: '0.34rem 0.62rem', borderRadius: '9px', background: '#e0f2fe', color: '#0369a1', fontWeight: 800, fontSize: '0.74rem', textDecoration: 'none' }}
                      >
                        🚗 Waze
                      </a>
                    )}
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ padding: '0.34rem 0.62rem', borderRadius: '9px', background: '#dcfce7', color: '#15803d', fontWeight: 800, fontSize: '0.74rem', textDecoration: 'none' }}
                      >
                        💬 {isOwner ? 'וואטסאפ ללקוח' : 'וואטסאפ'}
                      </a>
                    )}
                    {isOwner && cleanTel && (
                      <a
                        href={`tel:${cleanTel}`}
                        style={{ padding: '0.34rem 0.62rem', borderRadius: '9px', background: '#f0f9ff', color: '#0369a1', fontWeight: 800, fontSize: '0.74rem', textDecoration: 'none' }}
                      >
                        📞 חייג
                      </a>
                    )}
                    {isOwner && sb.spaceId ? (
                      <Link
                        href={`/space/${sb.spaceId}`}
                        style={{ padding: '0.34rem 0.62rem', borderRadius: '9px', background: '#eff6ff', color: '#1d4ed8', fontWeight: 800, fontSize: '0.74rem', textDecoration: 'none' }}
                      >
                        📅 יומן העסק
                      </Link>
                    ) : (
                      <>
                        {sb.slug && (
                          <Link
                            href={`/b/${sb.slug}?returnTo=/calendar`}
                            style={{ padding: '0.34rem 0.62rem', borderRadius: '9px', background: '#eff6ff', color: '#1d4ed8', fontWeight: 800, fontSize: '0.74rem', textDecoration: 'none' }}
                          >
                            🔄 שנה / קבע חדש
                          </Link>
                        )}
                        <Link
                          href="/my-bookings"
                          style={{ padding: '0.34rem 0.62rem', borderRadius: '9px', background: '#f1f5f9', color: '#334155', fontWeight: 700, fontSize: '0.74rem', textDecoration: 'none' }}
                        >
                          📋 התורים שלי
                        </Link>
                      </>
                    )}
                    {onCancelSyncedBooking && !isConfirmingCancel && (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelSyncedId(sb.appointmentId)}
                        style={{ padding: '0.34rem 0.62rem', borderRadius: '9px', border: 'none', background: '#fef2f2', color: '#dc2626', fontWeight: 800, fontSize: '0.74rem', cursor: 'pointer' }}
                      >
                        ❌ {isOwner ? 'בטל תור' : 'בטל מול העסק'}
                      </button>
                    )}
                  </div>

                  {isConfirmingCancel && onCancelSyncedBooking && (
                    <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '0.55rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#991b1b' }}>
                        {isOwner
                          ? `לבטל את התור של ${sb.clientName || 'הלקוח'} (${sb.serviceName})?`
                          : `לבטל את התור מול ${sb.businessName}? (בעל העסק יקבל עדכון מיידי)`}
                      </div>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          disabled={cancellingSyncedId === sb.appointmentId}
                          onClick={async () => {
                            setCancellingSyncedId(sb.appointmentId);
                            try {
                              await onCancelSyncedBooking(sb.appointmentId);
                              setConfirmCancelSyncedId(null);
                            } finally {
                              setCancellingSyncedId(null);
                            }
                          }}
                          style={{ flex: 1, padding: '0.42rem', borderRadius: '8px', border: 'none', background: '#dc2626', color: '#ffffff', fontWeight: 800, fontSize: '0.75rem', cursor: 'pointer' }}
                        >
                          {cancellingSyncedId === sb.appointmentId ? 'מבטל...' : isOwner ? 'כן, בטל תור' : 'כן, בטל מול העסק'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelSyncedId(null)}
                          style={{ flex: 1, padding: '0.42rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#334155', fontWeight: 700, fontSize: '0.75rem', cursor: 'pointer' }}
                        >
                          לא, השאר
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            const meta = EVENT_CAT_META[ev.category] || EVENT_CAT_META.general;
            const displayIcon = ev.customCategoryIcon || meta.icon;
            const displayCatLabel = ev.customCategoryLabel || meta.label;
            const isPrivate = ev.visibility === 'private';
            const hasConflict = conflictIds.has(ev.id);
            const isTask = ev.category === 'task';
            const layerKey = isPrivate ? 'personal' : (ev.spaceId || '');
            const layerMeta = layerKey ? layerMetaMap[layerKey] : undefined;
            const evPriority: CalendarEventPriority = ev.priority || 'normal';
            const priorityMeta = PRIORITY_META[evPriority];
            const accentColor = hasConflict
              ? '#ef4444'
              : evPriority === 'urgent'
                ? '#dc2626'
                : evPriority === 'high'
                  ? '#d97706'
                  : (layerMeta?.color || meta.color);
            const authorName = !isPrivate ? resolveAuthorName(ev) : '';
            const isSelfAuthor = Boolean(ev.createdBy && ev.createdBy === currentUserId);
            const authorColors = ['#2563eb', '#db2777', '#059669', '#7c3aed', '#d97706', '#0891b2'];
            let authorHash = 0;
            for (let i = 0; i < authorName.length; i++) {
              authorHash = (authorHash * 31 + authorName.charCodeAt(i)) | 0;
            }
            const authorBadgeBg = authorColors[Math.abs(authorHash) % authorColors.length];
            const authorInitial = authorName.trim().charAt(0) || '?';
            const createdTimeStamp = ev.createdAt
              ? new Date(ev.createdAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })
              : '';
            const isHighlighted = highlightedEventId === ev.id;
            return (
              <div
                key={ev.id}
                ref={(el) => {
                  eventCardRefs.current[ev.id] = el;
                }}
                style={{
                  padding: '0.68rem 0.78rem',
                  borderRadius: '14px',
                  background: isHighlighted
                    ? '#fefce8'
                    : hasConflict
                      ? '#fef2f2'
                      : evPriority === 'urgent'
                        ? '#fff5f5'
                        : isPrivate
                          ? '#faf5ff'
                          : '#ffffff',
                  border: isHighlighted
                    ? '2px solid #2563eb'
                    : hasConflict
                      ? '1.5px solid #ef4444'
                      : evPriority === 'urgent'
                        ? '1.5px solid #fca5a5'
                        : isPrivate
                          ? '1px solid #d8b4fe'
                          : '1px solid #e2e8f0',
                  boxShadow: isHighlighted ? '0 0 0 4px rgba(37, 99, 235, 0.22)' : undefined,
                  transition: 'box-shadow 0.25s ease, border-color 0.25s ease, background 0.25s ease',
                  borderRight: `4px solid ${accentColor}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                  opacity: ev.completed ? 0.62 : 1,
                }}
              >
                {isHighlighted && (
                  <div
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 900,
                      color: '#1d4ed8',
                      background: '#dbeafe',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      alignSelf: 'flex-start',
                    }}
                  >
                    ✨ מיקום עודכן לפי עדיפות ({priorityMeta.icon} {priorityMeta.label})
                  </div>
                )}
                {/* APPLE HIG CARD HIERARCHY: Task/Event Title FIRST, subtle author/time line BELOW (no giant avatar hijacking top!) */}
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.52rem', width: '100%' }}>
                  {(() => {
                    const isKidsEvent = kidsLayersInfo.some((kl) => ev.spaceId === `layer:${kl.id}`);
                    const kidsXp = isKidsEvent ? computeEventKidsXp(ev) : 0;
                    const showCheck = (isTask || (isKidsEvent && kidsXp > 0)) && Boolean(onToggleComplete);
                    if (!showCheck || !onToggleComplete) return null;
                    return (
                      <input
                        type="checkbox"
                        checked={Boolean(ev.completed)}
                        onChange={(e) => onToggleComplete(ev, e.target.checked)}
                        title={isKidsEvent ? `סמן כבוצע (+${kidsXp} ⭐)` : 'סמן כבוצע'}
                        style={{ accentColor: '#059669', width: '21px', height: '21px', marginTop: '2px', cursor: 'pointer', flexShrink: 0 }}
                      />
                    );
                  })()}
                  <div style={{ fontSize: '0.95rem', flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.38rem', flexWrap: 'wrap', fontWeight: 800, color: '#0f172a', textDecoration: ev.completed ? 'line-through' : 'none', lineHeight: 1.45, wordBreak: 'break-word' }}>
                      {(() => {
                        if (Array.isArray(ev.childIds) && ev.childIds.length > 0) {
                          const ch = config.children.find((c) => c.id === ev.childIds[0]);
                          if (ch) {
                            const av = resolveChildAvatar(ch, currentUserId);
                            return (
                              <span
                                title={ch.name}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.24rem',
                                  padding: '1px 6px 1px 2px',
                                  borderRadius: '999px',
                                  background: '#e0f2fe',
                                  border: '1px solid #bae6fd',
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  color: '#0369a1',
                                  flexShrink: 0,
                                }}
                              >
                                {av ? (
                                  <img src={av} alt={ch.name} style={{ width: '18px', height: '18px', borderRadius: '50%', objectFit: 'cover' }} />
                                ) : (
                                  <span>{ch.emoji || '🧒'}</span>
                                )}
                                <span>{ch.name}</span>
                              </span>
                            );
                          }
                        }
                        if (ev.assignedParent) {
                          const pr = config.parents[ev.assignedParent];
                          const pAvatar =
                            pr.avatarUrl ||
                            (pr.userId && pr.userId === currentUserId ? currentUserAvatarUrl : undefined) ||
                            (ev.assignedParent === 'parent_a' && !pr.userId ? currentUserAvatarUrl : undefined);
                          const shortName = (pr.name || (ev.assignedParent === 'parent_a' ? 'הורה א׳' : 'הורה ב׳')).split(' ')[0];
                          return (
                            <span
                              title={pr.name}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.24rem',
                                padding: '1px 6px 1px 2px',
                                borderRadius: '999px',
                                background: `${pr.color}18`,
                                border: `1px solid ${pr.color}44`,
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                color: pr.color,
                                flexShrink: 0,
                              }}
                            >
                              {pAvatar ? (
                                <img src={pAvatar} alt={shortName} style={{ width: '18px', height: '18px', borderRadius: '50%', objectFit: 'cover' }} />
                              ) : (
                                <span>{shortName.charAt(0)}</span>
                              )}
                              <span>{shortName}</span>
                            </span>
                          );
                        }
                        if (ev.taggedPersonName) {
                          return (
                            <span
                              title={ev.taggedPersonName}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.24rem',
                                padding: '1px 6px 1px 2px',
                                borderRadius: '999px',
                                background: '#e0f2fe',
                                border: '1px solid #bae6fd',
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                color: '#0369a1',
                                flexShrink: 0,
                              }}
                            >
                              {ev.taggedPersonAvatar ? (
                                <img src={ev.taggedPersonAvatar} alt={ev.taggedPersonName} style={{ width: '18px', height: '18px', borderRadius: '50%', objectFit: 'cover' }} />
                              ) : (
                                <span>👤</span>
                              )}
                              <span>{ev.taggedPersonName}</span>
                            </span>
                          );
                        }
                        return null;
                      })()}
                      <span>{displayIcon} {ev.title}</span>
                    </div>
                    {(() => {
                      const isKidsEvForRow = kidsLayersInfo.some((kl) => ev.spaceId === `layer:${kl.id}`);
                      const xpPtsForRow = isKidsEvForRow || typeof ev.kidsXpValue === 'number' ? computeEventKidsXp(ev) : 0;
                      const isEditingTimeHere = inlineTimeEditEventId === ev.id;
                      const showMetaRow = Boolean(ev.customCategoryLabel || ev.time || hasConflict || xpPtsForRow > 0 || onUpdateEvent);
                      if (!showMetaRow) return null;
                      const awardedPts = typeof ev.kidsXpAwarded === 'number' && ev.kidsXpAwarded > 0 ? ev.kidsXpAwarded : xpPtsForRow;
                      return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '4px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', flexWrap: 'wrap' }}>
                        {ev.customCategoryLabel && (
                          <span style={{ fontSize: '0.64rem', fontWeight: 800, background: '#f1f5f9', color: '#475569', padding: '1px 6px', borderRadius: '999px' }}>
                            {displayCatLabel}
                          </span>
                        )}
                        {ev.time ? (
                          onUpdateEvent ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isEditingTimeHere && inlineTimeEditTab === 'time') {
                                  setInlineTimeEditEventId(null);
                                } else {
                                  setInlineTimeEditTab('time');
                                  setInlineAssignEventId(null);
                                  setInlineTimeEditEventId(ev.id);
                                }
                              }}
                              title="לחץ לשינוי שעה, טווח או יעד לביצוע"
                              style={{
                                fontSize: '0.72rem',
                                fontWeight: 900,
                                color: hasConflict ? '#dc2626' : '#4338ca',
                                background: hasConflict ? '#fee2e2' : '#eef2ff',
                                border: isEditingTimeHere ? '1.5px solid #4f46e5' : '1px solid transparent',
                                padding: '2px 7px',
                                borderRadius: '7px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                              }}
                            >
                              <span>🕒</span>
                              <span dir="ltr">{ev.time}{ev.endTime ? `–${ev.endTime}` : ''}</span>
                            </button>
                          ) : (
                            <span style={{ fontSize: '0.72rem', fontWeight: 900, color: hasConflict ? '#dc2626' : '#4338ca', background: hasConflict ? '#fee2e2' : '#eef2ff', padding: '1px 6px', borderRadius: '6px' }}>
                              🕒 <span dir="ltr">{ev.time}{ev.endTime ? `–${ev.endTime}` : ''}</span>
                            </span>
                          )
                        ) : !ev.dueDate && onUpdateEvent ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isEditingTimeHere) {
                                setInlineTimeEditEventId(null);
                              } else {
                                setInlineTimeEditTab('time');
                                setInlineTimeEditEventId(ev.id);
                              }
                            }}
                            title="הגדר שעה, טווח או יעד לביצוע בקליק אחד"
                            style={{
                              fontSize: '0.67rem',
                              fontWeight: 800,
                              color: isEditingTimeHere ? '#4338ca' : '#64748b',
                              background: isEditingTimeHere ? '#eef2ff' : '#f8fafc',
                              border: isEditingTimeHere ? '1.5px solid #4f46e5' : '1px dashed #cbd5e1',
                              padding: '1px 7px',
                              borderRadius: '7px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                            }}
                          >
                            + 🕒 שעה / יעד
                          </button>
                        ) : null}
                        {ev.dueDate && (() => {
                          const [, dm, dd] = ev.dueDate.split('-');
                          const todayStr = new Date().toISOString().slice(0, 10);
                          const isOverdue = !ev.completed && ev.dueDate < todayStr;
                          const isDueToday = !ev.completed && ev.dueDate === todayStr;
                          return onUpdateEvent ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isEditingTimeHere && inlineTimeEditTab === 'deadline') {
                                  setInlineTimeEditEventId(null);
                                } else {
                                  setInlineTimeEditTab('deadline');
                                  setInlineAssignEventId(null);
                                  setInlineTimeEditEventId(ev.id);
                                }
                              }}
                              title="לחץ לעריכת יעד לביצוע או הוספת שעה"
                              style={{
                                fontSize: '0.67rem',
                                fontWeight: 900,
                                color: isOverdue ? '#b91c1c' : isDueToday ? '#b45309' : '#0369a1',
                                background: isOverdue ? '#fee2e2' : isDueToday ? '#fef3c7' : '#e0f2fe',
                                border: isEditingTimeHere && inlineTimeEditTab === 'deadline'
                                  ? '1.5px solid #d97706'
                                  : `1px solid ${isOverdue ? '#fca5a5' : isDueToday ? '#fcd34d' : '#bae6fd'}`,
                                padding: '1px 7px',
                                borderRadius: '999px',
                                cursor: 'pointer',
                              }}
                            >
                              ⏳ עד {dd}/{dm}{ev.dueTime ? ` ${ev.dueTime}` : ''}
                            </button>
                          ) : (
                            <span
                              style={{
                                fontSize: '0.66rem',
                                fontWeight: 900,
                                color: isOverdue ? '#b91c1c' : isDueToday ? '#b45309' : '#0369a1',
                                background: isOverdue ? '#fee2e2' : isDueToday ? '#fef3c7' : '#e0f2fe',
                                border: `1px solid ${isOverdue ? '#fca5a5' : isDueToday ? '#fcd34d' : '#bae6fd'}`,
                                padding: '1px 7px',
                                borderRadius: '999px',
                              }}
                            >
                              ⏳ עד {dd}/{dm}{ev.dueTime ? ` ${ev.dueTime}` : ''}
                            </span>
                          );
                        })()}
                        {ev.rolledOverFromDate && (() => {
                          const [, rm, rd] = ev.rolledOverFromDate.split('-');
                          return (
                            <span
                              style={{
                                fontSize: '0.64rem',
                                fontWeight: 800,
                                color: '#6d28d9',
                                background: '#f5f3ff',
                                border: '1px solid #ddd6fe',
                                padding: '1px 6px',
                                borderRadius: '999px',
                              }}
                            >
                              ↪️ הועבר מ-{rd}/{rm}
                            </span>
                          );
                        })()}
                        {ev.assigneeName && ev.visibility !== 'private' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!onUpdateEvent || !enableTaskAssignee || sharedMembers.length === 0) return;
                              setInlineAssignEventId((cur) => (cur === ev.id ? null : ev.id));
                            }}
                            title={onUpdateEvent && enableTaskAssignee ? 'לחץ לבחירת / החלפת אחראי' : undefined}
                            style={{
                              fontSize: '0.67rem',
                              fontWeight: 900,
                              color: ev.assigneeUserId === currentUserId ? '#1e40af' : '#065f46',
                              background: ev.assigneeUserId === currentUserId ? '#dbeafe' : '#d1fae5',
                              border: `1px solid ${ev.assigneeUserId === currentUserId ? '#93c5fd' : '#6ee7b7'}`,
                              padding: '1px 8px',
                              borderRadius: '999px',
                              cursor: onUpdateEvent && enableTaskAssignee && sharedMembers.length > 0 ? 'pointer' : 'default',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                            }}
                          >
                            <span>👤</span>
                            <span>{ev.assigneeUserId === currentUserId ? 'באחריותי' : ev.assigneeName.split(' ')[0]}</span>
                            {onUpdateEvent && enableTaskAssignee && sharedMembers.length > 0 && (
                              <span style={{ fontSize: '0.58rem', opacity: 0.75 }}>▾</span>
                            )}
                          </button>
                        )}
                        {!ev.assigneeUserId &&
                          !ev.completed &&
                          !ev.syncedBooking &&
                          ev.kidsCompletionStatus !== 'approved' &&
                          enableTaskAssignee &&
                          sharedMembers.length > 0 &&
                          ev.visibility !== 'private' &&
                          onUpdateEvent && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInlineTimeEditEventId(null);
                                setInlineAssignEventId((cur) => (cur === ev.id ? null : ev.id));
                              }}
                              title="בחר מי אחראי לביצוע המשימה (אני / שותף / כולם)"
                              style={{
                                fontSize: '0.67rem',
                                fontWeight: 900,
                                color: inlineAssignEventId === ev.id ? '#ffffff' : '#4338ca',
                                background: inlineAssignEventId === ev.id ? '#4f46e5' : '#eef2ff',
                                border: '1px solid #c7d2fe',
                                padding: '1px 8px',
                                borderRadius: '999px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                              }}
                            >
                              <span>👤</span>
                              <span>שייך אחראי ▾</span>
                            </button>
                          )}
                        {(xpPtsForRow > 0 || (isKidsEvForRow && kidsLayersInfo.some((kl) => kl.isOwner && ev.spaceId === `layer:${kl.id}`))) && (() => {
                          const canParentEditXp = Boolean(
                            onUpdateEvent &&
                            ev.kidsCompletionStatus !== 'approved' &&
                            kidsLayersInfo.some((kl) => kl.isOwner && ev.spaceId === `layer:${kl.id}`)
                          );
                          const isEditingXpHere = inlineXpEditEventId === ev.id;
                          return canParentEditXp ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isEditingXpHere) {
                                  setInlineXpEditEventId(null);
                                } else {
                                  setInlineXpEditEventId(ev.id);
                                  setInlineXpDraft(xpPtsForRow > 0 ? String(xpPtsForRow) : '');
                                }
                              }}
                              title="לחץ לשינוי מיידי של ניקוד המשימה"
                              style={{
                                fontSize: '0.65rem',
                                fontWeight: 900,
                                color: isEditingXpHere ? '#ffffff' : ev.kidsCompletionStatus === 'pending_parent' ? '#92400e' : '#5b21b6',
                                background: isEditingXpHere ? '#7c3aed' : ev.kidsCompletionStatus === 'pending_parent' ? '#fef3c7' : '#f5f3ff',
                                border: `1px solid ${isEditingXpHere ? '#7c3aed' : ev.kidsCompletionStatus === 'pending_parent' ? '#fde68a' : '#ddd6fe'}`,
                                padding: '1px 7px',
                                borderRadius: '999px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '2px',
                              }}
                            >
                              {ev.kidsCompletionStatus === 'pending_parent'
                                ? `⏳ ממתין לאישור (+${xpPtsForRow} ⭐) ▾`
                                : xpPtsForRow > 0
                                  ? `⭐ +${xpPtsForRow} נק׳ ▾`
                                  : `⭐ קבע ניקוד ▾`}
                            </button>
                          ) : xpPtsForRow > 0 ? (
                            <span
                              style={{
                                fontSize: '0.65rem',
                                fontWeight: 900,
                                color: ev.kidsCompletionStatus === 'approved' ? '#166534' : ev.kidsCompletionStatus === 'pending_parent' ? '#92400e' : '#5b21b6',
                                background: ev.kidsCompletionStatus === 'approved' ? '#dcfce7' : ev.kidsCompletionStatus === 'pending_parent' ? '#fef3c7' : '#f5f3ff',
                                border: `1px solid ${ev.kidsCompletionStatus === 'approved' ? '#bbf7d0' : ev.kidsCompletionStatus === 'pending_parent' ? '#fde68a' : '#ddd6fe'}`,
                                padding: '1px 6px',
                                borderRadius: '999px',
                              }}
                            >
                              {ev.kidsCompletionStatus === 'approved'
                                ? `✅ +${awardedPts} ⭐${ev.kidsUsedDoubleXp ? ' (⚡ 2x)' : ''}`
                                : ev.kidsCompletionStatus === 'pending_parent'
                                ? `⏳ ממתין לאישור (+${xpPtsForRow} ⭐)`
                                : `⭐ +${xpPtsForRow} נק׳`}
                            </span>
                          ) : null;
                        })()}
                        {hasConflict && (
                          <span style={{ fontSize: '0.64rem', fontWeight: 900, padding: '1px 6px', borderRadius: '999px', background: '#ef4444', color: '#ffffff' }}>
                            ⚠️ התנגשות
                          </span>
                        )}
                      </div>
                      {inlineXpEditEventId === ev.id && onUpdateEvent && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            marginTop: '6px',
                            padding: '0.5rem 0.6rem',
                            borderRadius: '12px',
                            background: '#f5f3ff',
                            border: '1px solid #ddd6fe',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.4rem',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.72rem', fontWeight: 900, color: '#5b21b6' }}>
                            <span>⭐ קבע ניקוד למשימה זו</span>
                            <button
                              type="button"
                              onClick={() => setInlineXpEditEventId(null)}
                              style={{ border: 'none', background: 'transparent', color: '#64748b', fontWeight: 900, cursor: 'pointer', fontSize: '0.8rem' }}
                            >
                              ✕
                            </button>
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                            {[
                              { val: 0, label: 'ללא' },
                              { val: 30, label: '+30' },
                              { val: 50, label: '+50' },
                              { val: 100, label: '+100' },
                              { val: 200, label: '+200' },
                            ].map((opt) => (
                              <button
                                key={opt.val}
                                type="button"
                                onClick={async () => {
                                  await onUpdateEvent(ev, { kidsXpValue: opt.val });
                                  setInlineXpEditEventId(null);
                                }}
                                style={{
                                  padding: '4px 9px',
                                  borderRadius: '9px',
                                  border: xpPtsForRow === opt.val ? '1.5px solid #7c3aed' : '1px solid #cbd5e1',
                                  background: xpPtsForRow === opt.val ? '#7c3aed' : '#ffffff',
                                  color: xpPtsForRow === opt.val ? '#ffffff' : '#1e1b4b',
                                  fontSize: '0.72rem',
                                  fontWeight: 900,
                                  cursor: 'pointer',
                                }}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingTop: '2px' }}>
                            <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', whiteSpace: 'nowrap' }}>
                              ניקוד חופשי:
                            </span>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              value={inlineXpDraft}
                              onChange={(e) => setInlineXpDraft(e.target.value)}
                              placeholder="כל מספר..."
                              style={{
                                flex: 1,
                                maxWidth: '110px',
                                padding: '5px 8px',
                                borderRadius: '9px',
                                border: '1.5px solid #a78bfa',
                                background: '#ffffff',
                                fontSize: '0.78rem',
                                fontWeight: 900,
                                color: '#1e1b4b',
                                textAlign: 'center',
                              }}
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const parsed = Math.max(0, Math.round(Number(inlineXpDraft) || 0));
                                await onUpdateEvent(ev, { kidsXpValue: parsed });
                                setInlineXpEditEventId(null);
                              }}
                              style={{
                                padding: '5px 12px',
                                borderRadius: '9px',
                                border: 'none',
                                background: '#16a34a',
                                color: '#ffffff',
                                fontSize: '0.74rem',
                                fontWeight: 900,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              ✓ שמור
                            </button>
                          </div>
                        </div>
                      )}
                      {isEditingTimeHere && onUpdateEvent && (
                        <CalendarTaskTimePopover
                          baseDate={ev.date || selectedDate}
                          initialTab={inlineTimeEditTab}
                          eventTitle={ev.title}
                          value={{
                            time: ev.time || '',
                            endTime: ev.endTime || '',
                            dueDate: ev.dueDate || '',
                            dueTime: ev.dueTime || '',
                          }}
                          confirmLabel="✓ שמור"
                          onCancel={() => setInlineTimeEditEventId(null)}
                          onConfirm={async (next) => {
                            await onUpdateEvent(ev, {
                              time: (next.time || '') as any,
                              endTime: (next.endTime || '') as any,
                              dueDate: (next.dueDate || '') as any,
                              dueTime: (next.dueTime || '') as any,
                            });
                            setInlineTimeEditEventId(null);
                          }}
                        />
                      )}
                      {inlineAssignEventId === ev.id && onUpdateEvent && enableTaskAssignee && sharedMembers.length > 0 && (
                        <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: '310px' }}>
                          <CalendarTaskAssigneePicker
                            members={sharedMembers}
                            currentUserId={currentUserId}
                            selectedUserId={ev.assigneeUserId || ''}
                            compact
                            onChange={async (next) => {
                              await onUpdateEvent(ev, {
                                assigneeUserId: next.userId || ('' as any),
                                assigneeName: next.userId ? (next.name || '') : ('' as any),
                                assigneeAvatar: next.userId ? (next.avatarUrl || '') : ('' as any),
                              });
                              setInlineAssignEventId(null);
                            }}
                          />
                        </div>
                      )}
                      </div>
                      );
                    })()}
                    {(ev.location || ev.driverParent) && (
                      <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '5px', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {ev.location && (
                          <a
                            href={`https://waze.com/ul?q=${encodeURIComponent(ev.location)}&navigate=yes`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              padding: '3px 9px',
                              borderRadius: '999px',
                              background: '#e0f2fe',
                              border: '1px solid #7dd3fc',
                              color: '#0369a1',
                              fontWeight: 800,
                              fontSize: '0.73rem',
                              textDecoration: 'none',
                            }}
                            title="פתח ניווט ישיר ב-Waze"
                          >
                            🚗 נווט ב-Waze • {ev.location}
                          </a>
                        )}
                        {ev.driverParent && (
                          <span>
                            • 🚗 {ev.driverParent === 'both' ? 'שני ההורים' : config.parents[ev.driverParent]?.name}
                          </span>
                        )}
                      </div>
                    )}
                    <CalendarEventAttachmentsViewer attachments={ev.attachments} />
                    {(() => {
                      if (!onExtractKidsExamVocabFromAttachment || !ev.attachments?.length) return null;
                      const ownedKidsLayer = kidsLayersInfo.find(
                        (kl) => kl.isOwner && ev.spaceId === `layer:${kl.id}`
                      );
                      if (!ownedKidsLayer) return null;
                      const scanTarget = ev.attachments.find(
                        (att) =>
                          att.url &&
                          (att.kind === 'image' ||
                            att.mimeType?.startsWith('image/') ||
                            att.mimeType?.includes('pdf') ||
                            /\.(png|jpe?g|webp|pdf)(\?|$)/i.test(att.name || att.url))
                      );
                      if (!scanTarget) return null;
                      // ONLY show English vocabulary extraction on genuine English / Dictation exams — NEVER on Bible, Science, Math, etc.!
                      const eventTextForSubject = `${ev.title || ''} ${ev.notes || ''}`;
                      const isEnglishOrDictationEvent = /אנגלית|הכתבה|english|dictation|vocab|מילים באנגלית/i.test(eventTextForSubject);
                      if (!isEnglishOrDictationEvent) return null;
                      const isExtracting = extractingVocabEventId === ev.id;
                      const extractRes = extractVocabResultByEventId[ev.id];
                      const vocabItems = ownedKidsLayer.customVocabItems || [];
                      const directMatchCount = vocabItems.filter(
                        (w) =>
                          (w.examEventId && w.examEventId === ev.id) ||
                          (w.examDate && w.examDate === ev.date)
                      ).length;
                      // Only count words actually linked to THIS specific exam (never misattribute unrelated legacy words!)
                      const eventVocabCount = directMatchCount;
                      return (
                        <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                            {eventVocabCount > 0 && (onOpenKidsVocabBank || onOpenKidsCurriculum) ? (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (onOpenKidsVocabBank) {
                                      onOpenKidsVocabBank(ownedKidsLayer.id, ev);
                                    } else if (onOpenKidsCurriculum) {
                                      onOpenKidsCurriculum(ownedKidsLayer.id);
                                    }
                                  }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.35rem',
                                    padding: '6px 12px',
                                    borderRadius: '11px',
                                    border: '1px solid #86efac',
                                    background: 'linear-gradient(135deg, #ecfdf5, #dcfce7)',
                                    color: '#065f46',
                                    fontSize: '0.75rem',
                                    fontWeight: 900,
                                    cursor: 'pointer',
                                    boxShadow: '0 2px 6px rgba(22, 163, 74, 0.14)',
                                  }}
                                >
                                  <span>📖</span>
                                  <span>{eventVocabCount} מילים למבחן זה — בדוק וערוך</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isExtracting}
                                  title="סרוק שוב תמונה זו עם AI"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    if (isExtracting) return;
                                    setExtractingVocabEventId(ev.id);
                                    try {
                                      const res = await onExtractKidsExamVocabFromAttachment(ev, scanTarget.url);
                                      setExtractVocabResultByEventId((prev) => ({ ...prev, [ev.id]: res }));
                                    } catch {
                                      setExtractVocabResultByEventId((prev) => ({
                                        ...prev,
                                        [ev.id]: { ok: false, message: 'שגיאה בחילוץ המילים מהקובץ' },
                                      }));
                                    } finally {
                                      setExtractingVocabEventId(null);
                                    }
                                  }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.25rem',
                                    padding: '6px 9px',
                                    borderRadius: '11px',
                                    border: '1px solid #c4b5fd',
                                    background: isExtracting ? '#ede9fe' : '#f5f3ff',
                                    color: '#5b21b6',
                                    fontSize: '0.72rem',
                                    fontWeight: 800,
                                    cursor: isExtracting ? 'wait' : 'pointer',
                                  }}
                                >
                                  <span>{isExtracting ? '⏳' : '🔄'}</span>
                                  <span>{isExtracting ? 'סורק...' : 'AI'}</span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={isExtracting}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if (isExtracting) return;
                                  setExtractingVocabEventId(ev.id);
                                  try {
                                    const res = await onExtractKidsExamVocabFromAttachment(ev, scanTarget.url);
                                    setExtractVocabResultByEventId((prev) => ({ ...prev, [ev.id]: res }));
                                  } catch {
                                    setExtractVocabResultByEventId((prev) => ({
                                      ...prev,
                                      [ev.id]: { ok: false, message: 'שגיאה בחילוץ המילים מהקובץ' },
                                    }));
                                  } finally {
                                    setExtractingVocabEventId(null);
                                  }
                                }}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.35rem',
                                  padding: '6px 12px',
                                  borderRadius: '11px',
                                  border: '1px solid #c4b5fd',
                                  background: isExtracting
                                    ? '#ede9fe'
                                    : 'linear-gradient(135deg, #f5f3ff, #e0f2fe)',
                                  color: '#4c1d95',
                                  fontSize: '0.74rem',
                                  fontWeight: 900,
                                  cursor: isExtracting ? 'wait' : 'pointer',
                                  boxShadow: '0 2px 6px rgba(109,40,217,0.12)',
                                }}
                              >
                                <span>{isExtracting ? '⏳' : '🤖'}</span>
                                <span>
                                  {isExtracting
                                    ? 'מחלץ מילים למבחן באנגלית (AI)...'
                                    : 'חלץ מילים למבחן באנגלית מהתמונה (AI)'}
                                </span>
                              </button>
                            )}
                          </div>
                          {extractRes && (
                            <div
                              style={{
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                padding: '7px 10px',
                                borderRadius: '10px',
                                background: extractRes.ok ? '#ecfdf5' : '#fef2f2',
                                border: `1px solid ${extractRes.ok ? '#86efac' : '#fecaca'}`,
                                color: extractRes.ok ? '#065f46' : '#b91c1c',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '6px',
                              }}
                            >
                              <div>{extractRes.message}</div>
                              {extractRes.ok && extractRes.words && extractRes.words.length > 0 && (
                                <div
                                  style={{
                                    display: 'flex',
                                    flexWrap: 'wrap',
                                    gap: '4px',
                                    maxHeight: '140px',
                                    overflowY: 'auto',
                                    paddingTop: '2px',
                                  }}
                                >
                                  {extractRes.words.map((w, idx) => (
                                    <span
                                      key={`${w.en}_${idx}`}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                        padding: '2px 7px',
                                        borderRadius: '7px',
                                        background: '#ffffff',
                                        border: '1px solid #bbf7d0',
                                        color: '#0f172a',
                                        fontSize: '0.7rem',
                                        fontWeight: 700,
                                      }}
                                    >
                                      <span dir="ltr" style={{ fontWeight: 900, color: '#1d4ed8' }}>{w.en}</span>
                                      <span style={{ color: '#94a3b8' }}>•</span>
                                      <span>{w.he}</span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {(ev.spaceMembersOnly || ev.linkedEntityType === 'invoice') && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginTop: '4px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.2rem',
                            padding: '2px 7px',
                            borderRadius: '8px',
                            background: '#fef3c7',
                            border: '1px solid #fde68a',
                            color: '#92400e',
                            fontSize: '0.67rem',
                            fontWeight: 800,
                          }}
                        >
                          🔒 לשותפי המרחב בלבד
                        </span>
                        {ev.linkedReceiptUrl && (
                          <a
                            href={ev.linkedReceiptUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              padding: '2px 8px',
                              borderRadius: '8px',
                              background: '#ecfdf5',
                              border: '1px solid #a7f3d0',
                              color: '#047857',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              textDecoration: 'none',
                            }}
                          >
                            🧾 צפה בחשבונית / קבלה ↗
                          </a>
                        )}
                      </div>
                    )}
                    {!ev.spaceMembersOnly && ev.linkedEntityType !== 'invoice' && ev.linkedReceiptUrl && (
                      <a
                        href={ev.linkedReceiptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          marginTop: '4px',
                          padding: '2px 8px',
                          borderRadius: '8px',
                          background: '#ecfdf5',
                          border: '1px solid #a7f3d0',
                          color: '#047857',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          textDecoration: 'none',
                        }}
                      >
                        🧾 צפה בחשבונית / קבלה ↗
                      </a>
                    )}
                  </div>
                </div>

                {/* Subtle Author / Confirmation Metadata Row BELOW the title (Apple HIG quiet metadata) */}
                {(authorName || (ev.requireConfirmation && !ev.urgentAlert?.highlight && !ev.completed) || (!onUpdateEvent && evPriority !== 'normal')) && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap', marginTop: '-0.12rem' }}>
                    {authorName ? (
                      <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>
                        {authorName}
                        {isSelfAuthor ? ' (אתה)' : ''}
                        {createdTimeStamp ? ` • ${createdTimeStamp}` : ''}
                      </span>
                    ) : <span />}

                    {ev.requireConfirmation && !ev.urgentAlert?.highlight && !ev.completed && (() => {
                      const list = Array.isArray(ev.confirmations) ? ev.confirmations : [];
                      const accepted = list.filter((c) => c.status === 'accepted');
                      const declined = list.filter((c) => c.status === 'declined');
                      if (accepted.length > 0) {
                        return (
                          <span style={{ fontSize: '0.66rem', fontWeight: 800, color: '#047857', background: '#dcfce7', padding: '1px 7px', borderRadius: '999px', whiteSpace: 'nowrap' }}>
                            ✅ אושר ע״י {accepted.map((c) => c.name.split(' ')[0]).join(', ')}
                          </span>
                        );
                      }
                      if (declined.length > 0) {
                        return (
                          <span style={{ fontSize: '0.66rem', fontWeight: 800, color: '#b91c1c', background: '#fef2f2', padding: '1px 7px', borderRadius: '999px', whiteSpace: 'nowrap' }}>
                            💬 {declined[0].name.split(' ')[0]}: {declined[0].note || 'לא מסתדר'}
                          </span>
                        );
                      }
                      return (
                        <span style={{ fontSize: '0.66rem', fontWeight: 800, color: '#b45309', background: '#fffbeb', padding: '1px 7px', borderRadius: '999px', whiteSpace: 'nowrap' }}>
                          ⏳ ממתין לאישור קבלה
                        </span>
                      );
                    })()}
                  </div>
                )}

                {/* Compact Urgent Alert Strip BELOW the title (Hidden automatically once completed/approved!) */}
                {ev.urgentAlert?.highlight && !ev.completed && ev.kidsCompletionStatus !== 'approved' && (() => {
                  const acks = Array.isArray(ev.urgentAlert.ackedBy) ? ev.urgentAlert.ackedBy : [];
                  const delivered = ev.urgentAlert.pushDeliveredCount;
                  const findPhoneByName = (rawName?: string): string | undefined => {
                    const needle = String(rawName || '').trim().toLowerCase();
                    if (!needle) return undefined;
                    const first = needle.split(' ')[0];
                    const matchChild = config.children.find(
                      (c) => c.phone && (c.name.trim().toLowerCase() === needle || c.name.trim().toLowerCase().startsWith(first))
                    );
                    if (matchChild?.phone) return matchChild.phone;
                    const matchContact = (knownContacts || []).find(
                      (kc) => kc.phone && (kc.name.trim().toLowerCase() === needle || kc.name.trim().toLowerCase().startsWith(first))
                    );
                    if (matchContact?.phone) return matchContact.phone;
                    const matchMember = (sharedMembers || []).find(
                      (m) => m.phone && (m.name.trim().toLowerCase() === needle || m.name.trim().toLowerCase().startsWith(first))
                    );
                    return matchMember?.phone;
                  };

                  let targetPhone: string | undefined;
                  let targetLabelName: string | undefined;
                  // 1. Direct assignee on the task
                  if (ev.assigneeUserId && ev.assigneeUserId !== currentUserId && ev.assigneeUserId !== 'all') {
                    const m = (sharedMembers || []).find((x) => x.userId === ev.assigneeUserId);
                    targetLabelName = m?.name || ev.assigneeName;
                    targetPhone = m?.phone || findPhoneByName(targetLabelName);
                  }
                  // 2. Tagged child on the task (e.g., Itai)
                  if (!targetPhone && Array.isArray(ev.childIds) && ev.childIds.length > 0) {
                    const ch = config.children.find((c) => c.id === ev.childIds[0]);
                    if (ch) {
                      targetLabelName = targetLabelName || ch.name;
                      targetPhone = ch.phone || findPhoneByName(ch.name);
                    }
                  }
                  // 3. Tagged person on the task
                  if (!targetPhone && ev.taggedPersonName) {
                    targetLabelName = targetLabelName || ev.taggedPersonName;
                    targetPhone = findPhoneByName(ev.taggedPersonName);
                  }
                  // 4. Single partner on this shared/kids calendar layer
                  if (!targetPhone) {
                    const otherPartners = (sharedMembers || []).filter((m) => m.userId !== currentUserId);
                    if (otherPartners.length === 1) {
                      targetLabelName = targetLabelName || otherPartners[0].name;
                      targetPhone = otherPartners[0].phone || findPhoneByName(otherPartners[0].name);
                    }
                  }

                  const waMsg = `🚨 עדכון חשוב לגבי "${ev.title}": ${ev.urgentAlert.highlight}\nאשמח לאישור שראית 🙏\n📅 https://myspace-calendar.vercel.app`;
                  const waHref = buildWhatsAppLink(targetPhone, waMsg);
                  const shortTarget = targetPhone && targetLabelName ? targetLabelName.split(' ')[0] : '';
                  return (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.4rem',
                        flexWrap: 'wrap',
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        color: acks.length > 0 ? '#047857' : '#92400e',
                        background: acks.length > 0 ? '#ecfdf5' : '#fffbeb',
                        border: `1px solid ${acks.length > 0 ? '#86efac' : '#fde68a'}`,
                        padding: '0.36rem 0.58rem',
                        borderRadius: '10px',
                      }}
                    >
                      <span style={{ lineHeight: 1.35, flex: 1, minWidth: '140px' }}>
                        🚨 {ev.urgentAlert.highlight} •{' '}
                        {acks.length > 0
                          ? `✅ אושר ע״י ${acks.map((a) => a.name.split(' ')[0]).join(', ')}`
                          : delivered === 0
                            ? 'ממתין לאישור'
                            : delivered && delivered > 0
                              ? `📡 נמסר (${delivered}) • ממתין`
                              : 'ממתין לאישור'}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.28rem', flexShrink: 0 }}>
                        {acks.length === 0 && (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={shortTarget ? `שלח ישירות בוואטסאפ ל-${shortTarget}` : 'שלח בוואטסאפ'}
                            style={{
                              border: '1px solid #86efac',
                              background: '#ffffff',
                              color: '#15803d',
                              borderRadius: '7px',
                              padding: '2px 7px',
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              textDecoration: 'none',
                            }}
                          >
                            {shortTarget ? `💬 וואטסאפ ל${shortTarget}` : '💬 וואטסאפ'}
                          </a>
                        )}
                        {onUpdateEvent && (
                          <button
                            type="button"
                            onClick={() => onUpdateEvent(ev, { urgentAlert: undefined })}
                            title="הסר הודעת התראה זו"
                            style={{
                              border: 'none',
                              background: 'rgba(15,23,42,0.08)',
                              color: '#475569',
                              borderRadius: '6px',
                              width: '20px',
                              height: '20px',
                              fontSize: '0.68rem',
                              fontWeight: 900,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Direct Parent Kids-XP Approval / Credit Row (Shown ONLY to Parent on Kids Layers!) */}
                {(() => {
                  const kl = kidsLayersInfo.find((k) => k.isOwner && ev.spaceId === `layer:${k.id}`);
                  if (!kl || !onParentApproveKidsEvent) return null;
                  const xpPts = computeEventKidsXp(ev);
                  if (xpPts <= 0) return null;
                  if (ev.kidsCompletionStatus === 'approved') return null;

                  const isPending = ev.kidsCompletionStatus === 'pending_parent';
                  return (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.4rem',
                        flexWrap: 'wrap',
                        padding: '0.42rem 0.6rem',
                        borderRadius: '11px',
                        background: isPending ? '#f0fdf4' : '#f5f3ff',
                        border: `1px solid ${isPending ? '#86efac' : '#ddd6fe'}`,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.38rem' }}>
                        <span style={{ fontSize: '0.73rem', fontWeight: 800, color: isPending ? '#166534' : '#5b21b6' }}>
                          {isPending
                            ? `✋ ${ev.kidsSubmittedByName || 'הילד/ה'} סימן שביצע`
                            : '🏆 משימה לפרס'}
                        </span>
                        {inlineXpEditEventId !== ev.id && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setInlineXpEditEventId(ev.id);
                              setInlineXpDraft(String(xpPts));
                            }}
                            style={{
                              border: '1px solid #c4b5fd',
                              background: '#ffffff',
                              color: '#6d28d9',
                              borderRadius: '8px',
                              padding: '0.16rem 0.45rem',
                              fontSize: '0.68rem',
                              fontWeight: 900,
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            ✏️ שנה ניקוד
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: '0.32rem' }}>
                        <button
                          type="button"
                          onClick={() => onParentApproveKidsEvent(ev, xpPts)}
                          style={{
                            border: 'none',
                            background: '#16a34a',
                            color: '#ffffff',
                            borderRadius: '9px',
                            padding: '0.32rem 0.68rem',
                            fontSize: '0.74rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                            boxShadow: '0 2px 6px rgba(22, 163, 74, 0.22)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <span>{isPending ? '✓ אשר וזכה' : '✓ אשר'}</span>
                          <span dir="ltr">(+{xpPts} ⭐)</span>
                        </button>
                        {isPending && onParentRejectKidsEvent && (
                          <button
                            type="button"
                            onClick={() => onParentRejectKidsEvent(ev)}
                            style={{
                              border: '1px solid #fecaca',
                              background: '#ffffff',
                              color: '#dc2626',
                              borderRadius: '9px',
                              padding: '0.32rem 0.55rem',
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            ↩️ החזר
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Clean Apple 3-Button Footer (Layer badge shown ONLY for private or mixed multi-layer views!) */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem', paddingTop: '0.28rem', borderTop: '1px solid #f1f5f9' }}>
                  {(isPrivate || (new Set(dayEvents.map((e) => (e.visibility === 'private' ? 'personal' : (e.spaceId || '')))).size > 1)) ? (
                    <span
                      style={{
                        fontSize: '0.67rem',
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        whiteSpace: 'nowrap',
                        background: layerMeta ? `${layerMeta.color}18` : isPrivate ? '#ede9fe' : '#e0f2fe',
                        color: layerMeta ? layerMeta.color : isPrivate ? '#6d28d9' : '#0369a1',
                        border: layerMeta ? `1px solid ${layerMeta.color}38` : undefined,
                      }}
                    >
                      {isPrivate
                        ? '🔒 אישי שלי'
                        : layerMeta
                          ? `${layerMeta.icon} ${layerMeta.title}`
                          : '🌐 משותף'}
                    </span>
                  ) : (
                    <span />
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.26rem', flexWrap: 'nowrap' }}>
                    {!isPrivate && onSendUrgentAlert && (
                      <button
                        type="button"
                        onClick={() => {
                          if (urgentAlertEventId === ev.id) {
                            setUrgentAlertEventId(null);
                          } else {
                            setUrgentAlertEventId(ev.id);
                            setUrgentAlertText('');
                          }
                        }}
                        title="שלח התראה קופצת מודגשת עם אישור קבלה"
                        style={{
                          border: '1px solid #fcd34d',
                          background: urgentAlertEventId === ev.id ? '#f59e0b' : '#fffbeb',
                          color: urgentAlertEventId === ev.id ? '#ffffff' : '#b45309',
                          borderRadius: '8px',
                          padding: '0.26rem 0.48rem',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        📢
                      </button>
                    )}
                    {onUpdateEvent && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttachingEventId((prev) => (prev === ev.id ? null : ev.id));
                          setSnoozeEventId(null);
                          setExpandedActionsEventId(null);
                        }}
                        title="צרף קובץ / מסמך / צילום בקליק אחד"
                        aria-label={`צרף קובץ ל-${ev.title}`}
                        style={{
                          border: attachingEventId === ev.id ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                          background: attachingEventId === ev.id ? '#eef2ff' : '#ffffff',
                          color: attachingEventId === ev.id ? '#4338ca' : '#334155',
                          borderRadius: '8px',
                          padding: '0.26rem 0.48rem',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '2px',
                        }}
                      >
                        <span>📎</span>
                        {Array.isArray(ev.attachments) && ev.attachments.length > 0 && (
                          <span style={{ fontSize: '0.66rem', fontWeight: 900 }}>{ev.attachments.length}</span>
                        )}
                      </button>
                    )}
                    {(onUpdateEvent || onMoveEvent) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSnoozeEventId((prev) => (prev === ev.id ? null : ev.id));
                          setAttachingEventId(null);
                          setExpandedActionsEventId(null);
                        }}
                        title="העבר משימה קדימה (מחר / מחרתיים / שבוע הבא)"
                        aria-label={`העבר קדימה ${ev.title}`}
                        style={{
                          border: snoozeEventId === ev.id ? '1.5px solid #0284c7' : '1px solid #bae6fd',
                          background: snoozeEventId === ev.id ? '#0284c7' : '#f0f9ff',
                          color: snoozeEventId === ev.id ? '#ffffff' : '#0369a1',
                          borderRadius: '8px',
                          padding: '0.26rem 0.48rem',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        ⏭️
                      </button>
                    )}
                    {onUpdateEvent && (
                      <button
                        type="button"
                        onClick={() => handleStartEditEvent(ev)}
                        title="ערוך"
                        aria-label={`ערוך ${ev.title}`}
                        style={{ border: 'none', background: '#eef2ff', color: '#4338ca', borderRadius: '8px', padding: '0.26rem 0.5rem', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        ✏️
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedActionsEventId((prev) => (prev === ev.id ? null : ev.id));
                        setSnoozeEventId(null);
                      }}
                      title="פעולות נוספות (עדיפות / מחיקה)"
                      aria-label="פעולות נוספות"
                      style={{
                        border: '1px solid #e2e8f0',
                        background: expandedActionsEventId === ev.id ? '#0f172a' : '#f8fafc',
                        color: expandedActionsEventId === ev.id ? '#ffffff' : '#475569',
                        borderRadius: '8px',
                        padding: '0.26rem 0.5rem',
                        fontSize: '0.74rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {expandedActionsEventId === ev.id ? '✕' : '⋯'}
                    </button>
                  </div>
                </div>

                {/* Apple 1-Tap Quick Snooze / Move Forward Strip (מחר | מחרתיים | שבוע הבא | תאריך אחר) */}
                {snoozeEventId === ev.id && (onUpdateEvent || onMoveEvent) && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.32rem',
                      flexWrap: 'wrap',
                      background: '#f0f9ff',
                      border: '1px solid #bae6fd',
                      borderRadius: '11px',
                      padding: '0.42rem 0.55rem',
                    }}
                  >
                    <span style={{ fontSize: '0.71rem', fontWeight: 900, color: '#0369a1' }}>⏭️ העבר ל:</span>
                    {[
                      { label: 'מחר', days: 1 },
                      { label: 'מחרתיים', days: 2 },
                      { label: 'שבוע הבא', days: 7 },
                    ].map((preset) => (
                      <button
                        key={preset.days}
                        type="button"
                        onClick={async () => {
                          const targetYmd = addDaysToYMD(ev.date || selectedDate, preset.days);
                          setSnoozeEventId(null);
                          if (onMoveEvent) {
                            await onMoveEvent(ev, targetYmd);
                          } else if (onUpdateEvent) {
                            await onUpdateEvent(ev, { date: targetYmd });
                          }
                        }}
                        style={{
                          border: '1px solid #7dd3fc',
                          background: '#ffffff',
                          color: '#0369a1',
                          borderRadius: '8px',
                          padding: '0.24rem 0.58rem',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setSnoozeEventId(null);
                        handleOpenMovePanel(ev);
                      }}
                      style={{
                        border: 'none',
                        background: '#0284c7',
                        color: '#ffffff',
                        borderRadius: '8px',
                        padding: '0.24rem 0.58rem',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      📅 תאריך / יומן אחר...
                    </button>
                  </div>
                )}

                {/* Secondary Actions Tray (Overflow: ONLY Priority & Delete — Apple minimal!) */}
                {expandedActionsEventId === ev.id && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.32rem',
                      flexWrap: 'wrap',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '0.4rem 0.5rem',
                    }}
                  >
                    {onUpdateEvent && (
                      <button
                        type="button"
                        onClick={() => handleCyclePriority(ev)}
                        style={{ border: `1px solid ${priorityMeta.border}`, background: priorityMeta.bg, color: priorityMeta.color, borderRadius: '8px', padding: '0.26rem 0.55rem', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        {priorityMeta.icon} {evPriority === 'normal' ? 'עדיפות' : priorityMeta.label}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteEvent(ev)}
                      style={{ border: 'none', background: '#fef2f2', color: '#dc2626', borderRadius: '8px', padding: '0.26rem 0.55rem', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      🗑️ מחק
                    </button>
                  </div>
                )}

                {/* Inline 1-Tap Rich Attachments Composer (reuses CalendarEventAttachmentsComposer — DRY, Zero Base64!) */}
                {attachingEventId === ev.id && onUpdateEvent && (
                  <div
                    style={{
                      background: '#f8fafc',
                      border: '1.5px solid #cbd5e1',
                      borderRadius: '14px',
                      padding: '0.65rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.76rem', fontWeight: 900, color: '#0f172a' }}>
                        📎 צרף מסמכים, תמונות או הקלטה לאירוע
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttachingEventId(null)}
                        style={{ border: 'none', background: '#e2e8f0', color: '#334155', borderRadius: '8px', padding: '2px 8px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        סיום
                      </button>
                    </div>
                    <CalendarEventAttachmentsComposer
                      spaceId={ev.spaceId || defaultTargetSpaceId || 'calendar'}
                      attachments={ev.attachments || []}
                      onChange={(nextAttachments) => {
                        void onUpdateEvent(ev, { attachments: nextAttachments });
                      }}
                      vaultDocuments={vaultDocuments}
                    />
                  </div>
                )}

                {/* Apple-Style Inline Urgent Highlighted Alert Composer */}
                {urgentAlertEventId === ev.id && onSendUrgentAlert && (
                  <div
                    style={{
                      background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
                      border: '1.5px solid #f59e0b',
                      borderRadius: '14px',
                      padding: '0.7rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                    }}
                  >
                    <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#92400e' }}>
                      🚨 שלח התראה קופצת + הקראה (עם אישור צפייה)
                    </div>
                    <div style={{ display: 'flex', gap: '0.32rem', flexWrap: 'wrap' }}>
                      {[
                        'השיעור הוקדם לשעה ',
                        'הפגישה נדחתה לשעה ',
                        'שינוי מיקום: ',
                        'חשוב להביא היום: ',
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setUrgentAlertText(preset)}
                          style={{
                            border: '1px solid #fcd34d',
                            background: '#ffffff',
                            color: '#92400e',
                            borderRadius: '999px',
                            padding: '3px 9px',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          ⚡ {preset.trim()}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={urgentAlertText}
                      onChange={(e) => setUrgentAlertText(e.target.value)}
                      placeholder="כתוב הדגשה (למשל: השיעור הוקדם לשעה 15:00)..."
                      style={{
                        width: '100%',
                        padding: '0.52rem 0.7rem',
                        borderRadius: '10px',
                        border: '1.5px solid #fbbf24',
                        background: '#ffffff',
                        fontSize: '0.84rem',
                        color: '#0f172a',
                        boxSizing: 'border-box',
                      }}
                    />
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        disabled={sendingUrgentAlert || !urgentAlertText.trim()}
                        onClick={async () => {
                          if (!urgentAlertText.trim()) return;
                          setSendingUrgentAlert(true);
                          try {
                            await onSendUrgentAlert(ev, urgentAlertText.trim());
                            setUrgentAlertEventId(null);
                            setUrgentAlertText('');
                          } finally {
                            setSendingUrgentAlert(false);
                          }
                        }}
                        style={{
                          flex: 1,
                          padding: '0.5rem 0.75rem',
                          borderRadius: '10px',
                          border: 'none',
                          background: urgentAlertText.trim() ? 'linear-gradient(135deg, #f59e0b, #d97706)' : '#e2e8f0',
                          color: urgentAlertText.trim() ? '#ffffff' : '#94a3b8',
                          fontWeight: 900,
                          fontSize: '0.78rem',
                          cursor: urgentAlertText.trim() && !sendingUrgentAlert ? 'pointer' : 'not-allowed',
                        }}
                      >
                        {sendingUrgentAlert ? 'שולח...' : '🚨 שלח התראה קופצת לאישור'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setUrgentAlertEventId(null)}
                        style={{
                          padding: '0.5rem 0.7rem',
                          borderRadius: '10px',
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#475569',
                          fontWeight: 700,
                          fontSize: '0.76rem',
                          cursor: 'pointer',
                        }}
                      >
                        ביטול
                      </button>
                    </div>
                  </div>
                )}

                {/* Move panel extracted to dedicated Apple Bottom Sheet (`CalendarMoveEventSheet`) */}
              </div>
            );
          })}
        </div>
      ) : (
        !showAddForm &&
        dayActivities.length === 0 && (
          readOnlyLayerNotice ? (
            <div
              style={{
                flex: fullScreen ? 1 : undefined,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                gap: '0.8rem',
                padding: fullScreen ? '3rem 1.25rem' : '1.25rem 0.75rem',
              }}
            >
              <div
                style={{
                  width: '60px',
                  height: '60px',
                  borderRadius: '18px',
                  background: 'linear-gradient(135deg, #e0f2fe 0%, #f0f9ff 100%)',
                  border: '1px solid #bae6fd',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.8rem',
                  boxShadow: '0 6px 18px rgba(2, 132, 199, 0.1)',
                }}
              >
                💈
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', alignItems: 'center' }}>
                <div style={{ fontSize: '1rem', fontWeight: 900, color: '#0f172a' }}>
                  אין תורים קבועים ליום זה
                </div>
                <div style={{ fontSize: '0.79rem', color: '#64748b', maxWidth: '290px', lineHeight: 1.5 }}>
                  שכבת התורים מסונכרנת אוטומטית מול בעלי המקצוע שלך (לקריאה וניהול תורים בלבד).
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.5rem', marginTop: '0.3rem' }}>
                <a
                  href="/my-bookings"
                  style={{
                    padding: '0.56rem 1rem',
                    borderRadius: '999px',
                    background: 'linear-gradient(135deg, #0284c7, #2563eb)',
                    color: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    textDecoration: 'none',
                    boxShadow: '0 6px 16px rgba(37, 99, 235, 0.22)',
                  }}
                >
                  📋 התורים והעסקים שלי
                </a>
                {onSwitchToPersonalLayer && (
                  <button
                    type="button"
                    onClick={onSwitchToPersonalLayer}
                    style={{
                      padding: '0.56rem 0.95rem',
                      borderRadius: '999px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#334155',
                      fontSize: '0.8rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    🔒 עבור לשכבת אישי
                  </button>
                )}
              </div>
            </div>
          ) : (
          <div
            style={{
              flex: fullScreen ? 1 : undefined,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              gap: '0.75rem',
              padding: fullScreen ? '2.5rem 1rem' : '0.85rem 0.5rem',
            }}
          >
            <div style={{ fontSize: '2.1rem', opacity: 0.75 }}>📅</div>
            <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#334155' }}>
              היום פנוי — אין עדיין משימות או הודעות
            </div>
            <div style={{ fontSize: '0.76rem', color: '#64748b', maxWidth: '280px', lineHeight: 1.5 }}>
              כתוב ישירות בשורה למטה או בחר קיצור דרך להוספה מהירה:
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.45rem', marginTop: '0.25rem' }}>
              <button
                type="button"
                onClick={() => {
                  setCategory('task');
                  setHasTime(false);
                  setShowAddForm(true);
                }}
                style={{
                  padding: '0.45rem 0.78rem',
                  borderRadius: '999px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  boxShadow: '0 2px 6px rgba(15,23,42,0.05)',
                }}
              >
                ✅ משימה חדשה
              </button>
              <button
                type="button"
                onClick={() => {
                  setCategory('meeting');
                  setHasTime(true);
                  setShowAddForm(true);
                }}
                style={{
                  padding: '0.45rem 0.78rem',
                  borderRadius: '999px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  boxShadow: '0 2px 6px rgba(15,23,42,0.05)',
                }}
              >
                🤝 פגישה עם שעה
              </button>
              {isVoiceSupported && (
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(true);
                    setTimeout(() => handleToggleVoiceForField('title'), 120);
                  }}
                  style={{
                    padding: '0.45rem 0.78rem',
                    borderRadius: '999px',
                    border: '1px solid #c7d2fe',
                    background: '#eef2ff',
                    color: '#3730a3',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  🎙️ הכתבה קולית
                </button>
              )}
            </div>
          </div>
          )
        )
      )}

      {/* Collapsible Deletion Audit Trail for Shared Calendars (Full Transparency: Who Deleted What & When!) */}
      {deletedDayEvents.length > 0 && (
        <div style={{ borderTop: '1px dashed #fecaca', paddingTop: '0.4rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <button
            type="button"
            onClick={() => setShowDeletedHistory((p) => !p)}
            style={{
              alignSelf: 'flex-start',
              border: '1px solid #fecaca',
              background: '#fef2f2',
              color: '#991b1b',
              borderRadius: '8px',
              padding: '3px 9px',
              fontSize: '0.7rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            🗑️ היסטוריית מחיקות ({deletedDayEvents.length}) {showDeletedHistory ? '▲' : '▼'}
          </button>
          {showDeletedHistory && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              {deletedDayEvents.map((ev) => {
                const delDt = ev.deletedAt ? new Date(ev.deletedAt) : null;
                const delStamp = delDt
                  ? `${delDt.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' })} בשעה ${delDt.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`
                  : '';
                return (
                  <div
                    key={ev.id}
                    style={{
                      padding: '0.4rem 0.6rem',
                      borderRadius: '9px',
                      background: '#fff5f5',
                      border: '1px solid #fee2e2',
                      fontSize: '0.72rem',
                      color: '#7f1d1d',
                    }}
                  >
                    <div style={{ fontWeight: 800, textDecoration: 'line-through', opacity: 0.85 }}>
                      {ev.title}
                    </div>
                    <div style={{ fontSize: '0.66rem', color: '#991b1b', marginTop: '2px' }}>
                      🗑️ נמחק ע״י <strong>{ev.deletedByName || 'שותף'}</strong>
                      {delStamp ? ` ב-${delStamp}` : ''}
                      {ev.createdByName ? ` (נוסף ע״י ${ev.createdByName})` : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Compact Collapsible Bottom Tools: Kids WhatsApp Update + Editable Handover Bag Checklist (ONLY when Custody Tools expanded & NOT while adding!) */}
      {!showAddForm && config.mode === 'parenting' && resolution && showCustodyTools && (
        <div style={{ borderTop: '1px dashed #e2e8f0', paddingTop: '0.45rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setShowKidsNotify((p) => !p)}
              style={{
                flex: 1,
                padding: '0.38rem 0.55rem',
                borderRadius: '10px',
                border: showKidsNotify ? '1.5px solid #16a34a' : '1px solid #e2e8f0',
                background: showKidsNotify ? '#f0fdf4' : '#f8fafc',
                color: showKidsNotify ? '#15803d' : '#475569',
                fontSize: '0.72rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              📲 עדכון לילדים {showKidsNotify ? '▲' : '▼'}
            </button>
            <button
              type="button"
              onClick={() => setShowBag((p) => !p)}
              style={{
                flex: 1,
                padding: '0.38rem 0.55rem',
                borderRadius: '10px',
                border: showBag ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                background: showBag ? '#eef2ff' : '#f8fafc',
                color: showBag ? '#3730a3' : '#475569',
                fontSize: '0.72rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              🎒 תיק מעבר ({(config.handoverBag || []).filter((b) => b.checked).length}/{(config.handoverBag || []).length}) {showBag ? '▲' : '▼'}
            </button>
          </div>

          {showKidsNotify && (
            <div style={{ background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '0.55rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <button
                type="button"
                onClick={() => handleNotifyChild(null)}
                style={{ padding: '0.32rem 0.6rem', borderRadius: '9px', border: '1px solid #86efac', background: '#f0fdf4', color: '#15803d', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
              >
                💬 שלח עדכון כללי בוואטסאפ
              </button>
              {config.children.map((child) => {
                const role = resolution.byChild[child.id] || 'parent_a';
                const host = config.parents[role];
                return (
                  <div key={child.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#ffffff', padding: '0.35rem 0.55rem', borderRadius: '9px', border: '1px solid #e2e8f0', fontSize: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <span>{child.emoji || '🧒'}</span>
                      <strong>{child.name}</strong>
                      <span style={{ color: host.color, fontWeight: 800 }}>({host.name})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleNotifyChild(child)}
                      style={{ padding: '0.2rem 0.5rem', borderRadius: '7px', border: '1px solid #bbf7d0', background: '#ecfdf5', color: '#166534', fontSize: '0.7rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      📲 שלח
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {showBag && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '0.55rem' }}>
              {(config.handoverBag || []).map((item) => (
                <div key={item.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      fontSize: '0.8rem',
                      color: item.checked ? '#94a3b8' : '#0f172a',
                      textDecoration: item.checked ? 'line-through' : 'none',
                      cursor: 'pointer',
                      flex: 1,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(item.checked)}
                      onChange={() => onToggleBagItem(item.id)}
                      style={{ accentColor: '#10b981', width: '16px', height: '16px' }}
                    />
                    <span>{item.label}</span>
                  </label>
                  {onRemoveBagItem && (
                    <button
                      type="button"
                      onClick={() => onRemoveBagItem(item.id)}
                      style={{ border: 'none', background: '#fef2f2', color: '#dc2626', width: '22px', height: '22px', borderRadius: '6px', fontSize: '0.68rem', cursor: 'pointer', flexShrink: 0 }}
                      title="הסר פריט"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}

              {onAddBagItem && (
                <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.2rem' }}>
                  <input
                    type="text"
                    placeholder="הוסף פריט חדש לצ׳קליסט..."
                    value={newBagItemLabel}
                    onChange={(e) => setNewBagItemLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddBag();
                      }
                    }}
                    style={{ flex: 1, padding: '0.4rem 0.55rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                  />
                  <button
                    type="button"
                    disabled={!newBagItemLabel.trim()}
                    onClick={handleAddBag}
                    style={{
                      padding: '0.4rem 0.7rem',
                      borderRadius: '8px',
                      border: 'none',
                      background: newBagItemLabel.trim() ? '#059669' : '#cbd5e1',
                      color: '#ffffff',
                      fontSize: '0.76rem',
                      fontWeight: 800,
                      cursor: newBagItemLabel.trim() ? 'pointer' : 'not-allowed',
                    }}
                  >
                    + הוסף
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Always-Ready Sticky Bottom Quick-Add Bar in Full-Screen Day View (hidden on read-only synced layers!) */}
      {fullScreen && !showAddForm && !readOnlyLayerNotice && (
        <div
          style={{
            position: 'sticky',
            bottom: 0,
            marginTop: 'auto',
            marginLeft: '-0.9rem',
            marginRight: '-0.9rem',
            background: '#ffffff',
            borderTop: '1px solid #e2e8f0',
            boxShadow: '0 -6px 20px rgba(15, 23, 42, 0.06)',
            zIndex: 20,
          }}
        >
          {/* Apple-Style Unified Bottom Sheet for Quick-Add Time / Window / Deadline (Single Source of Truth!) */}
          {showQuickTimePicker && (
            <CalendarTaskTimePopover
              baseDate={selectedDate}
              eventTitle={quickText.trim() || 'משימה חדשה'}
              value={{
                time: effectiveQuickTime || '',
                endTime: quickEndTime,
                dueDate: quickDueDate,
                dueTime: quickDueTime,
              }}
              confirmLabel="✓ אישור"
              onCancel={() => setShowQuickTimePicker(false)}
              onConfirm={(next) => {
                setQuickTime(next.time || '');
                setQuickEndTime(next.endTime || '');
                setQuickDueDate(next.dueDate || '');
                setQuickDueTime(next.dueTime || '');
                setQuickTimeDismissed(!next.time);
                setShowQuickTimePicker(false);
              }}
            />
          )}

          {/* Apple-Style Inline Quick Attachment Tray (Reuses CalendarEventAttachmentsComposer — DRY!) */}
          {showQuickAttachTray && (
            <div
              style={{
                padding: '0.6rem 0.85rem 0.55rem',
                background: '#f8fafc',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a' }}>
                  📎 צרף קובץ, צילום או מסמך למשימה
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickAttachTray(false)}
                  style={{
                    padding: '0.22rem 0.6rem',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#e2e8f0',
                    color: '#334155',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  סיום
                </button>
              </div>
              <CalendarEventAttachmentsComposer
                spaceId={targetSpaceId || defaultTargetSpaceId || spaceId || 'calendar'}
                attachments={quickAttachments}
                onChange={setQuickAttachments}
                vaultDocuments={vaultDocuments}
              />
            </div>
          )}

          {/* Apple-Style Inline Quick Assignee Tray (ONLY on shared calendars with enableTaskAssignee ON!) */}
          {showQuickAssigneeTray && enableTaskAssignee && sharedMembers.length > 0 && visibility !== 'private' && (
            <div
              style={{
                padding: '0.55rem 0.75rem',
                background: '#f8fafc',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <CalendarTaskAssigneePicker
                members={sharedMembers}
                currentUserId={currentUserId}
                selectedUserId={quickAssignee.userId}
                compact
                onChange={(next) => {
                  setQuickAssignee(next);
                  setShowQuickAssigneeTray(false);
                }}
              />
            </div>
          )}

          <form
            onSubmit={handleQuickAddSubmit}
            style={{
              padding: '0.6rem 0.7rem calc(0.72rem + env(safe-area-inset-bottom, 0px))',
              display: 'flex',
              alignItems: 'center',
              gap: '0.32rem',
            }}
          >
            {/* 1-Tap Unified Schedule / Deadline Pill (Lights up clearly when time, range, or deadline is set!) */}
            {(() => {
              const hasQuickSchedule = Boolean(effectiveQuickTime || quickDueDate);
              const shortDue = quickDueDate ? quickDueDate.split('-').slice(1).reverse().join('/') : '';
              return (
                <div style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickTimePicker((prev) => !prev);
                      setShowQuickAttachTray(false);
                      setShowQuickAssigneeTray(false);
                    }}
                    title={hasQuickSchedule ? 'לחץ לעריכת שעה, טווח או יעד לביצוע' : 'הגדר שעה, טווח או יעד לביצוע'}
                    style={{
                      padding: hasQuickSchedule ? '0.5rem 0.6rem' : '0.5rem 0.56rem',
                      borderRadius: '999px',
                      border: showQuickTimePicker
                        ? '1.5px solid #4f46e5'
                        : hasQuickSchedule
                          ? `1.5px solid ${effectiveQuickTime ? '#6366f1' : '#d97706'}`
                          : '1.5px solid #cbd5e1',
                      background: effectiveQuickTime ? '#eef2ff' : quickDueDate ? '#fef3c7' : '#f8fafc',
                      color: effectiveQuickTime ? '#4338ca' : quickDueDate ? '#92400e' : '#475569',
                      fontSize: '0.74rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.22rem',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span>{effectiveQuickTime ? '🕒' : quickDueDate ? '⏳' : '🕒'}</span>
                    {effectiveQuickTime && (
                      <span dir="ltr">
                        {effectiveQuickTime}
                        {quickEndTime ? `–${quickEndTime}` : ''}
                      </span>
                    )}
                    {quickDueDate && (
                      <span>{effectiveQuickTime ? '• ⏳' : `עד ${shortDue}`}</span>
                    )}
                  </button>
                  {hasQuickSchedule && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickTime('');
                        setQuickEndTime('');
                        setQuickDueDate('');
                        setQuickDueTime('');
                        setQuickTimeDismissed(true);
                      }}
                      aria-label="הסר שעה ויעד"
                      title="הסר שעה ויעד"
                      style={{
                        marginRight: '-10px',
                        marginTop: '-22px',
                        width: '18px',
                        height: '18px',
                        borderRadius: '999px',
                        border: '1px solid #ffffff',
                        background: '#64748b',
                        color: '#ffffff',
                        fontSize: '0.62rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 0,
                        lineHeight: 1,
                        zIndex: 2,
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>
              );
            })()}

            {/* 1-Tap Attachment Button right on Quick-Add Bar! */}
            <button
              type="button"
              onClick={() => {
                setShowQuickAttachTray((prev) => !prev);
                setShowQuickTimePicker(false);
                setShowQuickAssigneeTray(false);
              }}
              title="צרף קובץ או מסמך למשימה מהירה"
              aria-label="צרף קובץ למשימה מהירה"
              style={{
                padding: quickAttachments.length > 0 ? '0.5rem 0.56rem' : '0.5rem 0.52rem',
                borderRadius: '999px',
                border: showQuickAttachTray || quickAttachments.length > 0 ? '1.5px solid #4f46e5' : '1.5px solid #cbd5e1',
                background: quickAttachments.length > 0 ? '#eef2ff' : '#f8fafc',
                color: quickAttachments.length > 0 ? '#4338ca' : '#475569',
                fontSize: '0.78rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.18rem',
                flexShrink: 0,
                whiteSpace: 'nowrap',
              }}
            >
              <span>📎</span>
              {quickAttachments.length > 0 && <span>{quickAttachments.length}</span>}
            </button>

            {/* 1-Tap Assignee Pill on Quick-Add Bar (ONLY in shared calendars when enabled!) */}
            {enableTaskAssignee && sharedMembers.length > 0 && visibility !== 'private' && (
              <button
                type="button"
                onClick={() => {
                  setShowQuickAssigneeTray((prev) => !prev);
                  setShowQuickTimePicker(false);
                  setShowQuickAttachTray(false);
                }}
                title={quickAssignee.userId ? `אחראי: ${quickAssignee.name || 'אני'} (לחץ לשינוי)` : 'שייך אחראי למשימה'}
                aria-label="שייך אחראי למשימה"
                style={{
                  padding: quickAssignee.userId ? '0.5rem 0.58rem' : '0.5rem 0.52rem',
                  borderRadius: '999px',
                  border: showQuickAssigneeTray || quickAssignee.userId ? '1.5px solid #4f46e5' : '1.5px solid #cbd5e1',
                  background: quickAssignee.userId ? '#eef2ff' : '#f8fafc',
                  color: quickAssignee.userId ? '#4338ca' : '#475569',
                  fontSize: '0.76rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.2rem',
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                }}
              >
                <span>👤</span>
                {quickAssignee.userId && (
                  <span>
                    {quickAssignee.userId === currentUserId
                      ? 'אני'
                      : (quickAssignee.name || '').split(' ')[0]}
                  </span>
                )}
              </button>
            )}

            <input
              type="text"
              value={quickText}
              onChange={(e) => {
                setQuickText(e.target.value);
                if (quickTimeDismissed && !e.target.value.trim()) {
                  setQuickTimeDismissed(false);
                }
              }}
              placeholder="משימה מהירה..."
              style={{
                flex: 1,
                minWidth: 0,
                padding: '0.58rem 0.8rem',
                borderRadius: '999px',
                border: '1.5px solid #cbd5e1',
                background: '#f8fafc',
                color: '#0f172a',
                fontSize: '0.85rem',
                outline: 'none',
              }}
            />
            <button
              type="submit"
              disabled={(!quickText.trim() && quickAttachments.length === 0) || quickSaving}
              style={{
                padding: '0.58rem 0.88rem',
                borderRadius: '999px',
                border: 'none',
                background: (quickText.trim() || quickAttachments.length > 0) ? 'linear-gradient(135deg, #4f46e5, #2563eb)' : '#e2e8f0',
                color: (quickText.trim() || quickAttachments.length > 0) ? '#ffffff' : '#94a3b8',
                fontSize: '0.82rem',
                fontWeight: 900,
                cursor: (quickText.trim() || quickAttachments.length > 0) ? 'pointer' : 'default',
                flexShrink: 0,
              }}
            >
              {quickSaving ? '⏳' : 'שלח'}
            </button>
          </form>
        </div>
      )}

      {/* DEDICATED APPLE MOVE EVENT BOTTOM SHEET (Never inflates cards, never teleports on accidental tap!) */}
      {movingEventId && (() => {
        const moveEv = dayEvents.find((e) => e.id === movingEventId);
        if (!moveEv) return null;
        return (
          <CalendarMoveEventSheet
            eventTitle={moveEv.title}
            currentDate={moveEv.date || selectedDate}
            currentLayerId={resolveEventLayerId(moveEv)}
            targetDate={moveTargetDate}
            targetLayerId={moveTargetLayerId}
            layerOptions={onMoveEvent ? moveLayerOptions : []}
            busy={movingBusy}
            onChangeTargetDate={setMoveTargetDate}
            onChangeTargetLayer={setMoveTargetLayerId}
            onConfirm={() => void handleConfirmMoveEvent(moveEv, moveTargetDate, moveTargetLayerId)}
            onClose={() => setMovingEventId(null)}
          />
        );
      })()}
    </div>
  );
};
