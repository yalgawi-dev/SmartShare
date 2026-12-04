'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CalendarEventItem } from '@/types/calendar';
import type { CalendarLayerDescriptor } from './CalendarLayersDrawer';
import { HEBREW_MONTHS, parseYMD } from '@/utils/calendarCustodyEngine';

interface CalendarQuickToolbarProps {
  layers: CalendarLayerDescriptor[];
  selectedLayerIds: string[];
  defaultOpenMode?: string;
  events: CalendarEventItem[];
  layerMetaMap: Record<string, { title: string; color: string; icon: string }>;
  onSelectSingleLayer: (layerId: string) => void;
  onToggleLayer: (layerId: string) => void;
  onSelectAllLayers: () => void;
  onJumpToDate: (ymd: string) => void;
}

/**
 * Flagship 1-Tap Quick Calendar Switcher + Instant Event Search Bar.
 * - Lets the user jump between calendars (All / Personal / Co-Parenting / Kids / Projects) in 1 tap.
 * - Shows a subtle ⭐ on the user's favorite startup calendar.
 * - Includes an expandable 🔍 search bar to instantly find any event across all dates & jump straight to it.
 */
export const CalendarQuickToolbar: React.FC<CalendarQuickToolbarProps> = ({
  layers,
  selectedLayerIds,
  defaultOpenMode,
  events,
  layerMetaMap,
  onSelectSingleLayer,
  onToggleLayer,
  onSelectAllLayers,
  onJumpToDate,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [multiPickerOpen, setMultiPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const longPressTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredAtRef = useRef<number>(0);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartRef.current = null;
  };

  const startPillLongPress = (e: React.TouchEvent, layerId: string) => {
    cancelLongPress();
    const t = e.touches[0];
    if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredAtRef.current = Date.now();
      try { navigator.vibrate?.(20); } catch {}
      setMultiPickerOpen(true);
      // If user long-pressed a layer that isn't currently included, automatically include it
      if (!selectedLayerIds.includes(layerId)) {
        onToggleLayer(layerId);
      }
    }, 400);
  };

  const handlePillTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || longPressTimerRef.current === null) return;
    const t = e.touches[0];
    if (!t) return;
    if (Math.hypot(t.clientX - touchStartRef.current.x, t.clientY - touchStartRef.current.y) > 10) {
      cancelLongPress();
    }
  };

  useEffect(() => {
    const onToggleSearch = () => {
      setSearchOpen((prev) => {
        if (prev) setQuery('');
        return !prev;
      });
    };
    window.addEventListener('smartshare:calendar_toggle_search', onToggleSearch);
    return () => window.removeEventListener('smartshare:calendar_toggle_search', onToggleSearch);
  }, []);

  const allSelected = layers.length > 1 && layers.every((l) => selectedLayerIds.includes(l.id));

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return events
      .filter((ev) => {
        if (ev.deletedAt) return false;
        const hay = `${ev.title || ''} ${ev.location || ''} ${ev.notes || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (a.date > b.date ? -1 : 1))
      .slice(0, 20);
  }, [events, query]);

  const formatHebrewDate = (ymd: string) => {
    try {
      const dt = parseYMD(ymd);
      return `${dt.getDate()} ב${HEBREW_MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
    } catch {
      return ymd;
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
      {/* Row 1: 1-Tap Calendar Switcher Pills + Search Toggle */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.32rem',
            overflowX: 'auto',
            flex: 1,
            paddingBottom: '2px',
            scrollbarWidth: 'none',
          }}
        >
          {layers.length > 1 && (
            <button
              type="button"
              onClick={onSelectAllLayers}
              style={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                padding: '0.34rem 0.65rem',
                borderRadius: '999px',
                border: allSelected ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                background: allSelected ? 'linear-gradient(135deg, #4f46e5, #2563eb)' : '#ffffff',
                color: allSelected ? '#ffffff' : '#334155',
                fontSize: '0.74rem',
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: allSelected ? '0 3px 10px rgba(79,70,229,0.25)' : 'none',
                whiteSpace: 'nowrap',
              }}
            >
              <span>✨</span>
              <span>הכל</span>
              {defaultOpenMode === 'all' && <span style={{ fontSize: '0.68rem' }}>⭐</span>}
            </button>
          )}

          {layers.map((layer) => {
            const isSoloActive = !allSelected && selectedLayerIds.length === 1 && selectedLayerIds[0] === layer.id;
            const isMultiActive = !allSelected && selectedLayerIds.length > 1 && selectedLayerIds.includes(layer.id);
            const isDefault = defaultOpenMode === layer.id;
            return (
              <button
                key={layer.id}
                type="button"
                onTouchStart={(e) => startPillLongPress(e, layer.id)}
                onTouchMove={handlePillTouchMove}
                onTouchEnd={cancelLongPress}
                onTouchCancel={cancelLongPress}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMultiPickerOpen(true);
                  if (!selectedLayerIds.includes(layer.id)) {
                    onToggleLayer(layer.id);
                  }
                }}
                onClick={(e) => {
                  if (Date.now() - longPressFiredAtRef.current < 500) return;
                  if (multiPickerOpen || e.ctrlKey || e.metaKey || e.shiftKey) {
                    onToggleLayer(layer.id);
                    return;
                  }
                  onSelectSingleLayer(layer.id);
                }}
                title="לחיצה רגילה: הצג שכבה זו בלבד • לחיצה ארוכה: פתח בחירת שכבות במקביל"
                style={{
                  flexShrink: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                  padding: '0.34rem 0.68rem',
                  borderRadius: '999px',
                  border: isSoloActive
                    ? `1.5px solid ${layer.color}`
                    : isMultiActive
                    ? `1.5px solid ${layer.color}`
                    : '1px solid #e2e8f0',
                  background: isSoloActive
                    ? layer.color
                    : isMultiActive
                    ? `${layer.color}20`
                    : '#ffffff',
                  color: isSoloActive ? '#ffffff' : '#1e293b',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  boxShadow: isSoloActive ? `0 3px 10px ${layer.color}40` : 'none',
                  whiteSpace: 'nowrap',
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                }}
              >
                {isMultiActive && <span style={{ color: layer.color, fontWeight: 900, fontSize: '0.72rem' }}>✓</span>}
                <span>{layer.icon}</span>
                <span>{layer.isPersonal ? 'אישי' : layer.title}</span>
                {isDefault && <span style={{ fontSize: '0.68rem' }}>⭐</span>}
              </button>
            );
          })}
        </div>

        {/* Instant Search Toggle Button */}
        <button
          type="button"
          onClick={() => {
            setSearchOpen((v) => !v);
            if (searchOpen) setQuery('');
          }}
          aria-label="חיפוש אירוע ביומן"
          title="חיפוש אירוע ביומן"
          style={{
            flexShrink: 0,
            width: '34px',
            height: '34px',
            borderRadius: '50%',
            border: searchOpen ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
            background: searchOpen ? '#eef2ff' : '#ffffff',
            color: searchOpen ? '#4338ca' : '#334155',
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 1px 4px rgba(15,23,42,0.06)',
          }}
        >
          {searchOpen ? '✕' : '🔍'}
        </button>
      </div>

      {/* Multi-Layer Picker Panel (Opened via Long-Press / Right-Click on any Calendar Pill!) */}
      {multiPickerOpen && layers.length > 1 && (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            border: '1.5px solid #c7d2fe',
            padding: '0.65rem 0.75rem',
            boxShadow: '0 10px 28px rgba(79, 70, 229, 0.14)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#1e1b4b' }}>
              ☑️ הצגת מספר שכבות במקביל ({selectedLayerIds.length}/{layers.length})
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <button
                type="button"
                onClick={onSelectAllLayers}
                style={{
                  border: '1px solid #c7d2fe',
                  background: '#eef2ff',
                  color: '#4338ca',
                  borderRadius: '8px',
                  padding: '0.22rem 0.5rem',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ✨ הכל
              </button>
              <button
                type="button"
                onClick={() => setMultiPickerOpen(false)}
                style={{
                  border: 'none',
                  background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                  color: '#ffffff',
                  borderRadius: '8px',
                  padding: '0.24rem 0.62rem',
                  fontSize: '0.72rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                ✓ סיום
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.38rem' }}>
            {layers.map((layer) => {
              const checked = selectedLayerIds.includes(layer.id);
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => onToggleLayer(layer.id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.32rem',
                    padding: '0.38rem 0.68rem',
                    borderRadius: '11px',
                    border: checked ? `1.5px solid ${layer.color}` : '1px solid #e2e8f0',
                    background: checked ? `${layer.color}18` : '#f8fafc',
                    color: '#0f172a',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  <span
                    style={{
                      width: '16px',
                      height: '16px',
                      borderRadius: '5px',
                      border: checked ? 'none' : '1.5px solid #94a3b8',
                      background: checked ? layer.color : '#ffffff',
                      color: '#ffffff',
                      fontSize: '0.68rem',
                      fontWeight: 900,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {checked ? '✓' : ''}
                  </span>
                  <span>{layer.icon}</span>
                  <span>{layer.isPersonal ? 'אישי שלי' : layer.title}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Expandable Instant Search Panel */}
      {searchOpen && (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '14px',
            border: '1.5px solid #c7d2fe',
            padding: '0.5rem 0.65rem',
            boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="🔍 חפש אירוע, משימה או מיקום בכל התאריכים..."
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '0.45rem 0.65rem',
              borderRadius: '10px',
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
              fontSize: '0.84rem',
              fontWeight: 700,
              color: '#0f172a',
              outline: 'none',
            }}
          />

          {query.trim().length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', maxHeight: '210px', overflowY: 'auto' }}>
              {searchResults.length === 0 ? (
                <div style={{ fontSize: '0.76rem', color: '#64748b', textAlign: 'center', padding: '0.45rem' }}>
                  לא נמצאו אירועים עבור &quot;{query.trim()}&quot;
                </div>
              ) : (
                searchResults.map((ev) => {
                  const key = ev.visibility === 'private' ? 'personal' : (ev.spaceId || 'shared');
                  const meta = layerMetaMap[key];
                  const col = meta?.color || (ev.visibility === 'private' ? '#7c3aed' : '#2563eb');
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        onJumpToDate(ev.date);
                        setSearchOpen(false);
                        setQuery('');
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        padding: '0.48rem 0.6rem',
                        borderRadius: '10px',
                        border: '1px solid #e2e8f0',
                        borderRight: `4px solid ${col}`,
                        background: '#f8fafc',
                        cursor: 'pointer',
                        textAlign: 'right',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {ev.title}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>
                          {formatHebrewDate(ev.date)}
                          {ev.time ? ` • ${ev.time}` : ''}
                          {meta ? ` • ${meta.icon} ${meta.title}` : ''}
                        </div>
                      </div>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#4f46e5', flexShrink: 0 }}>
                        פתח ←
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
