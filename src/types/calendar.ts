/**
 * SmartCalendar Standalone Add-on — Core Data Types
 * Supports:
 * - Phase 1: Parenting & Divorce Management (Solo or Shared mode) + General Calendar
 * - Phase 2 (Reserved): Pro Booking & Client Hub ('pro_booking')
 */

export type CalendarMode = 'parenting' | 'general' | 'pro_booking';

export type ParentRole = 'parent_a' | 'parent_b';

export interface CalendarParent {
  role: ParentRole;
  name: string;
  userId?: string;
  birthDate?: string; // YYYY-MM-DD
  color: string;
  phone?: string;
  avatarUrl?: string; // Native Blob WebP avatar URL
}

export interface CalendarChild {
  id: string;
  name: string;
  birthDate?: string; // YYYY-MM-DD
  color: string;
  emoji?: string;
  avatarUrl?: string; // Shared fallback WebP URL
  avatarByUser?: Record<string, string>; // Per-parent private photo so Dad & Mom each see their own favorite photo!
  idNumber?: string; // ת.ז. (strictly protected by Space memberIds firestore.rules)
  phone?: string; // For 1-tap call / WhatsApp / kid-friendly daily updates
  notifyEnabled?: boolean;
  hmo?: string; // קופת חולים
  doctorName?: string;
  doctorPhone?: string;
  allergies?: string; // אלרגיות / רגישויות / תרופות
  schoolName?: string; // גן / בית ספר
  teacherContact?: string; // שם מורה / גננת / מטפלת
  teacherPhone?: string; // טלפון מורה / גננת / מטפלת
  clothingSize?: string; // מידת בגדים
  shoeSize?: string; // מידת נעליים
  notes?: string;
  vaultFolderId?: string; // Auto-linked Vault folder under 'מסמכי ילדים' shelf
}

export type CustodyPresetId =
  | 'primary_midweek_alt_wknd'
  | 'primary_alt_wknd'
  | 'equal_2_2_3'
  | 'equal_2_2_5_5'
  | 'equal_alt_weeks'
  | 'custom';

export type WeekendCycleType = '1_1' | '1_2' | '2_1' | 'fixed' | 'custom';

export interface CustodyPattern {
  preset: CustodyPresetId;
  /** Default weekday assignment (0 = Sunday .. 6 = Saturday) */
  weekdayAssignments: Record<number, ParentRole>;
  /** Whether weekends (Fri-Sat) alternate every week (legacy boolean kept for backwards compatibility) */
  weekendAlternating: boolean;
  /** Visual weekend cycle ratio: 1:1, 1:2, 2:1, fixed, or custom X:Y */
  weekendCycle?: WeekendCycleType;
  /** Custom weekend cycle: consecutive weekends with anchor parent (1..8) */
  customWeekendAnchorCount?: number;
  /** Custom weekend cycle: consecutive weekends with the other parent (1..8) */
  customWeekendOtherCount?: number;
  /** Reference Friday/Saturday anchor date (YYYY-MM-DD) */
  weekendAnchorDate: string;
  /** Which parent has the weekend on weekendAnchorDate */
  weekendAnchorParent: ParentRole;
  /** Default handover time displayed in kid/parent summaries (e.g. "16:00") */
  handoverTime?: string;
}

export interface SchoolBreakSegment {
  id: string;
  label?: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  assignedParent: ParentRole | 'regular';
}

export interface SchoolBreakItem {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  assignedParent: ParentRole | 'split' | 'regular';
  /** Custom sub-periods when assignedParent === 'split' (e.g., חג ראשון / חג שני, חצי ראשון / חצי שני, טיולים) */
  segments?: SchoolBreakSegment[];
  /** Canonical holiday series key (e.g. 'pesach', 'sukkot', 'summer') for automatic multi-year rotation */
  seriesKey?: string;
  /** Academic/holiday year bucket (e.g. '2026-2027', '2027-2028', '2028-2029') */
  schoolYear?: string;
  /** If true, automatically alternates Parent A <-> Parent B every subsequent year (default false for Summer Break) */
  rotateYearly?: boolean;
  /** If true, this year's edit is a one-time exception/waiver and does NOT alter future years' automatic rotation */
  isOneTimeOverride?: boolean;
  isCustom?: boolean;
  notes?: string;
}

