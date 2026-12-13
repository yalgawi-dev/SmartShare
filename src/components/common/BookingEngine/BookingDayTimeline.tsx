'use client';

import React from 'react';
import type { BookingAppointment } from '@/types/booking';
import { formatDurationHebrew, formatHebrewDate, type TimelineSegment } from '@/utils/bookingSlots';

interface BookingDayTimelineProps {
  dateIso: string;
  enabled: boolean;
  reason?: string;
  segments: TimelineSegment[];
  appointmentsById: Record<string, BookingAppointment>;
  onTapFreeGap: (startTime: string) => void;
  onTapAppointment: (appt: BookingAppointment) => void;
}

/**
 * Flagship Apple Calendar Day Timeline (`ציר יומי`):
 * - Real client appointments are the crisp, high-contrast focal point (dedicated time rail + 4px accent bar + bold client name).
 * - Free windows recede into whisper-quiet subtle rows (zero loud dashed green boxes competing for attention!).
 * - Zero color-legend clutter — self-explanatory at a 0.1-second glance.
 */
export default function BookingDayTimeline({
  dateIso,
  enabled,
  reason,
  segments,
  appointmentsById,
  onTapFreeGap,
  onTapAppointment,
}: BookingDayTimelineProps) {
  const realApptsCount = segments.filter((s) => s.kind === 'appointment').length;

  return (
    <div
      dir="rtl"
      style={{
        background: '#ffffff',
        borderRadius: '20px',
        padding: '0.9rem',
        border: '1px solid #e2e8f0',
        boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.55rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
        <span style={{ fontWeight: 900, fontSize: '0.94rem', color: '#0f172a' }}>
          {formatHebrewDate(dateIso)}
        </span>
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 800,
            color: realApptsCount > 0 ? '#1d4ed8' : '#64748b',
            background: realApptsCount > 0 ? '#eff6ff' : '#f1f5f9',
            padding: '2px 9px',
            borderRadius: '999px',
          }}
        >
          {realApptsCount === 0
            ? 'יום פנוי'
            : realApptsCount === 1
              ? 'תור 1'
              : `${realApptsCount} תורים`}
        </span>
      </div>

      {reason && (
        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#92400e', background: '#fffbeb', padding: '0.38rem 0.65rem', borderRadius: '10px', border: '1px solid #fde68a' }}>
          ℹ️ {reason}
        </div>
      )}

      {!enabled || segments.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '1.2rem 0.8rem', color: '#64748b', fontSize: '0.85rem' }}>
          העסק סגור ב-{formatHebrewDate(dateIso)}.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.42rem' }}>
          {segments.map((seg) => {
            const appt = seg.appointmentId ? appointmentsById[seg.appointmentId] : undefined;

            // Whisper-quiet free gap row (never competes visually with real appointments!)
            if (seg.kind === 'free') {
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => onTapFreeGap(seg.startTime)}
                  style={{
                    width: '100%',
                    padding: '0.4rem 0.68rem',
                    borderRadius: '11px',
                    border: '1px dashed #e2e8f0',
                    background: '#f8fafc',
                    color: '#64748b',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    textAlign: 'right',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                    <span style={{ fontWeight: 700, fontSize: '0.76rem', direction: 'ltr', color: '#64748b' }}>
                      {seg.startTime}–{seg.endTime}
                    </span>
                    <span style={{ fontSize: '0.73rem', fontWeight: 600, color: '#94a3b8' }}>
                      {seg.isDeadGap
                        ? `מרווח קצר (${formatDurationHebrew(seg.durationMinutes)})`
                        : `פנוי • ${formatDurationHebrew(seg.durationMinutes)}`}
                    </span>
                  </div>
                  {!seg.isDeadGap && (
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        color: '#475569',
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        padding: '1px 8px',
                        borderRadius: '999px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      + קבע
                    </span>
                  )}
                </button>
              );
            }

            // Quiet amber break / blocked row
            if (seg.kind === 'break' || seg.kind === 'blocked') {
              return (
                <button
                  key={seg.id}
                  type="button"
                  disabled={seg.kind === 'break'}
                  onClick={() => appt && onTapAppointment(appt)}
                  style={{
                    width: '100%',
                    padding: '0.46rem 0.72rem',
                    borderRadius: '11px',
                    border: '1px solid #fde68a',
                    background: '#fffbeb',
                    color: '#92400e',
                    cursor: seg.kind === 'blocked' ? 'pointer' : 'default',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    textAlign: 'right',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                    <span style={{ fontWeight: 800, fontSize: '0.78rem', direction: 'ltr' }}>
                      {seg.startTime}–{seg.endTime}
                    </span>
                    <span style={{ fontSize: '0.77rem', fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {seg.kind === 'break' ? '☕ הפסקה' : `🚫 ${seg.label || 'חסום'}`}
                    </span>
                  </div>
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, opacity: 0.8, whiteSpace: 'nowrap' }}>
                    {formatDurationHebrew(seg.durationMinutes)}
                  </span>
                </button>
              );
            }

            // High-Contrast Apple Calendar Appointment Card (Instant 0.1-second visual focus!)
            const isPending = appt?.status === 'pending';
            const accentColor = isPending ? '#d97706' : '#2563eb';
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => appt && onTapAppointment(appt)}
                style={{
                  width: '100%',
                  padding: '0.72rem 0.82rem',
                  borderRadius: '15px',
                  border: isPending ? '1.5px solid #fcd34d' : '1.5px solid #bfdbfe',
                  borderRight: `4px solid ${accentColor}`,
                  background: '#ffffff',
                  color: '#0f172a',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.72rem',
                  textAlign: 'right',
                  boxShadow: '0 4px 14px rgba(37, 99, 235, 0.08)',
                }}
              >
                {/* Dedicated Clean Time Rail */}
                <div
                  dir="ltr"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minWidth: '46px',
                    paddingLeft: '0.55rem',
                    borderLeft: '1px solid #e2e8f0',
                    flexShrink: 0,
                  }}
                >
                  <span style={{ fontWeight: 900, fontSize: '0.9rem', color: accentColor, lineHeight: 1.15 }}>
                    {seg.startTime}
                  </span>
                  <span style={{ fontWeight: 700, fontSize: '0.72rem', color: '#94a3b8', lineHeight: 1.2 }}>
                    {seg.endTime}
                  </span>
                </div>

                {/* Primary Focal Point: Client Name & Service */}
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.16rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 900, fontSize: '0.96rem', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {appt?.clientName || seg.label}
                    </span>
                    {isPending && (
                      <span style={{ fontSize: '0.67rem', fontWeight: 800, background: '#fef3c7', color: '#b45309', padding: '1px 6px', borderRadius: '999px' }}>
                        ממתין
                      </span>
                    )}
                    {appt?.paymentStatus === 'paid' && (
                      <span style={{ fontSize: '0.67rem', fontWeight: 800, background: '#dcfce7', color: '#15803d', padding: '1px 6px', borderRadius: '999px' }}>
                        ✓ שולם
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 600 }}>
                    {appt?.serviceName} • {formatDurationHebrew(seg.durationMinutes)}
                    {appt && appt.price > 0 ? ` • ₪${appt.price}` : ''}
                  </div>
                </div>

                <span style={{ color: '#94a3b8', fontWeight: 800, fontSize: '1.1rem', flexShrink: 0 }}>‹</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
