'use client';

import React, { useMemo } from 'react';

export interface ShareMemberOption {
  userId: string;
  name: string;
  isCreator?: boolean;
}

interface ContractPartnerSharesEditorProps {
  space: any;
  currentUser: any;
  enabled: boolean;
  shares: Record<string, number>;
  direction: 'income' | 'expense';
  onToggleEnabled: (next: boolean) => void;
  onChangeShares: (next: Record<string, number>) => void;
  /** Instant Apple Mode: opens directly without requiring an extra enable checkbox, supports Auto-Save + Undo */
  instantMode?: boolean;
  saveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  canUndo?: boolean;
  onUndo?: () => void;
  onResetToDefault?: () => void;
  isUsingDefault?: boolean;
}

/**
 * DRY Single Source of Truth: Per-Card Partner Ownership & Split Editor (Rule 2 & 4).
 * Reused in BOTH CreateContractLedgerModal and ContractLedgerDetailModal so each property/contract
 * can have its own custom split (e.g. 90% / 10%, or 0% for non-participating partners) while
 * defaulting cleanly to the Space's global shares when disabled.
 */
export function extractSpaceShareMembers(space: any, currentUser: any): ShareMemberOption[] {
  const list: ShareMemberOption[] = [];
  const seen = new Set<string>();
  const creatorId = space?.creatorId || currentUser?.id || 'me';
  const creatorName =
    (space?.creatorId && currentUser?.id === space.creatorId && currentUser?.realName) ||
    space?.createdBy ||
    currentUser?.realName ||
    'יוצר המרחב';

  seen.add(creatorId);
  list.push({ userId: creatorId, name: creatorName, isCreator: true });

  (space?.members || []).forEach((m: any) => {
    if (!m?.userId || m.status === 'removed' || m.isActive === false) return;
    if (seen.has(m.userId)) return;
    seen.add(m.userId);
    list.push({ userId: m.userId, name: m.name || 'שותף' });
  });

  return list;
}

export function buildEqualSharesMap(members: ShareMemberOption[]): Record<string, number> {
  if (members.length === 0) return {};
  const base = Number((100 / members.length).toFixed(1));
  const map: Record<string, number> = {};
  let running = 0;
  members.forEach((m, idx) => {
    if (idx === members.length - 1) {
      map[m.userId] = Math.max(0, Number((100 - running).toFixed(1)));
    } else {
      map[m.userId] = base;
      running += base;
    }
  });
  return map;
}

