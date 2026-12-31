'use client';

import React from 'react';
import { playUiTapSound } from '@/utils/kidsSoundEngine';

interface CalendarKidsAdventurePauseMenuProps {
  stageNumber: number;
  stageTitle: string;
  coins: number;
  xpEarned: number;
  aiPartnerEnabled: boolean;
  liveRoomId: string | null;
  claimableDailyQuestsCount: number;
  hasBackToLobby: boolean;
  onResume: () => void;
  onOpenLobby: () => void;
  onOpenGarage: () => void;
  onOpenSkins: () => void;
  onOpenPetEggs: () => void;
  onOpenDailyQuests: () => void;
  onOpenLiveLobby: () => void;
  onToggleAiPartner: () => void;
  onRequestLandscape: () => void;
  onExitAndSave: () => void;
}

/**
 * Clean Brawl Stars / Roblox Pause & Secondary Actions Drawer (Rules 6, 8, 13).
 * Keeps all secondary menus (Skins, Garage, Eggs, Quests, Multiplayer, Lobby)
 * neatly out of the live combat HUD so 90%+ of the screen stays pure gameplay.
 */
export const CalendarKidsAdventurePauseMenu: React.FC<CalendarKidsAdventurePauseMenuProps> = ({
  stageNumber,
  stageTitle,
  coins,
  xpEarned,
  aiPartnerEnabled,
  liveRoomId,
  claimableDailyQuestsCount,
  hasBackToLobby,
  onResume,
  onOpenLobby,
  onOpenGarage,
  onOpenSkins,
  onOpenPetEggs,
  onOpenDailyQuests,
  onOpenLiveLobby,
  onToggleAiPartner,
  onRequestLandscape,
  onExitAndSave,
}) => {
  const menuBtnStyle: React.CSSProperties = {
    border: '1px solid rgba(255,255,255,0.16)',
    borderRadius: '14px',
    padding: '0.68rem 0.6rem',
    background: 'rgba(255,255,255,0.07)',
    color: '#ffffff',
    fontWeight: 900,
    fontSize: '0.82rem',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.35rem',
  };

  return (
    <div
      onClick={onResume}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000003,
        background: 'rgba(2, 6, 23, 0.8)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '370px',
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: '24px',
          background: 'linear-gradient(165deg, #0f172a 0%, #1e1b4b 100%)',
          border: '1.5px solid rgba(125,211,252,0.45)',
          padding: '0.9rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.55rem',
          boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#ffffff' }}>
            ⏸️ המשחק מושהה
          </div>
          <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#94a3b8', marginTop: '0.15rem' }}>
            שלב {stageNumber} • {stageTitle} • 🪙 {coins} • ⭐ +{xpEarned}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            playUiTapSound();
            onResume();
          }}
          style={{
            border: 'none',
            borderBottom: '4px solid #047857',
            borderRadius: '15px',
            padding: '0.78rem',
            background: 'linear-gradient(135deg, #10b981, #059669)',
            color: '#ffffff',
            fontWeight: 900,
            fontSize: '0.96rem',
            cursor: 'pointer',
          }}
        >
          ▶️ המשך במשחק
        </button>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
          <button
            type="button"
            onClick={() => {
              playUiTapSound();
              onResume();
              onOpenGarage();
            }}
            style={menuBtnStyle}
          >
            🔧 מוסך ושדרוג
          </button>
          <button
            type="button"
            onClick={() => {
              playUiTapSound();
              onResume();
              onOpenSkins();
            }}
            style={menuBtnStyle}
          >
            👕 סקינים 3D
          </button>
          <button
            type="button"
            onClick={() => {
              playUiTapSound();
              onResume();
              onOpenPetEggs();
            }}
            style={menuBtnStyle}
          >
            🥚 ביצי חיות
          </button>
          <button
            type="button"
            onClick={() => {
              playUiTapSound();
              onResume();
              onOpenDailyQuests();
            }}
            style={{
              ...menuBtnStyle,
              border: claimableDailyQuestsCount > 0 ? '1.5px solid #facc15' : menuBtnStyle.border,
              color: claimableDailyQuestsCount > 0 ? '#fef08a' : '#ffffff',
            }}
          >
            📋 משימות{claimableDailyQuestsCount > 0 ? ` (${claimableDailyQuestsCount})` : ''}
          </button>
          <button
            type="button"
            onClick={() => {
              playUiTapSound();
              onResume();
              onOpenLiveLobby();
            }}
            style={menuBtnStyle}
          >
            {liveRoomId ? `🟢 חדר #${liveRoomId}` : '👥 הזמן חבר חי'}
          </button>
          <button
            type="button"
            onClick={() => {
              playUiTapSound();
              onToggleAiPartner();
            }}
            style={{
              ...menuBtnStyle,
              border: aiPartnerEnabled ? '1.5px solid #c084fc' : menuBtnStyle.border,
              color: aiPartnerEnabled ? '#e9d5ff' : '#cbd5e1',
            }}
          >
            🤖 AI {aiPartnerEnabled ? 'פעיל' : 'כבוי'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            playUiTapSound();
            onResume();
            onRequestLandscape();
          }}
          style={{ ...menuBtnStyle, width: '100%', fontSize: '0.78rem', padding: '0.52rem' }}
        >
          🖥️ הפעל מסך מלא לרוחב
        </button>

        <div style={{ display: 'grid', gridTemplateColumns: hasBackToLobby ? '1fr 1fr' : '1fr', gap: '0.45rem' }}>
          {hasBackToLobby && (
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                onOpenLobby();
              }}
              style={{
                border: '1px solid rgba(250,204,21,0.5)',
                borderRadius: '13px',
                padding: '0.62rem',
                background: 'rgba(250,204,21,0.16)',
                color: '#fde047',
                fontWeight: 900,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              🎭 חזרה ללובי
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playUiTapSound();
              onExitAndSave();
            }}
            style={{
              border: '1px solid rgba(248,113,113,0.45)',
              borderRadius: '13px',
              padding: '0.62rem',
              background: 'rgba(239,68,68,0.2)',
              color: '#fecaca',
              fontWeight: 900,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            🚪 שמור וצא
          </button>
        </div>
      </div>
    </div>
  );
};
