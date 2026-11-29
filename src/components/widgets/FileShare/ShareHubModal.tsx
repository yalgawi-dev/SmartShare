'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/app/context/AuthContext';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { buildWhatsAppShareUrl, type FileShareItem, type RecipientRole, type RecipientShareLink } from '@/utils/fileShareUtils';
import {
  loadSavedShareDirectory,
  saveSavedShareDirectory,
  type SavedShareContact,
  type SavedShareDirectory,
  type SavedShareGroup,
} from '@/utils/shareContactsStore';
import { APP_VERSION } from '@/constants/version';
import { buildPersonalHebrewShareMessage } from '@/utils/shareMessageFormatter';

interface ShareHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  spaceId: string;
  spaceTitle: string;
  items: FileShareItem[];
  wallShareConfig?: any;
  wallShareItem?: FileShareItem;
  onOpenItemShare: (item: FileShareItem) => void;
  onPreviewFile?: (file: FileShareItem, allContainedFiles?: FileShareItem[]) => void;
}

interface AggregatedPersonShare {
  key: string;
  name: string;
  phone?: string;
  profession?: string;
  role?: RecipientRole;
  totalViews: number;
  totalDurationSeconds: number;
  lastViewedAt?: number;
  entries: Array<{
    item: FileShareItem;
    recipient: RecipientShareLink;
  }>;
}

