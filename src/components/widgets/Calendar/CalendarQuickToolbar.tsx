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
  /** 1-Tap Apple-style Class pills shown ONLY when user belongs to >= 1 class (Teacher/Student/Parent) */
  myClasses?: Array<{ id: string; name: string }>;
  onOpenClass?: (classId: string) => void;
  /** Drag-to-reorder callback persisted in localStorage */
  onReorderLayers?: (orderedIds: string[]) => void;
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
  myClasses = [],
  onOpenClass,
  onReorderLayers,
  onSelectSingleLayer,
  onToggleLayer,
  onSelectAllLayers,
  onJumpToDate,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);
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

  const startPillPointerDown = (e: React.PointerEvent, layerId: string) => {
    cancelLongPress();
    touchStartRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredAtRef.current = Date.now();
      try { navigator.vibrate?.(20); } catch {}
      if (onReorderLayers) {
        setDraggingLayerId(layerId);
      } else {
        setMultiSelectMode(true);
        if (!selectedLayerIds.includes(layerId)) {
          onToggleLayer(layerId);
        }
      }
    }, 360);
  };

  const handlePillPointerMove = (e: React.PointerEvent) => {
    if (draggingLayerId && onReorderLayers) {
      const els = document.elementsFromPoint(e.clientX, e.clientY);
      const hit = els.find((el) => el.hasAttribute('data-layer-pill-id'));
      const targetId = hit?.getAttribute('data-layer-pill-id');
      if (targetId && targetId !== draggingLayerId) {
        const ids = layers.map((l) => l.id);
        const fromIdx = ids.indexOf(draggingLayerId);
        const toIdx = ids.indexOf(targetId);
        if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
          const next = [...ids];
          const [moved] = next.splice(fromIdx, 1);
          next.splice(toIdx, 0, moved);
          try { navigator.vibrate?.(10); } catch {}
          onReorderLayers(next);
        }
      }
      return;
    }
    if (!touchStartRef.current || longPressTimerRef.current === null) return;
    if (Math.hypot(e.clientX - touchStartRef.current.x, e.clientY - touchStartRef.current.y) > 10) {
      cancelLongPress();
    }
  };

  const handlePillPointerEnd = () => {
    cancelLongPress();
    if (draggingLayerId) {
      setDraggingLayerId(null);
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
            const isChecked = selectedLayerIds.includes(layer.id);
            const isSoloActive = !allSelected && selectedLayerIds.length === 1 && selectedLayerIds[0] === layer.id;
            const isMultiActive = !allSelected && selectedLayerIds.length > 1 && isChecked;
            const isHighlighted = multiSelectMode ? isChecked : (isSoloActive || isMultiActive);
            const isDefault = defaultOpenMode === layer.id;
            const isDragging = draggingLayerId === layer.id;
            return (
              <button
                key={layer.id}
                type="button"
                data-layer-pill-id={layer.id}
                onPointerDown={(e) => startPillPointerDown(e, layer.id)}
                onPointerMove={handlePillPointerMove}
                onPointerUp={handlePillPointerEnd}
                onPointerCancel={handlePillPointerEnd}
                onContextMenu={(e) => {
                  e.preventDefault();
                }}
                onClick={(e) => {
                  if (Date.now() - longPressFiredAtRef.current < 500) return;
                  if (multiSelectMode || e.ctrlKey || e.metaKey || e.shiftKey) {
                    onToggleLayer(layer.id);
                    return;
                  }
                  onSelectSingleLayer(layer.id);
                }}
                title="לחיצה רגילה: שכבה זו בלבד • לחיצה ארוכה וגרירה: סידור מיקום השכבה"
                style={{
                  flexShrink: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                  padding: '0.34rem 0.68rem',
                  borderRadius: '999px',
                  border: isDragging
                    ? '2px solid #4f46e5'
                    : isHighlighted
                    ? `1.5px solid ${layer.color}`
                    : multiSelectMode
                      ? '1.5px dashed #94a3b8'
                      : '1px solid #e2e8f0',
                  background: isHighlighted ? layer.color : '#ffffff',
                  color: isHighlighted ? '#ffffff' : '#1e293b',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: isDragging ? 'grabbing' : 'pointer',
                  boxShadow: isDragging
                    ? '0 8px 20px rgba(79,70,229,0.35)'
                    : isHighlighted
                    ? `0 3px 10px ${layer.color}40`
                    : 'none',
                  transform: isDragging ? 'scale(1.08)' : 'scale(1)',
                  touchAction: draggingLayerId ? 'none' : 'pan-x',
                  whiteSpace: 'nowrap',
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                  transition: isDragging ? 'transform 0.1s ease' : 'all 0.14s ease',
                }}
              >
                {(multiSelectMode || isMultiActive) && isChecked && (
                  <span style={{ fontWeight: 900, fontSize: '0.72rem' }}>✓</span>
                )}
                <span>{layer.icon}</span>
                <span>{layer.id === 'personal' ? 'אישי' : layer.id === 'synced_bookings' ? 'תורים' : layer.title}</span>
                {isDefault && <span style={{ fontSize: '0.68rem' }}>⭐</span>}
              </button>
            );
          })}

          {/* 1-Tap Class Pills (shown ONLY to Teachers / Students / Parents who belong to a Class!) */}
          {myClasses.length > 0 && onOpenClass && myClasses.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => onOpenClass(cls.id)}
              title={`פתח את ${cls.name}`}
              style={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                padding: '0.34rem 0.68rem',
                borderRadius: '999px',
                border: '1.5px solid #10b981',
                background: 'linear-gradient(135deg, #ecfdf5, #d1fae5)',
                color: '#065f46',
                fontSize: '0.74rem',
                fontWeight: 900,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <span>🏫</span>
              <span>{cls.name.replace(/^כיתה\s+/, '')}</span>
            </button>
          ))}

          {/* 1-Tap Add / Manage Layers Pill (always visible for every user & invited partner!) */}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_open_layers'))}
            title="הוסף שכבה פרטית או נהל שותפים"
            style={{
              flexShrink: 0,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.22rem',
              padding: '0.34rem 0.65rem',
              borderRadius: '999px',
              border: '1.5px dashed #4f46e5',
              background: '#eef2ff',
              color: '#3730a3',
              fontSize: '0.73rem',
              fontWeight: 800,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <span>➕</span>
            <span>שכבה</span>
          </button>
        </div>

        {/* Side Control: In Multi-Select mode show unobtrusive Done + Reset; otherwise Search */}
        {multiSelectMode ? (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => {
                setMultiSelectMode(false);
                if (selectedLayerIds.length > 1) {
                  onSelectSingleLayer(selectedLayerIds[0]);
                }
              }}
              title="איפוס לשכבה אחת"
              aria-label="איפוס בחירה מרובה"
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '50%',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#475569',
                fontSize: '0.82rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              ↺
            </button>
            <button
              type="button"
              onClick={() => setMultiSelectMode(false)}
              title="סיום בחירת שכבות"
              style={{
                padding: '0.32rem 0.58rem',
                borderRadius: '999px',
                border: 'none',
                background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontSize: '0.72rem',
                fontWeight: 900,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              ✓ סיום
            </button>
          </div>
        ) : (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', flexShrink: 0 }}>
            {!allSelected && selectedLayerIds.length > 1 && (
              <button
                type="button"
                onClick={() => onSelectSingleLayer(selectedLayerIds[0])}
                title="חזור לשכבה בודדת"
                aria-label="בטל בחירה מרובה"
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontSize: '0.78rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                ↺
              </button>
            )}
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
        )}
      </div>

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
