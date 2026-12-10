'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { getFeatureById } from '@/app/data/features';
import { getSpaceUsageMetrics } from '@/utils/spaceSorting';

interface SpaceQuickMenuSheetProps {
  space: any;
  canDelete: boolean;
  isPinned?: boolean;
  onTogglePin?: () => void;
  onRename: (newTitle: string) => void;
  onTriggerCameraLogo: () => void;
  onTriggerGalleryLogo: () => void;
  onDelete: () => void;
  onLeave: () => void;
  onClose: () => void;
}

/**
 * Clean 1-tap `⋮` Action & Info Sheet for Home Screen Space Cards (Rule 13 Modular UI).
 * Prevents accidental deletes while keeping the Home Screen cards sleek and 1-tap direct entry!
 */
export const SpaceQuickMenuSheet: React.FC<SpaceQuickMenuSheetProps> = ({
  space,
  canDelete,
  isPinned = false,
  onTogglePin,
  onRename,
  onTriggerCameraLogo,
  onTriggerGalleryLogo,
  onDelete,
  onLeave,
  onClose,
}) => {
  const [isRenaming, setIsRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState(space?.title || '');

  useEffect(() => {
    setTitleDraft(space?.title || '');
    setIsRenaming(false);
  }, [space?.id, space?.title]);

  if (!space || typeof document === 'undefined') return null;

  const metrics = getSpaceUsageMetrics(space.id);
  const createdDate = space.createdAt
    ? new Date(space.createdAt).toLocaleDateString('he-IL', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'לא ידוע';
  const activePartnersCount = (space.members || []).filter(
    (m: any) => m && m.userId !== space.creatorId && m.isActive !== false && m.status !== 'removed'
  ).length;

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = titleDraft.trim();
    if (cleaned && cleaned !== space.title) {
      onRename(cleaned);
    }
    setIsRenaming(false);
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999990,
        background: 'rgba(15, 23, 42, 0.5)',
        backdropFilter: 'blur(2px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: '0.6rem',
      }}
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '430px',
          maxHeight: '84dvh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: '22px',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.72rem',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.34)',
        }}
      >
        {/* Header Summary Card */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.7rem',
            paddingBottom: '0.65rem',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0, flex: 1 }}>
            <div
              style={{
                width: '46px',
                height: '46px',
                borderRadius: '14px',
                background: space.logoUrl ? 'transparent' : '#f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.6rem',
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              {space.logoUrl ? (
                <img src={space.logoUrl} alt={space.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                space.icon
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '1rem', fontWeight: 900, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {space.title}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#4f46e5', fontWeight: 700, marginTop: '2px' }}>
                כניסות: <strong>{metrics.visits}</strong> • נוצר: {createdDate}
              </div>
              <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600, marginTop: '1px' }}>
                {space.features?.length || 0} פיצ׳רים • {activePartnersCount} שותפים פעילים
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: '#f1f5f9',
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              cursor: 'pointer',
              fontWeight: 900,
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>

        {/* Active Features Pills */}
        {Array.isArray(space.features) && space.features.length > 0 && (
          <div style={{ display: 'flex', gap: '0.32rem', flexWrap: 'wrap' }}>
            {space.features.map((fId: string) => {
              const feat = getFeatureById(fId);
              return feat ? (
                <span
                  key={fId}
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    background: '#f1f5f9',
                    color: '#334155',
                    padding: '3px 8px',
                    borderRadius: '999px',
                  }}
                >
                  {feat.name}
                </span>
              ) : null;
            })}
          </div>
        )}

        {/* Inline Rename Form */}
        {isRenaming && (
          <form onSubmit={handleRenameSubmit} style={{ display: 'flex', gap: '0.4rem' }}>
            <input
              type="text"
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              style={{
                flex: 1,
                padding: '0.52rem 0.7rem',
                borderRadius: '10px',
                border: '1.5px solid #4f46e5',
                fontSize: '0.88rem',
                fontWeight: 700,
              }}
            />
            <button
              type="submit"
              style={{
                border: 'none',
                background: '#4f46e5',
                color: '#ffffff',
                borderRadius: '10px',
                padding: '0 0.85rem',
                fontWeight: 800,
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              שמור
            </button>
          </form>
        )}

        {/* Quick Actions List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
          {onTogglePin && (
            <button
              type="button"
              onClick={() => {
                onTogglePin();
                onClose();
              }}
              style={{
                padding: '0.66rem 0.8rem',
                borderRadius: '12px',
                border: isPinned ? '1.5px solid #2563eb' : '1px solid #bfdbfe',
                background: isPinned ? '#eff6ff' : 'linear-gradient(135deg, #eff6ff, #eef2ff)',
                color: '#1d4ed8',
                fontWeight: 800,
                fontSize: '0.84rem',
                textAlign: 'right',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
              }}
            >
              <span>📌</span>
              <span>{isPinned ? 'הסר נעיצה מראש הרשימה' : 'נעץ לראש הרשימה (תמיד ראשון)'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsRenaming((v) => !v)}
            style={{
              padding: '0.64rem 0.8rem',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
              color: '#0f172a',
              fontWeight: 800,
              fontSize: '0.84rem',
              textAlign: 'right',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.55rem',
            }}
          >
            <span>✏️</span>
            <span>שינוי שם מרחב</span>
          </button>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.38rem' }}>
            <button
              type="button"
              onClick={() => {
                onClose();
                onTriggerGalleryLogo();
              }}
              style={{
                padding: '0.62rem 0.6rem',
                borderRadius: '12px',
                border: '1px solid #e2e8f0',
                background: '#f8fafc',
                color: '#0f172a',
                fontWeight: 800,
                fontSize: '0.8rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
              }}
            >
              <span>🖼️</span>
              <span>החלף תמונה</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onTriggerCameraLogo();
              }}
              style={{
                padding: '0.62rem 0.6rem',
                borderRadius: '12px',
                border: '1px solid #e2e8f0',
                background: '#f8fafc',
                color: '#0f172a',
                fontWeight: 800,
                fontSize: '0.8rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
              }}
            >
              <span>📷</span>
              <span>צלם לוגו</span>
            </button>
          </div>

          <Link
            href={`/space/${space.id}/settings`}
            onClick={onClose}
            style={{
              padding: '0.64rem 0.8rem',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
              color: '#0f172a',
              fontWeight: 800,
              fontSize: '0.84rem',
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              gap: '0.55rem',
            }}
          >
            <span>⚙️</span>
            <span>הגדרות וניהול מרחב</span>
          </Link>

          {/* Safe Separated Danger Action at Bottom */}
          <div style={{ borderTop: '1px solid #f1f5f9', marginTop: '0.25rem', paddingTop: '0.45rem' }}>
            {canDelete ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDelete();
                }}
                style={{
                  width: '100%',
                  padding: '0.66rem 0.8rem',
                  borderRadius: '12px',
                  border: '1px solid #fecaca',
                  background: '#fef2f2',
                  color: '#dc2626',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.45rem',
                }}
              >
                <span>🗑️</span>
                <span>מחק מרחב</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLeave();
                }}
                style={{
                  width: '100%',
                  padding: '0.66rem 0.8rem',
                  borderRadius: '12px',
                  border: '1px solid #fecaca',
                  background: '#fef2f2',
                  color: '#dc2626',
                  fontWeight: 900,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.45rem',
                }}
              >
                <span>🚪</span>
                <span>עזוב והתנתק מהמרחב</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