function formatDurationHebrew(seconds?: number): string {
  const s = Math.max(0, Math.round(Number(seconds || 0)));
  if (s === 0) return '';
  if (s < 60) return `${s} שנ׳`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins < 60) return rem > 0 ? `${mins} דק׳ ${rem} שנ׳` : `${mins} דק׳`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs} שע׳ ${remMins} דק׳` : `${hrs} שע׳`;
}

function formatLastSeen(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '';
  try {
    return new Date(ts).toLocaleString('he-IL', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

const GROUP_ICONS = ['🏗️', '📐', '🏠', '🤝', '⚡', '⭐'];

export const ShareHubModal: React.FC<ShareHubModalProps> = ({
  isOpen,
  onClose,
  spaceId,
  spaceTitle,
  items,
  wallShareConfig,
  wallShareItem,
  onOpenItemShare,
  onPreviewFile,
}) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'people' | 'directory' | 'items'>('people');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [liveShareDocs, setLiveShareDocs] = useState<any[]>([]);
  const [loadingLive, setLoadingLive] = useState(false);

  // Permanent Address Book & Groups state
  const [directory, setDirectory] = useState<SavedShareDirectory>({ contacts: [], groups: [], updatedAt: 0 });
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactRole, setNewContactRole] = useState<RecipientRole>('provider');

  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupIcon, setNewGroupIcon] = useState('🏗️');
  const [selectedGroupContactIds, setSelectedGroupContactIds] = useState<string[]>([]);

  useHardwareBack(isOpen, onClose, 'share_hub_modal');

  useEffect(() => {
    if (!isOpen) return;
    if (user?.id) {
      loadSavedShareDirectory(user.id).then(setDirectory).catch(() => {});
    }
    if (!spaceId) return;
    let cancelled = false;
    setLoadingLive(true);
    getDocs(query(collection(db, 'shared_links'), where('spaceId', '==', spaceId)))
      .then((snap) => {
        if (cancelled) return;
        const docs = snap.docs.map((d) => ({ token: d.id, ...(d.data() as any) }));
        setLiveShareDocs(docs);
      })
      .catch((err) => {
        console.warn('[ShareHubModal] live shared_links fetch warning:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingLive(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, user?.id, spaceId]);

  // Merge live Firestore `shared_links` docs with local `items` + `wallShareItem` so 100% of shares & real-time stats appear!
  const allSharedItems = useMemo(() => {
    const byItemId = new Map<string, FileShareItem>();
    const localItemsById = new Map<string, FileShareItem>();
    for (const it of items || []) {
      if (it?.id) localItemsById.set(it.id, it);
    }

    const ensureItem = (itemId: string, fallbackName: string, fallbackType: 'file' | 'folder' = 'folder'): FileShareItem => {
      const existing = byItemId.get(itemId);
      if (existing) return existing;
      const local = localItemsById.get(itemId);
      const base: FileShareItem = local
        ? { ...local, shareLink: local.shareLink ? { ...local.shareLink, recipients: [...(local.shareLink.recipients || [])] } : undefined }
        : {
            id: itemId,
            spaceId,
            name: fallbackName || spaceTitle || 'קיר שיתוף',
            type: fallbackType,
            parentId: null,
            createdAt: Date.now(),
            createdBy: user?.id || '',
            creatorName: user?.realName || 'מנהל',
            allowedPartners: [],
          };
      byItemId.set(itemId, base);
      return base;
    };

    const mergeRecipient = (targetItem: FileShareItem, rec: RecipientShareLink) => {
      if (!targetItem.shareLink) {
        targetItem.shareLink = {
          token: rec.token || '',
          enabled: true,
          requirePin: false,
          expiresAt: null,
          allowDownload: true,
          createdAt: rec.createdAt || Date.now(),
          viewCount: 0,
          recipients: [],
        };
      }
      const list = Array.isArray(targetItem.shareLink.recipients) ? targetItem.shareLink.recipients : [];
      const cleanName = String(rec.recipientName || '').trim().toLowerCase();
      const idx = list.findIndex(
        (existing) =>
          (rec.token && existing.token === rec.token) ||
          (rec.id && existing.id === rec.id) ||
          (cleanName && String(existing.recipientName || '').trim().toLowerCase() === cleanName)
      );
      if (idx >= 0) {
        const cur = list[idx];
        list[idx] = {
          ...cur,
          ...rec,
          viewCount: Math.max(Number(cur.viewCount || 0), Number(rec.viewCount || 0)),
          totalDurationSeconds: Math.max(Number(cur.totalDurationSeconds || 0), Number(rec.totalDurationSeconds || 0)),
          lastViewedAt: Math.max(Number(cur.lastViewedAt || 0), Number(rec.lastViewedAt || 0)) || undefined,
          phone: cur.phone || rec.phone,
          profession: cur.profession || rec.profession,
        };
      } else {
        list.push(rec);
      }
      targetItem.shareLink.recipients = list;
    };

    // 1. Seed from wallShareItem + space items
    if (wallShareItem && (wallShareConfig?.enabled || wallShareConfig?.recipients?.length)) {
      const target = ensureItem(wallShareItem.id, wallShareItem.name || spaceTitle, 'folder');
      target.shareLink = { ...wallShareConfig, recipients: [...(wallShareConfig.recipients || [])] };
    }
    for (const it of items || []) {
      if (it?.shareLink?.enabled || (it?.shareLink?.recipients && it.shareLink.recipients.length > 0)) {
        const target = ensureItem(it.id, it.name, it.type);
        target.shareLink = { ...it.shareLink, recipients: [...(it.shareLink.recipients || [])] };
      }
    }

    // 2. Overlay authoritative live data from Firestore `shared_links` (real viewCount, totalDurationSeconds, lastViewedAt, and ALL recipients!)
    for (const docData of liveShareDocs) {
      const itemId = String(docData.itemId || `wall_${spaceId}`);
      const itemName = String(docData.itemName || docData.spaceTitle || spaceTitle || 'פריט משותף');
      const itemType: 'file' | 'folder' = docData.itemType === 'file' ? 'file' : 'folder';
      const target = ensureItem(itemId, itemName, itemType);

      if (!target.shareLink) {
        target.shareLink = {
          token: docData.token,
          enabled: docData.enabled !== false,
          requirePin: Boolean(docData.requirePin),
          expiresAt: docData.expiresAt ?? null,
          allowDownload: docData.allowDownload !== false,
          createdAt: Number(docData.createdAt || Date.now()),
          viewCount: Number(docData.viewCount || 0),
          totalDurationSeconds: Number(docData.totalDurationSeconds || 0),
          lastViewedAt: Number(docData.lastViewedAt || 0) || undefined,
          recipients: [],
        };
      } else {
        target.shareLink.viewCount = Math.max(Number(target.shareLink.viewCount || 0), Number(docData.viewCount || 0));
        target.shareLink.totalDurationSeconds = Math.max(
          Number(target.shareLink.totalDurationSeconds || 0),
          Number(docData.totalDurationSeconds || 0)
        );
        const lv = Math.max(Number(target.shareLink.lastViewedAt || 0), Number(docData.lastViewedAt || 0));
        if (lv > 0) target.shareLink.lastViewedAt = lv;
      }

      // Case A: Personal recipient doc (created per recipient with `recipientName` directly on the doc!)
      if (docData.recipientName && String(docData.recipientName).trim()) {
        mergeRecipient(target, {
          id: String(docData.recipientId || docData.token),
          token: docData.token,
          recipientName: String(docData.recipientName).trim(),
          phone: docData.recipientPhone || docData.phone || undefined,
          profession: docData.profession || undefined,
          role: docData.recipientRole || docData.role || 'client',
          enabled: docData.enabled !== false,
          createdAt: Number(docData.createdAt || Date.now()),
          viewCount: Number(docData.viewCount || 0),
          totalDurationSeconds: Number(docData.totalDurationSeconds || 0),
          lastViewedAt: Number(docData.lastViewedAt || 0) || undefined,
        });
      }

      // Case B: Master link doc carrying `recipients[]` (both invited recipients AND self-identified public_link visitors!)
      if (Array.isArray(docData.recipients)) {
        for (const r of docData.recipients) {
          if (r && String(r.recipientName || '').trim()) {
            mergeRecipient(target, r);
          }
        }
      }
    }

    return Array.from(byItemId.values());
  }, [items, wallShareConfig, wallShareItem, liveShareDocs, spaceId, spaceTitle, user?.id, user?.realName]);

  // Group all recipient links by person (normalized phone or name) with full views, dwell time & last seen!
  const peopleList = useMemo<AggregatedPersonShare[]>(() => {
    const map = new Map<string, AggregatedPersonShare>();
    for (const item of allSharedItems) {
      const recs = Array.isArray(item.shareLink?.recipients) ? item.shareLink!.recipients : [];
      for (const r of recs) {
        const cleanName = String(r?.recipientName || '').trim();
        if (!cleanName) continue;
        const rawPhone = r?.phone ? String(r.phone) : '';
        const phoneDigits = rawPhone.replace(/\D/g, '');
        const key = phoneDigits.length >= 7 ? `ph_${phoneDigits.slice(-9)}` : `nm_${cleanName.toLowerCase()}`;
        const existing = map.get(key);
        const rViews = Number(r.viewCount || 0);
        const rDur = Number(r.totalDurationSeconds || 0);
        const rLast = Number(r.lastViewedAt || 0) || undefined;
        if (existing) {
          existing.totalViews += rViews;
          existing.totalDurationSeconds += rDur;
          if (rLast && (!existing.lastViewedAt || rLast > existing.lastViewedAt)) {
            existing.lastViewedAt = rLast;
          }
          if (!existing.phone && rawPhone) existing.phone = rawPhone;
          if (!existing.profession && r.profession) existing.profession = r.profession;
          existing.entries.push({ item, recipient: r });
        } else {
          map.set(key, {
            key,
            name: cleanName,
            phone: rawPhone || undefined,
            profession: r.profession || undefined,
            role: r.role,
            totalViews: rViews,
            totalDurationSeconds: rDur,
            lastViewedAt: rLast,
            entries: [{ item, recipient: r }],
          });
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        (b.lastViewedAt || 0) - (a.lastViewedAt || 0) ||
        b.totalViews - a.totalViews ||
        b.entries.length - a.entries.length
    );
  }, [allSharedItems]);

  const q = searchQuery.trim().toLowerCase();
  const filteredPeople = useMemo(() => {
    if (!q) return peopleList;
    return peopleList.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q) ||
        p.entries.some((e) => (e.item.name || '').toLowerCase().includes(q))
    );
  }, [peopleList, q]);

  const filteredItems = useMemo(() => {
    if (!q) return allSharedItems;
    return allSharedItems.filter(
      (it) =>
        (it.name || '').toLowerCase().includes(q) ||
        (it.shareLink?.recipients || []).some((r) => (r.recipientName || '').toLowerCase().includes(q))
    );
  }, [allSharedItems, q]);

  // Helper: resolve the actual FileShareItem objects contained inside a shared folder OR synthetic Wall (`wall_*`)
  const getContainedFiles = (sharedItem: FileShareItem): FileShareItem[] => {
    if (sharedItem.type !== 'folder') return [sharedItem];
    const isWallRoot = String(sharedItem.id || '').startsWith('wall_');
    const includeSubtree = Boolean(sharedItem.shareLink?.includeSubtree);

    if (isWallRoot) {
      return (items || []).filter((f) =>
        f.type !== 'folder' && (includeSubtree ? true : !f.parentId)
      );
    }

    if (!includeSubtree) {
      return (items || []).filter((f) => f.type !== 'folder' && f.parentId === sharedItem.id);
    }

    // Collect recursive folder IDs when subtree sharing is enabled
    const folderIds = new Set<string>([sharedItem.id]);
    let added = true;
    while (added) {
      added = false;
      for (const f of items || []) {
        if (f.type === 'folder' && f.parentId && folderIds.has(f.parentId) && !folderIds.has(f.id)) {
          folderIds.add(f.id);
          added = true;
        }
      }
    }
    return (items || []).filter((f) => f.type !== 'folder' && f.parentId && folderIds.has(f.parentId));
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://smart-share-tvwn-delta.vercel.app';
  const senderPersonName = user?.realName || user?.nickname || (user as any)?.displayName || '';

  const handleCopyLink = async (item: FileShareItem, r: RecipientShareLink) => {
    const url = `${currentOrigin}/share/${r.token}`;
    const msg = buildPersonalHebrewShareMessage({
      recipientName: r.recipientName,
      senderRawName: senderPersonName,
      spaceTitle,
      itemName: item.name,
      itemType: item.type === 'folder' ? 'folder' : 'file',
      url,
      pin: item.shareLink?.requirePin && item.shareLink?.pin ? item.shareLink.pin : undefined,
    });
    try {
      await navigator.clipboard.writeText(msg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = msg;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedToken(r.token);
    setTimeout(() => setCopiedToken(null), 2200);
  };

  const handleWhatsApp = (item: FileShareItem, r: RecipientShareLink) => {
    const url = `${currentOrigin}/share/${r.token}`;
    const msg = buildPersonalHebrewShareMessage({
      recipientName: r.recipientName,
      senderRawName: senderPersonName,
      spaceTitle,
      itemName: item.name,
      itemType: item.type === 'folder' ? 'folder' : 'file',
      url,
      pin: item.shareLink?.requirePin && item.shareLink?.pin ? item.shareLink.pin : undefined,
    });
    window.open(buildWhatsAppShareUrl(msg, r.phone), '_blank');
  };

  const handleAddContact = async () => {
    const cleanName = newContactName.trim();
    if (!cleanName || !user?.id) return;
    const nextContact: SavedShareContact = {
      id: `cnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      phone: newContactPhone.trim() || undefined,
      role: newContactRole,
      createdAt: Date.now(),
    };
    const nextDir: SavedShareDirectory = {
      ...directory,
      contacts: [nextContact, ...directory.contacts],
      updatedAt: Date.now(),
    };
    setDirectory(nextDir);
    setNewContactName('');
    setNewContactPhone('');
    await saveSavedShareDirectory(user.id, nextDir);
  };

  const handleDeleteContact = async (id: string) => {
    if (!user?.id) return;
    const nextDir: SavedShareDirectory = {
      contacts: directory.contacts.filter((c) => c.id !== id),
      groups: directory.groups.map((g) => ({ ...g, contactIds: g.contactIds.filter((cid) => cid !== id) })),
      updatedAt: Date.now(),
    };
    setDirectory(nextDir);
    await saveSavedShareDirectory(user.id, nextDir);
  };

  const handleImportSpacePeople = async () => {
    if (!user?.id || peopleList.length === 0) return;
    const nextContacts = [...directory.contacts];
    let addedCount = 0;
    for (const p of peopleList) {
      const exists = nextContacts.some(
        (c) =>
          c.name.toLowerCase() === p.name.toLowerCase() ||
          (p.phone && c.phone && c.phone.replace(/\D/g, '') === p.phone.replace(/\D/g, ''))
      );
      if (!exists) {
        nextContacts.unshift({
          id: `cnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${addedCount}`,
          name: p.name,
          phone: p.phone,
          role: p.role || 'provider',
          createdAt: Date.now(),
        });
        addedCount++;
      }
    }
    if (addedCount > 0) {
      const nextDir: SavedShareDirectory = { ...directory, contacts: nextContacts, updatedAt: Date.now() };
      setDirectory(nextDir);
      await saveSavedShareDirectory(user.id, nextDir);
    }
  };

  const handleSaveGroup = async () => {
    const cleanName = newGroupName.trim();
    if (!cleanName || selectedGroupContactIds.length === 0 || !user?.id) return;
    const nextGroup: SavedShareGroup = {
      id: `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      icon: newGroupIcon,
      contactIds: selectedGroupContactIds,
      createdAt: Date.now(),
    };
    const nextDir: SavedShareDirectory = {
      ...directory,
      groups: [nextGroup, ...directory.groups],
      updatedAt: Date.now(),
    };
    setDirectory(nextDir);
    setNewGroupName('');
    setSelectedGroupContactIds([]);
    setIsCreatingGroup(false);
    await saveSavedShareDirectory(user.id, nextDir);
  };

  const handleDeleteGroup = async (id: string) => {
    if (!user?.id) return;
    const nextDir: SavedShareDirectory = {
      ...directory,
      groups: directory.groups.filter((g) => g.id !== id),
      updatedAt: Date.now(),
    };
    setDirectory(nextDir);
    await saveSavedShareDirectory(user.id, nextDir);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100020,
        background: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '12px',
        direction: 'rtl',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '520px',
          maxHeight: '88vh',
          background: '#ffffff',
          borderRadius: '22px',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 16px 12px',
            background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '1.15rem' }}>🔗</span>
              <span style={{ fontWeight: 900, fontSize: '1rem' }}>מרכז השיתופים, אנשי קשר וקבוצות</span>
              <span style={{ background: 'rgba(255,255,255,0.16)', fontSize: '0.62rem', padding: '1px 6px', borderRadius: '999px', fontWeight: 700 }}>
                {APP_VERSION}
              </span>
            </div>
            <span style={{ fontSize: '0.74rem', color: '#cbd5e1' }}>
              מרחב: {spaceTitle} • {peopleList.length} נמענים פעילים ב-{allSharedItems.length} פריטים
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור"
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.15)',
              color: '#ffffff',
              border: 'none',
              fontWeight: 900,
              cursor: 'pointer',
              fontSize: '0.95rem',
            }}
          >
            ✕
          </button>
        </div>

        {/* 3 Flagship Tabs */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '6px',
            padding: '10px 12px 6px',
            background: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          {[
            { id: 'people', label: `👥 אנשים (${peopleList.length})` },
            { id: 'directory', label: `📇 קבועים (${directory.contacts.length})` },
            { id: 'items', label: `📂 פריטים (${allSharedItems.length})` },
          ].map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as any)}
                style={{
                  padding: '8px 6px',
                  borderRadius: '11px',
                  border: active ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                  background: active ? '#eef2ff' : '#ffffff',
                  color: active ? '#3730a3' : '#475569',
                  fontWeight: 800,
                  fontSize: '0.73rem',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Search bar on People & Items tabs */}
        {activeTab !== 'directory' && (
          <div style={{ padding: '8px 12px 4px', background: '#f8fafc' }}>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="🔍 חפש איש קשר, טלפון, תיקייה או קובץ..."
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '8px 12px',
                borderRadius: '11px',
                border: '1px solid #cbd5e1',
                fontSize: '0.82rem',
                background: '#ffffff',
              }}
            />
          </div>
        )}

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px 16px', display: 'flex', flexDirection: 'column', gap: '10px', background: '#f8fafc' }}>
          {/* TAB 1: BY PEOPLE */}
          {activeTab === 'people' && (
            <>
              {loadingLive && filteredPeople.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#4f46e5', fontSize: '0.85rem', fontWeight: 800 }}>
                  ⏳ טוען נתוני צפיות, כניסות וזמני שהייה מהענן...
                </div>
              ) : filteredPeople.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b', fontSize: '0.85rem' }}>
                  <div style={{ fontSize: '2.2rem', marginBottom: '6px' }}>👥</div>
                  <div style={{ fontWeight: 800, color: '#334155', marginBottom: '4px' }}>אין עדיין נמענים משותפים במרחב זה</div>
                  <div>שתף תיקייה, קובץ או את הקיר כולו — וכל הנמענים יופיעו כאן מרוכזים לפי אדם!</div>
                </div>
              ) : (
                filteredPeople.map((person) => {
                  const durLabel = formatDurationHebrew(person.totalDurationSeconds);
                  const lastSeenLabel = formatLastSeen(person.lastViewedAt);
                  const hasViewed = person.totalViews > 0;
                  return (
                  <div
                    key={person.key}
                    style={{
                      background: '#ffffff',
                      borderRadius: '14px',
                      border: hasViewed ? '1.5px solid #bbf7d0' : '1px solid #e2e8f0',
                      padding: '11px 12px',
                      boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 900, fontSize: '0.92rem', color: '#0f172a' }}>{person.name}</span>
                          <span
                            style={{
                              fontSize: '0.66rem',
                              fontWeight: 800,
                              padding: '1px 7px',
                              borderRadius: '999px',
                              background: person.role === 'provider' ? '#fef3c7' : '#e0f2fe',
                              color: person.role === 'provider' ? '#b45309' : '#0369a1',
                            }}
                          >
                            {person.profession ? `🛠️ ${person.profession}` : person.role === 'provider' ? '🛠️ ספק' : '👤 לקוח'}
                          </span>
                        </div>
                        {person.phone && (
                          <span style={{ fontSize: '0.73rem', color: '#64748b', direction: 'ltr', textAlign: 'right' }}>
                            📞 {person.phone}
                          </span>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '3px', fontSize: '0.72rem', fontWeight: 800 }}>
                          <span style={{ color: hasViewed ? '#059669' : '#94a3b8' }}>
                            {hasViewed ? `🟢 צפה (${person.totalViews} כניסות)` : '⏳ טרם נפתח'}
                          </span>
                          {durLabel && (
                            <span style={{ color: '#4338ca', background: '#eef2ff', padding: '1px 6px', borderRadius: '6px' }}>
                              ⏱️ {durLabel}
                            </span>
                          )}
                          {lastSeenLabel && (
                            <span style={{ color: '#64748b', fontWeight: 600 }}>
                              🕒 {lastSeenLabel}
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          color: '#4f46e5',
                          background: '#eef2ff',
                          padding: '3px 9px',
                          borderRadius: '999px',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {person.entries.length} פריטים
                      </span>
                    </div>

                    {/* Shared items chips for this person — including live views, dwell time & quick actions! */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {person.entries.map(({ item, recipient }) => {
                        const containedFiles = getContainedFiles(item);
                        const isWallRoot = String(item.id || '').startsWith('wall_');
                        const itemDur = formatDurationHebrew(recipient.totalDurationSeconds);
                        const itemLast = formatLastSeen(recipient.lastViewedAt);
                        return (
                          <div
                            key={`${item.id}_${recipient.id}`}
                            style={{
                              background: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              borderRadius: '10px',
                              padding: '8px 10px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', minWidth: '120px', flex: 1 }}>
                                <span style={{ fontWeight: 800, fontSize: '0.8rem', color: '#1e293b' }}>
                                  {isWallRoot ? '🌐 קיר שיתוף:' : item.type === 'folder' ? '📁 תיקייה:' : '📄 קובץ:'} {item.name}
                                  {containedFiles.length > 0 && (
                                    <span style={{ fontWeight: 700, fontSize: '0.7rem', color: '#4f46e5', marginRight: '5px' }}>
                                      ({containedFiles.length} קבצים)
                                    </span>
                                  )}
                                </span>
                                <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 600 }}>
                                  {recipient.enabled
                                    ? `🟢 פעיל • 👁️ ${recipient.viewCount || 0} צפיות${itemDur ? ` • ⏱️ ${itemDur}` : ''}${itemLast ? ` • 🕒 ${itemLast}` : ''}`
                                    : '🔴 חסום'}
                                </span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  onClick={() => handleWhatsApp(item, recipient)}
                                  disabled={!recipient.enabled}
                                  style={{
                                    background: '#25D366',
                                    color: '#ffffff',
                                    border: 'none',
                                    borderRadius: '8px',
                                    padding: '4px 8px',
                                    fontSize: '0.7rem',
                                    fontWeight: 800,
                                    cursor: recipient.enabled ? 'pointer' : 'not-allowed',
                                    opacity: recipient.enabled ? 1 : 0.45,
                                  }}
                                >
                                  וואטסאפ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCopyLink(item, recipient)}
                                  disabled={!recipient.enabled}
                                  style={{
                                    background: '#ffffff',
                                    color: '#1e293b',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '8px',
                                    padding: '4px 8px',
                                    fontSize: '0.7rem',
                                    fontWeight: 800,
                                    cursor: recipient.enabled ? 'pointer' : 'not-allowed',
                                    opacity: recipient.enabled ? 1 : 0.45,
                                  }}
                                >
                                  {copiedToken === recipient.token ? '✓ הועתק' : 'העתק'}
                                </button>
                                <a
                                  href={`${currentOrigin}/share/${recipient.token}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="פתח את הקישור בדיוק כפי שהנמען רואה אותו"
                                  style={{
                                    background: '#eff6ff',
                                    color: '#1d4ed8',
                                    border: '1px solid #bfdbfe',
                                    borderRadius: '8px',
                                    padding: '4px 7px',
                                    fontSize: '0.7rem',
                                    fontWeight: 800,
                                    textDecoration: 'none',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '2px',
                                  }}
                                >
                                  👁️ צפה
                                </a>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onOpenItemShare(item);
                                  }}
                                  title="ניהול קישור וחסימה"
                                  style={{
                                    background: '#eef2ff',
                                    color: '#4338ca',
                                    border: '1px solid #c7d2fe',
                                    borderRadius: '8px',
                                    padding: '4px 7px',
                                    fontSize: '0.7rem',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                  }}
                                >
                                  ⚙️
                                </button>
                              </div>
                            </div>

                            {/* Clickable shared files inside this folder/wall so user can view every file with 1 tap! */}
                            {containedFiles.length > 0 && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', paddingTop: '5px', borderTop: '1px dashed #e2e8f0' }}>
                                {containedFiles.slice(0, 6).map((fileObj) => (
                                  <button
                                    key={fileObj.id}
                                    type="button"
                                    onClick={() => {
                                      if (onPreviewFile) {
                                        onClose();
                                        onPreviewFile(fileObj, containedFiles);
                                      } else if (fileObj.url) {
                                        window.open(fileObj.url, '_blank');
                                      }
                                    }}
                                    title={`לחץ לצפייה בקובץ: ${fileObj.name}`}
                                    style={{
                                      background: '#ffffff',
                                      border: '1px solid #bfdbfe',
                                      color: '#1d4ed8',
                                      borderRadius: '8px',
                                      padding: '3px 8px',
                                      fontSize: '0.7rem',
                                      fontWeight: 800,
                                      maxWidth: '100%',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px',
                                    }}
                                  >
                                    <span>📄</span>
                                    <span>{fileObj.name}</span>
                                  </button>
                                ))}
                                {containedFiles.length > 6 && (
                                  <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700, padding: '3px 4px' }}>
                                    +{containedFiles.length - 6} נוספים
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  );
                })
              )}
            </>
          )}

          {/* TAB 2: PERMANENT CONTACTS & GROUPS */}
          {activeTab === 'directory' && (
            <>
              {/* Groups Section */}
              <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 900, fontSize: '0.88rem', color: '#0f172a' }}>👥 קבוצות שיתוף ({directory.groups.length})</span>
                  <button
                    type="button"
                    onClick={() => setIsCreatingGroup((v) => !v)}
                    style={{
                      background: isCreatingGroup ? '#f1f5f9' : '#4f46e5',
                      color: isCreatingGroup ? '#475569' : '#ffffff',
                      border: 'none',
                      borderRadius: '9px',
                      padding: '5px 10px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {isCreatingGroup ? 'ביטול' : '+ קבוצה חדשה'}
                  </button>
                </div>

                {isCreatingGroup && (
                  <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <select
                        value={newGroupIcon}
                        onChange={(e) => setNewGroupIcon(e.target.value)}
                        style={{ padding: '6px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.9rem' }}
                      >
                        {GROUP_ICONS.map((ic) => (
                          <option key={ic} value={ic}>{ic}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={newGroupName}
                        onChange={(e) => setNewGroupName(e.target.value)}
                        placeholder="שם הקבוצה (למשל: צוות אינסטלציה ויועצים)"
                        style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                      />
                    </div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569' }}>בחר אנשי קשר לקבוצה:</div>
                    {directory.contacts.length === 0 ? (
                      <div style={{ fontSize: '0.73rem', color: '#94a3b8' }}>הוסף קודם אנשי קשר קבועים למטה כדי לשייך אותם לקבוצה.</div>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                        {directory.contacts.map((c) => {
                          const selected = selectedGroupContactIds.includes(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() =>
                                setSelectedGroupContactIds((prev) =>
                                  selected ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                                )
                              }
                              style={{
                                padding: '4px 9px',
                                borderRadius: '999px',
                                border: selected ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                                background: selected ? '#eef2ff' : '#ffffff',
                                color: selected ? '#3730a3' : '#334155',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {selected ? '✓ ' : '+ '}
                              {c.name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleSaveGroup}
                      disabled={!newGroupName.trim() || selectedGroupContactIds.length === 0}
                      style={{
                        background: !newGroupName.trim() || selectedGroupContactIds.length === 0 ? '#cbd5e1' : '#10b981',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '9px',
                        padding: '7px',
                        fontWeight: 800,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                      }}
                    >
                      שמור קבוצה ({selectedGroupContactIds.length} נבחרו)
                    </button>
                  </div>
                )}

                {directory.groups.length === 0 && !isCreatingGroup ? (
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    צור קבוצות קבועות (למשל "קבלנים", "יועצים", "משפחה") כדי להזמין את כולם לתיקייה או קובץ בלחיצה אחת.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {directory.groups.map((g) => {
                      const memberNames = g.contactIds
                        .map((id) => directory.contacts.find((c) => c.id === id)?.name)
                        .filter(Boolean);
                      return (
                        <div
                          key={g.id}
                          style={{
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            borderRadius: '10px',
                            padding: '8px 10px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#0f172a' }}>
                              {g.icon || '👥'} {g.name} ({memberNames.length})
                            </div>
                            <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{memberNames.join(' • ') || 'קבוצה ריקה'}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteGroup(g.id)}
                            title="מחק קבוצה"
                            style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '8px', padding: '4px 7px', fontSize: '0.72rem', cursor: 'pointer' }}
                          >
                            🗑️
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Permanent Address Book Section */}
              <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 900, fontSize: '0.88rem', color: '#0f172a' }}>📇 ספר כתובות קבוע ({directory.contacts.length})</span>
                  {peopleList.length > 0 && (
                    <button
                      type="button"
                      onClick={handleImportSpacePeople}
                      style={{
                        background: '#ecfdf5',
                        color: '#047857',
                        border: '1px solid #a7f3d0',
                        borderRadius: '9px',
                        padding: '4px 9px',
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      ⬇️ ייבא נמענים מהמרחב ({peopleList.length})
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    value={newContactName}
                    onChange={(e) => setNewContactName(e.target.value)}
                    placeholder="שם מלא (למשל: אלי אינסטלטור)"
                    style={{ flex: 1, minWidth: '130px', padding: '7px 10px', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                  />
                  <input
                    type="tel"
                    value={newContactPhone}
                    onChange={(e) => setNewContactPhone(e.target.value)}
                    placeholder="טלפון (אופציונלי)"
                    style={{ width: '120px', padding: '7px 10px', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                  />
                  <select
                    value={newContactRole}
                    onChange={(e) => setNewContactRole(e.target.value as any)}
                    style={{ padding: '7px', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.76rem', background: '#ffffff' }}
                  >
                    <option value="provider">🛠️ ספק</option>
                    <option value="client">👤 לקוח</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddContact}
                    disabled={!newContactName.trim()}
                    style={{
                      background: !newContactName.trim() ? '#cbd5e1' : '#4f46e5',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '9px',
                      padding: '7px 12px',
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    + הוסף
                  </button>
                </div>

                {directory.contacts.length === 0 ? (
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    אנשי קשר שתוסיף כאן (או תייבא מהמרחב) יישמרו קבוע לשימוש חוזר בכל המרחבים והתיקיות.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    {directory.contacts.map((c) => (
                      <div
                        key={c.id}
                        style={{
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: '9px',
                          padding: '7px 10px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                        }}
                      >
                        <div>
                          <span style={{ fontWeight: 800, fontSize: '0.8rem', color: '#0f172a' }}>{c.name}</span>
                          {c.phone && <span style={{ fontSize: '0.72rem', color: '#64748b', marginRight: '8px' }}>📞 {c.phone}</span>}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteContact(c.id)}
                          title="הסר מספר הכתובות"
                          style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '7px', padding: '3px 7px', fontSize: '0.7rem', cursor: 'pointer' }}
                        >
                          🗑️
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* TAB 3: BY FILES & FOLDERS */}
          {activeTab === 'items' && (
            <>
              {filteredItems.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b', fontSize: '0.85rem' }}>
                  אין עדיין פריטים משותפים במרחב זה.
                </div>
              ) : (
                filteredItems.map((it) => {
                  const recs = it.shareLink?.recipients || [];
                  const totalViews =
                    Number(it.shareLink?.viewCount || 0) +
                    recs.reduce((acc, r) => acc + Number(r.viewCount || 0), 0);
                  return (
                    <div
                      key={it.id}
                      style={{
                        background: '#ffffff',
                        borderRadius: '13px',
                        border: '1px solid #e2e8f0',
                        padding: '10px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <span style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a' }}>
                          {it.type === 'folder' ? '📁' : '📄'} {it.name}
                        </span>
                        <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          👥 {recs.length} נמענים אישיים • 👁️ {totalViews} צפיות
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenItemShare(it);
                        }}
                        style={{
                          background: '#eef2ff',
                          color: '#4338ca',
                          border: '1px solid #c7d2fe',
                          borderRadius: '9px',
                          padding: '6px 10px',
                          fontWeight: 800,
                          fontSize: '0.74rem',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        ⚙️ נהל שיתוף
                      </button>
                    </div>
                  );
                })
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
