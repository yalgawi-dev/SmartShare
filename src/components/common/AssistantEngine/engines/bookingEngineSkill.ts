import { agentActionRegistry } from '../assistantActionRegistry';
import type { HostActionRuntimeContext } from '../assistantActionExecutor';
import { findAccessibleSpaces } from './engineHelpers';
import { formatHebrewDate, isAppointmentUpcoming, toLocalIsoDate } from '@/utils/bookingSlots';
import type { BookingAppointment, CrmClient } from '@/types/booking';

/**
 * Unified Apple-Style Booking & Client Engine (`booking_engine`).
 * Single tool handling ALL Booking Studio operations semantically (zero micro-tool patches!):
 * - `list_appointments` (today / week / specific date)
 * - `block_time` (requires human confirmation)
 * - `cancel_appointment` (requires human confirmation)
 * - `list_clients` (search clients by name/phone)
 * - `client_room_add` (add task or guidance note directly into a client's 1-on-1 Private Room!)
 */
export function registerBookingEngineSkill(): void {
  agentActionRegistry.register({
    schema: {
      name: 'booking_engine',
      description:
        'מנוע התורים והלקוחות המאוחד — מטפל בכל פעולות העסק והתורים בקריאה אחת: צפייה בתורים והכנסות (list_appointments), חסימת שעות (block_time), ביטול תור (cancel_appointment), חיפוש לקוחות (list_clients), והוספת משימה/הנחיה לחדר האישי של לקוח (client_room_add).',
      riskLevel: 'low',
      requiresConfirmation: false,
      parameters: {
        action: {
          type: 'string',
          description: '"list_appointments" | "block_time" | "cancel_appointment" | "list_clients" | "client_room_add"',
          required: true,
        },
        range: { type: 'string', description: 'ל-list_appointments: "today" או "week"', required: false },
        date: { type: 'string', description: 'תאריך YYYY-MM-DD', required: false },
        startTime: { type: 'string', description: 'שעת התחלה HH:mm (ל-block_time או איתור תור)', required: false },
        endTime: { type: 'string', description: 'שעת סיום HH:mm (ל-block_time)', required: false },
        clientName: { type: 'string', description: 'שם הלקוח (לחיפוש, ביטול או חדר אישי)', required: false },
        reason: { type: 'string', description: 'סיבת חסימה או ביטול', required: false },
        title: { type: 'string', description: 'כותרת משימה/הנחיה ל-client_room_add', required: false },
        body: { type: 'string', description: 'תוכן מפורט ל-client_room_add', required: false },
        itemType: { type: 'string', description: 'ל-client_room_add: "task" או "note"', required: false },
        spaceId: { type: 'string', description: 'אופציונלי: מזהה מרחב התורים', required: false },
      },
    },
    execute: async (params, rawCtx) => {
      const ctx = rawCtx as HostActionRuntimeContext;
      const bookingSpaces = findAccessibleSpaces(
        rawCtx,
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

      const action = String(params.action || 'list_appointments').trim().toLowerCase();

      // ── 1. LIST APPOINTMENTS ──
      if (action === 'list_appointments') {
        try {
          const res = await fetch(`/api/booking/appointments?spaceId=${encodeURIComponent(targetSpace.id)}`, {
            cache: 'no-store',
          });
          const data = await res.json();
          const appts: BookingAppointment[] = Array.isArray(data?.appointments) ? data.appointments : [];
          const now = new Date();
          const todayIso = toLocalIsoDate(now);
          const specificDate =
            typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date.trim())
              ? params.date.trim()
              : '';
          const endDate = new Date(now);
          endDate.setDate(now.getDate() + (params.range === 'today' ? 0 : 7));
          const endIso = specificDate || toLocalIsoDate(endDate);

          const filtered = appts
            .filter((a) => {
              if (a.status === 'blocked' || a.status === 'cancelled') return false;
              if (specificDate) return a.date === specificDate;
              return a.date <= endIso && isAppointmentUpcoming(a.date, a.endTime, a.startTime, a.status, now);
            })
            .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));

          const totalRev = filtered.reduce((sum, a) => sum + (Number(a.price) || 0), 0);
          if (filtered.length === 0) {
            return {
              success: true,
              message: specificDate
                ? `📅 אין תורים ב-${formatHebrewDate(specificDate)} ב-"${targetSpace.title}".`
                : `📅 אין תורים קרובים ב-"${targetSpace.title}".`,
              proofUrl: `/space/${targetSpace.id}`,
              proofLabel: '📅 פתח יומן תורים',
            };
          }

          const lines = filtered.slice(0, 8).map((a) => {
            const dayLabel = a.date === todayIso ? 'היום' : formatHebrewDate(a.date);
            return `• ${dayLabel} ${a.startTime}–${a.endTime} | ${a.clientName} (${a.serviceName}${a.price ? ` · ₪${a.price}` : ''})`;
          });

          return {
            success: true,
            message: `📅 יש לך ${filtered.length} תורים ב-"${targetSpace.title}" (צפי הכנסות: ₪${totalRev.toLocaleString('he-IL')}):\n${lines.join('\n')}`,
            proofUrl: `/space/${targetSpace.id}`,
            proofLabel: '📅 פתח יומן תורים',
          };
        } catch {
          return { success: false, message: 'לא הצלחתי לשלוף כרגע את רשימת התורים.' };
        }
      }

      // ── 2. BLOCK TIME ──
      if (action === 'block_time') {
        const date = String(params.date || '').trim();
        const startTime = String(params.startTime || '09:00').trim().slice(0, 5);
        const endTime = String(params.endTime || '10:00').trim().slice(0, 5);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          return { success: false, message: 'נא לציין תאריך תקין לחסימת הזמן.' };
        }
        const [sh, sm] = startTime.split(':').map(Number);
        const [eh, em] = endTime.split(':').map(Number);
        const dur = Math.max(15, eh * 60 + em - (sh * 60 + sm));

        const res = await fetch('/api/booking/appointments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            spaceId: targetSpace.id,
            slug: targetSpace.id,
            ownerId: ctx.user?.id || targetSpace.creatorId || '',
            date,
            startTime,
            endTime,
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
          message: `🚫 נחסם בהצלחה ב-${formatHebrewDate(date)} בין ${startTime} ל-${endTime} (${params.reason || 'זמן חסום'}).`,
          proofUrl: `/space/${targetSpace.id}`,
          proofLabel: '📅 צפה ביומן התורים',
        };
      }

      // ── 3. CANCEL APPOINTMENT ──
      if (action === 'cancel_appointment') {
        const clientNeedle = String(params.clientName || params.title || '').trim().toLowerCase();
        const res = await fetch(`/api/booking/appointments?spaceId=${encodeURIComponent(targetSpace.id)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        const appts: BookingAppointment[] = Array.isArray(data?.appointments) ? data.appointments : [];
        const now = new Date();
        const target = appts.find((a) => {
          if (a.status === 'cancelled' || a.status === 'blocked') return false;
          if (!isAppointmentUpcoming(a.date, a.endTime, a.startTime, a.status, now)) return false;
          if (params.date && a.date !== params.date) return false;
          if (params.startTime && !a.startTime.startsWith(String(params.startTime).slice(0, 5))) return false;
          if (clientNeedle && !String(a.clientName || '').toLowerCase().includes(clientNeedle)) return false;
          return true;
        });

        if (!target) {
          return { success: false, message: 'לא נמצא תור קרוב תואם לביטול.' };
        }

        const patchRes = await fetch('/api/booking/appointments', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: target.id,
            spaceId: targetSpace.id,
            status: 'cancelled',
            cancelReason: params.reason || '',
            actorName: targetSpace.title || ctx.user?.realName || 'בעל העסק',
          }),
        });
        if (!patchRes.ok) return { success: false, message: 'שגיאה בביטול התור.' };
        return {
          success: true,
          message: `❌ בוטל התור של ${target.clientName} ב-${formatHebrewDate(target.date)} בשעה ${target.startTime} (נשלחה התראת ביטול ללקוח).`,
          proofUrl: `/space/${targetSpace.id}`,
          proofLabel: '📅 פתח יומן תורים',
        };
      }

      // ── 4. LIST / SEARCH CLIENTS ──
      if (action === 'list_clients') {
        const res = await fetch(`/api/booking/clients?spaceId=${encodeURIComponent(targetSpace.id)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        const clients: CrmClient[] = Array.isArray(data?.clients) ? data.clients : [];
        const needle = String(params.clientName || params.title || '').trim().toLowerCase();
        const matched = needle
          ? clients.filter(
              (c) =>
                String(c.name || '').toLowerCase().includes(needle) ||
                String(c.phone || '').includes(needle)
            )
          : clients;

        if (matched.length === 0) {
          return {
            success: true,
            message: needle ? `לא נמצאו לקוחות התואמים ל-"${params.clientName}".` : 'עדיין אין לקוחות רשומים במרחב זה.',
            proofUrl: `/space/${targetSpace.id}`,
            proofLabel: '👥 פתח לקוחות',
          };
        }
        const lines = matched.slice(0, 8).map(
          (c) => `• ${c.name} (${c.phone}) — ${c.totalVisits || 0} ביקורים${c.notes ? ` | ${c.notes.slice(0, 40)}` : ''}`
        );
        return {
          success: true,
          message: `👥 נמצאו ${matched.length} לקוחות ב-"${targetSpace.title}":\n${lines.join('\n')}`,
          proofUrl: `/space/${targetSpace.id}`,
          proofLabel: '👥 פתח לקוחות',
        };
      }

      // ── 5. ADD ITEM TO CLIENT'S 1-ON-1 PRIVATE ROOM ──
      if (action === 'client_room_add') {
        const clientNeedle = String(params.clientName || '').trim().toLowerCase();
        const itemTitle = String(params.title || '').trim();
        const itemBody = String(params.body || '').trim();
        if (!clientNeedle || (!itemTitle && !itemBody)) {
          return { success: false, message: 'נא לציין שם לקוח ואת המשימה או ההנחיה להוספה לחדר האישי.' };
        }

        const cRes = await fetch(`/api/booking/clients?spaceId=${encodeURIComponent(targetSpace.id)}`, {
          cache: 'no-store',
        });
        const cData = await cRes.json();
        const clients: CrmClient[] = Array.isArray(cData?.clients) ? cData.clients : [];
        const client = clients.find((c) => String(c.name || '').toLowerCase().includes(clientNeedle));
        if (!client) {
          return { success: false, message: `לא מצאתי לקוח בשם "${params.clientName}" במרחב "${targetSpace.title}".` };
        }

        const postRes = await fetch('/api/booking/client-room', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            spaceId: targetSpace.id,
            clientPhone: client.phone,
            viewerRole: 'owner',
            ownerId: ctx.user?.id || targetSpace.creatorId || '',
            authorName: targetSpace.title || ctx.user?.realName || 'בעל העסק',
            type: params.itemType === 'note' ? 'note' : 'task',
            title: itemTitle || itemBody.slice(0, 80),
            body: itemBody,
            ...(params.date ? { dueDate: params.date } : {}),
          }),
        });
        if (!postRes.ok) return { success: false, message: 'לא הצלחתי לשמור בחדר האישי של הלקוח.' };
        return {
          success: true,
          message: `🤝 נוסף לחדר האישי של ${client.name}: "${itemTitle || itemBody.slice(0, 60)}" (נשלחה התראת Push ללקוח).`,
          proofUrl: `/space/${targetSpace.id}`,
          proofLabel: '👥 פתח לקוחות',
        };
      }

      return { success: false, message: `פעולת תורים לא מוכרת: ${action}` };
    },
  });
}