export type SpecialPeriodCategory =
  | 'war'
  | 'reserve_duty'
  | 'quarantine'
  | 'medical'
  | 'travel'
  | 'other';

export interface SpecialPeriodItem {
  id: string;
  title: string;
  category: SpecialPeriodCategory;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  /** Optional temporary host parent override during the emergency/special period */
  overrideParent?: ParentRole;
  childIds: string[] | 'all';
  /** Optional parent assignment when an event specifically belongs to Parent A or Parent B */
  assignedParent?: ParentRole;
  /** Optional universal person tag (works in ALL calendars: Personal, Kids Layers, Work, Co-Parenting!) */
  taggedPersonId?: string;
  taggedPersonName?: string;
  taggedPersonAvatar?: string;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt: string;
  /** When true, prompts other shared layer members with an interactive 1-tap confirmation popup + Push */
  requireConfirmation?: boolean;
  /** Live confirmation responses from partners/children on shared calendar events */
  confirmations?: Array<{
    userId: string;
    name: string;
    status: 'accepted' | 'declined';
    note?: string;
    respondedAt: string;
  }>;
  /** On-demand urgent popup alert sent by a member with highlighted change notice (e.g. "השיעור הוקדם לשעה 15:00") */
  urgentAlert?: {
    id: string;
    highlight: string;
    sentBy: string;
    sentByName: string;
    sentAt: string;
    pushDeliveredCount?: number;
    ackedBy?: Array<{ userId: string; name: string; ackedAt: string }>;
  };
  /** Soft-delete audit trail for shared calendars (so partners always know who deleted what & when) */
  deletedAt?: string;
  deletedBy?: string;
  /**
   * Read-Only Mirror metadata for appointments synced from Booking Engine (`📅 תורים` layer).
   * Strictly non-editable locally (Single Source of Truth — changes/cancellations go through `/api/booking/my-bookings`).
   */
  syncedBooking?: {
    appointmentId: string;
    slug: string;
    spaceId?: string;
    businessName: string;
    serviceName: string;
    isOwnerBooking?: boolean;
    clientName?: string;
    clientPhone?: string;
    notes?: string;
    address?: string;
    whatsapp?: string;
    phone?: string;
    liveDelayMinutes?: number;
    price?: number;
  };
  deletedByName?: string;
  /** Optional deep-link back to a financial record (invoice / receipt / settlement) logged automatically */
  linkedEntityType?: 'invoice' | 'settlement';
  linkedEntityId?: string;
  linkedReceiptUrl?: string;
  /** If true, hidden from external Calendar-Only Guests (only visible to full Space Members!) */
  spaceMembersOnly?: boolean;
  /** Kids/Teens Pro gamification metadata (Anti-cheat parent verification + smart XP weights) */
  kidsXpValue?: number;
  /** Actual XP awarded when approved (includes 2x XP boost when active!) */
  kidsXpAwarded?: number;
  kidsUsedDoubleXp?: boolean;
  kidsCompletionStatus?: 'pending_parent' | 'approved' | 'rejected';
  kidsSubmittedBy?: string;
  kidsSubmittedByName?: string;
  kidsSubmittedAt?: string;
  kidsProofUrl?: string;
  /** Optional rich media & document attachments (WebP images, cloud-compressed videos, voice notes, PDF/DWF/Office docs) */
  attachments?: CalendarEventAttachment[];
}

export type SwapRequestType = 'one_time' | 'two_way' | 'shift_forward';

export interface SwapRequestItem {
  id: string;
  type: SwapRequestType;
  targetDate: string;      // YYYY-MM-DD
  endDate?: string;        // Optional multi-day range (e.g. Fri-Sat weekend)
  returnDate?: string;     // For 'two_way' give-and-take swap
  returnEndDate?: string;
  fromParent: ParentRole;
  toParent: ParentRole;
  childIds: string[] | 'all';
  /** Optional parent assignment when an event specifically belongs to Parent A or Parent B */
  assignedParent?: ParentRole;
  /** Optional universal person tag (works in ALL calendars: Personal, Kids Layers, Work, Co-Parenting!) */
  taggedPersonId?: string;
  taggedPersonName?: string;
  taggedPersonAvatar?: string;
  reason?: string;
  status: 'pending' | 'approved' | 'declined' | 'recorded_solo';
  requestedBy: string;
  requestedByName: string;
  respondedBy?: string;
  respondedAt?: string;
  responseNote?: string;
  createdAt: string;
}

