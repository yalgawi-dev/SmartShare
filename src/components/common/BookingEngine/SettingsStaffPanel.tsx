'use client';

import React, { useState } from 'react';
import type { BookingBusinessProfile, BookingStaffMember } from '@/types/booking';

interface SettingsStaffPanelProps {
  draft: BookingBusinessProfile;
  onChangeDraft: (updater: (prev: BookingBusinessProfile) => BookingBusinessProfile) => void;
}

/**
 * Modular Multi-Staff & Substitute Provider Panel (Rule 13).
 * Stays completely optional — solo owners with 0–1 staff never show a staff picker to clients.
 */
export default function SettingsStaffPanel({ draft, onChangeDraft }: SettingsStaffPanelProps) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [phone, setPhone] = useState('');
  const [isSubstitute, setIsSubstitute] = useState(false);

  const staffList: BookingStaffMember[] = Array.isArray(draft.staffMembers) ? draft.staffMembers : [];

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    const newMember: BookingStaffMember = {
      id: `stf_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName.slice(0, 60),
      role: role.trim().slice(0, 40) || (isSubstitute ? 'מחליף' : 'נותן שירות'),
      phone: phone.trim().slice(0, 25) || undefined,
      active: true,
      isSubstitute,
    };
    onChangeDraft((prev) => ({
      ...prev,
      staffMembers: [...(prev.staffMembers || []), newMember],
    }));
    setName('');
    setRole('');
    setPhone('');
    setIsSubstitute(false);
  };

  const toggleActive = (id: string) => {
    onChangeDraft((prev) => ({
      ...prev,
      staffMembers: (prev.staffMembers || []).map((m) => (m.id === id ? { ...m, active: !m.active } : m)),
    }));
  };

  const removeMember = (id: string) => {
    onChangeDraft((prev) => ({
      ...prev,
      staffMembers: (prev.staffMembers || []).filter((m) => m.id !== id),
    }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      <div
        style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '14px',
          padding: '0.75rem 0.85rem',
          fontSize: '0.78rem',
          color: '#475569',
          lineHeight: 1.5,
        }}
      >
        <strong>👥 צוות ומחליפים:</strong> אם אתה עובד לבד, אין צורך להוסיף כאן כלום.
        <br />
        ברגע שיש 2 נותני שירות פעילים ומעלה (למשל <em>אילן</em> ו<em>אבי</em>, או <em>מחליף</em>), הלקוחות יוכלו לבחור נותן שירות והיומן יאפשר קבלת לקוחות במקביל!
      </div>

      {/* Existing Staff Cards */}
      {staffList.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {staffList.map((m) => (
            <div
              key={m.id}
              style={{
                background: '#ffffff',
                border: `1.5px solid ${m.active ? '#cbd5e1' : '#e2e8f0'}`,
                borderRadius: '14px',
                padding: '0.7rem 0.85rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                opacity: m.active ? 1 : 0.6,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: '0.88rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                  <span>👤 {m.name}</span>
                  {m.isSubstitute && (
                    <span style={{ fontSize: '0.66rem', fontWeight: 800, background: '#fffbeb', color: '#b45309', border: '1px solid #fde68a', padding: '1px 7px', borderRadius: '999px' }}>
                      מחליף
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  {m.role || 'נותן שירות'}
                  {m.phone ? ` • ${m.phone}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => toggleActive(m.id)}
                  style={{
                    padding: '0.35rem 0.65rem',
                    borderRadius: '9px',
                    border: 'none',
                    background: m.active ? '#dcfce7' : '#f1f5f9',
                    color: m.active ? '#15803d' : '#64748b',
                    fontWeight: 800,
                    fontSize: '0.72rem',
                    cursor: 'pointer',
                  }}
                >
                  {m.active ? 'פעיל ✓' : 'מושהה'}
                </button>
                <button
                  type="button"
                  onClick={() => removeMember(m.id)}
                  style={{
                    padding: '0.35rem 0.58rem',
                    borderRadius: '9px',
                    border: 'none',
                    background: '#fef2f2',
                    color: '#dc2626',
                    fontWeight: 800,
                    fontSize: '0.72rem',
                    cursor: 'pointer',
                  }}
                >
                  הסר
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Staff Member Form */}
      <form
        onSubmit={handleAdd}
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          padding: '0.85rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.55rem',
        }}
      >
        <div style={{ fontWeight: 900, fontSize: '0.84rem', color: '#0f172a' }}>➕ הוסף נותן שירות / מחליף</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="שם (למשל: אבי)"
            style={{
              padding: '0.55rem 0.7rem',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              fontSize: '0.84rem',
              color: '#0f172a',
            }}
          />
          <input
            type="text"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="תפקיד (למשל: ספר / מאמן)"
            style={{
              padding: '0.55rem 0.7rem',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              fontSize: '0.84rem',
              color: '#0f172a',
            }}
          />
        </div>
        <input
          type="tel"
          dir="ltr"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="טלפון (אופציונלי)"
          style={{
            padding: '0.55rem 0.7rem',
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            fontSize: '0.84rem',
            color: '#0f172a',
            textAlign: 'right',
          }}
        />
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', fontWeight: 700, color: '#334155', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={isSubstitute}
            onChange={(e) => setIsSubstitute(e.target.checked)}
            style={{ accentColor: '#2563eb', width: '16px', height: '16px' }}
          />
          <span>סמן כמחליף (נותן שירות בימים שאני לא נמצא)</span>
        </label>
        <button
          type="submit"
          style={{
            padding: '0.62rem',
            borderRadius: '11px',
            border: 'none',
            background: '#0f172a',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: '0.84rem',
            cursor: 'pointer',
          }}
        >
          + הוסף לצוות (ואל תשכח לשמור למטה)
        </button>
      </form>
    </div>
  );
}
