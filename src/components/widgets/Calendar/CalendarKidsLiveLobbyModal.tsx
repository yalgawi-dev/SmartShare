'use client';

import React, { useState } from 'react';
import {
  buildRobloxInviteUrl,
  createLiveAdventureRoom,
  joinLiveAdventureRoom,
  type LiveAdventureMode,
  type LiveAdventureRoom,
} from '@/services/kidsAdventureMultiplayerService';
import { getArenaHeroById } from '@/utils/kidsArenaCatalog';
import { playUiTapSound } from '@/utils/kidsSoundEngine';

interface CalendarKidsLiveLobbyModalProps {
  myUid: string;
  myName: string;
  myHeroId: string;
  currentStage: number;
  spawnX: number;
  spawnY: number;
  activeRoom: LiveAdventureRoom | null;
  onEnterRoom: (roomId: string, mode: LiveAdventureMode, stage: number) => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

export const CalendarKidsLiveLobbyModal: React.FC<CalendarKidsLiveLobbyModalProps> = ({
  myUid,
  myName,
  myHeroId,
  currentStage,
  spawnX,
  spawnY,
  activeRoom,
  onEnterRoom,
  onLeaveRoom,
  onClose,
}) => {
  const [tab, setTab] = useState<'host' | 'join'>('host');
  const [selectedMode, setSelectedMode] = useState<LiveAdventureMode>('coop');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedToast, setCopiedToast] = useState(false);

  const handleCreateRoom = async () => {
    playUiTapSound();
    setBusy(true);
    setErrorMsg('');
    const res = await createLiveAdventureRoom({
      uid: myUid,
      name: myName,
      heroId: myHeroId,
      stage: currentStage,
      mode: selectedMode,
      spawnX,
      spawnY,
    });
    setBusy(false);
    if (!res.ok) {
      setErrorMsg('error' in res ? res.error : 'שגיאה בפתיחת החדר');
      return;
    }
    onEnterRoom(res.roomId, selectedMode, currentStage);
  };

  const handleJoinRoom = async () => {
    playUiTapSound();
    setBusy(true);
    setErrorMsg('');
    const res = await joinLiveAdventureRoom({
      roomId: joinCode,
      uid: myUid,
      name: myName,
      heroId: myHeroId,
      spawnX: spawnX + 45,
      spawnY: spawnY + 25,
    });
    setBusy(false);
    if (!res.ok) {
      setErrorMsg('error' in res ? res.error : 'שגיאה בפתיחת החדר');
      return;
    }
    onEnterRoom(res.room.roomId, res.room.mode, res.room.stage);
    onClose();
  };

