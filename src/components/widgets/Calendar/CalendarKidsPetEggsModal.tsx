'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { ADVENTURE_RARITY_META, getRescueCountryMeta } from '@/utils/kidsAdventureEngine';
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
import { speakEnglish } from './StudyPromptDisplay';

const RobloxPetBase3DScene = dynamic(
  () => import('./RobloxPetBase3DScene').then((m) => m.RobloxPetBase3DScene),
  { ssr: false }
);

interface CalendarKidsPetEggsModalProps {
  coins: number;
  activeHeroId?: string;
  kidName?: string;
  ownedPetIds: string[];
  equippedPetId: string | null;
  rescuedPetCounts?: Record<string, number>;
  /** Open directly inside the 2-Story 3D Sanctuary Base in 1 tap (zero extra clicks!) */
  initialOpen3dBase?: boolean;
  /** Label for the top-right exit button (e.g. '▶️ המשך משחק' when opened mid-game) */
  closeLabel?: string;
  onHatchComplete: (params: {
    nextCoins: number;
    nextOwnedPetIds: string[];
    nextEquippedPetId: string;
    petName: string;
  }) => void;
  onEquipPet: (petId: string | null) => void;
  onClose: () => void;
}

const HATCH_TAPS_REQUIRED = 4;

const AVAILABLE_3D_PET_PORTRAITS = new Set([
  'pet_pup',
  'pet_parrot',
  'pet_panda',
  'pet_cat',
  'pet_camel',
  'pet_lion',
  'pet_fox',
  'pet_phoenix',
  'pet_dragon',
  'pet_unicorn',
  'pet_prism_fox',
  'pet_omega_dragon',
  'pet_turtle',
]);