export type CalendarEventCategory =
  | 'task'
  | 'meeting'
  | 'note'
  | 'doctor'
  | 'school'
  | 'activity'
  | 'general';

export type CalendarEventVisibility = 'shared' | 'private';

export interface CustomCalendarCategory {
  id: string;
  label: string;
  icon: string;
  color: string;
}

export type CalendarEventPriority = 'urgent' | 'high' | 'normal';

export interface CalendarPersonProfile {
  id: string;
  name: string;
  avatarUrl?: string;
  emoji?: string;
  color?: string;
  /** Optional link to an existing Co-Parenting child ID so photos stay synced without duplication */
  sourceChildId?: string;
  createdAt: string;
}

export interface CalendarEventAttachment {
  id: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  name: string;
  url: string;
  thumbnailUrl?: string;
  mimeType?: string;
  sizeBytes?: number;
  durationSec?: number;
  /** Optional link to an existing Space Vault document (zero duplicate storage!) */
  vaultDocId?: string;
}

export interface CalendarEventItem {
  id: string;
  /** Origin layer/space ID (e.g. 'layer:<standaloneLayerId>' or spaceId) */
  spaceId?: string;
  title: string;
  date: string;       // YYYY-MM-DD
  time?: string;      // HH:mm
  endTime?: string;   // HH:mm
  /** Minutes before event start to trigger active reminder alert (e.g. 0, 15, 30, 60, 1440; null = disabled) */
  reminderMinutesBefore?: number | null;
  category: CalendarEventCategory;
  /** Optional custom category label & icon when user defines their own category */
  customCategoryLabel?: string;
  customCategoryIcon?: string;
  /** 'shared' = visible to space members; 'private' = stored in user's private collection (ONLY creator sees!) */
  visibility?: CalendarEventVisibility;
  /** Task completion checkbox state */
  completed?: boolean;
  priority?: CalendarEventPriority;
  childIds: string[] | 'all';
  /** Optional parent assignment when an event specifically belongs to Parent A or Parent B */
  assignedParent?: ParentRole;
  /** Optional universal person tag (works in ALL calendars: Personal, Kids Layers, Work, Co-Parenting!) */
  taggedPersonId?: string;
  taggedPersonName?: string;
  taggedPersonAvatar?: string;
  /** Shared calendar task execution assignee ('all' or specific partner userId — distinct from taggedPerson!) */
  assigneeUserId?: string;
  assigneeName?: string;
  assigneeAvatar?: string;
  /** Optional target deadline ("עד מתי לסיים") — completely omitted if user didn't set one */
  dueDate?: string;   // YYYY-MM-DD
  dueTime?: string;   // HH:mm
  /** Set when an incomplete task was auto-rolled over from an earlier date */
  rolledOverFromDate?: string; // YYYY-MM-DD
  location?: string;
  driverParent?: ParentRole | 'both';
  pickupParent?: ParentRole | 'both';
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt: string;
  /** When true, prompts other shared layer members with an interactive 1-tap confirmation popup + Push */
  requireConfirmation?: boolean;
  /** Live confirmation responses from partners/children on shared calendar events */
  confirmations?: Array<{
    userId: string;
    name: string;
    status: 'accepted' | 'declined';
    note?: string;
    respondedAt: string;
  }>;
  /** On-demand urgent popup alert sent by a member with highlighted change notice (e.g. "השיעור הוקדם לשעה 15:00") */
  urgentAlert?: {
    id: string;
    highlight: string;
    sentBy: string;
    sentByName: string;
    sentAt: string;
    pushDeliveredCount?: number;
    ackedBy?: Array<{ userId: string; name: string; ackedAt: string }>;
  };
  /** Soft-delete audit trail for shared calendars (so partners always know who deleted what & when) */
  deletedAt?: string;
  deletedBy?: string;
  /**
   * Read-Only Mirror metadata for appointments synced from Booking Engine (`📅 תורים` layer).
   * Strictly non-editable locally (Single Source of Truth — changes/cancellations go through `/api/booking/my-bookings`).
   */
  syncedBooking?: {
    appointmentId: string;
    slug: string;
    spaceId?: string;
    businessName: string;
    serviceName: string;
    isOwnerBooking?: boolean;
    clientName?: string;
    clientPhone?: string;
    notes?: string;
    address?: string;
    whatsapp?: string;
    phone?: string;
    liveDelayMinutes?: number;
    price?: number;
  };
  deletedByName?: string;
  /** Optional deep-link back to a financial record (invoice / receipt / settlement) logged automatically */
  linkedEntityType?: 'invoice' | 'settlement';
  linkedEntityId?: string;
  linkedReceiptUrl?: string;
  /** If true, hidden from external Calendar-Only Guests (only visible to full Space Members!) */
  spaceMembersOnly?: boolean;
  /** Kids/Teens Pro gamification metadata (Anti-cheat parent verification + smart XP weights) */
  kidsXpValue?: number;
  /** Actual XP awarded when approved (includes 2x XP boost when active!) */
  kidsXpAwarded?: number;
  kidsUsedDoubleXp?: boolean;
  kidsCompletionStatus?: 'pending_parent' | 'approved' | 'rejected';
  kidsSubmittedBy?: string;
  kidsSubmittedByName?: string;
  kidsSubmittedAt?: string;
  kidsProofUrl?: string;
  /** Optional rich media & document attachments (WebP images, cloud-compressed videos, voice notes, PDF/DWF/Office docs) */
  attachments?: CalendarEventAttachment[];
}

