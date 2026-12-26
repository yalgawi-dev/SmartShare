'use client';

import React, { useState } from 'react';
import {
  ADVENTURE_EMOTES,
  ADVENTURE_VEHICLES,
  ADVENTURE_WEAPONS,
  getStageDef,
  type AdventureEmoteId,
  type AdventureVehicleId,
  type AdventureWeaponId,
} from '@/utils/kidsAdventureEngine';
import { ARENA_HEROES, getArenaHeroById } from '@/utils/kidsArenaCatalog';
import type { LiveAdventureRoom } from '@/services/kidsAdventureMultiplayerService';
import {
  playDragonFireMatchSound,
  playUiTapSound,
  unlockKidsAudio,
} from '@/utils/kidsSoundEngine';

interface CalendarKidsRobloxStageHubProps {
  kidName: string;
  coins: number;
  maxUnlockedStage: number;
  selectedStage: number;
  onSelectStage: (stageNum: number) => void;
  activeHeroId: string;
  ownedHeroIds: string[];
  onSelectHero: (heroId: string) => void;
  activeEmoteId: AdventureEmoteId;
  onSelectEmote: (emoteId: AdventureEmoteId) => void;
  activeVehicle: AdventureVehicleId;
  activeWeapon: AdventureWeaponId;
  aiPartnerEnabled: boolean;
  onToggleAiPartner: () => void;
  liveRoom: LiveAdventureRoom | null;
  myUid: string;
  onOpenLiveLobby: () => void;
  onOpenGarage: () => void;
  onLaunchMission: () => void;
  onExit: () => void;
}