const PetPortrait3D: React.FC<{ pet: KidsCompanionPetDef; size: number; radius: number }> = ({ pet, size, radius }) => {
  if (AVAILABLE_3D_PET_PORTRAITS.has(pet.id)) {
    return (
      <img
        src={`/kids-pets/${pet.id}.jpg`}
        alt={pet.name}
        loading="lazy"
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: `${radius}px`,
          objectFit: 'cover',
          border: `2px solid ${pet.auraColor}`,
          boxShadow: `0 0 18px ${pet.auraColor}80`,
        }}
      />
    );
  }
  return (
    <div
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${radius}px`,
        background: `radial-gradient(circle at 50% 35%, ${pet.auraColor}55, #0f172a 85%)`,
        border: `2px solid ${pet.auraColor}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: `${Math.round(size * 0.56)}px`,
        boxShadow: `0 0 16px ${pet.auraColor}66`,
      }}
    >
      {pet.emoji}
    </div>
  );
};

export const CalendarKidsPetEggsModal: React.FC<CalendarKidsPetEggsModalProps> = ({
  coins,
  activeHeroId = 'hero-ninja',
  kidName,
  ownedPetIds,
  equippedPetId,
  rescuedPetCounts = {},
  initialOpen3dBase = false,
  closeLabel,
  onHatchComplete,
  onEquipPet,
  onClose,
}) => {
  const [tab, setTab] = useState<'eggs' | 'base' | 'album'>('eggs');
  const [show3dBase, setShow3dBase] = useState<boolean>(initialOpen3dBase);
  const [hatchingEgg, setHatchingEgg] = useState<KidsPetEggDef | null>(null);
  const [hatchTaps, setHatchTaps] = useState<number>(0);
  const [revealResult, setRevealResult] = useState<{
    pet: KidsCompanionPetDef;
    isDuplicate: boolean;
    duplicateRefundCoins: number;
  } | null>(null);

  const handleStartHatch = (egg: KidsPetEggDef) => {
    if (hatchingEgg || coins < egg.costCoins) return;
    playUiTapSound();
    setRevealResult(null);
    setHatchTaps(0);
    setHatchingEgg(egg);
  };

  const handleTapHatchingEgg = () => {
    if (!hatchingEgg) return;
    const nextTap = hatchTaps + 1;
    if (nextTap < HATCH_TAPS_REQUIRED) {
      setHatchTaps(nextTap);
      playDragonFireMatchSound(Math.min(3, nextTap));
      return;
    }
    // Tap 4: BOOM! Dramatic Reveal + English Pronunciation!
    const egg = hatchingEgg;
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
    speakEnglish(rolled.pet.englishName);

    setHatchingEgg(null);
    setHatchTaps(0);
    setRevealResult(rolled);
    onHatchComplete({
      nextCoins,
      nextOwnedPetIds: nextOwned,
      nextEquippedPetId: nextEquipped,
      petName: rolled.pet.name,
    });
  };

  const totalDiscoveredCount = KIDS_COMPANION_PETS.filter(
    (p) => ownedPetIds.includes(p.id) || (rescuedPetCounts[p.id] || 0) > 0
  ).length;

  // 1-Tap Direct Fullscreen 3D Pet Sanctuary Base (never wrapped inside clickable backdrop!)
  if (show3dBase) {
    return (
      <RobloxPetBase3DScene
        activeHeroId={activeHeroId}
        coins={coins}
        ownedPetIds={ownedPetIds}
        equippedPetId={equippedPetId}
        rescuedPetCounts={rescuedPetCounts}
        defaultBaseName={kidName ? `הבייס של ${kidName}` : 'הבייס שלי'}
        closeLabel={closeLabel || '▶️ חזור'}
        onHatchComplete={onHatchComplete}
        onEquipPet={onEquipPet}
        onOpenEggsAlbum={() => {
          setShow3dBase(false);
          setTab('eggs');
        }}
        onClose={onClose}
      />
    );
  }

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

        {/* 3 Clean Focused Tabs: Eggs Ceremony, Glowing Pet Base, World Rescue Album */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.35rem' }}>
          {[
            { id: 'eggs' as const, label: '🥚 ביצים' },
            { id: 'base' as const, label: `🏛️ הבייס (${ownedPetIds.length})` },
            { id: 'album' as const, label: `🌍 אלבום (${totalDiscoveredCount}/${KIDS_COMPANION_PETS.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                playUiTapSound();
                if (t.id === 'base') {
                  setShow3dBase(true);
                } else {
                  setTab(t.id);
                }
              }}
              style={{
                borderRadius: '12px',
                padding: '0.48rem 0.25rem',
                border: tab === t.id ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.14)',
                background: tab === t.id ? 'rgba(250,204,21,0.22)' : 'rgba(255,255,255,0.06)',
                color: '#ffffff',
                fontSize: '0.75rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Interactive 4-Tap Dramatic Roblox / Brawl Stars Egg-Cracking Ceremony! */}
        {hatchingEgg && (
          <button
            type="button"
            onClick={handleTapHatchingEgg}
            style={{
              width: '100%',
              borderRadius: '22px',
              padding: '1.8rem 1rem',
              background: hatchingEgg.gradient,
              border: `3px solid ${hatchingEgg.borderColor}`,
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.7rem',
              cursor: 'pointer',
              boxShadow: `0 0 ${24 + hatchTaps * 18}px ${hatchingEgg.borderColor}`,
              color: '#ffffff',
            }}
          >
            <div
              style={{
                fontSize: `${4.2 + hatchTaps * 0.55}rem`,
                lineHeight: 1,
                animation: `eggWobble ${Math.max(0.22, 0.65 - hatchTaps * 0.14)}s ease-in-out infinite`,
                filter: `drop-shadow(0 0 ${10 + hatchTaps * 10}px #fde047)`,
              }}
            >
              {hatchTaps >= 3 ? '💥' : hatchingEgg.emoji}
            </div>
            <div style={{ fontSize: '1.08rem', fontWeight: 900, color: '#fef08a' }}>
              {hatchTaps === 0
                ? '👆 הקש על הביצה לפתוח אותה!'
                : hatchTaps === 1
                  ? '⚡ סדק ראשון! הקש שוב!'
                  : hatchTaps === 2
                    ? '🔥 אור אגדי בפנים! עוד פעמיים!'
                    : '🌟 לחיצה אחרונה — הבקיעה!!'}
            </div>
            <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
              {[1, 2, 3, 4].map((n) => (
                <span
                  key={n}
                  style={{
                    width: '28px',
                    height: '8px',
                    borderRadius: '999px',
                    background: n <= hatchTaps ? '#facc15' : 'rgba(255,255,255,0.22)',
                    transition: 'background 0.2s ease',
                  }}
                />
              ))}
            </div>
          </button>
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
              <PetPortrait3D pet={revealResult.pet} size={108} radius={20} />
              <div style={{ fontSize: '1.08rem', fontWeight: 900 }}>{revealResult.pet.name}</div>
              <button
                type="button"
                onClick={() => speakEnglish(revealResult.pet.englishName)}
                style={{
                  border: '1px solid rgba(125,211,252,0.55)',
                  background: 'rgba(14,165,233,0.22)',
                  color: '#e0f2fe',
                  borderRadius: '999px',
                  padding: '2px 10px',
                  fontSize: '0.76rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                🔊 {revealResult.pet.englishName}
              </button>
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
                    onClick={() => handleStartHatch(egg)}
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

        {/* Tab 2: Glowing Pedestal Showcase Base + 1-Tap Full-Screen 2-Story 3D Walkable Pet Sanctuary Base! */}
        {tab === 'base' && !hatchingEgg && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                setShow3dBase(true);
              }}
              style={{
                width: '100%',
                border: '2px solid #fde047',
                borderBottom: '4px solid #b45309',
                borderRadius: '16px',
                padding: '0.78rem 0.9rem',
                background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                color: '#0f172a',
                fontSize: '0.92rem',
                fontWeight: 900,
                cursor: 'pointer',
                boxShadow: '0 8px 24px rgba(245,158,11,0.45)',
              }}
            >
              🏛️ כנס לבייס ה-3D שלי! (2 קומות • הרם והזז חיות 🙌)
            </button>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#cbd5e1', textAlign: 'center' }}>
              בבייס ה-3D אפשר לעלות לקומה 2, להרים חיות ולהזיז אותן בין 12 תחנות!
            </div>
            {ownedPetIds.length === 0 ? (
              <div
                style={{
                  borderRadius: '18px',
                  padding: '1.4rem 1rem',
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px dashed rgba(255,255,255,0.2)',
                  textAlign: 'center',
                  fontSize: '0.84rem',
                  color: '#cbd5e1',
                  fontWeight: 700,
                }}
              >
                🥚 הבייס שלך עדיין ריק! בקע ביצה בטאב ״ביצים״ או הצל חיות במדינות העולם!
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.55rem' }}>
                {KIDS_COMPANION_PETS.filter((p) => ownedPetIds.includes(p.id)).map((pet) => {
                  const equipped = equippedPetId === pet.id;
                  const rMeta = ADVENTURE_RARITY_META[pet.rarity];
                  const rescueCnt = rescuedPetCounts[pet.id] || 0;
                  return (
                    <div
                      key={pet.id}
                      style={{
                        borderRadius: '18px',
                        padding: '0.72rem 0.6rem',
                        border: equipped ? '2px solid #facc15' : `1.5px solid ${rMeta.border}`,
                        background: `radial-gradient(circle at 50% 30%, ${pet.auraColor}38, rgba(15,23,42,0.92) 78%)`,
                        boxShadow: equipped ? `0 0 22px ${pet.auraColor}66` : `0 6px 16px rgba(0,0,0,0.4)`,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.28rem',
                        textAlign: 'center',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '0.58rem',
                          fontWeight: 900,
                          padding: '1px 7px',
                          borderRadius: '999px',
                          border: `1px solid ${rMeta.border}`,
                          color: rMeta.color,
                          background: 'rgba(2,6,23,0.65)',
                        }}
                      >
                        {rMeta.label} {rescueCnt > 0 ? `• הוצלה ×${rescueCnt}` : ''}
                      </span>
                      <PetPortrait3D pet={pet} size={84} radius={16} />
                      {/* Glowing Pedestal Base Bar */}
                      <div
                        style={{
                          width: '64px',
                          height: '7px',
                          borderRadius: '999px',
                          background: `linear-gradient(90deg, transparent, ${pet.auraColor}, transparent)`,
                          boxShadow: `0 0 12px ${pet.auraColor}`,
                        }}
                      />
                      <div style={{ fontWeight: 900, fontSize: '0.84rem' }}>{pet.name}</div>
                      <button
                        type="button"
                        onClick={() => speakEnglish(pet.englishName)}
                        style={{
                          border: 'none',
                          background: 'rgba(255,255,255,0.1)',
                          color: '#7dd3fc',
                          borderRadius: '999px',
                          padding: '1px 8px',
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        🔊 {pet.englishName}
                      </button>
                      <div style={{ fontSize: '0.64rem', color: '#cbd5e1' }}>
                        ⚡+{Math.round(pet.speedBonus * 100)}% • 🪙+{Math.round(pet.coinBonus * 100)}%
                        {pet.autoAttackDamage > 0 ? ` • 💥${pet.autoAttackDamage}` : ''}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          playUiTapSound();
                          onEquipPet(equipped ? null : pet.id);
                        }}
                        style={{
                          marginTop: '0.2rem',
                          width: '100%',
                          border: 'none',
                          borderRadius: '10px',
                          padding: '0.4rem',
                          background: equipped ? '#22c55e' : '#facc15',
                          color: '#0f172a',
                          fontSize: '0.74rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        {equipped ? '✅ שותף פעיל במפה' : 'בחר כשותף'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Global Country Rescue Album (Pokédex + English Names + Rescue Counters ×N!) */}
        {tab === 'album' && !hatchingEgg && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#cbd5e1', textAlign: 'center' }}>
              🌍 לכל מדינה יש חיות נדירות משלה! הצל אותן כדי להשלים את האלבום וללמוד את שמן באנגלית.
            </div>
            {([1, 2, 3, 4, 5, 6] as const).map((biomeIdx) => {
              const cm = getRescueCountryMeta(biomeIdx);
              const countryPets = KIDS_COMPANION_PETS.filter((p) => p.biomeIndex === biomeIdx);
              return (
                <div
                  key={biomeIdx}
                  style={{
                    borderRadius: '16px',
                    padding: '0.65rem',
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#fef08a' }}>
                    {cm.flag} {cm.country}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
                    {countryPets.map((pet) => {
                      const rescueCnt = rescuedPetCounts[pet.id] || 0;
                      const discovered = ownedPetIds.includes(pet.id) || rescueCnt > 0;
                      const rMeta = ADVENTURE_RARITY_META[pet.rarity];
                      return (
                        <button
                          key={pet.id}
                          type="button"
                          onClick={() => {
                            if (discovered) {
                              speakEnglish(pet.englishName);
                            } else {
                              playUiTapSound();
                            }
                          }}
                          style={{
                            borderRadius: '12px',
                            padding: '0.5rem 0.3rem',
                            border: discovered ? `1.5px solid ${rMeta.border}` : '1px dashed rgba(255,255,255,0.2)',
                            background: discovered ? rMeta.bg : 'rgba(2,6,23,0.45)',
                            color: '#ffffff',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '0.18rem',
                            cursor: 'pointer',
                            opacity: discovered ? 1 : 0.65,
                          }}
                        >
                          {discovered ? (
                            <PetPortrait3D pet={pet} size={70} radius={14} />
                          ) : (
                            <div
                              style={{
                                width: '68px',
                                height: '68px',
                                borderRadius: '14px',
                                background: 'rgba(15,23,42,0.72)',
                                border: '1px dashed rgba(255,255,255,0.22)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '1.65rem',
                                color: '#64748b',
                              }}
                            >
                              ?
                            </div>
                          )}
                          <span style={{ fontSize: '0.68rem', fontWeight: 900 }}>
                            {discovered ? pet.name : 'חיה מסתורית'}
                          </span>
                          <span style={{ fontSize: '0.62rem', fontWeight: 800, color: discovered ? '#7dd3fc' : rMeta.color }}>
                            {discovered ? `🔊 ${pet.englishName}` : rMeta.label}
                          </span>
                          {rescueCnt > 0 && (
                            <span
                              style={{
                                fontSize: '0.58rem',
                                fontWeight: 900,
                                padding: '1px 6px',
                                borderRadius: '999px',
                                background: 'rgba(16,185,129,0.28)',
                                color: '#86efac',
                              }}
                            >
                              הוצלה ×{rescueCnt}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
