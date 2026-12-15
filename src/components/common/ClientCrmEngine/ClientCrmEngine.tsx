'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { BookingService, CrmClient } from '@/types/booking';
import { buildWhatsAppUrl, formatHebrewDate } from '@/utils/bookingSlots';
import ClientPrivateRoomModal from '@/components/common/BookingEngine/ClientPrivateRoomModal';

interface ClientCrmEngineProps {
  spaceId: string;
  ownerId: string;
  clients: CrmClient[];
  services?: BookingService[];
  loading?: boolean;
  publicBookingUrl?: string;
  businessName?: string;
  onRefresh: () => void;
}

/**
 * Standalone Decoupled Client CRM Engine (Rule 2, 16, 19, 22).
 * - Android: 1-Tap native multi-select import directly from Phone Contacts (`navigator.contacts.select`)!
 * - iOS / Desktop: Clean guided 1-Tap WhatsApp invite + collapsible manual add (zero `window.alert`!).
 * - Supports private per-client custom pricing (`customPrices`) that overrides default service prices!
 */
export default function ClientCrmEngine({
  spaceId,
  ownerId,
  clients,
  services = [],
  loading,
  publicBookingUrl,
  businessName,
  onRefresh,
}: ClientCrmEngineProps) {
  const [search, setSearch] = useState('');
  const [showManualForm, setShowManualForm] = useState(false);
  const [supportsContactsPicker, setSupportsContactsPicker] = useState(false);
  const [importingContacts, setImportingContacts] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [editNotesValue, setEditNotesValue] = useState('');
  const [editCustomPrices, setEditCustomPrices] = useState<Record<string, string>>({});
  const [activeRoomClient, setActiveRoomClient] = useState<CrmClient | null>(null);

  useEffect(() => {
    const supported =
      typeof navigator !== 'undefined' &&
      'contacts' in navigator &&
      typeof window !== 'undefined' &&
      'ContactsManager' in window;
    setSupportsContactsPicker(supported);
  }, []);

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

  /**
   * 1-Tap Native Phone Contacts Multi-Import (Android Chrome / PWA).
   */
  const handleImportFromPhoneContacts = async () => {
    if (!supportsContactsPicker) return;
    setError(null);
    setStatusMessage(null);
    try {
      // @ts-expect-error Contact Picker API is supported on Android Chrome
      const picked = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: true });
      if (!Array.isArray(picked) || picked.length === 0) return;

      setImportingContacts(true);
      let importedCount = 0;
      for (const contact of picked) {
        const name = String(contact?.name?.[0] || '').trim();
        const phone = String(contact?.tel?.[0] || '').trim();
        const email = String(contact?.email?.[0] || '').trim();
        if (!phone) continue;
        const res = await fetch('/api/booking/clients', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            spaceId,
            ownerId,
            name: name || phone,
            phone,
            email,
          }),
        });
        if (res.ok) importedCount++;
      }

      if (importedCount > 0) {
        setStatusMessage(`✅ יובאו ${importedCount} לקוחות בהצלחה מאנשי הקשר!`);
        setTimeout(() => setStatusMessage(null), 3500);
        onRefresh();
      } else {
        setError('לא נמצאו מספרי טלפון תקינים באנשי הקשר שנבחרו.');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError('לא ניתן היה לגשת לאנשי הקשר — ניתן להוסיף ידנית או לשלוח קישור בוואטסאפ.');
      }
    } finally {
      setImportingContacts(false);
    }
  };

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
      setShowManualForm(false);
      setStatusMessage('✅ הלקוח נשמר ברשימה');
      setTimeout(() => setStatusMessage(null), 2500);
      onRefresh();
    } catch (err: any) {
      setError(err?.message || 'שגיאה בשמירה');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClientDetails = async (clientId: string) => {
    setSaving(true);
    try {
      const customPricesPayload: Record<string, number> = {};
      for (const [srvId, rawVal] of Object.entries(editCustomPrices)) {
        const trimmed = String(rawVal || '').trim();
        if (!trimmed) continue;
        const n = Number(trimmed);
        if (Number.isFinite(n) && n >= 0) {
          customPricesPayload[srvId] = Math.round(n);
        }
      }
      const res = await fetch('/api/booking/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: clientId,
          spaceId,
          notes: editNotesValue,
          ...(services.length > 0 ? { customPrices: customPricesPayload } : {}),
        }),
      });
      if (res.ok) {
        setEditingClientId(null);
        setStatusMessage('✅ פרטי הלקוח והמחירון האישי נשמרו');
        setTimeout(() => setStatusMessage(null), 2400);
        onRefresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const waInviteUrl = publicBookingUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `היי! מוזמנים לקבוע תור בקלות ב-${businessName || 'העסק שלי'} בלחיצה אחת:\n${publicBookingUrl}`
      )}`
    : '';

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
      {/* Apple 1-Tap Quick Actions Bar (Symmetric 2-Row Mobile Grid) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
        {supportsContactsPicker && (
          <button
            type="button"
            disabled={importingContacts}
            onClick={handleImportFromPhoneContacts}
            style={{
              width: '100%',
              padding: '0.78rem 0.9rem',
              borderRadius: '14px',
              border: 'none',
              background: '#2563eb',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: '0.86rem',
              cursor: importingContacts ? 'wait' : 'pointer',
              boxShadow: '0 4px 12px rgba(37, 99, 235, 0.22)',
            }}
          >
            {importingContacts ? 'מייבא אנשי קשר...' : '📱 ייבוא מאנשי הקשר בטלפון'}
          </button>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: waInviteUrl ? '1.35fr 1fr' : '1fr', gap: '0.45rem' }}>
          {waInviteUrl && (
            <a
              href={waInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                padding: '0.72rem 0.75rem',
                borderRadius: '13px',
                background: '#dcfce7',
                color: '#15803d',
                fontWeight: 800,
                fontSize: '0.82rem',
                textDecoration: 'none',
                textAlign: 'center',
                whiteSpace: 'nowrap',
              }}
            >
              💬 הזמן בוואטסאפ
            </a>
          )}

          <button
            type="button"
            onClick={() => setShowManualForm((v) => !v)}
            style={{
              padding: '0.72rem 0.75rem',
              borderRadius: '13px',
              border: '1px solid #cbd5e1',
              background: showManualForm ? '#0f172a' : '#ffffff',
              color: showManualForm ? '#ffffff' : '#0f172a',
              fontWeight: 800,
              fontSize: '0.82rem',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {showManualForm ? '✕ סגור' : '+ לקוח חדש'}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          style={{
            background: '#dcfce7',
            color: '#15803d',
            padding: '0.65rem 0.9rem',
            borderRadius: '12px',
            fontSize: '0.84rem',
            fontWeight: 700,
            textAlign: 'center',
          }}
        >
          {statusMessage}
        </div>
      )}

      {error && (
        <div
          style={{
            background: '#fef2f2',
            color: '#dc2626',
            padding: '0.65rem 0.9rem',
            borderRadius: '12px',
            fontSize: '0.83rem',
            fontWeight: 700,
          }}
        >
          {error}
        </div>
      )}

      {/* Search Bar */}
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="🔍 חפש לקוח לפי שם או טלפון..."
        style={{
          width: '100%',
          padding: '0.72rem 0.95rem',
          borderRadius: '14px',
          border: '1px solid #e2e8f0',
          background: '#ffffff',
          fontSize: '0.9rem',
          outline: 'none',
          boxSizing: 'border-box',
        }}
      />

      {/* Collapsible Manual Add Card */}
      {showManualForm && (
        <form
          onSubmit={handleAddClient}
          style={{
            background: '#ffffff',
            borderRadius: '18px',
            padding: '1rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a' }}>הוספת לקוח ידנית</div>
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
          <button
            type="submit"
            disabled={saving}
            style={{
              padding: '0.75rem',
              borderRadius: '12px',
              border: 'none',
              background: '#0f172a',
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
            padding: '1.8rem 1.2rem',
            textAlign: 'center',
            border: '1px dashed #cbd5e1',
            color: '#64748b',
          }}
        >
          <div style={{ fontSize: '2rem', marginBottom: '0.35rem' }}>👥</div>
          <div style={{ fontWeight: 700, color: '#334155', marginBottom: '0.2rem' }}>
            {search ? 'לא נמצאו לקוחות תואמים' : 'עדיין אין לקוחות ברשימה'}
          </div>
          <div style={{ fontSize: '0.82rem' }}>
            {supportsContactsPicker
              ? 'לחץ למעלה על "📱 ייבוא מאנשי הקשר בטלפון" לבחירה מהירה ללא הקלדה, או שתף את קישור העסק.'
              : 'שלח ללקוח קישור בוואטסאפ או הוסף לקוח ראשון למעלה.'}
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
                  padding: '0.85rem 0.95rem',
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                {/* Row 1: Full-Width Client Identity (never crushed by buttons!) */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', minWidth: 0 }}>
                  <div
                    style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '13px',
                      background: '#eff6ff',
                      color: '#1d4ed8',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 900,
                      fontSize: '1rem',
                      flexShrink: 0,
                    }}
                  >
                    {(client.name || '?').slice(0, 1)}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontWeight: 800,
                          fontSize: '0.96rem',
                          color: '#0f172a',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {client.name}
                      </span>
                      {client.customPrices && Object.keys(client.customPrices).length > 0 && (
                        <span
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            background: '#faf5ff',
                            color: '#7e22ce',
                            border: '1px solid #e9d5ff',
                            padding: '1px 6px',
                            borderRadius: '999px',
                          }}
                        >
                          💎 מחיר אישי
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '0.78rem',
                        color: '#64748b',
                        marginTop: '2px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span dir="ltr" style={{ fontWeight: 700, color: '#475569' }}>{client.phone}</span>
                      <span>•</span>
                      <span>{client.totalVisits || 0} ביקורים</span>
                      {client.lastVisitDate && (
                        <>
                          <span>•</span>
                          <span>{formatHebrewDate(client.lastVisitDate)}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Row 2: Clean Symmetric Apple Action Bar */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: waUrl ? '1.15fr 1fr 1fr' : '1fr 1fr',
                    gap: '0.4rem',
                    paddingTop: '0.45rem',
                    borderTop: '1px solid #f1f5f9',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setActiveRoomClient(client)}
                    style={{
                      padding: '0.5rem 0.55rem',
                      borderRadius: '11px',
                      border: 'none',
                      background: '#eff6ff',
                      color: '#1d4ed8',
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    🤝 חדר אישי
                  </button>
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        padding: '0.5rem 0.55rem',
                        borderRadius: '11px',
                        background: '#dcfce7',
                        color: '#15803d',
                        fontWeight: 800,
                        fontSize: '0.78rem',
                        textDecoration: 'none',
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      💬 וואטסאפ
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditing) {
                        setEditingClientId(null);
                      } else {
                        setEditingClientId(client.id);
                        setEditNotesValue(client.notes || '');
                        const cpMap: Record<string, string> = {};
                        if (client.customPrices) {
                          for (const [k, v] of Object.entries(client.customPrices)) {
                            cpMap[k] = String(v);
                          }
                        }
                        setEditCustomPrices(cpMap);
                      }
                    }}
                    style={{
                      padding: '0.5rem 0.55rem',
                      borderRadius: '11px',
                      border: '1px solid #e2e8f0',
                      background: isEditing ? '#0f172a' : '#f8fafc',
                      color: isEditing ? '#ffffff' : '#334155',
                      fontWeight: 700,
                      fontSize: '0.76rem',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isEditing ? 'סגור' : services.length > 0 ? 'עריכה ומחיר' : 'הערות'}
                  </button>
                </div>

                {!isEditing && client.notes && (
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: '#475569',
                      background: '#f8fafc',
                      padding: '0.48rem 0.68rem',
                      borderRadius: '10px',
                    }}
                  >
                    📝 {client.notes}
                  </div>
                )}

                {isEditing && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginTop: '0.15rem' }}>
                    {services.length > 0 && (
                      <div
                        style={{
                          background: '#faf5ff',
                          border: '1px solid #e9d5ff',
                          borderRadius: '12px',
                          padding: '0.65rem 0.75rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.4rem',
                        }}
                      >
                        <div style={{ fontWeight: 800, fontSize: '0.8rem', color: '#6b21a8' }}>
                          💎 מחיר אישי סמוי ללקוח (גובר על ברירת המחדל):
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#7e22ce' }}>
                          השאר ריק כדי להשתמש במחיר ברירת המחדל של השירות. אף לקוח אחר לא רואה מחיר זה.
                        </div>
                        {services
                          .filter((s) => s.active !== false)
                          .map((srv) => (
                            <div
                              key={srv.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.5rem',
                              }}
                            >
                              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>
                                {srv.name}{' '}
                                <span style={{ color: '#64748b', fontWeight: 600 }}>(ברירת מחדל: ₪{srv.price})</span>
                              </span>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                value={editCustomPrices[srv.id] ?? ''}
                                onChange={(e) =>
                                  setEditCustomPrices((prev) => ({ ...prev, [srv.id]: e.target.value }))
                                }
                                placeholder={`₪${srv.price}`}
                                style={{
                                  width: '92px',
                                  padding: '0.35rem 0.5rem',
                                  borderRadius: '9px',
                                  border: '1px solid #d8b4fe',
                                  background: '#ffffff',
                                  fontSize: '0.84rem',
                                  fontWeight: 800,
                                  textAlign: 'center',
                                }}
                              />
                            </div>
                          ))}
                      </div>
                    )}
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
                      onClick={() => handleSaveClientDetails(client.id)}
                      style={{
                        alignSelf: 'flex-start',
                        padding: '0.5rem 0.95rem',
                        borderRadius: '10px',
                        border: 'none',
                        background: '#0f172a',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                      }}
                    >
                      {saving ? 'שומר...' : '💾 שמור פרטים ומחיר אישי'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {activeRoomClient && (
        <ClientPrivateRoomModal
          spaceId={spaceId}
          businessName={businessName || 'העסק שלי'}
          clientName={activeRoomClient.name}
          clientPhone={activeRoomClient.phone}
          viewerRole="owner"
          ownerId={ownerId}
          actorName={businessName || 'בעל העסק'}
          otherPartyPhone={activeRoomClient.phone}
          onClose={() => setActiveRoomClient(null)}
        />
      )}
    </div>
  );
}
