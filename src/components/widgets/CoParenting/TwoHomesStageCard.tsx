'use client';

import React from 'react';
import { CalendarChild, ParentRole, SmartCalendarConfig, SwapRequestItem } from '@/types/calendar';
import { resolveChildAvatar, resolveDayCustody } from '@/utils/calendarCustodyEngine';
import { getIsraeliHoliday } from '@/utils/israeliHolidays';

interface TwoHomesStageCardProps {
  selectedDateYMD: string;
  isTodaySelected: boolean;
  currentUserId?: string;
  currentUserAvatarUrl?: string | null;
  activePartnersCount: number;
  config: SmartCalendarConfig;
  swaps: SwapRequestItem[];
  onSelectChild: (child: CalendarChild | null) => void;
  onOpenFamilySettings: () => void;
  onInviteOtherParent: () => void;
  onRespondSwap: (sw: SwapRequestItem, decision: 'approved' | 'declined') => Promise<void>;
}

/**
 * Apple-Style Dynamic Spatial Two-Homes Stage:
 * - Zero reading required: each child's circular avatar physically sits inside the home zone
 *   of the parent they are with on `selectedDateYMD`.
 * - Dynamic Flex Proportions: on normal days (all kids at one home), the active home expands
 *   to ~76% width so 4-6 children fit comfortably on 360px phones; on split days, both homes
 *   auto-balance proportionally and both glow!
 */
