'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ADVENTURE_RARITY_META } from '@/utils/kidsAdventureEngine';
import { getCompanionPetById } from '@/utils/kidsPetEggsEngine';
import {
  computePetGrowthStage,
  getPetMutationById,
  loadLocalPetEvolutionState,
  PET_GROWTH_META,
  saveLocalPetEvolutionState,
} from '@/utils/kidsPetEvolutionEngine';
import {
  cancelPetTradeRoom,
  createPetTradeRoom,
  joinPetTradeRoom,
  subscribePetTradeRoom,
  togglePetTradeConfirm,
  type LivePetTradeRoom,
  type TradePetOfferPayload,
} from '@/services/kidsPetTradeService';
import { playUiTapSound, playVictoryFanfareSound } from '@/utils/kidsSoundEngine';

interface CalendarKidsPetTradeModalProps {
  myUid: string;
  myName: string;
  ownedPetIds: string[];
  onTradeCompleted: (params: { gavePetId: string; receivedPetId: string }) => void;
  onClose: () => void;
}

const OfferCard: React.FC<{ title: string; offer?: TradePetOfferPayload; confirmed?: boolean }> = ({
  title,
  offer,
  confirmed,
}) => {
  const pet = offer ? getCompanionPetById(offer.petId) : null;
  const mut = offer?.mutationId ? getPetMutationById(offer.mutationId) : null;
  const gStage = computePetGrowthStage(offer?.treatsFed || 0);
  const gMeta = PET_GROWTH_META[gStage];
  const rMeta = pet ? ADVENTURE_RARITY_META[pet.rarity] : null;

  return (
    <div
      style={{
        flex: 1,
        borderRadius: '18px',
        padding: '12px',
        background: 'rgba(15, 23, 42, 0.85)',
        border: `2px solid ${confirmed ? '#4ade80' : mut ? mut.colorHex : 'rgba(255,255,255,0.18)'}`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        gap: '5px',
      }}
    >
      <div style={{ fontSize: '0.72rem', fontWeight: 900, color: '#94a3b8' }}>{title}</div>
      {pet ? (
        <>
          <div style={{ fontSize: '2.5rem', lineHeight: 1 }}>{pet.emoji}</div>
          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#ffffff' }}>{pet.name}</div>
          <div style={{ fontSize: '0.68rem', fontWeight: 800, color: rMeta?.color || '#cbd5e1' }}>
            {rMeta?.label} • {gMeta.emoji} {gMeta.label}
          </div>
          {mut && (
            <div style={{ fontSize: '0.68rem', fontWeight: 900, color: mut.colorHex }}>
              {mut.name} {offer?.stampedRarityPercent ? `(${offer.stampedRarityPercent}%)` : ''}
            </div>
          )}
          <div style={{ fontSize: '0.7rem', fontWeight: 900, color: '#fde047' }}>
            📚 שווי: {Math.round(pet.studyValueCoins * gMeta.powerMult * (mut ? mut.valueMultiplier : 1)).toLocaleString('he-IL')} 🪙
          </div>
          <div style={{ fontSize: '0.7rem', fontWeight: 900, color: confirmed ? '#4ade80' : '#cbd5e1', marginTop: '4px' }}>
            {confirmed ? '✅ אישר החלפה!' : '⏳ ממתין לאישור'}
          </div>
        </>
      ) : (
        <div style={{ padding: '24px 6px', fontSize: '0.76rem', color: '#64748b', fontWeight: 800 }}>
          ממתין לחבר שיצטרף...
        </div>
      )}
    </div>
  );
};

