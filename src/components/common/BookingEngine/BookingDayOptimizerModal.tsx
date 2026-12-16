'use client';

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BookingAppointment, BookingBusinessProfile } from '@/types/booking';
import {
  buildDayOptimizationPlan,
  type DayOptimizeStrategy,
  type ProposedDayMove,
} from '@/utils/bookingDayOptimizer';
import { buildWhatsAppUrl, formatDurationHebrew, formatHebrewDate } from '@/utils/bookingSlots';
import { useHardwareBack } from '@/hooks/useHardwareBack';

interface BookingDayOptimizerModalProps {
  dateIso: string;
  profile: BookingBusinessProfile;
  dayAppointments: BookingAppointment[];
  onClose: () => void;
  onRefresh: () => void;
}

/**
 * Interactive Apple Smart Day Optimizer Sheet (`✨ ארגון יום מחדש`).
 * Prepares an actionable Before/After plan with 1-tap WhatsApp coordination, 1-tap Call,
 * constraint pinning ("לקוח לא יכול לזוז"), and 1-tap live schedule update upon client approval.
 */
export default function BookingDayOptimizerModal({
  dateIso,
  profile,
  dayAppointments,
  onClose,
  onRefresh,
}: BookingDayOptimizerModalProps) {
  const [strategy, setStrategy] = useState<DayOptimizeStrategy>('pack_start');
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [appliedIds, setAppliedIds] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  useHardwareBack(true, onClose, 'booking_day_optimizer');

  const plan = useMemo(
    () =>
      buildDayOptimizationPlan({
        dateIso,
        profile,
        dayAppointments,
        strategy,
        pinnedIds,
      }),
    [dateIso, profile, dayAppointments, strategy, pinnedIds]
  );

  const dayLabel = formatHebrewDate(dateIso);

  const togglePin = (id: string) => {
    setPinnedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleApplyMove = async (move: ProposedDayMove) => {
    setApplyingId(move.appointment.id);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/booking/appointments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: move.appointment.id,
          spaceId: profile.spaceId,
          startTime: move.newStart,
          endTime: move.newEnd,
          rescheduleReason: `הוזז באישור הלקוח (${move.oldStart} → ${move.newStart})`,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || 'שגיאה בעדכון השעה');
      }
      setAppliedIds((prev) => ({ ...prev, [move.appointment.id]: true }));
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'לא ניתן לעדכן את התור כרגע');
    } finally {
      setApplyingId(null);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100002,
        background: 'rgba(15, 23, 42, 0.62)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '0.5rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '540px',
          maxHeight: '88dvh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: '26px',
          padding: '1.1rem 1.1rem 1.4rem',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.32)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div style={{ width: '40px', height: '4px', borderRadius: '999px', background: '#cbd5e1', margin: '0 auto' }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <div>
            <div style={{ fontWeight: 900, fontSize: '1.04rem', color: '#0f172a' }}>
              ✨ ארגון יום מחדש — {dayLabel}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
              תוכנית עבודה מסודרת לצמצום חורים ביומן — אף תור לא זז לפני אישור הלקוח.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              border: 'none',
              background: '#f1f5f9',
              color: '#475569',
              fontWeight: 900,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>

        {/* 1-Tap Strategy Switcher */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', background: '#f1f5f9', padding: '3px', borderRadius: '13px', gap: '3px' }}>
          {[
            { id: 'pack_start' as DayOptimizeStrategy, label: '🌅 צופף להתחלת היום' },
            { id: 'pack_end' as DayOptimizeStrategy, label: '🌇 צופף לסוף היום' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStrategy(opt.id)}
              style={{
                padding: '0.52rem',
                borderRadius: '10px',
                border: 'none',
                background: strategy === opt.id ? '#ffffff' : 'transparent',
                color: strategy === opt.id ? '#0f172a' : '#64748b',
                fontWeight: strategy === opt.id ? 900 : 700,
                fontSize: '0.78rem',
                cursor: 'pointer',
                boxShadow: strategy === opt.id ? '0 2px 6px rgba(15,23,42,0.08)' : 'none',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Impact Summary Card */}
        <div
          style={{
            background: plan.savedGapMinutes > 0
              ? 'linear-gradient(135deg, #ecfdf5 0%, #eff6ff 100%)'
              : '#f8fafc',
            border: `1px solid ${plan.savedGapMinutes > 0 ? '#a7f3d0' : '#e2e8f0'}`,
            borderRadius: '16px',
            padding: '0.78rem 0.9rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.45rem',
          }}
        >
          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>
            {plan.savedGapMinutes > 0
              ? `🎯 צופף היום יפנה לך ${formatDurationHebrew(plan.savedGapMinutes)} של חורים מתים!`
              : '✅ היום כבר צפוף ומאורגן היטב לפי האילוצים הקיימים.'}
          </div>
          {pinnedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setPinnedIds([])}
              style={{
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#475569',
                borderRadius: '999px',
                padding: '2px 9px',
                fontSize: '0.7rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              🔓 שחרר {pinnedIds.length} אילוצים
            </button>
          )}
        </div>

        {errorMsg && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', borderRadius: '12px', padding: '0.55rem 0.75rem', fontSize: '0.78rem', fontWeight: 700 }}>
            ⚠️ {errorMsg}
          </div>
        )}

        {/* Actionable Coordination Cards */}
        {plan.proposedMoves.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '1.4rem 0.8rem', color: '#64748b', fontSize: '0.84rem', fontWeight: 700 }}>
            אין תורים שמומלץ להזיז באסטרטגיה זו. נסה להחליף ל־{strategy === 'pack_start' ? '"צופף לסוף היום"' : '"צופף להתחלת היום"'}.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {plan.proposedMoves.map((move) => {
              const appt = move.appointment;
              const isApplied = Boolean(appliedIds[appt.id]);
              const dirWord = move.shiftMinutes < 0 ? 'להקדים' : 'לדחות';
              const absShift = Math.abs(move.shiftMinutes);
              const waUrl = appt.clientPhone
                ? buildWhatsAppUrl(
                    appt.clientPhone,
                    `היי ${appt.clientName}, כאן ${profile.businessName} 😊\nמתארגן לי היום ב-${dayLabel} קצת יותר מרווח — האם יתאים לך ${dirWord} את התור שלך (${appt.serviceName}) לשעה ${move.newStart} במקום ${move.oldStart}?\nאשמח לעדכון!`
                  )
                : '';

              return (
                <div
                  key={appt.id}
                  style={{
                    background: isApplied ? '#f0fdf4' : '#ffffff',
                    border: `1.5px solid ${isApplied ? '#86efac' : '#e2e8f0'}`,
                    borderRadius: '16px',
                    padding: '0.8rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div>
                      <div style={{ fontWeight: 900, fontSize: '0.9rem', color: '#0f172a' }}>
                        {appt.clientName}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600 }}>
                        {appt.serviceName} • {appt.clientPhone}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 900,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: move.shiftMinutes < 0 ? '#eff6ff' : '#faf5ff',
                        color: move.shiftMinutes < 0 ? '#1d4ed8' : '#7c3aed',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {move.shiftMinutes < 0 ? `⏪ מוקדם ב-${absShift} דק׳` : `⏩ נדחה ב-${absShift} דק׳`}
                    </span>
                  </div>

                  {/* Before -> After Visual Pill */}
                  <div
                    style={{
                      background: '#f8fafc',
                      borderRadius: '11px',
                      padding: '0.48rem 0.7rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.6rem',
                      fontSize: '0.84rem',
                      fontWeight: 900,
                      direction: 'ltr',
                    }}
                  >
                    <span style={{ color: '#94a3b8', textDecoration: 'line-through' }}>
                      {move.oldStart}–{move.oldEnd}
                    </span>
                    <span style={{ color: '#64748b' }}>→</span>
                    <span style={{ color: '#059669' }}>
                      {move.newStart}–{move.newEnd}
                    </span>
                  </div>

                  {isApplied ? (
                    <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#047857', textAlign: 'center', padding: '0.3rem' }}>
                      ✅ השעה עודכנה ביומן ({move.newStart})!
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              flex: 1,
                              minWidth: '120px',
                              padding: '0.5rem 0.65rem',
                              borderRadius: '10px',
                              background: '#16a34a',
                              color: '#ffffff',
                              fontWeight: 800,
                              fontSize: '0.76rem',
                              textDecoration: 'none',
                              textAlign: 'center',
                            }}
                          >
                            💬 הצע בוואטסאפ
                          </a>
                        )}
                        {appt.clientPhone && (
                          <a
                            href={`tel:${appt.clientPhone}`}
                            style={{
                              padding: '0.5rem 0.75rem',
                              borderRadius: '10px',
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              color: '#0f172a',
                              fontWeight: 800,
                              fontSize: '0.76rem',
                              textDecoration: 'none',
                            }}
                          >
                            📞 חייג
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => togglePin(appt.id)}
                          title="הלקוח לא יכול לזוז — נעל כקבוע וחשב מחדש"
                          style={{
                            padding: '0.5rem 0.65rem',
                            borderRadius: '10px',
                            border: '1px solid #fde68a',
                            background: '#fffbeb',
                            color: '#b45309',
                            fontWeight: 800,
                            fontSize: '0.74rem',
                            cursor: 'pointer',
                          }}
                        >
                          🔒 לא יכול לזוז
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={applyingId === appt.id}
                        onClick={() => void handleApplyMove(move)}
                        style={{
                          width: '100%',
                          padding: '0.56rem',
                          borderRadius: '11px',
                          border: 'none',
                          background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          cursor: applyingId === appt.id ? 'wait' : 'pointer',
                        }}
                      >
                        {applyingId === appt.id
                          ? 'מעדכן שעה...'
                          : `✅ הלקוח אישר — עדכן ל-${move.newStart}`}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
