/**
 * Decoupled Bridge: Finance / Settlements Engine -> Central Calendar Event Ledger (ADR-018, Rule 16).
 * Keeps financial math 100% separate from Calendar UI: whenever an expense or payment transfer is recorded
 * inside a Space with `smart_calendar` enabled, a clean timestamped entry with a direct receipt link
 * is automatically logged into that Space's calendar.
 */

import { createCalendarEvent } from './calendarService';
import { toYMD } from '@/utils/calendarCustodyEngine';

export interface FinanceCalendarLogInput {
  spaceId: string;
  title: string;
  amount: number;
  type?: 'expense' | 'income' | 'transfer';
  category?: string;
  date?: string; // YYYY-MM-DD (defaults to today)
  actorId: string;
  actorName: string;
  invoiceId?: string;
  receiptUrl?: string;
  notes?: string;
}

export async function logFinanceEventToSpaceCalendar(input: FinanceCalendarLogInput): Promise<void> {
  if (!input.spaceId || !input.actorId) return;
  try {
    const now = new Date();
    const ymd =
      input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
        ? input.date
        : toYMD(now);
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const formattedAmount = Number(input.amount || 0).toLocaleString('he-IL');
    const isIncome = input.type === 'income';
    const isTransfer = input.type === 'transfer';
    const desc = input.title?.trim() || input.category?.trim() || (isIncome ? 'הכנסה' : isTransfer ? 'העברה' : 'הוצאה / תשלום');

    const icon = isIncome ? '💵' : isTransfer ? '🔄' : '💸';
    const verb = isIncome ? 'קיבל' : isTransfer ? 'העביר' : 'שילם';
    const catLabel = isIncome ? 'הכנסה / גבייה' : isTransfer ? 'העברה בין שותפים' : 'תשלום / הוצאה';

    await createCalendarEvent(input.spaceId, {
      title: `${icon} ${input.actorName} ${verb} ${formattedAmount} ₪ — ${desc}`,
      date: ymd,
      time: `${hh}:${mm}`,
      category: 'general',
      customCategoryIcon: icon,
      customCategoryLabel: catLabel,
      visibility: 'shared',
      childIds: 'all',
      completed: true,
      notes: input.notes || undefined,
      createdBy: input.actorId,
      createdByName: input.actorName,
      linkedEntityType: 'invoice',
      linkedEntityId: input.invoiceId,
      linkedReceiptUrl: input.receiptUrl || undefined,
      spaceMembersOnly: true,
    });
  } catch (err) {
    // Non-blocking: never interfere with primary invoice persistence
    console.warn('[CalendarLedgerBridge] Failed to log finance event to calendar:', err);
  }
}
