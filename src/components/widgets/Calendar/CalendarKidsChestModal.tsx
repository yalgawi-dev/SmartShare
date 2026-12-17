'use client';

import React, { useState } from 'react';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import type { ChestRewardResult } from '@/services/calendarLayerService';
import { playChestRevealSound, playChestShakeSound } from '@/utils/kidsSoundEngine';

interface CalendarKidsChestModalProps {
  chestType: 'daily' | 'midway' | 'key_vault';
  onClaim: () => Promise<ChestRewardResult | null>;
  onClose: () => void;
}

/**
 * Brawl Stars / Fortnite Style Mystery Chest Opening Modal (Rule 6, 8, 13, 22).
 * 100% Free family engagement reward (zero paid lootboxes, App Store compliant!).
 */
export const CalendarKidsChestModal: React.FC<CalendarKidsChestModalProps> = ({
  chestType,
  onClaim,
  onClose,
}) => {
  const [stage, setStage] = useState<'sealed' | 'opening' | 'revealed'>('sealed');
  const [reward, setReward] = useState<ChestRewardResult | null>(null);

  useHardwareBack(true, onClose, 'kids_chest_modal');

  const isMidway = chestType === 'midway';
  const isKeyVault = chestType === 'key_vault';
  const isEpic = isMidway || isKeyVault;

  const handleTapChest = async () => {
    if (stage !== 'sealed') return;
    setStage('opening');
    playChestShakeSound();
    const [res] = await Promise.all([
      onClaim(),
      new Promise((r) => setTimeout(r, 750)),
    ]);
    if (res) {
      setReward(res);
      setStage('revealed');
      playChestRevealSound(isEpic);
    } else {
      onClose();
    }
  };

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      onClick={stage === 'opening' ? undefined : onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1350,
        background: 'rgba(15, 23, 42, 0.8)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.2rem',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <style>{`
        @keyframes chestWobble {
          0%, 100% { transform: rotate(0deg) scale(1); }
          20% { transform: rotate(-7deg) scale(1.06); }
          40% { transform: rotate(7deg) scale(1.08); }
          60% { transform: rotate(-5deg) scale(1.05); }
          80% { transform: rotate(5deg) scale(1.03); }
        }
        @keyframes chestShakeFast {
          0%, 100% { transform: translateX(0) scale(1.12); }
          25% { transform: translateX(-8px) rotate(-10deg) scale(1.18); }
          50% { transform: translateX(8px) rotate(10deg) scale(1.22); }
          75% { transform: translateX(-6px) rotate(-8deg) scale(1.15); }
        }
        @keyframes rewardPop {
          0% { transform: scale(0.4); opacity: 0; }
          70% { transform: scale(1.08); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '370px',
          borderRadius: '26px',
          padding: '1.6rem 1.3rem',
          textAlign: 'center',
          background: isKeyVault
            ? 'linear-gradient(155deg, #451a03 0%, #b45309 52%, #f59e0b 100%)'
            : isMidway
              ? 'linear-gradient(155deg, #312e81 0%, #7c3aed 52%, #db2777 100%)'
              : 'linear-gradient(155deg, #0f172a 0%, #1e1b4b 55%, #3730a3 100%)',
          border: `2px solid ${isKeyVault ? '#fde047' : isMidway ? '#f472b6' : '#facc15'}`,
          boxShadow: isKeyVault
            ? '0 24px 64px rgba(245, 158, 11, 0.48)'
            : isMidway
              ? '0 24px 60px rgba(219, 39, 119, 0.42)'
              : '0 24px 60px rgba(250, 204, 21, 0.28)',
          color: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.85rem',
        }}
      >
        {stage !== 'revealed' ? (
          <>
            <div style={{ fontSize: '0.8rem', fontWeight: 900, color: isKeyVault ? '#fef9c3' : isMidway ? '#fbcfe8' : '#fef08a', letterSpacing: '0.4px' }}>
              {isKeyVault
                ? '🔑🔑🔑 תיבת האוצר הנדירה (3 מפתחות!)'
                : isMidway
                  ? '💎 תיבת אמצע הדרך (50%)'
                  : '✨ תיבת ההפתעות היומית'}
            </div>
            <button
              type="button"
              onClick={handleTapChest}
              disabled={stage === 'opening'}
              style={{
                border: 'none',
                background: 'radial-gradient(circle, rgba(250,204,21,0.34) 0%, rgba(250,204,21,0) 70%)',
                width: '148px',
                height: '148px',
                borderRadius: '50%',
                fontSize: '4.6rem',
                cursor: stage === 'opening' ? 'wait' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                animation: stage === 'opening' ? 'chestShakeFast 0.22s ease-in-out infinite' : 'chestWobble 1.8s ease-in-out infinite',
              }}
            >
              {isMidway ? '💎' : '🎁'}
            </button>
            <div style={{ fontWeight: 900, fontSize: '1.15rem' }}>
              {stage === 'opening' ? 'פותח את התיבה...' : 'לחץ על התיבה לפתוח!'}
            </div>
            <div style={{ fontSize: '0.8rem', color: '#cbd5e1', lineHeight: 1.4 }}>
              {isMidway
                ? 'הגעת לחצי מהיעד שלך — מחכה לך בונוס ענק בפנים!'
                : 'בפנים מחכה הפתעה: נקודות בונוס, כוח 2x XP, מגן רצף או תג נדיר!'}
            </div>
            <button
              type="button"
              onClick={handleTapChest}
              disabled={stage === 'opening'}
              style={{
                width: '100%',
                padding: '0.85rem',
                borderRadius: '14px',
                border: 'none',
                background: 'linear-gradient(90deg, #facc15 0%, #f59e0b 100%)',
                color: '#0f172a',
                fontWeight: 900,
                fontSize: '0.96rem',
                cursor: 'pointer',
              }}
            >
              {stage === 'opening' ? '✨ רגע...' : '👆 פתח תיבה עכשיו!'}
            </button>
          </>
        ) : reward ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', width: '100%', animation: 'rewardPop 0.4s ease-out' }}>
            <div style={{ fontSize: '4.2rem', lineHeight: 1 }}>{reward.emoji}</div>
            <div style={{ fontWeight: 900, fontSize: '1.3rem', color: '#fef08a' }}>
              {reward.title}
            </div>
            <div style={{ fontSize: '0.88rem', color: '#e2e8f0', lineHeight: 1.45 }}>
              {reward.subtitle}
            </div>
            <button
              type="button"
              onClick={onClose}
              style={{
                width: '100%',
                marginTop: '0.35rem',
                padding: '0.85rem',
                borderRadius: '14px',
                border: 'none',
                background: 'linear-gradient(90deg, #22c55e 0%, #16a34a 100%)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.96rem',
                cursor: 'pointer',
                boxShadow: '0 8px 20px rgba(22, 163, 74, 0.35)',
              }}
            >
              יש!! אדיר 🔥
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
