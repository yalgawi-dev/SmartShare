'use client';

import React from 'react';
import {
  KIDS_DAILY_QUESTS,
  type KidsDailyQuestDef,
  type KidsDailyQuestsState,
} from '@/utils/kidsDailyQuestsEngine';
import { playVictoryFanfareSound } from '@/utils/kidsSoundEngine';

interface CalendarKidsDailyQuestsModalProps {
  questsState: KidsDailyQuestsState;
  onClaimQuest: (quest: KidsDailyQuestDef) => void;
  onClose: () => void;
}

export const CalendarKidsDailyQuestsModal: React.FC<CalendarKidsDailyQuestsModalProps> = ({
  questsState,
  onClaimQuest,
  onClose,
}) => {
  return (
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000090,
        background: 'rgba(2, 6, 23, 0.84)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.85rem',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Heebo", sans-serif',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '430px',
          borderRadius: '24px',
          background: 'linear-gradient(155deg, #0f172a, #1e1b4b)',
          border: '2px solid rgba(56, 189, 248, 0.5)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.72)',
          padding: '1rem',
          color: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#7dd3fc' }}>
              📋 משימות יומיות (מתאפס כל 24 שעות!)
            </div>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#cbd5e1' }}>
              השלם משימות בעולם ההרפתקאות ואסוף אלפי מטבעות ו-XP!
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(255,255,255,0.14)',
              color: '#ffffff',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          {KIDS_DAILY_QUESTS.map((q) => {
            const cur = Math.min(q.target, Number(questsState.progress[q.id] || 0));
            const pct = Math.round((cur / q.target) * 100);
            const claimed = questsState.claimedIds.includes(q.id);
            const ready = cur >= q.target && !claimed;

            return (
              <div
                key={q.id}
                style={{
                  borderRadius: '16px',
                  padding: '0.75rem',
                  background: ready
                    ? 'linear-gradient(135deg, rgba(250,204,21,0.22), rgba(245,158,11,0.18))'
                    : claimed
                      ? 'rgba(34, 197, 94, 0.14)'
                      : 'rgba(255, 255, 255, 0.06)',
                  border: ready
                    ? '2px solid #facc15'
                    : claimed
                      ? '1px solid rgba(74, 222, 128, 0.45)'
                      : '1px solid rgba(255, 255, 255, 0.14)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <span style={{ fontSize: '1.35rem' }}>{q.emoji}</span>
                    <div>
                      <div style={{ fontWeight: 900, fontSize: '0.88rem' }}>{q.title}</div>
                      <div style={{ fontSize: '0.7rem', color: '#fde047', fontWeight: 800 }}>
                        פרס: +{q.rewardXp} ⭐ • +{q.rewardCoins.toLocaleString('he-IL')} 🪙
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#bae6fd' }}>
                    {cur}/{q.target}
                  </span>
                </div>

                {/* Progress Bar */}
                <div
                  style={{
                    height: '8px',
                    borderRadius: '999px',
                    background: 'rgba(15, 23, 42, 0.6)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${pct}%`,
                      borderRadius: '999px',
                      background: claimed
                        ? '#4ade80'
                        : ready
                          ? 'linear-gradient(90deg, #facc15, #4ade80)'
                          : 'linear-gradient(90deg, #38bdf8, #818cf8)',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>

                {ready ? (
                  <button
                    type="button"
                    onClick={() => {
                      playVictoryFanfareSound();
                      onClaimQuest(q);
                    }}
                    style={{
                      width: '100%',
                      border: 'none',
                      borderRadius: '11px',
                      padding: '0.48rem',
                      background: '#facc15',
                      color: '#0f172a',
                      fontWeight: 900,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    🎁 אסוף פרס! (+{q.rewardXp} ⭐ + {q.rewardCoins.toLocaleString('he-IL')} 🪙)
                  </button>
                ) : claimed ? (
                  <div style={{ textAlign: 'center', fontSize: '0.72rem', fontWeight: 900, color: '#86efac' }}>
                    ✅ נאסף היום! כל הכבוד!
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
