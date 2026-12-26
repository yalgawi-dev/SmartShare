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
  playerDisplayName?: string;
  fallbackXp?: number;
  fallbackWins?: number;
  isParent: boolean;
  gradeBand: KidsGradeBand;
  equippedHeroId?: string;
  globalOptIn: boolean;
  onParentToggleGlobalOptIn?: (enabled: boolean) => Promise<void>;
  onClose: () => void;
}

interface DisplayLeaderboardRow extends KidsLeaderboardProfile {
  isBot?: boolean;
}

// Transparent Training League Bots (explicitly badged `🤖 בוט` — Rule 9 & 11!)
// Automatically displaced as real kids join the grade league so the Top-10 is NEVER an empty box!
const TRAINING_LEAGUE_BOTS: Array<{
  uid: string;
  gamerTag: string;
  heroId: string;
  weeklyXp: number;
  winsThisWeek: number;
  bestWordMatchScore: number;
}> = [
  { uid: 'bot_1', gamerTag: 'DragonKing_IL', heroId: 'hero-dragon', weeklyXp: 640, winsThisWeek: 9, bestWordMatchScore: 280 },
  { uid: 'bot_2', gamerTag: 'CyberNinja_99', heroId: 'hero-ninja', weeklyXp: 510, winsThisWeek: 7, bestWordMatchScore: 240 },
  { uid: 'bot_3', gamerTag: 'GalaxyHero_7', heroId: 'hero-galaxy', weeklyXp: 420, winsThisWeek: 6, bestWordMatchScore: 210 },
  { uid: 'bot_4', gamerTag: 'PhoenixStar_22', heroId: 'hero-phoenix', weeklyXp: 340, winsThisWeek: 5, bestWordMatchScore: 190 },
  { uid: 'bot_5', gamerTag: 'TurboRobo_88', heroId: 'hero-robo', weeklyXp: 270, winsThisWeek: 4, bestWordMatchScore: 165 },
  { uid: 'bot_6', gamerTag: 'ShadowFox_15', heroId: 'hero-shadow', weeklyXp: 210, winsThisWeek: 3, bestWordMatchScore: 145 },
  { uid: 'bot_7', gamerTag: 'AstroWiz_42', heroId: 'hero-astro', weeklyXp: 155, winsThisWeek: 2, bestWordMatchScore: 120 },
  { uid: 'bot_8', gamerTag: 'TitanBlade_11', heroId: 'hero-titan', weeklyXp: 105, winsThisWeek: 2, bestWordMatchScore: 95 },
  { uid: 'bot_9', gamerTag: 'RoyalSpark_5', heroId: 'hero-king', weeklyXp: 65, winsThisWeek: 1, bestWordMatchScore: 70 },
  { uid: 'bot_10', gamerTag: 'PixelWizard_3', heroId: 'hero-wizard', weeklyXp: 35, winsThisWeek: 1, bestWordMatchScore: 50 },
];