export const ContractPartnerSharesEditor: React.FC<ContractPartnerSharesEditorProps> = ({
  space,
  currentUser,
  enabled,
  shares,
  direction,
  onToggleEnabled,
  onChangeShares,
  instantMode = false,
  saveStatus = 'idle',
  canUndo = false,
  onUndo,
  onResetToDefault,
  isUsingDefault = false,
}) => {
  const members = useMemo(
    () => extractSpaceShareMembers(space, currentUser),
    [space, currentUser]
  );

  const pendingInvites = useMemo(
    () =>
      (space?.pendingInvites || []).filter(
        (inv: any) => inv && inv.status !== 'declined' && inv.status !== 'accepted'
      ),
    [space?.pendingInvites]
  );

  // When fewer than 2 confirmed members exist yet, still show a clear informative card so the landlord
  // ALWAYS knows where per-property partner percentages live (never mysteriously hidden!).
  if (members.length < 2) {
    return (
      <div
        style={{
          background: '#f8fafc',
          border: '1px dashed #cbd5e1',
          borderRadius: '12px',
          padding: '0.6rem 0.72rem',
          fontSize: '0.74rem',
          color: '#475569',
          lineHeight: 1.45,
        }}
      >
        <div style={{ fontWeight: 900, color: '#0f172a', marginBottom: '2px' }}>
          👥 אחוזי שותפים לנכס / כרטיסייה זו (100% בבעלותך כרגע)
        </div>
        {pendingInvites.length > 0 ? (
          <span>
            ⏳ ממתינים לאישור הצטרפות:{' '}
            <strong>{pendingInvites.map((p: any) => p.name || p.email || 'שותף').join(', ')}</strong>. מיד לאחר
            שיאשרו, יופיעו כאן שדות לקביעת אחוז מדויק (0%–100%) לכל שותף בנכס זה בנפרד.
          </span>
        ) : (
          <span>
            כדי להגדיר אחוזי בעלות שונים לכל נכס בנפרד (למשל 50/50 בדירה א׳ ו-90/10 בדירה ב׳), הזמן תחילה
            שותפים בספריית השותפים של המרחב.
          </span>
        )}
      </div>
    );
  }

  const totalPct = members.reduce((sum, m) => sum + (Number(shares[m.userId]) || 0), 0);
  const isValidSum = Math.abs(totalPct - 100) <= 0.2;

  const handleToggle = (checked: boolean) => {
    onToggleEnabled(checked);
    if (checked && Object.keys(shares).length === 0) {
      onChangeShares(buildEqualSharesMap(members));
    }
  };

  const showEditorBody = instantMode || enabled;
  const myUserId = currentUser?.id || members[0]?.userId;

  const handleNumberChange = (memberId: string, rawVal: number) => {
    const val = Math.min(100, Math.max(0, Number(rawVal) || 0));
    const participating = members.filter(
      (item) => item.userId === memberId || (Number(shares[item.userId]) || 0) > 0
    );
    // Smart Auto-Balance: when exactly 2 partners are active, updating one automatically balances the other to 100%!
    if (participating.length === 2) {
      const other = participating.find((item) => item.userId !== memberId);
      if (other) {
        const remainder = Math.max(0, Number((100 - val).toFixed(1)));
        onChangeShares({ ...shares, [memberId]: val, [other.userId]: remainder });
        return;
      }
    }
    onChangeShares({ ...shares, [memberId]: val });
  };

  return (
    <div
      style={{
        background: showEditorBody ? (direction === 'income' ? '#f0fdf4' : '#eff6ff') : '#f8fafc',
        border: showEditorBody
          ? `1.5px solid ${direction === 'income' ? '#86efac' : '#93c5fd'}`
          : '1px solid #e2e8f0',
        borderRadius: '14px',
        padding: '0.65rem 0.75rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
      }}
    >
      {!instantMode && (
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            cursor: 'pointer',
            fontSize: '0.78rem',
            fontWeight: 800,
            color: '#0f172a',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => handleToggle(e.target.checked)}
              style={{ accentColor: direction === 'income' ? '#059669' : '#4f46e5', width: '16px', height: '16px' }}
            />
            <span>
              ⚖️ אחוזי שותפים ייעודיים לכרטיסייה זו ({direction === 'income' ? 'חלוקת הכנסה' : 'חלוקת הוצאה'})
            </span>
          </span>
        </label>
      )}

      {!showEditorBody ? (
        <div style={{ fontSize: '0.71rem', color: '#64748b' }}>
          כבוי — הכרטיסייה משתמשת אוטומטית באחוזי השותפות הכלליים של המרחב.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {/* 1-Tap Quick Split Presets */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  const eq = buildEqualSharesMap(members);
                  onChangeShares(eq);
                }}
                style={{
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#0f172a',
                  borderRadius: '999px',
                  padding: '3px 9px',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ⚖️ חלוקה שווה
              </button>
              {myUserId && (
                <button
                  type="button"
                  onClick={() => {
                    const onlyMe: Record<string, number> = {};
                    members.forEach((m) => {
                      onlyMe[m.userId] = m.userId === myUserId ? 100 : 0;
                    });
                    onChangeShares(onlyMe);
                  }}
                  style={{
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#0f172a',
                    borderRadius: '999px',
                    padding: '3px 9px',
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  👤 100% לי
                </button>
              )}
              {instantMode && onResetToDefault && !isUsingDefault && (
                <button
                  type="button"
                  onClick={onResetToDefault}
                  style={{
                    border: '1px solid #e2e8f0',
                    background: 'transparent',
                    color: '#475569',
                    borderRadius: '999px',
                    padding: '3px 8px',
                    fontSize: '0.69rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  ברירת מחדל
                </button>
              )}
            </div>
            {instantMode && canUndo && onUndo && (
              <button
                type="button"
                onClick={onUndo}
                style={{
                  border: '1px solid #bfdbfe',
                  background: '#eff6ff',
                  color: '#1d4ed8',
                  borderRadius: '999px',
                  padding: '3px 9px',
                  fontSize: '0.7rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                ↩️ בטל שינוי
              </button>
            )}
          </div>

          {members.map((m) => {
            const curVal = Number(shares[m.userId] ?? 0);
            const isParticipating = curVal > 0;
            const handleToggleMember = (checked: boolean) => {
              const nextSelected = members.filter((item) =>
                item.userId === m.userId ? checked : (Number(shares[item.userId]) || 0) > 0
              );
              if (nextSelected.length === 0) return; // keep at least 1 partner selected
              const eq = buildEqualSharesMap(nextSelected);
              const nextMap: Record<string, number> = {};
              members.forEach((item) => {
                nextMap[item.userId] = eq[item.userId] ?? 0;
              });
              onChangeShares(nextMap);
            };

            return (
              <div
                key={m.userId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  background: isParticipating ? '#ffffff' : '#f8fafc',
                  opacity: isParticipating ? 1 : 0.65,
                  borderRadius: '11px',
                  border: isParticipating ? '1px solid #cbd5e1' : '1px dashed #cbd5e1',
                  padding: '0.38rem 0.6rem',
                }}
              >
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', flex: 1 }}>
                  <input
                    type="checkbox"
                    checked={isParticipating}
                    onChange={(e) => handleToggleMember(e.target.checked)}
                    style={{ accentColor: direction === 'income' ? '#059669' : '#4f46e5', width: '16px', height: '16px' }}
                  />
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>
                    {m.name} {m.userId === currentUser?.id ? '(אני)' : ''}
                  </span>
                </label>

                {isParticipating ? (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="1"
                      value={curVal}
                      onChange={(e) => handleNumberChange(m.userId, Number(e.target.value))}
                      style={{
                        width: '62px',
                        padding: '0.28rem 0.4rem',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        textAlign: 'center',
                        fontWeight: 900,
                        fontSize: '0.84rem',
                      }}
                    />
                    <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#475569' }}>%</span>
                  </div>
                ) : (
                  <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#64748b' }}>
                    🔒 לא צופה (0%)
                  </span>
                )}
              </div>
            );
          })}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.72rem',
              fontWeight: 800,
              color: !isValidSum ? '#dc2626' : saveStatus === 'error' ? '#dc2626' : '#047857',
            }}
          >
            <span>
              {!isValidSum
                ? `⚠️ סה״כ ${totalPct.toFixed(0)}% — יש להשלים ל־100%`
                : instantMode
                  ? saveStatus === 'saving'
                    ? '⏳ שומר אוטומטית...'
                    : saveStatus === 'saved'
                      ? '✓ נשמר אוטומטית (100%)'
                      : saveStatus === 'error'
                        ? '⚠️ שגיאת שמירה — נסה שוב'
                        : '✓ סה״כ 100% (שמירה אוטומטית)'
                  : `✅ סה״כ חלוקה: ${totalPct.toFixed(0)}%`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
