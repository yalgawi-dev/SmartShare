'use client';

import React, { useMemo, useState } from 'react';
import { CalendarEventItem, SmartCalendarConfig } from '@/types/calendar';
import { HEBREW_DAYS_SHORT, resolveChildAvatar } from '@/utils/calendarCustodyEngine';

export interface AgendaItemView {
  id: string;
  rawEvent?: CalendarEventItem;
  date: string;
  time?: string;
  icon: string;
  categoryLabel: string;
  title: string;
  location?: string;
  driverName?: string;
  accent: string;
  personKey: string; // 'all' | childId | 'parent_a' | 'parent_b'
  personName?: string;
  personAvatar?: string;
  completed?: boolean;
  isAlimony?: boolean;
}

interface CoParentingAgendaCardProps {
  selectedDateYMD: string;
  todayYMD: string;
  items: AgendaItemView[];
  config: SmartCalendarConfig;
  currentUserId?: string;
  currentUserAvatarUrl?: string;
  onAddEvent: () => void;
  onOpenCalendar: () => void;
  onOpenAlimonySettings: () => void;
  onToggleTaskComplete?: (ev: CalendarEventItem, completed: boolean) => Promise<void>;
  onPreviewAlarm?: (item: AgendaItemView) => void;
}

export const CoParentingAgendaCard: React.FC<CoParentingAgendaCardProps> = ({
  selectedDateYMD,
  todayYMD,
  items,
  config,
  currentUserId,
  currentUserAvatarUrl,
  onAddEvent,
  onOpenCalendar,
  onOpenAlimonySettings,
  onToggleTaskComplete,
  onPreviewAlarm,
}) => {
  const [selectedPersonFilter, setSelectedPersonFilter] = useState<string>('all');
  const [expandedAll, setExpandedAll] = useState(false);

  const isToday = selectedDateYMD === todayYMD;
  const dayLabel = useMemo(() => {
    if (isToday) return 'היום';
    const d = new Date(`${selectedDateYMD}T12:00:00`);
    const dow = isNaN(d.getTime()) ? 0 : d.getDay();
    return `יום ${HEBREW_DAYS_SHORT[dow]} ${selectedDateYMD.slice(5).split('-').reverse().join('.')}`;
  }, [selectedDateYMD, isToday]);

  // Build smart filter chips ONLY for people who have items on this day (or when 2+ items exist)
  const filterChips = useMemo(() => {
    if (items.length < 2) return [];
    const map = new Map<string, { key: string; name: string; avatar?: string; count: number }>();
    items.forEach((it) => {
      if (it.personKey === 'all' || !it.personName) return;
      const prev = map.get(it.personKey);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(it.personKey, {
          key: it.personKey,
          name: it.personName,
          avatar: it.personAvatar,
          count: 1,
        });
      }
    });
    return Array.from(map.values());
  }, [items]);

  const activeFilter =
    selectedPersonFilter === 'all' || filterChips.some((c) => c.key === selectedPersonFilter)
      ? selectedPersonFilter
      : 'all';

  const filteredItems = useMemo(() => {
    if (activeFilter === 'all') return items;
    return items.filter((it) => it.personKey === activeFilter || it.personKey === 'all');
  }, [items, activeFilter]);

  const visibleItems = filteredItems;
  const isScrollableList = !expandedAll && filteredItems.length > 3;

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: '20px',
        border: '1.5px solid #cbd5e1',
        padding: '0.8rem 0.85rem',
        boxShadow: '0 6px 20px rgba(15, 23, 42, 0.07)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
      }}
    >
      {/* Crisp High-Contrast Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
          <span style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a', letterSpacing: '-0.01em' }}>
            ✨ סדר יום • {dayLabel}
          </span>
          {items.length > 0 && (
            <span
              style={{
                background: '#4f46e5',
                color: '#ffffff',
                fontSize: '0.68rem',
                fontWeight: 900,
                padding: '1px 7px',
                borderRadius: '999px',
                lineHeight: 1.4,
              }}
            >
              {items.length}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', flexShrink: 0 }}>
          {filteredItems.length > 3 && (
            <button
              type="button"
              onClick={() => setExpandedAll((v) => !v)}
              style={{
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                color: '#334155',
                borderRadius: '999px',
                padding: '0.28rem 0.58rem',
                fontSize: '0.7rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {expandedAll ? '▲ כווץ' : '⤢ הרחב'}
            </button>
          )}
          <button
            type="button"
            onClick={onAddEvent}
            style={{
              border: 'none',
              background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
              color: '#ffffff',
              borderRadius: '999px',
              padding: '0.32rem 0.78rem',
              fontSize: '0.74rem',
              fontWeight: 900,
              cursor: 'pointer',
              boxShadow: '0 3px 10px rgba(79, 70, 229, 0.28)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.26rem',
            }}
          >
            <span style={{ fontSize: '1rem', fontWeight: 900, lineHeight: 1 }}>+</span>
            <span>הוסף אירוע</span>
          </button>
        </div>
      </div>

      {/* 1-Tap Child / Person Filter Chips (auto-shown when multiple items exist so busy days stay crystal clear!) */}
      {filterChips.length >= 2 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', overflowX: 'auto', scrollbarWidth: 'none', paddingBottom: '2px' }}>
          <button
            type="button"
            onClick={() => setSelectedPersonFilter('all')}
            style={{
              flexShrink: 0,
              border: activeFilter === 'all' ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
              background: activeFilter === 'all' ? '#eef2ff' : '#f8fafc',
              color: activeFilter === 'all' ? '#3730a3' : '#475569',
              borderRadius: '999px',
              padding: '0.2rem 0.6rem',
              fontSize: '0.7rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            הכל ({items.length})
          </button>
          {filterChips.map((chip) => {
            const active = activeFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setSelectedPersonFilter(chip.key)}
                style={{
                  flexShrink: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                  border: active ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                  background: active ? '#e0f2fe' : '#f8fafc',
                  color: active ? '#0369a1' : '#334155',
                  borderRadius: '999px',
                  padding: '0.16rem 0.55rem 0.16rem 0.22rem',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {chip.avatar ? (
                  <img
                    src={chip.avatar}
                    alt={chip.name}
                    style={{ width: '18px', height: '18px', borderRadius: '50%', objectFit: 'cover' }}
                  />
                ) : (
                  <span style={{ fontSize: '0.7rem' }}>👤</span>
                )}
                <span>{chip.name} ({chip.count})</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Timeline Event Cards */}
      {visibleItems.length === 0 ? (
        <div
          style={{
            background: '#f8fafc',
            border: '1px dashed #cbd5e1',
            borderRadius: '14px',
            padding: '0.85rem 0.75rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.25rem',
          }}
        >
          <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#334155' }}>
            יום פנוי — אין חוגים או משימות ל{dayLabel}
          </span>
          <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
            לחץ על <strong>➕ הוסף אירוע</strong> כדי לתעד שיעור פרטי, חוג או תור רופא.
          </span>
        </div>
      ) : (
        <div
          style={{
            background: '#f1f5f9',
            borderRadius: '14px',
            padding: '0.45rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.42rem',
            maxHeight: isScrollableList ? '290px' : undefined,
            overflowY: isScrollableList ? 'auto' : undefined,
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {visibleItems.map((item) => {
            const canToggleCheck = Boolean(item.rawEvent && onToggleTaskComplete);
            return (
              <div
                key={item.id}
                onClick={() => (item.isAlimony ? onOpenAlimonySettings() : onOpenCalendar())}
                style={{
                  background: '#ffffff',
                  borderRadius: '12px',
                  border: `1px solid ${item.accent}33`,
                  borderRight: `4.5px solid ${item.accent}`,
                  padding: '0.58rem 0.65rem',
                  boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  cursor: 'pointer',
                  opacity: item.completed ? 0.6 : 1,
                }}
              >
                {/* 1-Tap Completion Checkbox (for tasks/events) */}
                {canToggleCheck && item.rawEvent && (
                  <input
                    type="checkbox"
                    checked={Boolean(item.completed)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      e.stopPropagation();
                      void onToggleTaskComplete?.(item.rawEvent!, e.target.checked);
                    }}
                    style={{
                      width: '18px',
                      height: '18px',
                      accentColor: item.accent,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  />
                )}

                {/* Real Circular Child/Parent Avatar (34px) */}
                {item.personAvatar ? (
                  <img
                    src={item.personAvatar}
                    alt={item.personName || ''}
                    style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: `2px solid ${item.accent}`,
                      flexShrink: 0,
                      boxShadow: '0 2px 6px rgba(15,23,42,0.12)',
                    }}
                  />
                ) : (
                  <span
                    style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '50%',
                      background: `${item.accent}18`,
                      border: `1.5px solid ${item.accent}55`,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.05rem',
                      flexShrink: 0,
                    }}
                  >
                    {item.icon}
                  </span>
                )}

                {/* Main Content: Bold Title + Crisp Meta Pills */}
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <div
                    style={{
                      fontSize: '0.88rem',
                      fontWeight: 900,
                      color: '#0f172a',
                      lineHeight: 1.3,
                      textDecoration: item.completed ? 'line-through' : 'none',
                      wordBreak: 'break-word',
                    }}
                  >
                    {item.title}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                    {item.personName && (
                      <span
                        style={{
                          fontSize: '0.67rem',
                          fontWeight: 800,
                          color: item.accent,
                          background: `${item.accent}14`,
                          padding: '1px 6px',
                          borderRadius: '999px',
                        }}
                      >
                        {item.personName}
                      </span>
                    )}
                    {item.location && (
                      <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#475569' }}>
                        📍 {item.location}
                      </span>
                    )}
                    {item.driverName && (
                      <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#475569' }}>
                        🚗 {item.driverName}
                      </span>
                    )}
                    {item.rawEvent?.attachments && item.rawEvent.attachments.length > 0 && (
                      <span
                        style={{
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          color: '#3730a3',
                          background: '#eef2ff',
                          border: '1px solid #c7d2fe',
                          padding: '1px 6px',
                          borderRadius: '999px',
                        }}
                      >
                        {item.rawEvent.attachments.some((a) => a.kind === 'audio')
                          ? '🎙️ קולי'
                          : item.rawEvent.attachments.some((a) => a.kind === 'video')
                            ? '🎬 וידאו'
                            : '📎 מצורף'}{' '}
                        ({item.rawEvent.attachments.length})
                      </span>
                    )}
                  </div>
                </div>

                {/* High-Contrast Time Pill + Armed Alarm Bell on Left */}
                <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                  {item.time ? (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      {onPreviewAlarm && item.rawEvent && item.rawEvent.reminderMinutesBefore !== null && !item.completed && (
                        <button
                          type="button"
                          title="תזכורת פעילה — לחץ לתצוגה ובדיקת שעון ההתראה + Push"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPreviewAlarm(item);
                          }}
                          style={{
                            border: '1px solid #fcd34d',
                            background: '#fffbeb',
                            color: '#b45309',
                            borderRadius: '8px',
                            padding: '3px 5px',
                            fontSize: '0.72rem',
                            cursor: 'pointer',
                            lineHeight: 1,
                          }}
                        >
                          🔔
                        </button>
                      )}
                      <span
                        style={{
                          background: `${item.accent}18`,
                          color: item.accent,
                          border: `1px solid ${item.accent}44`,
                          borderRadius: '8px',
                          padding: '3px 8px',
                          fontSize: '0.76rem',
                          fontWeight: 900,
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        🕒 {item.time}
                      </span>
                    </div>
                  ) : (
                    <span
                      style={{
                        background: '#f1f5f9',
                        color: '#475569',
                        borderRadius: '8px',
                        padding: '2px 7px',
                        fontSize: '0.67rem',
                        fontWeight: 800,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.categoryLabel}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
