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

  // ── SKILL 5: Direct Headless Calendar Event Creation (Layer 2 — 1 AI call, 80% fewer tokens!) ──
  agentActionRegistry.register({
    schema: {
      name: 'calendar_create_event',
      description:
        'הוספת משימה, פגישה, שיעור פרטי או תזכורת ישירות ליומן האישי או לשכבה משותפת (כמו "איתי והילי" או מרחב עבודה) בפעולה ישירה אחת מאחורי הקלעים (קריאת AI אחת בלבד במקום לחיצה על כפתורים!).',
      riskLevel: 'low',
      requiresConfirmation: false,
      parameters: {
        title: { type: 'string', description: 'כותרת הפגישה או המשימה (למשל: שיעור פרטי עם סופיה)', required: true },
        date: { type: 'string', description: 'תאריך בפורמט YYYY-MM-DD', required: true },
        time: { type: 'string', description: 'אופציונלי: שעה בפורמט HH:mm (למשל 16:00)', required: false },
        layerName: {
          type: 'string',
          description: 'אופציונלי: שם היומן/שכבה היעד (למשל "איתי והילי", "אישי"). ריק = יומן אישי.',
          required: false,
        },
        taggedPersonName: { type: 'string', description: 'אופציונלי: שם הילד/אדם המשויך (למשל איתי)', required: false },
        location: { type: 'string', description: 'אופציונלי: מיקום / כתובת', required: false },
        notes: { type: 'string', description: 'אופציונלי: הערות נוספות', required: false },
        reminderMinutesBefore: { type: 'number', description: 'אופציונלי: תזכורת בדקות לפני (ברירת מחדל 30)', required: false },
        requireConfirmation: {
          type: 'boolean',
          description: 'אופציונלי: האם לבקש אישור קבלה קופץ מהשותף/ילד (true בברירת מחדל בשכבה משותפת עם שיוך)',
          required: false,
        },
      },
    },
    execute: async (params, rawCtx) => {
      const ctx = rawCtx as HostActionRuntimeContext;
      const uid = ctx.user?.id;
      if (!uid) return { success: false, message: 'יש להתחבר כדי לשמור אירוע ביומן.' };

      const title = String(params.title || '').trim();
      const date = String(params.date || '').trim();
      if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return { success: false, message: 'חסרה כותרת או תאריך תקין (YYYY-MM-DD).' };
      }

      const authorName = ctx.user?.realName || ctx.user?.nickname || 'שותף';
      const layerNeedle = String(params.layerName || '').trim().toLowerCase();
      const baseEvent: any = {
        title,
        date,
        ...(params.time ? { time: String(params.time).slice(0, 5) } : {}),
        ...(params.location ? { location: String(params.location).trim() } : {}),
        ...(params.notes ? { notes: String(params.notes).trim() } : {}),
        ...(params.taggedPersonName ? { taggedPersonName: String(params.taggedPersonName).trim() } : {}),
        category: 'meeting',
        childIds: 'all',
        reminderMinutesBefore: typeof params.reminderMinutesBefore === 'number' ? params.reminderMinutesBefore : 30,
        createdBy: uid,
        createdByName: authorName,
      };

      // 0-Token Live Conflict Check on the same date (±45 min window, 2.5s timeout guard!)
      const checkConflictNotice = async (extraColSegments?: string[]): Promise<string> => {
        if (!baseEvent.time) return '';
        const newMin = timeToMinutes(baseEvent.time);
        const queriesToRun = [
          getDocs(query(collection(db, 'users', uid, 'personalCalendarEvents'), where('date', '==', date), limit(25))),
          ...(extraColSegments
            ? [getDocs(query(collection(db, extraColSegments[0], ...extraColSegments.slice(1)), where('date', '==', date), limit(25)))]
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
              const ev: any = d.data();
              if (!ev || ev.deletedAt || !ev.time) continue;
              const diff = Math.abs(timeToMinutes(String(ev.time).slice(0, 5)) - newMin);
              if (diff <= 45) {
                return ` ⚠️ שים לב! יש התנגשות שעות עם "${ev.title}" בשעה ${String(ev.time).slice(0, 5)}.`;
              }
            }
          }
        } catch {}
        return '';
      };

      // Try matching ONLY THIS USER's standalone shared calendar layers (official indexed `memberIds` query + 4s timeout guard!)
      if (layerNeedle && layerNeedle !== 'אישי' && layerNeedle !== 'personal' && layerNeedle !== 'יומן אישי') {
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
            const conflictWarn = await checkConflictNotice(['calendar_layers', ml.id, 'events']);
            const askConfirm = params.requireConfirmation !== false;
            await createLayerCalendarEvent(ml.id, {
              ...baseEvent,
              visibility: 'shared',
              requireConfirmation: askConfirm,
            });
            return {
              success: true,
              message: `נשמר ביומן "${ml.title}" ל-${formatHebrewDate(date)}${params.time ? ` בשעה ${params.time}` : ''}: "${title}"${askConfirm ? ' (נשלחה בקשת אישור קבלה ✋)' : ''}.${conflictWarn}`,
              proofUrl: `/calendar`,
              proofLabel: '📅 פתח יומן',
            };
          }
        } catch {}

        // Try matching a shared Space with calendar
        const calSpaces = findAccessibleSpaces(
          rawCtx,
          (s) => String(s.title || '').trim().toLowerCase().includes(layerNeedle)
        );
        if (calSpaces.length > 0) {
          const sp = calSpaces[0];
          const conflictWarn = await checkConflictNotice(['spaces', sp.id, 'calendarEvents']);
          const askConfirm = params.requireConfirmation !== false;
          await createCalendarEvent(sp.id, {
            ...baseEvent,
            visibility: 'shared',
            requireConfirmation: askConfirm,
          });
          return {
            success: true,
            message: `נשמר ביומן "${sp.title}" ל-${formatHebrewDate(date)}${params.time ? ` בשעה ${params.time}` : ''}: "${title}".${conflictWarn}`,
            proofUrl: `/space/${sp.id}?tab=smart_calendar`,
            proofLabel: '📅 פתח יומן',
          };
        }
      }

      // Default: Personal Calendar
      const conflictWarn = await checkConflictNotice();
      await createPersonalCalendarEvent(uid, {
        ...baseEvent,
        visibility: 'private',
      });
      return {
        success: true,
        message: `נשמר ביומן האישי שלך ל-${formatHebrewDate(date)}${params.time ? ` בשעה ${params.time}` : ''}: "${title}".${conflictWarn}`,
        proofUrl: `/calendar`,
        proofLabel: '📅 פתח יומן',
      };
    },
  });

  // ── SKILL 6: Direct Headless Calendar Event Move / Reschedule (Updates in-place — NEVER duplicates!) ──
  agentActionRegistry.register({
    schema: {
      name: 'calendar_move_event',
      description:
        'העברת פגישה, שיעור או משימה קיימת ביומן לתאריך ו/או שעה חדשים (מעדכן את האירוע הקיים במקום — לעולם לא יוצר כפילות!).',
      riskLevel: 'low',
      requiresConfirmation: false,
      parameters: {
        eventTitle: { type: 'string', description: 'שם או מילת מפתח מהאירוע הקיים (למשל: "שיעור פרטי עם סופיה" או "סופיה")', required: true },
        fromDate: { type: 'string', description: 'אופציונלי: התאריך המקורי YYYY-MM-DD אם צוין', required: false },
        newDate: { type: 'string', description: 'אופציונלי: התאריך החדש YYYY-MM-DD', required: false },
        newTime: { type: 'string', description: 'אופציונלי: השעה החדשה HH:mm (למשל 19:00)', required: false },
        layerName: { type: 'string', description: 'אופציונלי: שם היומן/שכבה אם צוין', required: false },
      },
    },
    execute: async (params, rawCtx) => {
      const ctx = rawCtx as HostActionRuntimeContext;
      const uid = ctx.user?.id;
      if (!uid) return { success: false, message: 'יש להתחבר כדי להעביר אירוע ביומן.' };

      const rawTitle = String(params.eventTitle || '').trim();
      const fromDate = typeof params.fromDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.fromDate.trim())
        ? params.fromDate.trim()
        : '';
      const newDate = typeof params.newDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.newDate.trim())
        ? params.newDate.trim()
        : '';
      const newTime = typeof params.newTime === 'string' && /^\d{1,2}:\d{2}/.test(params.newTime.trim())
        ? params.newTime.trim().slice(0, 5).padStart(5, '0')
        : '';

      if (!rawTitle || (!newDate && !newTime)) {
        return { success: false, message: 'נא לציין איזה אירוע להעביר ולאיזה תאריך או שעה.' };
      }

      const needle = rawTitle.toLowerCase();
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

      type Candidate = {
        colSegments: string[];
        docId: string;
        layerLabel: string;
        title: string;
        date: string;
        time?: string;
        score: number;
      };

      const searchTargets: Array<{ segments: string[]; label: string }> = [
        { segments: ['users', uid, 'personalCalendarEvents'], label: 'היומן האישי' },
      ];

      // Include user's standalone shared layers
      try {
        const layersSnap = await Promise.race([
          getDocs(query(collection(db, 'calendar_layers'), where('memberIds', 'array-contains', uid), limit(25))),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
        ]);
        if (layersSnap) {
          layersSnap.forEach((d) => {
            const data: any = d.data();
            if (data?.title) {
              searchTargets.push({ segments: ['calendar_layers', d.id, 'events'], label: String(data.title) });
            }
          });
        }
      } catch {}

      // Include accessible spaces with calendar
      const calSpaces = findAccessibleSpaces(rawCtx, (s) => Array.isArray(s.features) && s.features.includes('smart_calendar')).slice(0, 10);
      calSpaces.forEach((sp: any) => {
        searchTargets.push({ segments: ['spaces', sp.id, 'calendarEvents'], label: String(sp.title || 'מרחב') });
      });

      const candidates: Candidate[] = [];
      const scanTargets = async (restrictDate?: string) => {
        const results = await Promise.race([
          Promise.all(
            searchTargets.map(async (target) => {
              try {
                const colRef = collection(db, target.segments[0], ...target.segments.slice(1));
                const qRef = restrictDate
                  ? query(colRef, where('date', '==', restrictDate), limit(30))
                  : query(colRef, limit(50));
                const snap = await getDocs(qRef);
                const found: Candidate[] = [];
                snap.forEach((d) => {
                  const ev: any = d.data();
                  if (!ev || ev.deletedAt) return;
                  const s = scoreTitle(String(ev.title || ''));
                  if (s > 0) {
                    const dateBoost = fromDate && ev.date === fromDate ? 35 : 0;
                    found.push({
                      colSegments: target.segments,
                      docId: d.id,
                      layerLabel: target.label,
                      title: String(ev.title || rawTitle),
                      date: String(ev.date || ''),
                      time: ev.time ? String(ev.time).slice(0, 5) : undefined,
                      score: s + dateBoost,
                    });
                  }
                });
                return found;
              } catch {
                return [] as Candidate[];
              }
            })
          ),
          new Promise<Candidate[][] | null>((resolve) => setTimeout(() => resolve(null), 3500)),
        ]);
        if (results) {
          results.forEach((arr) => candidates.push(...arr));
        }
      };

      if (fromDate) {
        await scanTargets(fromDate);
      }
      // Fallback: if not found on fromDate (e.g. event was already on another date), scan across recent/upcoming events
      if (candidates.length === 0) {
        await scanTargets(undefined);
      }

      if (candidates.length === 0) {
        return {
          success: false,
          message: `לא מצאתי ביומנים שלך אירוע קיים בשם "${rawTitle}" כדי להעביר — לא יצרתי כפילות.`,
        };
      }

      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      const finalDate = newDate || best.date;
      const finalTime = newTime || best.time || '';

      const targetDocRef = doc(db, best.colSegments[0], ...best.colSegments.slice(1), best.docId);
      await updateDoc(targetDocRef, {
        ...(finalDate ? { date: finalDate } : {}),
        ...(finalTime ? { time: finalTime } : {}),
        updatedAt: Date.now(),
      });

      // 0-Token conflict check on destination date/time (excluding the moved event itself!)
      let conflictWarn = '';
      if (finalDate && finalTime) {
        try {
          const newMin = timeToMinutes(finalTime);
          const colRef = collection(db, best.colSegments[0], ...best.colSegments.slice(1));
          const snap = await Promise.race([
            getDocs(query(colRef, where('date', '==', finalDate), limit(25))),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
          ]);
          if (snap) {
            for (const d of snap.docs) {
              if (d.id === best.docId) continue;
              const ev: any = d.data();
              if (!ev || ev.deletedAt || !ev.time) continue;
              if (Math.abs(timeToMinutes(String(ev.time).slice(0, 5)) - newMin) <= 45) {
                conflictWarn = ` ⚠️ שים לב! יש התנגשות שעות עם "${ev.title}" בשעה ${String(ev.time).slice(0, 5)}.`;
                break;
              }
            }
          }
        } catch {}
      }

      return {
        success: true,
        message: `העברתי את "${best.title}" ביומן ${best.layerLabel} ל-${formatHebrewDate(finalDate)}${finalTime ? ` בשעה ${finalTime}` : ''}.${conflictWarn}`,
        proofUrl: `/calendar`,
        proofLabel: '📅 פתח יומן',
      };
    },
  });
}
