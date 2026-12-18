import { collection, doc, getDocs, limit, query, updateDoc, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { agentActionRegistry } from '../assistantActionRegistry';
import type { HostActionRuntimeContext } from '../assistantActionExecutor';
import { findAccessibleSpaces } from './engineHelpers';
import { formatHebrewDate, timeToMinutes, toLocalIsoDate } from '@/utils/bookingSlots';
import { createCalendarEvent, createPersonalCalendarEvent } from '@/services/calendarService';
import { createLayerCalendarEvent } from '@/services/calendarLayerService';

/**
 * Unified Apple-Style Calendar Engine (`calendar_engine`).
 * Single tool handling ALL Calendar operations semantically across Personal, Shared Layers, and Spaces:
 * - `list` | `create` | `update` | `toggle_done` | `delete`
 */
export function registerCalendarEngineSkill(): void {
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

      // ── 1. LIST ──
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

      // ── 2. CREATE ──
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

        // Smart Kids Default (Apple Family Sharing behavior):
        // If user is a child/teen (non-owner member of an active Kids Layer) and did NOT explicitly ask for 'אישי',
        // default to their parent-configured Kids Layer so the parent sees it & can award XP!
        const explicitlyRequestedPersonal =
          layerNeedle === 'אישי' || layerNeedle === 'personal' || layerNeedle === 'יומן אישי';
        if (!isExplicitSharedLayer && !explicitlyRequestedPersonal) {
          try {
            const kidsLayersSnap = await Promise.race([
              getDocs(query(collection(db, 'calendar_layers'), where('memberIds', 'array-contains', uid), limit(20))),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
            ]);
            let kidLayer: { id: string; title: string } | null = null;
            if (kidsLayersSnap) {
              kidsLayersSnap.forEach((d) => {
                if (kidLayer) return;
                const data: any = d.data();
                if (data?.isKidsLayer === true && data?.ownerId && data.ownerId !== uid) {
                  kidLayer = { id: d.id, title: data.title || 'יומן הילדים' };
                }
              });
            }
            if (kidLayer) {
              const kl = kidLayer as { id: string; title: string };
              const conflictWarn = await checkConflictNotice(date, cleanTime, ['calendar_layers', kl.id, 'events']);
              await createLayerCalendarEvent(kl.id, { ...baseEvent, visibility: 'shared' });
              return {
                success: true,
                message: `נשמר ביומן "${kl.title}" ל-${formatHebrewDate(date)}${cleanTime ? ` בשעה ${cleanTime}` : ''}: "${title}".${conflictWarn}`,
                proofUrl: '/calendar',
                proofLabel: '📅 פתח יומן',
              };
            }
          } catch {}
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

      // ── 3. UPDATE ──
      if (action === 'update') {
        const searchTitle = String(params.title || '').trim();
        if (!searchTitle) return { success: false, message: 'נא לציין איזה אירוע לעדכן או להעביר.' };
        const hintDate =
          (typeof params.fromDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.fromDate.trim()) && params.fromDate.trim()) ||
          (typeof params.date === 'string' && !params.newDate && /^\d{4}-\d{2}-\d{2}$/.test(params.date.trim()) ? '' : String(params.date || '').trim());
        const best = await findBestEvent(searchTitle, /^\d{4}-\d{2}-\d{2}$/.test(hintDate) ? hintDate : undefined);
        if (!best) {
          return { success: false, message: `לא מצאתי ביומנים שלך אירוע קיים בשם "${searchTitle}" כדי לעדכן — לא יצרתי כפילות.` };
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

      // ── 4. TOGGLE DONE ──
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

      // ── 5. DELETE ──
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
