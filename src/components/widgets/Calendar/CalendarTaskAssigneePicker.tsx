'use client';

import React from 'react';

export interface SharedAssigneeMember {
  userId: string;
  name: string;
  avatarUrl?: string;
  phone?: string;
}

interface CalendarTaskAssigneePickerProps {
  members: SharedAssigneeMember[];
  currentUserId: string;
  selectedUserId: string; // '' | 'all' | userId
  onChange: (next: { userId: string; name?: string; avatarUrl?: string }) => void;
  compact?: boolean;
}

/**
 * Apple-Style Shared Calendar Task Assignee Avatar Pills (Single Source of Truth — Rule 2, 4, 6, 13).
 * ONLY rendered on shared calendars/layers when `enableTaskAssignee` is enabled (never on personal calendars!).
 */
export const CalendarTaskAssigneePicker: React.FC<CalendarTaskAssigneePickerProps> = ({
  members,
  currentUserId,
  selectedUserId,
  onChange,
  compact = false,
}) => {
  if (!members || members.length === 0) return null;

  const pillBase: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.32rem',
    padding: compact ? '0.26rem 0.55rem' : '0.34rem 0.68rem',
    borderRadius: '999px',
    fontSize: compact ? '0.72rem' : '0.76rem',
    fontWeight: 800,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    transition: 'all 0.15s ease',
  };

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: compact ? '12px' : '16px',
        padding: compact ? '0.5rem 0.6rem' : '0.65rem 0.78rem',
        border: '1px solid #e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.42rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
        <span style={{ fontSize: '0.76rem', fontWeight: 900, color: '#0f172a' }}>
          👤 אחראי לביצוע המשימה
        </span>
        <span style={{ fontSize: '0.66rem', color: '#64748b', fontWeight: 700 }}>
          אופציונלי
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => onChange({ userId: '' })}
          style={{
            ...pillBase,
            border: !selectedUserId ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
            background: !selectedUserId ? '#eef2ff' : '#f8fafc',
            color: !selectedUserId ? '#4338ca' : '#475569',
          }}
        >
          <span>ללא</span>
        </button>

        {members.map((m) => {
          const isMe = m.userId === currentUserId;
          const active = selectedUserId === m.userId;
          const shortName = isMe ? 'אני' : (m.name || 'שותף').split(' ')[0];
          return (
            <button
              key={m.userId}
              type="button"
              onClick={() =>
                onChange({
                  userId: m.userId,
                  name: m.name || shortName,
                  avatarUrl: m.avatarUrl,
                })
              }
              style={{
                ...pillBase,
                border: active ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                background: active ? '#4f46e5' : '#f8fafc',
                color: active ? '#ffffff' : '#0f172a',
              }}
            >
              {m.avatarUrl ? (
                <img
                  src={m.avatarUrl}
                  alt={shortName}
                  style={{
                    width: '18px',
                    height: '18px',
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: active ? '1px solid rgba(255,255,255,0.6)' : '1px solid #cbd5e1',
                  }}
                />
              ) : (
                <span
                  style={{
                    width: '18px',
                    height: '18px',
                    borderRadius: '50%',
                    background: active ? 'rgba(255,255,255,0.22)' : '#e2e8f0',
                    color: active ? '#ffffff' : '#334155',
                    fontSize: '0.64rem',
                    fontWeight: 900,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {shortName.slice(0, 1)}
                </span>
              )}
              <span>{shortName}</span>
            </button>
          );
        })}

        {members.length >= 2 && (
          <button
            type="button"
            onClick={() => onChange({ userId: 'all', name: 'כולם' })}
            style={{
              ...pillBase,
              border: selectedUserId === 'all' ? '1.5px solid #059669' : '1px solid #cbd5e1',
              background: selectedUserId === 'all' ? '#059669' : '#f8fafc',
              color: selectedUserId === 'all' ? '#ffffff' : '#475569',
            }}
          >
            <span>👥</span>
            <span>כולם</span>
          </button>
        )}
      </div>
    </div>
  );
};
