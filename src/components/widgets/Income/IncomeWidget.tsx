'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import {
  computeIncomeSummary,
  createSpaceIncome,
  softDeleteSpaceIncome,
  subscribeSpaceIncomes,
  updateSpaceIncome,
} from '@/services/incomeService';
import type { IncomeRecord } from '@/types/income';
import { IncomeSummaryCard } from './IncomeSummaryCard';
import { IncomeList } from './IncomeList';
import { IncomeFormModal, type IncomeMemberOption } from './IncomeFormModal';

interface IncomeWidgetProps {
  space: any;
  /** Optional: passed ONLY when `finance` is also enabled in this Space (puzzle-piece decoupling — Rule 16) */
  hasFinanceModule?: boolean;
}

/**
 * Standalone Income Engine (`IncomeWidget` — ADR-021)
 * 100% independent of Finance / Expenses / Partners.
 * Uses dedicated Firestore sub-collection `spaces/{spaceId}/incomes`.
 */
export const IncomeWidget: React.FC<IncomeWidgetProps> = ({
  space,
  hasFinanceModule = false,
}) => {
  const { user } = useAuth();
  const [allIncomes, setAllIncomes] = useState<IncomeRecord[]>([]);
  const [loaded, setLoaded] = useState(false);

  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0..11
  const [monthMode, setMonthMode] = useState<'month' | 'all'>('month');

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<IncomeRecord | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3000);
  };

  useEffect(() => {
    if (!space?.id) return;
    const unsub = subscribeSpaceIncomes(space.id, (list) => {
      setAllIncomes(list);
      setLoaded(true);
    });
    return () => unsub();
  }, [space?.id]);

  const monthPrefix = useMemo(() => {
    if (monthMode === 'all') return 'all' as const;
    return `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  }, [monthMode, viewYear, viewMonth]);

  // Optional puzzle-piece read of Space monthly expenses ONLY if Finance is enabled
  const optionalMonthlyExpenses = useMemo(() => {
    if (!hasFinanceModule || !Array.isArray(space?.invoices)) return undefined;
    return space.invoices.reduce((sum: number, inv: any) => {
      if (!inv || inv.isActive === false) return sum;
      if (inv.type === 'transfer' || inv.type === 'income') return sum;
      if (inv.status === 'dispute') return sum;
      if (inv.category === 'cashbox_equity' || inv.category === 'cashbox_withdrawal') return sum;
      if (monthPrefix !== 'all') {
        const dStr = String(inv.date || '');
        if (!dStr.startsWith(monthPrefix)) return sum;
      }
      return sum + (Number(inv.amount) || 0);
    }, 0);
  }, [hasFinanceModule, space?.invoices, monthPrefix]);

  const activeItems = useMemo(
    () =>
      allIncomes.filter((it) => {
        if (it.deletedAt) return false;
        if (monthPrefix === 'all') return true;
        return typeof it.date === 'string' && it.date.startsWith(monthPrefix);
      }),
    [allIncomes, monthPrefix]
  );

  const deletedItems = useMemo(
    () => allIncomes.filter((it) => Boolean(it.deletedAt)).slice(0, 25),
    [allIncomes]
  );

  const summary = useMemo(
    () => computeIncomeSummary(allIncomes, monthPrefix, optionalMonthlyExpenses),
    [allIncomes, monthPrefix, optionalMonthlyExpenses]
  );

  const memberOptions: IncomeMemberOption[] = useMemo(() => {
    const raw = Array.isArray(space?.members) ? space.members : [];
    return raw
      .filter((m: any) => m && m.userId && m.isActive !== false && m.status !== 'removed')
      .map((m: any) => ({ id: m.userId, name: m.name || 'שותף' }));
  }, [space?.members]);

  const handleShiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const handleSave = async (
    payload: Omit<IncomeRecord, 'id' | 'spaceId' | 'createdAt'>,
    editingId?: string
  ) => {
    if (!space?.id) return;
    if (editingId) {
      await updateSpaceIncome(space.id, editingId, payload);
      showToast('✅ ההכנסה עודכנה בהצלחה!');
    } else {
      await createSpaceIncome(space.id, payload);
      showToast('💵 ההכנסה נשמרה בהצלחה!');
    }
  };

  const handleMarkReceived = async (item: IncomeRecord) => {
    if (!space?.id) return;
    await updateSpaceIncome(space.id, item.id, { status: 'received' });
    showToast(`✅ "${item.source}" סומנה כהתקבלה!`);
  };

  const handleDelete = async (item: IncomeRecord) => {
    if (!space?.id) return;
    const confirmed = window.confirm(`למחוק את ההכנסה "${item.source}" (₪${Number(item.amount || 0).toLocaleString('he-IL')})?`);
    if (!confirmed) return;
    await softDeleteSpaceIncome(
      space.id,
      item.id,
      user?.id || 'me',
      user?.realName || user?.nickname || 'משתמש'
    );
    showToast('🗑️ ההכנסה הועברה להיסטוריית המחיקות.');
  };

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', paddingBottom: '2rem' }}>
      {toast && (
        <div
          style={{
            padding: '0.55rem 0.85rem',
            borderRadius: '12px',
            background: '#065f46',
            color: '#ffffff',
            fontSize: '0.82rem',
            fontWeight: 800,
            textAlign: 'center',
            boxShadow: '0 6px 18px rgba(6,95,70,0.28)',
          }}
        >
          {toast}
        </div>
      )}

      <IncomeSummaryCard
        monthMode={monthMode}
        viewYear={viewYear}
        viewMonth={viewMonth}
        summary={summary}
        onShiftMonth={handleShiftMonth}
        onToggleMonthMode={() => setMonthMode((m) => (m === 'month' ? 'all' : 'month'))}
        onOpenAdd={() => {
          setEditingItem(null);
          setFormOpen(true);
        }}
      />

      {!loaded ? (
        <div style={{ textAlign: 'center', padding: '1.8rem', color: '#64748b', fontSize: '0.85rem', fontWeight: 700 }}>
          ⏳ טוען הכנסות...
        </div>
      ) : (
        <IncomeList
          items={activeItems}
          deletedItems={deletedItems}
          currentUserId={user?.id || 'me'}
          onMarkReceived={handleMarkReceived}
          onEdit={(item) => {
            setEditingItem(item);
            setFormOpen(true);
          }}
          onDelete={handleDelete}
          onOpenAdd={() => {
            setEditingItem(null);
            setFormOpen(true);
          }}
        />
      )}

      {formOpen && (
        <IncomeFormModal
          spaceId={space.id}
          currentUserId={user?.id || 'me'}
          currentUserName={user?.realName || user?.nickname || 'אני'}
          members={memberOptions}
          editingItem={editingItem}
          onSave={handleSave}
          onClose={() => {
            setFormOpen(false);
            setEditingItem(null);
          }}
        />
      )}
    </div>
  );
};
