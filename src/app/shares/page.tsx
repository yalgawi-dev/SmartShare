'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSpaces } from '@/app/context/SpacesContext';
import { useAuth } from '@/app/context/AuthContext';
import { isIncomingSubmissionFolder } from '@/utils/fileShareUtils';
import {
  getSavedSharedLinks,
  removeSavedSharedLink,
  SavedSharedLinkItem,
} from '@/utils/savedSharedLinksUtils';
import { FileShareWidget } from '@/components/widgets/FileShare/FileShareWidget';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import VersionBadge from '@/components/common/VersionBadge';

type HubTab = 'my_folders' | 'incoming' | 'shared_with_me';

interface SpaceShareSummary {
  spaceId: string;
  title: string;
  icon: string;
  logoUrl?: string;
  isPersonalShareHub?: boolean;
  filesCount: number;
  foldersCount: number;
  activeLinksCount: number;
  recipientsCount: number;
  incomingCount: number;
  hasFileShareFeature: boolean;
}

interface IncomingSubmissionRow {
  id: string;
  spaceId: string;
  spaceTitle: string;
  spaceIcon: string;
  folderName: string;
  filesCount: number;
  createdAt?: string;
}

export default function CentralSharesHubPage() {
  const router = useRouter();
  const { spaces, addSpace, isLoaded: isSpacesLoaded } = useSpaces();
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState<HubTab>('my_folders');
  const [searchQuery, setSearchQuery] = useState('');
  const [savedLinks, setSavedLinks] = useState<SavedSharedLinkItem[]>([]);

  // In-place Drive drill-down state (never teleports the user out of /shares)
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null);
  const [selectedInitialTab, setSelectedInitialTab] = useState<'my_files' | 'incoming_submissions'>('my_files');
  const [selectedInitialFolderId, setSelectedInitialFolderId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<'upload' | 'new_folder' | null>(null);

  // Quick destination picker modal for "+ העלה קובץ" / "+ תיקייה חדשה" from /shares root
  const [quickPickerMode, setQuickPickerMode] = useState<'upload' | 'new_folder' | null>(null);
  const [isCreatingPersonal, setIsCreatingPersonal] = useState(false);

  const closeSelectedSpace = useCallback(() => {
    setSelectedSpaceId(null);
    setSelectedInitialTab('my_files');
    setSelectedInitialFolderId(null);
    setPendingAction(null);
  }, []);

  // 1-step Hardware Back support inside /shares
  useHardwareBack(Boolean(quickPickerMode), () => setQuickPickerMode(null), 'shares-quick-picker');
  useHardwareBack(Boolean(selectedSpaceId), closeSelectedSpace, 'shares-folder-drilldown');

  useEffect(() => {
    const syncSaved = () => setSavedLinks(getSavedSharedLinks());
    syncSaved();
    window.addEventListener('myspace:saved_links_updated', syncSaved);
    window.addEventListener('storage', syncSaved);
    return () => {
      window.removeEventListener('myspace:saved_links_updated', syncSaved);
      window.removeEventListener('storage', syncSaved);
    };
  }, []);

  // All non-deleted spaces the user belongs to (including their personal sharing space)
  const memberSpaces = useMemo(() => {
    if (!Array.isArray(spaces)) return [];
    let localKeys: Record<string, any> = {};
    try {
      if (typeof window !== 'undefined') {
        localKeys = JSON.parse(localStorage.getItem('smartshare_keys') || '{}') || {};
      }
    } catch {}
    return spaces.filter((s: any) => {
      if (!s || s.status === 'pending_deletion') return false;
      if (user?.id && s.creatorId === user.id) return true;
      if (user?.spaceKeys?.[s.id]) return true;
      if (localKeys[s.id]) return true;
      const member = (s.members || []).find((m: any) => user?.id && m.userId === user.id);
      return Boolean(member && member.isActive !== false && member.status !== 'removed');
    });
  }, [spaces, user?.id, user?.spaceKeys]);

  // Dedicated personal general sharing space (hidden from Home project cards)
  const personalShareSpace = useMemo(() => {
    return memberSpaces.find((s: any) => Boolean(s.isPersonalShareHub)) || null;
  }, [memberSpaces]);

  const projectSpaces = useMemo(() => {
    return memberSpaces.filter((s: any) => !s.isPersonalShareHub);
  }, [memberSpaces]);

  const selectedSpace = useMemo(() => {
    if (!selectedSpaceId) return null;
    return memberSpaces.find((s: any) => s.id === selectedSpaceId) || null;
  }, [memberSpaces, selectedSpaceId]);

  const buildSummary = (s: any): SpaceShareSummary => {
    const items: any[] = Array.isArray(s.fileShareItems) ? s.fileShareItems : [];
    const activeItems = items.filter((i) => i && !i.deletedAt);
    const incomingFolders = activeItems.filter(
      (i) => i.type === 'folder' && isIncomingSubmissionFolder(i)
    );
    const incomingFolderIds = new Set(incomingFolders.map((f) => f.id));
    const myItems = activeItems.filter(
      (i) =>
        i.id !== '__root_wall__' &&
        i.id !== `wall_${s.id}` &&
        !incomingFolderIds.has(i.id) &&
        !incomingFolderIds.has(i.parentId)
    );
    const filesCount = myItems.filter((i) => i.type !== 'folder').length;
    const foldersCount = myItems.filter((i) => i.type === 'folder').length;
    const activeLinksCount = activeItems.filter((i) => i.shareLink?.enabled).length;
    const recipientsCount = activeItems.reduce(
      (acc, i) => acc + (Array.isArray(i.shareLink?.recipients) ? i.shareLink.recipients.length : 0),
      0
    );
    const hasFileShareFeature = Array.isArray(s.features) && s.features.includes('fileshare');

    return {
      spaceId: s.id,
      title: s.title || 'מרחב ללא שם',
      icon: s.icon || '📁',
      logoUrl: s.logoUrl,
      isPersonalShareHub: Boolean(s.isPersonalShareHub),
      filesCount,
      foldersCount,
      activeLinksCount,
      recipientsCount,
      incomingCount: incomingFolders.length,
      hasFileShareFeature,
    };
  };

  const personalSummary = useMemo(() => {
    if (!personalShareSpace) return null;
    return buildSummary(personalShareSpace);
  }, [personalShareSpace]);

  // Project folder summaries — ONLY spaces that actually have the FileShare feature enabled (or existing shared items)
  const spaceSummaries = useMemo<SpaceShareSummary[]>(() => {
    return projectSpaces
      .map(buildSummary)
      .filter(
        (s) =>
          s.hasFileShareFeature ||
          s.filesCount > 0 ||
          s.foldersCount > 0 ||
          s.incomingCount > 0
      )
      .sort((a, b) => {
        const scoreA = a.activeLinksCount * 10 + a.filesCount + a.incomingCount * 5;
        const scoreB = b.activeLinksCount * 10 + b.filesCount + b.incomingCount * 5;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return a.title.localeCompare(b.title, 'he');
      });
  }, [projectSpaces]);

  // Unified Incoming Guest Uploads across ALL spaces (including personal share space)
  const incomingRows = useMemo<IncomingSubmissionRow[]>(() => {
    const rows: IncomingSubmissionRow[] = [];
    memberSpaces.forEach((s: any) => {
      const items: any[] = Array.isArray(s.fileShareItems) ? s.fileShareItems : [];
      const activeItems = items.filter((i) => i && !i.deletedAt);
      const folders = activeItems.filter(
        (i) => i.type === 'folder' && isIncomingSubmissionFolder(i)
      );
      folders.forEach((folder) => {
        const childFiles = activeItems.filter(
          (i) => i.parentId === folder.id && i.type !== 'folder'
        );
        // Strip leading 📥 emoji so we never render double icons (📥 📥)
        const cleanName = String(folder.name || 'קבצים מאורח').replace(/^📥\s*/, '').trim();
        rows.push({
          id: `${s.id}__${folder.id}`,
          spaceId: s.id,
          spaceTitle: s.title || 'מרחב',
          spaceIcon: s.icon || '📁',
          folderName: cleanName || 'קבצים מאורח',
          filesCount: childFiles.length,
          createdAt: folder.createdAt || folder.updatedAt,
        });
      });
    });
    return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [memberSpaces]);

  const q = searchQuery.trim().toLowerCase();

  const filteredSummaries = useMemo(() => {
    if (!q) return spaceSummaries;
    return spaceSummaries.filter((s) => s.title.toLowerCase().includes(q));
  }, [spaceSummaries, q]);

  const showPersonalCard = useMemo(() => {
    if (!q) return true;
    return 'שיתוף אישי כללי'.includes(q) || 'אישי'.includes(q);
  }, [q]);

  const filteredIncoming = useMemo(() => {
    if (!q) return incomingRows;
    return incomingRows.filter(
      (r) =>
        r.folderName.toLowerCase().includes(q) ||
        r.spaceTitle.toLowerCase().includes(q)
    );
  }, [incomingRows, q]);

  const filteredSavedLinks = useMemo(() => {
    if (!q) return savedLinks;
    return savedLinks.filter(
      (l) =>
        (l.customLabel || l.name || '').toLowerCase().includes(q) ||
        (l.spaceTitle || '').toLowerCase().includes(q)
    );
  }, [savedLinks, q]);

  // Lazily creates the user's personal general sharing container on first use
  const openPersonalShareFolder = async (action: 'upload' | 'new_folder' | null = null) => {
    if (personalShareSpace) {
      setSelectedInitialTab('my_files');
      setSelectedInitialFolderId(null);
      setPendingAction(action);
      setSelectedSpaceId(personalShareSpace.id);
      return;
    }
    if (isCreatingPersonal) return;
    setIsCreatingPersonal(true);
    try {
      const newId = await addSpace({
        title: 'שיתוף אישי כללי',
        description: 'תיקייה אישית לשיתוף קבצים שלא שייכים למרחב מסוים',
        icon: '📤',
        features: ['fileshare'],
        isPersonalShareHub: true,
        members: [],
      } as any);
      setSelectedInitialTab('my_files');
      setSelectedInitialFolderId(null);
      setPendingAction(action);
      setSelectedSpaceId(newId);
    } catch (err) {
      console.error('Failed to initialize personal share folder:', err);
    } finally {
      setIsCreatingPersonal(false);
    }
  };

  const openSpaceFolder = (
    spaceId: string,
    opts?: {
      tab?: 'my_files' | 'incoming_submissions';
      folderId?: string | null;
      action?: 'upload' | 'new_folder' | null;
    }
  ) => {
    setSelectedInitialTab(opts?.tab || 'my_files');
    setSelectedInitialFolderId(opts?.folderId ?? null);
    setPendingAction(opts?.action || null);
    setSelectedSpaceId(spaceId);
  };

  const handleRemoveSaved = (token: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    removeSavedSharedLink(token);
    setSavedLinks(getSavedSharedLinks());
  };

  const formatShortDate = (raw?: string | number) => {
    if (!raw) return '';
    try {
      const d = new Date(raw);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleDateString('he-IL');
    } catch {
      return '';
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // IN-PLACE DRILL-DOWN VIEW (Apple Files / Google Drive experience — stays inside /shares)
  // ═══════════════════════════════════════════════════════════════════════════
  if (selectedSpace) {
    const isPersonal = Boolean((selectedSpace as any).isPersonalShareHub);
    return (
      <div
        dir="rtl"
        style={{
          minHeight: '100dvh',
          background: '#f8fafc',
          paddingBottom: '5.5rem',
        }}
      >
        <div
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 40,
            padding: '0.65rem 0.85rem 0.55rem',
            background: 'rgba(248,250,252,0.92)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <div style={{ maxWidth: '760px', margin: '0 auto' }}>
            <div
              style={{
                borderRadius: '18px',
                background: isPersonal
                  ? 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%)'
                  : 'linear-gradient(135deg, #1e1b4b 0%, #3730a3 55%, #4f46e5 100%)',
                color: '#ffffff',
                padding: '0.68rem 0.85rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.6rem',
                boxShadow: '0 8px 22px rgba(30,27,75,0.16)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '12px',
                    background: 'rgba(255,255,255,0.16)',
                    border: '1px solid rgba(255,255,255,0.22)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.2rem',
                    flexShrink: 0,
                    overflow: 'hidden',
                  }}
                >
                  {selectedSpace.logoUrl ? (
                    <img
                      src={selectedSpace.logoUrl}
                      alt=""
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <span>{selectedSpace.icon || '📁'}</span>
                  )}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '0.68rem',
                      opacity: 0.85,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.28rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <button
                      type="button"
                      onClick={closeSelectedSpace}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#e0e7ff',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        padding: 0,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                      }}
                    >
                      מרכז שיתופים
                    </button>
                    <span>‹</span>
                    <VersionBadge
                      style={{
                        background: 'rgba(255,255,255,0.16)',
                        color: '#e0e7ff',
                        border: 'none',
                        fontSize: '0.62rem',
                        padding: '0 5px',
                      }}
                    />
                  </div>
                  <h1
                    style={{
                      margin: 0,
                      fontSize: '1.02rem',
                      fontWeight: 900,
                      lineHeight: 1.2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {selectedSpace.title}
                  </h1>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.38rem', flexShrink: 0 }}>
                {!isPersonal && (
                  <Link
                    href={`/space/${selectedSpace.id}`}
                    style={{
                      padding: '0.36rem 0.6rem',
                      borderRadius: '10px',
                      background: 'rgba(255,255,255,0.14)',
                      border: '1px solid rgba(255,255,255,0.22)',
                      color: '#ffffff',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      textDecoration: 'none',
                      whiteSpace: 'nowrap',
                    }}
                    title="עבור למרחב המלא (הוצאות, מסמכים והגדרות)"
                  >
                    פתח מרחב ↗
                  </Link>
                )}
                <button
                  type="button"
                  onClick={closeSelectedSpace}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '999px',
                    background: 'rgba(255,255,255,0.18)',
                    border: '1px solid rgba(255,255,255,0.28)',
                    color: '#ffffff',
                    fontSize: '1rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  title="חזרה למרכז השיתופים"
                  aria-label="חזרה למרכז השיתופים"
                >
                  ↩
                </button>
              </div>
            </div>
          </div>
        </div>

        <main style={{ maxWidth: '760px', margin: '0 auto', padding: '0.75rem 0.85rem' }}>
          <FileShareWidget
            key={`${selectedSpace.id}:${selectedInitialTab}:${selectedInitialFolderId || 'root'}`}
            space={selectedSpace}
            initialWallTab={selectedInitialTab}
            initialFolderId={selectedInitialFolderId}
            autoTriggerAction={pendingAction}
            onAutoTriggerConsumed={() => setPendingAction(null)}
            onBackToSpace={closeSelectedSpace}
          />
        </main>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ROOT DRIVE VIEW OF /shares
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100dvh',
        background: '#f8fafc',
        paddingBottom: '5.5rem',
      }}
    >
      {/* Top Apple-Grade Sticky Header */}
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          padding: '0.7rem 0.9rem 0.65rem',
          background: 'rgba(248,250,252,0.92)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          borderBottom: '1px solid #e2e8f0',
        }}
      >
        <div style={{ maxWidth: '760px', margin: '0 auto' }}>
          <div
            style={{
              borderRadius: '20px',
              background: 'linear-gradient(135deg, #1e1b4b 0%, #3730a3 55%, #4f46e5 100%)',
              color: '#ffffff',
              padding: '0.75rem 0.95rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.65rem',
              boxShadow: '0 10px 26px rgba(30,27,75,0.18)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '13px',
                  background: 'rgba(255,255,255,0.16)',
                  border: '1px solid rgba(255,255,255,0.22)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.25rem',
                  flexShrink: 0,
                }}
              >
                📤
              </div>
              <div style={{ minWidth: 0 }}>
                <h1
                  style={{
                    margin: 0,
                    fontSize: '1.08rem',
                    fontWeight: 900,
                    lineHeight: 1.2,
                  }}
                >
                  מרכז שיתופים
                </h1>
                <div
                  style={{
                    fontSize: '0.72rem',
                    opacity: 0.88,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    marginTop: '2px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span>הקבצים והתיקיות שלך לשיתוף</span>
                  <span>•</span>
                  <VersionBadge
                    style={{
                      background: 'rgba(255,255,255,0.16)',
                      color: '#e0e7ff',
                      border: 'none',
                      fontSize: '0.64rem',
                      padding: '0 5px',
                    }}
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => router.push('/?home=1')}
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '999px',
                background: 'rgba(255,255,255,0.16)',
                border: '1px solid rgba(255,255,255,0.25)',
                color: '#ffffff',
                fontSize: '1.05rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
              title="חזרה למסך הבית"
              aria-label="חזרה למסך הבית"
            >
              ↩
            </button>
          </div>

          {/* Segmented Control (3 clear Apple-grade tabs, guaranteed no horizontal clipping) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: '0.24rem',
              padding: '0.22rem',
              marginTop: '0.65rem',
              borderRadius: '14px',
              background: '#e2e8f0',
            }}
          >
            {[
              {
                id: 'my_folders' as HubTab,
                icon: '📁',
                label: 'שלי',
                badge: spaceSummaries.length + 1,
              },
              {
                id: 'incoming' as HubTab,
                icon: '📥',
                label: 'התקבלו',
                badge: incomingRows.length,
              },
              {
                id: 'shared_with_me' as HubTab,
                icon: '🔗',
                label: 'שיתפו איתי',
                badge: savedLinks.length,
              },
            ].map((t) => {
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  style={{
                    border: 'none',
                    borderRadius: '11px',
                    padding: '0.48rem 0.2rem',
                    fontSize: '0.74rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.2rem',
                    background: isActive ? '#ffffff' : 'transparent',
                    color: isActive ? '#3730a3' : '#475569',
                    boxShadow: isActive ? '0 2px 8px rgba(15,23,42,0.08)' : 'none',
                    transition: 'all 0.15s',
                    whiteSpace: 'nowrap',
                    minWidth: 0,
                    overflow: 'hidden',
                  }}
                >
                  <span>{t.icon}</span>
                  <span>{t.label}</span>
                  {t.badge > 0 && (
                    <span
                      style={{
                        background:
                          t.id === 'incoming' && !isActive
                            ? '#ef4444'
                            : isActive
                            ? '#4f46e5'
                            : '#94a3b8',
                        color: '#ffffff',
                        fontSize: '0.64rem',
                        fontWeight: 900,
                        padding: '1px 5px',
                        borderRadius: '999px',
                        lineHeight: 1.25,
                      }}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main style={{ maxWidth: '760px', margin: '0 auto', padding: '0.85rem 0.9rem' }}>
        {/* Direct Action Bar (Google Drive / Apple Files style) on My Folders tab */}
        {activeTab === 'my_folders' && (
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.85rem' }}>
            <button
              type="button"
              onClick={() => setQuickPickerMode('upload')}
              style={{
                flex: 1.35,
                padding: '0.68rem 0.9rem',
                borderRadius: '13px',
                border: 'none',
                background: 'linear-gradient(135deg, #4f46e5 0%, #3b82f6 100%)',
                color: '#ffffff',
                fontSize: '0.88rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                boxShadow: '0 4px 14px rgba(79,70,229,0.28)',
              }}
            >
              <span>📤</span>
              <span>העלה קובץ לשיתוף</span>
            </button>
            <button
              type="button"
              onClick={() => setQuickPickerMode('new_folder')}
              style={{
                flex: 1,
                padding: '0.68rem 0.75rem',
                borderRadius: '13px',
                border: '1.5px solid #cbd5e1',
                background: '#ffffff',
                color: '#1e293b',
                fontSize: '0.85rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.35rem',
              }}
            >
              <span>📁</span>
              <span>תיקייה חדשה</span>
            </button>
          </div>
        )}

        {/* Search Input */}
        <div style={{ marginBottom: '0.9rem' }}>
          <input
            type="text"
            placeholder={
              activeTab === 'my_folders'
                ? '🔍 חפש תיקייה או מרחב...'
                : activeTab === 'incoming'
                ? '🔍 חפש קובץ שהתקבל או שם ספק...'
                : '🔍 חפש קישור ששותף איתך...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '0.62rem 0.9rem',
              borderRadius: '13px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              fontSize: '0.88rem',
              color: '#0f172a',
              outline: 'none',
            }}
          />
        </div>

        {/* TAB 1: MY FOLDERS (Personal Share Folder + All Spaces as Drive Folders) */}
        {activeTab === 'my_folders' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {!isSpacesLoaded ? (
              <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: '#64748b', fontSize: '0.9rem' }}>
                טוען תיקיות שיתוף...
              </div>
            ) : (
              <>
                {/* Pinned Personal General Sharing Folder */}
                {showPersonalCard && (
                  <button
                    type="button"
                    disabled={isCreatingPersonal}
                    onClick={() => openPersonalShareFolder(null)}
                    style={{
                      width: '100%',
                      textAlign: 'right',
                      background: 'linear-gradient(135deg, #eef2ff 0%, #ffffff 65%)',
                      border: '1.5px solid #a5b4fc',
                      borderRadius: '16px',
                      padding: '0.85rem 0.95rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      cursor: isCreatingPersonal ? 'wait' : 'pointer',
                      boxShadow: '0 4px 14px rgba(79,70,229,0.08)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                      <div
                        style={{
                          width: '46px',
                          height: '46px',
                          borderRadius: '14px',
                          background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                          color: '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.35rem',
                          flexShrink: 0,
                          boxShadow: '0 4px 10px rgba(79,70,229,0.24)',
                        }}
                      >
                        📤
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '0.96rem', fontWeight: 900, color: '#1e1b4b' }}>
                            שיתוף אישי כללי
                          </span>
                          <span
                            style={{
                              fontSize: '0.66rem',
                              fontWeight: 900,
                              padding: '1px 7px',
                              borderRadius: '999px',
                              background: '#e0e7ff',
                              color: '#3730a3',
                            }}
                          >
                            אישי
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: '0.76rem',
                            color: '#475569',
                            marginTop: '3px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            flexWrap: 'wrap',
                          }}
                        >
                          {personalSummary && (personalSummary.filesCount > 0 || personalSummary.foldersCount > 0) ? (
                            <>
                              <span>{personalSummary.filesCount} קבצים</span>
                              {personalSummary.foldersCount > 0 && <span>• {personalSummary.foldersCount} תיקיות</span>}
                              {personalSummary.recipientsCount > 0 && (
                                <span style={{ color: '#059669', fontWeight: 800 }}>
                                  • 👥 {personalSummary.recipientsCount} נמענים
                                </span>
                              )}
                            </>
                          ) : (
                            <span>לשיתוף קבצים מהיר שלא שייך למרחב מסוים</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 900,
                        color: '#4338ca',
                        flexShrink: 0,
                      }}
                    >
                      {isCreatingPersonal ? 'פותח...' : 'פתח ←'}
                    </div>
                  </button>
                )}

                {/* Project / Space Folders */}
                {filteredSummaries.length > 0 && (
                  <div
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      color: '#64748b',
                      marginTop: '0.35rem',
                      paddingRight: '0.2rem',
                    }}
                  >
                    תיקיות לפי מרחבים ({filteredSummaries.length})
                  </div>
                )}

                {filteredSummaries.map((sp) => (
                  <button
                    key={sp.spaceId}
                    type="button"
                    onClick={() => openSpaceFolder(sp.spaceId)}
                    style={{
                      width: '100%',
                      textAlign: 'right',
                      background: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '16px',
                      padding: '0.82rem 0.95rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      cursor: 'pointer',
                      boxShadow: '0 2px 8px rgba(15,23,42,0.03)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                      <div
                        style={{
                          width: '44px',
                          height: '44px',
                          borderRadius: '13px',
                          background: '#f1f5f9',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.35rem',
                          overflow: 'hidden',
                          flexShrink: 0,
                        }}
                      >
                        {sp.logoUrl ? (
                          <img
                            src={sp.logoUrl}
                            alt=""
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <span>{sp.icon}</span>
                        )}
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '0.95rem',
                            fontWeight: 900,
                            color: '#0f172a',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {sp.title}
                        </div>
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: '#64748b',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            flexWrap: 'wrap',
                            marginTop: '3px',
                          }}
                        >
                          <span>{sp.filesCount} קבצים</span>
                          {sp.foldersCount > 0 && <span>• {sp.foldersCount} תיקיות</span>}
                          {sp.recipientsCount > 0 && (
                            <span style={{ color: '#059669', fontWeight: 800 }}>
                              • 👥 {sp.recipientsCount} נמענים
                            </span>
                          )}
                          {sp.incomingCount > 0 && (
                            <span style={{ color: '#4f46e5', fontWeight: 800 }}>
                              • 📥 {sp.incomingCount} התקבלו
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 800,
                        color: '#4f46e5',
                        flexShrink: 0,
                      }}
                    >
                      פתח ←
                    </div>
                  </button>
                ))}
              </>
            )}
          </div>
        )}

        {/* TAB 2: INCOMING FROM GUESTS / SUPPLIERS (Opens in-place inside /shares!) */}
        {activeTab === 'incoming' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div
              style={{
                fontSize: '0.78rem',
                color: '#475569',
                background: '#eef2ff',
                border: '1px solid #c7d2fe',
                borderRadius: '12px',
                padding: '0.58rem 0.8rem',
                lineHeight: 1.45,
              }}
            >
              💡 כאן מופיעים הצעות מחיר וקבצים שספקים, קבלנים או אורחים העלו אליך דרך קישורי השיתוף ששלחת.
            </div>

            {filteredIncoming.length === 0 ? (
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '18px',
                  padding: '2.2rem 1.2rem',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '2.2rem', marginBottom: '0.5rem' }}>📥</div>
                <div style={{ fontWeight: 900, color: '#0f172a', marginBottom: '0.35rem' }}>
                  עדיין לא התקבלו קבצים מאורחים
                </div>
                <div style={{ fontSize: '0.82rem', color: '#64748b', lineHeight: 1.5 }}>
                  ברגע שספק או אורח יעלה לך קובץ דרך קישור שיתוף ששלחת, הוא יופיע כאן אוטומטית.
                </div>
              </div>
            ) : (
              filteredIncoming.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() =>
                    openSpaceFolder(row.spaceId, {
                      tab: 'incoming_submissions',
                      folderId: row.id.split('__')[1] || null,
                    })
                  }
                  style={{
                    width: '100%',
                    textAlign: 'right',
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '16px',
                    padding: '0.85rem 0.95rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 8px rgba(15,23,42,0.03)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '0.95rem',
                        fontWeight: 900,
                        color: '#0f172a',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                      }}
                    >
                      <span>📥</span>
                      <span
                        style={{
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {row.folderName}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.76rem',
                        color: '#64748b',
                        marginTop: '3px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontWeight: 800, color: '#3730a3' }}>
                        {row.spaceIcon} {row.spaceTitle}
                      </span>
                      <span>• {row.filesCount} קבצים</span>
                      {row.createdAt && <span>• {formatShortDate(row.createdAt)}</span>}
                    </div>
                  </div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#4f46e5', flexShrink: 0 }}>
                    פתח ←
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {/* TAB 3: SHARED WITH ME */}
        {activeTab === 'shared_with_me' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {filteredSavedLinks.length === 0 ? (
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '18px',
                  padding: '2.2rem 1.2rem',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '2.2rem', marginBottom: '0.5rem' }}>🔗</div>
                <div style={{ fontWeight: 900, color: '#0f172a', marginBottom: '0.35rem' }}>
                  אין עדיין קישורים ששותפו איתך
                </div>
                <div style={{ fontSize: '0.82rem', color: '#64748b', lineHeight: 1.5 }}>
                  כל קישור שיתוף שתפתח מחברים, ספקים או שותפים יישמר כאן אוטומטית לגישה מהירה.
                </div>
              </div>
            ) : (
              filteredSavedLinks.map((link) => (
                <div
                  key={link.token}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '16px',
                    padding: '0.82rem 0.9rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.65rem',
                    boxShadow: '0 2px 8px rgba(15,23,42,0.03)',
                  }}
                >
                  <Link
                    href={link.url || `/share/${link.token}`}
                    style={{
                      textDecoration: 'none',
                      color: 'inherit',
                      flex: 1,
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.95rem',
                        fontWeight: 900,
                        color: '#0f172a',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {link.itemType === 'folder' ? '📁' : '📄'} {link.customLabel || link.name || 'קובץ משותף'}
                    </div>
                    <div
                      style={{
                        fontSize: '0.75rem',
                        color: '#64748b',
                        marginTop: '3px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      {link.spaceTitle && <span>{link.spaceTitle}</span>}
                      {link.lastOpenedAt && <span>• {formatShortDate(link.lastOpenedAt)}</span>}
                    </div>
                  </Link>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                    <Link
                      href={link.url || `/share/${link.token}`}
                      style={{
                        padding: '0.42rem 0.72rem',
                        borderRadius: '10px',
                        background: '#eef2ff',
                        color: '#3730a3',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        textDecoration: 'none',
                      }}
                    >
                      פתח
                    </Link>
                    <button
                      type="button"
                      onClick={(e) => handleRemoveSaved(link.token, e)}
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '9px',
                        border: '1px solid #fecaca',
                        background: '#fef2f2',
                        color: '#dc2626',
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      title="הסר מהרשימה"
                      aria-label="הסר מהרשימה"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* 1-Tap Destination Picker Modal for "+ העלה קובץ" / "+ תיקייה חדשה" */}
      {quickPickerMode && (
        <div
          onClick={() => setQuickPickerMode(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100025,
            background: 'rgba(15,23,42,0.52)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '0.75rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '480px',
              maxHeight: '78dvh',
              overflowY: 'auto',
              background: '#ffffff',
              borderRadius: '22px',
              padding: '1rem',
              boxShadow: '0 20px 50px rgba(15,23,42,0.28)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '0.75rem',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 900, color: '#0f172a' }}>
                  {quickPickerMode === 'upload' ? '📤 לאן להעלות את הקובץ?' : '📁 איפה ליצור תיקייה חדשה?'}
                </h2>
                <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px' }}>
                  בחר תיקיית יעד — נישאר בתוך מרכז השיתופים
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickPickerMode(null)}
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '999px',
                  border: 'none',
                  background: '#f1f5f9',
                  color: '#475569',
                  fontSize: '0.95rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {/* First choice: Personal General Share Folder */}
              <button
                type="button"
                onClick={() => {
                  const action = quickPickerMode;
                  setQuickPickerMode(null);
                  openPersonalShareFolder(action);
                }}
                style={{
                  width: '100%',
                  textAlign: 'right',
                  padding: '0.78rem 0.9rem',
                  borderRadius: '14px',
                  border: '1.5px solid #a5b4fc',
                  background: '#eef2ff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.6rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <span style={{ fontSize: '1.3rem' }}>📤</span>
                  <div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#1e1b4b' }}>
                      שיתוף אישי כללי
                    </div>
                    <div style={{ fontSize: '0.73rem', color: '#4338ca' }}>
                      תיקייה אישית — לא קשורה למרחב מסוים
                    </div>
                  </div>
                </div>
                <span style={{ fontSize: '0.8rem', fontWeight: 900, color: '#4338ca' }}>בחר ←</span>
              </button>

              {spaceSummaries.map((sp) => (
                <button
                  key={sp.spaceId}
                  type="button"
                  onClick={() => {
                    const action = quickPickerMode;
                    setQuickPickerMode(null);
                    openSpaceFolder(sp.spaceId, { action });
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'right',
                    padding: '0.72rem 0.9rem',
                    borderRadius: '14px',
                    border: '1px solid #e2e8f0',
                    background: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                    <span style={{ fontSize: '1.2rem' }}>{sp.icon}</span>
                    <span
                      style={{
                        fontSize: '0.9rem',
                        fontWeight: 800,
                        color: '#0f172a',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {sp.title}
                    </span>
                  </div>
                  <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#64748b' }}>בחר ←</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
