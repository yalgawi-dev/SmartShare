export type BusinessCategoryId =
  | 'barber_beauty'
  | 'fitness_trainer'
  | 'nutrition_health'
  | 'private_tutor'
  | 'therapy_wellness'
  | 'consulting'
  | 'other';

export interface BusinessCategoryOption {
  id: BusinessCategoryId;
  label: string;
  icon: string;
  defaultServices: Array<{ name: string; durationMinutes: number; price: number }>;
}

export const BUSINESS_CATEGORIES: BusinessCategoryOption[] = [
  {
    id: 'barber_beauty',
    label: 'מספרה / טיפוח ויופי',
    icon: '💈',
    defaultServices: [
      { name: 'תספורת', durationMinutes: 30, price: 80 },
      { name: 'תספורת + זקן', durationMinutes: 45, price: 110 },
    ],
  },
  {
    id: 'fitness_trainer',
    label: 'מאמן כושר / פילאטיס',
    icon: '🏋️',
    defaultServices: [
      { name: 'אימון אישי', durationMinutes: 60, price: 200 },
      { name: 'פגישת אבחון ובניית תוכנית', durationMinutes: 45, price: 150 },
    ],
  },
  {
    id: 'nutrition_health',
    label: 'דיאטנית / תזונה ובריאות',
    icon: '🥗',
    defaultServices: [
      { name: 'פגישת ייעוץ ראשונית', durationMinutes: 60, price: 300 },
      { name: 'פגישת מעקב', durationMinutes: 30, price: 180 },
    ],
  },
  {
    id: 'private_tutor',
    label: 'מורה פרטי / שיעורים',
    icon: '📚',
    defaultServices: [
      { name: 'שיעור פרטי', durationMinutes: 60, price: 160 },
      { name: 'מרתון הכנה למבחן', durationMinutes: 90, price: 220 },
    ],
  },
  {
    id: 'therapy_wellness',
    label: 'טיפול / קליניקה / עיסוי',
    icon: '🧘',
    defaultServices: [
      { name: 'פגישה טיפולית', durationMinutes: 50, price: 320 },
    ],
  },
  {
    id: 'consulting',
    label: 'ייעוץ עסקי / משפטי / פיננסי',
    icon: '💼',
    defaultServices: [
      { name: 'פגישת ייעוץ', durationMinutes: 45, price: 350 },
    ],
  },
  {
    id: 'other',
    label: 'בעל מקצוע אחר',
    icon: '✨',
    defaultServices: [
      { name: 'פגישה / שירות', durationMinutes: 45, price: 150 },
    ],
  },
];

export interface BookingService {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
  description?: string;
  active: boolean;
}

export interface DayTimeRange {
  start: string; // "09:00"
  end: string;   // "13:00"
}

export interface WorkingDayHours {
  enabled: boolean;
  start: string; // "09:00"
  end: string;   // "18:00"
  /** Unlimited breaks during the day (e.g. lunch 13:00-14:00, errands 16:30-17:00) */
  breaks?: DayTimeRange[];
  /** Legacy split shifts support (still respected if present) */
  shifts?: DayTimeRange[];
}

export type HolidayMode = 'close_major' | 'open_all';

/** Smart gap-prevention policy for customer self-booking */
export type BookingGapPolicy = 'smart_gap_free' | 'tight_cluster' | 'flexible';

export interface HolidayOverrideRule {
  mode: 'closed' | 'custom' | 'regular';
  start?: string;
  end?: string;
}

export interface BookingStaffMember {
  id: string;
  name: string;
  role?: string;
  phone?: string;
  active: boolean;
  /** True when this member acts as a temporary substitute on selected days */
  isSubstitute?: boolean;
}

