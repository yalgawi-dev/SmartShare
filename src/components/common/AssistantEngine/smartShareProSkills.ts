/**
 * SmartShare Unified Apple-Style Engine Registry (Rules 2, 4, 13, 16).
 *
 * Registers the 4 complete, self-contained LEGO Domain Engines (App Intents) + Daily Executive Briefing:
 *  1. `calendar_engine`       — list | create | update | toggle_done | delete
 *  2. `booking_engine`        — list_appointments | block_time | cancel_appointment | list_clients | client_room_add
 *  3. `finance_rental_engine` — finance_summary | missing_invoices | list_expenses | rental_status
 *  4. `vault_engine`          — search | list_folder | create_folder
 *  5. `executive_daily_briefing` — 1-shot morning overview across all domains
 */

import { agentActionRegistry } from './assistantActionRegistry';
import { fetchVisibleRentalLedgers, findAccessibleSpaces } from './engines/engineHelpers';
import { registerCalendarEngineSkill } from './engines/calendarEngineSkill';
import { registerBookingEngineSkill } from './engines/bookingEngineSkill';
import { registerFinanceRentalEngineSkill } from './engines/financeRentalEngineSkill';
import { registerVaultEngineSkill } from './engines/vaultEngineSkill';
import { isAppointmentUpcoming, toLocalIsoDate } from '@/utils/bookingSlots';
import type { BookingAppointment } from '@/types/booking';

let proSkillsRegistered = false;

export function registerSmartShareProSkills(): void {
  if (proSkillsRegistered) return;
  proSkillsRegistered = true;

  // Register all 4 Unified Core LEGO Domain Engines
  registerCalendarEngineSkill();
  registerBookingEngineSkill();
  registerFinanceRentalEngineSkill();
  registerVaultEngineSkill();

  // Register Executive Daily Briefing (Cross-Domain 1-Shot Overview)
  agentActionRegistry.register({
    schema: {
      name: 'executive_daily_briefing',
      description:
        'תדרוך בוקר / תמונת מצב מרוכזת של כל המרחבים של המשתמש בבת אחת: תורים להיום, תשלומי שכירות ממתינים לאישור, והוצאות שממתינות לחשבונית מס.',
      riskLevel: 'low',
      requiresConfirmation: false,
      parameters: {},
    },
    execute: async (_params, ctx) => {
      const bullets: string[] = [];
      const now = new Date();
      const todayIso = toLocalIsoDate(now);

      const bookingSpaces = findAccessibleSpaces(
        ctx,
        (s) => s.templateId === 'booking_studio' || (Array.isArray(s.features) && s.features.includes('booking_studio'))
      );
      if (bookingSpaces.length > 0) {
        try {
          const res = await fetch(`/api/booking/appointments?spaceId=${encodeURIComponent(bookingSpaces[0].id)}`, { cache: 'no-store' });
          const data = await res.json();
          const appts: BookingAppointment[] = Array.isArray(data?.appointments) ? data.appointments : [];
          const todayUpcoming = appts.filter(
            (a) => a.status !== 'blocked' && a.date === todayIso && isAppointmentUpcoming(a.date, a.endTime, a.startTime, a.status, now)
          );
          bullets.push(
            todayUpcoming.length > 0
              ? `📅 תורים היום (${bookingSpaces[0].title}): ${todayUpcoming.length} תורים (הבא ב-${todayUpcoming[0].startTime} עם ${todayUpcoming[0].clientName}).`
              : `📅 תורים היום (${bookingSpaces[0].title}): אין תורים נוספים להיום.`
          );
        } catch {}
      }

      const rentalSpaces = findAccessibleSpaces(ctx, (s) => s.templateId === 'rental');
      if (rentalSpaces.length > 0) {
        const ledgers = await fetchVisibleRentalLedgers(rentalSpaces[0], ctx.user?.id);
        let dueCount = 0;
        let dueSum = 0;
        ledgers.forEach((l) => {
          (l.milestones || []).forEach((ms) => {
            if (ms.dueDate && ms.status !== 'paid' && ms.dueDate <= todayIso) {
              const rem = Math.max(0, (Number(ms.amount) || 0) - (Number(ms.paidAmount) || 0));
              if (rem > 0) {
                dueCount += 1;
                dueSum += rem;
              }
            }
          });
        });
        bullets.push(
          dueCount > 0
            ? `🏘️ שכירות ונכסים: ${dueCount} תשלומים ממתינים לאישור (סה״כ ₪${dueSum.toLocaleString('he-IL')}).`
            : `🏘️ שכירות ונכסים: כל הגבייה עדכנית ומאוזנת.`
        );
      }

      const finSpaces = findAccessibleSpaces(ctx, (s) => Array.isArray(s.features) && s.features.includes('finance'));
      let missingInvCount = 0;
      finSpaces.forEach((sp: any) => {
        (sp.invoices || []).forEach((inv: any) => {
          if (
            inv &&
            inv.isActive !== false &&
            inv.type !== 'income' &&
            inv.type !== 'transfer' &&
            inv.type !== 'settlement' &&
            !inv.hasAttachment &&
            !inv.attachmentUrl
          ) {
            missingInvCount += 1;
          }
        });
      });
      if (finSpaces.length > 0) {
        bullets.push(
          missingInvCount > 0
            ? `🧾 חשבוניות מס: ${missingInvCount} הוצאות עדיין ממתינות לצירוף חשבונית מס (⚠️).`
            : `🧾 חשבוניות מס: כל ההוצאות מגובות בחשבוניות.`
        );
      }

      if (bullets.length === 0) {
        return { success: true, message: '☀️ הכל שקט ומסודר כרגע בכל המרחבים שלך!' };
      }

      return {
        success: true,
        message: `☀️ תמונת המצב שלך להיום:\n${bullets.join('\n')}`,
      };
    },
  });
}
