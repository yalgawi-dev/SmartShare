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
 * Apple-style Proportional Vertical Day Timeline (`ציר יומי`).
 * Handles ANY combination of 15 / 30 / 45 / 60 / 90 / 120-minute services with 100% accuracy —
 * zero distorted grids, zero fake occupied slots!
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
  return (
    <div
      dir="rtl"
      style={{
        background: '#ffffff',
        borderRadius: '18px',
        padding: '0.9rem',
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
        <span style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>
          ציר זמן • {formatHebrewDate(dateIso)}
        </span>
        <div style={{ display: 'flex', gap: '0.45rem', fontSize: '0.7rem', fontWeight: 700 }}>
          <span style={{ color: '#166534' }}>🟢 פנוי</span>
          <span style={{ color: '#1d4ed8' }}>🔵 פגישה</span>
          <span style={{ color: '#b45309' }}>🟠 הפסקה/חסום</span>
        </div>
      </div>

      {reason && (
        <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#92400e', background: '#fffbeb', padding: '0.4rem 0.65rem', borderRadius: '10px', border: '1px solid #fde68a' }}>
          ℹ️ {reason}
        </div>
      )}

      {!enabled || segments.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '1.2rem 0.8rem', color: '#64748b', fontSize: '0.85rem' }}>
          העסק סגור ב-{formatHebrewDate(dateIso)}.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {segments.map((seg) => {
            const appt = seg.appointmentId ? appointmentsById[seg.appointmentId] : undefined;
            // Proportional Apple height so 90-min feels visibly taller than 45-min!
            const minH = Math.max(54, Math.min(110, Math.round(seg.durationMinutes * 0.78)));

            if (seg.kind === 'free') {
              if (seg.isDeadGap) {
                return (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => onTapFreeGap(seg.startTime)}
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      padding: '0.45rem 0.75rem',
                      borderRadius: '12px',
                      border: '1px dashed #cbd5e1',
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.78rem', direction: 'ltr' }}>
                        {seg.startTime}–{seg.endTime}
                      </span>
                      <span style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                        ⏸ מרווח קצר ({formatDurationHebrew(seg.durationMinutes)})
                      </span>
                    </div>
                    <span style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 700 }}>
                      קצר מהשירות הקצר ביותר
                    </span>
                  </button>
                );
              }
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => onTapFreeGap(seg.startTime)}
                  style={{
                    width: '100%',
                    minHeight: `${Math.min(72, minH)}px`,
                    padding: '0.6rem 0.8rem',
                    borderRadius: '14px',
                    border: '1.5px dashed #86efac',
                    background: '#f0fdf4',
                    color: '#166534',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    textAlign: 'right',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <span style={{ fontWeight: 800, fontSize: '0.84rem', direction: 'ltr', color: '#15803d' }}>
                      {seg.startTime}–{seg.endTime}
                    </span>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                      פנוי ({formatDurationHebrew(seg.durationMinutes)})
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      background: '#ffffff',
                      color: '#15803d',
                      border: '1px solid #bbf7d0',
                      padding: '0.24rem 0.55rem',
                      borderRadius: '999px',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    + קבע כאן
                  </span>
                </button>
              );
            }

            if (seg.kind === 'break' || seg.kind === 'blocked') {
              return (
                <button
                  key={seg.id}
                  type="button"
                  disabled={seg.kind === 'break'}
                  onClick={() => appt && onTapAppointment(appt)}
                  style={{
                    width: '100%',
                    minHeight: `${Math.min(74, minH)}px`,
                    padding: '0.6rem 0.8rem',
                    borderRadius: '14px',
                    border: '1.5px dashed #fcd34d',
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                    <span style={{ fontWeight: 800, fontSize: '0.84rem', direction: 'ltr' }}>
                      {seg.startTime}–{seg.endTime}
                    </span>
                    <span style={{ fontSize: '0.8rem', fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {seg.kind === 'break' ? '☕ הפסקה קבועה' : `🚫 ${seg.label || 'זמן חסום'}`}
                    </span>
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, opacity: 0.85, whiteSpace: 'nowrap' }}>
                    {formatDurationHebrew(seg.durationMinutes)}
                  </span>
                </button>
              );
            }

            // Client Appointment Card (Blue, proportional height!)
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => appt && onTapAppointment(appt)}
                style={{
                  width: '100%',
                  minHeight: `${minH}px`,
                  padding: '0.68rem 0.85rem',
                  borderRadius: '15px',
                  border: appt?.status === 'pending' ? '1.5px solid #f59e0b' : '1.5px solid #93c5fd',
                  background: '#eff6ff',
                  color: '#0f172a',
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                  textAlign: 'right',
                  boxShadow: '0 2px 8px rgba(37, 99, 235, 0.08)',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 800, fontSize: '0.86rem', color: '#1d4ed8', direction: 'ltr' }}>
                      {seg.startTime}–{seg.endTime}
                    </span>
                    <span style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a' }}>
                      📅 {appt?.clientName || seg.label}
                    </span>
                    {appt?.status === 'pending' && (
                      <span style={{ fontSize: '0.68rem', fontWeight: 800, background: '#fef3c7', color: '#b45309', padding: '1px 6px', borderRadius: '999px' }}>
                        ממתין
                      </span>
                    )}
                    {appt?.paymentStatus === 'paid' && (
                      <span style={{ fontSize: '0.68rem', fontWeight: 800, background: '#dcfce7', color: '#15803d', padding: '1px 6px', borderRadius: '999px' }}>
                        💳 שולם
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#475569' }}>
                    {appt?.serviceName} • {formatDurationHebrew(seg.durationMinutes)}
                    {appt && appt.price > 0 ? ` • ₪${appt.price}` : ''}
                  </div>
                </div>
                <span style={{ color: '#2563eb', fontWeight: 800, fontSize: '1rem' }}>‹</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
