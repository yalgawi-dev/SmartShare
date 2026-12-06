'use client';

import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarChild } from '@/types/calendar';
import { resolveChildAvatar } from '@/utils/calendarCustodyEngine';
import { uploadBlobToStorage } from '@/lib/firebase';

/** DRY helper: Compresses an image File to a lightweight WebP Native Binary Blob (Zero Base64 — Rule 21). */
export async function compressAvatarFileToWebPBlob(file: File, maxDim = 512, quality = 0.82): Promise<Blob> {
  return new Promise((resolve) => {
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let w = img.width || maxDim;
        let h = img.height || maxDim;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob(
            (blob) => {
              URL.revokeObjectURL(objUrl);
              resolve(blob || file);
            },
            'image/webp',
            quality
          );
          return;
        }
      } catch {}
      URL.revokeObjectURL(objUrl);
      resolve(file);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(file);
    };
    img.src = objUrl;
  });
}

const CHILD_COLORS = ['#ec4899', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4'];
const CHILD_EMOJIS = ['👧', '👦', '👶', '🧒', '⭐', '🦋'];
const ISRAELI_HMOS = ['מכבי', 'כללית', 'מאוחדת', 'לאומית'];

function getAgeSmartMeta(years: number | null) {
  if (years === null) {
    return {
      eduLabel: '🏫 מסגרת חינוכית',
      eduPlaceholder: 'שם הגן / בית הספר',
      teacherLabel: '👩‍🏫 מורה / גננת',
      clothPlaceholder: 'למשל: 10 / S',
      shoePlaceholder: 'למשל: 35',
    };
  }
  if (years <= 2) {
    return {
      eduLabel: '🍼 מעון / משפחתון',
      eduPlaceholder: 'שם המעון / המשפחתון',
      teacherLabel: '👩‍🍼 מטפלת',
      clothPlaceholder: 'למשל: 18-24M / 2',
      shoePlaceholder: 'למשל: 22',
    };
  }
  if (years <= 5) {
    return {
      eduLabel: '🧸 גן ילדים',
      eduPlaceholder: 'שם הגן',
      teacherLabel: '👩‍🏫 גננת',
      clothPlaceholder: 'למשל: 4-6',
      shoePlaceholder: 'למשל: 27',
    };
  }
  if (years <= 11) {
    return {
      eduLabel: '🏫 בית ספר יסודי',
      eduPlaceholder: 'שם בית הספר + כיתה',
      teacherLabel: '👩‍🏫 מחנך/ת',
      clothPlaceholder: 'למשל: 8-12',
      shoePlaceholder: 'למשל: 34',
    };
  }
  if (years <= 14) {
    return {
      eduLabel: '🏫 חטיבת ביניים',
      eduPlaceholder: 'שם החטיבה + כיתה',
      teacherLabel: '👩‍🏫 מחנך/ת',
      clothPlaceholder: 'למשל: S / 16',
      shoePlaceholder: 'למשל: 39',
    };
  }
  return {
    eduLabel: '🎓 תיכון',
    eduPlaceholder: 'שם התיכון + כיתה',
    teacherLabel: '👩‍🏫 מחנך/ת',
    clothPlaceholder: 'למשל: M / L',
    shoePlaceholder: 'למשל: 42',
  };
}

function computeAgeDetails(birthDate?: string): { label: string | null; years: number | null; stage: 'toddler' | 'elementary' | 'teen' | null } {
  if (!birthDate) return { label: null, years: null, stage: null };
  const dt = new Date(birthDate);
  if (isNaN(dt.getTime())) return { label: null, years: null, stage: null };
  const now = new Date();
  let years = now.getFullYear() - dt.getFullYear();
  const m = now.getMonth() - dt.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dt.getDate())) years--;
  if (years < 0) return { label: null, years: null, stage: null };
  const stage: 'toddler' | 'elementary' | 'teen' = years <= 5 ? 'toddler' : years <= 11 ? 'elementary' : 'teen';
  if (years === 0) {
    const months = Math.max(0, (now.getFullYear() - dt.getFullYear()) * 12 + (now.getMonth() - dt.getMonth()));
    return { label: `בן/בת ${months} חודשים • 👶 גיל הרך`, years: 0, stage };
  }
  const stageLabel = stage === 'toddler' ? '👶 גיל הרך' : stage === 'elementary' ? '🧒 יסודי' : '🧑 מתבגר/ת';
  return { label: `גיל ${years} • ${stageLabel}`, years, stage };
}

