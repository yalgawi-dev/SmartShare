'use client';

import React, { useMemo, useRef, useState } from 'react';
import { CalendarPersonProfile, ParentRole, SmartCalendarConfig } from '@/types/calendar';
import { resolveChildAvatar } from '@/utils/calendarCustodyEngine';
import { compressAvatarFileToWebPBlob } from '@/components/widgets/CoParenting/ChildProfileModal';
import { uploadBlobToStorage } from '@/lib/firebase';

export interface SelectedPersonValue {
  kind: 'general' | 'child' | 'parent' | 'person';
  id?: string;
  name?: string;
  avatarUrl?: string;
}

interface CalendarPersonPickerProps {
  config: SmartCalendarConfig;
  currentUserId: string;
  currentUserAvatarUrl?: string;
  userPeople: CalendarPersonProfile[];
  value: SelectedPersonValue;
  onChange: (next: SelectedPersonValue) => void;
  onCreatePerson?: (person: CalendarPersonProfile) => Promise<void>;
}

/**
 * Universal Cross-Calendar Person / Avatar Selector ("👤 למי שייך האירוע?"):
 * - Works in ALL calendars (Personal, Kids Layers, Work Spaces, AND Co-Parenting!)
 * - Automatically surfaces existing children (e.g. הילי, איתי) & private saved People (`users/{uid}/calendarPeople`)
 *   with ZERO re-typing and ZERO re-uploading!
 * - Lets the user add a new person with a WebP photo (Zero Base64) in 1 tap.
 */