export const CalendarKidsLeaderboardModal: React.FC<CalendarKidsLeaderboardModalProps> = ({
  userId,
  playerDisplayName,
  fallbackXp = 0,
  fallbackWins = 0,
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
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#94a3b8' }}>
                    {isParent && playerDisplayName
                      ? `🎮 שם הגיימר של ${playerDisplayName} בטבלה הארצית:`
                      : '🎮 שם הגיימר שלך בטבלה הארצית (פרטיות מלאה):'}
                  </div>
                  <div dir="ltr" style={{ fontSize: '0.98rem', fontWeight: 900, color: '#fde047', textAlign: 'right' }}>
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
                    padding: '5px 11px',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  ✏️ בחר כינוי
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
              {/* Compact, clean Hebrew Parental Approval Strip (100% App Store / Google Play compliant, zero broken RTL!) */}
              {!globalOptIn && (
                <div
                  style={{
                    flexShrink: 0,
                    background: 'rgba(250, 204, 21, 0.13)',
                    border: '1.5px solid rgba(250, 204, 21, 0.45)',
                    borderRadius: '14px',
                    padding: '0.68rem 0.8rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#fde047' }}>
                    🛡️ אישור הורה להצגת {playerDisplayName || 'הילד'} בטבלה הארצית
                  </div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#fef9c3', lineHeight: 1.45 }}>
                    רק שם הגיימר (<span dir="ltr">{myProfile?.gamerTag}</span>) והסקין ה־3D יוצגו — ללא שם מלא, ללא תמונה אישית וללא צ׳אט.
                  </div>
                  {isParent && onParentToggleGlobalOptIn ? (
                    <button
                      type="button"
                      disabled={togglingOptIn}
                      onClick={() => void handleToggleGlobal(true)}
                      style={{
                        border: 'none',
                        borderBottom: '3px solid #15803d',
                        borderRadius: '11px',
                        padding: '0.52rem 0.9rem',
                        background: 'linear-gradient(135deg, #22c55e, #16a34a)',
                        color: '#ffffff',
                        fontSize: '0.8rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      {togglingOptIn ? 'מאשר...' : `✅ אשר השתתפות של ${playerDisplayName || 'הילד'} בטופ-10`}
                    </button>
                  ) : (
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#cbd5e1' }}>
                      בקש מההורה ללחוץ כאן פעם אחת כדי להופיע בטבלה הארצית!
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
                    padding: '0.42rem 0.7rem',
                    borderRadius: '12px',
                    background: 'rgba(34, 197, 94, 0.14)',
                    border: '1px solid rgba(34, 197, 94, 0.35)',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    color: '#86efac',
                  }}
                >
                  <span>✅ {playerDisplayName || 'הילד'} משתתף בטבלה הארצית (בכינוי אנונימי)</span>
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

              {/* Live Roblox 3D Podium + My Rank Card + Full Top-10 List */}
              {(() => {
                const effectiveMyXp = Math.max(Number(myProfile?.weeklyXp || 0), Number(fallbackXp || 0));
                const effectiveMyWins = Math.max(Number(myProfile?.winsThisWeek || 0), Number(fallbackWins || 0));

                const realRows: DisplayLeaderboardRow[] = top10.map((p) =>
                  p.uid === userId
                    ? { ...p, weeklyXp: Math.max(p.weeklyXp, effectiveMyXp), winsThisWeek: Math.max(p.winsThisWeek, effectiveMyWins) }
                    : p
                );

                // Always include the child's own card in the live ranking view so they immediately see where they stand!
                if (myProfile && !realRows.some((r) => r.uid === userId)) {
                  realRows.push({
                    ...myProfile,
                    weeklyXp: effectiveMyXp,
                    winsThisWeek: effectiveMyWins,
                  });
                }

                // Fill remaining slots up to 10 with transparently badged 🤖 Training Bots until real kids displace them
                const combined: DisplayLeaderboardRow[] = [...realRows];
                for (const bot of TRAINING_LEAGUE_BOTS) {
                  if (combined.length >= 10) break;
                  combined.push({
                    uid: bot.uid,
                    gamerTag: bot.gamerTag,
                    heroId: bot.heroId,
                    gradeBand,
                    weekKey: myProfile?.weekKey || '',
                    weeklyXp: bot.weeklyXp,
                    allTimeXp: bot.weeklyXp,
                    winsThisWeek: bot.winsThisWeek,
                    bestWordMatchScore: bot.bestWordMatchScore,
                    bestSpellingStreak: 0,
                    cheersCount: 0,
                    globalOptIn: true,
                    friendCode: '',
                    friendUids: [],
                    updatedAt: '',
                    isBot: true,
                  });
                }

                combined.sort((a, b) => {
                  if (b.weeklyXp !== a.weeklyXp) return b.weeklyXp - a.weeklyXp;
                  return b.winsThisWeek - a.winsThisWeek;
                });

                const displayTop10 = combined.slice(0, 10);
                const myRankIdx = combined.findIndex((r) => r.uid === userId);
                const myRank = myRankIdx >= 0 ? myRankIdx + 1 : displayTop10.length + 1;
                const playerAbove = myRankIdx > 0 ? combined[myRankIdx - 1] : null;
                const xpGap = playerAbove ? Math.max(1, playerAbove.weeklyXp - effectiveMyXp + 1) : 0;
                const podium = [displayTop10[1], displayTop10[0], displayTop10[2]].filter(Boolean);

                return (
                  <>
                    {/* My Live Standing Banner (Always Visible — Zero Confusion!) */}
                    <div
                      style={{
                        flexShrink: 0,
                        background: 'linear-gradient(135deg, rgba(59,130,246,0.28), rgba(124,58,237,0.28))',
                        border: '1.5px solid rgba(96,165,250,0.65)',
                        borderRadius: '16px',
                        padding: '0.68rem 0.85rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#ffffff' }}>
                          {myRank === 1
                            ? `👑 ${playerDisplayName || 'אתה'} במקום #1 בישראל!`
                            : `🎯 המיקום של ${playerDisplayName || 'שלך'}: #${myRank} מתוך ${combined.length}`}
                        </div>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#bfdbfe', marginTop: '2px' }}>
                          {myRank === 1
                            ? 'מוביל את הטבלה השבוע! המשך לשחק כדי לשמור על הכתר 🔥'
                            : `עוד ${xpGap} ⭐ בלבד לעקוף את ${playerAbove?.gamerTag} (מקום #${myRank - 1})!`}
                        </div>
                      </div>
                      <div style={{ textAlign: 'center', flexShrink: 0 }}>
                        <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#fde047' }}>{effectiveMyXp} ⭐</div>
                        <div style={{ fontSize: '0.65rem', color: '#cbd5e1', fontWeight: 800 }}>🏆 {effectiveMyWins} ניצחונות</div>
                      </div>
                    </div>

                    {/* Roblox 3D Top-3 Podium */}
                    {podium.length === 3 && (
                      <div
                        style={{
                          flexShrink: 0,
                          display: 'grid',
                          gridTemplateColumns: '1fr 1.15fr 1fr',
                          alignItems: 'flex-end',
                          gap: '0.45rem',
                          padding: '0.5rem 0.2rem 0.2rem',
                        }}
                      >
                        {[
                          { row: displayTop10[1], rank: 2, medal: '🥈', h: 102, border: '#cbd5e1', bg: 'rgba(148,163,184,0.18)' },
                          { row: displayTop10[0], rank: 1, medal: '🥇', h: 122, border: '#facc15', bg: 'rgba(250,204,21,0.22)' },
                          { row: displayTop10[2], rank: 3, medal: '🥉', h: 94, border: '#f97316', bg: 'rgba(249,115,22,0.18)' },
                        ].map((slot) => {
                          const hDef = getArenaHeroById(slot.row.heroId);
                          const isMeSlot = slot.row.uid === userId;
                          return (
                            <div
                              key={slot.row.uid}
                              style={{
                                minHeight: `${slot.h}px`,
                                borderRadius: '16px',
                                border: `2px solid ${isMeSlot ? '#38bdf8' : slot.border}`,
                                background: slot.bg,
                                padding: '0.45rem 0.3rem',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '3px',
                                textAlign: 'center',
                              }}
                            >
                              <div style={{ fontSize: '0.95rem', lineHeight: 1 }}>{slot.medal}</div>
                              <img
                                src={hDef.imageUrl}
                                alt={slot.row.gamerTag}
                                style={{
                                  width: slot.rank === 1 ? '48px' : '40px',
                                  height: slot.rank === 1 ? '48px' : '40px',
                                  borderRadius: '12px',
                                  objectFit: 'cover',
                                  border: `2px solid ${slot.border}`,
                                }}
                              />
                              <div
                                dir="ltr"
                                style={{
                                  fontSize: '0.68rem',
                                  fontWeight: 900,
                                  color: '#ffffff',
                                  maxWidth: '100%',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {slot.row.gamerTag}
                              </div>
                              <div style={{ fontSize: '0.74rem', fontWeight: 900, color: '#fde047' }}>
                                {slot.row.weeklyXp} ⭐
                              </div>
                              {slot.row.isBot && (
                                <span style={{ fontSize: '0.58rem', fontWeight: 800, color: '#94a3b8' }}>🤖 בוט</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Full Top-10 List */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                      {displayTop10.map((player, idx) => (
                        <div key={player.uid} style={{ position: 'relative' }}>
                          {renderRow(player, idx)}
                          {player.isBot && (
                            <span
                              style={{
                                position: 'absolute',
                                top: '6px',
                                left: '8px',
                                fontSize: '0.58rem',
                                fontWeight: 800,
                                color: '#94a3b8',
                                background: 'rgba(15,23,42,0.75)',
                                padding: '1px 6px',
                                borderRadius: '999px',
                                pointerEvents: 'none',
                              }}
                            >
                              🤖 בוט אימון
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                );
              })()}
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
