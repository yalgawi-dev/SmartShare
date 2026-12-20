'use client';

import React, { useState } from 'react';
import { computeEventKidsXp, type StandaloneCalendarLayer } from '@/services/calendarLayerService';
import type { CalendarEventItem } from '@/types/calendar';
import { formatHebrewDate } from '@/utils/bookingSlots';

interface CalendarKidsParentApprovalBarProps {
  layer: StandaloneCalendarLayer;
  pendingEvents: CalendarEventItem[];
  onApprove: (ev: CalendarEventItem, xp: number) => Promise<void>;
  onReject: (ev: CalendarEventItem) => Promise<void>;
  onApproveAll: (events: CalendarEventItem[]) => Promise<void>;
}

/**
 * Compact Parent Anti-Cheat Approval Strip (Rule 8 & 13).
 * Shown ONLY to the Parent (layer owner) when kids have marked tasks/lessons as done
 * and are awaiting 1-tap parent verification before XP is permanently awarded.
 */
export const CalendarKidsParentApprovalBar: React.FC<CalendarKidsParentApprovalBarProps> = ({
  layer,
  pendingEvents,
  onApprove,
  onReject,
  onApproveAll,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (pendingEvents.length === 0) return null;

  return (
    <div
      dir="rtl"
      style={{
        margin: '0 0.5rem 0.55rem',
        padding: '0.68rem 0.82rem',
        borderRadius: '16px',
        background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
        border: '1.5px solid #fcd34d',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          style={{
            border: 'none',
            background: 'transparent',
            padding: 0,
            textAlign: 'right',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            color: '#92400e',
            fontWeight: 900,
            fontSize: '0.82rem',
          }}
        >
          <span>✋</span>
          <span>
            {pendingEvents.length === 1
              ? `משימה 1 ב-"${layer.title}" ממתינה לאישור נקודות`
              : `${pendingEvents.length} משימות ב-"${layer.title}" ממתינות לאישור`}
          </span>
          <span style={{ fontSize: '0.72rem', opacity: 0.75 }}>{expanded ? '▲' : '▼'}</span>
        </button>

        <button
          type="button"
          disabled={busyId !== null}
          onClick={async () => {
            setBusyId('__all__');
            try {
              await onApproveAll(pendingEvents);
            } finally {
              setBusyId(null);
            }
          }}
          style={{
            padding: '0.38rem 0.75rem',
            borderRadius: '999px',
            border: 'none',
            background: '#16a34a',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: '0.75rem',
            cursor: busyId ? 'wait' : 'pointer',
            whiteSpace: 'nowrap',
            boxShadow: '0 2px 8px rgba(22, 163, 74, 0.25)',
          }}
        >
          {busyId === '__all__' ? 'מאשר...' : `✓ אשר הכל (${pendingEvents.length})`}
        </button>
      </div>

      {expanded && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', borderTop: '1px solid #fde68a', paddingTop: '0.45rem' }}>
          {pendingEvents.map((ev) => {
            const xpVal = computeEventKidsXp(ev, layer);
            return (
              <div
                key={ev.id}
                style={{
                  background: '#ffffff',
                  borderRadius: '12px',
                  padding: '0.55rem 0.68rem',
                  border: '1px solid #fde68a',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.38rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#0f172a' }}>{ev.title}</div>
                    <div style={{ fontSize: '0.71rem', color: '#64748b' }}>
                      👤 {ev.kidsSubmittedByName || 'הילד/ה'} • {formatHebrewDate(ev.date)} • +{xpVal} ⭐
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0 }}>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={async () => {
                        setBusyId(ev.id);
                        try {
                          await onApprove(ev, xpVal);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      style={{
                        padding: '0.34rem 0.6rem',
                        borderRadius: '9px',
                        border: 'none',
                        background: '#16a34a',
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: '0.73rem',
                        cursor: 'pointer',
                      }}
                    >
                      ✓ אשר +{xpVal}
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={async () => {
                        setBusyId(ev.id);
                        try {
                          await onReject(ev);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      style={{
                        padding: '0.34rem 0.55rem',
                        borderRadius: '9px',
                        border: '1px solid #fecaca',
                        background: '#fef2f2',
                        color: '#dc2626',
                        fontWeight: 700,
                        fontSize: '0.73rem',
                        cursor: 'pointer',
                      }}
                    >
                      ↩️ החזר
                    </button>
                  </div>
                </div>
                {ev.kidsProofUrl && (
                  <a href={ev.kidsProofUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'block' }}>
                    <img
                      src={ev.kidsProofUrl}
                      alt="הוכחת ביצוע"
                      style={{
                        width: '100%',
                        maxHeight: '140px',
                        objectFit: 'cover',
                        borderRadius: '9px',
                        border: '1px solid #e2e8f0',
                      }}
                    />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
