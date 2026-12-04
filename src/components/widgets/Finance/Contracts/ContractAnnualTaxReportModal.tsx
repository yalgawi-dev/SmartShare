'use client';

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  computeRequiredDeletionApprovers,
  PROPERTY_EXPENSE_CATEGORY_LABELS,
} from '@/services/contractLedgerService';
import type { ContractLedger, ContractPropertyExpenseCategory } from '@/types/contractLedger';

interface ContractAnnualTaxReportModalProps {
  space: any;
  ledgers: ContractLedger[];
  currentUser: any;
  onClose: () => void;
}

function extractYear(dateStr?: string): string {
  if (!dateStr) return String(new Date().getFullYear());
  const iso = dateStr.match(/^(\d{4})-/);
  if (iso) return iso[1];
  const dmy = dateStr.match(/(\d{4})$/);
  if (dmy) return dmy[1];
  return String(new Date().getFullYear());
}

export const ContractAnnualTaxReportModal: React.FC<ContractAnnualTaxReportModalProps> = ({
  space,
  ledgers,
  currentUser,
  onClose,
}) => {
  const incomeLedgers = useMemo(
    () => ledgers.filter((l) => !l.deletedAt && l.direction === 'income'),
    [ledgers]
  );

  const availableYears = useMemo(() => {
    const yrs = new Set<string>([String(new Date().getFullYear())]);
    incomeLedgers.forEach((l) => {
      (l.payments || []).forEach((p) => yrs.add(extractYear(p.date)));
      (l.expenses || []).forEach((e) => yrs.add(extractYear(e.date)));
    });
    return Array.from(yrs).sort((a, b) => b.localeCompare(a));
  }, [incomeLedgers]);

  const [selectedYear, setSelectedYear] = useState<string>(() => availableYears[0] || String(new Date().getFullYear()));
  const [selectedLedgerId, setSelectedLedgerId] = useState<string>('all');

  const scopedLedgers = useMemo(
    () => (selectedLedgerId === 'all' ? incomeLedgers : incomeLedgers.filter((l) => l.id === selectedLedgerId)),
    [incomeLedgers, selectedLedgerId]
  );

  const reportData = useMemo(() => {
    let grossIncome = 0;
    let totalDeductibleExpenses = 0;
    let receiptsCount = 0;
    let totalExpenseRows = 0;

    const categoryTotals = new Map<ContractPropertyExpenseCategory, { amount: number; count: number; withReceipt: number }>();
    const partnerMap = new Map<string, { userId: string; name: string; incomeShare: number; expenseShare: number }>();

    const ledgerRows: Array<{
      date: string;
      type: 'הכנסה' | 'הוצאה';
      property: string;
      description: string;
      category: string;
      amount: number;
      actor: string;
      receiptUrl?: string;
    }> = [];

    const ensurePartner = (uid: string, name: string) => {
      if (!partnerMap.has(uid)) {
        partnerMap.set(uid, { userId: uid, name, incomeShare: 0, expenseShare: 0 });
      }
      return partnerMap.get(uid)!;
    };

    scopedLedgers.forEach((led) => {
      const cardPartners = computeRequiredDeletionApprovers(led, space, currentUser);

      // 1. Income Payments in selected year
      (led.payments || []).forEach((p) => {
        if (extractYear(p.date) !== selectedYear) return;
        const amt = Number(p.amount) || 0;
        grossIncome += amt;

        cardPartners.forEach((cp) => {
          const entry = ensurePartner(cp.userId, cp.name);
          entry.incomeShare += (amt * cp.sharePct) / 100;
        });

        ledgerRows.push({
          date: p.date || '',
          type: 'הכנסה',
          property: led.title,
          description: p.note || `תשלום מ-${led.counterpartyName}`,
          category: led.profile === 'rental' ? 'שכר דירה' : 'הכנסת לקוח',
          amount: amt,
          actor: p.payerName || '',
          receiptUrl: p.attachmentUrl,
        });
      });

      // 2. Property Maintenance / Tax-Deductible Expenses in selected year
      (led.expenses || []).forEach((ex) => {
        if (extractYear(ex.date) !== selectedYear) return;
        if (ex.isTaxDeductible === false) return;
        const amt = Number(ex.amount) || 0;
        totalDeductibleExpenses += amt;
        totalExpenseRows += 1;
        if (ex.attachmentUrl) receiptsCount += 1;

        const prevCat = categoryTotals.get(ex.category) || { amount: 0, count: 0, withReceipt: 0 };
        categoryTotals.set(ex.category, {
          amount: prevCat.amount + amt,
          count: prevCat.count + 1,
          withReceipt: prevCat.withReceipt + (ex.attachmentUrl ? 1 : 0),
        });

        if (ex.shareMode === 'payer_only') {
          const entry = ensurePartner(ex.payerId, ex.payerName || 'שותף');
          entry.expenseShare += amt;
        } else if (ex.sharesSnapshot && Object.keys(ex.sharesSnapshot).length > 0) {
          Object.entries(ex.sharesSnapshot).forEach(([uid, pct]) => {
            const numPct = Number(pct) || 0;
            if (numPct <= 0) return;
            const matchedPartner = cardPartners.find((cp) => cp.userId === uid);
            const entry = ensurePartner(uid, matchedPartner?.name || 'שותף');
            entry.expenseShare += (amt * numPct) / 100;
          });
        } else {
          cardPartners.forEach((cp) => {
            const entry = ensurePartner(cp.userId, cp.name);
            entry.expenseShare += (amt * cp.sharePct) / 100;
          });
        }

        ledgerRows.push({
          date: ex.date || '',
          type: 'הוצאה',
          property: led.title,
          description: ex.supplier ? `${ex.title} (${ex.supplier})` : ex.title,
          category: PROPERTY_EXPENSE_CATEGORY_LABELS[ex.category] || 'הוצאה',
          amount: -amt,
          actor: ex.payerName || '',
          receiptUrl: ex.attachmentUrl,
        });
      });
    });

    ledgerRows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const categories = Array.from(categoryTotals.entries())
      .map(([cat, stat]) => ({
        category: cat,
        label: PROPERTY_EXPENSE_CATEGORY_LABELS[cat] || cat,
        ...stat,
      }))
      .sort((a, b) => b.amount - a.amount);

    const partners = Array.from(partnerMap.values()).sort((a, b) => b.incomeShare - a.incomeShare);

    return {
      grossIncome,
      totalDeductibleExpenses,
      netProfit: grossIncome - totalDeductibleExpenses,
      receiptsCount,
      totalExpenseRows,
      categories,
      partners,
      ledgerRows,
    };
  }, [scopedLedgers, selectedYear, space, currentUser]);

  if (typeof document === 'undefined') return null;

  const handleExportCsv = () => {
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines: string[] = [];
    lines.push(`"דוח הכנסות והוצאות שנתי למס הכנסה — ${space?.title || 'מרחב'} (${selectedYear})"`);
    lines.push('');
    lines.push(['סיכום שנתי', 'סכום (₪)'].map(esc).join(','));
    lines.push(['סה״כ הכנסות ברוטו', reportData.grossIncome.toFixed(2)].map(esc).join(','));
    lines.push(['סה״כ הוצאות מוכרות', reportData.totalDeductibleExpenses.toFixed(2)].map(esc).join(','));
    lines.push(['רווח נטו חייב במס', reportData.netProfit.toFixed(2)].map(esc).join(','));
    lines.push('');
    lines.push(['חלוקה בין שותפים', 'חלק בהכנסות (₪)', 'חלק בהוצאות (₪)', 'רווח נטו (₪)'].map(esc).join(','));
    reportData.partners.forEach((p) => {
      lines.push(
        [p.name, p.incomeShare.toFixed(2), p.expenseShare.toFixed(2), (p.incomeShare - p.expenseShare).toFixed(2)]
          .map(esc)
          .join(',')
      );
    });
    lines.push('');
    lines.push(['תאריך', 'סוג', 'נכס / כרטיסייה', 'תיאור', 'קטגוריה', 'סכום (₪)', 'גורם מבצע', 'קישור לקבלה'].map(esc).join(','));
    reportData.ledgerRows.forEach((r) => {
      lines.push([r.date, r.type, r.property, r.description, r.category, r.amount.toFixed(2), r.actor, r.receiptUrl || ''].map(esc).join(','));
    });

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tax_report_${selectedYear}_${(space?.title || 'space').replace(/\s+/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000000,
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
      }}
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '540px',
          maxHeight: '90dvh',
          background: '#ffffff',
          borderRadius: '22px',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.36)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '0.95rem 1.1rem',
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
            color: '#ffffff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 900 }}>
              📑 דוח הכנסות והוצאות למס הכנסה
            </h3>
            <div style={{ fontSize: '0.72rem', color: '#cbd5e1', fontWeight: 600, marginTop: '2px' }}>
              {space?.title || 'מרחב'} • סיכום שנתי מסודר לרו״ח
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: 'rgba(255,255,255,0.16)',
              color: '#ffffff',
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              cursor: 'pointer',
              fontWeight: 900,
            }}
          >
            ✕
          </button>
        </div>

        {/* Filters */}
        <div
          style={{
            padding: '0.65rem 1rem',
            background: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            display: 'grid',
            gridTemplateColumns: '115px 1fr',
            gap: '0.45rem',
          }}
        >
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            style={{
              padding: '0.45rem 0.55rem',
              borderRadius: '9px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              fontSize: '0.8rem',
              fontWeight: 800,
            }}
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                שנת {y}
              </option>
            ))}
          </select>
          <select
            value={selectedLedgerId}
            onChange={(e) => setSelectedLedgerId(e.target.value)}
            style={{
              padding: '0.45rem 0.55rem',
              borderRadius: '9px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              fontSize: '0.8rem',
              fontWeight: 800,
            }}
          >
            <option value="all">כל הנכסים והכרטיסיות ({incomeLedgers.length})</option>
            {incomeLedgers.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title} ({l.counterpartyName})
              </option>
            ))}
          </select>
        </div>

        {/* Scrollable Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0.95rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {/* 3 Big-Tech KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>
            <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '13px', padding: '0.65rem 0.55rem', textAlign: 'center' }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#065f46' }}>💰 הכנסות ברוטו</div>
              <div dir="ltr" style={{ fontSize: '0.96rem', fontWeight: 900, color: '#047857', marginTop: '3px' }}>
                {reportData.grossIncome.toLocaleString('he-IL')} ₪
              </div>
            </div>
            <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '13px', padding: '0.65rem 0.55rem', textAlign: 'center' }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#9f1239' }}>🔧 הוצאות מוכרות</div>
              <div dir="ltr" style={{ fontSize: '0.96rem', fontWeight: 900, color: '#be123c', marginTop: '3px' }}>
                {reportData.totalDeductibleExpenses.toLocaleString('he-IL')} ₪
              </div>
            </div>
            <div style={{ background: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: '13px', padding: '0.65rem 0.55rem', textAlign: 'center' }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#334155' }}>📊 רווח נטו</div>
              <div
                dir="ltr"
                style={{
                  fontSize: '0.96rem',
                  fontWeight: 900,
                  color: reportData.netProfit >= 0 ? '#0f172a' : '#dc2626',
                  marginTop: '3px',
                }}
              >
                {reportData.netProfit.toLocaleString('he-IL')} ₪
              </div>
            </div>
          </div>

          {/* Partner Split Table */}
          {reportData.partners.length > 0 && (
            <div style={{ border: '1px solid #e2e8f0', borderRadius: '13px', overflow: 'hidden' }}>
              <div style={{ background: '#f8fafc', padding: '0.5rem 0.75rem', fontSize: '0.76rem', fontWeight: 900, color: '#0f172a', borderBottom: '1px solid #e2e8f0' }}>
                ⚖️ חלוקת מס לפי שותפים (בהתאם לאחוזי כל כרטיסייה)
              </div>
              <div style={{ padding: '0.5rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {reportData.partners.map((p) => {
                  const net = p.incomeShare - p.expenseShare;
                  return (
                    <div
                      key={p.userId}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1.3fr 1fr 1fr 1fr',
                        alignItems: 'center',
                        fontSize: '0.74rem',
                        fontWeight: 800,
                        paddingBottom: '0.35rem',
                        borderBottom: '1px solid #f1f5f9',
                      }}
                    >
                      <span style={{ color: '#0f172a' }}>{p.name}</span>
                      <span dir="ltr" style={{ color: '#059669', textAlign: 'center' }}>
                        +{Math.round(p.incomeShare).toLocaleString('he-IL')} ₪
                      </span>
                      <span dir="ltr" style={{ color: '#be123c', textAlign: 'center' }}>
                        -{Math.round(p.expenseShare).toLocaleString('he-IL')} ₪
                      </span>
                      <span dir="ltr" style={{ color: net >= 0 ? '#0f172a' : '#dc2626', textAlign: 'left', fontWeight: 900 }}>
                        {Math.round(net).toLocaleString('he-IL')} ₪
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Expense Category Breakdown */}
          <div style={{ border: '1px solid #e2e8f0', borderRadius: '13px', overflow: 'hidden' }}>
            <div
              style={{
                background: '#f8fafc',
                padding: '0.5rem 0.75rem',
                fontSize: '0.76rem',
                fontWeight: 900,
                color: '#0f172a',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span>🔧 פירוט הוצאות מוכרות לפי קטגוריה</span>
              <span style={{ fontSize: '0.7rem', color: '#475569', fontWeight: 700 }}>
                📎 {reportData.receiptsCount}/{reportData.totalExpenseRows} קבלות מצורפות
              </span>
            </div>
            {reportData.categories.length === 0 ? (
              <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.77rem', color: '#94a3b8' }}>
                לא נרשמו הוצאות תחזוקה מוכרות בשנת {selectedYear}.
              </div>
            ) : (
              <div style={{ padding: '0.6rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {reportData.categories.map((c) => {
                  const pct =
                    reportData.totalDeductibleExpenses > 0
                      ? Math.round((c.amount / reportData.totalDeductibleExpenses) * 100)
                      : 0;
                  return (
                    <div key={c.category} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 800 }}>
                        <span style={{ color: '#0f172a' }}>
                          {c.label} <span style={{ color: '#64748b', fontWeight: 700 }}>({c.count})</span>
                        </span>
                        <span dir="ltr" style={{ color: '#be123c' }}>
                          {c.amount.toLocaleString('he-IL')} ₪ ({pct}%)
                        </span>
                      </div>
                      <div style={{ height: '6px', borderRadius: '999px', background: '#f1f5f9', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #f43f5e, #be123c)' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div
          style={{
            padding: '0.75rem 1rem',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button
              type="button"
              onClick={handleExportCsv}
              style={{
                border: 'none',
                borderRadius: '10px',
                padding: '0.5rem 0.9rem',
                background: '#059669',
                color: '#ffffff',
                fontSize: '0.78rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              📊 ייצוא לאקסל (CSV)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              style={{
                border: '1px solid #cbd5e1',
                borderRadius: '10px',
                padding: '0.5rem 0.85rem',
                background: '#ffffff',
                color: '#334155',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              🖨️ הדפס / PDF
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              borderRadius: '10px',
              padding: '0.5rem 1rem',
              background: '#0f172a',
              color: '#ffffff',
              fontSize: '0.78rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            סגור
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