  const handleShareWhatsApp = (roomId: string, mode: LiveAdventureMode) => {
    playUiTapSound();
    const url = buildRobloxInviteUrl(roomId);
    const modeLabel =
      mode === 'coop'
        ? 'משימת הצלה משותפת 🤝'
        : mode === 'pvp'
          ? 'קרב 1v1 לייב PvP ⚔️'
          : 'מירוץ הצלה 1v1 🏁';
    const text = `🎮 ${myName} מזמין אותך למשחק חי בעולם ההרפתקאות (${modeLabel})!\nקוד חדר: ${roomId}\nלחץ להצטרף ישירות למפה:\n${url}`;
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCopyInvite = async (roomId: string) => {
    playUiTapSound();
    const url = buildRobloxInviteUrl(roomId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToast(true);
      window.setTimeout(() => setCopiedToast(false), 2200);
    } catch {
      setCopiedToast(false);
    }
  };

  const connectedPlayers = activeRoom?.players ? Object.values(activeRoom.players) : [];

  return (
    <div
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000005,
        background: 'rgba(2,6,23,0.88)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          borderRadius: '24px',
          background: 'linear-gradient(180deg, #1e1b4b, #0f172a)',
          border: '2px solid #38bdf8',
          padding: '1.15rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.8rem',
          color: '#ffffff',
          boxShadow: '0 24px 60px rgba(0,0,0,0.7)',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '1.08rem', fontWeight: 900, color: '#38bdf8' }}>
              👥 משחק חי עם חבר / הורה
            </div>
            <div style={{ fontSize: '0.72rem', color: '#cbd5e1', fontWeight: 700 }}>
              רואים אחד את השני על אותה מפה בזמן אמת!
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.1)',
              color: '#ffffff',
              borderRadius: '10px',
              width: '32px',
              height: '32px',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* Active Room View (Roblox Party Screen!) */}
        {activeRoom ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <div
              style={{
                background: 'rgba(56,189,248,0.14)',
                border: '1.5px solid #38bdf8',
                borderRadius: '16px',
                padding: '0.8rem',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '0.72rem', color: '#bae6fd', fontWeight: 800 }}>
                {activeRoom.mode === 'coop'
                  ? '🤝 משימה משותפת (Co-op)'
                  : activeRoom.mode === 'pvp'
                    ? '⚔️ קרב 1v1 לייב (PvP)'
                    : '🏁 מירוץ הצלה 1v1'} • קוד החדר שלך:
              </div>
              <div
                style={{
                  fontSize: '2.1rem',
                  fontWeight: 900,
                  letterSpacing: '0.18em',
                  color: '#fde047',
                  lineHeight: 1.2,
                  marginTop: '0.15rem',
                }}
              >
                {activeRoom.roomId}
              </div>
            </div>

            {/* Connected Party Members */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#e2e8f0' }}>
                שחקנים בחדר ({connectedPlayers.length}):
              </div>
              {connectedPlayers.map((pl) => {
                const hDef = getArenaHeroById(pl.heroId);
                return (
                  <div
                    key={pl.uid}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: 'rgba(255,255,255,0.07)',
                      borderRadius: '12px',
                      padding: '0.45rem 0.65rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <img
                        src={hDef.imageUrl}
                        alt={pl.name}
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '10px',
                          objectFit: 'cover',
                          border: '2px solid #34d399',
                        }}
                      />
                      <span style={{ fontWeight: 900, fontSize: '0.84rem' }}>{pl.name}</span>
                    </div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 900, color: '#4ade80' }}>
                      🟢 מחובר
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Roblox-style 1-Tap Invite Buttons */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
              <button
                type="button"
                onClick={() => handleShareWhatsApp(activeRoom.roomId, activeRoom.mode)}
                style={{
                  border: 'none',
                  borderBottom: '3px solid #15803d',
                  borderRadius: '13px',
                  padding: '0.62rem 0.4rem',
                  background: 'linear-gradient(135deg, #22c55e, #16a34a)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                💬 הזמן בוואטסאפ
              </button>
              <button
                type="button"
                onClick={() => handleCopyInvite(activeRoom.roomId)}
                style={{
                  border: '1px solid rgba(255,255,255,0.25)',
                  borderRadius: '13px',
                  padding: '0.62rem 0.4rem',
                  background: 'rgba(255,255,255,0.1)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                {copiedToast ? '✅ הקישור הועתק!' : '📋 העתק קישור'}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              style={{
                border: 'none',
                borderBottom: '4px solid #0284c7',
                borderRadius: '14px',
                padding: '0.75rem',
                background: 'linear-gradient(135deg, #38bdf8, #2563eb)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.94rem',
                cursor: 'pointer',
              }}
            >
              🚀 חזור למפה החיה!
            </button>

            <button
              type="button"
              onClick={onLeaveRoom}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#f87171',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              עזוב חדר וחזור למשחק רגיל
            </button>
          </div>
        ) : (
          <>
            {/* Tabs: Host vs Join */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', background: 'rgba(255,255,255,0.06)', padding: '4px', borderRadius: '13px' }}>
              <button
                type="button"
                onClick={() => {
                  playUiTapSound();
                  setTab('host');
                  setErrorMsg('');
                }}
                style={{
                  border: 'none',
                  borderRadius: '10px',
                  padding: '0.5rem',
                  fontWeight: 900,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  background: tab === 'host' ? '#2563eb' : 'transparent',
                  color: tab === 'host' ? '#ffffff' : '#94a3b8',
                }}
              >
                🎮 פתח חדר חי
              </button>
              <button
                type="button"
                onClick={() => {
                  playUiTapSound();
                  setTab('join');
                  setErrorMsg('');
                }}
                style={{
                  border: 'none',
                  borderRadius: '10px',
                  padding: '0.5rem',
                  fontWeight: 900,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  background: tab === 'join' ? '#2563eb' : 'transparent',
                  color: tab === 'join' ? '#ffffff' : '#94a3b8',
                }}
              >
                🔑 הצטרף בקוד
              </button>
            </div>

            {tab === 'host' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem' }}>
                  <button
                    type="button"
                    onClick={() => setSelectedMode('pvp')}
                    style={{
                      borderRadius: '14px',
                      padding: '0.62rem 0.35rem',
                      textAlign: 'center',
                      cursor: 'pointer',
                      border: selectedMode === 'pvp' ? '2px solid #f43f5e' : '1px solid rgba(255,255,255,0.16)',
                      background: selectedMode === 'pvp' ? 'rgba(244,63,94,0.24)' : 'rgba(255,255,255,0.05)',
                      color: '#ffffff',
                    }}
                  >
                    <div style={{ fontSize: '1.4rem' }}>⚔️</div>
                    <div style={{ fontSize: '0.76rem', fontWeight: 900 }}>קרב 1v1 לייב</div>
                    <div style={{ fontSize: '0.62rem', color: '#fda4af', marginTop: '2px' }}>
                      PvP בזמן אמת!
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedMode('coop')}
                    style={{
                      borderRadius: '14px',
                      padding: '0.62rem 0.35rem',
                      textAlign: 'center',
                      cursor: 'pointer',
                      border: selectedMode === 'coop' ? '2px solid #34d399' : '1px solid rgba(255,255,255,0.16)',
                      background: selectedMode === 'coop' ? 'rgba(16,185,129,0.22)' : 'rgba(255,255,255,0.05)',
                      color: '#ffffff',
                    }}
                  >
                    <div style={{ fontSize: '1.4rem' }}>🤝</div>
                    <div style={{ fontSize: '0.76rem', fontWeight: 900 }}>שיתוף פעולה</div>
                    <div style={{ fontSize: '0.62rem', color: '#cbd5e1', marginTop: '2px' }}>
                      מצילים יחד + 👑
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedMode('race')}
                    style={{
                      borderRadius: '14px',
                      padding: '0.62rem 0.35rem',
                      textAlign: 'center',
                      cursor: 'pointer',
                      border: selectedMode === 'race' ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.16)',
                      background: selectedMode === 'race' ? 'rgba(250,204,21,0.2)' : 'rgba(255,255,255,0.05)',
                      color: '#ffffff',
                    }}
                  >
                    <div style={{ fontSize: '1.4rem' }}>🏁</div>
                    <div style={{ fontSize: '0.76rem', fontWeight: 900 }}>מירוץ 1v1</div>
                    <div style={{ fontSize: '0.62rem', color: '#cbd5e1', marginTop: '2px' }}>
                      הצלה + ❄️ הקפאה
                    </div>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreateRoom}
                  style={{
                    border: 'none',
                    borderBottom: '4px solid #047857',
                    borderRadius: '15px',
                    padding: '0.78rem',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: '#ffffff',
                    fontWeight: 900,
                    fontSize: '0.94rem',
                    cursor: busy ? 'wait' : 'pointer',
                  }}
                >
                  {busy ? 'פותח חדר חי...' : '🚀 צור חדר חי וקבל קוד הזמנה!'}
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="הקלד קוד חדר (למשל 4821)"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, ''))}
                  style={{
                    width: '100%',
                    borderRadius: '14px',
                    border: '2px solid #38bdf8',
                    background: 'rgba(15,23,42,0.9)',
                    color: '#fde047',
                    fontSize: '1.35rem',
                    fontWeight: 900,
                    textAlign: 'center',
                    letterSpacing: '0.2em',
                    padding: '0.65rem',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  disabled={busy || joinCode.length < 4}
                  onClick={handleJoinRoom}
                  style={{
                    border: 'none',
                    borderBottom: '4px solid #0284c7',
                    borderRadius: '15px',
                    padding: '0.78rem',
                    background: joinCode.length >= 4 ? 'linear-gradient(135deg, #38bdf8, #2563eb)' : '#334155',
                    color: '#ffffff',
                    fontWeight: 900,
                    fontSize: '0.94rem',
                    cursor: joinCode.length >= 4 ? 'pointer' : 'not-allowed',
                  }}
                >
                  {busy ? 'מתחבר למפה...' : '⚡ הצטרף לחדר החי!'}
                </button>
              </div>
            )}

            {errorMsg && (
              <div
                style={{
                  background: 'rgba(239,68,68,0.18)',
                  border: '1px solid #f87171',
                  borderRadius: '12px',
                  padding: '0.55rem 0.7rem',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  color: '#fecaca',
                  textAlign: 'center',
                }}
              >
                {errorMsg}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
