import { saveAs } from 'file-saver';
import { normalizeToYMD } from './dateUtils';
import { calculateExpenseVat } from './vatUtils';

/**
 * Universal, cross-platform CSV download utility.
 * Single Source of Truth for Excel / CSV exports.
 * 
 * Works seamlessly across:
 * - Desktop Chrome, Firefox, Edge, Safari
 * - Mobile Chrome & Samsung Internet (Android)
 * - Mobile Safari (iOS)
 * - PWA Standalone Mode (Android & iOS)
 */
export async function downloadCSV(filename: string, csvContent: string): Promise<boolean> {
  try {
    // 1. Ensure UTF-8 BOM so Excel opens Hebrew and Arabic correctly without garbled text
    const fullContent = csvContent.startsWith('\uFEFF') ? csvContent : '\uFEFF' + csvContent;
    const cleanFilename = filename.endsWith('.csv') ? filename : `${filename}.csv`;

    // 2. Create proper MIME type blob for Excel/CSV
    const blob = new Blob([fullContent], { type: 'text/csv;charset=utf-8;' });

    // 3. First priority: file-saver saveAs (Handles browser-specific quirks, Android WebViews, iOS WebKit)
    if (typeof window !== 'undefined') {
      try {
        saveAs(blob, cleanFilename);
        return true;
      } catch (saveAsError) {
        console.warn('file-saver saveAs failed, trying fallback anchor:', saveAsError);
      }
    }

    // 4. Fallback anchor click with delayed URL revocation
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', cleanFilename);
    link.setAttribute('target', '_blank');
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // CRITICAL: NEVER revoke immediately! Delay revocation by 60 seconds so browser download manager has time to complete
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }, 60000);

    return true;
  } catch (error) {
    console.error('downloadCSV fatal error:', error);
    return false;
  }
}

/**
 * Generates formatted CSV content for invoices conforming to user-specified order:
 * Columns: 1: ספק, 2: סכום, 3: משלם, 4: תאריך, 5: קטגוריה, 6: מסמך מצורף, 7: סטטוס
 * Followed by an empty line, prominent framed summary row with clean 'סה"כ כולל:' and numeric sum.
 */
export function generateInvoicesCSV(
  invoices: any[],
  spaceTitle: string,
  rangeTitle: string = 'all',
  includeNonTax: boolean = false
): string {
  const effectiveInvoices = (invoices || []).filter((inv) => includeNonTax || !inv?.nonTaxExpense);
  const escapeCSV = (val: any) => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  // Columns: סוג תנועה, ספק / מקור, סכום כולל, סכום לפני מע"מ, סכום מע"מ, סטטוס מע"מ, משלם / מקבל, תאריך, קטגוריה, מסמך מצורף, סטטוס
  const headers = ['סוג', 'ספק / מקור', 'סכום כולל', 'סכום לפני מע"מ', 'סכום מע"מ', 'סטטוס מע"מ', 'משלם / מקבל', 'תאריך', 'קטגוריה', 'מסמך מצורף', 'סטטוס'];

  const formatStatus = (status: string) => {
    if (status === 'approved') return 'מאושר';
    if (status === 'rejected') return 'נדחה';
    return 'ממתין לאישור';
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '';
    const ymd = normalizeToYMD(dateStr);
    if (ymd) return ymd.split('-').reverse().join('.');
    return dateStr;
  };

  let totalExpenseGross = 0;
  let totalExpenseNet = 0;
  let totalExpenseVat = 0;
  let totalIncome = 0;
  let expenseCount = 0;
  let incomeCount = 0;

  const rows = effectiveInvoices.map(inv => {
    const rawAmt = Number(inv.amount || 0);
    const isIncome = inv.type === 'income';
    const isNonTax = Boolean(inv.nonTaxExpense);
    const isExempt = Boolean(inv.isNoVat) || isNonTax || isIncome || Number(inv.vatRate) === 0;
    const vatCalc = calculateExpenseVat(rawAmt, isExempt, inv.vatRate ?? 18);

    if (isIncome) {
      totalIncome += rawAmt;
      incomeCount++;
    } else if (inv.type !== 'transfer') {
      totalExpenseGross += vatCalc.totalAmount;
      totalExpenseNet += vatCalc.beforeVatAmount;
      totalExpenseVat += vatCalc.vatAmount;
      expenseCount++;
    }

    return [
      isIncome ? 'הכנסה' : (inv.type === 'transfer' ? 'העברה' : isNonTax ? 'הוצאה פנימית (לא למס)' : 'הוצאה'),
      inv.supplier || '',
      vatCalc.totalAmount,
      vatCalc.beforeVatAmount,
      vatCalc.vatAmount,
      isNonTax ? 'פנימי — ללא חשבונית (0%)' : (isExempt ? 'ללא מע״מ (פטור)' : `כולל מע״מ (${vatCalc.vatRate}%)`),
      inv.payerName || '',
      formatDate(inv.date),
      inv.category || 'כללי',
      inv.hasAttachment ? 'כן' : (isNonTax ? 'פנימי (ללא חשבונית)' : 'לא'),
      formatStatus(inv.status)
    ];
  });

  totalExpenseGross = Number(totalExpenseGross.toFixed(2));
  totalExpenseNet = Number(totalExpenseNet.toFixed(2));
  totalExpenseVat = Number(totalExpenseVat.toFixed(2));
  totalIncome = Number(totalIncome.toFixed(2));

  // Empty separator row
  rows.push(['', '', '', '', '', '', '', '', '', '', '']);

  // Distinct visual framing line
  const borderLine = ['════════════', '════════════════', '════════════════', '════════════════', '════════════════', '════════════════', '════════════════', '════════════════', '════════════════', '════════════════', '════════════════'];
  rows.push(borderLine);

  rows.push([
    'סיכום',
    'סה״כ הוצאות מוכרות:',
    totalExpenseGross,
    totalExpenseNet,
    totalExpenseVat,
    'סיכום מע״מ הוצאות',
    `₪${totalExpenseGross.toLocaleString('he-IL')}`,
    `הוצאות: ${expenseCount}`,
    '',
    '',
    ''
  ]);

  if (incomeCount > 0) {
    const netProfit = Number((totalIncome - totalExpenseGross).toFixed(2));
    rows.push([
      'סיכום',
      'סה״כ הכנסות:',
      totalIncome,
      totalIncome,
      0,
      'פטור / ללא מע״מ',
      `₪${totalIncome.toLocaleString('he-IL')}`,
      `הכנסות: ${incomeCount}`,
      '',
      '',
      ''
    ]);
    rows.push([
      'מאזן',
      'רווח נטו (הכנסות פחות הוצאות):',
      netProfit,
      '',
      '',
      'לצורך מס הכנסה / רו״ח',
      `₪${netProfit.toLocaleString('he-IL')}`,
      '',
      '',
      '',
      ''
    ]);
  }

  // Bottom framing line
  rows.push(borderLine);

  return '\uFEFF' + [headers, ...rows].map(r => r.map(c => escapeCSV(c)).join(',')).join('\n');
}
