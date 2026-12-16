import { agentActionRegistry } from '../assistantActionRegistry';
import type { HostActionRuntimeContext } from '../assistantActionExecutor';
import { fetchVisibleRentalLedgers, findAccessibleSpaces } from './engineHelpers';
import { computeLedgerTotals } from '@/services/contractLedgerService';
import { toLocalIsoDate } from '@/utils/bookingSlots';

/**
 * Unified Apple-Style Finance & Rental Engine (`finance_rental_engine`).
 * Single tool handling ALL Finance & Rental queries semantically (zero micro-tool patches!):
 * - `finance_summary` (total expenses, income & per-partner totals)
 * - `missing_invoices` (expenses missing tax invoice ⚠️ + bank-transfer supporting docs distinction)
 * - `list_expenses` (search/filter expenses by supplier, category, or partner)
 * - `rental_status` (rent collected vs open balance + due/overdue rent payments)
 */
export function registerFinanceRentalEngineSkill(): void {
  agentActionRegistry.register({
    schema: {
      name: 'finance_rental_engine',
      description:
        'מנוע הכספים והשכירות המאוחד — מטפל בכל שאלות הכספים, ההוצאות, החשבוניות והשכירות בקריאה אחת: סיכום כספי ומאזן שותפים (finance_summary), סריקת הוצאות חסרות חשבונית מס (missing_invoices), חיפוש וסינון הוצאות לפי ספק/קטגוריה/משלם (list_expenses), ומצב גביית שכירות ונכסים (rental_status).',
      riskLevel: 'low',
      requiresConfirmation: false,
      parameters: {
        action: {
          type: 'string',
          description: '"finance_summary" | "missing_invoices" | "list_expenses" | "rental_status"',
          required: true,
        },
        spaceName: { type: 'string', description: 'אופציונלי: שם מרחב ספציפי (למשל "גולדה 20", "בת ים", "שכירות")', required: false },
        spaceId: { type: 'string', description: 'אופציונלי: מזהה מרחב', required: false },
        searchQuery: { type: 'string', description: 'אופציונלי (ל-list_expenses): שם ספק, קטגוריה או משלם', required: false },
      },
    },
    execute: async (params, rawCtx) => {
      const ctx = rawCtx as HostActionRuntimeContext;
      const action = String(params.action || 'finance_summary').trim().toLowerCase();
      const spaceNeedle = String(params.spaceName || '').trim().toLowerCase();

      const matchSpace = (s: any) => {
        if (params.spaceId && s.id !== params.spaceId) return false;
        if (spaceNeedle && !String(s.title || '').toLowerCase().includes(spaceNeedle)) return false;
        return true;
      };

      // ── 1. RENTAL STATUS ──
      if (action === 'rental_status') {
        const rentalSpaces = findAccessibleSpaces(rawCtx, (s) => s.templateId === 'rental' && matchSpace(s));
        const targetSpace = rentalSpaces[0];
        if (!targetSpace) {
          return { success: false, message: 'לא נמצא מרחב שכירות ונכסים תואם בחשבונך.' };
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
      }

      const finSpaces = findAccessibleSpaces(
        rawCtx,
        (s) => Array.isArray(s.features) && s.features.includes('finance') && matchSpace(s)
      );
      if (finSpaces.length === 0) {
        return { success: false, message: 'לא נמצאו מרחבים עם מנוע כספים התואמים לבקשה.' };
      }

      // ── 2. MISSING TAX INVOICES AUDIT ──
      if (action === 'missing_invoices') {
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
            message: '✅ מעולה! לכל ההוצאות במרחבים שנבדקו כבר מצורפת חשבונית מס רשמית.',
          };
        }

        return {
          success: true,
          message: `🧾 נמצאו ${missingItems.length} הוצאות שחסרה להן חשבונית מס (סה״כ ₪${totalMissingAmount.toLocaleString('he-IL')}${withBankProofCount > 0 ? `, מתוכן ל-${withBankProofCount} יש אישור העברה בנקאית` : ''}):\n${missingItems.slice(0, 7).join('\n')}`,
          proofUrl: `/space/${finSpaces[0].id}?tab=transactions`,
          proofLabel: '🧾 צפה בהוצאות',
        };
      }

      // ── 3. LIST / SEARCH EXPENSES ──
      if (action === 'list_expenses') {
        const q = String(params.searchQuery || '').trim().toLowerCase();
        const rows: Array<{ date: string; line: string; amount: number }> = [];

        finSpaces.forEach((sp: any) => {
          const invoices = Array.isArray(sp.invoices) ? sp.invoices : [];
          invoices.forEach((inv: any) => {
            if (!inv || inv.isActive === false) return;
            const hay = `${inv.supplier || ''} ${inv.category || ''} ${inv.payer || ''} ${inv.notes || ''}`.toLowerCase();
            if (q && !hay.includes(q)) return;
            const amt = Number(inv.amount) || 0;
            const kind = inv.type === 'income' ? '💰 הכנסה' : '🧾 הוצאה';
            rows.push({
              date: String(inv.date || ''),
              amount: amt,
              line: `• ${sp.title} | ${kind}: ${inv.supplier || inv.category || 'פריט'} — ₪${amt.toLocaleString('he-IL')} (${inv.payer || 'לא צוין'}, ${inv.date || ''})`,
            });
          });
        });

        rows.sort((a, b) => b.date.localeCompare(a.date));
        if (rows.length === 0) {
          return {
            success: true,
            message: q ? `לא נמצאו תנועות כספיות התואמות ל-"${params.searchQuery}".` : 'אין תנועות כספיות רשומות.',
          };
        }
        const sum = rows.reduce((s, r) => s + r.amount, 0);
        return {
          success: true,
          message: `📊 נמצאו ${rows.length} תנועות (סה״כ ₪${sum.toLocaleString('he-IL')}):\n${rows.slice(0, 8).map((r) => r.line).join('\n')}`,
          proofUrl: `/space/${finSpaces[0].id}?tab=transactions`,
          proofLabel: '💰 פתח כספים',
        };
      }

      // ── 4. FINANCE SUMMARY (Totals & Per-Partner Breakdown) ──
      const blocks: string[] = [];
      finSpaces.slice(0, 4).forEach((sp: any) => {
        const invoices = Array.isArray(sp.invoices) ? sp.invoices : [];
        let expTotal = 0;
        let incTotal = 0;
        const byPayer: Record<string, number> = {};
        invoices.forEach((inv: any) => {
          if (!inv || inv.isActive === false) return;
          const amt = Number(inv.amount) || 0;
          if (inv.type === 'income') {
            incTotal += amt;
          } else if (inv.type !== 'transfer' && inv.type !== 'settlement') {
            expTotal += amt;
            const payer = String(inv.payer || 'אורח / לא משויך').trim();
            byPayer[payer] = (byPayer[payer] || 0) + amt;
          }
        });
        const payerBreakdown = Object.entries(byPayer)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([p, v]) => `${p}: ₪${v.toLocaleString('he-IL')}`)
          .join(' | ');
        blocks.push(
          `• ${sp.title}: הוצאות ₪${expTotal.toLocaleString('he-IL')}${incTotal > 0 ? ` | הכנסות ₪${incTotal.toLocaleString('he-IL')}` : ''}${payerBreakdown ? `\n  (${payerBreakdown})` : ''}`
        );
      });

      return {
        success: true,
        message: `💰 סיכום כספי:\n${blocks.join('\n')}`,
        proofUrl: `/space/${finSpaces[0].id}`,
        proofLabel: '💰 פתח מרחב',
      };
    },
  });
}