export type ActivityPaymentArrangement =
  | 'split_50_50'
  | 'custom_percent'
  | 'parent_a_only'
  | 'parent_b_only'
  | 'alternating_activities';

export interface KidActivityItem {
  id: string;
  title: string;
  childId: string;
  daysOfWeek: number[]; // 0=Sun .. 6=Sat
  time?: string;
  location?: string;
  driverParent?: ParentRole | 'custody_parent';
  paymentArrangement: ActivityPaymentArrangement;
  monthlyCost?: number;
  parentAPercent?: number;
  notes?: string;
}

export interface AlimonyPaymentRecord {
  paidAt: string;
  amount?: number;
  markedBy: string;
  markedByName?: string;
  receiptUrl?: string;
  confirmedAt?: string;
  confirmedBy?: string;
  confirmedByName?: string;
  note?: string;
}

export interface AlimonyConfig {
  enabled: boolean;
  payingParent: ParentRole;
  monthlyAmount?: number;
  dueDayOfMonth: number; // 1..28
  notes?: string;
  /** Keyed by YYYY-MM */
  paidMonths: Record<string, AlimonyPaymentRecord>;
}

export interface HandoverBagItem {
  id: string;
  label: string;
  childId?: string;
  checked?: boolean;
}

export interface SmartCalendarConfig {
  mode: CalendarMode;
  /** Solo mode lets a single divorced parent record everything immediately without waiting for the other parent */
  isSoloMode: boolean;
  parents: {
    parent_a: CalendarParent;
    parent_b: CalendarParent;
  };
  children: CalendarChild[];
  custodyPattern: CustodyPattern;
  schoolBreaks: SchoolBreakItem[];
  specialPeriods: SpecialPeriodItem[];
  activities: KidActivityItem[];
  alimony: AlimonyConfig;
  handoverBag: HandoverBagItem[];
  customCategories?: CustomCalendarCategory[];
  updatedAt?: string;
}

export interface DayCustodyResolution {
  date: string;
  /** Dominant parent if all kids are together, or 'split' if kids are divided */
  overallParent: ParentRole | 'split';
  /** Per-child (or 'all') host parent resolution */
  byChild: Record<string, ParentRole>;
  /** Source of the custody assignment for transparency */
  source: 'pattern' | 'swap' | 'school_break' | 'special_period';
  activeSpecialPeriod?: SpecialPeriodItem;
  activeSchoolBreak?: SchoolBreakItem;
  appliedSwaps: SwapRequestItem[];
}