export const CalendarKidsRobloxStageHub: React.FC<CalendarKidsRobloxStageHubProps> = ({
  kidName,
  coins,
  maxUnlockedStage,
  selectedStage,
  onSelectStage,
  activeHeroId,
  ownedHeroIds,
  onSelectHero,
  activeEmoteId,
  onSelectEmote,
  activeVehicle,
  activeWeapon,
  aiPartnerEnabled,
  onToggleAiPartner,
  liveRoom,
  myUid,
  onOpenLiveLobby,
  onOpenGarage,
  onLaunchMission,
  onExit,
}) => {
  const [hubTab, setHubTab] = useState<'stages' | 'skins' | 'emotes' | 'party'>('stages');
  const [emoteBurstTick, setEmoteBurstTick] = useState(0);

  const heroDef = getArenaHeroById(activeHeroId);
  const emoteDef = ADVENTURE_EMOTES.find((e) => e.id === activeEmoteId) || ADVENTURE_EMOTES[0];
  const vehicleDef = ADVENTURE_VEHICLES.find((v) => v.id === activeVehicle) || ADVENTURE_VEHICLES[0];
  const weaponDef = ADVENTURE_WEAPONS.find((w) => w.id === activeWeapon) || ADVENTURE_WEAPONS[0];
  const stageDef = getStageDef(selectedStage);

  const remotePlayers = liveRoom?.players
    ? Object.values(liveRoom.players).filter((p) => p.uid !== myUid)
    : [];

  // Show Chapters 1..5 plus next infinite master stage if unlocked beyond 5
  const stageChoices = Array.from(
    new Set([1, 2, 3, 4, 5, ...(maxUnlockedStage > 5 ? [maxUnlockedStage, maxUnlockedStage + 1] : [])])
  ).sort((a, b) => a - b);

  const avatarAnimName =
    emoteDef.cssAnimation === 'spin'
      ? 'robloxEmoteSpin 1.1s ease-in-out infinite'
      : emoteDef.cssAnimation === 'shake'
        ? 'robloxEmoteRock 0.65s ease-in-out infinite'
        : emoteDef.cssAnimation === 'pulse'
          ? 'robloxEmotePulse 0.9s ease-in-out infinite'
          : emoteDef.cssAnimation === 'float'
            ? 'robloxEmoteFloat 1.6s ease-in-out infinite'
            : 'robloxEmoteBounce 0.8s ease-in-out infinite';

  return (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000003,
        background: 'radial-gradient(circle at 50% 15%, #312e81 0%, #0f172a 55%, #020617 100%)',
        display: 'flex',
        flexDirection: 'column',
        color: '#ffffff',
        overflow: 'hidden',
      }}
    >
      <style>{`
        @keyframes robloxEmoteBounce { 0%, 100% { transform: translateY(0) scale(1); } 50% { transform: translateY(-12px) scale(1.05); } }
        @keyframes robloxEmoteSpin { 0% { transform: rotate(0deg) scale(1); } 50% { transform: rotate(180deg) scale(1.06); } 100% { transform: rotate(360deg) scale(1); } }
        @keyframes robloxEmoteRock { 0%, 100% { transform: rotate(-7deg); } 50% { transform: rotate(7deg) scale(1.04); } }
        @keyframes robloxEmotePulse { 0%, 100% { transform: scale(1); filter: brightness(1); } 50% { transform: scale(1.1); filter: brightness(1.25); } }
        @keyframes robloxEmoteFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
      `}</style>

      {/* Top Bar */}
      <div
        style={{
          padding: '0.6rem 0.85rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
          background: 'rgba(15,23,42,0.75)',
        }}
      >
        <div>
          <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#fde047' }}>
            🎭 הבמה של {kidName}
          </div>
          <div style={{ fontSize: '0.68rem', color: '#cbd5e1', fontWeight: 700 }}>
            בחר סקין, ריקוד, שלב או הזמן חבר — וצא למשימה!
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <span style={{ background: 'rgba(250,204,21,0.2)', border: '1px solid #facc15', borderRadius: '999px', padding: '3px 9px', fontSize: '0.75rem', fontWeight: 900, color: '#fde047' }}>
            🪙 {coins}
          </span>
          <button
            type="button"
            onClick={onExit}
            style={{
              border: '1px solid rgba(255,255,255,0.24)',
              background: 'rgba(255,255,255,0.1)',
              color: '#ffffff',
              borderRadius: '10px',
              padding: '4px 10px',
              fontSize: '0.74rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            צא ✕
          </button>
        </div>
      </div>

      {/* 3D ROBLOX AVATAR SPOTLIGHT PEDESTAL */}
      <div
        style={{
          position: 'relative',
          padding: '0.85rem 1rem 0.65rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          background: 'radial-gradient(ellipse at center, rgba(56,189,248,0.24) 0%, rgba(15,23,42,0) 70%)',
        }}
      >
        <div key={emoteBurstTick} style={{ fontSize: '0.82rem', fontWeight: 900, color: '#fde68a', marginBottom: '0.25rem' }}>
          {emoteDef.particles} {emoteDef.name} {emoteDef.emoji}
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '1rem' }}>
          {/* Main Hero on Pedestal */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div
              onClick={() => {
                unlockKidsAudio();
                playDragonFireMatchSound(2);
                setEmoteBurstTick((t) => t + 1);
              }}
              style={{
                width: '96px',
                height: '96px',
                borderRadius: '26px',
                border: '3px solid #facc15',
                boxShadow: '0 0 28px rgba(250,204,21,0.55)',
                overflow: 'hidden',
                cursor: 'pointer',
                animation: avatarAnimName,
              }}
            >
              <img
                src={heroDef.imageUrl}
                alt={heroDef.name}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
            {/* Glowing 3D Stage Pedestal Disc */}
            <div
              style={{
                width: '126px',
                height: '18px',
                marginTop: '6px',
                borderRadius: '50%',
                background: 'radial-gradient(circle, #38bdf8 0%, #1d4ed8 65%, rgba(2,6,23,0.9) 100%)',
                boxShadow: '0 6px 18px rgba(56,189,248,0.55)',
                border: '1.5px solid rgba(186,230,253,0.75)',
              }}
            />
          </div>

          {/* Connected Live Party Friend on Stage! */}
          {remotePlayers.slice(0, 1).map((rp) => {
            const rHero = getArenaHeroById(rp.heroId);
            return (
              <div key={rp.uid} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <span style={{ fontSize: '0.66rem', fontWeight: 900, color: '#4ade80', marginBottom: '3px' }}>
                  🟢 {rp.name}
                </span>
                <div
                  style={{
                    width: '66px',
                    height: '66px',
                    borderRadius: '18px',
                    border: '2.5px solid #4ade80',
                    overflow: 'hidden',
                    animation: 'robloxEmoteFloat 1.5s ease-in-out infinite',
                  }}
                >
                  <img src={rHero.imageUrl} alt={rp.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
                <div
                  style={{
                    width: '84px',
                    height: '12px',
                    marginTop: '4px',
                    borderRadius: '50%',
                    background: 'radial-gradient(circle, #34d399 0%, #047857 75%)',
                  }}
                />
              </div>
            );
          })}
        </div>

        {/* Equipped Loadout Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.45rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <span style={{ fontSize: '0.7rem', fontWeight: 900, background: 'rgba(255,255,255,0.1)', padding: '2px 9px', borderRadius: '999px' }}>
            {heroDef.name}
          </span>
          <button
            type="button"
            onClick={onOpenGarage}
            style={{
              border: '1px solid rgba(167,139,250,0.5)',
              background: 'rgba(139,92,246,0.2)',
              color: '#e9d5ff',
              fontSize: '0.7rem',
              fontWeight: 900,
              padding: '2px 9px',
              borderRadius: '999px',
              cursor: 'pointer',
            }}
          >
            {vehicleDef.emoji} {vehicleDef.name} • {weaponDef.emoji} {weaponDef.name} (מוסך)
          </button>
        </div>
      </div>

      {/* 4 ROBLOX LOBBY TABS */}
      <div style={{ padding: '0 0.75rem', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.3rem' }}>
        {[
          { id: 'stages' as const, label: '🗺️ שלבים' },
          { id: 'skins' as const, label: '👕 סקינים' },
          { id: 'emotes' as const, label: '🕺 ריקודים' },
          { id: 'party' as const, label: liveRoom ? '🟢 חדר חי' : '👥 הזמן' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              playUiTapSound();
              setHubTab(t.id);
            }}
            style={{
              border: 'none',
              borderBottom: hubTab === t.id ? '3px solid #facc15' : '3px solid transparent',
              borderRadius: '11px',
              padding: '0.5rem 0.25rem',
              background: hubTab === t.id ? 'rgba(56,189,248,0.22)' : 'rgba(255,255,255,0.06)',
              color: hubTab === t.id ? '#ffffff' : '#94a3b8',
              fontWeight: 900,
              fontSize: '0.76rem',
              cursor: 'pointer',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB CONTENT AREA */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0.7rem 0.75rem' }}>
        {hubTab === 'stages' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {stageChoices.map((stNum) => {
              const s = getStageDef(stNum);
              const isSelected = stNum === selectedStage;
              // Stage 5 Challenge Raid is ALWAYS open to brave kids, plus any stage <= maxUnlockedStage
              const isUnlocked = stNum <= maxUnlockedStage || stNum === 5;
              return (
                <button
                  key={stNum}
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => {
                    playUiTapSound();
                    onSelectStage(stNum);
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'right',
                    borderRadius: '14px',
                    padding: '0.62rem 0.75rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    cursor: isUnlocked ? 'pointer' : 'not-allowed',
                    opacity: isUnlocked ? 1 : 0.48,
                    border: isSelected
                      ? s.isChallengeStage
                        ? '2px solid #f43f5e'
                        : '2px solid #facc15'
                      : s.isChallengeStage
                        ? '1.5px solid rgba(244,63,94,0.55)'
                        : '1px solid rgba(255,255,255,0.12)',
                    background: s.isChallengeStage
                      ? 'linear-gradient(135deg, rgba(159,18,57,0.55), rgba(15,23,42,0.92))'
                      : isSelected
                        ? 'rgba(56,189,248,0.2)'
                        : 'rgba(255,255,255,0.05)',
                    color: '#ffffff',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <span style={{ fontSize: '1.55rem' }}>{s.isChallengeStage ? '💀' : s.rescueEmoji}</span>
                    <div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 900 }}>{s.title}</div>
                      <div style={{ fontSize: '0.68rem', fontWeight: 800, color: s.difficultyColor }}>
                        {s.difficultyLabel}
                        {s.isChallengeStage ? ' • ⏱️ 3 דק׳ • נזק ×2 • 2 סגני־בוס!' : ` • 🗝️ ${s.keysRequired} מפתחות • HP ${s.bossHp}`}
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'left', flexShrink: 0 }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 900, color: '#fde047' }}>+{s.rewardCoins} 🪙</div>
                    <div style={{ fontSize: '0.66rem', fontWeight: 800, color: isUnlocked ? '#4ade80' : '#94a3b8' }}>
                      {isSelected ? '✅ נבחר' : isUnlocked ? 'בחר' : '🔒 נעול'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {hubTab === 'skins' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>
            {ARENA_HEROES.map((h) => {
              const owned = ownedHeroIds.includes(h.id) || h.costCoins === 0;
              const active = activeHeroId === h.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  disabled={!owned}
                  onClick={() => {
                    playUiTapSound();
                    onSelectHero(h.id);
                  }}
                  style={{
                    padding: '0.45rem',
                    borderRadius: '14px',
                    border: active ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.14)',
                    background: active ? 'rgba(250,204,21,0.2)' : 'rgba(255,255,255,0.05)',
                    opacity: owned ? 1 : 0.45,
                    color: '#ffffff',
                    cursor: owned ? 'pointer' : 'not-allowed',
                    textAlign: 'center',
                  }}
                >
                  <img
                    src={h.imageUrl}
                    alt={h.name}
                    style={{ width: '56px', height: '56px', borderRadius: '12px', objectFit: 'cover', margin: '0 auto 0.25rem', display: 'block' }}
                  />
                  <div style={{ fontSize: '0.7rem', fontWeight: 900 }}>{h.name}</div>
                  <div style={{ fontSize: '0.62rem', color: owned ? '#4ade80' : '#94a3b8' }}>
                    {active ? '✅ על הבמה' : owned ? 'לבש' : '🔒 בחנות'}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {hubTab === 'emotes' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem' }}>
            {ADVENTURE_EMOTES.map((em) => {
              const active = em.id === activeEmoteId;
              return (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => {
                    unlockKidsAudio();
                    playDragonFireMatchSound(2);
                    onSelectEmote(em.id);
                    setEmoteBurstTick((t) => t + 1);
                  }}
                  style={{
                    borderRadius: '14px',
                    padding: '0.7rem 0.5rem',
                    border: active ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.14)',
                    background: active ? 'rgba(250,204,21,0.2)' : 'rgba(255,255,255,0.06)',
                    color: '#ffffff',
                    cursor: 'pointer',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '1.75rem' }}>{em.emoji}</div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 900 }}>{em.name}</div>
                  <div style={{ fontSize: '0.66rem', color: active ? '#fde047' : '#94a3b8' }}>
                    {active ? '✅ נבחר לריקוד!' : 'לחץ לנסות על הבמה'}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {hubTab === 'party' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                onOpenLiveLobby();
              }}
              style={{
                border: 'none',
                borderBottom: '4px solid #0284c7',
                borderRadius: '16px',
                padding: '0.85rem',
                background: 'linear-gradient(135deg, #38bdf8, #2563eb)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.94rem',
                cursor: 'pointer',
              }}
            >
              {liveRoom ? `🟢 נהל חדר חי #${liveRoom.roomId} והזמן בוואטסאפ` : '👥 פתח חדר חי והזמן חבר / הורה בוואטסאפ!'}
            </button>

            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                onToggleAiPartner();
              }}
              style={{
                border: aiPartnerEnabled ? '1.5px solid #c084fc' : '1px solid rgba(255,255,255,0.2)',
                borderRadius: '14px',
                padding: '0.72rem',
                background: aiPartnerEnabled ? 'rgba(168,85,247,0.22)' : 'rgba(255,255,255,0.06)',
                color: aiPartnerEnabled ? '#e9d5ff' : '#cbd5e1',
                fontWeight: 900,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              {aiPartnerEnabled ? '🤖 שותף AI (CyberFox) מצטרף אליך לקרב! ✅' : '🤖 לחץ לצרף שותף AI שילחם לצידך'}
            </button>
          </div>
        )}
      </div>

      {/* BIG ROBLOX LAUNCH BUTTON */}
      <div style={{ padding: '0.65rem 0.75rem 0.85rem', background: 'rgba(2,6,23,0.9)', borderTop: '1px solid rgba(255,255,255,0.12)' }}>
        <button
          type="button"
          onClick={() => {
            unlockKidsAudio();
            playUiTapSound();
            onLaunchMission();
          }}
          style={{
            width: '100%',
            border: 'none',
            borderBottom: stageDef.isChallengeStage ? '4px solid #9f1239' : '4px solid #047857',
            borderRadius: '16px',
            padding: '0.88rem',
            background: stageDef.isChallengeStage
              ? 'linear-gradient(135deg, #f43f5e, #e11d48)'
              : 'linear-gradient(135deg, #10b981, #059669)',
            color: '#ffffff',
            fontWeight: 900,
            fontSize: '1.02rem',
            cursor: 'pointer',
            boxShadow: stageDef.isChallengeStage
              ? '0 10px 26px rgba(244,63,94,0.4)'
              : '0 10px 26px rgba(16,185,129,0.4)',
          }}
        >
          {stageDef.isChallengeStage
            ? `💀 כנס לפרק האתגר (שלב ${selectedStage})!`
            : `🚀 צא למשימה — שלב ${selectedStage}!`}
        </button>
      </div>
    </div>
  );
};