export const CalendarKidsPetTradeModal: React.FC<CalendarKidsPetTradeModalProps> = ({
  myUid,
  myName,
  ownedPetIds,
  onTradeCompleted,
  onClose,
}) => {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [selectedPetId, setSelectedPetId] = useState<string>(() => ownedPetIds[0] || '');
  const [joinCode, setJoinCode] = useState('');
  const [activeRoom, setActiveRoom] = useState<LivePetTradeRoom | null>(null);
  const [myRole, setMyRole] = useState<'host' | 'guest' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [swapDoneMsg, setSwapDoneMsg] = useState('');
  const completedAppliedRef = useRef(false);

  const evoNow = loadLocalPetEvolutionState();

  const buildMyOffer = (): TradePetOfferPayload | null => {
    if (!selectedPetId) return null;
    const gRec = evoNow.growthByPetId[selectedPetId];
    const mRec = evoNow.mutationsByPetId[selectedPetId];
    return {
      petId: selectedPetId,
      treatsFed: gRec?.treatsFed || 0,
      mutationId: mRec?.mutationId || null,
      stampedRarityPercent: mRec?.stampedRarityPercent || null,
    };
  };

  useEffect(() => {
    if (!activeRoom?.tradeCode) return;
    const unsub = subscribePetTradeRoom(activeRoom.tradeCode, (nextRoom) => {
      if (!nextRoom) return;
      setActiveRoom(nextRoom);
      if (nextRoom.status === 'completed' && !completedAppliedRef.current && myRole && nextRoom.guestOffer) {
        completedAppliedRef.current = true;
        const gaveOffer = myRole === 'host' ? nextRoom.hostOffer : nextRoom.guestOffer;
        const recvOffer = myRole === 'host' ? nextRoom.guestOffer : nextRoom.hostOffer;

        // Transfer Growth Stage & Mutation cleanly to the received pet!
        const latestEvo = loadLocalPetEvolutionState();
        const nextGrowth = { ...latestEvo.growthByPetId };
        const nextMuts = { ...latestEvo.mutationsByPetId };
        nextGrowth[recvOffer.petId] = {
          treatsFed: recvOffer.treatsFed || 0,
          stage: computePetGrowthStage(recvOffer.treatsFed || 0),
        };
        if (recvOffer.mutationId) {
          nextMuts[recvOffer.petId] = {
            mutationId: recvOffer.mutationId,
            stampedRarityPercent: recvOffer.stampedRarityPercent || 10,
            createdAtMs: Date.now(),
          };
        }
        saveLocalPetEvolutionState({
          ...latestEvo,
          growthByPetId: nextGrowth,
          mutationsByPetId: nextMuts,
        });

        playVictoryFanfareSound();
        const recvPet = getCompanionPetById(recvOffer.petId);
        setSwapDoneMsg(`🎉 ההחלפה הושלמה! קיבלת את ${recvPet?.emoji || ''} ${recvPet?.name || 'החיה'} לבייס שלך!`);
        onTradeCompleted({ gavePetId: gaveOffer.petId, receivedPetId: recvOffer.petId });
      }
    });
    return () => unsub();
  }, [activeRoom?.tradeCode, myRole, onTradeCompleted]);

  const handleCreateTrade = async () => {
    const offer = buildMyOffer();
    if (!offer) {
      setErrorMsg('בחר קודם חיה מהבייס שלך להציע להחלפה');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const room = await createPetTradeRoom({ hostUid: myUid, hostName: myName, hostOffer: offer });
      if (!room) {
        setErrorMsg('שירות ההחלפה לא זמין כרגע');
      } else {
        setMyRole('host');
        setActiveRoom(room);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleJoinTrade = async () => {
    const offer = buildMyOffer();
    if (!offer) {
      setErrorMsg('בחר קודם חיה מהבייס שלך להציע תמורתה');
      return;
    }
    if (joinCode.trim().length < 4) {
      setErrorMsg('הכנס קוד החלפה בן 6 תווים מהחבר');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await joinPetTradeRoom({
        tradeCode: joinCode,
        guestUid: myUid,
        guestName: myName,
        guestOffer: offer,
      });
      if (!res.ok || !res.room) {
        setErrorMsg(res.error || 'לא ניתן להצטרף להחלפה');
      } else {
        setMyRole('guest');
        setActiveRoom(res.room);
      }
    } finally {
      setBusy(false);
    }
  };

  const shareOnWhatsApp = () => {
    if (!activeRoom) return;
    const pet = getCompanionPetById(activeRoom.hostOffer.petId);
    const text = `🤝 בוא נעשה טרייד ב-MySpace!\nאני מציע: ${pet?.emoji || ''} ${pet?.name || 'חיה'}\nקוד ההחלפה: ${activeRoom.tradeCode}\nכנס לכאן: https://smart-share-tvwn-delta.vercel.app`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const myConfirmed = myRole === 'host' ? Boolean(activeRoom?.hostConfirmed) : Boolean(activeRoom?.guestConfirmed);

  return (
    <div
      dir="rtl"
      onClick={(e) => {
        e.stopPropagation();
        if (!busy) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000140,
        background: 'rgba(2, 6, 23, 0.88)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '440px',
          maxHeight: '88dvh',
          overflowY: 'auto',
          borderRadius: '26px',
          background: 'linear-gradient(155deg, #0f172a, #1e1b4b)',
          border: '2px solid #38bdf8',
          boxShadow: '0 24px 60px rgba(0,0,0,0.72)',
          padding: '18px',
          color: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#7dd3fc' }}>
            🤝 טרייד חיות ומוטציות (1-על-1)
          </div>
          <button
            type="button"
            onClick={() => {
              if (activeRoom && activeRoom.status === 'open') {
                void cancelPetTradeRoom(activeRoom.tradeCode);
              }
              onClose();
            }}
            style={{
              width: '30px',
              height: '30px',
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

        {swapDoneMsg ? (
          <div style={{ textAlign: 'center', padding: '18px 8px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ fontSize: '3.2rem' }}>🎉🤝</div>
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#86efac' }}>{swapDoneMsg}</div>
            <button
              type="button"
              onClick={onClose}
              style={{
                border: 'none',
                borderRadius: '14px',
                padding: '11px',
                background: 'linear-gradient(135deg, #10b981, #059669)',
                color: '#ffffff',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              🏛️ חזור לבייס שלי
            </button>
          </div>
        ) : activeRoom ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div
              style={{
                background: 'rgba(56,189,248,0.14)',
                border: '1.5px solid #38bdf8',
                borderRadius: '14px',
                padding: '10px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: '0.7rem', color: '#bae6fd', fontWeight: 800 }}>קוד ההחלפה לחבר:</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 900, letterSpacing: '3px', color: '#fde047' }}>
                  {activeRoom.tradeCode}
                </div>
              </div>
              <button
                type="button"
                onClick={shareOnWhatsApp}
                style={{
                  border: 'none',
                  borderRadius: '12px',
                  padding: '8px 12px',
                  background: '#16a34a',
                  color: '#ffffff',
                  fontSize: '0.76rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                💬 שלח בוואטסאפ
              </button>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <OfferCard
                title={`👤 ${activeRoom.hostName}`}
                offer={activeRoom.hostOffer}
                confirmed={activeRoom.hostConfirmed}
              />
              <OfferCard
                title={activeRoom.guestName ? `👤 ${activeRoom.guestName}` : '👤 החבר'}
                offer={activeRoom.guestOffer}
                confirmed={activeRoom.guestConfirmed}
              />
            </div>

            {activeRoom.status === 'cancelled' ? (
              <div style={{ textAlign: 'center', color: '#fca5a5', fontWeight: 900, fontSize: '0.84rem' }}>
                ❌ ההחלפה בוטלה
              </div>
            ) : (
              <button
                type="button"
                disabled={!activeRoom.guestOffer}
                onClick={() => {
                  if (!myRole || !activeRoom.guestOffer) return;
                  playUiTapSound();
                  void togglePetTradeConfirm({
                    tradeCode: activeRoom.tradeCode,
                    role: myRole,
                    confirmed: !myConfirmed,
                  });
                }}
                style={{
                  border: 'none',
                  borderRadius: '16px',
                  padding: '12px',
                  background: !activeRoom.guestOffer
                    ? 'rgba(71,85,105,0.6)'
                    : myConfirmed
                      ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                      : 'linear-gradient(135deg, #10b981, #059669)',
                  color: '#ffffff',
                  fontSize: '0.92rem',
                  fontWeight: 900,
                  cursor: activeRoom.guestOffer ? 'pointer' : 'not-allowed',
                }}
              >
                {!activeRoom.guestOffer
                  ? '⏳ ממתין שהחבר יצטרף עם הקוד...'
                  : myConfirmed
                    ? '⏳ אישרת! ממתין לאישור החבר (לחץ לביטול)'
                    : '✅ אני מאשר את ההחלפה!'}
              </button>
            )}
          </div>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
              <button
                type="button"
                onClick={() => {
                  playUiTapSound();
                  setMode('create');
                  setErrorMsg('');
                }}
                style={{
                  borderRadius: '12px',
                  padding: '8px',
                  border: mode === 'create' ? '2px solid #38bdf8' : '1px solid rgba(255,255,255,0.16)',
                  background: mode === 'create' ? 'rgba(56,189,248,0.22)' : 'rgba(255,255,255,0.05)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                📤 צור הצעת החלפה
              </button>
              <button
                type="button"
                onClick={() => {
                  playUiTapSound();
                  setMode('join');
                  setErrorMsg('');
                }}
                style={{
                  borderRadius: '12px',
                  padding: '8px',
                  border: mode === 'join' ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.16)',
                  background: mode === 'join' ? 'rgba(250,204,21,0.2)' : 'rgba(255,255,255,0.05)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                📥 הצטרף עם קוד
              </button>
            </div>

            {mode === 'join' && (
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="הכנס קוד החלפה מהחבר (6 תווים)..."
                style={{
                  width: '100%',
                  borderRadius: '12px',
                  border: '1.5px solid #facc15',
                  background: 'rgba(2,6,23,0.8)',
                  color: '#fde047',
                  padding: '10px 12px',
                  fontSize: '1rem',
                  fontWeight: 900,
                  letterSpacing: '3px',
                  textAlign: 'center',
                  outline: 'none',
                }}
              />
            )}

            <div style={{ fontSize: '0.76rem', color: '#cbd5e1', fontWeight: 800 }}>
              בחר איזו חיה (או מוטציה) אתה מציע להחלפה:
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {ownedPetIds.map((pid) => {
                const pDef = getCompanionPetById(pid);
                if (!pDef) return null;
                const mut = evoNow.mutationsByPetId[pid];
                const mutDef = mut ? getPetMutationById(mut.mutationId) : null;
                const sel = selectedPetId === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => {
                      playUiTapSound();
                      setSelectedPetId(pid);
                    }}
                    style={{
                      border: sel ? '2px solid #facc15' : '1px solid rgba(255,255,255,0.2)',
                      borderRadius: '12px',
                      padding: '6px 10px',
                      background: sel ? 'rgba(56,189,248,0.28)' : 'rgba(15,23,42,0.75)',
                      color: '#ffffff',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {pDef.emoji} {pDef.name} {mutDef ? `• ${mutDef.name}` : ''}
                  </button>
                );
              })}
            </div>

            {errorMsg && (
              <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#fca5a5' }}>⚠️ {errorMsg}</div>
            )}

            <button
              type="button"
              disabled={busy || !selectedPetId}
              onClick={mode === 'create' ? handleCreateTrade : handleJoinTrade}
              style={{
                border: 'none',
                borderRadius: '16px',
                padding: '12px',
                background: 'linear-gradient(135deg, #38bdf8, #2563eb)',
                color: '#ffffff',
                fontSize: '0.92rem',
                fontWeight: 900,
                cursor: busy ? 'wait' : 'pointer',
              }}
            >
              {busy
                ? '⏳ מתחבר...'
                : mode === 'create'
                  ? '🤝 פתח חדר החלפה וקבל קוד'
                  : '🤝 הצטרף להחלפה עם החבר'}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
