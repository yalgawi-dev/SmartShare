'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { uploadBlobToStorage } from '@/lib/firebase';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { useVoiceDictation } from '@/hooks/useVoiceDictation';
import VoiceMicButton from '@/components/common/VoiceMicButton';
import type { ClientRoomAttachment, ClientRoomItem, ClientRoomItemType } from '@/types/booking';
import { buildWhatsAppUrl, formatHebrewDate, toLocalIsoDate } from '@/utils/bookingSlots';

export interface ClientPrivateRoomModalProps {
  spaceId: string;
  businessName: string;
  businessLogoUrl?: string;
  clientName: string;
  clientPhone: string;
  viewerRole: 'owner' | 'client';
  ownerId?: string;
  viewerPhone?: string;
  actorName: string;
  otherPartyPhone?: string;
  onClose: () => void;
}

type FilterTab = 'all' | 'task' | 'summary' | 'note' | 'file';

/**
 * Shared Single-Source-of-Truth 1-on-1 Private Client Room (Rule 2, 6, 8, 16, 21, 22).
 * Used identically by:
 * - Business Owner (inside `ClientCrmEngine` → `🤝 חדר אישי`)
 * - Client (inside `/my-bookings` → `🤝 החדר האישי שלי`)
 * Strictly isolated per (spaceId + clientPhone) with server-verified access control.
 */