export const TwoHomesStageCard: React.FC<TwoHomesStageCardProps> = ({
  selectedDateYMD,
  isTodaySelected,
  currentUserId,
  currentUserAvatarUrl,
  activePartnersCount,
  config,
  swaps,
  onSelectChild,
  onOpenFamilySettings,
  onInviteOtherParent,
  onRespondSwap,
}) => {
  const pA = config.parents.parent_a;
  const pB = config.parents.parent_b;
  const children = config.children || [];
  const holiday = getIsraeliHoliday(selectedDateYMD);

  // Resolve Parent Avatars (auto-sync current user's profile photo if not explicitly overridden)
  const avatarA = pA.avatarUrl || ((!pA.userId || pA.userId === currentUserId) ? currentUserAvatarUrl || undefined : undefined);
  const avatarB = pB.avatarUrl || (pB.userId && pB.userId === currentUserId ? currentUserAvatarUrl || undefined : undefined);

  const resolution = resolveDayCustody(selectedDateYMD, config, swaps);
  const byChild = resolution.byChild || {};

  // Partition children into Home A and Home B for the selected date
  const kidsAtA: CalendarChild[] = [];
  const kidsAtB: CalendarChild[] = [];
  children.forEach((child) => {
    const owner: ParentRole = byChild[child.id] || (resolution.overallParent === 'parent_b' ? 'parent_b' : 'parent_a');
    if (owner === 'parent_b') kidsAtB.push(child);
    else kidsAtA.push(child);
  });

  const hasKids = children.length > 0;
  const aIsActive = hasKids ? kidsAtA.length > 0 : resolution.overallParent === 'parent_a';
  const bIsActive = hasKids ? kidsAtB.length > 0 : resolution.overallParent === 'parent_b';
  const isSplitDay = hasKids && kidsAtA.length > 0 && kidsAtB.length > 0;

  // Dynamic flex weights so 4-6 kids NEVER feel cramped on 360px phones
  const flexA = !hasKids ? 1 : isSplitDay ? Math.max(1, kidsAtA.length) : aIsActive ? 3.2 : 1;
  const flexB = !hasKids ? 1 : isSplitDay ? Math.max(1, kidsAtB.length) : bIsActive ? 3.2 : 1;

  // Format Hebrew date label cleanly (e.g. "היום • יום א׳, 6 בדצמבר")
  const dateObj = new Date(`${selectedDateYMD}T12:00:00`);
  const formattedDay = isNaN(dateObj.getTime())
    ? selectedDateYMD
    : dateObj.toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'short' });

  // Pending swaps affecting the selected date or any upcoming pending swap
  const pendingSwaps = swaps.filter((sw) => sw.status === 'pending');
  const isSelectedDatePending = pendingSwaps.some((sw) => {
    const end = sw.endDate || sw.targetDate;
    const inTarget = selectedDateYMD >= sw.targetDate && selectedDateYMD <= end;
    const inReturn = Boolean(
      sw.returnDate && selectedDateYMD >= sw.returnDate && selectedDateYMD <= (sw.returnEndDate || sw.returnDate)
    );
    return inTarget || inReturn;
  });

  // High-contrast vibrant luminous accents against the dark Midnight stage
  const colorA = '#38bdf8'; // Electric Sky Blue
  const colorB = '#f472b6'; // Luminous Rose-Violet

  const renderHomeZone = (
    role: ParentRole,
    parentName: string,
    parentAvatar: string | undefined,
    zoneKids: CalendarChild[],
    isActive: boolean,
    accent: string,
    flexVal: number
  ) => {
    const isCompactQuiet = hasKids && !isActive;

    return (
      <div
        style={{
          flex: flexVal,
          minWidth: isCompactQuiet ? '78px' : '120px',
          background: isActive
            ? `linear-gradient(155deg, ${accent}26 0%, rgba(255,255,255,0.08) 100%)`
            : 'rgba(255, 255, 255, 0.04)',
          border: isActive
            ? `1.5px solid ${accent}88`
            : '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '16px',
          padding: isCompactQuiet ? '0.6rem 0.35rem' : '0.65rem 0.65rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          boxShadow: isActive ? `0 0 22px ${accent}26` : 'none',
          transition: 'all 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
          overflow: 'hidden',
        }}
      >
        {/* Parent Header (shows actual Profile Photo if set!) */}
        <button
          type="button"
          onClick={onOpenFamilySettings}
          title="לחץ לעריכת שם ותמונה של ההורים"
          style={{
            border: 'none',
            background: 'transparent',
            padding: 0,
            display: 'flex',
            flexDirection: isCompactQuiet ? 'column' : 'row',
            alignItems: 'center',
            gap: isCompactQuiet ? '0.25rem' : '0.45rem',
            cursor: 'pointer',
            width: '100%',
            justifyContent: isCompactQuiet ? 'center' : 'flex-start',
          }}
        >
          <div
            style={{
              width: isCompactQuiet ? '36px' : '34px',
              height: isCompactQuiet ? '36px' : '34px',
              borderRadius: '50%',
              background: isActive ? accent : 'rgba(255,255,255,0.14)',
              border: parentAvatar ? `2px solid ${isActive ? accent : 'rgba(255,255,255,0.28)'}` : 'none',
              color: isActive ? '#0f172a' : '#e2e8f0',
              fontWeight: 900,
              fontSize: '0.84rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              overflow: 'hidden',
              boxShadow: isActive ? `0 0 10px ${accent}88` : 'none',
            }}
          >
            {parentAvatar ? (
              <img src={parentAvatar} alt={parentName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              (parentName || (role === 'parent_a' ? 'א' : 'ב')).trim().charAt(0)
            )}
          </div>
          <div style={{ minWidth: 0, textAlign: isCompactQuiet ? 'center' : 'right' }}>
            <div
              style={{
                fontSize: isCompactQuiet ? '0.72rem' : '0.8rem',
                fontWeight: 900,
                color: isActive ? '#ffffff' : '#94a3b8',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: isCompactQuiet ? '68px' : '140px',
              }}
            >
              {parentName}
            </div>
            {isActive && (
              <div style={{ fontSize: '0.64rem', fontWeight: 800, color: accent }}>
                ● {isTodaySelected ? 'אצלו היום' : 'בבית זה'}
              </div>
            )}
          </div>
        </button>

        {/* Children Avatars Physically Seated Inside Active Home */}
        {isActive && hasKids ? (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              width: '100%',
              paddingTop: '0.1rem',
            }}
          >
            {zoneKids.map((child) => (
              <button
                key={child.id}
                type="button"
                onClick={() => onSelectChild(child)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.2rem',
                  cursor: 'pointer',
                }}
              >
                <div
                  style={{
                    width: zoneKids.length >= 4 ? '40px' : '46px',
                    height: zoneKids.length >= 4 ? '40px' : '46px',
                    borderRadius: '50%',
                    border: `2.5px solid ${accent}`,
                    background: '#ffffff',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: zoneKids.length >= 4 ? '1.2rem' : '1.45rem',
                    boxShadow: `0 4px 12px rgba(0,0,0,0.28)`,
                  }}
                >
                  {resolveChildAvatar(child, currentUserId) ? (
                    <img src={resolveChildAvatar(child, currentUserId)} alt={child.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    child.emoji || '👧'
                  )}
                </div>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    color: '#f8fafc',
                    maxWidth: '58px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {child.name}
                </span>
              </button>
            ))}

            {/* Compact '+' Add Child Button inside active home */}
            <button
              type="button"
              onClick={() => onSelectChild(null)}
              title="הוסף ילד/ה"
              style={{
                border: 'none',
                background: 'transparent',
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.2rem',
                cursor: 'pointer',
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '50%',
                  border: '1.5px dashed rgba(255,255,255,0.45)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.05rem',
                  fontWeight: 900,
                }}
              >
                +
              </div>
              <span style={{ fontSize: '0.64rem', fontWeight: 700, color: '#cbd5e1' }}>הוסף</span>
            </button>
          </div>
        ) : isCompactQuiet ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.3rem' }}>
            <div style={{ fontSize: '0.64rem', color: '#94a3b8', fontWeight: 700, textAlign: 'center', lineHeight: 1.3 }}>
              חילוף
              <br />
              <strong style={{ color: '#cbd5e1' }}>{config.custodyPattern.handoverTime || '16:00'}</strong>
            </div>
            {role === 'parent_b' && activePartnersCount === 0 && (
              <button
                type="button"
                onClick={onInviteOtherParent}
                style={{
                  border: '1px solid rgba(244, 114, 182, 0.5)',
                  background: 'rgba(244, 114, 182, 0.16)',
                  color: '#fbcfe8',
                  borderRadius: '999px',
                  padding: '2px 8px',
                  fontSize: '0.62rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                📩 הזמן
              </button>
            )}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div
      style={{
        backgroundColor: '#0f172a',
        backgroundImage: 'linear-gradient(140deg, #0f172a 0%, #1e1b4b 58%, #115e59 100%)',
        borderRadius: '20px',
        padding: '0.85rem',
        color: '#ffffff',
        boxShadow: '0 14px 32px rgba(15, 23, 42, 0.22)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.7rem',
      }}
    >
      {/* Top Status Strip */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 900,
              background: isTodaySelected ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255,255,255,0.12)',
              border: isTodaySelected ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid rgba(255,255,255,0.2)',
              color: isTodaySelected ? '#7dd3fc' : '#e2e8f0',
              padding: '2px 9px',
              borderRadius: '999px',
              whiteSpace: 'nowrap',
            }}
          >
            {isTodaySelected ? `היום • ${formattedDay}` : formattedDay}
          </span>
          {(holiday || resolution.activeSchoolBreak) && (
            <span
              style={{
                fontSize: '0.66rem',
                fontWeight: 800,
                background: 'rgba(167, 139, 250, 0.22)',
                border: '1px solid rgba(167, 139, 250, 0.45)',
                color: '#ddd6fe',
                padding: '2px 7px',
                borderRadius: '999px',
                whiteSpace: 'nowrap',
              }}
            >
              {holiday ? `${holiday.icon || '✨'} ${holiday.name}` : `🏖️ ${resolution.activeSchoolBreak?.title}`}
            </span>
          )}
          {isSelectedDatePending && (
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 900,
                background: 'rgba(245, 158, 11, 0.25)',
                border: '1px solid #f59e0b',
                color: '#fde68a',
                padding: '2px 8px',
                borderRadius: '999px',
                whiteSpace: 'nowrap',
              }}
            >
              ⏳ החלפה ממתינה
            </span>
          )}
        </div>

        <span style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 700, whiteSpace: 'nowrap' }}>
          חילוף {config.custodyPattern.handoverTime || '16:00'}
        </span>
      </div>

      {/* Dynamic Two-Homes Spatial Stage */}
      <div style={{ display: 'flex', alignItems: 'stretch', gap: '0.55rem', width: '100%' }}>
        {renderHomeZone('parent_a', pA.name, avatarA, kidsAtA, aIsActive, colorA, flexA)}
        {renderHomeZone('parent_b', pB.name, avatarB, kidsAtB, bIsActive, colorB, flexB)}
      </div>

      {/* First-Time Empty Children CTA (Clean, non-clipping) */}
      {!hasKids && (
        <button
          type="button"
          onClick={() => onSelectChild(null)}
          style={{
            width: '100%',
            padding: '0.62rem 0.85rem',
            borderRadius: '12px',
            border: '1.5px dashed rgba(125, 211, 252, 0.55)',
            background: 'rgba(56, 189, 248, 0.12)',
            color: '#e0f2fe',
            fontSize: '0.82rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.45rem',
          }}
        >
          <span>➕</span>
          <span>הוסף את הילד/ה הראשון — ותיפתח תיקיית מסמכים אוטומטית</span>
        </button>
      )}

      {/* Pending Swap Approval Bar (only when a swap awaits decision) */}
      {pendingSwaps.length > 0 && (
        <div
          style={{
            background: 'rgba(245, 158, 11, 0.16)',
            border: '1px dashed #fbbf24',
            borderRadius: '12px',
            padding: '0.55rem 0.7rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
          }}
        >
          {pendingSwaps.slice(0, 2).map((sw) => {
            const toName = config.parents[sw.toParent]?.name || sw.toParent;
            const isShiftForward = sw.type === 'shift_forward';
            const isTwoWay = sw.type === 'two_way';
            return (
              <div
                key={sw.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                  padding: isShiftForward ? '0.45rem 0.55rem' : '0',
                  borderRadius: isShiftForward ? '10px' : undefined,
                  background: isShiftForward ? 'rgba(220, 38, 38, 0.22)' : 'transparent',
                  border: isShiftForward ? '1px solid rgba(252, 165, 165, 0.55)' : 'none',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, minWidth: '160px' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 900, color: '#fef3c7' }}>
                      {isShiftForward
                        ? `⚠️ בקשה להיפוך מחזור השבתות קדימה החל מ-${sw.targetDate}!`
                        : isTwoWay
                          ? `🔄 החלפה הדדית נקודתית: ${sw.targetDate} ↔ ${sw.returnDate || ''} (אל ${toName})`
                          : `📌 העברת יום נקודתית: ${sw.targetDate} (אל ${toName})`}
                    </span>
                    <span style={{ fontSize: '0.67rem', fontWeight: 700, color: isShiftForward ? '#fecaca' : '#fde68a', lineHeight: 1.35 }}>
                      {isShiftForward
                        ? 'שימו לב: אישור יהפוך את כל השבתות העתידיות בין ההורים מכאן והלאה!'
                        : isTwoWay
                          ? 'שינוי נקודתי בלבד — לאחר מכן הרוטציה הרגילה חוזרת כרגיל.'
                          : 'שינוי נקודתי ללא תמורה — ללא שינוי בסבב השבתות בהמשך.'}
                      {sw.reason ? ` • סיבה: ${sw.reason}` : ''}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button
                      type="button"
                      onClick={() => onRespondSwap(sw, 'approved')}
                      style={{ border: 'none', background: '#10b981', color: '#fff', borderRadius: '8px', padding: '0.26rem 0.62rem', fontSize: '0.72rem', fontWeight: 900, cursor: 'pointer' }}
                    >
                      ✅ אשר
                    </button>
                    <button
                      type="button"
                      onClick={() => onRespondSwap(sw, 'declined')}
                      style={{ border: 'none', background: '#ef4444', color: '#fff', borderRadius: '8px', padding: '0.26rem 0.62rem', fontSize: '0.72rem', fontWeight: 900, cursor: 'pointer' }}
                    >
                      ❌ דחה
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
