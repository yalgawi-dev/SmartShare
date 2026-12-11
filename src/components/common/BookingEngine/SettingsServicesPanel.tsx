'use client';

import React, { useState } from 'react';
import type { BookingService } from '@/types/booking';

interface SettingsServicesPanelProps {
  services: BookingService[];
  onChange: (next: BookingService[]) => void;
}

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

/**
 * Apple-clean Services & Pricing editor.
 * Fixes the stuck-zero bug completely by keeping price input as a free-editable string during editing!
 */
export default function SettingsServicesPanel({ services, onChange }: SettingsServicesPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDuration, setEditDuration] = useState(45);
  const [editPriceText, setEditPriceText] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDuration, setNewDuration] = useState(45);
  const [newPriceText, setNewPriceText] = useState('150');

  const startEdit = (srv: BookingService) => {
    setEditingId(srv.id);
    setEditName(srv.name);
    setEditDuration(srv.durationMinutes);
    setEditPriceText(srv.price > 0 ? String(srv.price) : '');
  };

  const commitEdit = (id: string) => {
    const parsedPrice = editPriceText.trim() === '' ? 0 : Math.max(0, parseInt(editPriceText, 10) || 0);
    onChange(
      services.map((s) =>
        s.id === id
          ? { ...s, name: editName.trim() || s.name, durationMinutes: editDuration, price: parsedPrice }
          : s
      )
    );
    setEditingId(null);
  };

  const handleAdd = () => {
    if (!newName.trim()) return;
    const parsedPrice = newPriceText.trim() === '' ? 0 : Math.max(0, parseInt(newPriceText, 10) || 0);
    const item: BookingService = {
      id: `srv_${Date.now().toString(36)}`,
      name: newName.trim(),
      durationMinutes: newDuration,
      price: parsedPrice,
      active: true,
    };
    onChange([...services, item]);
    setNewName('');
    setNewPriceText('');
    setShowAdd(false);
  };

  const handleRemove = (id: string) => {
    if (services.length <= 1) return;
    onChange(services.filter((s) => s.id !== id));
    if (editingId === id) setEditingId(null);
  };

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '0.84rem', color: '#64748b', fontWeight: 600 }}>
          לחץ על שירות כדי לערוך שם, משך או מחיר
        </span>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          style={{
            padding: '0.45rem 0.85rem',
            borderRadius: '10px',
            border: 'none',
            background: showAdd ? '#e2e8f0' : '#0f172a',
            color: showAdd ? '#0f172a' : '#ffffff',
            fontWeight: 700,
            fontSize: '0.8rem',
            cursor: 'pointer',
          }}
        >
          {showAdd ? 'סגור' : '+ שירות חדש'}
        </button>
      </div>

      {services.map((srv) => {
        const isEditing = editingId === srv.id;
        return (
          <div
            key={srv.id}
            style={{
              background: isEditing ? '#eff6ff' : '#ffffff',
              border: isEditing ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
              borderRadius: '16px',
              padding: '0.85rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            {!isEditing ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.94rem', color: '#0f172a' }}>{srv.name}</div>
                  <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.12rem' }}>
                    ⏱️ {srv.durationMinutes} דק׳ • {srv.price > 0 ? `₪${srv.price}` : 'ללא מחיר מוצג'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() => startEdit(srv)}
                    style={{
                      border: '1px solid #cbd5e1',
                      background: '#f8fafc',
                      color: '#0f172a',
                      borderRadius: '10px',
                      padding: '0.38rem 0.7rem',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    ✏️ ערוך
                  </button>
                  {services.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemove(srv.id)}
                      style={{
                        border: 'none',
                        background: '#fee2e2',
                        color: '#dc2626',
                        borderRadius: '10px',
                        padding: '0.38rem 0.6rem',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      הסר
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <label style={labelStyle}>שם השירות</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  style={inputStyle}
                />

                <label style={labelStyle}>משך השירות</label>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  {DURATION_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setEditDuration(mins)}
                      style={{
                        padding: '0.36rem 0.68rem',
                        borderRadius: '999px',
                        border: editDuration === mins ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                        background: editDuration === mins ? '#2563eb' : '#ffffff',
                        color: editDuration === mins ? '#ffffff' : '#334155',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                      }}
                    >
                      {mins} דק׳
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end' }}>
                  <div style={{ flex: 1 }}>
                    <label style={labelStyle}>מחיר (₪) — השאר ריק אם ללא מחיר</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={editPriceText}
                      onChange={(e) => setEditPriceText(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="למשל 180"
                      style={inputStyle}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => commitEdit(srv.id)}
                    style={{
                      padding: '0.68rem 1rem',
                      borderRadius: '12px',
                      border: 'none',
                      background: '#0f172a',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                    }}
                  >
                    ✓ אישור
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}

      {showAdd && (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.9rem',
            border: '1.5px solid #0f172a',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>הוספת שירות חדש</div>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="שם השירות (למשל: אימון זוגי / צבע)"
            style={inputStyle}
          />
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {DURATION_PRESETS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => setNewDuration(mins)}
                style={{
                  padding: '0.34rem 0.62rem',
                  borderRadius: '999px',
                  border: newDuration === mins ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                  background: newDuration === mins ? '#2563eb' : '#f8fafc',
                  color: newDuration === mins ? '#ffffff' : '#334155',
                  fontWeight: 700,
                  fontSize: '0.76rem',
                  cursor: 'pointer',
                }}
              >
                {mins} דק׳
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={newPriceText}
              onChange={(e) => setNewPriceText(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="מחיר ₪ (אופציונלי)"
              style={{ ...inputStyle, flex: 1 }}
            />
            <button
              type="button"
              onClick={handleAdd}
              style={{
                padding: '0 1.1rem',
                borderRadius: '12px',
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              + הוסף
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const labelStyle: React.CSSProperties = {
  fontSize: '0.76rem',
  fontWeight: 700,
  color: '#475569',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.65rem 0.8rem',
  borderRadius: '12px',
  border: '1px solid #cbd5e1',
  fontSize: '0.9rem',
  boxSizing: 'border-box',
  background: '#ffffff',
};
