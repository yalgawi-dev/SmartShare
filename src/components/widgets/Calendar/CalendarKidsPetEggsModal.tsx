'use client';

import React, { useState } from 'react';
import { ADVENTURE_RARITY_META } from '@/utils/kidsAdventureEngine';
import {
  KIDS_COMPANION_PETS,
  KIDS_PET_EGGS,
  rollPetFromEgg,
  type KidsCompanionPetDef,
  type KidsPetEggDef,
} from '@/utils/kidsPetEggsEngine';
import {
  playDragonFireMatchSound,
  playUiTapSound,
  playVictoryFanfareSound,
} from '@/utils/kidsSoundEngine';

interface CalendarKidsPetEggsModalProps {
  coins: number;
  ownedPetIds: string[];
  equippedPetId: string | null;
  onHatchComplete: (params: {
    nextCoins: number;
    nextOwnedPetIds: string[];
    nextEquippedPetId: string;
    petName: string;
  }) => void;
  onEquipPet: (petId: string | null) => void;
  onClose: () => void;
}

export const CalendarKidsPetEggsModal: React.FC<CalendarKidsPetEggsModalProps> = ({
  coins,
  ownedPetIds,
  equippedPetId,
  onHatchComplete,
  onEquipPet,
  onClose,
}) => {
  const [tab, setTab] = useState<'eggs' | 'pets'>('eggs');
  const [hatchingEgg, setHatchingEgg] = useState<KidsPetEggDef | null>(null);
  const [revealResult, setRevealResult] = useState<{
    pet: KidsCompanionPetDef;
    isDuplicate: boolean;
    duplicateRefundCoins: number;
  } | null>(null);

  const handleHatch = (egg: KidsPetEggDef) => {
    if (hatchingEgg || coins < egg.costCoins) return;
    playUiTapSound();
    setRevealResult(null);
    setHatchingEgg(egg);

    window.setTimeout(() => {
      const rolled = rollPetFromEgg(egg, ownedPetIds);
      const nextCoins = Math.max(0, coins - egg.costCoins + rolled.duplicateRefundCoins);
      const nextOwned = ownedPetIds.includes(rolled.pet.id)
        ? ownedPetIds
        : [...ownedPetIds, rolled.pet.id];
      const nextEquipped = rolled.pet.id;

      if (rolled.pet.rarity === 'secret' || rolled.pet.rarity === 'mythic' || rolled.pet.rarity === 'legendary') {
        playVictoryFanfareSound();
      } else {
        playDragonFireMatchSound(3);
      }

      setHatchingEgg(null);
      setRevealResult(rolled);
      onHatchComplete({
        nextCoins,
        nextOwnedPetIds: nextOwned,
        nextEquippedPetId: nextEquipped,
        petName: rolled.pet.name,
      });
    }, 1150);
  };

  return (
    <div
      dir="rtl"
      onClick={() => {
        if (!hatchingEgg) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000090,
        background: 'rgba(2, 6, 23, 0.86)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.85rem',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Heebo", sans-serif',
      }}
    >
      <style>{`
        @keyframes eggWobble {
          0%, 100% { transform: rotate(0deg) scale(1); }
          20% { transform: rotate(-14deg) scale(1.12); }
          40% { transform: rotate(14deg) scale(1.16); }
          60% { transform: rotate(-18deg) scale(1.22); }
          80% { transform: rotate(18deg) scale(1.28); }
        }
      `}</style>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '460px',
          maxHeight: '88dvh',
          overflowY: 'auto',
          borderRadius: '26px',
          background: 'linear-gradient(155deg, #0f172a, #1e1b4b)',
          border: '2px solid rgba(250, 204, 21, 0.48)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.72)',
          padding: '1rem',
          color: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <div>
            <div style={{ fontSize: '1.08rem', fontWeight: 900, color: '#fef08a' }}>
              🥚 מכונת ביצי חיות המחמד
            </div>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#cbd5e1' }}>
              היתרה שלך: 🪙 {coins.toLocaleString('he-IL')} • חיות שפתחת: {ownedPetIds.length}/{KIDS_COMPANION_PETS.length}
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(hatchingEgg)}
            onClick={onClose}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(255,255,255,0.14)',
              color: '#ffffff',
              fontWeight: 900,
              cursor: hatchingEgg ? 'wait' : 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* Tabs */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
          {[
            { id: 'eggs' as const, label: '🥚 בקיעת ביצים' },
            { id: 'pets' as const, label: `🐾 החיות שלי (${ownedPetIds.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                playUiTapSound();
                setTab(t.id);
              }}
              style={{
                borderRadius: '12px',
                padding: '0.5rem',
                border: tab === t.id ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.14)',
                background: tab === t.id ? 'rgba(250,204,21,0.22)' : 'rgba(255,255,255,0.06)',
                color: '#ffffff',
                fontSize: '0.82rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Live Hatching Animation */}
        {hatchingEgg && (
          <div
            style={{
              borderRadius: '20px',
              padding: '1.6rem 1rem',
              background: hatchingEgg.gradient,
              border: `2px solid ${hatchingEgg.borderColor}`,
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.6rem',
            }}
          >
            <div style={{ fontSize: '4.2rem', animation: 'eggWobble 0.55s ease-in-out infinite' }}>
              {hatchingEgg.emoji}
            </div>
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#fef08a' }}>
              ✨ הביצה בוקעת... מי ייצא?! ✨
            </div>
          </div>
        )}

        {/* Reveal Celebration Banner */}
        {!hatchingEgg && revealResult && (() => {
          const rMeta = ADVENTURE_RARITY_META[revealResult.pet.rarity];
          return (
            <div
              style={{
                borderRadius: '20px',
                padding: '1rem',
                background: rMeta.bg,
                border: `2px solid ${rMeta.border}`,
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.35rem',
                boxShadow: `0 0 28px ${revealResult.pet.auraColor}55`,
              }}
            >
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 900,
                  padding: '2px 10px',
                  borderRadius: '999px',
                  border: `1px solid ${rMeta.border}`,
                  color: rMeta.color,
                  background: 'rgba(15,23,42,0.55)',
                }}
              >
                {revealResult.isDuplicate ? '✨ כפילות — החזר 25% מטבעות!' : '🎉 חיה חדשה בקעה!'} • {rMeta.label}
              </span>
              <div style={{ fontSize: '3.2rem', lineHeight: 1.1 }}>{revealResult.pet.emoji}</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 900 }}>{revealResult.pet.name}</div>
              <div style={{ fontSize: '0.76rem', color: '#e2e8f0', fontWeight: 700 }}>
                ⚡ מהירות +{Math.round(revealResult.pet.speedBonus * 100)}% • 🪙 מטבעות +{Math.round(revealResult.pet.coinBonus * 100)}%
                {revealResult.pet.autoAttackDamage > 0 ? ` • 💥 ירי אוטומטי ${revealResult.pet.autoAttackDamage}` : ''}
              </div>
              {revealResult.isDuplicate && (
                <div style={{ fontSize: '0.74rem', fontWeight: 900, color: '#fde047' }}>
                  קיבלת החזר של +{revealResult.duplicateRefundCoins.toLocaleString('he-IL')} 🪙!
                </div>
              )}
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#86efac' }}>
                ✅ צוידה אוטומטית ומלווה אותך עכשיו בעולם ההרפתקאות!
              </div>
            </div>
          );
        })()}

        {/* Tab 1: Egg Hatchery */}
        {tab === 'eggs' && !hatchingEgg && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {KIDS_PET_EGGS.map((egg) => {
              const canAfford = coins >= egg.costCoins;
              const rMeta = ADVENTURE_RARITY_META[egg.rarity];
              return (
                <div
                  key={egg.id}
                  style={{
                    borderRadius: '18px',
                    padding: '0.8rem',
                    background: egg.gradient,
                    border: `2px solid ${egg.borderColor}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                      <span style={{ fontSize: '2.1rem' }}>{egg.emoji}</span>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 900, fontSize: '0.94rem' }}>{egg.name}</span>
                          <span
                            style={{
                              fontSize: '0.6rem',
                              fontWeight: 900,
                              padding: '1px 6px',
                              borderRadius: '999px',
                              background: 'rgba(15,23,42,0.55)',
                              border: `1px solid ${rMeta.border}`,
                              color: rMeta.color,
                            }}
                          >
                            {rMeta.label}
                          </span>
                        </div>
                        {/* Published transparent drop rates (App Store / Google Play compliant) */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem', marginTop: '0.25rem' }}>
                          {egg.odds.map((o) => {
                            const om = ADVENTURE_RARITY_META[o.rarity];
                            return (
                              <span
                                key={o.rarity}
                                style={{
                                  fontSize: '0.62rem',
                                  fontWeight: 800,
                                  padding: '1px 6px',
                                  borderRadius: '999px',
                                  background: 'rgba(2, 6, 23, 0.5)',
                                  color: om.color,
                                }}
                              >
                                {om.label} {o.percent}%
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => handleHatch(egg)}
                    style={{
                      width: '100%',
                      border: 'none',
                      borderRadius: '12px',
                      padding: '0.58rem',
                      background: canAfford ? '#facc15' : 'rgba(15, 23, 42, 0.52)',
                      color: canAfford ? '#0f172a' : '#94a3b8',
                      fontSize: '0.84rem',
                      fontWeight: 900,
                      cursor: canAfford ? 'pointer' : 'not-allowed',
                    }}
                  >
                    {canAfford
                      ? `🥚 בקע ביצה ב-🪙 ${egg.costCoins.toLocaleString('he-IL')}`
                      : `🔒 צריך 🪙 ${egg.costCoins.toLocaleString('he-IL')}`}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Tab 2: My Companion Pets */}
        {tab === 'pets' && !hatchingEgg && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {KIDS_COMPANION_PETS.map((pet) => {
              const owned = ownedPetIds.includes(pet.id);
              const equipped = equippedPetId === pet.id;
              const rMeta = ADVENTURE_RARITY_META[pet.rarity];
              return (
                <button
                  key={pet.id}
                  type="button"
                  disabled={!owned}
                  onClick={() => {
                    if (!owned) return;
                    playUiTapSound();
                    onEquipPet(equipped ? null : pet.id);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.62rem 0.75rem',
                    borderRadius: '14px',
                    border: equipped ? '2px solid #facc15' : `1.5px solid ${rMeta.border}`,
                    background: equipped ? 'rgba(250,204,21,0.2)' : rMeta.bg,
                    color: '#ffffff',
                    opacity: owned ? 1 : 0.45,
                    cursor: owned ? 'pointer' : 'default',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <span style={{ fontSize: '1.65rem' }}>{owned ? pet.emoji : '❓'}</span>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 900, fontSize: '0.86rem' }}>
                          {owned ? pet.name : 'חיה נעולה (בקע מביצים!)'}
                        </span>
                        <span
                          style={{
                            fontSize: '0.6rem',
                            fontWeight: 900,
                            padding: '1px 6px',
                            borderRadius: '999px',
                            border: `1px solid ${rMeta.border}`,
                            color: rMeta.color,
                          }}
                        >
                          {rMeta.label}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.68rem', color: '#cbd5e1' }}>
                        ⚡+{Math.round(pet.speedBonus * 100)}% מהירות • 🪙+{Math.round(pet.coinBonus * 100)}% מטבעות
                        {pet.autoAttackDamage > 0 ? ` • 💥 נזק ${pet.autoAttackDamage}` : ''}
                      </div>
                    </div>
                  </div>
                  <span style={{ fontWeight: 900, fontSize: '0.76rem', color: equipped ? '#4ade80' : '#fef08a', whiteSpace: 'nowrap' }}>
                    {equipped ? '✅ מלווה' : owned ? 'צייד' : '🔒'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