export interface BookingSpecialDate {
  id: string;
  date: string;      // YYYY-MM-DD (start date)
  endDate?: string;  // Optional YYYY-MM-DD for multi-day vacation ranges
  label: string;     // e.g. "חופשה", "ערב חג", "יום מיוחד"
  closed: boolean;
  start?: string;    // Custom start if not closed
  end?: string;      // Custom end if not closed
  /** Optional substitute provider name covering this special date */
  substituteStaffName?: string;
}

/** 0 = Sunday ... 6 = Saturday */
export type WeeklyWorkingHours = Record<string, WorkingDayHours>;

export interface BookingBusinessProfile {
  slug: string;
  spaceId: string;
  ownerId: string;
  businessName: string;
  /** Optional business logo or provider portrait (Firebase Storage URL, zero Base64) */
  logoUrl?: string;
  category: BusinessCategoryId;
  /** Optional custom profession label when user enters their own profession */
  customCategoryLabel?: string;
  tagline: string;
  address: string;
  phone: string;
  whatsapp: string;
  websiteUrl?: string;
  accentColor: string;
  services: BookingService[];
  /** Optional multi-staff / substitute providers (hidden automatically for solo owners!) */
  staffMembers?: BookingStaffMember[];
  workingHours: WeeklyWorkingHours;
  holidayMode?: HolidayMode;
  /** Per-holiday granular overrides keyed by Hebrew holiday name (e.g. "ראש השנה", "חנוכה", "ערב פסח") */
  holidayRules?: Record<string, HolidayOverrideRule>;
  /** Custom default hours for holiday eves (default 09:00-13:30) */
  holidayEveHours?: DayTimeRange;
  specialDates?: BookingSpecialDate[];
  bufferMinutes: number;
  /** Prevents dead unbookable gaps between appointments (default: 'smart_gap_free') */
  gapPolicy?: BookingGapPolicy;
  /** Whether default service prices are shown publicly on `/b/[slug]` (default: true) */
  showPricesPublicly?: boolean;
  requireApproval: boolean;
  bookingAccess: 'public' | 'approved_only';
  cancellationHours: number;
  cancellationPolicy: string;
  depositNote: string;
  liveDelayMinutes: number;
  liveDelayUpdatedAt: number | null;
  isPublicListed: boolean;
  updatedAt: number;
}

export type AppointmentStatus = 'confirmed' | 'pending' | 'cancelled' | 'completed' | 'no_show' | 'blocked';
export type AppointmentPaymentStatus = 'unpaid' | 'partial' | 'paid';
export type AppointmentPaymentMethod = 'bit' | 'paybox' | 'cash' | 'transfer' | 'card';

export interface BookingAppointment {
  id: string;
  spaceId: string;
  slug: string;
  ownerId: string;
  serviceId: string;
  serviceName: string;
  staffId?: string;
  staffName?: string;
  durationMinutes: number;
  price: number;
  date: string;      // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  status: AppointmentStatus;
  paymentStatus?: AppointmentPaymentStatus;
  paidAmount?: number;
  paymentMethod?: AppointmentPaymentMethod;
  cancelReason?: string;
  cancelledBy?: 'owner' | 'client';
  cancelledByName?: string;
  cancelledAt?: number;
  cancellationAck?: {
    acknowledgedBy: 'owner' | 'client';
    acknowledgedByName: string;
    acknowledgedAt: number;
  };
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  notes?: string;
  source: 'public_link' | 'embed' | 'manual';
  createdAt: number;
  updatedAt: number;
}

export interface BookingWaitlistEntry {
  id: string;
  spaceId: string;
  slug: string;
  ownerId: string;
  serviceId: string;
  serviceName: string;
  preferredDate: string; // YYYY-MM-DD
  preferredWindow: 'morning' | 'noon' | 'evening' | 'any';
  clientName: string;
  clientPhone: string;
  notes?: string;
  status: 'waiting' | 'offered' | 'booked' | 'dismissed';
  createdAt: number;
}