export const CalendarPersonPicker: React.FC<CalendarPersonPickerProps> = ({
  config,
  currentUserId,
  currentUserAvatarUrl,
  userPeople,
  value,
  onChange,
  onCreatePerson,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAvatarUrl, setNewAvatarUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingPerson, setSavingPerson] = useState(false);

  // Merge current calendar children + user's private saved People (deduplicated by childId or exact name!)
  const mergedPeople = useMemo(() => {
    const items: Array<{
      key: string;
      kind: 'child' | 'person';
      id: string;
      name: string;
      avatarUrl?: string;
      emoji?: string;
    }> = [];
    const seenChildIds = new Set<string>();
    const seenNames = new Set<string>();

    (config.children || []).forEach((ch) => {
      seenChildIds.add(ch.id);
      seenNames.add(ch.name.trim().toLowerCase());
      items.push({
        key: `child_${ch.id}`,
        kind: 'child',
        id: ch.id,
        name: ch.name,
        avatarUrl: resolveChildAvatar(ch, currentUserId),
        emoji: ch.emoji || '🧒',
      });
    });

    (userPeople || []).forEach((p) => {
      if (p.sourceChildId && seenChildIds.has(p.sourceChildId)) return;
      if (seenNames.has(p.name.trim().toLowerCase())) return;
      seenNames.add(p.name.trim().toLowerCase());
      items.push({
        key: `person_${p.id}`,
        kind: 'person',
        id: p.id,
        name: p.name,
        avatarUrl: p.avatarUrl,
        emoji: p.emoji || '👤',
      });
    });

    return items;
  }, [config.children, userPeople, currentUserId]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentUserId) return;
    setUploadingPhoto(true);
    try {
      const webpBlob = await compressAvatarFileToWebPBlob(file);
      const path = `users/${currentUserId}/calendar_people/person_${Date.now()}.webp`;
      const url = await uploadBlobToStorage(webpBlob, path);
      setNewAvatarUrl(url);
    } catch (err) {
      console.error('[CalendarPersonPicker] WebP avatar upload failed:', err);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveNewPerson = async () => {
    const trimmed = newName.trim();
    if (!trimmed || !onCreatePerson) return;
    setSavingPerson(true);
    try {
      const created: CalendarPersonProfile = {
        id: `person_${Date.now()}`,
        name: trimmed,
        avatarUrl: newAvatarUrl || undefined,
        emoji: '👤',
        color: '#0284c7',
        createdAt: new Date().toISOString(),
      };
      await onCreatePerson(created);
      onChange({
        kind: 'person',
        id: created.id,
        name: created.name,
        avatarUrl: created.avatarUrl,
      });
      setNewName('');
      setNewAvatarUrl('');
      setShowAddForm(false);
    } finally {
      setSavingPerson(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
      <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b' }}>
        👤 למי שייך האירוע?
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
        {/* General / No specific person */}
        <button
          type="button"
          onClick={() => onChange({ kind: 'general' })}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            padding: '0.26rem 0.58rem',
            borderRadius: '999px',
            border: value.kind === 'general' ? '2px solid #4f46e5' : '1px solid #cbd5e1',
            background: value.kind === 'general' ? '#eef2ff' : '#ffffff',
            color: value.kind === 'general' ? '#3730a3' : '#475569',
            fontSize: '0.73rem',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          <span>📌</span>
          <span>כללי</span>
        </button>

        {/* Children + Saved Cross-Calendar People */}
        {mergedPeople.map((person) => {
          const active = value.kind === person.kind && value.id === person.id;
          return (
            <button
              key={person.key}
              type="button"
              onClick={() =>
                onChange({
                  kind: person.kind,
                  id: person.id,
                  name: person.name,
                  avatarUrl: person.avatarUrl,
                })
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.32rem',
                padding: '0.2rem 0.55rem 0.2rem 0.28rem',
                borderRadius: '999px',
                border: active ? '2px solid #0284c7' : '1px solid #cbd5e1',
                background: active ? '#e0f2fe' : '#ffffff',
                color: active ? '#0369a1' : '#334155',
                fontSize: '0.73rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {person.avatarUrl ? (
                <img
                  src={person.avatarUrl}
                  alt={person.name}
                  style={{ width: '22px', height: '22px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                />
              ) : (
                <span
                  style={{
                    width: '22px',
                    height: '22px',
                    borderRadius: '50%',
                    background: '#bae6fd',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.72rem',
                  }}
                >
                  {person.emoji || '👤'}
                </span>
              )}
              <span>{person.name}</span>
            </button>
          );
        })}

        {/* Parent A & Parent B (in Parenting mode) */}
        {config.mode === 'parenting' &&
          (['parent_a', 'parent_b'] as ParentRole[]).map((role) => {
            const pr = config.parents[role];
            const active = value.kind === 'parent' && value.id === role;
            const pAvatar =
              pr.avatarUrl ||
              (pr.userId && pr.userId === currentUserId ? currentUserAvatarUrl : undefined) ||
              (role === 'parent_a' && !pr.userId ? currentUserAvatarUrl : undefined);
            const shortName = (pr.name || (role === 'parent_a' ? 'הורה א׳' : 'הורה ב׳')).split(' ')[0];
            return (
              <button
                key={role}
                type="button"
                onClick={() =>
                  onChange({
                    kind: 'parent',
                    id: role,
                    name: shortName,
                    avatarUrl: pAvatar,
                  })
                }
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.32rem',
                  padding: '0.2rem 0.55rem 0.2rem 0.28rem',
                  borderRadius: '999px',
                  border: active ? `2px solid ${pr.color}` : '1px solid #cbd5e1',
                  background: active ? `${pr.color}1c` : '#ffffff',
                  color: active ? pr.color : '#334155',
                  fontSize: '0.73rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {pAvatar ? (
                  <img
                    src={pAvatar}
                    alt={shortName}
                    style={{ width: '22px', height: '22px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                  />
                ) : (
                  <span
                    style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      background: `${pr.color}22`,
                      color: pr.color,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.7rem',
                      fontWeight: 900,
                    }}
                  >
                    {shortName.charAt(0)}
                  </span>
                )}
                <span>{shortName}</span>
              </button>
            );
          })}

        {/* 1-Tap Add Custom Person (Saved Privately for This User Only!) */}
        {onCreatePerson && (
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.22rem',
              padding: '0.24rem 0.55rem',
              borderRadius: '999px',
              border: '1.5px dashed #6366f1',
              background: '#eef2ff',
              color: '#4338ca',
              fontSize: '0.72rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            <span>+</span>
            <span>הוסף אדם</span>
          </button>
        )}
      </div>

      {/* Inline Add New Person Mini-Drawer (Private to This User!) */}
      {showAddForm && onCreatePerson && (
        <div
          style={{
            marginTop: '0.2rem',
            background: '#eef2ff',
            border: '1px solid #c7d2fe',
            borderRadius: '11px',
            padding: '0.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            flexWrap: 'wrap',
          }}
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoUpload}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            disabled={uploadingPhoto}
            onClick={() => fileRef.current?.click()}
            title="העלה תמונה (WebP)"
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              border: '1.5px solid #6366f1',
              background: '#ffffff',
              overflow: 'hidden',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
              padding: 0,
            }}
          >
            {uploadingPhoto ? (
              <span style={{ fontSize: '0.68rem', fontWeight: 900 }}>...</span>
            ) : newAvatarUrl ? (
              <img src={newAvatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <span style={{ fontSize: '1rem' }}>📷</span>
            )}
          </button>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="שם האדם (נשמר אצלך בלבד לכל היומנים)"
            style={{
              flex: 1,
              minWidth: '130px',
              padding: '0.38rem 0.55rem',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              fontSize: '0.78rem',
              fontWeight: 700,
            }}
          />
          <button
            type="button"
            disabled={!newName.trim() || savingPerson || uploadingPhoto}
            onClick={handleSaveNewPerson}
            style={{
              border: 'none',
              borderRadius: '8px',
              padding: '0.38rem 0.65rem',
              background: !newName.trim() ? '#94a3b8' : '#4f46e5',
              color: '#ffffff',
              fontSize: '0.74rem',
              fontWeight: 800,
              cursor: !newName.trim() ? 'not-allowed' : 'pointer',
            }}
          >
            {savingPerson ? '...' : 'שמור'}
          </button>
        </div>
      )}
    </div>
  );
};
