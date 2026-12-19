'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSpaces } from '@/app/context/SpacesContext';
import { APP_VERSION } from '@/constants/version';
import { isIncomingSubmissionFolder } from '@/utils/fileShareUtils';
import {
  getSavedSharedLinks,
  removeSavedSharedLink,
  updateSavedSharedLinkLabel,
  type SavedSharedLinkItem,
} from '@/utils/savedSharedLinksUtils';
import { useTabHistoryStack } from '@/hooks/useTabHistoryStack';
import { triggerSingleStepBack } from '@/hooks/useHardwareBack';

type SharesHubTab = 'my_shares' | 'incoming' | 'received';

/**
 * Apple-Grade Central Sharing Hub (`/shares`) — Single Source of Truth (DRY).
 * Aggregates across ALL active spaces without duplicating a single file:
 * 1. `📤 שיתפתי` — All spaces' Sharing Walls & active outbound share links.
 * 2. `📥 הגשות` — Unified inbox of all supplier/guest submissions from every space.
 * 3. `🔗 שיתפו איתי` — Saved external share links shared with the user (replaces floating Home pill!).
 */
export default function CentralSharesHubPage() {
  const router = useRouter();
  const { spaces, isLoaded } = useSpaces() as any;
  const [activeTab, setActiveTab] = useTabHistoryStack<SharesHubTab>('my_shares', 'centralSharesTab');
  const [searchQuery, setSearchQuery] = useState('');
  const [savedLinks, setSavedLinks] = useState<SavedSharedLinkItem[]>([]);
  const [editingToken, setEditingToken] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setSavedLinks(getSavedSharedLinks());
    sync();
    window.addEventListener('myspace:saved_links_updated', sync);
    return () => window.removeEventListener('myspace:saved_links_updated', sync);
  }, []);

  const activeSpaces = useMemo(() => {
    if (!Array.isArray(spaces)) return [];
    return spaces.filter((s: any) => s && !s.deletedAt && s.status !== 'pending_deletion');
  }, [spaces]);

  // 1. Spaces with Sharing Wall / shared items
  const sharedSpacesSummary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeSpaces
      .filter((sp: any) => {
        const hasFs = Array.isArray(sp.features) && sp.features.includes('fileshare');
        const hasItems = Array.isArray(sp.fileShareItems) && sp.fileShareItems.some((i: any) => !i?.deletedAt);
        return hasFs || hasItems;
      })
      .map((sp: any) => {
        const items = (Array.isArray(sp.fileShareItems) ? sp.fileShareItems : []).filter((i: any) => i && !i.deletedAt);
        const ownerItems = items.filter((i: any) => !isIncomingSubmissionFolder(i));
        const filesCount = ownerItems.filter((i: any) => i.type === 'file').length;
        const foldersCount = ownerItems.filter((i: any) => i.type === 'folder' && !String(i.id).startsWith('wall_') && i.id !== '__root_wall__').length;
        const recipientsCount = items.reduce((acc: number, it: any) => acc + (it?.shareLink?.recipients?.length || 0), 0);
        const activeLinksCount = items.filter((it: any) => it?.shareLink?.isActive).length;
        const previewItems = ownerItems
          .filter((i: any) => !String(i.id).startsWith('wall_') && i.id !== '__root_wall__')
          .slice(0, 4);
        return {
          space: sp,
          filesCount,
          foldersCount,
          recipientsCount,
          activeLinksCount,
          previewItems,
        };
      })
      .filter((entry: any) => {
        if (!q) return true;
        if ((entry.space.title || '').toLowerCase().includes(q)) return true;
        return entry.previewItems.some((it: any) => (it.name || '').toLowerCase().includes(q));
      })
      .sort((a: any, b: any) => (b.recipientsCount + b.filesCount) - (a.recipientsCount + a.filesCount));
  }, [activeSpaces, searchQuery]);

  // 2. Unified Incoming Submissions across ALL spaces
  const allIncomingSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: Array<{
      id: string;
      spaceId: string;
      spaceTitle: string;
      spaceIcon: string;
      folderName: string;
      filesCount: number;
      createdAt: number;
    }> = [];

    activeSpaces.forEach((sp: any) => {
      const items = (Array.isArray(sp.fileShareItems) ? sp.fileShareItems : []).filter((i: any) => i && !i.deletedAt);
      const incomingFolders = items.filter((i: any) => i.type === 'folder' && isIncomingSubmissionFolder(i));
      incomingFolders.forEach((folder: any) => {
        const childFilesCount = items.filter((i: any) => i.type === 'file' && i.parentId === folder.id).length;
        if (q && !(folder.name || '').toLowerCase().includes(q) && !(sp.title || '').toLowerCase().includes(q)) {
          return;
        }
        list.push({
          id: `${sp.id}_${folder.id}`,
          spaceId: sp.id,
          spaceTitle: sp.title || 'מרחב',
          spaceIcon: sp.icon || '📁',
          folderName: folder.name || 'הגשה חדשה',
          filesCount: childFilesCount,
          createdAt: Number(folder.createdAt || 0),
        });
      });
    });

    return list.sort((a, b) => b.createdAt - a.createdAt);
  }, [activeSpaces, searchQuery]);

  const filteredSavedLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return savedLinks;
    return savedLinks.filter(
      (l) =>
        (l.customLabel || '').toLowerCase().includes(q) ||
        (l.name || '').toLowerCase().includes(q)
    );
  }, [savedLinks, searchQuery]);

  const handleBack = () => {
    if (triggerSingleStepBack()) return;
    router.push('/');
  };

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100dvh',
        background: '#f8fafc',
        paddingTop: 'calc(108px + env(safe-area-inset-top, 0px))',
        paddingBottom: '5rem',
        paddingLeft: '0.8rem',
        paddingRight: '0.8rem',
      }}
    >
      {/* Frozen Apple-Grade Indigo Header + 3-Tab Segmented Control */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 95,
          background: 'rgba(248, 250, 252, 0.96)',
          backdropFilter: 'blur(12px)',
          paddingTop: 'max(0.35rem, env(safe-area-inset-top))',
          paddingBottom: '0.45rem',
          paddingLeft: '0.75rem',
          paddingRight: '0.75rem',
          boxShadow: '0 4px 16px rgba(15, 23, 42, 0.08)',
        }}
      >
        <div style={{ maxWidth: '720px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <div
            style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #312e81 58%, #4f46e5 100%)',
              borderRadius: '16px',
              padding: '0.58rem 0.85rem',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              boxShadow: '0 6px 18px rgba(15, 23, 42, 0.16)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '11px',
                  background: 'rgba(255, 255, 255, 0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.2rem',
                  flexShrink: 0,
                }}
              >
                📤
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.98rem', fontWeight: 900, lineHeight: 1.2 }}>
                  מרכז שיתופים
                </div>
                <div style={{ fontSize: '0.66rem', color: '#c7d2fe', fontWeight: 700 }}>
                  כל הקבצים המשותפים, ההגשות והקישורים • {APP_VERSION}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleBack}
              title="חזרה"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '50%',
                border: '1.5px solid rgba(255,255,255,0.4)',
                background: 'rgba(255,255,255,0.16)',
                color: '#ffffff',
                fontSize: '1rem',
                fontWeight: 900,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              ↩
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: '0.25rem',
              padding: '0.22rem',
              background: '#e2e8f0',
              borderRadius: '13px',
            }}
          >
            {[
              { id: 'my_shares' as const, icon: '📤', label: 'שיתפתי', count: sharedSpacesSummary.length },
              { id: 'incoming' as const, icon: '📥', label: 'הגשות', count: allIncomingSubmissions.length, alert: true },
              { id: 'received' as const, icon: '🔗', label: 'שיתפו איתי', count: savedLinks.length },
            ].map((t) => {
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  style={{
                    border: 'none',
                    borderRadius: '10px',
                    padding: '0.45rem 0.2rem',
                    background: isActive ? '#ffffff' : 'transparent',
                    color: isActive ? '#312e81' : '#475569',
                    fontWeight: isActive ? 900 : 700,
                    fontSize: '0.76rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.28rem',
                    boxShadow: isActive ? '0 2px 8px rgba(15,23,42,0.09)' : 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span>{t.icon}</span>
                  <span>{t.label}</span>
                  {t.count > 0 && (
                    <span
                      style={{
                        background: t.alert && !isActive ? '#ef4444' : isActive ? '#4f46e5' : '#94a3b8',
                        color: '#ffffff',
                        borderRadius: '999px',
                        padding: '0 5px',
                        fontSize: '0.64rem',
                        fontWeight: 900,
                        lineHeight: 1.45,
                      }}
                    >
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <div style={{ maxWidth: '720px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <input
          type="text"
          placeholder="🔍 חפש קובץ, מרחב, הגשה או קישור..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            width: '100%',
            padding: '0.62rem 0.85rem',
            borderRadius: '12px',
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            fontSize: '0.86rem',
            color: '#0f172a',
            boxSizing: 'border-box',
          }}
        />

        {/* TAB 1: OUTBOUND SHARED SPACES */}
        {activeTab === 'my_shares' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {!isLoaded ? (
              <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>טוען שיתופים...</div>
            ) : sharedSpacesSummary.length === 0 ? (
              <div style={{ background: '#ffffff', borderRadius: '18px', border: '1.5px dashed #cbd5e1', padding: '2rem 1.25rem', textAlign: 'center' }}>
                <div style={{ fontSize: '2.2rem', marginBottom: '0.5rem' }}>📤</div>
                <div style={{ fontWeight: 900, fontSize: '1rem', color: '#0f172a', marginBottom: '0.35rem' }}>
                  עדיין לא שיתפת קבצים
                </div>
                <p style={{ margin: '0 auto 1rem', fontSize: '0.83rem', color: '#64748b', maxWidth: '340px', lineHeight: 1.5 }}>
                  בכל מרחב שתפתח, טאב <strong>קיר שיתוף</strong> מאפשר לשתף קבצים ותיקיות בקישור מאובטח ולקבל הצעות מחיר מספקים.
                </p>
                <Link
                  href="/space/new"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.62rem 1.15rem',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.85rem',
                    textDecoration: 'none',
                  }}
                >
                  <span>➕</span>
                  <span>פתח מרחב חדש</span>
                </Link>
              </div>
            ) : (
              sharedSpacesSummary.map(({ space, filesCount, foldersCount, recipientsCount, previewItems }: any) => (
                <div
                  key={space.id}
                  style={{
                    background: '#ffffff',
                    borderRadius: '18px',
                    border: '1px solid #e2e8f0',
                    padding: '0.9rem 1rem',
                    boxShadow: '0 4px 14px rgba(15, 23, 42, 0.04)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.6rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                      <div
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '12px',
                          background: '#eef2ff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.35rem',
                          flexShrink: 0,
                          overflow: 'hidden',
                        }}
                      >
                        {space.logoUrl ? (
                          <img src={space.logoUrl} alt={space.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          space.icon || '📁'
                        )}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 900, fontSize: '0.96rem', color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {space.title}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700, display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span>📄 {filesCount} קבצים</span>
                          {foldersCount > 0 && <span>• 📁 {foldersCount} תיקיות</span>}
                          {recipientsCount > 0 && <span style={{ color: '#059669' }}>• 🔗 {recipientsCount} נמענים</span>}
                        </div>
                      </div>
                    </div>

                    <Link
                      href={`/space/${space.id}?tab=fileshare`}
                      style={{
                        padding: '0.45rem 0.78rem',
                        borderRadius: '11px',
                        background: '#eef2ff',
                        border: '1px solid #c7d2fe',
                        color: '#3730a3',
                        fontWeight: 800,
                        fontSize: '0.78rem',
                        textDecoration: 'none',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      פתח קיר ←
                    </Link>
                  </div>

                  {previewItems.length > 0 && (
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {previewItems.map((it: any) => (
                        <Link
                          key={it.id}
                          href={`/space/${space.id}?tab=fileshare`}
                          style={{
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            color: '#334155',
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            borderRadius: '9px',
                            padding: '3px 8px',
                            textDecoration: 'none',
                            maxWidth: '170px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {it.type === 'folder' ? '📁' : '📄'} {it.name}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 2: UNIFIED INCOMING SUBMISSIONS */}
        {activeTab === 'incoming' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {allIncomingSubmissions.length === 0 ? (
              <div style={{ background: '#ffffff', borderRadius: '18px', border: '1.5px dashed #cbd5e1', padding: '2rem 1.25rem', textAlign: 'center' }}>
                <div style={{ fontSize: '2.2rem', marginBottom: '0.45rem' }}>📥</div>
                <div style={{ fontWeight: 900, fontSize: '0.98rem', color: '#0f172a' }}>אין כרגע הצעות או הגשות מספקים</div>
                <p style={{ margin: '0.3rem auto 0', fontSize: '0.82rem', color: '#64748b', maxWidth: '330px' }}>
                  כשספק או לקוח יעלו אליך קבצים דרך קישור שיתוף מאובטח, הם יופיעו כאן מיד במקום אחד.
                </p>
              </div>
            ) : (
              allIncomingSubmissions.map((sub) => (
                <Link
                  key={sub.id}
                  href={`/space/${sub.spaceId}?tab=fileshare`}
                  style={{
                    background: '#ffffff',
                    borderRadius: '16px',
                    border: '1px solid #c7d2fe',
                    padding: '0.85rem 1rem',
                    textDecoration: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem',
                    boxShadow: '0 4px 12px rgba(79, 70, 229, 0.06)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 900, fontSize: '0.94rem', color: '#0f172a' }}>
                      📥 {sub.folderName}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: '0.2rem', display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <span style={{ color: '#4338ca', fontWeight: 800 }}>{sub.spaceIcon} {sub.spaceTitle}</span>
                      <span>• {sub.filesCount} קבצים</span>
                      {sub.createdAt > 0 && <span>• {new Date(sub.createdAt).toLocaleDateString('he-IL')}</span>}
                    </div>
                  </div>
                  <span style={{ fontWeight: 900, fontSize: '0.82rem', color: '#4f46e5', whiteSpace: 'nowrap' }}>
                    צפה ←
                  </span>
                </Link>
              ))
            )}
          </div>
        )}

        {/* TAB 3: SAVED LINKS SHARED WITH ME (Replaces Floating Purple Home Pill!) */}
        {activeTab === 'received' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {filteredSavedLinks.length === 0 ? (
              <div style={{ background: '#ffffff', borderRadius: '18px', border: '1.5px dashed #cbd5e1', padding: '2rem 1.25rem', textAlign: 'center' }}>
                <div style={{ fontSize: '2.2rem', marginBottom: '0.45rem' }}>🔗</div>
                <div style={{ fontWeight: 900, fontSize: '0.98rem', color: '#0f172a' }}>אין עדיין קישורים ששותפו איתך</div>
                <p style={{ margin: '0.3rem auto 0', fontSize: '0.82rem', color: '#64748b', maxWidth: '330px' }}>
                  כל קישור שיתוף שתקבל ותפתח ב-MySpace יישמר כאן אוטומטית לגישה מהירה.
                </p>
              </div>
            ) : (
              filteredSavedLinks.map((link) => {
                const isEditing = editingToken === link.token;
                return (
                  <div
                    key={link.token}
                    style={{
                      background: '#ffffff',
                      borderRadius: '16px',
                      border: '1px solid #e2e8f0',
                      padding: '0.85rem 0.95rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.55rem',
                      boxShadow: '0 3px 10px rgba(15, 23, 42, 0.04)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      {isEditing ? (
                        <div style={{ display: 'flex', gap: '0.35rem', flex: 1 }}>
                          <input
                            type="text"
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            style={{ flex: 1, padding: '0.4rem 0.6rem', borderRadius: '9px', border: '1.5px solid #4f46e5', fontSize: '0.84rem' }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              updateSavedSharedLinkLabel(link.token, editingText);
                              setEditingToken(null);
                            }}
                            style={{ padding: '0.4rem 0.7rem', borderRadius: '9px', border: 'none', background: '#4f46e5', color: '#fff', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
                          >
                            שמור
                          </button>
                        </div>
                      ) : (
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 900, fontSize: '0.92rem', color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            🔗 {link.customLabel || link.name}
                          </div>
                          {link.lastOpenedAt && (
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                              נפתח לאחרונה: {new Date(link.lastOpenedAt).toLocaleDateString('he-IL')}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <Link
                        href={`/share/${link.token}`}
                        style={{
                          flex: 1.2,
                          padding: '0.45rem 0.7rem',
                          borderRadius: '10px',
                          background: '#4f46e5',
                          color: '#ffffff',
                          fontWeight: 800,
                          fontSize: '0.78rem',
                          textDecoration: 'none',
                          textAlign: 'center',
                        }}
                      >
                        פתח שיתוף
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          const url = `${window.location.origin}/share/${link.token}`;
                          navigator.clipboard?.writeText(url).catch(() => {});
                          setCopiedToken(link.token);
                          setTimeout(() => setCopiedToken(null), 1800);
                        }}
                        style={{ padding: '0.45rem 0.65rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', fontWeight: 700, fontSize: '0.76rem', cursor: 'pointer' }}
                      >
                        {copiedToken === link.token ? '✓ הועתק' : 'העתק'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingToken(link.token);
                          setEditingText(link.customLabel || link.name);
                        }}
                        style={{ padding: '0.45rem 0.6rem', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', fontWeight: 700, fontSize: '0.76rem', cursor: 'pointer' }}
                      >
                        ✏️
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSavedSharedLink(link.token)}
                        style={{ padding: '0.45rem 0.6rem', borderRadius: '10px', border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontWeight: 700, fontSize: '0.76rem', cursor: 'pointer' }}
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
