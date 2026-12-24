'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { GRADE_BAND_META, KidsGradeBand } from '@/utils/kidsStudyEngine';
import { getArenaHeroById } from '@/utils/kidsArenaCatalog';
import {
  connectFriendByCode,
  ensureKidsLeaderboardProfile,
  fetchFriendsLeaderboard,
  fetchWeeklyTop10Leaderboard,
  KidsLeaderboardProfile,
  SAFE_GAMER_TAG_PRESETS,
  sendSafeEmojiCheer,
  updateKidsLeaderboardProfile,
} from '@/services/kidsLeaderboardService';
import { playUiTapSound, playXpCoinSound, unlockKidsAudio } from '@/utils/kidsSoundEngine';

interface CalendarKidsLeaderboardModalProps {
  userId: string;
  isParent: boolean;
  gradeBand: KidsGradeBand;
  equippedHeroId?: string;
  globalOptIn: boolean;
  onParentToggleGlobalOptIn?: (enabled: boolean) => Promise<void>;
  onClose: () => void;
}

export const CalendarKidsLeaderboardModal: React.FC<CalendarKidsLeaderboardModalProps> = ({
  userId,
  isParent,
  gradeBand,
  equippedHeroId = 'cyber_ninja',
  globalOptIn,
  onParentToggleGlobalOptIn,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'global' | 'friends'>('global');
  const [myProfile, setMyProfile] = useState<KidsLeaderboardProfile | null>(null);
  const [top10, setTop10] = useState<KidsLeaderboardProfile[]>([]);
  const [friendsBoard, setFriendsBoard] = useState<KidsLeaderboardProfile[]>([]);
  const [loading, setLoading] = useState(true);

  // Safe GamerTag Editor
  const [editingTag, setEditingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [savingTag, setSavingTag] = useState(false);

  // Friend Invite Code Input
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [connectingFriend, setConnectingFriend] = useState(false);
  const [friendStatus, setFriendStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [cheeredUids, setCheeredUids] = useState<Set<string>>(new Set());
  const [togglingOptIn, setTogglingOptIn] = useState(false);

  const loadAll = async (optInOverride?: boolean) => {
    setLoading(true);
    try {
      const effectiveOptIn = typeof optInOverride === 'boolean' ? optInOverride : globalOptIn;
      const profile = await ensureKidsLeaderboardProfile(userId, {
        gradeBand,
        heroId: equippedHeroId,
        globalOptIn: effectiveOptIn,
      });
      setMyProfile(profile);
      setTagDraft(profile.gamerTag);

      const [globalList, friendsList] = await Promise.all([
        fetchWeeklyTop10Leaderboard(gradeBand),
        fetchFriendsLeaderboard(profile),
      ]);
      setTop10(globalList);
      setFriendsBoard(friendsList);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, gradeBand, equippedHeroId, globalOptIn]);

  const handleSaveTag = async (customVal?: string) => {
    const val = (customVal ?? tagDraft).trim();
    if (!val || savingTag) return;
    setSavingTag(true);
    try {
      await updateKidsLeaderboardProfile(userId, { gamerTag: val });
      setEditingTag(false);
      await loadAll();
    } finally {
      setSavingTag(false);
    }
  };

  const handleToggleGlobal = async (next: boolean) => {
    if (!onParentToggleGlobalOptIn || togglingOptIn) return;
    setTogglingOptIn(true);
    try {
      await onParentToggleGlobalOptIn(next);
      await updateKidsLeaderboardProfile(userId, { globalOptIn: next });
      await loadAll(next);
    } finally {
      setTogglingOptIn(false);
    }
  };

  const handleConnectFriend = async () => {
    if (!friendCodeInput.trim() || connectingFriend) return;
    setConnectingFriend(true);
    setFriendStatus(null);
    try {
      const res = await connectFriendByCode(userId, friendCodeInput);
      setFriendStatus({ ok: res.ok, text: res.message });
      if (res.ok) {
        playXpCoinSound(true);
        setFriendCodeInput('');
        await loadAll();
      }
    } finally {
      setConnectingFriend(false);
    }
  };

  const handleShareWhatsAppInvite = () => {
    if (!myProfile) return;
    const url = 'https://smart-share-tvwn-delta.vercel.app/calendar';
    const msg = `🏆 בוא להתחרות מולי באתגר האנגלית וזירת הקרב!\nהכינוי שלי: ${myProfile.gamerTag}\nקוד החבר שלי: ${myProfile.friendCode}\nהיכנס לליגה השבועית: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleCopyFriendCode = async () => {
    if (!myProfile) return;
    try {
      await navigator.clipboard.writeText(myProfile.friendCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleCheer = (targetUid: string) => {
    if (cheeredUids.has(targetUid) || targetUid === userId) return;
    unlockKidsAudio();
    playXpCoinSound(false);
    setCheeredUids((prev) => new Set(prev).add(targetUid));
    void sendSafeEmojiCheer(targetUid);
    setTop10((prev) =>
      prev.map((p) => (p.uid === targetUid ? { ...p, cheersCount: (p.cheersCount || 0) + 1 } : p))
    );
    setFriendsBoard((prev) =>
      prev.map((p) => (p.uid === targetUid ? { ...p, cheersCount: (p.cheersCount || 0) + 1 } : p))
    );
  };

  const renderRow = (player: KidsLeaderboardProfile, idx: number) => {
    const isMe = player.uid === userId;
    const hero = getArenaHeroById(player.heroId);
    const rankBadge = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
    const alreadyCheered = cheeredUids.has(player.uid);

    return (
      <div
        key={player.uid}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          padding: '0.6rem 0.75rem',
          borderRadius: '15px',
          background: isMe
            ? 'linear-gradient(135deg, rgba(59,130,246,0.28), rgba(124,58,237,0.28))'
            : idx === 0
              ? 'linear-gradient(135deg, rgba(250,204,21,0.22), rgba(249,115,22,0.16))'
              : 'rgba(30, 41, 59, 0.8)',
          border: isMe
            ? '1.5px solid #60a5fa'
            : idx === 0
              ? '1.5px solid rgba(250, 204, 21, 0.65)'
              : '1px solid rgba(148, 163, 184, 0.18)',
        }}
      >
        <div
          style={{
            width: '30px',
            textAlign: 'center',
            fontSize: idx < 3 ? '1.25rem' : '0.84rem',
            fontWeight: 900,
            color: idx === 0 ? '#fde047' : '#cbd5e1',
            flexShrink: 0,
          }}
        >
          {rankBadge}
        </div>

        <div
          style={{
            width: '40px',
            height: '40px',
            borderRadius: '12px',
            overflow: 'hidden',
            border: `2px solid ${hero.accentColor || '#60a5fa'}`,
            background: '#0f172a',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {hero.imageUrl ? (
            <img
              src={hero.imageUrl}
              alt={hero.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <span style={{ fontSize: '1.25rem' }}>🦸</span>
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
            <span
              dir="ltr"
              style={{
                fontSize: '0.88rem',
                fontWeight: 900,
                color: '#ffffff',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {player.gamerTag}
            </span>
            {isMe && (
              <span
                style={{
                  fontSize: '0.62rem',
                  fontWeight: 900,
                  padding: '1px 6px',
                  borderRadius: '999px',
                  background: '#3b82f6',
                  color: '#ffffff',
                }}
              >
                אתה
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#94a3b8' }}>
            🔥 שיא מילים: {player.bestWordMatchScore} • 🏆 {player.winsThisWeek} ניצחונות • 👏 {player.cheersCount || 0}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '3px', flexShrink: 0 }}>
          <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#fde047' }}>
            {player.weeklyXp} ⭐
          </div>
          {!isMe && (
            <button
              type="button"
              disabled={alreadyCheered}
              onClick={() => handleCheer(player.uid)}
              title="שלח עידוד (ללא צ'אט)"
              style={{
                border: 'none',
                borderRadius: '999px',
                padding: '2px 8px',
                background: alreadyCheered ? 'rgba(34,197,94,0.25)' : 'rgba(255,255,255,0.12)',
                color: alreadyCheered ? '#86efac' : '#fde047',
                fontSize: '0.66rem',
                fontWeight: 800,
                cursor: alreadyCheered ? 'default' : 'pointer',
              }}
            >
              {alreadyCheered ? '🔥 עודדת!' : '👏 עודד'}
            </button>
          )}
        </div>
      </div>
    );
  };

  const modalNode = (
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000064,
        background: 'rgba(2, 6, 23, 0.78)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '540px',
          height: '92dvh',
          background: 'linear-gradient(180deg, #1e1b4b 0%, #0f172a 32%, #020617 100%)',
          borderRadius: '26px 26px 0 0',
          border: '1.5px solid rgba(250, 204, 21, 0.35)',
          boxShadow: '0 -14px 48px rgba(0,0,0,0.65)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Heebo", sans-serif',
          color: '#ffffff',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '0.85rem 1rem 0.75rem',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.45rem' }}>🏆</span>
              <div>
                <div style={{ fontSize: '1.05rem', fontWeight: 900 }}>ליגת האלופים השבועית</div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#cbd5e1' }}>
                  שכבת {GRADE_BAND_META[gradeBand]?.label || 'ה׳–ו׳'} • מתאפס כל יום ראשון 👑
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(255,255,255,0.1)',
                color: '#ffffff',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>

          {/* 2 Tabs: Top-10 Global vs Friends */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.4rem',
              background: 'rgba(2,6,23,0.45)',
              padding: '4px',
              borderRadius: '14px',
            }}
          >
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                setActiveTab('global');
              }}
              style={{
                border: 'none',
                borderRadius: '11px',
                padding: '0.52rem',
                background: activeTab === 'global' ? 'linear-gradient(135deg, #f59e0b, #ea580c)' : 'transparent',
                color: activeTab === 'global' ? '#ffffff' : '#94a3b8',
                fontSize: '0.8rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              🌍 טופ 10 השבוע
            </button>
            <button
              type="button"
              onClick={() => {
                playUiTapSound();
                setActiveTab('friends');
              }}
              style={{
                border: 'none',
                borderRadius: '11px',
                padding: '0.52rem',
                background: activeTab === 'friends' ? 'linear-gradient(135deg, #4f46e5, #007AFF)' : 'transparent',
                color: activeTab === 'friends' ? '#ffffff' : '#94a3b8',
                fontSize: '0.8rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              👥 החברים שלי ({Math.max(0, friendsBoard.length - 1)})
            </button>
          </div>
        </div>

        {/* Body */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '0.85rem 1rem max(1.6rem, env(safe-area-inset-bottom))',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          {/* My Anonymous GamerTag Card (Zero PII — App Store / Google Play Compliant!) */}
          {myProfile && (
            <div
              style={{
                flexShrink: 0,
                background: 'rgba(30, 41, 59, 0.85)',
                border: '1px solid rgba(148, 163, 184, 0.25)',
                borderRadius: '16px',
                padding: '0.75rem 0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#94a3b8' }}>
                    🛡️ כינוי המשחק האנונימי שלך (ללא שם מלא או תמונה אמיתית):
                  </div>
                  <div dir="ltr" style={{ fontSize: '0.95rem', fontWeight: 900, color: '#fde047', textAlign: 'right' }}>
                    {myProfile.gamerTag}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingTag((v) => !v)}
                  style={{
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: 'rgba(255,255,255,0.08)',
                    color: '#e2e8f0',
                    borderRadius: '10px',
                    padding: '4px 10px',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  ✏️ שנה כינוי
                </button>
              </div>

              {editingTag && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={18}
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      placeholder="DragonFire_99"
                      style={{
                        flex: 1,
                        padding: '0.45rem 0.65rem',
                        borderRadius: '10px',
                        border: '1px solid #60a5fa',
                        background: '#0f172a',
                        color: '#ffffff',
                        fontSize: '0.84rem',
                        fontWeight: 800,
                      }}
                    />
                    <button
                      type="button"
                      disabled={savingTag}
                      onClick={() => void handleSaveTag()}
                      style={{
                        border: 'none',
                        borderRadius: '10px',
                        padding: '0 0.9rem',
                        background: '#22c55e',
                        color: '#ffffff',
                        fontSize: '0.78rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      שמור
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                    {SAFE_GAMER_TAG_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => void handleSaveTag(`${preset}_${Math.floor(10 + Math.random() * 89)}`)}
                        style={{
                          border: '1px solid rgba(148,163,184,0.3)',
                          background: 'rgba(15,23,42,0.8)',
                          color: '#cbd5e1',
                          borderRadius: '999px',
                          padding: '2px 8px',
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {loading ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8', fontWeight: 800 }}>
              ⏳ טוען את טבלת האלופים...
            </div>
          ) : activeTab === 'global' ? (
            <>
              {/* Parental Gate Banner (COPPA / Apple App Store / Google Play Families Compliance!) */}
              {!globalOptIn && (
                <div
                  style={{
                    flexShrink: 0,
                    background: 'rgba(250, 204, 21, 0.14)',
                    border: '1.5px solid rgba(250, 204, 21, 0.45)',
                    borderRadius: '16px',
                    padding: '0.8rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#fde047' }}>
                    🛡️ הגנת פרטיות להורים (תקן Google Play &amp; App Store)
                  </div>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#fef9c3', lineHeight: 1.5 }}>
                    כדי שהכינוי האנונימי (<span dir="ltr">{myProfile?.gamerTag}</span>) יופיע בטבלת 10 האלופים העולמית
                    (ללא שם אמיתי, ללא תמונה וללא צ׳אט!), ההורה צריך לאשר זאת בלחיצה אחת.
                  </div>
                  {isParent && onParentToggleGlobalOptIn ? (
                    <button
                      type="button"
                      disabled={togglingOptIn}
                      onClick={() => void handleToggleGlobal(true)}
                      style={{
                        border: 'none',
                        borderRadius: '11px',
                        padding: '0.55rem 0.9rem',
                        background: 'linear-gradient(135deg, #16a34a, #059669)',
                        color: '#ffffff',
                        fontSize: '0.8rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      {togglingOptIn ? 'מאשר...' : '✅ אשר השתתפות בטופ 10 העולמי (אנונימי בלבד)'}
                    </button>
                  ) : (
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#cbd5e1' }}>
                      בקש מההורה לאשר את ההשתתפות בליגה העולמית דרך הגדרות היומן או מהמסך הזה!
                    </div>
                  )}
                </div>
              )}

              {globalOptIn && isParent && onParentToggleGlobalOptIn && (
                <div
                  style={{
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.45rem 0.7rem',
                    borderRadius: '12px',
                    background: 'rgba(34, 197, 94, 0.14)',
                    border: '1px solid rgba(34, 197, 94, 0.35)',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    color: '#86efac',
                  }}
                >
                  <span>✅ השתתפות אנונימית בליגה העולמית פעילה</span>
                  <button
                    type="button"
                    disabled={togglingOptIn}
                    onClick={() => void handleToggleGlobal(false)}
                    style={{
                      border: '1px solid rgba(255,255,255,0.25)',
                      background: 'transparent',
                      color: '#fca5a5',
                      borderRadius: '8px',
                      padding: '2px 8px',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    כבה
                  </button>
                </div>
              )}

              {top10.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '1.8rem 1rem',
                    borderRadius: '16px',
                    background: 'rgba(30,41,59,0.55)',
                    color: '#cbd5e1',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    lineHeight: 1.5,
                  }}
                >
                  🚀 הליגה השבועית של {GRADE_BAND_META[gradeBand]?.label} ממש נפתחה!
                  <br />
                  שחק זירת קרב, חיבור מילים או הכתבה כדי לתפוס את המקום ה-🥇 הראשון!
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.48rem' }}>
                  {top10.map((player, idx) => renderRow(player, idx))}
                </div>
              )}
            </>
          ) : (
            /* FRIENDS INVITE & HEAD-TO-HEAD TAB */
            <>
              {myProfile && (
                <div
                  style={{
                    flexShrink: 0,
                    background: 'linear-gradient(135deg, rgba(79,70,229,0.28), rgba(0,122,255,0.22))',
                    border: '1.5px solid rgba(96, 165, 250, 0.45)',
                    borderRadius: '18px',
                    padding: '0.85rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.6rem',
                  }}
                >
                  <div style={{ fontSize: '0.86rem', fontWeight: 900 }}>
                    🤝 הזמן חבר מהכיתה להתחרות מולי!
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: 'rgba(2,6,23,0.5)',
                      borderRadius: '12px',
                      padding: '0.55rem 0.85rem',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.66rem', color: '#94a3b8', fontWeight: 700 }}>קוד החבר שלך:</div>
                      <div dir="ltr" style={{ fontSize: '1.25rem', fontWeight: 900, letterSpacing: '3px', color: '#fde047' }}>
                        {myProfile.friendCode}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        onClick={() => void handleCopyFriendCode()}
                        style={{
                          border: '1px solid rgba(255,255,255,0.25)',
                          background: 'rgba(255,255,255,0.1)',
                          color: '#ffffff',
                          borderRadius: '10px',
                          padding: '0.45rem 0.7rem',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {copiedCode ? '✓ הועתק' : '🔗 העתק'}
                      </button>
                      <button
                        type="button"
                        onClick={handleShareWhatsAppInvite}
                        style={{
                          border: 'none',
                          background: '#22c55e',
                          color: '#ffffff',
                          borderRadius: '10px',
                          padding: '0.45rem 0.75rem',
                          fontSize: '0.74rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        📲 WhatsApp
                      </button>
                    </div>
                  </div>

                  {/* Enter Friend Code */}
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={8}
                      placeholder="הכנס קוד של חבר (למשל DRG482)"
                      value={friendCodeInput}
                      onChange={(e) => setFriendCodeInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleConnectFriend();
                      }}
                      style={{
                        flex: 1,
                        padding: '0.5rem 0.75rem',
                        borderRadius: '11px',
                        border: '1px solid rgba(148,163,184,0.4)',
                        background: 'rgba(15,23,42,0.85)',
                        color: '#ffffff',
                        fontSize: '0.84rem',
                        fontWeight: 800,
                        letterSpacing: '1px',
                      }}
                    />
                    <button
                      type="button"
                      disabled={connectingFriend || !friendCodeInput.trim()}
                      onClick={() => void handleConnectFriend()}
                      style={{
                        border: 'none',
                        borderRadius: '11px',
                        padding: '0 0.95rem',
                        background: friendCodeInput.trim() ? '#3b82f6' : '#475569',
                        color: '#ffffff',
                        fontSize: '0.8rem',
                        fontWeight: 900,
                        cursor: friendCodeInput.trim() ? 'pointer' : 'not-allowed',
                      }}
                    >
                      {connectingFriend ? '...' : '+ צרף'}
                    </button>
                  </div>

                  {friendStatus && (
                    <div
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        padding: '0.45rem 0.65rem',
                        borderRadius: '10px',
                        background: friendStatus.ok ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.2)',
                        color: friendStatus.ok ? '#86efac' : '#fca5a5',
                      }}
                    >
                      {friendStatus.text}
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.48rem' }}>
                {friendsBoard.map((player, idx) => renderRow(player, idx))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalNode, document.body);
};
