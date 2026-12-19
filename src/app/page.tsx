'use client';
import { createPortal } from 'react-dom';
import { useState, useEffect, useMemo, useRef } from 'react';
import NotificationCenterWidget from '../components/widgets/NotificationCenterWidget';

import styles from './page.module.css';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSpaces } from './context/SpacesContext';
import { resolveUserSpaceIdentity } from '../utils/partnerUtils';
import { getUnreadAlertsCount } from '../utils/spaceAlerts';
import { getSpaceUnreadSummary } from '../utils/chatUnreadUtils';
import { useAuth } from './context/AuthContext';
import { getFeatureById } from './data/features';
import AuthModal from '../components/auth/AuthModal';
import PhoneLinkEnforcer from '../components/auth/PhoneLinkEnforcer';
import WelcomeEmptyState from '../components/widgets/WelcomeEmptyState';
import AppShareModal from '../components/widgets/AppShareModal';
import PersonalInboxWidget from '../components/widgets/PersonalInboxWidget';
import ScannerModal from '../components/widgets/ScannerModal';
import { PushNotificationReminder } from '../components/widgets/PushNotificationReminder';
import InstallAppHeaderButton from '../components/InstallAppHeaderButton';
import { SpaceAnnouncementBanner } from '../components/common/SpaceAnnouncementBanner';
import { universalSearch } from '../utils/searchEngine';
import { uploadImageToStorage, db } from '@/lib/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { compressImage } from '../utils/imageOptimizer';
import { sortSpacesByUsagePriority, recordSpaceVisit, getPinnedSpaceIds, savePinnedSpaceIdsLocal } from '../utils/spaceSorting';
import VersionBadge from '../components/common/VersionBadge';
import HomeMyBookingsStrip from '../components/common/BookingEngine/HomeMyBookingsStrip';
import { getSavedSharedLinks } from '@/utils/savedSharedLinksUtils';
import { isIncomingSubmissionFolder } from '@/utils/fileShareUtils';
import { SpaceQuickMenuSheet } from '../components/dashboard/SpaceQuickMenuSheet';
import { LinkedContractsHomeSection } from '../components/widgets/Rental/LinkedContractsHomeSection';
import ConfirmModal, { type ConfirmModalProps } from '../components/common/ConfirmModal';
import { SpaceTemplatesGrid } from '../components/common/SpaceTemplatesGrid';



