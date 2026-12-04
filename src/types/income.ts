/**
 * Standalone Income Engine (`IncomeEngine`) — Core Data Types (ADR-021)
 * 100% Decoupled from Finance/Expenses (Rule 16).
 * Works independently for personal/household income OR collaboratively with partners/businesses.
 */

export type IncomeCategory =
  | 'salary'
  | 'rental'
  | 'business'
  | 'refund'
  | 'allowance'
  | 'investment'
  | 'gift'
  | 'other';

export type IncomeStatus = 'received' | 'expected';

export type IncomePaymentMethod =
  | 'bank_transfer'
  | 'bit_paybox'
  | 'cash'
  | 'check'
  | 'credit'
  | 'other';

export interface IncomeRecord {
  id: string;
  spaceId: string;
  amount: number;
  /** Who paid / where the income came from (e.g. employer, tenant, client) */
  source: string;
  /** YYYY-MM-DD */
  date: string;
  category: IncomeCategory;
  paymentMethod: IncomePaymentMethod;
  status: IncomeStatus;
  /** Who received the funds ('shared_account' or a member userId) */
  receivedById: string;
  receivedByName: string;
  /** Optional recurring monthly marker (Phase 2 calendar & auto-reminder hook) */
  isRecurring?: boolean;
  recurringDayOfMonth?: number;
  notes?: string;
  /** Native Firebase Storage URL (Zero Base64 — Rule 21) */
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  /** Global Privacy Rule (Rule 20): open to all space members by default */
  visibility: 'open_all' | 'restricted';
  allowedPartners?: string[];
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt?: string;
  /** Transparent soft-delete audit trail */
  deletedAt?: string;
  deletedBy?: string;
  deletedByName?: string;
}

export const INCOME_CATEGORY_META: Record<
  IncomeCategory,
  { label: string; icon: string; color: string; bg: string }
> = {
  salary: { label: 'משכורת', icon: '💼', color: '#047857', bg: '#ecfdf5' },
  rental: { label: 'שכירות', icon: '🏠', color: '#0369a1', bg: '#f0f9ff' },
  business: { label: 'מכירה / לקוח', icon: '🧾', color: '#4338ca', bg: '#eef2ff' },
  refund: { label: 'החזר / זיכוי', icon: '↩️', color: '#0f766e', bg: '#f0fdfa' },
  allowance: { label: 'קצבה / מזונות', icon: '👨‍👩‍👧', color: '#7c3aed', bg: '#f5f3ff' },
  investment: { label: 'השקעה / דיבידנד', icon: '📈', color: '#b45309', bg: '#fffbeb' },
  gift: { label: 'מתנה / מענק', icon: '🎁', color: '#be185d', bg: '#fdf2f8' },
  other: { label: 'הכנסה אחרת', icon: '💵', color: '#334155', bg: '#f8fafc' },
};

export const INCOME_PAYMENT_METHOD_META: Record<
  IncomePaymentMethod,
  { label: string; icon: string }
> = {
  bank_transfer: { label: 'העברה בנקאית', icon: '🏦' },
  bit_paybox: { label: 'ביט / פייבוקס', icon: '📱' },
  cash: { label: 'מזומן', icon: '💵' },
  check: { label: 'צ׳ק', icon: '📝' },
  credit: { label: 'כרטיס אשראי', icon: '💳' },
  other: { label: 'אחר', icon: '✨' },
};

export interface MonthlyIncomeSummary {
  receivedTotal: number;
  expectedTotal: number;
  grandTotal: number;
  receivedCount: number;
  expectedCount: number;
  /** Optional puzzle-piece integration when Finance is also active */
  monthlyExpenses?: number;
  netCashflow?: number;
}