interface ChildProfileModalProps {
  spaceId: string;
  currentUserId?: string;
  child: CalendarChild | null; // null => creating a new child
  onClose: () => void;
  onSave: (child: CalendarChild) => Promise<void>;
  onDelete?: (childId: string) => Promise<void>;
  onOpenChildVaultFolder: (child: CalendarChild) => void;
}

/**
 * Flagship Child Profile Card Modal (View + Edit) with Native Blob WebP photo upload (Zero Base64),
 * per-parent private child photos (`avatarByUser`), ID number, 1-tap call/WhatsApp, medical/school details,
 * and 1-tap auto-linked Vault folder.
 */
export const ChildProfileModal: React.FC<ChildProfileModalProps> = ({
  spaceId,
  currentUserId,
  child,
  onClose,
  onSave,
  onDelete,
  onOpenChildVaultFolder,
}) => {
  const isNew = !child;
  const [editing, setEditing] = useState<boolean>(isNew);
  const [name, setName] = useState(child?.name || '');
  const [birthDate, setBirthDate] = useState(child?.birthDate || '');
  const [idNumber, setIdNumber] = useState(child?.idNumber || '');
  const [phone, setPhone] = useState(child?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(resolveChildAvatar(child, currentUserId) || '');
  const [avatarChangedByMe, setAvatarChangedByMe] = useState(false);
  const [color, setColor] = useState(child?.color || CHILD_COLORS[0]);
  const [emoji, setEmoji] = useState(child?.emoji || '👧');
  const [hmo, setHmo] = useState(child?.hmo || '');
  const [doctorName, setDoctorName] = useState(child?.doctorName || '');
  const [doctorPhone, setDoctorPhone] = useState(child?.doctorPhone || '');
  const [allergies, setAllergies] = useState(child?.allergies || '');
  const [schoolName, setSchoolName] = useState(child?.schoolName || '');
  const [teacherContact, setTeacherContact] = useState(child?.teacherContact || '');
  const [teacherPhone, setTeacherPhone] = useState(child?.teacherPhone || '');
  const [clothingSize, setClothingSize] = useState(child?.clothingSize || '');
  const [shoeSize, setShoeSize] = useState(child?.shoeSize || '');
  const [notes, setNotes] = useState(child?.notes || '');

  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setUploadPct(5);
    try {
      // Compress to lightweight WebP Native Binary Blob (~25KB, Zero Base64 — Rule 21!)
      const webpBlob = await compressAvatarFileToWebPBlob(file, 512, 0.82);
      const isWebP = webpBlob.type === 'image/webp';
      const ext = isWebP ? 'webp' : (file.name.split('.').pop() || 'jpg').toLowerCase();
      const storagePath = `spaces/${spaceId}/children_avatars/${child?.id || Date.now()}_${currentUserId || 'u'}_${Date.now()}.${ext}`;
      const url = await uploadBlobToStorage(
        webpBlob,
        storagePath,
        (pct) => setUploadPct(Math.max(5, Math.round(pct))),
        `avatar.${ext}`
      );
      setAvatarUrl(url);
      setAvatarChangedByMe(true);
    } catch (err) {
      console.error('Child avatar upload failed:', err);
      setErrorMsg('שגיאה בהעלאת התמונה. נסה שוב.');
    } finally {
      setUploadPct(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('נא להזין את שם הילד/ה.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    try {
      // Per-parent private avatar: each parent sees their own chosen photo without overwriting the other parent!
      const nextAvatarByUser: Record<string, string> = { ...(child?.avatarByUser || {}) };
      if (currentUserId && avatarUrl && (avatarChangedByMe || isNew)) {
        nextAvatarByUser[currentUserId] = avatarUrl;
      }
      const fallbackSharedAvatar = child?.avatarUrl || avatarUrl || undefined;

      const payload: CalendarChild = {
        id: child?.id || `child_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        color,
        emoji,
        ...(birthDate ? { birthDate } : {}),
        ...(idNumber.trim() ? { idNumber: idNumber.trim() } : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(fallbackSharedAvatar ? { avatarUrl: fallbackSharedAvatar } : {}),
        ...(Object.keys(nextAvatarByUser).length > 0 ? { avatarByUser: nextAvatarByUser } : {}),
        ...(hmo.trim() ? { hmo: hmo.trim() } : {}),
        ...(doctorName.trim() ? { doctorName: doctorName.trim() } : {}),
        ...(doctorPhone.trim() ? { doctorPhone: doctorPhone.trim() } : {}),
        ...(allergies.trim() ? { allergies: allergies.trim() } : {}),
        ...(schoolName.trim() ? { schoolName: schoolName.trim() } : {}),
        ...(teacherContact.trim() ? { teacherContact: teacherContact.trim() } : {}),
        ...(teacherPhone.trim() ? { teacherPhone: teacherPhone.trim() } : {}),
        ...(clothingSize.trim() ? { clothingSize: clothingSize.trim() } : {}),
        ...(shoeSize.trim() ? { shoeSize: shoeSize.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(child?.vaultFolderId ? { vaultFolderId: child.vaultFolderId } : {}),
        notifyEnabled: child?.notifyEnabled ?? false,
      };
      await onSave(payload);
      onClose();
    } catch (err) {
      console.error('Save child profile failed:', err);
      setErrorMsg('שגיאה בשמירת הכרטיס. נסה שוב.');
    } finally {
      setSaving(false);
    }
  };

  const ageDetails = computeAgeDetails(birthDate);
  const ageLabel = ageDetails.label;
  const isToddler = ageDetails.stage === 'toddler';
  const ageSmart = getAgeSmartMeta(ageDetails.years);
  const cleanPhoneDigits = phone.replace(/\D/g, '');
  const waPhone = cleanPhoneDigits.startsWith('0')
    ? `972${cleanPhoneDigits.slice(1)}`
    : cleanPhoneDigits;

  const content = (
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999999,
        background: 'rgba(15, 23, 42, 0.62)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '480px',
          maxHeight: '90dvh',
          background: '#ffffff',
          borderRadius: '24px',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 64px rgba(15, 23, 42, 0.35)',
        }}
      >
        {/* Header with Avatar */}
        <div
          style={{
            background: `linear-gradient(135deg, ${color}22 0%, ${color}08 100%)`,
            borderBottom: '1px solid #e2e8f0',
            padding: '1rem 1.15rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => editing && fileInputRef.current?.click()}
                title={editing ? 'העלה תמונה של הילד/ה' : undefined}
                style={{
                  width: '58px',
                  height: '58px',
                  borderRadius: '50%',
                  border: `2.5px solid ${color}`,
                  background: '#ffffff',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.8rem',
                  cursor: editing ? 'pointer' : 'default',
                  padding: 0,
                }}
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <span>{emoji}</span>
                )}
              </button>
              {editing && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    position: 'absolute',
                    bottom: '-2px',
                    left: '-2px',
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    border: '2px solid #fff',
                    background: '#4f46e5',
                    color: '#fff',
                    fontSize: '0.7rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                  title="העלה תמונה"
                >
                  📷
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                style={{ display: 'none' }}
              />
            </div>

            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 900, color: '#0f172a' }}>
                {isNew ? 'הוספת כרטיס ילד/ה' : name || 'כרטיס ילד/ה'}
              </h3>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                {ageLabel ? `${ageLabel}` : 'פרטים חשובים ומסמכים במקום אחד'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
            {!isNew && !editing && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                style={{
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#334155',
                  borderRadius: '10px',
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ✏️ ערוך
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(15,23,42,0.08)',
                color: '#334155',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Upload progress bar */}
        {uploadPct !== null && (
          <div style={{ padding: '0.45rem 1.15rem', background: '#eff6ff', borderBottom: '1px solid #bfdbfe', fontSize: '0.76rem', color: '#1d4ed8', fontWeight: 800 }}>
            ☁️ מעלה תמונה לענן... {uploadPct}%
            <div style={{ height: '4px', background: '#dbeafe', borderRadius: '999px', marginTop: '4px', overflow: 'hidden' }}>
              <div style={{ width: `${uploadPct}%`, height: '100%', background: '#2563eb', transition: 'width 0.15s ease' }} />
            </div>
          </div>
        )}

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {!editing && child ? (
            <>
              {/* Quick Actions Bar (Vault Folder + Call + WhatsApp) */}
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    onOpenChildVaultFolder(child);
                    onClose();
                  }}
                  style={{
                    flex: 1,
                    minWidth: '170px',
                    padding: '0.68rem 0.85rem',
                    borderRadius: '12px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #4f46e5, #6366f1)',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <span>📁</span>
                  <span>תיקיית המסמכים של {child.name}</span>
                </button>
                {cleanPhoneDigits.length >= 7 && (
                  <>
                    <a
                      href={`tel:${cleanPhoneDigits}`}
                      style={{
                        padding: '0.68rem 0.85rem',
                        borderRadius: '12px',
                        border: '1px solid #cbd5e1',
                        background: '#f8fafc',
                        color: '#0f172a',
                        fontWeight: 800,
                        fontSize: '0.82rem',
                        textDecoration: 'none',
                      }}
                    >
                      📞 חייג
                    </a>
                    <a
                      href={`https://wa.me/${waPhone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        padding: '0.68rem 0.85rem',
                        borderRadius: '12px',
                        border: '1px solid #86efac',
                        background: '#f0fdf4',
                        color: '#15803d',
                        fontWeight: 800,
                        fontSize: '0.82rem',
                        textDecoration: 'none',
                      }}
                    >
                      💬 וואטסאפ
                    </a>
                  </>
                )}
              </div>

              {/* Info Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.65rem' }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>🪪 תעודת זהות</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '3px', gap: '0.3rem' }}>
                    <span style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a' }}>{idNumber || 'לא הוזן'}</span>
                    {idNumber && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(idNumber).catch(() => {});
                          setCopiedId(true);
                          setTimeout(() => setCopiedId(false), 1800);
                        }}
                        style={{ border: 'none', background: '#e0e7ff', color: '#3730a3', borderRadius: '6px', padding: '2px 6px', fontSize: '0.68rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        {copiedId ? '✓ הועתק' : 'העתק'}
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.65rem' }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>🎂 תאריך לידה</div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', marginTop: '3px' }}>
                    {birthDate ? new Date(birthDate).toLocaleDateString('he-IL') : 'לא הוזן'}
                  </div>
                </div>

                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.65rem' }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>🏥 קופת חולים / רופא</div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', marginTop: '3px' }}>
                    {[hmo, doctorName].filter(Boolean).join(' • ') || 'לא הוזן'}
                  </div>
                  {doctorPhone && (
                    <a href={`tel:${doctorPhone.replace(/\D/g, '')}`} style={{ display: 'inline-block', marginTop: '4px', fontSize: '0.74rem', fontWeight: 800, color: '#2563eb', textDecoration: 'none' }}>
                      📞 {doctorPhone}
                    </a>
                  )}
                </div>

                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.65rem' }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>{ageSmart.eduLabel}</div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', marginTop: '3px' }}>
                    {[schoolName, teacherContact].filter(Boolean).join(' • ') || 'לא הוזן'}
                  </div>
                  {teacherPhone && (
                    <a href={`tel:${teacherPhone.replace(/\D/g, '')}`} style={{ display: 'inline-block', marginTop: '4px', fontSize: '0.74rem', fontWeight: 800, color: '#2563eb', textDecoration: 'none' }}>
                      📞 {teacherPhone}
                    </a>
                  )}
                </div>
              </div>

              {allergies && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '12px', padding: '0.7rem' }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: 900, color: '#b91c1c' }}>⚠️ אלרגיות / רגישויות / תרופות</div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#7f1d1d', marginTop: '3px' }}>{allergies}</div>
                </div>
              )}

              {(clothingSize || shoeSize) && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.65rem', display: 'flex', gap: '1rem', fontSize: '0.82rem', fontWeight: 700, color: '#334155' }}>
                  {clothingSize && <span>👕 בגדים: {clothingSize}</span>}
                  {shoeSize && <span>👟 נעליים: {shoeSize}</span>}
                </div>
              )}

              {notes && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.65rem', fontSize: '0.82rem', color: '#334155', lineHeight: 1.5 }}>
                  <strong>📝 הערות:</strong> {notes}
                </div>
              )}

              <div style={{ fontSize: '0.72rem', color: '#64748b', background: '#f1f5f9', padding: '0.5rem 0.7rem', borderRadius: '10px' }}>
                🔒 מידע זה מוגן ברמת שרת ונגיש אך ורק להורים החברים במרחב.
              </div>
            </>
          ) : (
            <form id="child-profile-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                <div>
                  <label style={labelStyle}>שם הילד/ה *</label>
                  <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="לדוגמה: נועה" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>🎂 תאריך לידה</label>
                  <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} style={inputStyle} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: isToddler ? '1fr' : '1fr 1fr', gap: '0.6rem' }}>
                <div>
                  <label style={labelStyle}>🪪 תעודת זהות</label>
                  <input type="text" inputMode="numeric" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} placeholder="9 ספרות" style={inputStyle} />
                </div>
                {!isToddler && (
                  <div>
                    <label style={labelStyle}>📱 טלפון הילד/ה</label>
                    <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="050-0000000" style={inputStyle} />
                  </div>
                )}
              </div>

              {/* Smart 1-Tap Israeli HMO Picker */}
              <div>
                <label style={labelStyle}>🏥 קופת חולים</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.35rem' }}>
                  {ISRAELI_HMOS.map((item) => {
                    const active = hmo === item;
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setHmo(active ? '' : item)}
                        style={{
                          padding: '0.48rem 0.2rem',
                          borderRadius: '10px',
                          border: active ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                          background: active ? '#eef2ff' : '#f8fafc',
                          color: active ? '#3730a3' : '#334155',
                          fontSize: '0.8rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Separate Doctor Name + Doctor Phone */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                <div>
                  <label style={labelStyle}>🩺 שם רופא/ת ילדים</label>
                  <input type="text" value={doctorName} onChange={(e) => setDoctorName(e.target.value)} placeholder="ד״ר כהן" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>📞 טלפון מרפאה / רופא</label>
                  <input type="tel" value={doctorPhone} onChange={(e) => setDoctorPhone(e.target.value)} placeholder="03-0000000" style={inputStyle} />
                </div>
              </div>

              <div>
                <label style={labelStyle}>⚠️ אלרגיות / רגישויות / תרופות קבועות</label>
                <input type="text" value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="למשל: רגישות לבוטנים, משאף..." style={inputStyle} />
              </div>

              {/* Age-Adaptive Education + Separate Teacher Name & Phone */}
              <div>
                <label style={labelStyle}>{ageSmart.eduLabel}</label>
                <input type="text" value={schoolName} onChange={(e) => setSchoolName(e.target.value)} placeholder={ageSmart.eduPlaceholder} style={inputStyle} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                <div>
                  <label style={labelStyle}>{ageSmart.teacherLabel}</label>
                  <input type="text" value={teacherContact} onChange={(e) => setTeacherContact(e.target.value)} placeholder="שם מלא" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>📞 טלפון {ageSmart.teacherLabel.replace(/^[^\s]+\s/, '')}</label>
                  <input type="tel" value={teacherPhone} onChange={(e) => setTeacherPhone(e.target.value)} placeholder="050-0000000" style={inputStyle} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                <div>
                  <label style={labelStyle}>👕 מידת בגדים</label>
                  <input type="text" value={clothingSize} onChange={(e) => setClothingSize(e.target.value)} placeholder={ageSmart.clothPlaceholder} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>👟 מידת נעליים</label>
                  <input type="text" value={shoeSize} onChange={(e) => setShoeSize(e.target.value)} placeholder={ageSmart.shoePlaceholder} style={inputStyle} />
                </div>
              </div>

              {/* Color & Emoji */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  {CHILD_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      style={{
                        width: '24px',
                        height: '24px',
                        borderRadius: '50%',
                        background: c,
                        border: color === c ? '2.5px solid #0f172a' : '2px solid #ffffff',
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '0.3rem' }}>
                  {CHILD_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setEmoji(em)}
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '8px',
                        background: emoji === em ? '#e0e7ff' : '#f1f5f9',
                        border: emoji === em ? '1.5px solid #4f46e5' : '1px solid transparent',
                        cursor: 'pointer',
                        fontSize: '0.95rem',
                      }}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={labelStyle}>📝 הערות נוספות</label>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="כל פרט שחשוב ששני ההורים יידעו..." style={{ ...inputStyle, resize: 'vertical' }} />
              </div>

              {errorMsg && (
                <div style={{ color: '#dc2626', fontSize: '0.8rem', fontWeight: 700 }}>{errorMsg}</div>
              )}

              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
                <button
                  type="submit"
                  disabled={saving || uploadPct !== null}
                  style={{
                    flex: 1,
                    padding: '0.78rem',
                    borderRadius: '12px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #4f46e5, #4338ca)',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.92rem',
                    cursor: saving ? 'wait' : 'pointer',
                  }}
                >
                  {saving ? 'שומר...' : isNew ? '➕ הוסף ילד/ה וצור תיקיית מסמכים' : '💾 שמור שינויים'}
                </button>
                {!isNew && (
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    style={{ padding: '0.78rem 1rem', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 700, cursor: 'pointer' }}
                  >
                    ביטול
                  </button>
                )}
              </div>

              {/* 2-step safe delete (zero window.confirm — Rule 22) */}
              {!isNew && onDelete && child && (
                <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: '0.65rem', marginTop: '0.25rem' }}>
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      style={{ border: 'none', background: 'transparent', color: '#dc2626', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      🗑️ הסר כרטיס ילד/ה
                    </button>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#fef2f2', padding: '0.55rem 0.75rem', borderRadius: '10px', border: '1px solid #fecaca' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#991b1b' }}>להסיר את {child.name}?</span>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDelete(child.id);
                            onClose();
                          }}
                          style={{ border: 'none', background: '#dc2626', color: '#fff', borderRadius: '8px', padding: '0.3rem 0.65rem', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer' }}
                        >
                          אשר הסרה
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          style={{ border: '1px solid #cbd5e1', background: '#fff', color: '#334155', borderRadius: '8px', padding: '0.3rem 0.6rem', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          ביטול
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(content, document.body);
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.74rem',
  fontWeight: 800,
  color: '#475569',
  marginBottom: '0.25rem',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.55rem 0.7rem',
  borderRadius: '10px',
  border: '1px solid #cbd5e1',
  fontSize: '0.86rem',
  color: '#0f172a',
  background: '#f8fafc',
  boxSizing: 'border-box',
};
