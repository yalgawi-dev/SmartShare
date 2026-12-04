'use client';

import React, { useMemo, useState } from 'react';
import {
  INCOME_CATEGORY_META,
  INCOME_PAYMENT_METHOD_META,
  type IncomeRecord,
} from '@/types/income';

interface IncomeListProps {
  items: IncomeRecord[];
  deletedItems: IncomeRecord[];
  currentUserId: string;
  onMarkReceived: (item: IncomeRecord) => Promise<void>;
  onEdit: (item: IncomeRecord) => void;
  onDelete: (item: IncomeRecord) => Promise<void>;
  onOpenAdd: () => void;
}

const fmtDate = (ymd: string) => {
  const parts = (ymd || '').split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
};

export const IncomeList: React.FC<IncomeListProps> = ({
  items,
  deletedItems,
  currentUserId,
  onMarkReceived,
  onEdit,
  onDelete,
  onOpenAdd,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'received' | 'expected'>('all');
  const [search, setSearch] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (statusFilter !== 'all' && it.status !== statusFilter) return false;
      if (!q) return true;
      const catLbl = INCOME_CATEGORY_META[it.category]?.label || '';
      const hay = `${it.source} ${it.notes || ''} ${it.receivedByName} ${it.createdByName} ${catLbl}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, statusFilter, search]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.68rem' }}>
      {/* Filter Pills + Quick Search */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
        {(
          [
            { id: 'all', label: `הכל (${items.length})` },
            { id: 'received', label: `✅ התקבל (${items.filter((i) => i.status === 'received').length})` },
            { id: 'expected', label: `⏳ צפוי (${items.filter((i) => i.status === 'expected').length})` },
          ] as const
        ).map((tab) => {
          const active = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              style={{
                padding: '0.35rem 0.68rem',
                borderRadius: '999px',
                border: active ? '1.5px solid #059669' : '1px solid #cbd5e1',
                background: active ? '#ecfdf5' : '#ffffff',
                color: active ? '#065f46' : '#475569',
                fontSize: '0.75rem',
                fontWeight: active ? 900 : 700,
                cursor: 'pointer',
              }}
            >
              {tab.label}
            </button>
          );
        })}

        {items.length > 0 && (
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 חיפוש מקור / הערה..."
            style={{
              flex: 1,
              minWidth: '140px',
              padding: '0.36rem 0.65rem',
              borderRadius: '999px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              fontSize: '0.78rem',
            }}
          />
        )}
      </div>

      {/* Records List or Calm Empty State */}
      {filtered.length === 0 ? (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '18px',
            border: '1px dashed #cbd5e1',
            padding: '2rem 1rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.6rem',
          }}
        >
          <div style={{ fontSize: '2rem' }}>💵</div>
          <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
            {items.length === 0 ? 'אין עדיין הכנסות מתועדות בתקופה זו' : 'לא נמצאו הכנסות התואמות לסינון'}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b', maxWidth: '280px' }}>
            תעד משכורות, שכירות, לקוחות או החזרים — ועקוב בקלות מה התקבל ומה עדיין צפוי להיכנס.
          </div>
          {items.length === 0 && (
            <button
              type="button"
              onClick={onOpenAdd}
              style={{
                marginTop: '0.25rem',
                padding: '0.52rem 1rem',
                borderRadius: '12px',
                border: 'none',
                background: 'linear-gradient(135deg, #059669, #047857)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              + הוסף הכנסה ראשונה
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          {filtered.map((item) => {
            const catMeta = INCOME_CATEGORY_META[item.category] || INCOME_CATEGORY_META.other;
            const pmMeta = INCOME_PAYMENT_METHOD_META[item.paymentMethod] || INCOME_PAYMENT_METHOD_META.other;
            const isExpected = item.status === 'expected';
            const isSelf = item.createdBy === currentUserId;
            return (
              <div
                key={item.id}
                style={{
                  background: '#ffffff',
                  borderRadius: '16px',
                  border: isExpected ? '1.5px solid #fcd34d' : '1px solid #e2e8f0',
                  borderRight: `4px solid ${isExpected ? '#d97706' : '#059669'}`,
                  padding: '0.78rem 0.85rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                  boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
                }}
              >
                {/* Row 1: Source + Amount */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0f172a', wordBreak: 'break-word' }}>
                      {catMeta.icon} {item.source}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                      <span
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          color: catMeta.color,
                          background: catMeta.bg,
                          padding: '1px 7px',
                          borderRadius: '999px',
                        }}
                      >
                        {catMeta.label}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>
                        📅 {fmtDate(item.date)}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>
                        • {pmMeta.icon} {pmMeta.label}
                      </span>
                      {item.isRecurring && (
                        <span style={{ fontSize: '0.67rem', fontWeight: 800, color: '#4338ca', background: '#eef2ff', padding: '1px 6px', borderRadius: '999px' }}>
                          🔁 קבועה
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ textAlign: 'left', flexShrink: 0 }}>
                    <div
                      style={{
                        fontSize: '1.08rem',
                        fontWeight: 900,
                        color: isExpected ? '#b45309' : '#059669',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      +₪{Number(item.amount || 0).toLocaleString('he-IL')}
                    </div>
                    <div
                      style={{
                        fontSize: '0.66rem',
                        fontWeight: 900,
                        color: isExpected ? '#b45309' : '#047857',
                        background: isExpected ? '#fef3c7' : '#ecfdf5',
                        padding: '1px 7px',
                        borderRadius: '999px',
                        marginTop: '2px',
                        display: 'inline-block',
                      }}
                    >
                      {isExpected ? '⏳ צפוי' : '✅ התקבל'}
                    </div>
                  </div>
                </div>

                {item.notes && (
                  <div style={{ fontSize: '0.78rem', color: '#475569', background: '#f8fafc', padding: '0.35rem 0.55rem', borderRadius: '8px' }}>
                    {item.notes}
                  </div>
                )}

                {/* Row 2: Author + Receiver + Actions */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.4rem',
                    flexWrap: 'wrap',
                    paddingTop: '0.32rem',
                    borderTop: '1px solid #f1f5f9',
                  }}
                >
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>
                    התקבל אצל <strong style={{ color: '#0f172a' }}>{item.receivedByName}</strong> • תועד ע״י{' '}
                    <strong style={{ color: '#334155' }}>
                      {item.createdByName}
                      {isSelf ? ' (אתה)' : ''}
                    </strong>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                    {isExpected && (
                      <button
                        type="button"
                        onClick={() => onMarkReceived(item)}
                        style={{
                          border: 'none',
                          background: '#059669',
                          color: '#ffffff',
                          borderRadius: '8px',
                          padding: '0.26rem 0.56rem',
                          fontSize: '0.72rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        ✅ סמן כהתקבל
                      </button>
                    )}
                    {item.attachmentUrl && (
                      <a
                        href={item.attachmentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          textDecoration: 'none',
                          background: '#f0f9ff',
                          color: '#0369a1',
                          border: '1px solid #bae6fd',
                          borderRadius: '8px',
                          padding: '0.24rem 0.5rem',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                        }}
                      >
                        📎 אסמכתא ↗
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onEdit(item)}
                      style={{
                        border: 'none',
                        background: '#eef2ff',
                        color: '#4338ca',
                        borderRadius: '8px',
                        padding: '0.24rem 0.5rem',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      ✏️ ערוך
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(item)}
                      style={{
                        border: 'none',
                        background: '#fef2f2',
                        color: '#dc2626',
                        borderRadius: '8px',
                        padding: '0.24rem 0.5rem',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      מחק
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Collapsible Soft-Delete Audit Trail */}
      {deletedItems.length > 0 && (
        <div style={{ marginTop: '0.35rem' }}>
          <button
            type="button"
            onClick={() => setShowDeleted((v) => !v)}
            style={{
              border: '1px solid #fecaca',
              background: '#fef2f2',
              color: '#991b1b',
              borderRadius: '9px',
              padding: '0.3rem 0.65rem',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            🗑️ היסטוריית מחיקות ({deletedItems.length}) {showDeleted ? '▲' : '▼'}
          </button>
          {showDeleted && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.4rem' }}>
              {deletedItems.map((d) => (
                <div
                  key={d.id}
                  style={{
                    fontSize: '0.74rem',
                    color: '#64748b',
                    background: '#fff5f5',
                    border: '1px solid #fecaca',
                    borderRadius: '10px',
                    padding: '0.45rem 0.65rem',
                  }}
                >
                  <span style={{ textDecoration: 'line-through', fontWeight: 700 }}>
                    {d.source} (₪{Number(d.amount || 0).toLocaleString('he-IL')})
                  </span>{' '}
                  • נמחק ע״י <strong>{d.deletedByName || 'משתמש'}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