export interface CrmClient {
  id: string;
  spaceId: string;
  ownerId: string;
  name: string;
  phone: string;
  email?: string;
  notes?: string;
  tags?: string[];
  /** Personal per-service price overrides (keyed by serviceId) — overrides service default price privately */
  customPrices?: Record<string, number>;
  totalVisits: number;
  lastVisitDate?: string;
  createdAt: number;
  updatedAt: number;
}

export type ClientRoomItemType = 'task' | 'summary' | 'note' | 'file';

export interface ClientRoomAttachment {
  url: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
}

export interface ClientRoomItem {
  id: string;
  roomId: string;
  spaceId: string;
  clientPhone: string;
  type: ClientRoomItemType;
  title: string;
  body?: string;
  dueDate?: string; // Optional YYYY-MM-DD
  completed?: boolean;
  completedAt?: number;
  completedByName?: string;
  pinned?: boolean;
  attachment?: ClientRoomAttachment;
  authorRole: 'owner' | 'client';
  authorName: string;
  createdAt: number;
  updatedAt: number;
}

/**
 * Resolves the effective price for a client & service (Single Source of Truth):
 * Personal client price ALWAYS overrides the service default price.
 */
export function resolveClientServicePrice(
  service: Pick<BookingService, 'id' | 'price'>,
  customPrices?: Record<string, number>
): { price: number; isCustom: boolean } {
  const custom = customPrices?.[service.id];
  if (typeof custom === 'number' && Number.isFinite(custom) && custom >= 0) {
    return { price: custom, isCustom: true };
  }
  return { price: Number(service.price) || 0, isCustom: false };
}

export const DEFAULT_WEEKLY_HOURS: WeeklyWorkingHours = {
  '0': { enabled: true, start: '09:00', end: '18:00' },  // א׳
  '1': { enabled: true, start: '09:00', end: '18:00' },  // ב׳
  '2': { enabled: true, start: '09:00', end: '18:00' },  // ג׳
  '3': { enabled: true, start: '09:00', end: '18:00' },  // ד׳
  '4': { enabled: true, start: '09:00', end: '18:00' },  // ה׳
  '5': { enabled: true, start: '09:00', end: '13:30' },  // ו׳
  '6': { enabled: false, start: '09:00', end: '13:00' }, // ש׳
};

export function createDefaultBookingProfile(params: {
  spaceId: string;
  ownerId: string;
  businessName: string;
  category?: BusinessCategoryId;
  phone?: string;
}): BookingBusinessProfile {
  const cat = BUSINESS_CATEGORIES.find((c) => c.id === params.category) || BUSINESS_CATEGORIES[0];
  const shortSuffix = params.spaceId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toLowerCase() || Math.random().toString(36).slice(2, 8);
  const slug = `biz-${shortSuffix}`;

  return {
    slug,
    spaceId: params.spaceId,
    ownerId: params.ownerId,
    businessName: params.businessName || 'העסק שלי',
    category: cat.id,
    tagline: 'קביעת תור מהירה ונוחה בלחיצת כפתור',
    address: '',
    phone: params.phone || '',
    whatsapp: params.phone || '',
    websiteUrl: '',
    accentColor: '#0f172a',
    services: cat.defaultServices.map((s, idx) => ({
      id: `srv_${idx + 1}_${Date.now().toString(36)}`,
      name: s.name,
      durationMinutes: s.durationMinutes,
      price: s.price,
      active: true,
    })),
    workingHours: { ...DEFAULT_WEEKLY_HOURS },
    holidayMode: 'close_major',
    specialDates: [],
    bufferMinutes: 0,
    gapPolicy: 'smart_gap_free',
    showPricesPublicly: true,
    requireApproval: false,
    bookingAccess: 'public',
    cancellationHours: 12,
    cancellationPolicy: 'ניתן לבטל או לשנות תור עד 12 שעות מראש ללא עלות.',
    depositNote: '',
    liveDelayMinutes: 0,
    liveDelayUpdatedAt: null,
    isPublicListed: true,
    updatedAt: Date.now(),
  };
}
