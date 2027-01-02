'use client';

import React, { useState } from 'react';
import type { StandaloneCalendarLayer } from '@/services/calendarLayerService';

export type KidsGameId =
  | 'pet_base_3d'
  | 'adventure_world'
  | 'arena_duel'
  | 'weekly_boss'
  | 'class_tournaments';

export interface KidsGameCatalogEntry {
  id: KidsGameId;
  title: string;
  subtitle: string;
  emoji: string;
  gradient: string;
  badge?: string;
  comingSoon?: boolean;
}

export const KIDS_GAME_CATALOG: KidsGameCatalogEntry[] = [
  {
    id: 'pet_base_3d',
    title: 'הבייס שלי והחיות 3D',
    subtitle: 'גידול חיות, ביצים מסתוריות, מוטציות וטרייד עם חברים',
    emoji: '🏛️',
    gradient: 'linear-gradient(135deg, #0ea5e9, #2563eb)',
    badge: '3D חי בענן',
  },
  {
    id: 'adventure_world',
    title: 'עולם ההרפתקאות 3D',
    subtitle: 'צניחה לשטח, חילוץ חיות, שאלות לימודיות ובוסים',
    emoji: '⚔️',
    gradient: 'linear-gradient(135deg, #7c3aed, #db2777)',
    badge: 'פופולרי',
  },
  {
    id: 'arena_duel',
    title: 'דו־קרב אונליין 1v1',
    subtitle: 'תחרות ידע מהירה בזמן אמת מול חברים מהכיתה',
    emoji: '🏆',
    gradient: 'linear-gradient(135deg, #f59e0b, #ea580c)',
    badge: 'אונליין',
  },
  {
    id: 'weekly_boss',
    title: 'אתגר הבוס השבועי',
    subtitle: 'חזרה חכמה על מילים חלשות ומבחני השבוע',
    emoji: '🐉',
    gradient: 'linear-gradient(135deg, #10b981, #047857)',
  },
  {
    id: 'class_tournaments',
    title: 'טורניר כיתות ובתי ספר',
    subtitle: 'תחרויות שכבה ה׳ מול שכבה ה׳ ובתי ספר ארציים',
    emoji: '🏟️',
    gradient: 'linear-gradient(135deg, #334155, #0f172a)',
    badge: 'בקרוב',
    comingSoon: true,
  },
];

interface ParentHubGameGalleryTabProps {
  ownedKidsLayers: StandaloneCalendarLayer[];
  onToggleBlockGame: (layerId: string, nextBlockedIds: string[]) => Promise<void>;
  onPreviewGame: (layer: StandaloneCalendarLayer) => void;
  onAddChild?: () => void;
}

export const ParentHubGameGalleryTab: React.FC<ParentHubGameGalleryTabProps> = ({
  ownedKidsLayers,
  onToggleBlockGame,
  onPreviewGame,
  onAddChild,
}) => {
  const [selectedLayerId, setSelectedLayerId] = useState<string>(ownedKidsLayers[0]?.id || '');
  const [savingGameId, setSavingGameId] = useState<string | null>(null);
  const activeLayer = ownedKidsLayers.find((l) => l.id === selectedLayerId) || ownedKidsLayers[0] || null;
  const blockedIds = Array.isArray(activeLayer?.kidsBlockedGameIds)
    ? activeLayer.kidsBlockedGameIds
    : [];

  const handleToggle = async (gameId: KidsGameId) => {
    if (!activeLayer) return;
    setSavingGameId(gameId);
    try {
      const exists = blockedIds.includes(gameId);
      const next = exists ? blockedIds.filter((id) => id !== gameId) : [...blockedIds, gameId];
      await onToggleBlockGame(activeLayer.id, next);
    } finally {
      setSavingGameId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {/* Clean Child Selector for Multi-Kid Families */}
      {ownedKidsLayers.length > 1 && activeLayer && (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '0.7rem 0.85rem',
            boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
          }}
        >
          <div style={{ fontSize: '0.74rem', fontWeight: 900, color: '#475569' }}>
            שליטת הורה במשחקים עבור:
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
            {ownedKidsLayers.map((l) => {
              const sel = l.id === activeLayer.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setSelectedLayerId(l.id)}
                  style={{
                    border: sel ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                    background: sel ? '#eef2ff' : '#f8fafc',
                    color: sel ? '#3730a3' : '#334155',
                    borderRadius: '999px',
                    padding: '0.28rem 0.68rem',
                    fontSize: '0.74rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  {l.icon || '🎓'} {l.title}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Refined Roblox × Apple Game Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
        {KIDS_GAME_CATALOG.map((game) => {
          const isBlocked = blockedIds.includes(game.id);
          const isBusy = savingGameId === game.id;
          return (
            <div
              key={game.id}
              style={{
                background: '#ffffff',
                borderRadius: '18px',
                overflow: 'hidden',
                boxShadow: '0 3px 12px rgba(15,23,42,0.06)',
                border: isBlocked ? '1.5px solid #fecaca' : '1px solid #e2e8f0',
                opacity: game.comingSoon ? 0.82 : 1,
              }}
            >
              <div
                style={{
                  background: game.gradient,
                  padding: '0.85rem 0.95rem',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.6rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '14px',
                      background: 'rgba(255,255,255,0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.45rem',
                      flexShrink: 0,
                    }}
                  >
                    {game.emoji}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.92rem', fontWeight: 900 }}>{game.title}</span>
                      {game.badge && (
                        <span
                          style={{
                            fontSize: '0.62rem',
                            fontWeight: 900,
                            background: 'rgba(15,23,42,0.35)',
                            padding: '0.1rem 0.45rem',
                            borderRadius: '999px',
                          }}
                        >
                          {game.badge}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.73rem', opacity: 0.92, fontWeight: 600, marginTop: '0.12rem' }}>
                      {game.subtitle}
                    </div>
                  </div>
                </div>
              </div>

              {/* Clean Action Footer: Preview Game + Parent Lock Toggle */}
              <div
                style={{
                  padding: '0.6rem 0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  background: isBlocked ? '#fef2f2' : '#ffffff',
                }}
              >
                {game.comingSoon ? (
                  <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#64748b' }}>
                    🏟️ התשתית מוכנה בענן — ייפתח בקרוב לכיתות ובתי ספר!
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeLayer) onPreviewGame(activeLayer);
                        else onAddChild?.();
                      }}
                      style={{
                        border: 'none',
                        borderRadius: '11px',
                        padding: '0.45rem 0.85rem',
                        background: '#0f172a',
                        color: '#ffffff',
                        fontSize: '0.76rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      {activeLayer ? '▶️ כנס להתנסות / לובי' : '+ הוסף ילד כדי לשחק'}
                    </button>

                    {activeLayer && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggle(game.id)}
                        style={{
                          border: isBlocked ? '1.5px solid #ef4444' : '1.5px solid #22c55e',
                          borderRadius: '999px',
                          padding: '0.38rem 0.75rem',
                          background: isBlocked ? '#fee2e2' : '#dcfce7',
                          color: isBlocked ? '#b91c1c' : '#15803d',
                          fontSize: '0.73rem',
                          fontWeight: 900,
                          cursor: isBusy ? 'wait' : 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isBusy ? '⏳...' : isBlocked ? '🔒 חסום לילד' : '🔓 פתוח לילד'}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
