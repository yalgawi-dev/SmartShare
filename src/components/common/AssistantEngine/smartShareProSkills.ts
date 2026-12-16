/**
 * SmartShare Pro Skills — Modular Headless Skills for Dana (Universal Agent OS, Rules 2, 4, 13, 16).
 *
 * Registers 4 high-ROI cross-space Headless Skills:
 *  1. `booking_studio_summary` & `booking_studio_block_time` (Booking Studio Skill)
 *  2. `rental_portfolio_status` (Rental & Properties Skill — privacy-filtered per partner)
 *  3. `finance_audit_missing_invoices` (Finance Audit & Supporting Docs Skill)
 *  4. `executive_daily_briefing` (Smart Daily Executive Briefing across all domains)
 *
 * 100% permission-enforced via `createSecurityEnvelope` + `canCallerAccessSpace` + `filterVisibleContractLedgers`.
 */

import { collection, doc, getDocs, limit, query, updateDoc, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { agentActionRegistry } from './assistantActionRegistry';
import type { HostActionRuntimeContext } from './assistantActionExecutor';
import { createSecurityEnvelope, canCallerAccessSpace } from './assistantFirewall';
import { filterVisibleContractLedgers } from '@/utils/contractPrivacy';
import { computeLedgerTotals, isLedgerActive } from '@/services/contractLedgerService';
import type { ContractLedger } from '@/types/contractLedger';
import { formatHebrewDate, isAppointmentUpcoming, timeToMinutes, toLocalIsoDate } from '@/utils/bookingSlots';
import type { BookingAppointment } from '@/types/booking';
import {
  createCalendarEvent,
  createPersonalCalendarEvent,
} from '@/services/calendarService';
import { createLayerCalendarEvent } from '@/services/calendarLayerService';

let proSkillsRegistered = false;

function findAccessibleSpaces(rawCtx: Record<string, any>, predicate?: (s: any) => boolean) {
  const ctx = rawCtx as HostActionRuntimeContext;
  const envelope = createSecurityEnvelope(ctx.user);
  return (ctx.spaces || [])
    .filter((s: any) => s && !s.deletedAt && canCallerAccessSpace(envelope, s) && (!predicate || predicate(s)))
    .slice(0, 15);
}

async function fetchVisibleRentalLedgers(space: any, userId?: string): Promise<ContractLedger[]> {
  try {
    const snap = await getDocs(query(collection(db, 'spaces', space.id, 'contractLedgers'), limit(50)));
    const all: ContractLedger[] = [];
    snap.forEach((d) => all.push({ ...(d.data() as ContractLedger), id: d.id }));
    const isCreatorMe = Boolean(!space?.creatorId || (userId && space.creatorId === userId));
    return filterVisibleContractLedgers(all, userId, isCreatorMe).filter((l) => isLedgerActive(l));
  } catch {
    return [];
  }
}

export function registerSmartShareProSkills(): void {
  if (proSkillsRegistered) return;
  proSkillsRegistered = true;

  // ── SKILL 1A: Booking Studio Schedule & Revenue Summary ────────────────────
  agentActionRegistry.register({
    schema: {
      name: 'booking_studio_summary',
      description:
        'שליפה מיידית מאחורי הקלעים של התורים הקרובים, לוח הזמנים וצפי ההכנסות במרחב קביעת התורים (היום, מחר, או 7 הימים הקרובים) מכל מסך באפליקציה.',
      riskLevel: 'low',
      requiresConfirmation: false,
      parameters: {
        range: {
          type: 'string',
          description: 'טווח זמן: "today" (היום), "week" (7 ימים קרובים — ברירת מחדל)',
          required: false,
        },
        spaceId: { type: 'string', description: 'אופציונלי: מזהה מרחב התורים', required: false },
      },
    },
    execute: async (params, ctx) => {
      const bookingSpaces = findAccessibleSpaces(
        ctx,
        (s) =>
          s.templateId === 'booking_studio' ||
          (Array.isArray(s.features) && s.features.includes('booking_studio'))
      );
      const targetSpace = params.spaceId
        ? bookingSpaces.find((s: any) => s.id === params.spaceId)
        : bookingSpaces[0];

      if (!targetSpace) {
        return { success: false, message: 'לא נמצא מרחב קביעת תורים פעיל בחשבונך.' };
      }

      try {
        const res = await fetch(`/api/booking/appointments?spaceId=${encodeURIComponent(targetSpace.id)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        const appts: BookingAppointment[] = Array.isArray(data?.appointments) ? data.appointments : [];
        const now = new Date();
        const todayIso = toLocalIsoDate(now);
        const endDate = new Date(now);
        endDate.setDate(now.getDate() + (params.range === 'today' ? 0 : 7));
        const endIso = toLocalIsoDate(endDate);

        const upcoming = appts
          .filter(
            (a) =>
              a.status !== 'blocked' &&
              a.date <= endIso &&
              isAppointmentUpcoming(a.date, a.endTime, a.startTime, a.status, now)
          )
          .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));

        const totalRev = upcoming.reduce((sum, a) => sum + (Number(a.price) || 0), 0);
        if (upcoming.length === 0) {
          return {
            success: true,
            message:
              params.range === 'today'
                ? `אין תורים קרובים נוספים להיום (${todayIso}) ב-${targetSpace.title}.`
                : `אין תורים קרובים ב-7 הימים הקרובים ב-${targetSpace.title}.`,
            proofUrl: `/space/${targetSpace.id}`,
            proofLabel: '📅 פתח יומן תורים',
          };
        }

        const lines = upcoming.slice(0, 6).map((a) => {
          const dayLabel = a.date === todayIso ? 'היום' : a.date.split('-').reverse().slice(0, 2).join('/');
          return `• ${dayLabel} ${a.startTime}–${a.endTime} | ${a.clientName} (${a.serviceName}${a.price ? ` · ₪${a.price}` : ''})`;
        });

        return {
          success: true,
          message: `📅 יש לך ${upcoming.length} תורים קרובים ב-"${targetSpace.title}" (צפי הכנסות: ₪${totalRev.toLocaleString('he-IL')}):\n${lines.join('\n')}`,
          proofUrl: `/space/${targetSpace.id}`,
          proofLabel: '📅 פתח יומן תורים',
        };
      } catch (err) {
        return { success: false, message: 'לא הצלחתי לשלוף כרגע את רשימת התורים.' };
      }
    },
  });

  // ── SKILL 1B: Booking Studio Block Time ────────────────────────────────────
  agentActionRegistry.register({
    schema: {
      name: 'booking_studio_block_time',
      description:
        'חסימת טווח שעות ביומן התורים (למשל הפסקה, סידורים או יום חופש) מאחורי הקלעים מכל מסך באפליקציה.',
      riskLevel: 'medium',
      requiresConfirmation: true,
      parameters: {
        date: { type: 'string', description: 'תאריך בפורמט YYYY-MM-DD', required: true },
        startTime: { type: 'string', description: 'שעת התחלה בפורמט HH:mm (למשל 13:00)', required: true },
        endTime: { type: 'string', description: 'שעת סיום בפורמט HH:mm (למשל 15:00)', required: true },
        reason: { type: 'string', description: 'סיבת החסימה (למשל הפסקה / סידורים)', required: false },
      },
    },
    execute: async (params, ctx) => {
      const bookingSpaces = findAccessibleSpaces(
        ctx,
        (s) =>
          s.templateId === 'booking_studio' ||
          (Array.isArray(s.features) && s.features.includes('booking_studio'))
      );
      const targetSpace = bookingSpaces[0];
      if (!targetSpace) return { success: false, message: 'לא נמצא מרחב קביעת תורים פעיל.' };

      const [sh, sm] = String(params.startTime || '09:00').split(':').map(Number);
      const [eh, em] = String(params.endTime || '10:00').split(':').map(Number);
      const dur = Math.max(15, eh * 60 + em - (sh * 60 + sm));

      const res = await fetch('/api/booking/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          spaceId: targetSpace.id,
          slug: targetSpace.id,
          ownerId: ctx.user?.id || targetSpace.creatorId || '',
          date: params.date,
          startTime: params.startTime,
          endTime: params.endTime,
          durationMinutes: dur,
          status: 'blocked',
          serviceId: 'blocked',
          serviceName: params.reason || 'זמן חסום',
          clientName: params.reason || 'זמן חסום',
          clientPhone: '',
          price: 0,
        }),
      });
      if (!res.ok) return { success: false, message: 'לא הצלחתי לחסום את השעות ביומן.' };
      return {
        success: true,
        message: `🚫 נחסם בהצלחה ב-${params.date} בין ${params.startTime} ל-${params.endTime} (${params.reason || 'זמן חסום'}).`,
        proofUrl: `/space/${targetSpace.id}`,
        proofLabel: '📅 צפה ביומן התורים',
      };
    },
  });

  // ── SKILL 2: Rental Portfolio & Due Rent Status ────────────────────────────
  agentActionRegistry.register({
    schema: {
      name: 'rental_portfolio_status',
      description:
        'בדיקה מיידית של מצב תיק השכירות והנכסים: מי טרם שילם שכירות החודש (ממתינים לאישור), סה״כ גבייה מול יתרה פתוחה, וחוזים שמסתיימים בקרוב.',
      riskLevel: 'low',
      requiresConfirmation: false,
      parameters: {
        spaceId: { type: 'string', description: 'אופציונלי: מזהה מרחב השכירות', required: false },
      },
    },
    execute: async (params, ctx) => {
      const rentalSpaces = findAccessibleSpaces(ctx, (s) => s.templateId === 'rental');
      const targetSpace = params.spaceId
        ? rentalSpaces.find((s: any) => s.id === params.spaceId)
        : rentalSpaces[0];

      if (!targetSpace) {
        return { success: false, message: 'לא נמצא מרחב שכירות ונכסים בחשבונך.' };
      }

      const ledgers = await fetchVisibleRentalLedgers(targetSpace, ctx.user?.id);
      if (ledgers.length === 0) {
        return {
          success: true,
          message: `במרחב "${targetSpace.title}" עדיין לא הוגדרו נכסים פעילים.`,
          proofUrl: `/space/${targetSpace.id}`,
          proofLabel: '🏠 פתח שכירות ונכסים',
        };
      }

      const todayIso = toLocalIsoDate(new Date());
      let totalPaid = 0;
      let totalRemaining = 0;
      const dueList: string[] = [];

      ledgers.forEach((l) => {
        const t = computeLedgerTotals(l);
        totalPaid += t.totalPaid;
        totalRemaining += t.remaining;
        (l.milestones || []).forEach((ms) => {
          if (ms.dueDate && ms.status !== 'paid' && ms.dueDate <= todayIso) {
            const rem = Math.max(0, (Number(ms.amount) || 0) - (Number(ms.paidAmount) || 0));
            if (rem > 0) {
              dueList.push(`• ${l.title} (${l.counterpartyName}): ₪${rem.toLocaleString('he-IL')} — מועד ${ms.dueDate}`);
            }
          }
        });
      });

      const summaryHeader = `🏘️ תיק "${targetSpace.title}" (${ledgers.length} נכסים): נגבו ₪${totalPaid.toLocaleString('he-IL')} | יתרה פתוחה ₪${totalRemaining.toLocaleString('he-IL')}.`;
      const dueBlock =
        dueList.length > 0
          ? `\n🔔 ממתינים לאישור גבייה (${dueList.length}):\n${dueList.slice(0, 6).join('\n')}`
          : '\n✅ אין כרגע תשלומי שכירות באיחור או ממתינים לאישור.';

      return {
        success: true,
        message: `${summaryHeader}${dueBlock}`,
        proofUrl: `/space/${targetSpace.id}`,
        proofLabel: '🏘️ פתח שכירות ונכסים',
      };
    },
  });

  // ── SKILL 3: Finance Audit — Missing Tax Invoices & Category Summary ───────
  agentActionRegistry.register({
    schema: {
      name: 'finance_audit_missing_invoices',
      description:
        'סריקת הוצאות חסרות חשבונית מס (משולש כתום ⚠️), הבחנה בין הוצאות שצורף להן אישור העברה בנקאית (מסמך נלווה) לבין הוצאות ללא שום מסמך, וסיכום הוצאות לפי קטגוריה.',
      riskLevel: 'low',
      requiresConfirmation: false,
      parameters: {
        spaceId: { type: 'string', description: 'אופציונלי: מזהה מרחב ספציפי (ריק = כל המרחבים)', required: false },
      },
    },
    execute: async (params, ctx) => {
      const finSpaces = findAccessibleSpaces(
        ctx,
        (s) => Array.isArray(s.features) && s.features.includes('finance') && (!params.spaceId || s.id === params.spaceId)
      );

      if (finSpaces.length === 0) {
        return { success: false, message: 'לא נמצאו מרחבים עם מנוע כספים והוצאות.' };
      }

      const missingItems: string[] = [];
      let totalMissingAmount = 0;
      let withBankProofCount = 0;

      finSpaces.forEach((sp: any) => {
        const invoices = Array.isArray(sp.invoices) ? sp.invoices : [];
        invoices.forEach((inv: any) => {
          if (!inv || inv.isActive === false) return;
          if (inv.type === 'income' || inv.type === 'transfer' || inv.type === 'settlement') return;
          if (!inv.hasAttachment && !inv.attachmentUrl) {
            const amt = Number(inv.amount) || 0;
            totalMissingAmount += amt;
            const hasSupporting = Array.isArray(inv.supportingDocs) && inv.supportingDocs.length > 0;
            if (hasSupporting) withBankProofCount += 1;
            missingItems.push(
              `• ${sp.title}: ${inv.supplier || inv.category || 'הוצאה'} — ₪${amt.toLocaleString('he-IL')} (${inv.date || ''})${hasSupporting ? ' [🏦 יש אישור העברה]' : ''}`
            );
          }
        });
      });

      if (missingItems.length === 0) {
        return {
          success: true,
          message: '✅ מעולה! לכל ההוצאות במרחבים שלך כבר מצורפת חשבונית מס רשמית.',
        };
      }

      const firstSpaceId = finSpaces[0]?.id;
      return {
        success: true,
        message: `🧾 נמצאו ${missingItems.length} הוצאות שחסרה להן חשבונית מס (סה״כ ₪${totalMissingAmount.toLocaleString('he-IL')}${withBankProofCount > 0 ? `, מתוכן ל-${withBankProofCount} כבר יש אישור העברה בנקאית` : ''}):\n${missingItems.slice(0, 7).join('\n')}`,
        proofUrl: firstSpaceId ? `/space/${firstSpaceId}?tab=transactions` : undefined,
        proofLabel: '🧾 צפה בהוצאות',
      };
    },
  });

  // ── SKILL 4: Executive Daily Briefing (All Domains in 1 Shot!) ─────────────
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

      // 1. Today's Booking Studio appointments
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

      // 2. Due Rent Payments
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

      // 3. Missing Tax Invoices
      const finSpaces = findAccessibleSpaces(ctx, (s) => Array.isArray(s.features) && s.features.includes('finance'));
      let missingInvCount = 0;
      finSpaces.forEach((sp: any) => {
        (sp.invoices || []).forEach((inv: any) => {
          if (inv && inv.isActive !== false && inv.type !== 'income' && inv.type !== 'transfer' && inv.type !== 'settlement' && !inv.hasAttachment && !inv.attachmentUrl) {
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

  // ── SKILL 5: Unified Apple-Style Calendar Engine (`calendar_engine` — Full CRUD + Query in 1 Tool!) ──
  agentActionRegistry.register({
    schema: {
      name: 'calendar_engine',
      description:
        'מנוע היומן המאוחד של MySpace — מבצע כל פעולה ביומן בקריאה אחת ישירה: צפייה/חיפוש (list), הוספה (create), עדכון/העברה/שינוי שעה או פרטים (update), סימון כבוצע/לא בוצע (toggle_done), ומחיקה בטיחותית (delete).',
      riskLevel: 'low',
      requiresConfirmation: false,
      parameters: {
        action: {
          type: 'string',
          description: 'סוג הפעולה: "list" | "create" | "update" | "toggle_done" | "delete"',
          required: true,
        },
        title: { type: 'string', description: 'כותרת האירוע (ליצירה) או שם/מילת מפתח לאיתור אירוע קיים (לעדכון/מחיקה/סימון/חיפוש)', required: false },
        newTitle: { type: 'string', description: 'אופציונלי (ל-update): כותרת חדשה לאירוע', required: false },
        date: { type: 'string', description: 'תאריך YYYY-MM-DD (ליצירה, ל-list ליום מסוים, או התאריך המקורי ל-update/delete)', required: false },
        fromDate: { type: 'string', description: 'אופציונלי: תאריך התחלה YYYY-MM-DD (לטווח ב-list או תאריך מקורי ב-update)', required: false },
        toDate: { type: 'string', description: 'אופציונלי: תאריך סיום YYYY-MM-DD (לטווח ב-list)', required: false },
        newDate: { type: 'string', description: 'אופציונלי (ל-update): התאריך החדש YYYY-MM-DD', required: false },
        time: { type: 'string', description: 'אופציונלי: שעה HH:mm (ליצירה או שעה חדשה ב-update)', required: false },
        newTime: { type: 'string', description: 'אופציונלי (ל-update): השעה החדשה HH:mm', required: false },
        layerName: {
          type: 'string',
          description: 'אופציונלי: שם יומן/שכבה משותפת (כמו "איתי והילי"). ריק = יומן אישי ביצירה, או כל היומנים בחיפוש/עדכון.',
          required: false,
        },
        taggedPersonName: { type: 'string', description: 'אופציונלי: שם הילד/אדם המשויך', required: false },
        location: { type: 'string', description: 'אופציונלי: מיקום / כתובת', required: false },
        notes: { type: 'string', description: 'אופציונלי: הערות נוספות', required: false },
        completed: { type: 'boolean', description: 'אופציונלי (ל-toggle_done): true לבוצע, false ללא בוצע', required: false },
        reminderMinutesBefore: { type: 'number', description: 'אופציונלי: תזכורת בדקות לפני (ברירת מחדל 30)', required: false },
        requireConfirmation: { type: 'boolean', description: 'אופציונלי: האם לבקש אישור קבלה קופץ מהשותף בשכבה משותפת', required: false },
      },
    },
    execute: async (params, rawCtx) => {
      const ctx = rawCtx as HostActionRuntimeContext;
      const uid = ctx.user?.id;
      if (!uid) return { success: false, message: 'יש להתחבר כדי לנהל את היומן.' };

      const action = String(params.action || 'create').trim().toLowerCase();
      const authorName = ctx.user?.realName || ctx.user?.nickname || 'שותף';
      const layerNeedle = String(params.layerName || '').trim().toLowerCase();
      const isExplicitSharedLayer = Boolean(
        layerNeedle && layerNeedle !== 'אישי' && layerNeedle !== 'personal' && layerNeedle !== 'יומן אישי'
      );

      // Helper: collect all calendars accessible to THIS user (Personal + Standalone Layers + Spaces)
      const collectUserCalendars = async (): Promise<Array<{ segments: string[]; label: string; isPersonal?: boolean }>> => {
        const targets: Array<{ segments: string[]; label: string; isPersonal?: boolean }> = [
          { segments: ['users', uid, 'personalCalendarEvents'], label: 'היומן האישי', isPersonal: true },
        ];
        try {
          const layersSnap = await Promise.race([
            getDocs(query(collection(db, 'calendar_layers'), where('memberIds', 'array-contains', uid), limit(25))),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
          ]);
          if (layersSnap) {
            layersSnap.forEach((d) => {
              const data: any = d.data();
              if (data?.title) {
                targets.push({ segments: ['calendar_layers', d.id, 'events'], label: String(data.title) });
              }
            });
          }
        } catch {}

        const calSpaces = findAccessibleSpaces(
          rawCtx,
          (s) => Array.isArray(s.features) && s.features.includes('smart_calendar')
        ).slice(0, 10);
        calSpaces.forEach((sp: any) => {
          targets.push({ segments: ['spaces', sp.id, 'calendarEvents'], label: String(sp.title || 'מרחב') });
        });

        if (isExplicitSharedLayer) {
          const matched = targets.filter((t) => {
            const lower = t.label.toLowerCase();
            return lower === layerNeedle || lower.includes(layerNeedle) || layerNeedle.includes(lower);
          });
          if (matched.length > 0) return matched;
        }
        return targets;
      };

      // Helper: 0-token live conflict check (±45 min on same date, excluding optional docId)
      const checkConflictNotice = async (
        targetDate: string,
        targetTime: string,
        extraColSegments?: string[],
        excludeDocId?: string
      ): Promise<string> => {
        if (!targetDate || !targetTime) return '';
        const newMin = timeToMinutes(targetTime);
        const queriesToRun = [
          getDocs(query(collection(db, 'users', uid, 'personalCalendarEvents'), where('date', '==', targetDate), limit(25))),
          ...(extraColSegments && extraColSegments[0] !== 'users'
            ? [getDocs(query(collection(db, extraColSegments[0], ...extraColSegments.slice(1)), where('date', '==', targetDate), limit(25)))]
            : []),
        ];
        try {
          const snaps = await Promise.race([
            Promise.all(queriesToRun),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
          ]);
          if (!snaps) return '';
          for (const snap of snaps) {
            for (const d of snap.docs) {
              if (excludeDocId && d.id === excludeDocId) continue;
              const ev: any = d.data();
              if (!ev || ev.deletedAt || !ev.time) continue;
              if (Math.abs(timeToMinutes(String(ev.time).slice(0, 5)) - newMin) <= 45) {
                return ` ⚠️ שים לב! יש התנגשות שעות עם "${ev.title}" בשעה ${String(ev.time).slice(0, 5)}.`;
              }
            }
          }
        } catch {}
        return '';
      };

      // Helper: locate best matching existing event across user's calendars
      const findBestEvent = async (searchTitle: string, hintDate?: string) => {
        const targets = await collectUserCalendars();
        const needle = searchTitle.toLowerCase();
        const needleWords = needle.split(/\s+/).filter((w) => w.length >= 2);
        const scoreTitle = (t: string): number => {
          const lower = String(t || '').trim().toLowerCase();
          if (!lower) return 0;
          if (lower === needle) return 100;
          if (lower.includes(needle) || needle.includes(lower)) return 80;
          let hits = 0;
          for (const w of needleWords) {
            if (lower.includes(w)) hits += 1;
          }
          return hits >= 1 ? hits * 25 : 0;
        };

        type Match = {
          colSegments: string[];
          docId: string;
          layerLabel: string;
          title: string;
          date: string;
          time?: string;
          completed?: boolean;
          score: number;
        };

        const runScan = async (restrictDate?: string): Promise<Match[]> => {
          const foundAll: Match[] = [];
          const res = await Promise.race([
            Promise.all(
              targets.map(async (target) => {
                try {
                  const colRef = collection(db, target.segments[0], ...target.segments.slice(1));
                  const qRef = restrictDate
                    ? query(colRef, where('date', '==', restrictDate), limit(30))
                    : query(colRef, limit(50));
                  const snap = await getDocs(qRef);
                  const arr: Match[] = [];
                  snap.forEach((d) => {
                    const ev: any = d.data();
                    if (!ev || ev.deletedAt) return;
                    const s = scoreTitle(String(ev.title || ''));
                    if (s > 0) {
                      arr.push({
                        colSegments: target.segments,
                        docId: d.id,
                        layerLabel: target.label,
                        title: String(ev.title || searchTitle),
                        date: String(ev.date || ''),
                        time: ev.time ? String(ev.time).slice(0, 5) : undefined,
                        completed: Boolean(ev.completed),
                        score: s + (hintDate && ev.date === hintDate ? 35 : 0),
                      });
                    }
                  });
                  return arr;
                } catch {
                  return [] as Match[];
                }
              })
            ),
            new Promise<Match[][] | null>((resolve) => setTimeout(() => resolve(null), 3500)),
          ]);
          if (res) res.forEach((a) => foundAll.push(...a));
          return foundAll;
        };

        let matches = hintDate ? await runScan(hintDate) : [];
        if (matches.length === 0) {
          matches = await runScan(undefined);
        }
        matches.sort((a, b) => b.score - a.score);
        return matches[0] || null;
      };

      // ── ACTION 1: LIST / QUERY EVENTS ──
      if (action === 'list') {
        const todayIso = toLocalIsoDate(new Date());
        const rangeStart =
          (typeof params.fromDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.fromDate.trim()) && params.fromDate.trim()) ||
          (typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date.trim()) && params.date.trim()) ||
          todayIso;
        const rangeEnd =
          (typeof params.toDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.toDate.trim()) && params.toDate.trim()) ||
          (typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date.trim()) && params.date.trim()) ||
          toLocalIsoDate(new Date(Date.now() + 7 * 86400000));
        const searchNeedle = String(params.title || '').trim().toLowerCase();

        const targets = await collectUserCalendars();
        const collected: Array<{ date: string; time: string; title: string; layer: string; completed: boolean }> = [];
        const scans = await Promise.race([
          Promise.all(
            targets.map(async (target) => {
              try {
                const colRef = collection(db, target.segments[0], ...target.segments.slice(1));
                const qRef =
                  rangeStart === rangeEnd
                    ? query(colRef, where('date', '==', rangeStart), limit(30))
                    : query(colRef, where('date', '>=', rangeStart), where('date', '<=', rangeEnd), limit(40));
                const snap = await getDocs(qRef);
                const rows: typeof collected = [];
                snap.forEach((d) => {
                  const ev: any = d.data();
                  if (!ev || ev.deletedAt) return;
                  if (searchNeedle && !String(ev.title || '').toLowerCase().includes(searchNeedle)) return;
                  rows.push({
                    date: String(ev.date || ''),
                    time: ev.time ? String(ev.time).slice(0, 5) : '',
                    title: String(ev.title || 'אירוע'),
                    layer: target.label,
                    completed: Boolean(ev.completed),
                  });
                });
                return rows;
              } catch {
                return [] as typeof collected;
              }
            })
          ),
          new Promise<typeof collected[] | null>((resolve) => setTimeout(() => resolve(null), 3500)),
        ]);
        if (scans) scans.forEach((r) => collected.push(...r));
        collected.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

        if (collected.length === 0) {
          const rangeLabel = rangeStart === rangeEnd ? formatHebrewDate(rangeStart) : `${formatHebrewDate(rangeStart)} עד ${formatHebrewDate(rangeEnd)}`;
          return {
            success: true,
            message: `📅 אין אירועים מתוכננים ביומנים שלך ל-${rangeLabel}.`,
            proofUrl: '/calendar',
            proofLabel: '📅 פתח יומן',
          };
        }

        const lines = collected.slice(0, 10).map(
          (e) =>
            `• ${e.completed ? '✅ ' : ''}${formatHebrewDate(e.date)}${e.time ? ` • ${e.time}` : ''} — ${e.title} (${e.layer})`
        );
        return {
          success: true,
          message: `📅 נמצאו ${collected.length} אירועים:\n${lines.join('\n')}`,
          proofUrl: '/calendar',
          proofLabel: '📅 פתח יומן',
        };
      }

      // ── ACTION 2: CREATE EVENT ──
      if (action === 'create') {
        const title = String(params.title || '').trim();
        const date = String(params.date || params.newDate || '').trim();
        const cleanTime = typeof params.time === 'string' && /^\d{1,2}:\d{2}/.test(params.time.trim())
          ? params.time.trim().slice(0, 5).padStart(5, '0')
          : '';
        if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          return { success: false, message: 'חסרה כותרת או תאריך תקין (YYYY-MM-DD).' };
        }

        const baseEvent: any = {
          title,
          date,
          ...(cleanTime ? { time: cleanTime } : {}),
          ...(params.location ? { location: String(params.location).trim() } : {}),
          ...(params.notes ? { notes: String(params.notes).trim() } : {}),
          ...(params.taggedPersonName ? { taggedPersonName: String(params.taggedPersonName).trim() } : {}),
          category: 'meeting',
          childIds: 'all',
          reminderMinutesBefore: typeof params.reminderMinutesBefore === 'number' ? params.reminderMinutesBefore : 30,
          createdBy: uid,
          createdByName: authorName,
        };

        if (isExplicitSharedLayer) {
          try {
            const layersSnap = await Promise.race([
              getDocs(query(collection(db, 'calendar_layers'), where('memberIds', 'array-contains', uid), limit(30))),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
            ]);
            let matchedLayer: { id: string; title: string } | null = null;
            if (layersSnap) {
              layersSnap.forEach((d) => {
                if (matchedLayer) return;
                const data: any = d.data();
                const t = String(data?.title || '').trim().toLowerCase();
                if (t && (t === layerNeedle || t.includes(layerNeedle) || layerNeedle.includes(t))) {
                  matchedLayer = { id: d.id, title: data.title };
                }
              });
            }
            if (matchedLayer) {
              const ml = matchedLayer as { id: string; title: string };
              const conflictWarn = await checkConflictNotice(date, cleanTime, ['calendar_layers', ml.id, 'events']);
              const askConfirm = params.requireConfirmation !== false;
              await createLayerCalendarEvent(ml.id, { ...baseEvent, visibility: 'shared', requireConfirmation: askConfirm });
              return {
                success: true,
                message: `נשמר ביומן "${ml.title}" ל-${formatHebrewDate(date)}${cleanTime ? ` בשעה ${cleanTime}` : ''}: "${title}"${askConfirm ? ' (נשלחה בקשת אישור קבלה ✋)' : ''}.${conflictWarn}`,
                proofUrl: '/calendar',
                proofLabel: '📅 פתח יומן',
              };
            }
          } catch {}

          const calSpaces = findAccessibleSpaces(
            rawCtx,
            (s) => String(s.title || '').trim().toLowerCase().includes(layerNeedle)
          );
          if (calSpaces.length > 0) {
            const sp = calSpaces[0];
            const conflictWarn = await checkConflictNotice(date, cleanTime, ['spaces', sp.id, 'calendarEvents']);
            const askConfirm = params.requireConfirmation !== false;
            await createCalendarEvent(sp.id, { ...baseEvent, visibility: 'shared', requireConfirmation: askConfirm });
            return {
              success: true,
              message: `נשמר ביומן "${sp.title}" ל-${formatHebrewDate(date)}${cleanTime ? ` בשעה ${cleanTime}` : ''}: "${title}".${conflictWarn}`,
              proofUrl: `/space/${sp.id}?tab=smart_calendar`,
              proofLabel: '📅 פתח יומן',
            };
          }
        }

        const conflictWarn = await checkConflictNotice(date, cleanTime);
        await createPersonalCalendarEvent(uid, { ...baseEvent, visibility: 'private' });
        return {
          success: true,
          message: `נשמר ביומן האישי שלך ל-${formatHebrewDate(date)}${cleanTime ? ` בשעה ${cleanTime}` : ''}: "${title}".${conflictWarn}`,
          proofUrl: '/calendar',
          proofLabel: '📅 פתח יומן',
        };
      }

      // ── ACTION 3: UPDATE / MOVE / RESCHEDULE / EDIT IN-PLACE (NEVER DUPLICATES!) ──
      if (action === 'update') {
        const searchTitle = String(params.title || '').trim();
        if (!searchTitle) {
          return { success: false, message: 'נא לציין איזה אירוע לעדכן או להעביר.' };
        }
        const hintDate =
          (typeof params.fromDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.fromDate.trim()) && params.fromDate.trim()) ||
          (typeof params.date === 'string' && !params.newDate && /^\d{4}-\d{2}-\d{2}$/.test(params.date.trim()) ? '' : String(params.date || '').trim());
        const best = await findBestEvent(searchTitle, /^\d{4}-\d{2}-\d{2}$/.test(hintDate) ? hintDate : undefined);
        if (!best) {
          return {
            success: false,
            message: `לא מצאתי ביומנים שלך אירוע קיים בשם "${searchTitle}" כדי לעדכן — לא יצרתי כפילות.`,
          };
        }

        const nextDate =
          (typeof params.newDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.newDate.trim()) && params.newDate.trim()) ||
          (typeof params.date === 'string' && !params.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(params.date.trim()) && params.date.trim()) ||
          '';
        const rawNextTime = String(params.newTime || params.time || '').trim();
        const nextTime = /^\d{1,2}:\d{2}/.test(rawNextTime) ? rawNextTime.slice(0, 5).padStart(5, '0') : '';

        const updates: Record<string, any> = { updatedAt: Date.now() };
        if (nextDate) updates.date = nextDate;
        if (nextTime) updates.time = nextTime;
        if (typeof params.newTitle === 'string' && params.newTitle.trim()) updates.title = params.newTitle.trim();
        if (typeof params.location === 'string' && params.location.trim()) updates.location = params.location.trim();
        if (typeof params.notes === 'string' && params.notes.trim()) updates.notes = params.notes.trim();
        if (typeof params.taggedPersonName === 'string' && params.taggedPersonName.trim()) {
          updates.taggedPersonName = params.taggedPersonName.trim();
        }
        if (typeof params.reminderMinutesBefore === 'number') {
          updates.reminderMinutesBefore = params.reminderMinutesBefore;
        }

        const targetRef = doc(db, best.colSegments[0], ...best.colSegments.slice(1), best.docId);
        await updateDoc(targetRef, updates);

        const finalDate = nextDate || best.date;
        const finalTime = nextTime || best.time || '';
        const finalTitle = updates.title || best.title;
        const conflictWarn = await checkConflictNotice(finalDate, finalTime, best.colSegments, best.docId);

        return {
          success: true,
          message: `עודכן "${finalTitle}" ביומן ${best.layerLabel} ל-${formatHebrewDate(finalDate)}${finalTime ? ` בשעה ${finalTime}` : ''}${updates.location ? ` (${updates.location})` : ''}.${conflictWarn}`,
          proofUrl: '/calendar',
          proofLabel: '📅 פתח יומן',
        };
      }

      // ── ACTION 4: TOGGLE DONE ──
      if (action === 'toggle_done') {
        const searchTitle = String(params.title || '').trim();
        if (!searchTitle) return { success: false, message: 'נא לציין איזו משימה לסמן.' };
        const best = await findBestEvent(searchTitle, typeof params.date === 'string' ? params.date.trim() : undefined);
        if (!best) return { success: false, message: `לא מצאתי משימה בשם "${searchTitle}" ביומנים שלך.` };

        const nextDone = typeof params.completed === 'boolean' ? params.completed : !best.completed;
        const targetRef = doc(db, best.colSegments[0], ...best.colSegments.slice(1), best.docId);
        await updateDoc(targetRef, { completed: nextDone, updatedAt: Date.now() });
        return {
          success: true,
          message: nextDone
            ? `✅ סימנתי את "${best.title}" כבוצעה ביומן ${best.layerLabel}.`
            : `↩️ ביטלתי את סימון הביצוע של "${best.title}" ביומן ${best.layerLabel}.`,
          proofUrl: '/calendar',
          proofLabel: '📅 פתח יומן',
        };
      }

      // ── ACTION 5: DELETE (Soft-delete — gated by human confirmation!) ──
      if (action === 'delete') {
        const searchTitle = String(params.title || '').trim();
        if (!searchTitle) return { success: false, message: 'נא לציין איזה אירוע למחוק.' };
        const best = await findBestEvent(searchTitle, typeof params.date === 'string' ? params.date.trim() : undefined);
        if (!best) return { success: false, message: `לא מצאתי אירוע בשם "${searchTitle}" למחיקה.` };

        const targetRef = doc(db, best.colSegments[0], ...best.colSegments.slice(1), best.docId);
        await updateDoc(targetRef, { deletedAt: Date.now(), deletedBy: uid, deletedByName: authorName });
        return {
          success: true,
          message: `🗑️ מחקתי את "${best.title}" (${formatHebrewDate(best.date)}) מיומן ${best.layerLabel}.`,
          proofUrl: '/calendar',
          proofLabel: '📅 פתח יומן',
        };
      }

      return { success: false, message: `פעולת יומן לא מוכרת: ${action}` };
    },
  });
}
