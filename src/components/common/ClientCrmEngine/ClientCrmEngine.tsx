'use client';

import React, { useState, useMemo } from 'react';
import type { CrmClient } from '@/types/booking';
import { buildWhatsAppUrl, formatHebrewDate } from '@/utils/bookingSlots';

interface ClientCrmEngineProps {
  spaceId: string;
  ownerId: string;
  clients: CrmClient[];
  loading?: boolean;
  onRefresh: () => void;
}

/**
 * Standalone Decoupled Client CRM Engine (Rule 2 & 16 — Single Source of Truth).
 * Reusable across Booking Studio, Rentals, Contractors, Advisors, or any future template.
 */
export default function ClientCrmEngine({
  spaceId,
  ownerId,
  clients,
  loading,
  onRefresh,
}: ClientCrmEngineProps) {
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [editNotesValue, setEditNotesValue] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.notes || '').toLowerCase().includes(q)
    );
  }, [clients, search]);

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) {
      setError('נא להזין שם ומספר טלפון');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/booking/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          spaceId,
          ownerId,
          name: newName.trim(),
          phone: newPhone.trim(),
          notes: newNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'שגיאה בשמירת לקוח');
      setNewName('');
      setNewPhone('');
      setNewNotes('');
      setShowAddForm(false);
      onRefresh();
    } catch (err: any) {
      setError(err?.message || 'שגיאה בשמירה');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNotes = async (clientId: string) => {
    setSaving(true);
    try {
      const res = await fetch('/api/booking/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: clientId, spaceId, notes: editNotesValue }),
      });
      if (res.ok) {
        setEditingClientId(null);
        onRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Clean Search + Add Row */}
      <div style={{ display: 'flex', gap: '0.55rem', alignItems: 'center' }}>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔍 חפש לקוח לפי שם או טלפון..."
          style={{
            flex: 1,
            padding: '0.72rem 0.95rem',
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            background: '#ffffff',
            fontSize: '0.92rem',
            outline: 'none',
          }}
        />
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          style={{
            padding: '0.72rem 1rem',
            borderRadius: '14px',
            border: 'none',
            background: '#0f172a',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: '0.88rem',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {showAddForm ? 'סגור' : '+ לקוח'}
        </button>
      </div>

      {/* Inline Add Client Card */}
      {showAddForm && (
        <form
          onSubmit={handleAddClient}
          style={{
            background: '#ffffff',
            borderRadius: '18px',
            padding: '1rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.05)',
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>הוספת לקוח חדש</div>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="שם מלא *"
            style={{ padding: '0.68rem 0.85rem', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
          />
          <input
            type="tel"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="טלפון * (למשל 050-1234567)"
            dir="ltr"
            style={{
              padding: '0.68rem 0.85rem',
              borderRadius: '12px',
              border: '1px solid #cbd5e1',
              fontSize: '0.9rem',
              textAlign: 'right',
            }}
          />
          <textarea
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
            placeholder="הערה אישית (העדפות, תוכנית עבודה, רגישויות...)"
            rows={2}
            style={{
              padding: '0.68rem 0.85rem',
              borderRadius: '12px',
              border: '1px solid #cbd5e1',
              fontSize: '0.88rem',
              resize: 'vertical',
            }}
          />
          {error && <div style={{ color: '#dc2626', fontSize: '0.82rem', fontWeight: 600 }}>{error}</div>}
          <button
            type="submit"
            disabled={saving}
            style={{
              padding: '0.75rem',
              borderRadius: '12px',
              border: 'none',
              background: '#2563eb',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: saving ? 'wait' : 'pointer',
            }}
          >
            {saving ? 'שומר...' : 'שמור לקוח'}
          </button>
        </form>
      )}

      {/* Client List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b', fontSize: '0.9rem' }}>טוען לקוחות...</div>
      ) : filtered.length === 0 ? (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '18px',
            padding: '2rem 1.25rem',
            textAlign: 'center',
            border: '1px dashed #cbd5e1',
            color: '#64748b',
          }}
        >
          <div style={{ fontSize: '2rem', marginBottom: '0.4rem' }}>👥</div>
          <div style={{ fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>
            {search ? 'לא נמצאו לקוחות תואמים' : 'עדיין אין לקוחות ברשימה'}
          </div>
          <div style={{ fontSize: '0.84rem' }}>
            כל לקוח שיקבע תור דרך הקישור שלך יתווסף לכאן אוטומטית.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {filtered.map((client) => {
            const waUrl = buildWhatsAppUrl(client.phone, `היי ${client.name}, `);
            const isEditing = editingClientId === client.id;
            return (
              <div
                key={client.id}
                style={{
                  background: '#ffffff',
                  borderRadius: '16px',
                  padding: '0.9rem 1rem',
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div
                      style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '12px',
                        background: '#eff6ff',
                        color: '#1d4ed8',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: '1rem',
                        flexShrink: 0,
                      }}
                    >
                      {(client.name || '?').slice(0, 1)}
                    </div>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>{client.name}</div>
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        {client.phone} • {client.totalVisits || 0} ביקורים
                        {client.lastVisitDate ? ` • אחרון: ${formatHebrewDate(client.lastVisitDate)}` : ''}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          padding: '0.42rem 0.7rem',
                          borderRadius: '10px',
                          background: '#dcfce7',
                          color: '#15803d',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          textDecoration: 'none',
                        }}
                      >
                        וואטסאפ
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingClientId(isEditing ? null : client.id);
                        setEditNotesValue(client.notes || '');
                      }}
                      style={{
                        padding: '0.42rem 0.65rem',
                        borderRadius: '10px',
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc',
                        color: '#334155',
                        fontWeight: 600,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                      }}
                    >
                      {isEditing ? 'סגור' : 'הערות'}
                    </button>
                  </div>
                </div>

                {!isEditing && client.notes && (
                  <div
                    style={{
                      fontSize: '0.82rem',
                      color: '#475569',
                      background: '#f8fafc',
                      padding: '0.5rem 0.7rem',
                      borderRadius: '10px',
                    }}
                  >
                    📝 {client.notes}
                  </div>
                )}

                {isEditing && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.2rem' }}>
                    <textarea
                      value={editNotesValue}
                      onChange={(e) => setEditNotesValue(e.target.value)}
                      rows={2}
                      placeholder="הערות פרטיות על הלקוח..."
                      style={{
                        padding: '0.6rem 0.75rem',
                        borderRadius: '10px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.84rem',
                      }}
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveNotes(client.id)}
                      style={{
                        alignSelf: 'flex-start',
                        padding: '0.45rem 0.9rem',
                        borderRadius: '10px',
                        border: 'none',
                        background: '#0f172a',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                      }}
                    >
                      {saving ? 'שומר...' : 'שמור הערה'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