export default function Dashboard() {
  const router = useRouter();
  const { spaces, deleteSpace, updateSpaceTitle, updateSpaceLogo, getRoleForSpace, isLoaded: isSpacesLoaded, finalizeGuestJoin, declinePendingInvite, removeMember, globalAnnouncement } = useSpaces();
  const [confirmModalState, setConfirmModalState] = useState<Omit<ConfirmModalProps, 'onClose'> | null>(null);
  const [hasClientBookings, setHasClientBookings] = useState(false);
  const [savedLinksCount, setSavedLinksCount] = useState(0);

  useEffect(() => {
    const syncSaved = () => setSavedLinksCount(getSavedSharedLinks().length);
    syncSaved();
    window.addEventListener('myspace:saved_links_updated', syncSaved);
    return () => window.removeEventListener('myspace:saved_links_updated', syncSaved);
  }, []);

  // Optional 1-Tap Startup Preference: launch into /calendar ONCE per app session on cold boot,
  // so returning to Home (/) or (/home) from any Space or from /calendar NEVER bounces back to /calendar!
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (url.pathname === '/home') {
        sessionStorage.setItem('smartshare_calendar_boot_done', '1');
        sessionStorage.removeItem('smartshare_bypass_calendar_home');
        return;
      }
      const explicitHome = url.searchParams.get('home') === '1';
      if (explicitHome) {
        sessionStorage.setItem('smartshare_calendar_boot_done', '1');
        sessionStorage.removeItem('smartshare_bypass_calendar_home');
        url.searchParams.delete('home');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        return;
      }
      const startInCal = localStorage.getItem('smartshare_start_in_calendar') === '1';
      const alreadyBooted = sessionStorage.getItem('smartshare_calendar_boot_done') === '1';
      const bypass = sessionStorage.getItem('smartshare_bypass_calendar_home') === '1';
      if (bypass) {
        sessionStorage.removeItem('smartshare_bypass_calendar_home');
        sessionStorage.setItem('smartshare_calendar_boot_done', '1');
        return;
      }
      const hasQueryIntent = window.location.search.length > 1;
      if (startInCal && !alreadyBooted && !hasQueryIntent) {
        sessionStorage.setItem('smartshare_calendar_boot_done', '1');
        router.replace('/calendar');
      }
    } catch {}
  }, [router]);
  const { user, allUsers, isLoaded: isAuthLoaded, logout } = useAuth();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pinnedSpaceIds, setPinnedSpaceIds] = useState<string[]>(() => getPinnedSpaceIds());

  // Sync pinned spaces from user's Firestore profile across devices
  useEffect(() => {
    const cloudPinned = (user as any)?.pinnedSpaceIds;
    if (Array.isArray(cloudPinned) && cloudPinned.length > 0) {
      const merged = savePinnedSpaceIdsLocal(cloudPinned);
      setPinnedSpaceIds(merged);
    }
  }, [(user as any)?.pinnedSpaceIds]);

  const handleTogglePinSpace = async (spaceId: string) => {
    const isCurrentlyPinned = pinnedSpaceIds.includes(spaceId);
    const nextPinned = isCurrentlyPinned
      ? pinnedSpaceIds.filter((id) => id !== spaceId)
      : [spaceId, ...pinnedSpaceIds];
    const saved = savePinnedSpaceIdsLocal(nextPinned);
    setPinnedSpaceIds(saved);
    if (user?.id && !(user as any).isAnonymous) {
      try {
        await updateDoc(doc(db, 'users', user.id), { pinnedSpaceIds: saved });
      } catch (err) {
        console.warn('Failed to sync pinnedSpaceIds to cloud:', err);
      }
    }
  };
  const [isGlobalAnnouncementEditorOpen, setIsGlobalAnnouncementEditorOpen] = useState(false);
  const [editingSpaceId, setEditingSpaceId] = useState<string | null>(null);
  const [editTitleValue, setEditTitleValue] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [menuSpaceId, setMenuSpaceId] = useState<string | null>(null);
  const activeMenuSpace = useMemo(
    () => (menuSpaceId ? spaces.find((s) => s.id === menuSpaceId) || null : null),
    [menuSpaceId, spaces]
  );
  const [logoMenuOpenId, setLogoMenuOpenId] = useState<string | null>(null);
  const activeLogoSpaceIdRef = useRef<string | null>(null);
  const [showPersonalInbox, setShowPersonalInbox] = useState(false);
  const [isStandaloneScannerOpen, setIsStandaloneScannerOpen] = useState(false);
  const [standaloneScannerMode, setStandaloneScannerMode] = useState<'camera' | 'upload'>('camera');
  const [showNotifications, setShowNotifications] = useState(false);
  const unreadMessagesCount = useMemo(() => {
    return getUnreadAlertsCount(spaces, user);
  }, [spaces, user]);

  const [showShareModal, setShowShareModal] = useState(false);
  const [clientKeys, setClientKeys] = useState<Record<string, { role: string; token?: string }>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const parsed = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
        return parsed || {};
      } catch (e) {}
    }
    return {};
  });
  const [guestTokens, setGuestTokens] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const parsed = JSON.parse(localStorage.getItem('smartshare_guest_tokens') || '[]');
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) {}
    }
    return [];
  });

  useEffect(() => {
    const loadKeys = () => {
      try {
        const pKeys = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
        setClientKeys(pKeys || {});
        
        const pTokens = JSON.parse(localStorage.getItem('smartshare_guest_tokens') || '[]');
        setGuestTokens(Array.isArray(pTokens) ? pTokens : []);
      } catch (e) {}
    };
    loadKeys();

    const onKeyChange = (e: any) => {
      const { spaceId, role, token } = e.detail || {};
      if (spaceId) {
        setClientKeys(prev => ({ ...prev, [spaceId]: { role, token } }));
      }
      if (token) {
        setGuestTokens(prev => prev.includes(token) ? prev : [...prev, token]);
      }
      loadKeys();
    };

    window.addEventListener('smartshare_new_key', onKeyChange);
    window.addEventListener('storage', loadKeys);
    window.addEventListener('focus', loadKeys);
    document.addEventListener('visibilitychange', loadKeys);
    return () => {
      window.removeEventListener('smartshare_new_key', onKeyChange);
      window.removeEventListener('storage', loadKeys);
      window.removeEventListener('focus', loadKeys);
      document.removeEventListener('visibilitychange', loadKeys);
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && isSpacesLoaded) {
      const searchParams = new URLSearchParams(window.location.search);
      const highlight = searchParams.get('highlight');
      if (highlight) {
        setTimeout(() => {
          const el = document.getElementById(`space-${highlight}`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.style.transition = 'all 0.5s ease-out';
            el.style.boxShadow = '0 0 0 4px var(--primary), 0 0 30px rgba(99, 102, 241, 0.6)';
            el.style.transform = 'scale(1.02)';
            setTimeout(() => {
              el.style.transform = 'scale(1)';
              setTimeout(() => {
                 el.style.boxShadow = 'var(--shadow-md)';
              }, 2000);
            }, 1000);
          }
        }, 500); // Wait for render
      }
    }
  }, [isSpacesLoaded, spaces.length]);

  const myPendingInvites = user?.id ? spaces.flatMap(s => 
    (s.pendingInvites || [])
      .filter((i: any) => {
        if (i.targetUserId && i.targetUserId === user.id) return true;
        if (!i.targetUserId && i.name && user.realName && user.realName !== 'אורח' && user.realName !== 'אורח אנונימי' && s.creatorId !== user.id) {
          const invName = i.name.trim().toLowerCase();
          const myName = user.realName.trim().toLowerCase();
          const myFirst = myName.split(' ')[0];
          if (invName === myName || (invName.length >= 3 && invName === myFirst)) return true;
        }
        return false;
      })
      .map((i: any) => ({ spaceId: s.id, spaceTitle: s.title, invite: i }))
  ) : [];

  // WhatsApp-style auto-join: if an authenticated user has any pending invites targeting their user.id,
  // auto-finalize them immediately so the space appears directly in their spaces list without manual approval!
  useEffect(() => {
    if (!user?.id || (user as any).isAnonymous || myPendingInvites.length === 0) return;
    myPendingInvites.forEach(({ spaceId, invite }) => {
      finalizeGuestJoin(
        spaceId,
        user.realName || invite.name || 'שותף',
        invite.isRetroactive,
        user.id,
        invite.token,
        invite.guestShare,
        invite.creatorShare !== undefined ? { creator: invite.creatorShare, partners: invite.partnerShares || undefined } : undefined
      );
    });
  }, [user?.id, (user as any)?.isAnonymous, myPendingInvites.length]);

  // Creator-side retroactive auto-approval: if any space has a pendingInvite for an already-registered user
  // (e.g. invited before v3.4.10/v3.4.10, like "לינוי"), promote them to active member immediately!
  useEffect(() => {
    if (!isSpacesLoaded || !spaces.length) return;
    spaces.forEach((s: any) => {
      const pendingList: any[] = s.pendingInvites || [];
      if (pendingList.length === 0) return;

      pendingList.forEach((inv: any) => {
        let resolvedUid: string | undefined = (inv.targetUserId && !String(inv.targetUserId).startsWith('guest_'))
          ? inv.targetUserId
          : undefined;

        const invName = (inv.name || '').trim().toLowerCase();
        if (!resolvedUid && invName && invName !== 'שותף מוזמן') {
          for (const otherSpace of spaces) {
            const foundMember = (otherSpace.members || []).find((m: any) => {
              if (!m.userId || String(m.userId).startsWith('guest_') || m.userId === s.creatorId) return false;
              const mName = (m.name || '').trim().toLowerCase();
              return mName === invName || (invName.length >= 3 && mName.split(' ')[0] === invName);
            });
            if (foundMember) {
              resolvedUid = foundMember.userId;
              break;
            }
          }

          if (!resolvedUid && Array.isArray(allUsers) && allUsers.length > 0) {
            const foundUser = allUsers.find((u: any) => {
              if (!u.id || u.isAnonymous || u.id === s.creatorId) return false;
              const hasIdentity = Boolean(u.phone || u.email || (u.realName && u.realName !== 'אורח' && u.realName !== 'אורח אנונימי'));
              if (!hasIdentity) return false;
              const rName = (u.realName || '').trim().toLowerCase();
              const nName = (u.nickname || '').trim().toLowerCase();
              return rName === invName || nName === invName || (invName.length >= 3 && rName.split(' ')[0] === invName);
            });
            if (foundUser) {
              resolvedUid = foundUser.id;
            }
          }
        }

        if (resolvedUid) {
          finalizeGuestJoin(
            s.id,
            inv.name || 'שותף',
            Boolean(inv.isRetroactive),
            resolvedUid,
            inv.token,
            inv.guestShare,
            inv.creatorShare !== undefined ? { creator: inv.creatorShare, partners: inv.partnerShares || undefined } : undefined
          );
        }
      });
    });
  }, [isSpacesLoaded, spaces, allUsers, finalizeGuestJoin]);

  // User space access helper
  const isUserMemberOfSpace = (s: any) => {
    if (user?.id && s.creatorId && user.id === s.creatorId) return true;
    if (user?.spaceKeys?.[s.id]?.role === 'creator') return true;
    if (clientKeys[s.id]?.role === 'creator') return true;
    const partnerToken = user?.spaceKeys?.[s.id]?.token || clientKeys[s.id]?.token;
    const matchedMember = (s.members || []).find((m: any) => {
      if (user?.id && m.userId === user.id) return true;
      if (partnerToken && m.userId === partnerToken) return true;
      if (guestTokens.includes(m.userId)) return true;
      return false;
    });
    if (matchedMember) {
      return matchedMember.isActive !== false && matchedMember.status !== 'removed';
    }
    if ((user?.spaceKeys?.[s.id]?.role === 'partner' || clientKeys[s.id]?.role === 'partner') && (s.members || []).length === 0) return true;
    return false;
  };

  const allMemberSpaces = spaces.filter(s => s.status !== 'pending_deletion' && isUserMemberOfSpace(s));
  const visibleSpaces = allMemberSpaces.filter(s => !(s as any).isPersonalShareHub);



  const searchedSpaces = sortSpacesByUsagePriority(universalSearch(visibleSpaces, searchQuery, ['title']) as any[], pinnedSpaceIds);


  // Mark tutorials as seen for veteran users
  useEffect(() => {
    if (visibleSpaces.length > 1) {
      try {
        if (!localStorage.getItem('tutorial_enter_space')) localStorage.setItem('tutorial_enter_space', '1');
        if (!localStorage.getItem('tutorial_add_tools')) localStorage.setItem('tutorial_add_tools', '1');
      } catch(e){}
    }
  }, [visibleSpaces.length]);

  // Restore scroll position when coming back from a space
  useEffect(() => {
    if (isSpacesLoaded && visibleSpaces.length > 0) {
      try {
        const lastVisited = sessionStorage.getItem('lastSpaceVisited');
        if (lastVisited) {
          // Increase timeout slightly to allow DOM to render the list
          setTimeout(() => {
            const el = document.getElementById(`space-${lastVisited}`);
            if (el) {
              el.scrollIntoView({ behavior: 'auto', block: 'center' });
              el.style.transition = 'box-shadow 0.5s ease';
              el.style.boxShadow = '0 0 0 2px var(--primary)';
              setTimeout(() => el.style.boxShadow = '', 2000);
              sessionStorage.removeItem('lastSpaceVisited');
            }
          }, 200);
        }
      } catch(e) {}
    }
  }, [isSpacesLoaded, visibleSpaces.length]);


  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('action=login')) {
      setShowAuthModal(true);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  return (
    <div className={styles.container}>
      <PhoneLinkEnforcer />
      <header className={styles.header} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {/* Logo Placeholder */}
          <div style={{ width: '40px', height: '40px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
            <img src="/myspace_logo.png" alt="MySpace Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minWidth: 0 }}>
            <h1 className={styles.title} style={{ margin: 0, fontSize: 'clamp(1rem, 3.8vw, 1.35rem)', whiteSpace: 'nowrap', lineHeight: '1.15', display: 'flex', alignItems: 'center' }}>
              MySpace
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginTop: '2px', flexWrap: 'nowrap' }}>
              <p className={styles.subtitle} style={{ margin: 0, fontSize: '0.7rem', whiteSpace: 'nowrap', opacity: 0.8 }}>פלטפורמת שיתוף</p>
              <VersionBadge style={{ fontSize: '0.54rem', padding: '1px 4px', borderRadius: '5px' }} />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexShrink: 0 }}>
          {(user?.realName === 'אורח' || user?.realName === 'אורח אנונימי' || !user?.realName) && (
            <button 
              onClick={() => setShowAuthModal(true)}
              style={{ fontSize: '0.8rem', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: '20px', padding: '0.35rem 0.8rem', cursor: 'pointer', fontWeight: 'bold', boxShadow: 'var(--shadow-sm)' }}
            >
              התחבר
            </button>
          )}
          <InstallAppHeaderButton />
          
          <div style={{ display: 'flex', alignItems: 'center', background: 'var(--bg-card)', borderRadius: '24px', border: '1px solid var(--border-light)', overflow: 'hidden', boxShadow: 'var(--shadow-sm)', padding: '0.15rem 0.25rem', gap: '0.15rem' }}>
            <button onClick={() => setShowShareModal(true)} style={{ padding: '0.4rem', background: 'transparent', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)', transition: 'all 0.2s', borderRadius: '50%' }} title="שתף אפליקציה" onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
            </button>
            {user?.isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setIsGlobalAnnouncementEditorOpen(true)}
                  style={{
                    padding: '0.35rem',
                    background: globalAnnouncement?.announcementEnabled && globalAnnouncement?.announcementText ? '#dbeafe' : 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.05rem',
                    transition: 'transform 0.2s',
                    borderRadius: '50%',
                  }}
                  title="הודעה מתפרצת ראשית לכל המשתמשים"
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
                  onMouseLeave={e => e.currentTarget.style.background = globalAnnouncement?.announcementEnabled && globalAnnouncement?.announcementText ? '#dbeafe' : 'transparent'}
                >
                  📢
                </button>
                <Link href="/admin/users" style={{ padding: '0.35rem', color: '#EF4444', textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem', transition: 'transform 0.2s', borderRadius: '50%' }} title="ניהול מערכת" onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  🛡️
                </Link>
              </>
            )}
            <Link href="/settings" style={{ padding: '0.35rem', color: 'var(--text-primary)', textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem', transition: 'transform 0.2s', borderRadius: '50%' }} title="הגדרות" onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
              ⚙️
            </Link>
            <Link href="/settings" style={{ padding: '0.15rem', textDecoration: 'none' }} title={`פרופיל - ${user?.realName || 'אורח'}`}>
              <div style={{ width: '30px', height: '30px', borderRadius: '50%', border: '2px solid var(--primary)', overflow: 'hidden', background: 'var(--bg-main)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                {(() => {
                  const avatarSrc = user?.avatarUrl || (typeof window !== 'undefined' ? localStorage.getItem('user_avatar') || localStorage.getItem('smartshare_avatar') : null);
                  return avatarSrc ? (
                    <img src={avatarSrc} alt="Profile" style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                  ) : (
                    <span style={{ fontSize: '0.95rem' }}>{user?.gender === 'male' ? '👦' : user?.gender === 'female' ? '👧' : '👤'}</span>
                  );
                })()}
              </div>
            </Link>
          </div>
        </div>
      </header>

      {/* Unified Symmetric Bottom Bar for Main Page (2 Right | Big Center + FAB | 2 Left — matches Space FloatingActionBar!) */}
      <>
        <div style={{
          position: 'fixed',
          bottom: '1.35rem',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '94%',
          maxWidth: '420px',
          background: 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(15px)',
          WebkitBackdropFilter: 'blur(15px)',
          border: '1px solid rgba(0,0,0,0.08)',
          borderRadius: '24px',
          padding: '0.45rem 0.55rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          boxShadow: '0 20px 40px rgba(0,0,0,0.15), 0 1px 3px rgba(0,0,0,0.1)',
          zIndex: 50,
          animation: 'slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
        }}>
          {/* Right 2 (RTL Start): Calendar + Scanner */}
          <div style={{ display: 'flex', flex: 1, justifyContent: 'space-evenly', alignItems: 'center' }}>
            <Link
              href="/calendar"
              title="היומן שלי (אישי + כל השכבות)"
              style={{
                textDecoration: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.18rem',
                color: '#4338ca', minWidth: '52px', transition: 'all 0.2s'
              }}
            >
              <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'linear-gradient(135deg, rgba(79,70,229,0.14), rgba(37,99,235,0.14))', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(79,70,229,0.28)' }}>
                <span style={{ fontSize: '1.3rem' }}>📅</span>
              </div>
              <span style={{ fontSize: '0.7rem', fontWeight: 800 }}>יומן</span>
            </Link>

            <button
              onClick={() => { setStandaloneScannerMode('camera'); setIsStandaloneScannerOpen(true); }}
              title="סורק מסמכים מהיר (סריקה, עריכה, שיתוף ושמירה למכשיר)"
              style={{
                background: 'transparent', border: 'none', padding: 0,
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.18rem', cursor: 'pointer',
                color: 'var(--primary)', minWidth: '52px', transition: 'all 0.2s'
              }}
            >
              <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.14) 0%, rgba(168, 85, 247, 0.14) 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(99, 102, 241, 0.28)' }}>
                <span style={{ fontSize: '1.3rem' }}>📷</span>
              </div>
              <span style={{ fontSize: '0.7rem', fontWeight: 800 }}>סורק</span>
            </button>
          </div>

          {/* Center Raised Hero + Button (New Space) */}
          <div style={{ position: 'relative', marginTop: '-2.35rem', display: 'flex', flexDirection: 'column', alignItems: 'center', zIndex: 10, padding: '0 0.2rem' }}>
            <div style={{
              position: 'absolute',
              top: '0.05rem',
              width: '74px',
              height: '74px',
              borderRadius: '50%',
              background: '#ffffff',
              borderTop: '1px solid rgba(0,0,0,0.08)',
              borderLeft: '1px solid rgba(0,0,0,0.04)',
              borderRight: '1px solid rgba(0,0,0,0.04)',
              boxShadow: '0 -10px 20px rgba(0,0,0,0.04)',
              zIndex: 1
            }} />
            <Link
              href="/space/new"
              title="צור מרחב חדש"
              style={{
                position: 'relative', zIndex: 2,
                textDecoration: 'none',
                width: '60px', height: '60px', borderRadius: '50%',
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                color: '#ffffff',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '2rem', fontWeight: 900, lineHeight: 1,
                boxShadow: '0 8px 22px rgba(16, 185, 129, 0.42)',
                transition: 'transform 0.2s'
              }}
            >
              +
            </Link>
            <span style={{ position: 'relative', zIndex: 2, fontSize: '0.68rem', fontWeight: 900, color: '#047857', marginTop: '3px' }}>חדש</span>
          </div>

          {/* Left 2 (RTL End): Messages + Inbox */}
          <div style={{ display: 'flex', flex: 1, justifyContent: 'space-evenly', alignItems: 'center' }}>
            <button
              onClick={() => setShowNotifications(true)}
              title="התראות והודעות פרטיות"
              style={{
                background: 'transparent', border: 'none', padding: 0,
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.18rem', cursor: 'pointer',
                color: 'var(--text-secondary)', minWidth: '52px', transition: 'all 0.2s'
              }}
            >
              <div style={{ position: 'relative', width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(245, 158, 11, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
                <span style={{ fontSize: '1.3rem' }}>✉️</span>
                {unreadMessagesCount > 0 && (
                  <span style={{ position: 'absolute', top: '-4px', right: '-4px', minWidth: '18px', height: '18px', background: '#ef4444', color: 'white', borderRadius: '50%', fontSize: '0.65rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid white', padding: '0 2px' }}>
                    {unreadMessagesCount}
                  </span>
                )}
              </div>
              <span style={{ fontSize: '0.7rem', fontWeight: 800 }}>הודעות</span>
            </button>

            <button
              onClick={() => setShowPersonalInbox(true)}
              title="מחסן מסמכים אישי"
              style={{
                background: 'transparent', border: 'none', padding: 0,
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.18rem', cursor: 'pointer',
                color: 'var(--text-secondary)', minWidth: '52px', transition: 'all 0.2s'
              }}
            >
              <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(79, 70, 229, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(79, 70, 229, 0.22)' }}>
                <span style={{ fontSize: '1.3rem' }}>📥</span>
              </div>
              <span style={{ fontSize: '0.7rem', fontWeight: 800 }}>מחסן</span>
            </button>
          </div>
        </div>

        {showNotifications && typeof window !== 'undefined' && createPortal(<NotificationCenterWidget onClose={() => setShowNotifications(false)} />, document.body)}
        {showPersonalInbox && typeof window !== 'undefined' && createPortal(
          <div 
            style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 99999, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }} 
            onClick={() => setShowPersonalInbox(false)}
          >
            <div 
              style={{ background: 'var(--bg-main)', borderTopLeftRadius: '24px', borderTopRightRadius: '24px', padding: '1.5rem', maxHeight: '85vh', overflowY: 'auto' }} 
              onClick={e => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>מחסן מסמכים אישי</h3>
                <button onClick={() => setShowPersonalInbox(false)} style={{ background: 'var(--bg-card)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--text-primary)', fontSize: '1.2rem', boxShadow: '0 2px 5px rgba(0,0,0,0.1)' }}>✖</button>
              </div>
              <PersonalInboxWidget />
            </div>
          </div>,
          document.body
        )}
      </>

      <style>{`
        @keyframes pulseGlow {
          0% { box-shadow: 0 0 0 0 rgba(99, 102, 241, 0.7); }
          70% { box-shadow: 0 0 0 20px rgba(99, 102, 241, 0); }
          100% { box-shadow: 0 0 0 0 rgba(99, 102, 241, 0); }
        }
      `}</style>

      {(!isAuthLoaded || !isSpacesLoaded) ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
          <div className={styles.loader} style={{ border: '3px solid rgba(255,255,255,0.1)', borderTopColor: 'var(--primary)', borderRadius: '50%', width: '40px', height: '40px', animation: 'spin 1s linear infinite' }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      ) : (
        <>
          {/* Global System-Wide Admin Breaking Announcement Banner (Above all spaces) */}
          <SpaceAnnouncementBanner
            isGlobal
            externalOpenEditor={isGlobalAnnouncementEditorOpen}
            onCloseExternalEditor={() => setIsGlobalAnnouncementEditorOpen(false)}
          />
          <LinkedContractsHomeSection userId={user?.id} />
          {visibleSpaces.length === 0 ? (
            <WelcomeEmptyState
              isLoggedOutOrGuest={!user?.id || Boolean((user as any)?.isAnonymous)}
              onOpenAuth={() => setShowAuthModal(true)}
            />
          ) : (
      <>
        {/* Tomorrow Stations Reminder Banner */}
        {(() => {
          const now = new Date();
          const tomorrow = new Date(now);
          tomorrow.setDate(tomorrow.getDate() + 1);
          const tomorrowStr = tomorrow.toISOString().split('T')[0];

          const upcomingEvents: { spaceId: string; spaceTitle: string; shelfId: string; event: any }[] = [];
          visibleSpaces.forEach((sp: any) => {
            (sp.shelfEvents || []).forEach((ev: any) => {
              if (ev.eventDate === tomorrowStr) {
                upcomingEvents.push({
                  spaceId: sp.id,
                  spaceTitle: sp.title,
                  shelfId: ev.shelfId,
                  event: ev
                });
              }
            });
          });

          if (upcomingEvents.length === 0) return null;

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '1.25rem' }}>
              {upcomingEvents.map((item, i) => (
                <div
                  key={`${item.spaceId}-${item.event.id}-${i}`}
                  style={{
                    background: 'linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%)',
                    border: '1.5px solid #8b5cf6',
                    borderRadius: '16px',
                    padding: '0.85rem 1.1rem',
                    boxShadow: '0 4px 14px rgba(139, 92, 246, 0.15)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    flexWrap: 'wrap'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <span style={{ fontSize: '1.4rem' }}>🗓️</span>
                    <div>
                      <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#6d28d9', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span>תזכורת: מחר יש אירוע / ביקור!</span>
                        <span style={{ background: '#7c3aed', color: 'white', padding: '1px 6px', borderRadius: '6px', fontSize: '0.7rem' }}>{item.spaceTitle}</span>
                      </div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#1e1b4b', marginTop: '2px' }}>
                        {item.event.title}
                      </div>
                    </div>
                  </div>

                  <Link
                    href={`/space/${item.spaceId}?shelfId=${item.shelfId}`}
                    style={{
                      background: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
                      color: 'white',
                      textDecoration: 'none',
                      padding: '0.45rem 0.95rem',
                      borderRadius: '10px',
                      fontSize: '0.82rem',
                      fontWeight: 800,
                      boxShadow: '0 2px 6px rgba(124, 58, 237, 0.3)',
                      marginRight: 'auto'
                    }}
                  >
                    פתח תחנה ←
                  </Link>
                </div>
              ))}
            </div>
          );
        })()}

        {(user?.realName === 'אורח' || user?.realName === 'אורח אנונימי' || !user?.realName) && (
          <div style={{ background: 'rgba(245, 158, 11, 0.1)', border: '1px solid #f59e0b', color: '#b45309', padding: '1rem', borderRadius: '12px', marginBottom: '1.5rem', textAlign: 'center', cursor: 'pointer' }} onClick={() => setShowAuthModal(true)}>
            <strong>שימו לב:</strong> אתם מחוברים כאורח! כדי לגבות את המרחבים שלכם ולמנוע איבוד נתונים, <span style={{ textDecoration: 'underline' }}>לחצו כאן להרשמה קצרה בחינם (10 שניות)</span>.
          </div>
        )}

        <PushNotificationReminder userId={user?.id} />
        <HomeMyBookingsStrip onHasBookingsChange={setHasClientBookings} />

        {user && user.phone && user.phoneVerified === false && (
          <div style={{
            background: 'linear-gradient(135deg, rgba(239, 246, 255, 0.95), rgba(219, 234, 254, 0.95))',
            border: '1px solid #93c5fd',
            color: '#1e40af',
            padding: '0.85rem 1.1rem',
            borderRadius: '16px',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            boxShadow: '0 4px 12px rgba(59, 130, 246, 0.08)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span style={{ fontSize: '1.3rem' }}>🔔</span>
              <div style={{ fontSize: '0.9rem', lineHeight: '1.4' }}>
                <strong>מספר הטלפון שלך ({user.phone}) טרם אומת ב-SMS.</strong>
                <div style={{ fontSize: '0.8rem', opacity: 0.85 }}>לאימות קל ומניעת כפילויות, תוכל לאמת אותו בכל עת.</div>
              </div>
            </div>
            <Link
              href="/settings"
              style={{
                background: '#2563eb',
                color: 'white',
                padding: '0.45rem 0.85rem',
                borderRadius: '10px',
                fontSize: '0.82rem',
                fontWeight: 700,
                textDecoration: 'none',
                whiteSpace: 'nowrap',
                flexShrink: 0
              }}
            >
              אמת בהגדרות
            </Link>
          </div>
        )}
      
          
          {(() => {
            const hasBookingStudioSpace = visibleSpaces.some(
              (s: any) => s?.templateId === 'booking_studio' || (Array.isArray(s?.features) && s.features.includes('booking'))
            );
            const showMyBookingsBtn = hasBookingStudioSpace || hasClientBookings;
            const totalIncomingSubmissions = allMemberSpaces.reduce((acc: number, sp: any) => {
              const items = Array.isArray(sp?.fileShareItems) ? sp.fileShareItems : [];
              return acc + items.filter((i: any) => i && !i.deletedAt && i.type === 'folder' && isIncomingSubmissionFolder(i)).length;
            }, 0);
            const sharesBadgeCount = totalIncomingSubmissions + savedLinksCount;

            return (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '1.1rem' }}>
                {visibleSpaces.length >= 2 && (
                  <input
                    type="text"
                    placeholder="חיפוש מרחב..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    style={{ flex: 1, minWidth: 0, padding: '0.62rem 0.85rem', borderRadius: '12px', border: '1px solid var(--border-color)', fontSize: '0.9rem', backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                  />
                )}
                <Link
                  href="/shares"
                  title="מרכז שיתופים — קבצים ששיתפתי, הגשות וקישורים שקיבלתי"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.32rem',
                    padding: '0.62rem 0.78rem',
                    borderRadius: '12px',
                    border: '1px solid #c7d2fe',
                    background: '#eef2ff',
                    color: '#3730a3',
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  <span>📤</span>
                  <span>שיתופים</span>
                  {sharesBadgeCount > 0 && (
                    <span style={{ background: totalIncomingSubmissions > 0 ? '#ef4444' : '#4f46e5', color: '#ffffff', borderRadius: '999px', padding: '0 6px', fontSize: '0.68rem', fontWeight: 900, lineHeight: 1.45 }}>
                      {sharesBadgeCount}
                    </span>
                  )}
                </Link>
                {showMyBookingsBtn && (
                  <Link
                    href="/my-bookings"
                    title="התורים והעסקים שלי"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.32rem',
                      padding: '0.62rem 0.78rem',
                      borderRadius: '12px',
                      border: '1px solid #bfdbfe',
                      background: '#eff6ff',
                      color: '#1d4ed8',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      textDecoration: 'none',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    <span>🎟️</span>
                    <span>התורים שלי</span>
                  </Link>
                )}
              </div>
            );
          })()}

        {myPendingInvites.length > 0 && (
          <div style={{ padding: '0 1rem', marginBottom: '1rem' }}>
            {myPendingInvites.map((item, idx) => (
              <div key={idx} style={{ 
                background: 'var(--bg-main)', border: '1px solid var(--primary)', 
                borderRadius: 'var(--radius-lg)', padding: '1rem', marginBottom: '0.5rem',
                boxShadow: '0 4px 12px rgba(99,102,241,0.15)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '0.8rem' }}>
                  <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(99,102,241,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)' }}>
                    <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"></path></svg>
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-main)' }}>הזמנה למרחב חדש</h3>
                    <p style={{ margin: '0.2rem 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      הוזמנת להצטרף למרחב <strong>{item.spaceTitle}</strong> {item.invite.guestShare > 0 ? `כשותף (${item.invite.guestShare}%)` : 'כמשתף פעולה'}
                    </p>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button 
                    onClick={() => {
                      if (user?.id) {
                        finalizeGuestJoin(item.spaceId, user.realName || user.nickname || user.phone || 'משתמש', item.invite.isRetroactive || false, user.id, item.invite.token, item.invite.guestShare)
                      }
                    }}
                    style={{ flex: 1, padding: '0.6rem', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 'var(--radius-md)', fontWeight: '600', cursor: 'pointer' }}
                  >
                    אישור הצטרפות
                  </button>
                  <button 
                    onClick={() => declinePendingInvite(item.spaceId, item.invite.token)}
                    style={{ flex: 1, padding: '0.6rem', background: 'transparent', color: 'var(--text-secondary)', border: '1px solid var(--border-light)', borderRadius: 'var(--radius-md)', fontWeight: '500', cursor: 'pointer' }}
                  >
                    דחייה
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
<div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingBottom: '14rem' }}>
          {isSpacesLoaded && visibleSpaces.length === 0 && (
            <div style={{ padding: '0.25rem 0.15rem 1rem' }}>
              <SpaceTemplatesGrid
                heading={myPendingInvites.length > 0 ? 'או פתח מרחב משלך' : 'במה נתחיל היום?'}
                subheading="בחר תבנית מוכנה כדי להתחיל תוך שניות — תמיד אפשר לשנות או להוסיף עוד."
                onSelectTemplate={(t) => router.push(`/space/new?template=${t.id}`)}
                showTrustCue={true}
                showCustomLink={true}
              />
            </div>
          )}

          {searchedSpaces.length === 0 && visibleSpaces.length > 0 && (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
              לא נמצאו מרחבים תואמים לחיפוש
            </div>
          )}

        {searchedSpaces.map((space, index) => {
          let showFirstSpaceTip = false;
          if (visibleSpaces.length === 1 && index === 0 && typeof window !== 'undefined') {
            try { showFirstSpaceTip = !localStorage.getItem('tutorial_enter_space'); } catch(e) {}
          }
          const activePartnersCount = (space.members || []).filter(
            (m: any) => m && m.userId !== space.creatorId && m.isActive !== false && m.status !== 'removed'
          ).length;

          return (
          <div
            id={`space-${space.id}`}
            key={space.id}
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              background: 'var(--bg-main)',
              border: '1px solid var(--border-light)',
              borderRadius: '16px',
              overflow: 'hidden',
              transition: 'all 0.16s ease',
              boxShadow: '0 2px 8px rgba(0,0,0,0.045)',
            }}
          >
            {/* 1-Tap Direct Entry Link across the entire card */}
            <Link
              href={`/space/${space.id}`}
              onClick={() => {
                try {
                  sessionStorage.setItem('lastSpaceVisited', space.id);
                  recordSpaceVisit(space.id);
                } catch {}
                if (showFirstSpaceTip) {
                  try { localStorage.setItem('tutorial_enter_space', '1'); } catch {}
                }
              }}
              style={{
                flex: 1,
                minWidth: 0,
                padding: '0.82rem 0.9rem 0.82rem 0.35rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.85rem',
                textDecoration: 'none',
                color: 'inherit',
              }}
            >
              <div
                style={{
                  fontSize: '1.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '46px',
                  height: '46px',
                  background: space.logoUrl ? 'transparent' : 'var(--bg-body)',
                  borderRadius: '14px',
                  overflow: 'hidden',
                  boxShadow: space.logoUrl ? '0 2px 8px rgba(0,0,0,0.1)' : 'none',
                  flexShrink: 0,
                }}
              >
                {space.logoUrl ? (
                  <img src={space.logoUrl} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  space.icon
                )}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <h3
                  style={{
                    margin: '0 0 0.18rem 0',
                    fontSize: '1.08rem',
                    fontWeight: 800,
                    color: 'var(--text-primary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  {pinnedSpaceIds.includes(space.id) && (
                    <span title="נעוץ לראש הרשימה" style={{ fontSize: '0.82rem', flexShrink: 0 }}>📌</span>
                  )}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {space.title}
                  </span>
                </h3>
                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    {space.features.length} פיצ'רים{activePartnersCount > 0 ? ` • ${activePartnersCount} שותפים` : ''}
                  </span>
                  {(() => {
                    const legacyUnread = (space.members || []).reduce((acc: number, m: any) => acc + ((m.messages || []).filter((msg: any) => msg.from === 'partner' && !msg.readAt).length), 0);
                    const { totalUnread: convoUnread, firstUnreadConvoId: unreadConvoId } = getSpaceUnreadSummary(space, user);
                    const unreadMsgsCount = legacyUnread + convoUnread;
                    const hasExtension = (space.members || []).some((m: any) => m.status === 'extension_requested');

                    let unreadDocsCount = 0;
                    if (space.features?.includes('documents') && Array.isArray(space.documents)) {
                      const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
                      const now = Date.now();
                      unreadDocsCount = space.documents.filter((d: any) => {
                        if (!d || d.isActive === false) return false;
                        if (d.addedBy === user?.id) return false;
                        if (user?.id && Array.isArray(d.readBy) && d.readBy.includes(user.id)) return false;
                        const docTime = new Date(d.createdAt).getTime();
                        return !isNaN(docTime) && (now - docTime < FOURTEEN_DAYS_MS);
                      }).length;
                    }

                    return (
                      <div style={{ display: 'flex', gap: '0.32rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        {unreadMsgsCount > 0 && (
                          <span
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              window.location.href = unreadConvoId
                                ? `/space/${space.id}?openChat=${encodeURIComponent(unreadConvoId)}`
                                : `/space/${space.id}`;
                            }}
                            title="לחץ כדי לפתוח ישירות את ההודעות שלא נקראו"
                            style={{ background: '#ef4444', color: 'white', borderRadius: '12px', padding: '0.1rem 0.52rem', fontSize: '0.68rem', fontWeight: 800, cursor: 'pointer' }}
                          >
                            💬 {unreadMsgsCount === 1 ? 'הודעה חדשה' : `${unreadMsgsCount} הודעות חדשות`}
                          </span>
                        )}
                        {hasExtension && (
                          <span style={{ background: '#f59e0b', color: 'white', borderRadius: '12px', padding: '0.1rem 0.52rem', fontSize: '0.68rem', fontWeight: 800 }}>
                            ⏳ בקשת הארכה
                          </span>
                        )}
                        {unreadDocsCount > 0 && (
                          <span
                            style={{
                              background: '#2563eb',
                              color: 'white',
                              borderRadius: '12px',
                              padding: '0.08rem 0.5rem',
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                            }}
                            title="מסמכים חדשים שהועלו למרחב"
                          >
                            <span>📄</span>
                            <span>{unreadDocsCount} {unreadDocsCount === 1 ? 'מסמך חדש' : 'מסמכים חדשים'}</span>
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            </Link>

            {/* Clean 3-Dots Menu Button (opens SpaceQuickMenuSheet for info, rename, logo & safe delete!) */}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setMenuSpaceId(space.id);
              }}
              aria-label={`אפשרויות עבור ${space.title}`}
              title="פרטים, עריכה ומחיקה"
              style={{
                border: 'none',
                background: 'transparent',
                color: '#64748b',
                width: '40px',
                height: '44px',
                marginLeft: '0.25rem',
                borderRadius: '12px',
                fontSize: '1.25rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              ⋮
            </button>
          </div>
        );
        })}
      </div>

      {/* Space Quick Action & Info Bottom Sheet (opened from ⋮ button on any card) */}
      {activeMenuSpace && (() => {
        const mySpaceRole = getRoleForSpace(activeMenuSpace.id);
        const isCreator = mySpaceRole === 'creator' || (user?.id && activeMenuSpace.creatorId === user.id);
        const canDeleteSpace = Boolean(isCreator || mySpaceRole === 'admin' || user?.isAdmin);
        return (
          <SpaceQuickMenuSheet
            space={activeMenuSpace}
            canDelete={canDeleteSpace}
            isPinned={pinnedSpaceIds.includes(activeMenuSpace.id)}
            onTogglePin={() => handleTogglePinSpace(activeMenuSpace.id)}
            onRename={(newTitle) => updateSpaceTitle(activeMenuSpace.id, newTitle)}
            onTriggerCameraLogo={() => {
              activeLogoSpaceIdRef.current = activeMenuSpace.id;
              setTimeout(() => document.getElementById('global-logo-camera')?.click(), 50);
            }}
            onTriggerGalleryLogo={() => {
              activeLogoSpaceIdRef.current = activeMenuSpace.id;
              setTimeout(() => document.getElementById('global-logo-gallery')?.click(), 50);
            }}
            onDelete={() => {
              const targetSpace = activeMenuSpace;
              const activePartners = (targetSpace.members || []).filter((m: any) => m.userId !== targetSpace.creatorId && m.isActive !== false);
              if (activePartners.length > 0) {
                setConfirmModalState({
                  isOpen: true,
                  title: 'לא ניתן למחוק מרחב עם שותפים פעילים',
                  message: `במרחב "${targetSpace.title}" יש כרגע ${activePartners.length} שותפים פעילים.\nכדי למחוק את המרחב, יש להסיר קודם את השותפים או שהם יעזבו אותו.`,
                  confirmText: 'הבנתי',
                  cancelText: 'סגור',
                  variant: 'warning',
                  icon: '⚠️',
                  onConfirm: () => {},
                });
                return;
              }
              setConfirmModalState({
                isOpen: true,
                title: 'העברת מרחב לארכיון',
                message: `האם להעביר את המרחב "${targetSpace.title}" לארכיון המחיקה?\nניתן לשחזר אותו תוך 14 ימים מהגדרות המערכת.`,
                confirmText: 'העבר לארכיון',
                cancelText: 'ביטול',
                variant: 'danger',
                icon: '🗑️',
                onConfirm: () => {
                  deleteSpace(targetSpace.id);
                },
              });
            }}
            onLeave={() => {
              const targetSpace = activeMenuSpace;
              setConfirmModalState({
                isOpen: true,
                title: 'התנתקות מהמרחב',
                message: `האם אתה בטוח שברצונך להתנתק ולעזוב את המרחב "${targetSpace.title}"?\nהיסטוריית ההוצאות הקיימת תישמר לצפייה.`,
                confirmText: 'התנתק מהמרחב',
                cancelText: 'ביטול',
                variant: 'danger',
                icon: '🚪',
                onConfirm: () => {
                  const partnerToken = user?.spaceKeys?.[targetSpace.id]?.token || clientKeys[targetSpace.id]?.token;
                  const myMember = (targetSpace.members || []).find((m: any) =>
                    (user?.id && m.userId === user.id) ||
                    (partnerToken && m.userId === partnerToken) ||
                    guestTokens.includes(m.userId)
                  );
                  const memberIdToRemove = myMember?.userId || user?.id;
                  if (memberIdToRemove && removeMember) {
                    removeMember(targetSpace.id, memberIdToRemove, user?.realName || user?.id || 'שותף');
                  }
                  try {
                    const localKeys = JSON.parse(localStorage.getItem('smartshare_keys') || '{}');
                    if (localKeys[targetSpace.id]) {
                      delete localKeys[targetSpace.id];
                      localStorage.setItem('smartshare_keys', JSON.stringify(localKeys));
                      setClientKeys({ ...localKeys });
                    }
                  } catch {}
                },
              });
            }}
            onClose={() => setMenuSpaceId(null)}
          />
        );
      })()}
      {confirmModalState && (
        <ConfirmModal
          {...confirmModalState}
          onClose={() => setConfirmModalState(null)}
        />
      )}
      </>
          )}
        </>
      )}
      <div style={{ textAlign: 'center', marginTop: '2rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
        v6.8.43 - Restored Native Full-Scroll Multi-Page PDF Viewer
      </div>
      
      {/* Global hidden inputs for Logo Upload */}
      <div style={{ display: 'none' }}>
        <input 
          type="file" 
          id="global-logo-camera" 
          accept="image/*" 
          capture="environment"
          onChange={async (e) => {
            const spaceId = activeLogoSpaceIdRef.current;
            if (!spaceId) return;
            try {
              const file = e.target.files?.[0];
              if (file) {
                const tempUrl = URL.createObjectURL(file);
                updateSpaceLogo(spaceId, tempUrl);
                const base64 = await compressImage(file, 256, 256, 0.85, 'image/png');
                updateSpaceLogo(spaceId, base64);
                try {
                  const storageUrl = await uploadImageToStorage(base64, `spaces/covers/logo_${spaceId}_${Date.now()}.png`);
                  updateSpaceLogo(spaceId, storageUrl);
                } catch(uploadErr) {
                  console.warn("Storage fail", uploadErr);
                }
              }
            } catch(err) { 
              console.error(err); 
              alert("שגיאה בהעלאה: " + String(err));
            }
            e.target.value = ''; // Reset input
          }}
        />
        <input 
          type="file" 
          id="global-logo-gallery" 
          accept="image/*" 
          onChange={async (e) => {
            const spaceId = activeLogoSpaceIdRef.current;
            if (!spaceId) return;
            try {
              const file = e.target.files?.[0];
              if (file) {
                const tempUrl = URL.createObjectURL(file);
                updateSpaceLogo(spaceId, tempUrl);
                const base64 = await compressImage(file, 256, 256, 0.85, 'image/png');
                updateSpaceLogo(spaceId, base64);
                try {
                  const storageUrl = await uploadImageToStorage(base64, `spaces/covers/logo_${spaceId}_${Date.now()}.png`);
                  updateSpaceLogo(spaceId, storageUrl);
                } catch(uploadErr) {
                  console.warn("Storage fail", uploadErr);
                }
              }
            } catch(err) { 
              console.error(err); 
              alert("שגיאה בהעלאה: " + String(err));
            }
            e.target.value = ''; // Reset input
          }}
        />
      </div>
      {showAuthModal && (

        <AuthModal onClose={() => setShowAuthModal(false)} />
      )}
      
      {isStandaloneScannerOpen && (
        <ScannerModal
          onClose={() => setIsStandaloneScannerOpen(false)}
          standalone={true}
          defaultMode={standaloneScannerMode}
          defaultCategory="document"
        />
      )}
      {showShareModal && (
        <AppShareModal onClose={() => setShowShareModal(false)} />
      )}
    </div>
  );
}