export default function ClientPrivateRoomModal({
  spaceId,
  businessName,
  businessLogoUrl,
  clientName,
  clientPhone,
  viewerRole,
  ownerId,
  viewerPhone,
  actorName,
  otherPartyPhone,
  onClose,
}: ClientPrivateRoomModalProps) {
  const [items, setItems] = useState<ClientRoomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<ClientRoomItemType>(
    viewerRole === 'owner' ? 'task' : 'note'
  );
  // Independent draft per tab (`task` / `summary` / `note` / `file`) so switching tabs always opens a clean slate!
  const [draftsByType, setDraftsByType] = useState<
    Record<ClientRoomItemType, { title: string; body: string; dueDate: string; pinned: boolean }>
  >({
    task: { title: '', body: '', dueDate: '', pinned: false },
    summary: { title: `סיכום מפגש • ${formatHebrewDate(toLocalIsoDate(new Date()))}`, body: '', dueDate: '', pinned: false },
    note: { title: '', body: '', dueDate: '', pinned: false },
    file: { title: '', body: '', dueDate: '', pinned: false },
  });
  const activeDraft = draftsByType[composerType];
  const title = activeDraft.title;
  const body = activeDraft.body;
  const dueDate = activeDraft.dueDate;
  const pinned = activeDraft.pinned;

  const setTitle = (val: string | ((prev: string) => string)) =>
    setDraftsByType((prev) => ({
      ...prev,
      [composerType]: {
        ...prev[composerType],
        title: typeof val === 'function' ? val(prev[composerType].title) : val,
      },
    }));
  const setBody = (val: string | ((prev: string) => string)) =>
    setDraftsByType((prev) => ({
      ...prev,
      [composerType]: {
        ...prev[composerType],
        body: typeof val === 'function' ? val(prev[composerType].body) : val,
      },
    }));
  const setDueDate = (val: string) =>
    setDraftsByType((prev) => ({ ...prev, [composerType]: { ...prev[composerType], dueDate: val } }));
  const setPinned = (val: boolean) =>
    setDraftsByType((prev) => ({ ...prev, [composerType]: { ...prev[composerType], pinned: val } }));
  const [pendingAttachment, setPendingAttachment] = useState<ClientRoomAttachment | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const voice = useVoiceDictation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoCaptureRef = useRef<HTMLInputElement | null>(null);

  // Hardware Back (Android Galaxy & iOS swipe-back) closes the Full-Screen Private Room cleanly!
  useHardwareBack(true, onClose, 'client_private_room');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        spaceId,
        clientPhone,
        viewerRole,
        ...(ownerId ? { ownerId } : {}),
        ...(viewerPhone ? { viewerPhone } : {}),
      });
      const res = await fetch(`/api/booking/client-room?${qs.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'שגיאה בטעינת החדר האישי');
      setItems(Array.isArray(data?.items) ? data.items : []);
    } catch (err: any) {
      setError(err?.message || 'שגיאה בטעינת החדר');
    } finally {
      setLoading(false);
    }
  }, [spaceId, clientPhone, viewerRole, ownerId, viewerPhone]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  // Native Binary Blob Upload directly to Firebase Storage (Rule 21: Zero Base64!)
  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const maxBytes = isVideo ? 100 * 1024 * 1024 : 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      setError(isVideo ? 'הסרטון גדול מדי (מקסימום 100MB).' : 'הקובץ גדול מדי (מקסימום 25MB).');
      return;
    }

    setError(null);
    setUploadPercent(1);
    try {
      const safeName = file.name.replace(/[^\w.\-\u0590-\u05FF]/g, '_').slice(0, 80);
      const cleanPhone = clientPhone.replace(/\D/g, '').slice(-10) || 'client';
      const storagePath = `booking_client_rooms/${spaceId}/${cleanPhone}/${Date.now()}_${safeName}`;
      const downloadUrl = await uploadBlobToStorage(
        file,
        storagePath,
        (pct) => setUploadPercent(Math.max(1, pct)),
        file.name
      );
      setPendingAttachment({
        url: downloadUrl,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
      });
      setDraftsByType((prev) => ({
        ...prev,
        file: {
          ...prev.file,
          title: prev.file.title.trim() ? prev.file.title : file.name.replace(/\.[^/.]+$/, ''),
        },
      }));
      setComposerType('file');
      setComposerOpen(true);
    } catch (err: any) {
      console.error('[ClientPrivateRoomModal] upload error:', err);
      setError('שגיאה בהעלאת הקובץ לענן. נסה שוב.');
    } finally {
      setUploadPercent(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !body.trim() && !pendingAttachment) {
      setError('נא להזין כותרת, תוכן או לצרף קובץ.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/booking/client-room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          spaceId,
          clientPhone,
          viewerRole,
          ownerId,
          viewerPhone,
          authorName: actorName,
          type: pendingAttachment && !body.trim() && composerType !== 'task' ? 'file' : composerType,
          title: title.trim(),
          body: body.trim(),
          ...(dueDate ? { dueDate } : {}),
          pinned: viewerRole === 'owner' ? pinned : false,
          ...(pendingAttachment ? { attachment: pendingAttachment } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'שגיאה בשמירה');
      setItems((prev) => {
        const next = [data.item as ClientRoomItem, ...prev];
        return next.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.createdAt - a.createdAt);
      });
      setDraftsByType((prev) => ({
        ...prev,
        [composerType]: { title: '', body: '', dueDate: '', pinned: false },
      }));
      setPendingAttachment(null);
      setComposerOpen(false);
      showToast(
        viewerRole === 'owner'
          ? '✅ נשמר ונשלחה התראה ללקוח'
          : '✅ נשלח ונשמר בחדר האישי'
      );
    } catch (err: any) {
      setError(err?.message || 'שגיאה בשמירה');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleComplete = async (item: ClientRoomItem) => {
    const nextCompleted = !item.completed;
    setTogglingId(item.id);
    try {
      const res = await fetch('/api/booking/client-room', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: item.id,
          spaceId,
          clientPhone,
          viewerRole,
          ownerId,
          viewerPhone,
          actorName,
          completed: nextCompleted,
        }),
      });
      if (res.ok) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  completed: nextCompleted,
                  completedAt: nextCompleted ? Date.now() : undefined,
                  completedByName: nextCompleted ? actorName : undefined,
                }
              : it
          )
        );
        if (nextCompleted) {
          showToast('🎉 כל הכבוד! המשימה סומנה כבוצעה');
        }
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleTogglePin = async (item: ClientRoomItem) => {
    if (viewerRole !== 'owner') return;
    const nextPinned = !item.pinned;
    const res = await fetch('/api/booking/client-room', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: item.id,
        spaceId,
        clientPhone,
        viewerRole,
        ownerId,
        pinned: nextPinned,
      }),
    });
    if (res.ok) {
      setItems((prev) =>
        prev
          .map((it) => (it.id === item.id ? { ...it, pinned: nextPinned } : it))
          .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.createdAt - a.createdAt)
      );
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch('/api/booking/client-room', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        spaceId,
        clientPhone,
        viewerRole,
        ownerId,
        viewerPhone,
      }),
    });
    if (res.ok) {
      setItems((prev) => prev.filter((it) => it.id !== id));
      setConfirmDeleteId(null);
      showToast('🗑️ הפריט נמחק');
    }
  };

  const tasksStats = useMemo(() => {
    const tasks = items.filter((i) => i.type === 'task');
    const done = tasks.filter((i) => i.completed).length;
    return { total: tasks.length, done };
  }, [items]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'file') return items.filter((i) => i.type === 'file' || Boolean(i.attachment));
    return items.filter((i) => i.type === filter);
  }, [items, filter]);

  const waUrl = otherPartyPhone
    ? buildWhatsAppUrl(
        otherPartyPhone,
        viewerRole === 'owner'
          ? `היי ${clientName}, עדכנתי עבורך את החדר האישי ב-${businessName} 🙌`
          : `היי ${businessName}, יש לי שאלה לגבי החדר האישי שלי 🙏`
      )
    : '';

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '680px',
          height: '100dvh',
          background: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Apple Midnight Glass Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
            color: '#ffffff',
            padding: '0.95rem 1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '13px',
                  background: 'rgba(255,255,255,0.14)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.25rem',
                  fontWeight: 900,
                  flexShrink: 0,
                }}
              >
                {viewerRole === 'client' && businessLogoUrl ? (
                  <img src={businessLogoUrl} alt={businessName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  '🤝'
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 900,
                    fontSize: '0.98rem',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {viewerRole === 'owner' ? `חדר אישי • ${clientName}` : `החדר האישי שלי • ${businessName}`}
                </div>
                <div style={{ fontSize: '0.73rem', color: '#94a3b8', whiteSpace: 'nowrap' }}>
                  🔒 פרטי 1-על-1 • לשניכם בלבד
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    padding: '0.38rem 0.65rem',
                    borderRadius: '10px',
                    background: 'rgba(34, 197, 94, 0.22)',
                    color: '#bbf7d0',
                    fontWeight: 800,
                    fontSize: '0.75rem',
                    textDecoration: 'none',
                  }}
                >
                  💬 וואטסאפ
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="סגור חדר אישי"
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '11px',
                  border: '1px solid rgba(255,255,255,0.18)',
                  background: 'rgba(255,255,255,0.1)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.95rem',
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Task Progress Momentum Bar */}
          {tasksStats.total > 0 && (
            <div
              style={{
                background: 'rgba(255,255,255,0.08)',
                borderRadius: '12px',
                padding: '0.45rem 0.7rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.3rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', fontWeight: 700 }}>
                <span style={{ color: '#e2e8f0' }}>📋 התקדמות במשימות ותוכניות</span>
                <span style={{ color: '#4ade80' }}>
                  {tasksStats.done} / {tasksStats.total} הושלמו ({Math.round((tasksStats.done / tasksStats.total) * 100)}%)
                </span>
              </div>
              <div style={{ height: '6px', borderRadius: '999px', background: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${Math.round((tasksStats.done / tasksStats.total) * 100)}%`,
                    background: 'linear-gradient(90deg, #22c55e, #4ade80)',
                    borderRadius: '999px',
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Scrollable Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {/* Quick Action Row — Symmetric Single-Line Apple CTA Bar + Live Video Capture */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 0.9fr', gap: '0.4rem' }}>
            <button
              type="button"
              onClick={() => {
                setComposerType(viewerRole === 'owner' ? 'task' : 'note');
                setComposerOpen((v) => !v);
              }}
              style={{
                padding: '0.7rem 0.5rem',
                borderRadius: '13px',
                border: 'none',
                background: composerOpen ? '#0f172a' : '#2563eb',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '0.79rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                boxShadow: '0 4px 12px rgba(37, 99, 235, 0.2)',
              }}
            >
              {composerOpen ? '✕ סגור' : viewerRole === 'owner' ? '+ משימה / סיכום' : '+ עדכון'}
            </button>
            <button
              type="button"
              disabled={uploadPercent !== null}
              onClick={() => videoCaptureRef.current?.click()}
              style={{
                padding: '0.7rem 0.5rem',
                borderRadius: '13px',
                border: '1px solid #fecaca',
                background: '#fef2f2',
                color: '#b91c1c',
                fontWeight: 800,
                fontSize: '0.78rem',
                cursor: uploadPercent !== null ? 'wait' : 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              🎥 צלם סרטון
            </button>
            <button
              type="button"
              disabled={uploadPercent !== null}
              onClick={() => fileInputRef.current?.click()}
              style={{
                padding: '0.7rem 0.5rem',
                borderRadius: '13px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#0f172a',
                fontWeight: 800,
                fontSize: '0.78rem',
                cursor: uploadPercent !== null ? 'wait' : 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              📎 קובץ
            </button>
            <input
              ref={videoCaptureRef}
              type="file"
              accept="video/*"
              capture="environment"
              onChange={handleFileSelected}
              style={{ display: 'none' }}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt"
              onChange={handleFileSelected}
              style={{ display: 'none' }}
            />
          </div>

          {/* Real Cloud Upload Progress (Rule 21: bytesTransferred / totalBytes) */}
          {uploadPercent !== null && (
            <div
              style={{
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '14px',
                padding: '0.7rem 0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 800, color: '#1d4ed8' }}>
                <span>☁️ מעלה קובץ לענן המאובטח...</span>
                <span>{uploadPercent}%</span>
              </div>
              <div style={{ height: '7px', borderRadius: '999px', background: '#dbeafe', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${uploadPercent}%`,
                    background: '#2563eb',
                    borderRadius: '999px',
                    transition: 'width 0.15s linear',
                  }}
                />
              </div>
            </div>
          )}

          {toast && (
            <div
              style={{
                background: '#dcfce7',
                color: '#15803d',
                padding: '0.6rem 0.85rem',
                borderRadius: '12px',
                fontSize: '0.82rem',
                fontWeight: 800,
                textAlign: 'center',
              }}
            >
              {toast}
            </div>
          )}

          {error && (
            <div
              style={{
                background: '#fef2f2',
                color: '#dc2626',
                padding: '0.6rem 0.85rem',
                borderRadius: '12px',
                fontSize: '0.82rem',
                fontWeight: 700,
              }}
            >
              {error}
            </div>
          )}

          {/* Composer Card */}
          {composerOpen && (
            <form
              onSubmit={handleSubmit}
              style={{
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '16px',
                padding: '0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem',
                boxShadow: '0 6px 20px rgba(15, 23, 42, 0.06)',
              }}
            >
              {/* Type Selector — 4 Clean Independent Tabs */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '3px', background: '#f1f5f9', padding: '3px', borderRadius: '11px' }}>
                {[
                  { id: 'task' as const, label: '📋 משימה' },
                  { id: 'summary' as const, label: '📖 סיכום' },
                  { id: 'note' as const, label: '📝 הנחיה' },
                  { id: 'file' as const, label: '🎬 מדיה' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setComposerType(t.id)}
                    style={{
                      padding: '0.42rem 0.2rem',
                      borderRadius: '8px',
                      border: 'none',
                      background: composerType === t.id ? '#ffffff' : 'transparent',
                      color: composerType === t.id ? '#0f172a' : '#475569',
                      fontWeight: composerType === t.id ? 800 : 700,
                      fontSize: '0.74rem',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      boxShadow: composerType === t.id ? '0 1px 3px rgba(15,23,42,0.08)' : 'none',
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    composerType === 'task'
                      ? 'כותרת (למשל: אימון רגליים / שיעורי בית)...'
                      : composerType === 'summary'
                      ? 'כותרת סיכום המפגש / השיעור...'
                      : composerType === 'file'
                      ? 'שם הסרטון / תרגיל / קובץ...'
                      : 'נושא ההודעה או ההנחיה...'
                  }
                  style={{
                    width: '100%',
                    padding: voice.supported ? '0.65rem 0.8rem 0.65rem 2.7rem' : '0.65rem 0.8rem',
                    borderRadius: '11px',
                    border: voice.activeKey === 'room_title' ? '1.5px solid #ef4444' : '1px solid #cbd5e1',
                    fontSize: '0.86rem',
                    fontWeight: 700,
                    boxSizing: 'border-box',
                  }}
                />
                {voice.supported && (
                  <VoiceMicButton
                    isListening={voice.activeKey === 'room_title'}
                    onClick={() =>
                      voice.toggle('room_title', (txt) =>
                        setTitle((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
                      )
                    }
                    title="הכתב כותרת בקול"
                  />
                )}
              </div>

              <div style={{ position: 'relative' }}>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={3}
                  placeholder={
                    voice.activeKey === 'room_body'
                      ? '🎙️ מקשיב... דבר עכשיו בעברית'
                      : composerType === 'summary'
                      ? 'מה עשינו היום בשיעור / באימון, נקודות לשימור והמשך...'
                      : 'פירוט, הערות, סטים או משוב...'
                  }
                  style={{
                    width: '100%',
                    padding: voice.supported ? '0.65rem 0.8rem 0.65rem 2.8rem' : '0.65rem 0.8rem',
                    borderRadius: '11px',
                    border: voice.activeKey === 'room_body' ? '1.5px solid #ef4444' : '1px solid #cbd5e1',
                    fontSize: '0.84rem',
                    boxSizing: 'border-box',
                    resize: 'vertical',
                  }}
                />
                {voice.supported && (
                  <VoiceMicButton
                    isListening={voice.activeKey === 'room_body'}
                    onClick={() =>
                      voice.toggle('room_body', (txt) =>
                        setBody((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
                      )
                    }
                    title="הכתב פירוט בקול"
                    top="7px"
                  />
                )}
              </div>

              {composerType === 'file' && !pendingAttachment && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                  <button
                    type="button"
                    disabled={uploadPercent !== null}
                    onClick={() => videoCaptureRef.current?.click()}
                    style={{
                      padding: '0.78rem 0.5rem',
                      borderRadius: '12px',
                      border: '1.5px dashed #fca5a5',
                      background: '#fef2f2',
                      color: '#b91c1c',
                      fontWeight: 800,
                      fontSize: '0.8rem',
                      cursor: uploadPercent !== null ? 'wait' : 'pointer',
                    }}
                  >
                    🎥 צלם סרטון בלייב
                  </button>
                  <button
                    type="button"
                    disabled={uploadPercent !== null}
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      padding: '0.78rem 0.5rem',
                      borderRadius: '12px',
                      border: '1.5px dashed #93c5fd',
                      background: '#eff6ff',
                      color: '#1d4ed8',
                      fontWeight: 800,
                      fontSize: '0.8rem',
                      cursor: uploadPercent !== null ? 'wait' : 'pointer',
                    }}
                  >
                    📁 קובץ / PDF / גלריה
                  </button>
                </div>
              )}

              {pendingAttachment && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    borderRadius: '10px',
                    padding: '0.45rem 0.7rem',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: '#166534',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    📎 מצורף: {pendingAttachment.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingAttachment(null)}
                    style={{ border: 'none', background: 'transparent', color: '#dc2626', fontWeight: 900, cursor: 'pointer' }}
                  >
                    ✕
                  </button>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                  paddingTop: '0.15rem',
                }}
              >
                {composerType === 'task' && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', color: '#475569', fontWeight: 700 }}>
                    <span>תאריך יעד:</span>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      style={{
                        padding: '0.3rem 0.5rem',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        background: '#f8fafc',
                        fontSize: '0.76rem',
                        color: '#0f172a',
                      }}
                    />
                  </label>
                )}
                {viewerRole === 'owner' && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', color: '#334155', fontWeight: 700, cursor: 'pointer' }}>
                    <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
                    <span>📌 נעץ בראש החדר</span>
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={saving || uploadPercent !== null}
                style={{
                  width: '100%',
                  padding: '0.72rem 1rem',
                  borderRadius: '12px',
                  border: 'none',
                  background: '#2563eb',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.86rem',
                  cursor: saving ? 'wait' : 'pointer',
                  boxShadow: '0 4px 12px rgba(37, 99, 235, 0.22)',
                }}
              >
                {saving ? 'שומר...' : '💾 שמור בחדר האישי'}
              </button>
            </form>
          )}

          {/* Apple 5-Column Segmented Filter Bar (Zero Horizontal Overflow!) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, 1fr)',
              gap: '2px',
              background: '#e2e8f0',
              padding: '3px',
              borderRadius: '12px',
            }}
          >
            {[
              { id: 'all' as const, label: `הכל` },
              { id: 'task' as const, label: `משימות` },
              { id: 'summary' as const, label: `סיכומים` },
              { id: 'note' as const, label: `הנחיות` },
              { id: 'file' as const, label: `מדיה` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                style={{
                  padding: '0.42rem 0.15rem',
                  borderRadius: '9px',
                  border: 'none',
                  background: filter === f.id ? '#ffffff' : 'transparent',
                  color: filter === f.id ? '#0f172a' : '#475569',
                  fontWeight: filter === f.id ? 800 : 700,
                  fontSize: '0.72rem',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  boxShadow: filter === f.id ? '0 1px 3px rgba(15,23,42,0.08)' : 'none',
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Items Feed */}
          {loading ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b', fontSize: '0.86rem' }}>
              טוען את החדר האישי...
            </div>
          ) : filteredItems.length === 0 ? (
            <div
              style={{
                background: '#ffffff',
                borderRadius: '18px',
                padding: '2rem 1.2rem',
                textAlign: 'center',
                border: '1px dashed #cbd5e1',
                color: '#64748b',
              }}
            >
              <div style={{ fontSize: '2rem', marginBottom: '0.3rem' }}>🤝</div>
              <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: '0.25rem' }}>
                {items.length === 0 ? 'החדר האישי מוכן לעבודה' : 'אין פריטים בסינון זה'}
              </div>
              <div style={{ fontSize: '0.8rem', lineHeight: 1.45 }}>
                {viewerRole === 'owner'
                  ? `כאן תוכל לשתף עם ${clientName} תוכניות אימון, תפריטים, שיעורי בית, הערות וקבצים — באופן פרטי לגמרי.`
                  : `כאן יופיעו התוכניות, המשימות והקבצים האישיים ש-${businessName} משתף איתך. אפשר גם להשאיר עדכון או להעלות קובץ.`}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {filteredItems.map((item) => {
                const isImage = Boolean(item.attachment?.mimeType?.startsWith('image/'));
                const isVideo = Boolean(item.attachment?.mimeType?.startsWith('video/'));
                const canDelete = viewerRole === 'owner' || item.authorRole === 'client';
                const createdStr = new Date(item.createdAt).toLocaleDateString('he-IL', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <div
                    key={item.id}
                    style={{
                      background: item.completed ? '#f0fdf4' : '#ffffff',
                      border: item.pinned
                        ? '1.5px solid #93c5fd'
                        : item.completed
                        ? '1px solid #bbf7d0'
                        : '1px solid #e2e8f0',
                      borderRadius: '16px',
                      padding: '0.8rem 0.9rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem', minWidth: 0, flex: 1 }}>
                        {item.type === 'task' ? (
                          <button
                            type="button"
                            disabled={togglingId === item.id}
                            onClick={() => handleToggleComplete(item)}
                            title={item.completed ? 'בטל סימון ביצוע' : 'סמן כבוצע'}
                            style={{
                              width: '26px',
                              height: '26px',
                              borderRadius: '8px',
                              border: item.completed ? 'none' : '2px solid #94a3b8',
                              background: item.completed ? '#16a34a' : '#ffffff',
                              color: '#ffffff',
                              fontWeight: 900,
                              fontSize: '0.85rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              flexShrink: 0,
                              marginTop: '1px',
                            }}
                          >
                            {item.completed ? '✓' : ''}
                          </button>
                        ) : (
                          <span style={{ fontSize: '1.1rem', flexShrink: 0 }}>
                            {item.type === 'summary' ? '📖' : item.type === 'file' ? (isVideo ? '🎥' : '📎') : '📝'}
                          </span>
                        )}

                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                            {item.pinned && (
                              <span
                                style={{
                                  fontSize: '0.67rem',
                                  fontWeight: 800,
                                  background: '#eff6ff',
                                  color: '#1d4ed8',
                                  padding: '1px 6px',
                                  borderRadius: '999px',
                                }}
                              >
                                📌 נעוץ
                              </span>
                            )}
                            <span
                              style={{
                                fontWeight: 800,
                                fontSize: '0.9rem',
                                color: item.completed ? '#166534' : '#0f172a',
                                textDecoration: item.completed ? 'line-through' : 'none',
                                wordBreak: 'break-word',
                              }}
                            >
                              {item.title}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                            {item.authorRole === 'owner' ? '🏢' : '👤'} {item.authorName} • {createdStr}
                            {item.dueDate ? ` • יעד: ${formatHebrewDate(item.dueDate)}` : ''}
                          </div>
                        </div>
                      </div>

                      {/* Owner Pin & Delete Controls */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
                        {viewerRole === 'owner' && (
                          <button
                            type="button"
                            onClick={() => handleTogglePin(item)}
                            title={item.pinned ? 'בטל נעיצה' : 'נעץ למעלה'}
                            style={{
                              border: 'none',
                              background: item.pinned ? '#dbeafe' : '#f1f5f9',
                              borderRadius: '8px',
                              padding: '0.28rem 0.42rem',
                              fontSize: '0.74rem',
                              cursor: 'pointer',
                            }}
                          >
                            📌
                          </button>
                        )}
                        {canDelete && confirmDeleteId !== item.id && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            title="מחק"
                            style={{
                              border: 'none',
                              background: '#fef2f2',
                              color: '#dc2626',
                              borderRadius: '8px',
                              padding: '0.28rem 0.45rem',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            🗑️
                          </button>
                        )}
                      </div>
                    </div>

                    {item.body && (
                      <div
                        style={{
                          fontSize: '0.84rem',
                          color: '#334155',
                          lineHeight: 1.5,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                          paddingRight: item.type === 'task' ? '2rem' : '0',
                        }}
                      >
                        {item.body}
                      </div>
                    )}

                    {/* Attachment Preview (Inline Video Player / Image / PDF) */}
                    {item.attachment && (
                      <div style={{ marginTop: '0.15rem' }}>
                        {isVideo ? (
                          <video
                            src={item.attachment.url}
                            controls
                            playsInline
                            preload="metadata"
                            style={{
                              width: '100%',
                              maxHeight: '280px',
                              borderRadius: '13px',
                              background: '#0f172a',
                              border: '1px solid #e2e8f0',
                            }}
                          />
                        ) : isImage ? (
                          <a href={item.attachment.url} target="_blank" rel="noopener noreferrer" style={{ display: 'block' }}>
                            <img
                              src={item.attachment.url}
                              alt={item.attachment.name}
                              style={{
                                width: '100%',
                                maxHeight: '220px',
                                objectFit: 'cover',
                                borderRadius: '12px',
                                border: '1px solid #e2e8f0',
                              }}
                            />
                          </a>
                        ) : (
                          <a
                            href={item.attachment.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.45rem',
                              padding: '0.5rem 0.8rem',
                              borderRadius: '11px',
                              background: '#eff6ff',
                              border: '1px solid #bfdbfe',
                              color: '#1d4ed8',
                              fontWeight: 800,
                              fontSize: '0.8rem',
                              textDecoration: 'none',
                            }}
                          >
                            <span>📄</span>
                            <span>{item.attachment.name}</span>
                            <span style={{ fontSize: '0.72rem', opacity: 0.75 }}>↗ פתח</span>
                          </a>
                        )}
                      </div>
                    )}

                    {item.completed && item.completedByName && (
                      <div style={{ fontSize: '0.72rem', color: '#15803d', fontWeight: 700 }}>
                        ✅ סומן כבוצע ע״י {item.completedByName}
                      </div>
                    )}

                    {/* Inline 2-Tap Delete Confirmation (Zero `window.confirm` — Rule 22!) */}
                    {confirmDeleteId === item.id && (
                      <div
                        style={{
                          background: '#fef2f2',
                          border: '1px solid #fecaca',
                          borderRadius: '10px',
                          padding: '0.5rem 0.65rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                        }}
                      >
                        <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#991b1b' }}>למחוק פריט זה?</span>
                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            style={{
                              padding: '0.32rem 0.65rem',
                              borderRadius: '8px',
                              border: 'none',
                              background: '#dc2626',
                              color: '#ffffff',
                              fontWeight: 800,
                              fontSize: '0.75rem',
                              cursor: 'pointer',
                            }}
                          >
                            כן, מחק
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            style={{
                              padding: '0.32rem 0.65rem',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              color: '#334155',
                              fontWeight: 700,
                              fontSize: '0.75rem',
                              cursor: 'pointer',
                            }}
                          >
                            ביטול
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
