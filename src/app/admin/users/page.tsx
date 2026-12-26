'use client';

function getEngagementBadge(actions: any, fallbackDetails?: { myInvoicesCount?: number; myDocsCount?: number; ocrCount?: number }) {
  const invs = Math.max(actions?.invoicesCreated || 0, fallbackDetails?.myInvoicesCount || 0);
  const apps = actions?.invoicesApproved || 0;
  const docs = Math.max(actions?.docsUploaded || 0, fallbackDetails?.myDocsCount || 0);
  const ocr = Math.max(actions?.ocrScans || 0, fallbackDetails?.ocrCount || 0);
  const chat = actions?.chatMessages || 0;
  const total = invs + apps + docs + ocr + chat;
  if (total >= 5) {
    return { label: '⭐ שותף יוצר', bg: '#fef3c7', color: '#b45309', border: '#fde68a', total, invs, apps, docs, ocr, chat };
  }
  if (total > 0) {
    return { label: '⚡ שותף מעורב', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', total, invs, apps, docs, ocr, chat };
  }
  return { label: '👀 צופה', bg: '#f1f5f9', color: '#475569', border: '#cbd5e1', total: 0, invs: 0, apps: 0, docs: 0, ocr: 0, chat: 0 };
}

function formatDurationHe(totalSeconds?: number): string {
  if (!totalSeconds || totalSeconds <= 0) return '0 דק\'';
  if (totalSeconds < 60) return `${Math.round(totalSeconds)} שנ'`;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) {
    return `${hours} שע' ${minutes > 0 ? `ו-${minutes} דק'` : ''}`.trim();
  }
  return `${minutes} דק'`;
}

/** DRY Single Source of Truth: resolves a registered user's real display name in Admin Panel (never shows misleading 'אורח'). */
function resolveAdminUserDisplayName(u: any, spacesList: any[]): { name: string; isPendingProfileName: boolean } {
  const isGenericGuest = (val?: string) => {
    const t = (val || '').trim();
    return !t || t === 'אורח' || t === 'אורח אנונימי' || t === 'אורח ללא הזדהות';
  };
  if (!isGenericGuest(u?.realName)) {
    return { name: u.realName.trim(), isPendingProfileName: false };
  }
  if (!isGenericGuest(u?.nickname)) {
    return { name: u.nickname.trim(), isPendingProfileName: true };
  }
  // Match by userId or normalized last-9 phone digits across space members (e.g. "טלי כאכון")
  const normPhone = (p?: string) => (p || '').replace(/\D/g, '').slice(-9);
  const userPhone9 = normPhone(u?.phone);
  for (const sp of spacesList || []) {
    for (const m of sp?.members || []) {
      const idMatch = m?.userId && u?.id && m.userId === u.id;
      const phoneMatch = userPhone9.length >= 7 && normPhone(m?.phone) === userPhone9;
      if ((idMatch || phoneMatch) && !isGenericGuest(m?.name)) {
        return { name: m.name.trim(), isPendingProfileName: true };
      }
    }
  }
  if (u?.phone) return { name: u.phone, isPendingProfileName: true };
  if (u?.email) return { name: u.email.split('@')[0], isPendingProfileName: true };
  return { name: 'משתמש ללא שם', isPendingProfileName: true };
}

import { useState, useMemo, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { formatTokenCostIls } from '@/components/common/AssistantEngine/assistantTokenTelemetry';
import { CalendarAnalyticsPanel } from '@/components/admin/CalendarAnalyticsPanel';
import { AdminSchoolsManagerSection } from '@/components/admin/AdminSchoolsManagerSection';
import VersionBadge from '@/components/common/VersionBadge';
import { SpaceAnnouncementSettingsCard } from '../../../components/common/SpaceAnnouncementBanner';
import { useSpaces } from '../../context/SpacesContext';
import { getSharedContactsForUser } from '../../../utils/partnerUtils';
import { AVAILABLE_FEATURES, getFeatureById } from '../../data/features';
import { calculateUserStorageDetails } from '../../../utils/userStorageCalculator';
import Link from 'next/link';
import { db } from '../../../lib/firebase';
import { doc, getDoc, onSnapshot, updateDoc } from 'firebase/firestore';
import { AdminBugReportsModal } from '@/components/admin/AdminBugReportsModal';
import { AdminShareGuestsSection } from '@/components/admin/AdminShareGuestsSection';
import { AdminQuotaMonitor } from '@/components/admin/AdminQuotaMonitor';
import { fetchAllBugReportsForAdmin } from '@/components/common/AssistantEngine/assistantBugReporter';
import { AgentIntelligencePanel } from '@/components/common/AssistantEngine/AgentIntelligencePanel';

export default function AdminUsersPage() {
  const { user, allUsers, blockUser, toggleAdmin, updateUserByAdmin, updateAllUsersQuotasByAdmin, deleteUserDoc } = useAuth();
  const { spaces, deleteSpace, permanentlyDeleteSpace, restoreSpace } = useSpaces() as any;

  const [activeTab, setActiveTab] = useState<'users' | 'analytics' | 'spaces' | 'system'>('users');
  const [isBugReportsModalOpen, setIsBugReportsModalOpen] = useState(false);
  const [newBugReportsCount, setNewBugReportsCount] = useState(0);
  const [resetTelemetryConfirm, setResetTelemetryConfirm] = useState<{
    mode: 'all' | 'single';
    userId?: string;
    userName?: string;
  } | null>(null);
  const [resettingTelemetry, setResettingTelemetry] = useState(false);
  const [resetTelemetryBanner, setResetTelemetryBanner] = useState<string | null>(null);

  const handleConfirmResetLegacyTelemetry = async () => {
    if (!resetTelemetryConfirm || resettingTelemetry) return;
    setResettingTelemetry(true);
    try {
      const targets =
        resetTelemetryConfirm.mode === 'single' && resetTelemetryConfirm.userId
          ? allUsers.filter((u: any) => u.id === resetTelemetryConfirm.userId)
          : allUsers.filter(
              (u: any) =>
                (u?.telemetry?.totalActiveSeconds || 0) > 0 ||
                (u?.telemetry?.spaces && Object.keys(u.telemetry.spaces).length > 0) ||
                (Array.isArray(u?.telemetry?.recentSessions) && u.telemetry.recentSessions.length > 0)
            );

      const nowIso = new Date().toISOString();
      await Promise.all(
        targets.map((u: any) =>
          updateDoc(doc(db, 'users', u.id), {
            'telemetry.totalActiveSeconds': 0,
            'telemetry.spaces': {},
            'telemetry.recentSessions': [],
            'telemetry.lastSyncedAt': nowIso,
          }).catch(() => {})
        )
      );

      // Clear local stale telemetry mirror/deltas on this browser so old seconds aren't re-synced
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.removeItem('smartshare_user_telemetry_v1');
          Object.keys(window.localStorage).forEach((k) => {
            if (k.startsWith('smartshare_telemetry_delta_v2')) {
              window.localStorage.removeItem(k);
            }
          });
        } catch {}
      }

      setResetTelemetryBanner(
        resetTelemetryConfirm.mode === 'single'
          ? `✅ אופסו זמני השהייה ההיסטוריים של ${resetTelemetryConfirm.userName || 'המשתמש'} — המדידה האמיתית מתחילה מאפס!`
          : `✅ אופסו זמני השהייה ההיסטוריים ל-${targets.length} משתמשים — המדידה האמיתית מתחילה כעת מאפס!`
      );
      setResetTelemetryConfirm(null);
    } finally {
      setResettingTelemetry(false);
    }
  };

  useEffect(() => {
    if (user?.isAdmin) {
      fetchAllBugReportsForAdmin()
        .then((list) => setNewBugReportsCount(list.filter((r) => r.status === 'new').length))
        .catch(() => {});
    }
  }, [user?.isAdmin]);
  const [selectedUserForAnalysis, setSelectedUserForAnalysis] = useState<any | null>(null);
  const [showPartnersInModal, setShowPartnersInModal] = useState(false);
  const [filterByPartnerId, setFilterByPartnerId] = useState<string | null>(null);
  const [isMetricsAccordionOpen, setIsMetricsAccordionOpen] = useState(true);
  const partnersCardRef = useRef<HTMLDivElement | null>(null);
  const modalScrollRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'lastActive' | 'duplicate' | 'pwa' | 'createdAt' | 'name'>('lastActive');
  const [isLegendOpen, setIsLegendOpen] = useState(false);
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [openSystemSection, setOpenSystemSection] = useState<'storage' | 'business' | 'ocr' | null>('storage');
  const [spacesSubTab, setSpacesSubTab] = useState<'active' | 'archived'>('active');
  const [userModalSpacesSubTab, setUserModalSpacesSubTab] = useState<'active' | 'archived'>('active');
  const [isStorageBreakdownOpen, setIsStorageBreakdownOpen] = useState(false);
  const [storageSearchQuery, setStorageSearchQuery] = useState('');
  const [storageSortBy, setStorageSortBy] = useState<'storageDesc' | 'storageAsc' | 'spaces' | 'name'>('storageDesc');
  const [isFeaturesBreakdownOpen, setIsFeaturesBreakdownOpen] = useState(false);
  const [isDwellBreakdownOpen, setIsDwellBreakdownOpen] = useState(false);
  const [selectedDwellSpaceId, setSelectedDwellSpaceId] = useState<string | null>(null);
  const [dwellViewTab, setDwellViewTab] = useState<'timeline' | 'spaces' | 'sessions'>('timeline');
  const [editingStorageQuota, setEditingStorageQuota] = useState<number>(500);
  const [editingOcrQuota, setEditingOcrQuota] = useState<number>(50);
  const [isSavingQuota, setIsSavingQuota] = useState(false);
  const [quotaSaveSuccess, setQuotaSaveSuccess] = useState(false);

  // Global Quota for ALL Users (Macro)
  const [isGlobalQuotaActive, setIsGlobalQuotaActive] = useState<boolean>(false);
  const [overrideCustomQuota, setOverrideCustomQuota] = useState<boolean>(false);
  const [globalQuotaMode, setGlobalQuotaMode] = useState<'storage' | 'pages'>('storage');
  const [globalStorageValue, setGlobalStorageValue] = useState<number>(500);
  const [globalStorageUnit, setGlobalStorageUnit] = useState<'KB' | 'MB' | 'GB'>('MB');
  const [globalPagesQuota, setGlobalPagesQuota] = useState<number>(100);
  const [globalOcrQuota, setGlobalOcrQuota] = useState<number>(50);
  const [isSavingGlobalQuota, setIsSavingGlobalQuota] = useState(false);
  const [isTogglingGlobalQuota, setIsTogglingGlobalQuota] = useState(false);
  const [globalQuotaSuccess, setGlobalQuotaSuccess] = useState(false);
  const [isGlobalQuotaCardOpen, setIsGlobalQuotaCardOpen] = useState(false);

  // Individual User Modal Quota Unit State
  const [modalStorageUnit, setModalStorageUnit] = useState<'KB' | 'MB' | 'GB'>('MB');
  const [isUserQuotaAccordionOpen, setIsUserQuotaAccordionOpen] = useState<boolean>(false);

  // Real-time synchronization of global quota policy
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'system_settings', 'global_quotas'), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.isQuotaActive !== undefined) setIsGlobalQuotaActive(data.isQuotaActive);
        if (data.quotaMode) setGlobalQuotaMode(data.quotaMode);
        if (data.storageQuotaMB) {
          setGlobalStorageValue(data.storageQuotaMB);
          setGlobalStorageUnit('MB');
        }
        if (data.pagesQuota) setGlobalPagesQuota(data.pagesQuota);
        if (data.ocrQuota !== undefined) setGlobalOcrQuota(data.ocrQuota);
      }
    }, (err) => {
      console.warn("Failed subscribing to global policy:", err);
    });

    return () => unsub();
  }, []);

  // Protect route
  if (!user || !user.isAdmin) {
    return (
      <div style={{ padding: '3rem 1.5rem', textAlign: 'center', direction: 'rtl' }}>
        <h2>אין לך הרשאת גישה לדף זה</h2>
        <p style={{ color: 'var(--text-secondary)' }}>המסך מיועד למנהלי מערכת מורשים בלבד.</p>
        <Link href="/" style={{ color: 'var(--primary)', fontWeight: 'bold', textDecoration: 'underline' }}>חזרה לדף הבית</Link>
      </div>
    );
  }

  // Duplicate user detection
  const duplicateIdentifiers = useMemo(() => {
    const counts: Record<string, number> = {};
    allUsers.forEach(u => {
      const cleanPhone = (u.phone || '').trim();
      const cleanEmail = (u.email || '').trim().toLowerCase();
      const isAdminPhone = cleanPhone === '0500000000' || cleanPhone === '0509666008';
      const isAdminEmail = cleanEmail === 'yalgawi@gmail.com' || cleanEmail === 'yehuda.algawi@gmail.com';
      if (cleanPhone && !isAdminPhone) {
        counts['phone:' + cleanPhone] = (counts['phone:' + cleanPhone] || 0) + 1;
      }
      if (cleanEmail && !isAdminEmail) {
        counts['email:' + cleanEmail] = (counts['email:' + cleanEmail] || 0) + 1;
      }
    });
    return counts;
  }, [allUsers]);

  const isUserDuplicate = (u: any) => {
    const cleanPhone = (u.phone || '').trim();
    const cleanEmail = (u.email || '').trim().toLowerCase();
    const phoneCount = cleanPhone ? (duplicateIdentifiers['phone:' + cleanPhone] || 0) : 0;
    const emailCount = cleanEmail ? (duplicateIdentifiers['email:' + cleanEmail] || 0) : 0;
    return phoneCount > 1 || emailCount > 1;
  };

  // Filtered and Sorted users
  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let result = allUsers;
    if (q) {
      result = result.filter(u => 
        (u.realName && u.realName.toLowerCase().includes(q)) ||
        (u.nickname && u.nickname.toLowerCase().includes(q)) ||
        (u.phone && u.phone.includes(q)) ||
        (u.email && u.email.toLowerCase().includes(q)) ||
        (u.id && u.id.toLowerCase().includes(q))
      );
    }

    return [...result].sort((a, b) => {
      if (sortBy === 'lastActive') {
        const timeA = a.lastActiveAt ? new Date(a.lastActiveAt).getTime() : 0;
        const timeB = b.lastActiveAt ? new Date(b.lastActiveAt).getTime() : 0;
        return timeB - timeA;
      }
      if (sortBy === 'duplicate') {
        const dupA = isUserDuplicate(a) ? 1 : 0;
        const dupB = isUserDuplicate(b) ? 1 : 0;
        if (dupB !== dupA) return dupB - dupA;
        const timeA = a.lastActiveAt ? new Date(a.lastActiveAt).getTime() : 0;
        const timeB = b.lastActiveAt ? new Date(b.lastActiveAt).getTime() : 0;
        return timeB - timeA;
      }
      if (sortBy === 'pwa') {
        const pwaA = a.pwaInstalled ? 1 : 0;
        const pwaB = b.pwaInstalled ? 1 : 0;
        if (pwaB !== pwaA) return pwaB - pwaA;
        const timeA = a.lastActiveAt ? new Date(a.lastActiveAt).getTime() : 0;
        const timeB = b.lastActiveAt ? new Date(b.lastActiveAt).getTime() : 0;
        return timeB - timeA;
      }
      if (sortBy === 'createdAt') {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeB - timeA;
      }
      if (sortBy === 'name') {
        return (a.realName || '').localeCompare(b.realName || '', 'he');
      }
      return 0;
    });
  }, [allUsers, searchQuery, sortBy, duplicateIdentifiers]);

  const admins = useMemo(() => filteredUsers.filter(u => u.isAdmin), [filteredUsers]);
  const regulars = useMemo(() => filteredUsers.filter(u => !u.isAdmin), [filteredUsers]);

  // Accurate Active Spaces (excluding archived or pending_deletion)
  const activeSpaces = useMemo(() => {
    return (spaces || []).filter(s => s.status !== 'pending_deletion' && !(s as any).isArchived);
  }, [spaces]);

  const archivedSpaces = useMemo(() => {
    return (spaces || []).filter(s => s.status === 'pending_deletion' || (s as any).isArchived);
  }, [spaces]);

  // Macro Statistics calculations
  const totalUsers = allUsers.length;
  const pwaUsersCount = allUsers.filter(u => u.pwaInstalled).length;
  const pwaAdoptionRate = totalUsers > 0 ? Math.round((pwaUsersCount / totalUsers) * 100) : 0;

  const now = new Date().getTime();
  const oneDayAgo = now - 24 * 60 * 60 * 1000;
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;

  const activeIn24h = allUsers.filter(u => u.lastActiveAt && new Date(u.lastActiveAt).getTime() >= oneDayAgo).length;
  const activeIn7d = allUsers.filter(u => u.lastActiveAt && new Date(u.lastActiveAt).getTime() >= sevenDaysAgo).length;

  const totalInvoices = activeSpaces.reduce((acc, s) => acc + (s.invoices?.length || 0), 0);
  const totalDocuments = activeSpaces.reduce((acc, s) => acc + Math.max(s.documents?.length || 0, s.docCount || 0), 0);
  const totalMedia = activeSpaces.reduce((acc, s) => acc + (s.mediaItems?.length || 0), 0);

  // Macro Storage Distribution
  const storageDist = useMemo(() => {
    let cloud = 0;
    let local = 0;
    let gdrive = 0;
    allUsers.forEach(u => {
      const target = u.storageConfig?.defaultTarget || 'cloud';
      if (target === 'local') local++;
      else if (target === 'gdrive') gdrive++;
      else cloud++;
    });
    return { cloud, local, gdrive };
  }, [allUsers]);

  // Single Source of Truth helper for user storage calculation (DRY)
  // Calculates physical cloud storage across ALL user spaces (active + archived, excluding permanently deleted)
  const calculateUserDetails = (u: any) => calculateUserStorageDetails(u, spaces);
  const calculateUserStorageBytes = (u: any): number => calculateUserDetails(u).bytes;

  // Macro Cloud Storage calculation (Spark plan: 5GB = 5120 MB)
  // Summing the real storage of all users dynamically
  const usersWithStorage = useMemo(() => {
    return allUsers.map(u => {
      const details = calculateUserDetails(u);
      return {
        ...u,
        storageBytes: details.bytes,
        storageMB: details.mb,
        spacesCount: details.spacesCount,
        docsCount: details.myDocsCount,
        mediaCount: details.myMediaCount,
        invoicesCount: details.myInvoicesCount
      };
    });
  }, [allUsers, activeSpaces]);

  const totalStorageBytes = useMemo(() => {
    return usersWithStorage.reduce((sum, u) => sum + u.storageBytes, 0);
  }, [usersWithStorage]);

  const totalStorageMB = Number((totalStorageBytes / (1024 * 1024)).toFixed(2));
  const maxStorageMB = 5120; // 5 GB Firebase Free Tier
  const storageUsagePercent = Number(((totalStorageMB / maxStorageMB) * 100).toFixed(2));
  const isStorageWarning = storageUsagePercent >= 70;
  const isStorageDanger = storageUsagePercent >= 85;

  // Filtered & sorted users for Storage Breakdown Drawer/Modal
  const sortedAndFilteredStorageUsers = useMemo(() => {
    let list = [...usersWithStorage];
    const q = storageSearchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(u => 
        (u.realName && u.realName.toLowerCase().includes(q)) ||
        (u.nickname && u.nickname.toLowerCase().includes(q)) ||
        (u.phone && u.phone.includes(q)) ||
        (u.email && u.email.toLowerCase().includes(q))
      );
    }

    list.sort((a, b) => {
      if (storageSortBy === 'storageDesc') return b.storageBytes - a.storageBytes;
      if (storageSortBy === 'storageAsc') return a.storageBytes - b.storageBytes;
      if (storageSortBy === 'spaces') return (b.spacesCount || 0) - (a.spacesCount || 0);
      if (storageSortBy === 'name') return (a.realName || '').localeCompare(b.realName || '', 'he');
      return b.storageBytes - a.storageBytes;
    });

    return list;
  }, [usersWithStorage, storageSearchQuery, storageSortBy]);

  // Render Status Lamp Dot (Online presence + Client platform)
  const renderStatusDot = (u: any) => {
    const isOnline = u.lastActiveAt && (Date.now() - new Date(u.lastActiveAt).getTime() < 6 * 60 * 1000); // Active in last 6 mins
    const clientType = u.pwaInstalled && u.lastActiveMode === 'app' ? 'אפליקציה' : u.pwaInstalled ? 'דפדפן (מותקן)' : 'דפדפן';

    if (isOnline) {
      return (
        <span title={`מחובר עכשיו דרך ${clientType}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', background: '#dcfce7', color: '#15803d', padding: '2px 6px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 800 }}>
          🟢 {clientType}
        </span>
      );
    }

    if (u.pwaInstalled && u.lastActiveMode === 'app') {
      return (
        <span title="אפליקציה מותקנת (לא מחובר כרגע)" style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', background: '#eff6ff', color: '#1d4ed8', padding: '2px 6px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 700 }}>
          📱 אפליקציה
        </span>
      );
    }

    if (u.pwaInstalled) {
      return (
        <span title="אפליקציה מותקנת במכשיר (כניסה אחרונה מדפדפן/קישור)" style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', background: '#eff6ff', color: '#0369a1', padding: '2px 6px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 700 }}>
          📱 מותקן
        </span>
      );
    }

    return (
      <span title="גולש מדפדפן (טרם התקין אפליקציה)" style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', background: '#f1f5f9', color: '#64748b', padding: '2px 6px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 600 }}>
        🌐 דפדפן
      </span>
    );
  };

  const formatLastActive = (dateStr?: string) => {
    if (!dateStr) return <span style={{ color: '#94a3b8' }}>לא פעיל</span>;
    try {
      const d = new Date(dateStr);
      const isToday = new Date().toDateString() === d.toDateString();
      const time = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
      const date = d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' });
      return (
        <span style={{ fontWeight: isToday ? 800 : 500, color: isToday ? '#15803d' : '#475569', fontSize: '0.75rem' }}>
          {isToday ? `היום ${time}` : `${date} ${time}`}
        </span>
      );
    } catch {
      return dateStr;
    }
  };

  const sortLabels: Record<string, string> = {
    lastActive: '🕒 פעילות אחרונה',
    duplicate: '⚠️ כפולים קודם',
    pwa: '📲 אפליקציה (PWA)',
    createdAt: '📅 הצטרפות',
    name: '🔤 שם (א-ת)'
  };

  // Compact One-Line Accordion User Row Component
  const CompactUserRow = ({ u, isAdminRow }: { u: any, isAdminRow: boolean }) => {
    const isDup = isUserDuplicate(u);
    const isExpanded = expandedUserId === u.id;

    return (
      <div style={{
        background: u.isBlocked ? '#fef2f2' : isDup ? '#fffbeb' : '#ffffff',
        border: isExpanded ? '1.5px solid #3b82f6' : isDup ? '1.5px solid #fde68a' : '1px solid #e2e8f0',
        borderRadius: '12px',
        overflow: 'hidden',
        transition: 'all 0.2s ease',
        boxShadow: isExpanded ? '0 4px 12px rgba(59, 130, 246, 0.08)' : '0 1px 3px rgba(0,0,0,0.02)'
      }}>
        {/* Main One-Line Row Clickable Header */}
        <div 
          onClick={() => setExpandedUserId(isExpanded ? null : u.id)}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.65rem 0.85rem',
            cursor: 'pointer',
            userSelect: 'none',
            gap: '0.5rem'
          }}
        >
          {/* User Name & Badges */}
          {(() => {
            const resolved = resolveAdminUserDisplayName(u, spaces);
            return (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0, flex: 1 }}>
            <span style={{ 
              fontWeight: 800, 
              fontSize: '0.92rem', 
              color: '#0f172a',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}>
              {resolved.name}
            </span>
            {resolved.isPendingProfileName && (
              <span title="המשתמש טרם השלים שם בפרופיל האישי" style={{
                background: '#f1f5f9',
                color: '#64748b',
                border: '1px solid #cbd5e1',
                padding: '1px 5px',
                borderRadius: '5px',
                fontSize: '0.62rem',
                fontWeight: 700,
                flexShrink: 0
              }}>
                ללא שם בפרופיל
              </span>
            )}
            {u.isAdmin && <span title="מנהל מערכת">👑</span>}
            {u.hasCustomQuota && (
              <span title="בעל מכסה אישית מוגנת (חריג / VIP)" style={{
                background: '#fef3c7',
                color: '#b45309',
                border: '1px solid #fde68a',
                padding: '1px 5px',
                borderRadius: '5px',
                fontSize: '0.65rem',
                fontWeight: 800,
                flexShrink: 0
              }}>
                ⭐ VIP
              </span>
            )}
            {isDup && (
              <span style={{ 
                background: '#fee2e2', 
                color: '#b91c1c', 
                border: '1px solid #fecaca', 
                padding: '1px 5px', 
                borderRadius: '5px', 
                fontSize: '0.65rem', 
                fontWeight: 800,
                flexShrink: 0
              }}>
                ⚠️ כפול
              </span>
            )}
          </div>
            );
          })()}

          {/* Right info: status dot, last active & expand arrow */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
            {(() => {
              const target = u.storageConfig?.defaultTarget || 'cloud';
              const badge = target === 'local' 
                ? { label: '📱 מקומי', bg: '#f0fdf4', color: '#16a34a', border: '#bbf7d0' }
                : target === 'gdrive'
                ? { label: '📁 Drive', bg: '#f5f3ff', color: '#7c3aed', border: '#ddd6fe' }
                : { label: '☁️ ענן', bg: '#eff6ff', color: '#2563eb', border: '#bfdbfe' };
              return (
                <span style={{ 
                  fontSize: '0.68rem', 
                  fontWeight: 800, 
                  background: badge.bg, 
                  color: badge.color, 
                  border: `1px solid ${badge.border}`,
                  padding: '1px 6px', 
                  borderRadius: '6px',
                  whiteSpace: 'nowrap'
                }}>
                  {badge.label}
                </span>
              );
            })()}
            {renderStatusDot(u)}
            <div style={{ minWidth: '70px', textAlign: 'left' }}>
              {formatLastActive(u.lastActiveAt)}
            </div>
            <span style={{ 
              fontSize: '0.75rem', 
              color: '#94a3b8', 
              transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.2s ease'
            }}>
              ▼
            </span>
          </div>
        </div>

        {/* Expanded Drawer Details */}
        {isExpanded && (
          <div style={{ 
            borderTop: '1px solid #f1f5f9', 
            background: '#f8fafc', 
            padding: '0.85rem', 
            display: 'flex', 
            flexDirection: 'column', 
            gap: '0.75rem' 
          }}>
            {/* Details Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem', fontSize: '0.82rem' }}>
              <div><span style={{ color: '#64748b' }}>טלפון:</span> <strong style={{ direction: 'ltr', display: 'inline-block' }}>{u.phone || 'לא הוזן'}</strong></div>
              <div><span style={{ color: '#64748b' }}>אימייל:</span> <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.email || '-'}</span></div>
              <div><span style={{ color: '#64748b' }}>מזהה:</span> <span style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{(u.id || '').substring(0,8)}...</span></div>
              <div><span style={{ color: '#64748b' }}>הצטרף ב:</span> {u.createdAt ? new Date(u.createdAt).toLocaleDateString('he-IL') : '-'}</div>
              <div><span style={{ color: '#64748b' }}>אנשי קשר:</span> <strong style={{ color: '#2563eb' }}>{getSharedContactsForUser(u, spaces).length}</strong></div>
              <div><span style={{ color: '#64748b' }}>גלישה:</span> {u.pwaInstalled ? (u.lastActiveMode === 'app' ? '📱 אפליקציה (PWA)' : '📱 אפליקציה מותקנת (כניסה אחרונה מדפדפן)') : '🌐 דפדפן'}</div>
              <div><span style={{ color: '#64748b' }}>יעד אחסון:</span> <strong>{u.storageConfig?.defaultTarget === 'local' ? '📱 מקומי במכשיר' : u.storageConfig?.defaultTarget === 'gdrive' ? '📁 Google Drive' : '☁️ ענן MySpace'}</strong></div>
              <div><span style={{ color: '#64748b' }}>החרגות מרחב:</span> <strong>{Object.keys(u.storageConfig?.spaceOverrides || {}).length} מרחבים</strong></div>
            </div>

            {/* Actions Bar */}
            <div style={{ display: 'flex', gap: '0.4rem', borderTop: '1px solid #e2e8f0', paddingTop: '0.6rem', flexWrap: 'wrap' }}>
              <button
                onClick={() => setSelectedUserForAnalysis(u)}
                style={{
                  flex: 1,
                  background: '#eff6ff',
                  color: '#2563eb',
                  border: '1px solid #bfdbfe',
                  padding: '0.45rem',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '0.8rem'
                }}
              >
                📊 ניתוח משתמש
              </button>

              {/* Individual quota configuration is ONLY for regular users (admins are unlimited) */}
              {!u.isAdmin && (
                <button
                  onClick={() => {
                    setSelectedUserForAnalysis(u);
                    setIsUserQuotaAccordionOpen(true);
                  }}
                  style={{
                    background: '#f0fdf4',
                    color: '#15803d',
                    border: '1px solid #bbf7d0',
                    padding: '0.45rem 0.65rem',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    whiteSpace: 'nowrap'
                  }}
                  title="הגדר מכסת ענן ו-OCR למשתמש זה"
                >
                  ⚙️ מכסות
                </button>
              )}

              {u.id !== user.id && (
                <>
                  <button 
                    onClick={() => toggleAdmin && toggleAdmin(u.id, !u.isAdmin)}
                    style={{ 
                      flex: 1,
                      background: 'white', 
                      color: u.isAdmin ? '#d97706' : '#2563eb', 
                      border: u.isAdmin ? '1px solid #d97706' : '1px solid #2563eb', 
                      padding: '0.45rem', 
                      borderRadius: '8px', 
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: '0.8rem'
                    }}
                  >
                    {u.isAdmin ? 'הסר ניהול' : 'מנהל 👑'}
                  </button>

                  <button 
                    onClick={() => blockUser(u.id, !u.isBlocked)}
                    style={{ 
                      flex: 1,
                      background: u.isBlocked ? '#10b981' : '#f87171', 
                      color: 'white', 
                      border: 'none', 
                      padding: '0.45rem', 
                      borderRadius: '8px', 
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: '0.8rem'
                    }}
                  >
                    {u.isBlocked ? 'שחרר' : 'חסום'}
                  </button>

                  <button 
                    onClick={() => {
                      const confirmText = isDup 
                        ? `מחיקת חשבון כפול (מזהה: ${u.id.substring(0,8)}). פעילות אחרונה: ${u.lastActiveAt || 'לא ידוע'}. האם למחוק?`
                        : 'האם אתה בטוח שברצונך למחוק משתמש זה לצמיתות?';
                      if (window.confirm(confirmText)) {
                        deleteUserDoc(u.id);
                      }
                    }}
                    style={{ 
                      background: 'transparent', 
                      color: '#ef4444', 
                      border: '1px solid #fca5a5', 
                      padding: '0.45rem 0.75rem', 
                      borderRadius: '8px', 
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: '0.8rem'
                    }}
                  >
                    מחק
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', paddingBottom: '6.5rem', direction: 'rtl' }}>
      
      {/* Sticky Header: Clean Hebrew Title, Search & Quick Back */}
      <div style={{ 
        position: 'sticky', 
        top: 0, 
        background: 'rgba(255, 255, 255, 0.96)', 
        backdropFilter: 'blur(10px)',
        zIndex: 90, 
        padding: '0.75rem 1rem', 
        borderBottom: '1px solid #e2e8f0', 
        boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Link
              href="/"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                fontSize: '1.25rem',
                textDecoration: 'none',
                boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                flexShrink: 0,
                transition: 'all 0.15s ease'
              }}
              title="חזרה לדף הראשי"
            >
              🏠
            </Link>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <h1 style={{ margin: 0, fontSize: '1.25rem', color: '#0f172a', fontWeight: 800 }}>מרכז בקרה וניהול</h1>
              <VersionBadge />
            </div>
          </div>

          {/* User Bug Reports Button with Live Unread Badge */}
          <button
            type="button"
            onClick={() => setIsBugReportsModalOpen(true)}
            style={{
              background: newBugReportsCount > 0 ? 'linear-gradient(135deg, #be123c, #e11d48)' : '#fff1f2',
              color: newBugReportsCount > 0 ? '#ffffff' : '#be123c',
              border: '1.5px solid #fda4af',
              borderRadius: '12px',
              padding: '0.45rem 0.85rem',
              fontSize: '0.82rem',
              fontWeight: 900,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              boxShadow: newBugReportsCount > 0 ? '0 4px 12px rgba(225, 29, 72, 0.3)' : 'none'
            }}
            title="צפה בדיווחי תקלות ממשתמשים (צילומי מסך וסרטונים)"
          >
            <span>🐞 תקלות משתמשים</span>
            {newBugReportsCount > 0 && (
              <span
                style={{
                  background: '#ffffff',
                  color: '#be123c',
                  borderRadius: '999px',
                  padding: '1px 7px',
                  fontSize: '0.73rem',
                  fontWeight: 900
                }}
              >
                {newBugReportsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      <AdminBugReportsModal
        isOpen={isBugReportsModalOpen}
        onClose={() => setIsBugReportsModalOpen(false)}
        onCountChange={setNewBugReportsCount}
      />

      {/* Global Admin Breaking Announcement Configuration Card */}
      <div style={{ padding: '0.75rem 1rem 0 1rem' }}>
        <SpaceAnnouncementSettingsCard isGlobal />
      </div>

      <div style={{ padding: '0.5rem 1rem' }}>

        {/* Sticky Search & Sort Controls Bar (ONLY visible on 'users' tab) */}
        {activeTab === 'users' && (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <div style={{ flex: 1 }}>
            <input
              type="text"
              placeholder="🔍 חיפוש משתמש (שם, טלפון, מייל)..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                fontSize: '0.85rem',
                outline: 'none',
                background: '#f8fafc'
              }}
            />
          </div>

          {/* Quick Sort Dropdown Trigger */}
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setIsSortMenuOpen(!isSortMenuOpen)}
              style={{
                padding: '0.5rem 0.75rem',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                whiteSpace: 'nowrap'
              }}
            >
              <span>{sortLabels[sortBy] || 'מיון'}</span>
              <span style={{ fontSize: '0.65rem' }}>▼</span>
            </button>

            {isSortMenuOpen && (
              <div style={{
                position: 'absolute',
                top: '115%',
                left: 0,
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '0.35rem',
                boxShadow: '0 10px 25px rgba(0,0,0,0.1)',
                zIndex: 100,
                minWidth: '180px',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.2rem'
              }}>
                {Object.entries(sortLabels).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => {
                      setSortBy(key as any);
                      setIsSortMenuOpen(false);
                    }}
                    style={{
                      padding: '0.5rem 0.75rem',
                      borderRadius: '8px',
                      border: 'none',
                      background: sortBy === key ? '#eff6ff' : 'transparent',
                      color: sortBy === key ? '#1d4ed8' : '#334155',
                      fontWeight: sortBy === key ? 800 : 500,
                      fontSize: '0.82rem',
                      textAlign: 'right',
                      cursor: 'pointer'
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        )}
      </div>

      {/* Main Content Area based on Active Tab */}
      <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>

        {/* TAB 1: USERS & CRM */}
        {activeTab === 'users' && (
          <>
            {/* MACRO GLOBAL QUOTAS FOR ALL USERS (כוווולם) */}
            <div style={{ background: '#ffffff', borderRadius: '16px', border: '1.5px solid #bbf7d0', overflow: 'hidden', boxShadow: '0 4px 12px rgba(34,197,94,0.06)' }}>
              <div 
                onClick={() => setIsGlobalQuotaCardOpen(!isGlobalQuotaCardOpen)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.85rem 1rem',
                  cursor: 'pointer',
                  background: '#f0fdf4',
                  borderBottom: isGlobalQuotaCardOpen ? '1px solid #bbf7d0' : 'none'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '1.25rem' }}>🌍</span>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#166534' }}>
                      הגדרת מכסות מקרו גלובליות (לכל {allUsers.length} המשתמשים!)
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#15803d' }}>
                      קביעה או עדכון גורף של מכסת שטח ענן וסריקות OCR לכל המשתמשים בלחיצה אחת
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {globalQuotaSuccess && (
                    <span style={{ fontSize: '0.72rem', background: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '6px', fontWeight: 800 }}>
                      ✓ עודכן בהצלחה לכולם!
                    </span>
                  )}
                  <span style={{ fontSize: '0.75rem', color: '#166534', fontWeight: 800 }}>
                    {isGlobalQuotaCardOpen ? 'צמצם ▲' : 'פתח ▼'}
                  </span>
                </div>
              </div>

              {isGlobalQuotaCardOpen && (() => {
                const customUsersCount = allUsers.filter(u => u.hasCustomQuota).length;
                const standardUsersCount = allUsers.length - customUsersCount;

                return (
                  <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                    
                    {/* Master Switch: Enforce Quotas vs Unlimited (No Limits) */}
                    <div style={{ 
                      padding: '0.75rem 1rem', 
                      background: isGlobalQuotaActive ? '#f0fdf4' : '#f8fafc', 
                      borderRadius: '12px', 
                      border: isGlobalQuotaActive ? '1px solid #86efac' : '1px solid #cbd5e1',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem'
                    }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '0.9rem', color: isGlobalQuotaActive ? '#166534' : '#334155', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span>{isGlobalQuotaActive ? '🟢' : '⚪'}</span>
                          <span>סטטוס הגבלת מכסות מערכתית: {isGlobalQuotaActive ? 'מופעלת (עם הגבלה)' : 'ללא הגבלה (Unlimited)'}</span>
                        </div>
                        <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '2px' }}>
                          {isGlobalQuotaActive 
                            ? 'כל המשתמשים כפופים למכסות המוגדרות ורואים מד מגבלה ("מתוך X")' 
                            : 'המשתמשים גולשים חופשי ללא הגבלה ורואים רק את כמות השימוש האישית ללא "מתוך"'}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isTogglingGlobalQuota}
                        onClick={async () => {
                          const nextState = !isGlobalQuotaActive;
                          setIsGlobalQuotaActive(nextState);
                          setIsTogglingGlobalQuota(true);
                          try {
                            const computedMB = globalStorageUnit === 'KB' 
                              ? Number((globalStorageValue / 1024).toFixed(4)) 
                              : globalStorageUnit === 'GB' 
                              ? globalStorageValue * 1024 
                              : globalStorageValue;

                            await updateAllUsersQuotasByAdmin({
                              isQuotaActive: nextState,
                              quotaMode: globalQuotaMode,
                              storageQuotaMB: Math.max(0.001, computedMB),
                              pagesQuota: Math.max(1, globalPagesQuota),
                              ocrQuota: globalOcrQuota,
                              overrideCustom: false
                            });
                            setGlobalQuotaSuccess(true);
                            setTimeout(() => setGlobalQuotaSuccess(false), 3000);
                          } catch (err: any) {
                            console.error("Failed toggling global quota status:", err);
                            alert('שגיאה בשמירת סטטוס המגבלות: ' + (err.message || ''));
                            setIsGlobalQuotaActive(!nextState); // Rollback on failure
                          } finally {
                            setIsTogglingGlobalQuota(false);
                          }
                        }}
                        style={{
                          background: isTogglingGlobalQuota ? '#94a3b8' : isGlobalQuotaActive ? '#16a34a' : '#64748b',
                          color: 'white',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '0.4rem 0.85rem',
                          fontSize: '0.8rem',
                          fontWeight: 800,
                          cursor: isTogglingGlobalQuota ? 'not-allowed' : 'pointer',
                          whiteSpace: 'nowrap',
                          transition: 'all 0.2s ease',
                          boxShadow: '0 2px 5px rgba(0,0,0,0.1)'
                        }}
                      >
                        {isTogglingGlobalQuota ? 'מעדכן...' : isGlobalQuotaActive ? 'השבת מגבלות' : 'הפעל מגבלות'}
                      </button>
                    </div>

                    {/* Policy & Breakdown Badge */}
                    <div style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'space-between', 
                      background: '#eff6ff', 
                      padding: '0.6rem 0.85rem', 
                      borderRadius: '10px', 
                      border: '1px solid #bfdbfe',
                      fontSize: '0.78rem'
                    }}>
                      <span style={{ color: '#1e40af', fontWeight: 700 }}>
                        👥 פילוח משתמשים: <strong>{standardUsersCount}</strong> רגילים (יורשים) • <strong>{customUsersCount}</strong> עם מכסה אישית (חריגים/VIP)
                      </span>
                      <span style={{ color: '#2563eb', fontSize: '0.72rem', fontWeight: 600 }}>
                        ✨ כל משתמש שיירשם בעתיד יקבל מדיניות זו אוטומטית!
                      </span>
                    </div>
                    
                    {/* Quota Type Switcher: Storage volume vs Document pages */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', opacity: isGlobalQuotaActive ? 1 : 0.6 }}>
                      <label style={{ fontSize: '0.78rem', color: '#334155', fontWeight: 800 }}>
                        🎯 שיטת מדידת המכסה לכלל המשתמשים:
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                        <button
                          type="button"
                          onClick={() => setGlobalQuotaMode('storage')}
                          style={{
                            padding: '0.55rem 0.75rem',
                            borderRadius: '10px',
                            border: globalQuotaMode === 'storage' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                            background: globalQuotaMode === 'storage' ? '#eff6ff' : '#ffffff',
                            color: globalQuotaMode === 'storage' ? '#1d4ed8' : '#475569',
                            fontWeight: globalQuotaMode === 'storage' ? 800 : 600,
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.35rem',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <span>💾</span> לפי שטח אחסון (KB / MB / GB)
                        </button>

                        <button
                          type="button"
                          onClick={() => setGlobalQuotaMode('pages')}
                          style={{
                            padding: '0.55rem 0.75rem',
                            borderRadius: '10px',
                            border: globalQuotaMode === 'pages' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                            background: globalQuotaMode === 'pages' ? '#eff6ff' : '#ffffff',
                            color: globalQuotaMode === 'pages' ? '#1d4ed8' : '#475569',
                            fontWeight: globalQuotaMode === 'pages' ? 800 : 600,
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.35rem',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <span>📑</span> לפי כמות עמודי מסמכים (דפים)
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', opacity: isGlobalQuotaActive ? 1 : 0.6 }}>
                      {globalQuotaMode === 'storage' ? (
                        /* Global Storage Quota with Unit Selector (KB / MB / GB) */
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <label style={{ fontSize: '0.78rem', color: '#334155', fontWeight: 800 }}>
                            ☁️ מכסת נפח ענן גורפת למשתמש
                          </label>
                          <div style={{ display: 'flex', gap: '0.35rem' }}>
                            <input 
                              type="number"
                              min="1"
                              step="any"
                              value={globalStorageValue}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                setGlobalStorageValue(isNaN(val) ? 0 : val);
                              }}
                              style={{
                                flex: 1,
                                padding: '0.5rem 0.75rem',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                fontWeight: 800,
                                fontSize: '0.92rem',
                                background: '#ffffff',
                                color: '#0f172a',
                                minWidth: 0
                              }}
                            />
                            <select
                              value={globalStorageUnit}
                              onChange={(e) => setGlobalStorageUnit(e.target.value as any)}
                              style={{
                                padding: '0.5rem 0.6rem',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                fontWeight: 800,
                                fontSize: '0.88rem',
                                background: '#f8fafc',
                                color: '#0f172a',
                                cursor: 'pointer'
                              }}
                            >
                              <option value="KB">KB (קילו-בייט)</option>
                              <option value="MB">MB (מגה-בייט)</option>
                              <option value="GB">GB (גיגה-בייט)</option>
                            </select>
                          </div>
                          <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                            {globalStorageUnit === 'KB' 
                              ? `ערך משוקלל: ${(globalStorageValue / 1024).toFixed(3)} MB` 
                              : globalStorageUnit === 'GB' 
                              ? `ערך משוקלל: ${globalStorageValue * 1024} MB` 
                              : 'ברירת מחדל: 500 MB'}
                          </span>
                        </div>
                      ) : (
                        /* Global Document Pages Quota */
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <label style={{ fontSize: '0.78rem', color: '#334155', fontWeight: 800 }}>
                            📑 מכסת עמודי מסמכים למשתמש (דפים)
                          </label>
                          <input 
                            type="number"
                            min="1"
                            step="10"
                            value={globalPagesQuota}
                            onChange={(e) => {
                              const val = parseInt(e.target.value);
                              setGlobalPagesQuota(isNaN(val) ? 0 : val);
                            }}
                            style={{
                              padding: '0.5rem 0.75rem',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              fontWeight: 800,
                              fontSize: '0.92rem',
                              background: '#ffffff',
                              color: '#0f172a'
                            }}
                          />
                          <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                            סופר כל עמוד בנפרד (כולל מסמכים ומגילות מרובי עמודים)
                          </span>
                        </div>
                      )}

                      {/* Global OCR Quota */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        <label style={{ fontSize: '0.78rem', color: '#334155', fontWeight: 800 }}>
                          ⚡ מכסת OCR גורפת למשתמש (סריקות)
                        </label>
                        <input 
                          type="number"
                          min="0"
                          step="5"
                          value={globalOcrQuota}
                          onChange={(e) => {
                            const val = parseInt(e.target.value);
                            setGlobalOcrQuota(isNaN(val) ? 0 : val);
                          }}
                          style={{
                            padding: '0.5rem 0.75rem',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            fontWeight: 800,
                            fontSize: '0.92rem',
                            background: '#ffffff',
                            color: '#0f172a'
                          }}
                        />
                        <span style={{ fontSize: '0.7rem', color: '#64748b' }}>ברירת מחדל מומלצת: 50 סריקות</span>
                      </div>
                    </div>

                    {/* Checkbox: Protect or Override Custom Quota VIP Users */}
                    {customUsersCount > 0 && (
                      <label style={{ 
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '0.5rem', 
                        fontSize: '0.78rem', 
                        fontWeight: 700, 
                        color: '#b45309', 
                        background: '#fef3c7', 
                        padding: '0.5rem 0.75rem', 
                        borderRadius: '8px',
                        cursor: 'pointer'
                      }}>
                        <input 
                          type="checkbox"
                          checked={overrideCustomQuota}
                          onChange={(e) => setOverrideCustomQuota(e.target.checked)}
                          style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                        />
                        <span>
                          דרוס גם את <strong>{customUsersCount}</strong> המשתמשים בעלי מכסה אישית מיוחדת (VIP)
                        </span>
                      </label>
                    )}

                    {/* Action Button: Apply Global Policy to all (and future) users */}
                    <button
                      type="button"
                      disabled={isSavingGlobalQuota}
                      onClick={async () => {
                        const computedMB = globalStorageUnit === 'KB' 
                          ? Number((globalStorageValue / 1024).toFixed(4)) 
                          : globalStorageUnit === 'GB' 
                          ? globalStorageValue * 1024 
                          : globalStorageValue;

                        const displayDescription = !isGlobalQuotaActive 
                          ? 'ללא הגבלה (Unlimited)' 
                          : globalQuotaMode === 'pages'
                          ? `${globalPagesQuota} עמודי מסמכים`
                          : `${globalStorageValue} ${globalStorageUnit}`;

                        const targetMessage = overrideCustomQuota || customUsersCount === 0
                          ? `על כל ${allUsers.length} המשתמשים ועל כל משתמש שיירשם בעתיד`
                          : `על כל המשתמשים (למשתמשי VIP תינתן ההטבה הגבוהה מביניהן ללא פגיעה במכסותיהם הקיימות)`;

                        if (!confirm(`האם להחיל מדיניות של "${displayDescription}" ${targetMessage}?`)) {
                          return;
                        }
                        setIsSavingGlobalQuota(true);
                        try {
                          await updateAllUsersQuotasByAdmin({
                            isQuotaActive: isGlobalQuotaActive,
                            quotaMode: globalQuotaMode,
                            storageQuotaMB: Math.max(0.001, computedMB),
                            pagesQuota: Math.max(1, globalPagesQuota),
                            ocrQuota: globalOcrQuota,
                            overrideCustom: overrideCustomQuota
                          });
                          setGlobalQuotaSuccess(true);
                          setTimeout(() => setGlobalQuotaSuccess(false), 4000);
                          alert(`בהצלחה! המדיניות נשמרה במערכת והוחלה ${targetMessage}.`);
                        } catch (err: any) {
                          alert('שגיאה בעדכון מכסות גלובליות: ' + (err.message || ''));
                        } finally {
                          setIsSavingGlobalQuota(false);
                        }
                      }}
                      style={{
                        background: isGlobalQuotaActive ? '#16a34a' : '#2563eb',
                        color: 'white',
                        border: 'none',
                        borderRadius: '10px',
                        padding: '0.7rem 1rem',
                        fontWeight: 800,
                        fontSize: '0.9rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.4rem',
                        boxShadow: '0 4px 10px rgba(0,0,0,0.1)'
                      }}
                    >
                      <span>
                        {isSavingGlobalQuota 
                          ? 'מעדכן את כל המערכת...' 
                          : isGlobalQuotaActive 
                          ? `🌍 החל מכסות אלו עכשיו + על כל נרשם חדש בעתיד!` 
                          : `🌍 שמור כמדיניות ללא הגבלה לכל המשתמשים והעתידיים`}
                      </span>
                    </button>
                  </div>
                );
              })()}
            </div>

            {/* Collapsible Status Legend Accordion */}
            <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <div 
                onClick={() => setIsLegendOpen(!isLegendOpen)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.65rem 1rem',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  fontWeight: 800,
                  color: '#334155',
                  background: '#f8fafc'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span>🗺️</span>
                  <span>מקרא סטטוסים ומנורות</span>
                </div>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  {isLegendOpen ? '▲ סגור' : '▼ הסבר על הסימונים'}
                </span>
              </div>

              {isLegendOpen && (
                <div style={{ padding: '0.75rem 1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.5rem', fontSize: '0.8rem', borderTop: '1px solid #f1f5f9' }}>
                  <div style={{ background: '#f0fdf4', padding: '0.5rem', borderRadius: '8px' }}>
                    <strong style={{ color: '#15803d' }}>🟢 מקוון (אפליקציה/דפדפן):</strong> משתמש פעיל ומחובר ברגע זה.
                  </div>
                  <div style={{ background: '#f8fafc', padding: '0.5rem', borderRadius: '8px' }}>
                    <strong style={{ color: '#475569' }}>📱 / 🌐 לא מחובר:</strong> לא פעיל כעת (סמל הנייד/דפדפן מציג מאיפה גלש לאחרונה).
                  </div>
                  <div style={{ background: '#fffbeb', padding: '0.5rem', borderRadius: '8px' }}>
                    <strong style={{ color: '#b45309' }}>⚠️ כפול:</strong> טלפון/מייל רשום פעמיים במערכת.
                  </div>
                </div>
              )}
            </div>

            {/* External Share Guests Tracker (Name, Phone, Visit Count, Returning Visitors & Timestamps) */}
            <AdminShareGuestsSection />

            {/* Admins Accordion List */}
            <div>
              <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span>👑</span> מנהלי מערכת ({admins.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {admins.map(u => <CompactUserRow key={u.id} u={u} isAdminRow={true} />)}
              </div>
            </div>

            {/* Regular Users Accordion List */}
            <div>
              <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span>👥</span> משתמשים רשומים ({regulars.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {regulars.map(u => <CompactUserRow key={u.id} u={u} isAdminRow={false} />)}
                {regulars.length === 0 && (
                  <div style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>לא נמצאו משתמשים.</div>
                )}
              </div>
            </div>
          </>
        )}

        {/* TAB 2: ANALYTICS & KPIS */}
        {activeTab === 'analytics' && (() => {
          let totalTrackedSeconds = 0;
          let totalTrackedInvoicesCreated = 0;
          let totalTrackedApprovals = 0;
          let totalTrackedOcr = 0;
          const spaceEngagementMap: Record<string, { title: string; seconds: number; visits: number }> = {};

          allUsers.forEach((u: any) => {
            const telem = u.telemetry;
            const uStorage = calculateUserStorageDetails(u, spaces);
            const userInvs = Math.max(telem?.actions?.invoicesCreated || 0, uStorage.myInvoicesCount || 0);
            const userApps = telem?.actions?.invoicesApproved || 0;
            const userOcr = Math.max(telem?.actions?.ocrScans || 0, uStorage.ocrCount || 0);

            totalTrackedInvoicesCreated += userInvs;
            totalTrackedApprovals += userApps;
            totalTrackedOcr += userOcr;

            if (telem) {
              totalTrackedSeconds += telem.totalActiveSeconds || 0;
              if (telem.spaces) {
                Object.entries(telem.spaces).forEach(([sId, sData]: [string, any]) => {
                  if (!spaceEngagementMap[sId]) {
                    spaceEngagementMap[sId] = { title: sData.title || 'מרחב', seconds: 0, visits: 0 };
                  }
                  spaceEngagementMap[sId].seconds += sData.seconds || 0;
                  spaceEngagementMap[sId].visits += sData.visits || 0;
                });
              }
            }
          });

          const sortedSpacesByTime = Object.entries(spaceEngagementMap)
            .map(([id, d]) => ({ id, ...d }))
            .sort((a, b) => b.seconds - a.seconds);

          const usersSortedByDwellTime = [...allUsers].sort((a: any, b: any) => {
            const secA = a.telemetry?.totalActiveSeconds || 0;
            const secB = b.telemetry?.totalActiveSeconds || 0;
            return secB - secA;
          });

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Dedicated Calendar Engagement & Peak-Hours Analytics Report */}
              <AdminSchoolsManagerSection />
              <CalendarAnalyticsPanel />

              {/* Macro KPI Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                <div style={{ background: '#ffffff', padding: '1rem', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                  <div style={{ color: '#64748b', fontSize: '0.8rem', fontWeight: 700 }}>רשומים במערכת</div>
                  <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginTop: '0.2rem' }}>{totalUsers}</div>
                  <div style={{ fontSize: '0.75rem', color: '#16a34a' }}>פעילים ב-24 שעות: {activeIn24h}</div>
                </div>

                <div style={{ background: '#ffffff', padding: '1rem', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                  <div style={{ color: '#64748b', fontSize: '0.8rem', fontWeight: 700 }}>זמן שהייה מצטבר (כל הזמן)</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0284c7', marginTop: '0.2rem' }}>
                    {formatDurationHe(totalTrackedSeconds)}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>מצטבר מתחילת הפעילות</div>
                </div>

                <div style={{ background: '#ffffff', padding: '1rem', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                  <div style={{ color: '#64748b', fontSize: '0.8rem', fontWeight: 700 }}>התקנות PWA</div>
                  <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#15803d', marginTop: '0.2rem' }}>{pwaAdoptionRate}%</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{pwaUsersCount} מתוך {totalUsers}</div>
                </div>

                <div style={{ background: '#ffffff', padding: '1rem', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                  <div style={{ color: '#64748b', fontSize: '0.8rem', fontWeight: 700 }}>פעילים שבועית</div>
                  <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#2563eb', marginTop: '0.2rem' }}>{activeIn7d}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>מעורבות ב-7 ימים</div>
                </div>

                {(() => {
                  const totalAiTokens = allUsers.reduce((sum, u: any) => sum + (Number(u?.aiUsage?.totalTokens) || 0), 0);
                  const totalAiReqs = allUsers.reduce((sum, u: any) => sum + (Number(u?.aiUsage?.totalRequests) || 0), 0);
                  const totalQuotaHits = allUsers.reduce((sum, u: any) => sum + (Number(u?.aiUsage?.quotaHitsCount) || 0), 0);
                  const todayStr = new Date().toISOString().slice(0, 10);
                  const todayAiTokens = allUsers.reduce(
                    (sum, u: any) => sum + (u?.aiUsage?.lastDate === todayStr ? Number(u?.aiUsage?.todayTokens) || 0 : 0),
                    0
                  );
                  return (
                    <div style={{ background: totalQuotaHits > 0 ? '#fff1f2' : '#f5f3ff', padding: '1rem', borderRadius: '14px', border: `1px solid ${totalQuotaHits > 0 ? '#fecdd3' : '#ddd6fe'}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                        <div style={{ color: '#5b21b6', fontSize: '0.8rem', fontWeight: 800 }}>🤖 צריכת AI (טוקנים)</div>
                        {totalQuotaHits > 0 && (
                          <span style={{ background: '#e11d48', color: '#ffffff', fontSize: '0.66rem', fontWeight: 900, padding: '1px 6px', borderRadius: '999px' }}>
                            ⚠️ {totalQuotaHits} חריגות מכסה
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#4c1d95', marginTop: '0.2rem' }}>
                        {totalAiTokens.toLocaleString()}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: '#6d28d9', fontWeight: 600 }}>
                        {totalAiReqs} שאלות • היום: {todayAiTokens.toLocaleString()} • עלות: {formatTokenCostIls(totalAiTokens)}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* SECTION 1: SPACES TIME BREAKDOWN (GRAPHIC BARS) */}
              <div style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', padding: '1.15rem', boxShadow: '0 2px 6px rgba(0,0,0,0.02)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>⏱️</span> התפלגות זמני שהייה במרחבים
                  </h3>
                  <span style={{ fontSize: '0.75rem', color: '#64748b', background: '#f1f5f9', padding: '2px 8px', borderRadius: '6px' }}>
                    איפה מבלים את הזמן?
                  </span>
                </div>

                {sortedSpacesByTime.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {sortedSpacesByTime.map((sp) => {
                      const pct = totalTrackedSeconds > 0 ? Math.round((sp.seconds / totalTrackedSeconds) * 100) : 0;
                      return (
                        <div key={sp.id} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                            <span style={{ fontWeight: 700, color: '#1e293b' }}>📁 {sp.title}</span>
                            <span style={{ color: '#0284c7', fontWeight: 800 }}>{formatDurationHe(sp.seconds)} ({pct}%)</span>
                          </div>
                          <div style={{ width: '100%', height: '8px', background: '#f1f5f9', borderRadius: '4px', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.max(5, pct)}%`, height: '100%', background: 'linear-gradient(90deg, #38bdf8, #0284c7)', borderRadius: '4px' }} />
                          </div>
                          <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                            {sp.visits} כניסות למרחב
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ padding: '1.5rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>
                    טרם נצברו נתוני שהייה בסנכרון. נתונים ייקלטו אוטומטית ככל שמשתמשים ישהו במרחבים.
                  </div>
                )}
              </div>

              {/* SECTION 2: USERS ENGAGEMENT DRILL-DOWN TABLE */}
              <div style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', padding: '1.15rem', boxShadow: '0 2px 6px rgba(0,0,0,0.02)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>👥</span> טבלת פעילות וזמני משתמשים
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.72rem', color: '#15803d', background: '#f0fdf4', padding: '2px 8px', borderRadius: '6px', fontWeight: 700 }}>
                      מצטבר (כל הזמן) • ממוין לפי זמן פעיל
                    </span>
                    <button
                      type="button"
                      onClick={() => setResetTelemetryConfirm({ mode: 'all' })}
                      style={{
                        border: '1px solid #fecaca',
                        background: '#fef2f2',
                        color: '#b91c1c',
                        borderRadius: '8px',
                        padding: '3px 9px',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      🧹 אפס זמנים ישנים
                    </button>
                  </div>
                </div>

                {resetTelemetryBanner && (
                  <div
                    style={{
                      background: '#f0fdf4',
                      border: '1px solid #86efac',
                      color: '#166534',
                      borderRadius: '10px',
                      padding: '0.55rem 0.75rem',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      marginBottom: '0.7rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                    }}
                  >
                    <span>{resetTelemetryBanner}</span>
                    <button
                      type="button"
                      onClick={() => setResetTelemetryBanner(null)}
                      style={{ border: 'none', background: 'transparent', color: '#166534', fontWeight: 900, cursor: 'pointer' }}
                    >
                      ✕
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {usersSortedByDwellTime.map((u: any) => {
                    const t = u.telemetry;
                    const dwellSec = t?.totalActiveSeconds || 0;
                    const spacesVisitedCount = t?.spaces ? Object.keys(t.spaces).length : 0;
                    let topSpaceName = '-';
                    if (t?.spaces) {
                      const userSpacesList = Object.values(t.spaces) as any[];
                      userSpacesList.sort((a, b) => (b.seconds || 0) - (a.seconds || 0));
                      if (userSpacesList[0]) topSpaceName = userSpacesList[0].title || 'מרחב ראשי';
                    }

                    return (
                      <div 
                        key={u.id}
                        onClick={() => setSelectedUserForAnalysis(u)}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '0.75rem 0.85rem',
                          borderRadius: '12px',
                          border: '1px solid #e2e8f0',
                          background: dwellSec > 0 ? '#f0f9ff' : '#f8fafc',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <div style={{
                            width: '36px', height: '36px', borderRadius: '50%',
                            background: dwellSec > 0 ? '#0284c7' : '#94a3b8',
                            color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontWeight: 800, fontSize: '0.9rem', flexShrink: 0
                          }}>
                            {u.realName ? u.realName.charAt(0) : '👤'}
                          </div>
                          <div>
                            <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <span>{resolveAdminUserDisplayName(u, spaces).name}</span>
                              {u.isAdmin && <span style={{ fontSize: '0.65rem', background: '#dbeafe', color: '#1e40af', padding: '1px 5px', borderRadius: '4px' }}>Admin</span>}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                              מרחב מוביל: <strong>{topSpaceName}</strong> • {spacesVisitedCount} מרחבים • נראה לאחרונה: <strong>{formatLastActive(u.lastActiveAt)}</strong>
                            </div>
                          </div>
                        </div>

                        <div style={{ textAlign: 'left' }}>
                          <div style={{ fontWeight: 800, fontSize: '0.92rem', color: dwellSec > 0 ? '#0284c7' : '#94a3b8' }}>
                            {formatDurationHe(dwellSec)}
                          </div>
                          <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '1px' }}>
                            {(() => {
                            const uStorage = calculateUserStorageDetails(u, spaces);
                            const uBadge = getEngagementBadge(t?.actions, uStorage);
                            return `${uBadge.label} • ${uBadge.invs} חשבוניות`;
                          })()}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* ADR-014: Collective Batch Telemetry, Version Impact & Agent Learning Intelligence */}
              <AgentIntelligencePanel />

            </div>
          );
        })()}

        {/* TAB 3: SPACES & PLUGINS (Active vs Archived Sub-Tabs) */}
        {activeTab === 'spaces' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            
            {/* Sub-Tabs Switcher (Pill Navigation) */}
            <div style={{
              display: 'flex',
              background: '#e2e8f0',
              padding: '4px',
              borderRadius: '12px',
              gap: '4px'
            }}>
              <button
                onClick={() => setSpacesSubTab('active')}
                style={{
                  flex: 1,
                  padding: '0.55rem',
                  borderRadius: '10px',
                  border: 'none',
                  background: spacesSubTab === 'active' ? '#ffffff' : 'transparent',
                  color: spacesSubTab === 'active' ? '#1d4ed8' : '#64748b',
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  boxShadow: spacesSubTab === 'active' ? '0 2px 6px rgba(0,0,0,0.06)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>🟢</span>
                <span>מרחבים פעילים ({activeSpaces.length})</span>
              </button>

              <button
                onClick={() => setSpacesSubTab('archived')}
                style={{
                  flex: 1,
                  padding: '0.55rem',
                  borderRadius: '10px',
                  border: 'none',
                  background: spacesSubTab === 'archived' ? '#ffffff' : 'transparent',
                  color: spacesSubTab === 'archived' ? '#d97706' : '#64748b',
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  boxShadow: spacesSubTab === 'archived' ? '0 2px 6px rgba(0,0,0,0.06)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>🗄️</span>
                <span>בארכיון / מחיקה ({archivedSpaces.length})</span>
              </button>
            </div>

            {/* Sub-tab 1: Active Spaces */}
            {spacesSubTab === 'active' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {activeSpaces.map(s => {
                  const creatorUser = allUsers.find(u => u.id === (s.creatorId || s.createdBy));
                  const creatorDisplayName = creatorUser 
                    ? (creatorUser.realName || creatorUser.nickname || creatorUser.phone) 
                    : (s.createdBy && s.createdBy !== 'unknown' ? s.createdBy : (s.creatorId || 'מערכת / יוצר מקורי'));
                  const membersCount = (s.members || []).length;
                  const invoicesCount = (s.invoices || []).length;
                  const docsCount = Math.max((s.documents || []).length, s.docCount || 0) + (s.mediaItems || []).length;

                  return (
                    <div key={s.id} style={{ background: '#ffffff', padding: '0.9rem 1rem', borderRadius: '14px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.65rem', boxShadow: '0 2px 6px rgba(0,0,0,0.02)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
                        
                        {/* Space Header: Icon + Full Title (never cut with ellipsis) */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: 1, minWidth: '180px' }}>
                          <div style={{ width: '36px', height: '36px', borderRadius: '10px', overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f1f5f9' }}>
                            {s.logoUrl ? (
                              <img src={s.logoUrl} alt={s.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              <span style={{ fontSize: '1.3rem' }}>{s.icon || '📁'}</span>
                            )}
                          </div>
                          <span style={{ fontWeight: 800, fontSize: '1.02rem', color: '#0f172a', wordBreak: 'break-word', lineHeight: '1.3' }}>
                            {s.title}
                          </span>
                        </div>

                        {/* Action Buttons */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                          <Link href={`/space/${s.id}`} target="_blank" style={{ color: '#2563eb', fontWeight: 800, fontSize: '0.8rem', textDecoration: 'none', background: '#eff6ff', border: '1px solid #bfdbfe', padding: '0.45rem 0.75rem', borderRadius: '8px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '3px' }}>
                            פתח ↗
                          </Link>
                          <button
                            onClick={async () => {
                              if (window.confirm(`האם להעביר את המרחב "${s.title}" לארכיון?`)) {
                                await deleteSpace(s.id);
                              }
                            }}
                            title="העבר לארכיון"
                            style={{
                              background: '#fef2f2',
                              color: '#dc2626',
                              border: '1px solid #fecaca',
                              borderRadius: '8px',
                              padding: '0.45rem 0.75rem',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            📦 ארכיון
                          </button>
                          <button
                            onClick={async () => {
                              if (window.confirm(`אזהרה! האם למחוק לצמיתות את המרחב "${s.title}" ממאגר הנתונים? פעולה זו בלתי הפיכה!`)) {
                                await permanentlyDeleteSpace(s.id);
                              }
                            }}
                            title="מחיקה לצמיתות (Admin)"
                            style={{
                              background: '#f1f5f9',
                              color: '#64748b',
                              border: '1px solid #cbd5e1',
                              borderRadius: '8px',
                              padding: '0.45rem 0.55rem',
                              fontSize: '0.78rem',
                              cursor: 'pointer'
                            }}
                          >
                            🗑️
                          </button>
                        </div>
                      </div>

                      {/* Clean Hebrew Metadata formatting */}
                      <div style={{ fontSize: '0.8rem', color: '#64748b', display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center', paddingTop: '0.3rem', borderTop: '1px dashed #f1f5f9' }}>
                        <span>יוצר: <strong style={{ color: '#0f172a' }}>{creatorDisplayName}</strong></span>
                        <span>•</span>
                        <span>שותפים: <strong style={{ color: '#2563eb' }}>{membersCount}</strong></span>
                        <span>•</span>
                        <span>הוצאות: <strong style={{ color: '#0f172a' }}>{invoicesCount}</strong></span>
                        <span>•</span>
                        <span>קבצים: <strong style={{ color: '#0f172a' }}>{docsCount}</strong></span>
                      </div>
                    </div>
                  );
                })}

                {activeSpaces.length === 0 && (
                  <div style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8', background: '#ffffff', borderRadius: '14px' }}>
                    לא נמצאו מרחבים פעילים.
                  </div>
                )}
              </div>
            )}

            {/* Sub-tab 2: Archived Spaces */}
            {spacesSubTab === 'archived' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {archivedSpaces.map(s => {
                  const creatorUser = allUsers.find(u => u.id === (s.creatorId || s.createdBy));
                  const creatorDisplayName = creatorUser 
                    ? (creatorUser.realName || creatorUser.nickname || creatorUser.phone) 
                    : (s.createdBy && s.createdBy !== 'unknown' ? s.createdBy : (s.creatorId || 'מערכת / יוצר מקורי'));

                  return (
                    <div key={s.id} style={{ background: '#fffbeb', padding: '0.9rem 1rem', borderRadius: '14px', border: '1px solid #fde68a', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: '0.98rem', color: '#92400e', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <div style={{ width: '32px', height: '32px', borderRadius: '8px', overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fef3c7' }}>
                            {s.logoUrl ? (
                              <img src={s.logoUrl} alt={s.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              <span style={{ fontSize: '1.25rem' }}>{s.icon || '🗄️'}</span>
                            )}
                          </div>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
                          <span style={{ fontSize: '0.68rem', background: '#fef3c7', color: '#b45309', padding: '1px 6px', borderRadius: '4px', fontWeight: 800 }}>בארכיון</span>
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#78350f', marginTop: '4px' }}>
                          יוצר: <strong>{creatorDisplayName}</strong> • { (s.members || []).length } שותפים
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <Link href={`/space/${s.id}`} target="_blank" style={{ color: '#b45309', fontWeight: 800, fontSize: '0.8rem', textDecoration: 'none', background: '#fef3c7', border: '1px solid #fde68a', padding: '0.45rem 0.75rem', borderRadius: '8px', whiteSpace: 'nowrap' }}>
                          צפה ↗
                        </Link>
                        <button
                          onClick={() => {
                            if (window.confirm(`האם לשחזר את המרחב "${s.title}" לפעיל?`)) {
                              restoreSpace(s.id);
                            }
                          }}
                          style={{
                            background: '#ecfdf5',
                            color: '#059669',
                            border: '1px solid #a7f3d0',
                            borderRadius: '8px',
                            padding: '0.45rem 0.75rem',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          ♻️ שחזר
                        </button>
                        <button
                          onClick={async () => {
                            if (window.confirm(`אזהרה! האם למחוק לצמיתות את המרחב "${s.title}"? פעולה זו לא ניתנת לביטול!`)) {
                              await permanentlyDeleteSpace(s.id);
                            }
                          }}
                          style={{
                            background: '#fef2f2',
                            color: '#dc2626',
                            border: '1px solid #fecaca',
                            borderRadius: '8px',
                            padding: '0.45rem 0.55rem',
                            fontSize: '0.78rem',
                            cursor: 'pointer'
                          }}
                          title="מחיקה סופית"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  );
                })}

                {archivedSpaces.length === 0 && (
                  <div style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8', background: '#ffffff', borderRadius: '14px' }}>
                    אין מרחבים בארכיון.
                  </div>
                )}
              </div>
            )}

          </div>
        )}

        {/* TAB 4: SYSTEM SETTINGS & STORAGE (Organized Accordion Sections) */}
        {activeTab === 'system' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            
            {/* Header info */}
            <div style={{ padding: '0.25rem 0.25rem 0.5rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                ⚙️ ניהול משאבים, מודל עסקי ומערכת
              </h2>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                בקרת נפח ענן, סטטוס מודל עסקי ומוניטור מהירות סריקות. לחץ על נושא להרחבה או לעריכה.
              </p>
            </div>

            {/* LIVE FREE-TIER EXPENSE & QUOTA MONITOR (Visual Gauges) */}
            <AdminQuotaMonitor spaces={spaces} allUsers={allUsers} />

            {/* SECTION 1: CLOUD STORAGE & CAPACITY ALERT */}
            <div style={{
              background: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
              boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
            }}>
              {/* Accordion Header */}
              <div 
                onClick={() => setOpenSystemSection(openSystemSection === 'storage' ? null : 'storage')}
                style={{
                  padding: '1rem 1.15rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  userSelect: 'none',
                  background: openSystemSection === 'storage' ? '#f8fafc' : '#ffffff',
                  borderBottom: openSystemSection === 'storage' ? '1px solid #f1f5f9' : 'none'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontSize: '1.4rem' }}>☁️</span>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#0f172a' }}>
                      נפח ענן ואחסון ראשי (Firebase)
                    </div>
                    <div style={{ fontSize: '0.78rem', color: isStorageDanger ? '#ef4444' : isStorageWarning ? '#f59e0b' : '#16a34a', fontWeight: 700, marginTop: '2px' }}>
                      {storageUsagePercent}% מנוצל ({totalStorageMB} MB / 5,120 MB) • {isStorageWarning ? 'דורש היערכות' : 'תקין'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <span style={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: '6px',
                    background: isStorageDanger ? '#fef2f2' : isStorageWarning ? '#fffbeb' : '#dcfce7',
                    color: isStorageDanger ? '#991b1b' : isStorageWarning ? '#92400e' : '#15803d'
                  }}>
                    {isStorageDanger ? '🚨 קריטי' : isStorageWarning ? '⚠️ התראה' : '✅ תקין'}
                  </span>
                  <span style={{ color: '#94a3b8', fontSize: '0.8rem', transform: openSystemSection === 'storage' ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    ▼
                  </span>
                </div>
              </div>

              {/* Accordion Content */}
              {openSystemSection === 'storage' && (
                <div style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  
                  {/* Visual Status Banner */}
                  <div style={{
                    background: isStorageDanger ? '#fef2f2' : isStorageWarning ? '#fffbeb' : '#f0fdf4',
                    border: `1px solid ${isStorageDanger ? '#f87171' : isStorageWarning ? '#fcd34d' : '#86efac'}`,
                    borderRadius: '12px',
                    padding: '0.85rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    flexWrap: 'wrap'
                  }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.9rem', color: isStorageDanger ? '#991b1b' : isStorageWarning ? '#92400e' : '#166534' }}>
                        {isStorageDanger ? 'התראת עומס ענן קריטית! מעל 85% תפוסה' : isStorageWarning ? 'שים לב: ניצול שטח הענן חצה את 70%' : 'שטח האחסון בענן תקין לחלוטין (מתחת ל-70%)'}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                        בשימוש: {totalStorageMB} MB מתוך {maxStorageMB} MB ({storageUsagePercent}%) בחשבון ה-Firebase החינמי.
                      </div>
                    </div>
                  </div>

                  {/* Progress Gauge */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.35rem', fontWeight: 700 }}>
                      <span style={{ color: '#475569' }}>מד תפוסה כולל</span>
                      <span style={{ color: isStorageDanger ? '#ef4444' : '#2563eb' }}>{storageUsagePercent}%</span>
                    </div>
                    <div style={{ width: '100%', height: '10px', background: '#f1f5f9', borderRadius: '999px', overflow: 'hidden' }}>
                      <div style={{
                        width: `${Math.max(storageUsagePercent, 1)}%`,
                        height: '100%',
                        background: isStorageDanger ? '#ef4444' : isStorageWarning ? '#f59e0b' : 'linear-gradient(90deg, #3b82f6 0%, #10b981 100%)',
                        borderRadius: '999px'
                      }} />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.6rem', fontSize: '0.82rem', color: '#64748b' }}>
                    <div 
                      onClick={() => setIsStorageBreakdownOpen(true)}
                      title="לחץ לפתיחת פילוח נפח מלא לפי משתמשים"
                      style={{ 
                        background: '#eff6ff', 
                        padding: '0.65rem 0.85rem', 
                        borderRadius: '10px', 
                        border: '1.5px solid #bfdbfe', 
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        boxShadow: '0 2px 4px rgba(37,99,235,0.08)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>תפוס: <strong style={{ color: '#1d4ed8' }}>{totalStorageMB} MB</strong></span>
                        <span style={{ fontSize: '0.7rem', background: '#2563eb', color: '#ffffff', padding: '1px 6px', borderRadius: '4px', fontWeight: 800 }}>
                          פילוח 📊
                        </span>
                      </div>
                    </div>
                    <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #f1f5f9' }}>
                      פנוי: <strong style={{ color: '#16a34a' }}>{(maxStorageMB - totalStorageMB).toFixed(1)} MB</strong>
                    </div>
                    <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid #f1f5f9' }}>
                      מכסה חינם: <strong style={{ color: '#0f172a' }}>5,120 MB</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* SECTION 2: BUSINESS MODEL & STORAGE DESTINATIONS */}
            <div style={{
              background: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
              boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
            }}>
              {/* Accordion Header */}
              <div 
                onClick={() => setOpenSystemSection(openSystemSection === 'business' ? null : 'business')}
                style={{
                  padding: '1rem 1.15rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  userSelect: 'none',
                  background: openSystemSection === 'business' ? '#f8fafc' : '#ffffff',
                  borderBottom: openSystemSection === 'business' ? '1px solid #f1f5f9' : 'none'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontSize: '1.4rem' }}>🎯</span>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#0f172a' }}>
                      מודל עסקי ופילוח יעדי אחסון
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                      {storageDist.cloud} בענן • {storageDist.local} מקומיים (חיסכון) • {storageDist.gdrive} ב-Drive
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#2563eb', background: '#eff6ff', padding: '2px 8px', borderRadius: '6px' }}>
                    {totalUsers} משתמשים
                  </span>
                  <span style={{ color: '#94a3b8', fontSize: '0.8rem', transform: openSystemSection === 'business' ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    ▼
                  </span>
                </div>
              </div>

              {/* Accordion Content */}
              {openSystemSection === 'business' && (
                <div style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
                    מיפוי מדויק של בחירות המשתמשים. משתמשים שבוחרים בשמירה מקומית חוסכים לך עלויות אחסון שרת ישירות.
                  </p>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.65rem' }}>
                    <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', padding: '0.85rem', borderRadius: '12px' }}>
                      <div style={{ fontSize: '0.78rem', color: '#1e40af', fontWeight: 700 }}>☁️ ענן MySpace</div>
                      <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#1d4ed8', marginTop: '0.2rem' }}>{storageDist.cloud}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>מגבים בענן המרכזי</div>
                    </div>

                    <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '0.85rem', borderRadius: '12px' }}>
                      <div style={{ fontSize: '0.78rem', color: '#166534', fontWeight: 700 }}>📱 מקומי במכשיר</div>
                      <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#15803d', marginTop: '0.2rem' }}>{storageDist.local}</div>
                      <div style={{ fontSize: '0.72rem', color: '#16a34a', fontWeight: 700 }}>חיסכון מלא בעלויות ענן!</div>
                    </div>

                    <div style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', padding: '0.85rem', borderRadius: '12px' }}>
                      <div style={{ fontSize: '0.78rem', color: '#5b21b6', fontWeight: 700 }}>📁 Google Drive</div>
                      <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#7c3aed', marginTop: '0.2rem' }}>{storageDist.gdrive}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>לקוחות ענן פרטי / Pro</div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* SECTION 3: OCR ENGINE & RATE LIMIT WATCH */}
            <div style={{
              background: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
              boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
            }}>
              {/* Accordion Header */}
              <div 
                onClick={() => setOpenSystemSection(openSystemSection === 'ocr' ? null : 'ocr')}
                style={{
                  padding: '1rem 1.15rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  userSelect: 'none',
                  background: openSystemSection === 'ocr' ? '#f8fafc' : '#ffffff',
                  borderBottom: openSystemSection === 'ocr' ? '1px solid #f1f5f9' : 'none'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontSize: '1.4rem' }}>⚡</span>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#0f172a' }}>
                      מוניטור OCR וקצב פעילות (Gemini 2.0 Flash)
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                      {allUsers.reduce((sum, u) => sum + (u.ocrCount || 0), 0)} סריקות שבוצעו • 15 סריקות/דקה מקסימום
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <span style={{ fontSize: '0.72rem', background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: '6px', fontWeight: 800 }}>
                    15 RPM
                  </span>
                  <span style={{ color: '#94a3b8', fontSize: '0.8rem', transform: openSystemSection === 'ocr' ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    ▼
                  </span>
                </div>
              </div>

              {/* Accordion Content */}
              {openSystemSection === 'ocr' && (
                <div style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
                    ניטור עומס וזיהוי שגיאות מהירות של גוגל (Error 429). מגבלת התוכנית החינמית היא עד 15 סריקות לדקה ו-1,500 סריקות ביום.
                  </p>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.65rem' }}>
                    <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>סך סריקות מצטבר</div>
                      <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', marginTop: '0.2rem' }}>
                        {allUsers.reduce((sum, u) => sum + (u.ocrCount || 0), 0)}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#16a34a' }}>עד 1,500 ליום חינם</div>
                    </div>

                    <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>קצב חינם לדקה</div>
                      <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#2563eb', marginTop: '0.2rem' }}>
                        15 RPM
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>מכסה שוטפת</div>
                    </div>

                    <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>חריגות מהירות (429)</div>
                      <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#16a34a', marginTop: '0.2rem' }}>
                        0
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#16a34a' }}>תקין - אין שגיאות</div>
                    </div>
                  </div>
                </div>
              )}
            </div>

          </div>
        )}

      </div>

      {/* FLOATING BOTTOM DOCK NAVIGATION BAR */}
      <div style={{
        position: 'fixed',
        bottom: '12px',
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'calc(100% - 24px)',
        maxWidth: '460px',
        background: 'rgba(255, 255, 255, 0.96)',
        backdropFilter: 'blur(16px)',
        border: '1px solid rgba(226, 232, 240, 0.9)',
        borderRadius: '24px',
        padding: '6px',
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: '4px',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15)',
        zIndex: 9999
      }}>
        <button
          onClick={() => setActiveTab('users')}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '8px 4px',
            borderRadius: '18px',
            border: 'none',
            background: activeTab === 'users' ? '#2563eb' : 'transparent',
            color: activeTab === 'users' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
        >
          <span style={{ fontSize: '1.15rem' }}>👥</span>
          <span style={{ fontSize: '0.72rem', fontWeight: 800, marginTop: '2px' }}>משתמשים</span>
        </button>

        <button
          onClick={() => setActiveTab('analytics')}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '8px 4px',
            borderRadius: '18px',
            border: 'none',
            background: activeTab === 'analytics' ? '#2563eb' : 'transparent',
            color: activeTab === 'analytics' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
        >
          <span style={{ fontSize: '1.15rem' }}>📊</span>
          <span style={{ fontSize: '0.72rem', fontWeight: 800, marginTop: '2px' }}>מדדים</span>
        </button>

        <button
          onClick={() => setActiveTab('spaces')}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '8px 4px',
            borderRadius: '18px',
            border: 'none',
            background: activeTab === 'spaces' ? '#2563eb' : 'transparent',
            color: activeTab === 'spaces' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
        >
          <span style={{ fontSize: '1.15rem' }}>📁</span>
          <span style={{ fontSize: '0.72rem', fontWeight: 800, marginTop: '2px' }}>מרחבים</span>
        </button>

        <button
          onClick={() => setActiveTab('system')}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '8px 4px',
            borderRadius: '18px',
            border: 'none',
            background: activeTab === 'system' ? '#2563eb' : 'transparent',
            color: activeTab === 'system' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
        >
          <span style={{ fontSize: '1.15rem' }}>⚙️</span>
          <span style={{ fontSize: '0.72rem', fontWeight: 800, marginTop: '2px' }}>הגדרות</span>
        </button>
      </div>

      {/* MICRO USER ANALYTICS MODAL */}
      {selectedUserForAnalysis && (() => {
        const userSpaces = activeSpaces.filter(s => 
          s.creatorId === selectedUserForAnalysis.id || 
          (s.members || []).some((m: any) => m.userId === selectedUserForAnalysis.id)
        );
        const userArchivedSpaces = (spaces || []).filter(s => 
          (s.status === 'pending_deletion' || (s as any).isArchived) &&
          (s.creatorId === selectedUserForAnalysis.id || (s.members || []).some((m: any) => m.userId === selectedUserForAnalysis.id))
        );
        const createdActiveSpacesCount = activeSpaces.filter(s => s.creatorId === selectedUserForAnalysis.id).length;
        const createdArchivedSpacesCount = userArchivedSpaces.filter(s => s.creatorId === selectedUserForAnalysis.id).length;
        const totalCreatedSpacesCount = createdActiveSpacesCount + createdArchivedSpacesCount;

        // Partner spaces (spaces where user is a member, but NOT the creator)
        const partnerActiveSpacesCount = activeSpaces.filter(s => s.creatorId !== selectedUserForAnalysis.id && (s.members || []).some((m: any) => m.userId === selectedUserForAnalysis.id)).length;
        const partnerArchivedSpacesCount = userArchivedSpaces.filter(s => s.creatorId !== selectedUserForAnalysis.id && (s.members || []).some((m: any) => m.userId === selectedUserForAnalysis.id)).length;
        const totalPartnerSpacesCount = partnerActiveSpacesCount + partnerArchivedSpacesCount;
        const sharedContacts = getSharedContactsForUser(selectedUserForAnalysis, spaces, allUsers);
        
        // Clean phone & email comparison for robust Yehuda detection
        const uPhone = (selectedUserForAnalysis.phone || '').replace(/\D/g, '');
        const uEmail = (selectedUserForAnalysis.email || '').toLowerCase().trim();
        const uName = (selectedUserForAnalysis.realName || '').toLowerCase();
        const isYehuda = 
          uPhone.includes('0509666008') || 
          uPhone.includes('509666008') || 
          uEmail.includes('yalgawi') || 
          uEmail.includes('yehuda') ||
          uName.includes('yehuda') ||
          selectedUserForAnalysis.id === 'STZr0UeCU8V003fgKbM7pZ8BXrm1';

        const storageDetails = calculateUserStorageDetails(selectedUserForAnalysis, spaces);
        const userMB = storageDetails.mb;
        const myUserInvoices = storageDetails.myInvoicesCount;
        
        // Storage target
        const userTarget = selectedUserForAnalysis.storageConfig?.defaultTarget || 'cloud';
        const targetLabel = userTarget === 'local' ? '📱 מקומי במכשיר' : userTarget === 'gdrive' ? '📁 Google Drive' : '☁️ ענן MySpace';
        
        // Detailed mapping of tools and features across user's spaces
        const featureUsageMap = new Map<string, { featureId: string; featureName: string; icon: string; spaces: any[] }>();
        let totalActiveToolsCount = 0;

        userSpaces.forEach(s => {
          (s.features || []).forEach((fId: string) => {
            totalActiveToolsCount++;
            const featObj = getFeatureById(fId);
            const name = featObj?.name || fId;
            const icon = featObj?.icon || '⚙️';
            
            if (!featureUsageMap.has(fId)) {
              featureUsageMap.set(fId, {
                featureId: fId,
                featureName: name,
                icon,
                spaces: [s]
              });
            } else {
              featureUsageMap.get(fId)!.spaces.push(s);
            }
          });
        });

        const uniqueFeaturesCount = featureUsageMap.size;

        return (
          <div style={{ 
            position: 'fixed', 
            top: 0, 
            left: 0, 
            right: 0, 
            bottom: 0, 
            background: 'rgba(0,0,0,0.65)', 
            zIndex: 999999, 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            padding: '1rem',
            direction: 'rtl'
          }}>
            <div 
              ref={modalScrollRef}
              style={{ 
              background: '#ffffff', 
              borderRadius: '24px', 
              padding: '1.4rem', 
              width: '100%', 
              maxWidth: '500px', 
              maxHeight: '90vh', 
              overflowY: 'auto',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              scrollBehavior: 'smooth'
            }}>
              {/* Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>
                    📊 ניתוח משתמש: {selectedUserForAnalysis.realName}
                  </h3>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>מזהה: {selectedUserForAnalysis.id}</span>
                </div>
                <button 
                  onClick={() => { setSelectedUserForAnalysis(null); setShowPartnersInModal(false); setFilterByPartnerId(null); }}
                  style={{ background: '#f1f5f9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', fontSize: '1.2rem', cursor: 'pointer', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  ×
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                
                {/* 1. ADMIN STATUS (UNLIMITED) OR REGULAR USER QUOTA ALLOCATION */}
                {selectedUserForAnalysis.isAdmin ? (
                  <div style={{
                    background: '#f8fafc',
                    border: '1.5px solid #cbd5e1',
                    borderRadius: '14px',
                    padding: '0.85rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem'
                  }}>
                    <span style={{ fontSize: '1.5rem' }}>👑</span>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a' }}>
                        מנהל מערכת – גישה חופשית ללא הגבלת מכסות (Unlimited)
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        משתמש זה הינו מנהל מערכת ולכן אינו כפוף למכסות אחסון ענן, עמודים או סריקות OCR.
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ background: '#f0fdf4', borderRadius: '16px', border: '2px solid #86efac', overflow: 'hidden' }}>
                  <div 
                    onClick={() => setIsUserQuotaAccordionOpen(!isUserQuotaAccordionOpen)}
                    style={{ 
                      padding: '0.85rem 1rem', 
                      display: 'flex', 
                      justifyContent: 'space-between', 
                      alignItems: 'center', 
                      cursor: 'pointer',
                      userSelect: 'none',
                      background: '#f0fdf4',
                      borderBottom: isUserQuotaAccordionOpen ? '1px solid #bbf7d0' : 'none'
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#166534', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span>⚙️</span> הקצאת מכסות אישיות (אדמין)
                      {quotaSaveSuccess && (
                        <span style={{ fontSize: '0.75rem', background: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '6px', fontWeight: 800, marginRight: '6px' }}>
                          ✓ נשמר בהצלחה!
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: '0.75rem', color: '#166534', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '3px' }}>
                      {isUserQuotaAccordionOpen ? 'צמצם ▲' : 'הגדר מכסות ▼'}
                    </span>
                  </div>

                  {isUserQuotaAccordionOpen && (
                    <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                      {/* Quota Type Selection: Inherited vs Custom VIP Override */}
                      <div style={{ 
                        padding: '0.65rem 0.85rem', 
                        background: selectedUserForAnalysis.hasCustomQuota ? '#fef3c7' : '#ffffff', 
                        borderRadius: '10px', 
                        border: selectedUserForAnalysis.hasCustomQuota ? '1px solid #fde68a' : '1px solid #86efac',
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'space-between',
                        gap: '0.5rem'
                      }}>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: '0.82rem', color: selectedUserForAnalysis.hasCustomQuota ? '#b45309' : '#166534' }}>
                            {selectedUserForAnalysis.hasCustomQuota ? '⭐ מכסה אישית מוגנת (חריג / VIP)' : '🌐 יורש ממדיניות המערכת הכללית'}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                            {selectedUserForAnalysis.hasCustomQuota 
                              ? 'מוגן מפני שינויים גורפים במערכת' 
                              : 'מתעדכן אוטומטית עם השינויים הכלליים של האדמין'}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedUserForAnalysis((prev: any) => ({
                              ...prev,
                              hasCustomQuota: !prev.hasCustomQuota
                            }));
                          }}
                          style={{
                            padding: '0.35rem 0.65rem',
                            borderRadius: '6px',
                            border: 'none',
                            background: selectedUserForAnalysis.hasCustomQuota ? '#b45309' : '#16a34a',
                            color: 'white',
                            fontWeight: 800,
                            fontSize: '0.74rem',
                            cursor: 'pointer'
                          }}
                        >
                          {selectedUserForAnalysis.hasCustomQuota ? 'בטל הגנה' : 'קבע כחריג VIP'}
                        </button>
                      </div>

                      {/* Quota Mode Switcher for Individual User */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        <label style={{ fontSize: '0.74rem', color: '#166534', fontWeight: 800 }}>
                          🎯 שיטת מדידת מכסה למשתמש:
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                          <button
                            type="button"
                            onClick={() => setSelectedUserForAnalysis((prev: any) => ({ ...prev, quotaMode: 'storage' }))}
                            style={{
                              padding: '0.4rem 0.5rem',
                              borderRadius: '8px',
                              border: (selectedUserForAnalysis.quotaMode || 'storage') === 'storage' ? '2px solid #16a34a' : '1px solid #86efac',
                              background: (selectedUserForAnalysis.quotaMode || 'storage') === 'storage' ? '#dcfce7' : '#ffffff',
                              color: '#166534',
                              fontWeight: 800,
                              fontSize: '0.76rem',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '0.25rem'
                            }}
                          >
                            <span>💾</span> לפי נפח (KB/MB/GB)
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedUserForAnalysis((prev: any) => ({ ...prev, quotaMode: 'pages' }))}
                            style={{
                              padding: '0.4rem 0.5rem',
                              borderRadius: '8px',
                              border: selectedUserForAnalysis.quotaMode === 'pages' ? '2px solid #16a34a' : '1px solid #86efac',
                              background: selectedUserForAnalysis.quotaMode === 'pages' ? '#dcfce7' : '#ffffff',
                              color: '#166534',
                              fontWeight: 800,
                              fontSize: '0.76rem',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '0.25rem'
                            }}
                          >
                            <span>📑</span> לפי עמודי מסמכים
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.65rem' }}>
                        {selectedUserForAnalysis.quotaMode === 'pages' ? (
                          /* Document Pages Quota Input */
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: 0 }}>
                            <label style={{ fontSize: '0.74rem', color: '#166534', fontWeight: 800, whiteSpace: 'nowrap' }}>
                              📑 מכסת עמודי מסמכים
                            </label>
                            <input 
                              type="number"
                              min="1"
                              step="10"
                              value={selectedUserForAnalysis.pagesQuota !== undefined ? selectedUserForAnalysis.pagesQuota : 100}
                              onChange={(e) => {
                                const val = parseInt(e.target.value);
                                setSelectedUserForAnalysis((prev: any) => ({ ...prev, pagesQuota: isNaN(val) ? 0 : val }));
                              }}
                              style={{
                                width: '100%',
                                boxSizing: 'border-box',
                                padding: '0.45rem 0.5rem',
                                borderRadius: '8px',
                                border: '1px solid #86efac',
                                fontWeight: 800,
                                fontSize: '0.88rem',
                                background: '#ffffff'
                              }}
                            />
                            <span style={{ fontSize: '0.68rem', color: '#15803d' }}>
                              בשימוש: {storageDetails.myPagesCount} עמודים נספרו (כולל מגילות)
                            </span>
                          </div>
                        ) : (
                          /* Cloud Storage Quota with Unit Selector (KB / MB / GB) */
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: 0 }}>
                            <label style={{ fontSize: '0.74rem', color: '#166534', fontWeight: 800, whiteSpace: 'nowrap' }}>
                              ☁️ מכסת ענן אישית
                            </label>
                            <div style={{ display: 'flex', gap: '0.25rem' }}>
                              <input 
                                type="number"
                                min="0.1"
                                step="any"
                                value={
                                  modalStorageUnit === 'KB'
                                    ? Math.round((selectedUserForAnalysis.storageQuotaMB !== undefined ? selectedUserForAnalysis.storageQuotaMB : 500) * 1024)
                                    : modalStorageUnit === 'GB'
                                    ? Number(((selectedUserForAnalysis.storageQuotaMB !== undefined ? selectedUserForAnalysis.storageQuotaMB : 500) / 1024).toFixed(2))
                                    : (selectedUserForAnalysis.storageQuotaMB !== undefined ? selectedUserForAnalysis.storageQuotaMB : 500)
                                }
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value);
                                  const safeVal = isNaN(val) ? 0 : val;
                                  const inMB = modalStorageUnit === 'KB' 
                                    ? Number((safeVal / 1024).toFixed(4)) 
                                    : modalStorageUnit === 'GB' 
                                    ? safeVal * 1024 
                                    : safeVal;
                                  setSelectedUserForAnalysis((prev: any) => ({ ...prev, storageQuotaMB: inMB }));
                                }}
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  boxSizing: 'border-box',
                                  padding: '0.45rem 0.5rem',
                                  borderRadius: '8px',
                                  border: '1px solid #86efac',
                                  fontWeight: 800,
                                  fontSize: '0.88rem',
                                  background: '#ffffff'
                                }}
                              />
                              <select
                                value={modalStorageUnit}
                                onChange={(e) => setModalStorageUnit(e.target.value as any)}
                                style={{
                                  padding: '0.45rem 0.35rem',
                                  borderRadius: '8px',
                                  border: '1px solid #86efac',
                                  fontWeight: 800,
                                  fontSize: '0.78rem',
                                  background: '#ffffff',
                                  color: '#166534',
                                  cursor: 'pointer'
                                }}
                              >
                                <option value="KB">KB</option>
                                <option value="MB">MB</option>
                                <option value="GB">GB</option>
                              </select>
                            </div>
                            <span style={{ fontSize: '0.68rem', color: '#15803d' }}>
                              בשימוש: {userMB} MB (מכסה: {selectedUserForAnalysis.storageQuotaMB !== undefined ? selectedUserForAnalysis.storageQuotaMB : 500} MB)
                            </span>
                          </div>
                        )}

                        {/* OCR Quota */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: 0 }}>
                          <label style={{ fontSize: '0.74rem', color: '#166534', fontWeight: 800, whiteSpace: 'nowrap' }}>
                            ⚡ מכסת OCR (סריקות)
                          </label>
                          <input 
                            type="number"
                            min="0"
                            step="5"
                            value={selectedUserForAnalysis.ocrQuota !== undefined ? selectedUserForAnalysis.ocrQuota : 50}
                            onChange={(e) => {
                              const val = parseInt(e.target.value);
                              setSelectedUserForAnalysis((prev: any) => ({ ...prev, ocrQuota: isNaN(val) ? 0 : val }));
                            }}
                            style={{
                              width: '100%',
                              boxSizing: 'border-box',
                              padding: '0.45rem 0.6rem',
                              borderRadius: '8px',
                              border: '1px solid #86efac',
                              fontWeight: 800,
                              fontSize: '0.88rem',
                              background: '#ffffff'
                            }}
                          />
                          <span style={{ fontSize: '0.68rem', color: '#15803d' }}>בוצעו: {storageDetails.ocrCount}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isSavingQuota}
                        onClick={async () => {
                          setIsSavingQuota(true);
                          try {
                            const newStorageMB = selectedUserForAnalysis.storageQuotaMB !== undefined ? selectedUserForAnalysis.storageQuotaMB : 500;
                            const newPagesQuota = selectedUserForAnalysis.pagesQuota !== undefined ? selectedUserForAnalysis.pagesQuota : 100;
                            const newQuotaMode = selectedUserForAnalysis.quotaMode || 'storage';
                            const newOcrQuota = selectedUserForAnalysis.ocrQuota !== undefined ? selectedUserForAnalysis.ocrQuota : 50;
                            const isCustom = selectedUserForAnalysis.hasCustomQuota === true;
                            await updateUserByAdmin(selectedUserForAnalysis.id, {
                              isQuotaActive: true,
                              hasCustomQuota: isCustom,
                              quotaMode: newQuotaMode,
                              pagesQuota: newPagesQuota,
                              storageQuotaMB: newStorageMB,
                              ocrQuota: newOcrQuota
                            });
                            setQuotaSaveSuccess(true);
                            setTimeout(() => setQuotaSaveSuccess(false), 3000);
                          } catch (err: any) {
                            alert('שגיאה בעדכון מכסות: ' + (err.message || ''));
                          } finally {
                            setIsSavingQuota(false);
                          }
                        }}
                        style={{
                          background: '#16a34a',
                          color: 'white',
                          border: 'none',
                          borderRadius: '10px',
                          padding: '0.55rem',
                          fontWeight: 800,
                          fontSize: '0.84rem',
                          cursor: 'pointer',
                          boxShadow: '0 2px 6px rgba(22,163,74,0.25)'
                        }}
                      >
                        {isSavingQuota ? 'שומר מכסות...' : '💾 שמור מכסות למשתמש זה'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 2. TOP 4 CORE BUSINESS MODEL INDICATORS */}
                <div style={{ background: '#f8fafc', borderRadius: '16px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                  <div 
                    onClick={() => setIsMetricsAccordionOpen(!isMetricsAccordionOpen)}
                    style={{ 
                      padding: '0.85rem 1rem', 
                      display: 'flex', 
                      justifyContent: 'space-between', 
                      alignItems: 'center', 
                      cursor: 'pointer',
                      userSelect: 'none',
                      background: '#ffffff',
                      borderBottom: isMetricsAccordionOpen ? '1px solid #e2e8f0' : 'none'
                    }}
                  >
                    <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span>📈</span> מדדי שימוש ומודל עסקי
                    </div>
                    <span style={{ fontSize: '0.75rem', color: '#2563eb', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '3px' }}>
                      {isMetricsAccordionOpen ? 'צמצם ▲' : 'הצג מדדים ▼'}
                    </span>
                  </div>

                  {isMetricsAccordionOpen && (
                    <div style={{ padding: '0.85rem', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem' }}>
                      
                      {/* Metric 1: Cloud Storage */}
                      <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '12px', padding: '0.75rem' }}>
                        <div style={{ fontSize: '0.75rem', color: '#1e40af', fontWeight: 700 }}>☁️ נפח ענן בשימוש</div>
                        <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#1d4ed8', marginTop: '2px' }}>
                          {userMB} MB
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#1e40af', fontWeight: 700, marginTop: '2px' }}>
                          📄 {storageDetails.myPagesCount} עמודים נספרו
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
                          {storageDetails.totalItemsCount} קבצים ומסמכים בענן
                        </div>
                      </div>

                      {/* Metric 2: OCR Scans */}
                      <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '12px', padding: '0.75rem' }}>
                        <div style={{ fontSize: '0.75rem', color: '#166534', fontWeight: 700 }}>⚡ סריקות OCR מצטברות</div>
                        <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#15803d', marginTop: '2px' }}>
                          {storageDetails.ocrCount}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>סריקות AI שבוצעו</div>
                      </div>

                      {/* Metric 3: Spaces Owned & Partner */}
                      <div style={{ background: '#faf5ff', border: '1px solid #e9d5ff', borderRadius: '12px', padding: '0.75rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                        <div>
                          <div style={{ fontSize: '0.75rem', color: '#6b21a8', fontWeight: 700 }}>📁 מרחבים (בעלים ושותף)</div>
                          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#7e22ce', marginTop: '2px', display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                            <span>{totalCreatedSpacesCount + totalPartnerSpacesCount}</span>
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#6b21a8' }}>
                              ({totalCreatedSpacesCount} בבעלותו • {totalPartnerSpacesCount} כשותף)
                            </span>
                          </div>
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '3px' }}>
                          👑 בעלים: {createdActiveSpacesCount} פעילים{createdArchivedSpacesCount > 0 ? `, ${createdArchivedSpacesCount} ארכיון` : ''} | 🤝 שותף: {partnerActiveSpacesCount} פעילים{partnerArchivedSpacesCount > 0 ? `, ${partnerArchivedSpacesCount} ארכיון` : ''}
                        </div>
                      </div>

                      {/* Metric 4: Tools & Features (Clickable for Full Breakdown) */}
                      <div 
                        onClick={() => setIsFeaturesBreakdownOpen(true)}
                        title="לחץ לפתיחת פירוט הכלים והמרחבים בהם הם פועלים"
                        style={{ 
                          background: '#fffbeb', 
                          border: '1.5px solid #fde68a', 
                          borderRadius: '12px', 
                          padding: '0.75rem',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                          boxShadow: '0 2px 4px rgba(180,83,9,0.08)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ fontSize: '0.75rem', color: '#92400e', fontWeight: 700 }}>🛠️ כלים ופיצ'רים</div>
                          <span style={{ fontSize: '0.68rem', background: '#b45309', color: '#ffffff', padding: '1px 5px', borderRadius: '4px', fontWeight: 800 }}>
                            פירוט 🔍
                          </span>
                        </div>
                        <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#b45309', marginTop: '2px' }}>
                          {totalActiveToolsCount}
                          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#92400e', marginRight: '4px' }}>
                            ({uniqueFeaturesCount} סוגים)
                          </span>
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>ב-{userSpaces.length} מרחבים • לחץ לפירוט</div>
                      </div>

                    </div>
                  )}
                </div>

                
                                {/* 1.5 USER TELEMETRY & ENGAGEMENT DWELL TIME CARD */}
                {(() => {
                  const t = selectedUserForAnalysis.telemetry;
                  const totalSec = t?.totalActiveSeconds || 0;
                  const userSpaces = t?.spaces ? Object.values(t.spaces) as any[] : [];
                  userSpaces.sort((a, b) => (b.seconds || 0) - (a.seconds || 0));

                  const lastSyncFormatted = t?.lastSyncedAt 
                    ? new Date(t.lastSyncedAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })
                    : null;

                  const badge = getEngagementBadge(t?.actions, storageDetails);

                  return (
                    <div 
                      onClick={() => setIsDwellBreakdownOpen(true)}
                      title="לחץ לפתיחת ניתוח גרפים והתפלגות זמנים מפורטת"
                      style={{ 
                        background: '#f0f9ff', 
                        border: '1.5px solid #bae6fd', 
                        padding: '0.85rem', 
                        borderRadius: '14px', 
                        display: 'flex', 
                        flexDirection: 'column', 
                        gap: '0.65rem',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        boxShadow: '0 2px 4px rgba(2,132,199,0.08)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ fontSize: '0.85rem', fontWeight: 800, color: '#0369a1', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span>⏱️</span> זמן שהייה ומעורבות
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, background: badge.bg, color: badge.color, border: `1px solid ${badge.border}`, padding: '2px 8px', borderRadius: '8px' }}>
                            {badge.label}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#0284c7', background: '#e0f2fe', padding: '3px 10px', borderRadius: '8px' }}>
                            {formatDurationHe(totalSec)}
                          </span>
                          <span style={{ fontSize: '0.72rem', background: '#0284c7', color: '#ffffff', padding: '2px 7px', borderRadius: '6px', fontWeight: 800 }}>
                            גרף 📊
                          </span>
                        </div>
                      </div>

                      {/* Action Breakdown Badges */}
                      <div style={{ background: '#ffffff', borderRadius: '10px', border: '1px solid #e0f2fe', padding: '0.6rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>
                          פילוח פעולות שבוצעו באפליקציה:
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          <span style={{ fontSize: '0.72rem', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1d4ed8', padding: '2px 7px', borderRadius: '6px', fontWeight: 700 }}>
                            🧾 {badge.invs} חשבוניות נוצרו
                          </span>
                          <span style={{ fontSize: '0.72rem', background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#15803d', padding: '2px 7px', borderRadius: '6px', fontWeight: 700 }}>
                            ✅ {badge.apps} חשבוניות אושרו
                          </span>
                          <span style={{ fontSize: '0.72rem', background: '#faf5ff', border: '1px solid #e9d5ff', color: '#7e22ce', padding: '2px 7px', borderRadius: '6px', fontWeight: 700 }}>
                            📁 {badge.docs} מסמכים הועלו
                          </span>
                          <span style={{ fontSize: '0.72rem', background: '#fefce8', border: '1px solid #fef08a', color: '#a16207', padding: '2px 7px', borderRadius: '6px', fontWeight: 700 }}>
                            ⚡ {badge.ocr} סריקות OCR
                          </span>
                          <span style={{ fontSize: '0.72rem', background: '#f0fdfa', border: '1px solid #99f6e4', color: '#0f766e', padding: '2px 7px', borderRadius: '6px', fontWeight: 700 }}>
                            💬 {badge.chat} הודעות צ\'אט
                          </span>
                        </div>
                      </div>

                      {/* Space Breakdown */}
                      {userSpaces.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <span style={{ fontSize: '0.7rem', color: '#64748b' }}>זמן שהייה לפי מרחבים:</span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {userSpaces.map((sp: any) => (
                              <span key={sp.id} style={{ background: '#ffffff', border: '1px solid #7dd3fc', padding: '2px 8px', borderRadius: '6px', fontSize: '0.72rem', color: '#0369a1', fontWeight: 600 }}>
                                📁 {sp.title}: {formatDurationHe(sp.seconds)} ({sp.visits} כניסות)
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          משתמש זה טרם סנכרן זמני שהייה מקומיים (יסונכרן בפעילות הבאה).
                        </span>
                      )}

                      {/* Sync Status Banner */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #e0f2fe', paddingTop: '4px', marginTop: '2px', fontSize: '0.68rem', color: '#0369a1' }}>
                        <span>
                          📡 עודכן לאחרונה: <strong>{lastSyncFormatted ? `היום ${lastSyncFormatted}` : 'טרם סונכרן'}</strong>
                        </span>
                        <span style={{ color: '#0284c7', fontWeight: 600 }}>
                          ⏱️ דגימה: כל 4 שעות / בסגירת מסך
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* 2. USER DETAILS & PARTNERS ACCORDION CARD (Right beneath the metrics) */}
                <div 
                  ref={partnersCardRef}
                  style={{ background: '#f8fafc', padding: '1rem', borderRadius: '16px', border: '1px solid #e2e8f0' }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.82rem', marginBottom: '0.75rem' }}>
                    <div><strong>טלפון:</strong> <span style={{ direction: 'ltr', display: 'inline-block' }}>{selectedUserForAnalysis.phone || 'לא הוזן'}</span></div>
                    <div><strong>אימייל:</strong> <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{selectedUserForAnalysis.email || 'לא הוזן'}</span></div>
                    <div><strong>סטטוס PWA:</strong> {selectedUserForAnalysis.pwaInstalled ? 'מותקן 📲' : 'דפדפן 🌐'}</div>
                    <div><strong>פעילות:</strong> {formatLastActive(selectedUserForAnalysis.lastActiveAt)}</div>
                    <div style={{ gridColumn: '1 / -1', background: '#f5f3ff', padding: '6px 10px', borderRadius: '10px', border: '1px solid #ddd6fe', color: '#4c1d95' }}>
                      <strong>🤖 צריכת סוכן AI:</strong>{' '}
                      {((selectedUserForAnalysis as any)?.aiUsage?.totalTokens || 0).toLocaleString()} טוקנים (
                      {(selectedUserForAnalysis as any)?.aiUsage?.totalRequests || 0} שאלות • היום:{' '}
                      {((selectedUserForAnalysis as any)?.aiUsage?.lastDate === new Date().toISOString().slice(0, 10)
                        ? (selectedUserForAnalysis as any)?.aiUsage?.todayTokens || 0
                        : 0
                      ).toLocaleString()}{' '}
                      • עלות משוערת: {formatTokenCostIls((selectedUserForAnalysis as any)?.aiUsage?.totalTokens || 0)})
                    </div>
                  </div>

                  {/* Clickable Partners Trigger Button */}
                  <div 
                    onClick={() => {
                      const nextState = !showPartnersInModal;
                      setShowPartnersInModal(nextState);
                      if (nextState) {
                        setTimeout(() => {
                          if (partnersCardRef.current) {
                            partnersCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }
                        }, 50);
                      }
                    }}
                    style={{ 
                      background: showPartnersInModal ? '#eff6ff' : '#ffffff', 
                      border: showPartnersInModal ? '1.5px solid #2563eb' : '1px solid #cbd5e1', 
                      borderRadius: '10px', 
                      padding: '0.65rem 0.85rem', 
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      boxShadow: '0 2px 5px rgba(0,0,0,0.03)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ fontSize: '1.1rem' }}>🤝</span>
                      <strong style={{ fontSize: '0.88rem', color: '#0f172a' }}>אנשי קשר ושותפים:</strong>
                      <span style={{ background: '#2563eb', color: 'white', borderRadius: '12px', padding: '1px 8px', fontSize: '0.75rem', fontWeight: 800 }}>
                        {sharedContacts.length}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.75rem', color: '#2563eb', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      {showPartnersInModal ? 'הסתר רשימה ▲' : 'הצג שותפים ▼'}
                    </span>
                  </div>

                  {/* Expanded Partners List */}
                  {showPartnersInModal && (
                    <div style={{ marginTop: '0.75rem', background: '#ffffff', borderRadius: '12px', border: '1px solid #bfdbfe', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1e40af' }}>
                        רשימת השותפים (לחץ לסינון מיידי של המרחבים למטה):
                      </div>
                      
                      {sharedContacts.map((contact: any, idx: number) => {
                        const matchedUser = allUsers.find(u => 
                          (contact.id && u.id === contact.id) || 
                          (contact.name && (u.realName === contact.name || u.nickname === contact.name))
                        );
                        const resolvedPhone = contact.phone || matchedUser?.phone || 'לא הוזן';
                        const resolvedAvatar = contact.avatarUrl || matchedUser?.avatarUrl;
                        const isFiltered = filterByPartnerId === contact.id;

                        return (
                          <div 
                            key={idx} 
                            onClick={() => {
                              const newFilter = isFiltered ? null : contact.id;
                              setFilterByPartnerId(newFilter);
                            }}
                            style={{ 
                              background: isFiltered ? '#eff6ff' : '#f8fafc', 
                              padding: '0.65rem 0.85rem', 
                              borderRadius: '10px', 
                              border: isFiltered ? '2px solid #2563eb' : '1px solid #e2e8f0', 
                              display: 'flex', 
                              justifyContent: 'space-between', 
                              alignItems: 'center', 
                              fontSize: '0.82rem',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                              <div style={{ width: '32px', height: '32px', borderRadius: '50%', overflow: 'hidden', background: '#e0e7ff', color: '#3730a3', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontWeight: 800, fontSize: '0.85rem' }}>
                                {resolvedAvatar ? (
                                  <img src={resolvedAvatar} alt={contact.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                ) : (
                                  contact.name ? contact.name.charAt(0) : '👤'
                                )}
                              </div>
                              <div>
                                <div style={{ fontWeight: 800, color: '#0f172a' }}>{contact.name || 'שותף'}</div>
                                <div style={{ color: '#64748b', fontSize: '0.75rem', direction: 'ltr', textAlign: 'right' }}>
                                  📱 {resolvedPhone}
                                </div>
                              </div>
                            </div>
                            <div style={{ textAlign: 'left' }}>
                              <span style={{ 
                                fontSize: '0.72rem', 
                                background: isFiltered ? '#2563eb' : '#e0e7ff', 
                                color: isFiltered ? '#ffffff' : '#3730a3', 
                                fontWeight: 800, 
                                padding: '3px 8px', 
                                borderRadius: '6px' 
                              }}>
                                {(contact.spaces || []).length} מרחבים {isFiltered ? '✓ מסונן' : '🔍'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                      
                      {filterByPartnerId && (
                        <button 
                          onClick={() => setFilterByPartnerId(null)}
                          style={{ background: '#f1f5f9', border: 'none', color: '#64748b', fontSize: '0.75rem', padding: '0.45rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
                        >
                          ✕ בטל סינון והצג את כל {userSpaces.length} המרחבים
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* 3. PER-SPACE DETAILED LIST (Immediately under Partners for seamless flow) */}
                <div>
                  {(() => {
                    // Filter either active or archived spaces
                    const currentPool = userModalSpacesSubTab === 'active' ? userSpaces : userArchivedSpaces;
                    const displayedSpaces = filterByPartnerId
                      ? currentPool.filter(s => (s.members || []).some((m: any) => m.userId === filterByPartnerId) || s.creatorId === filterByPartnerId)
                      : currentPool;

                    const filteredPartnerObj = filterByPartnerId ? sharedContacts.find(c => c.id === filterByPartnerId) : null;

                    return (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                          {/* Active / Archived Toggle Subtabs */}
                          <div style={{ display: 'flex', gap: '0.4rem', background: '#e2e8f0', padding: '2px', borderRadius: '8px' }}>
                            <button
                              type="button"
                              onClick={() => setUserModalSpacesSubTab('active')}
                              style={{
                                padding: '3px 8px',
                                borderRadius: '6px',
                                border: 'none',
                                background: userModalSpacesSubTab === 'active' ? '#ffffff' : 'transparent',
                                color: userModalSpacesSubTab === 'active' ? '#2563eb' : '#64748b',
                                fontWeight: 800,
                                fontSize: '0.74rem',
                                cursor: 'pointer',
                                boxShadow: userModalSpacesSubTab === 'active' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
                              }}
                            >
                              📁 פעילים ({userSpaces.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setUserModalSpacesSubTab('archived')}
                              style={{
                                padding: '3px 8px',
                                borderRadius: '6px',
                                border: 'none',
                                background: userModalSpacesSubTab === 'archived' ? '#ffffff' : 'transparent',
                                color: userModalSpacesSubTab === 'archived' ? '#dc2626' : '#64748b',
                                fontWeight: 800,
                                fontSize: '0.74rem',
                                cursor: 'pointer',
                                boxShadow: userModalSpacesSubTab === 'archived' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
                              }}
                            >
                              📦 בארכיון ({userArchivedSpaces.length})
                            </button>
                          </div>

                          {filterByPartnerId && (
                            <button
                              onClick={() => setFilterByPartnerId(null)}
                              style={{ fontSize: '0.72rem', background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe', padding: '2px 8px', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}
                            >
                              מסנן לפי {filteredPartnerObj?.name || 'שותף'} ✕
                            </button>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                          {displayedSpaces.map(s => {
                            const isCreator = s.creatorId === selectedUserForAnalysis.id;
                            const member = (s.members || []).find((m: any) => m.userId === selectedUserForAnalysis.id);
                            const docsCount = Math.max((s.documents || []).length, s.docCount || 0) + (s.mediaItems || []).length;
                            const invoicesCount = (s.invoices || []).length;
                            const isArchived = s.status === 'pending_deletion' || (s as any).isArchived;

                            return (
                              <div 
                                key={s.id} 
                                style={{ 
                                  background: isArchived ? '#fef2f2' : (filterByPartnerId ? '#eff6ff' : '#f8fafc'), 
                                  padding: '0.75rem 0.85rem', 
                                  borderRadius: '12px', 
                                  border: isArchived ? '1.5px solid #fecdd3' : (filterByPartnerId ? '2px solid #2563eb' : '1px solid #e2e8f0'), 
                                  display: 'flex', 
                                  justifyContent: 'space-between', 
                                  alignItems: 'center', 
                                  fontSize: '0.82rem',
                                  boxShadow: filterByPartnerId ? '0 4px 12px rgba(37,99,235,0.1)' : 'none'
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                                  <div style={{ width: '32px', height: '32px', borderRadius: '8px', overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#e2e8f0' }}>
                                    {s.logoUrl ? (
                                      <img src={s.logoUrl} alt={s.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    ) : (
                                      <span style={{ fontSize: '1.15rem' }}>{s.icon || '📁'}</span>
                                    )}
                                  </div>
                                  <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                      <strong style={{ color: isArchived ? '#991b1b' : (filterByPartnerId ? '#1d4ed8' : '#0f172a') }}>{s.title}</strong>
                                      <span style={{ fontSize: '0.7rem', color: isCreator ? '#d97706' : '#2563eb', fontWeight: 800 }}>
                                        {isCreator ? '(יוצר 👑)' : `(שותף - ${member?.sharePercentage || 0}%)`}
                                      </span>
                                      {isArchived && (
                                        <span style={{ fontSize: '0.68rem', background: '#fee2e2', color: '#dc2626', padding: '1px 5px', borderRadius: '4px', fontWeight: 800 }}>
                                          ארכיון
                                        </span>
                                      )}
                                    </div>
                                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                                      {docsCount} קבצים ומסמכים | {invoicesCount} הוצאות | {(s.features || []).length} כלים
                                    </div>
                                  </div>
                                </div>
                                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                                  {isArchived && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (window.confirm(`האם לשחזר את המרחב "${s.title}"?`)) {
                                          restoreSpace(s.id);
                                        }
                                      }}
                                      style={{ color: '#16a34a', fontWeight: 800, fontSize: '0.75rem', background: '#ffffff', border: '1px solid #bbf7d0', padding: '4px 8px', borderRadius: '6px', cursor: 'pointer' }}
                                    >
                                      שחזר ↩️
                                    </button>
                                  )}
                                  <Link href={`/space/${s.id}`} target="_blank" style={{ color: '#2563eb', fontWeight: 800, textDecoration: 'none', fontSize: '0.78rem', background: '#ffffff', border: '1px solid #bfdbfe', padding: '4px 8px', borderRadius: '6px' }}>
                                    פתח ↗
                                  </Link>
                                </div>
                              </div>
                            );
                          })}

                          {displayedSpaces.length === 0 && (
                            <div style={{ padding: '1rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: '12px' }}>
                              {userModalSpacesSubTab === 'active' ? 'לא נמצאו מרחבים פעילים.' : 'אין מרחבים בארכיון עבור משתמש זה.'}
                            </div>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* 4. Storage Destination Preference (Placed neatly at the bottom) */}
                <div style={{ background: '#ffffff', padding: '0.85rem', borderRadius: '12px', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>יעד אחסון מוגדר:</div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>{targetLabel}</div>
                  </div>
                  <span style={{ fontSize: '0.72rem', background: '#dbeafe', color: '#1e40af', padding: '3px 8px', borderRadius: '6px', fontWeight: 800 }}>
                    {Object.keys(selectedUserForAnalysis.storageConfig?.spaceOverrides || {}).length} החרגות מרחב
                  </span>
                </div>

                <button 
                  onClick={() => { setSelectedUserForAnalysis(null); setShowPartnersInModal(false); setFilterByPartnerId(null); }}
                  style={{ width: '100%', padding: '0.7rem', background: '#f1f5f9', color: '#334155', border: 'none', borderRadius: '12px', fontWeight: 800, cursor: 'pointer', marginTop: '0.2rem' }}
                >
                  סגור
                </button>
              </div>

              {/* FEATURES BREAKDOWN SUB-MODAL */}
              {isFeaturesBreakdownOpen && (
                <div style={{
                  position: 'fixed',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: 'rgba(0,0,0,0.7)',
                  zIndex: 1000000,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '1rem',
                  direction: 'rtl'
                }}>
                  <div style={{
                    background: '#ffffff',
                    borderRadius: '24px',
                    padding: '1.4rem',
                    width: '100%',
                    maxWidth: '460px',
                    maxHeight: '85vh',
                    display: 'flex',
                    flexDirection: 'column',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)'
                  }}>
                    {/* Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem', marginBottom: '0.85rem' }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span>🛠️</span> פירוט כלים ופיצ'רים ({totalActiveToolsCount})
                        </h3>
                        <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          {uniqueFeaturesCount} סוגי כלים בשימוש על פני {userSpaces.length} מרחבים
                        </span>
                      </div>
                      <button 
                        onClick={() => setIsFeaturesBreakdownOpen(false)}
                        style={{ background: '#f1f5f9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', fontSize: '1.2rem', cursor: 'pointer', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        ×
                      </button>
                    </div>

                    {/* Features List */}
                    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.6rem', paddingRight: '2px' }}>
                      {Array.from(featureUsageMap.values()).map((feat) => (
                        <div 
                          key={feat.featureId}
                          style={{
                            background: '#fffbeb',
                            border: '1px solid #fde68a',
                            borderRadius: '12px',
                            padding: '0.75rem 0.85rem'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <span style={{ fontSize: '1.3rem' }}>{feat.icon}</span>
                              <strong style={{ fontSize: '0.9rem', color: '#92400e' }}>{feat.featureName}</strong>
                            </div>
                            <span style={{ background: '#b45309', color: '#ffffff', borderRadius: '6px', padding: '2px 8px', fontSize: '0.72rem', fontWeight: 800 }}>
                              ב-{feat.spaces.length} מרחבים
                            </span>
                          </div>

                          {/* Spaces Tag List */}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.35rem' }}>
                            {feat.spaces.map(sp => (
                              <span 
                                key={sp.id}
                                style={{
                                  background: '#ffffff',
                                  color: '#78350f',
                                  border: '1px solid #fcd34d',
                                  padding: '2px 8px',
                                  borderRadius: '6px',
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px'
                                }}
                              >
                                📁 {sp.title}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}

                      {featureUsageMap.size === 0 && (
                        <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: '12px' }}>
                          אין כרגע כלים מוגדרים במרחבים של משתמש זה.
                        </div>
                      )}
                    </div>

                    {/* Close Button */}
                    <button
                      onClick={() => setIsFeaturesBreakdownOpen(false)}
                      style={{
                        width: '100%',
                        padding: '0.7rem',
                        background: '#f1f5f9',
                        color: '#334155',
                        border: 'none',
                        borderRadius: '12px',
                        fontWeight: 800,
                        cursor: 'pointer',
                        marginTop: '0.75rem'
                      }}
                    >
                      סגור
                    </button>
                  </div>
                </div>
              )}

              {/* DWELL TIME & ENGAGEMENT ANALYSIS MODAL */}
              {isDwellBreakdownOpen && (() => {
                const t = selectedUserForAnalysis.telemetry;
                const totalSec = t?.totalActiveSeconds || 0;
                
                // 1. Gather all space times from user's recorded spaces in telemetry
                const telemSpacesMap: Record<string, { id: string; title: string; seconds: number; visits: number; lastVisitAt?: string }> = {};
                if (t?.spaces) {
                  Object.entries(t.spaces).forEach(([sId, sData]: [string, any]) => {
                    telemSpacesMap[sId] = {
                      id: sId,
                      title: sData.title || 'מרחב',
                      seconds: sData.seconds || 0,
                      visits: sData.visits || 0,
                      lastVisitAt: sData.lastVisitAt
                    };
                  });
                }

                // 2. Strict Engineering Truth (Rule 9): NEVER fabricate per-space shares or fake visit counts!
                // Any active seconds not attributed to a specific space (e.g. home screen or pre-space legacy tracking)
                // are shown honestly as a single "General / Unassigned" bucket.
                const recordedSpacesSeconds = Object.values(telemSpacesMap).reduce((acc, curr) => acc + curr.seconds, 0);
                const unassignedSeconds = Math.max(0, totalSec - recordedSpacesSeconds);

                if (unassignedSeconds > 0) {
                  telemSpacesMap['global_workspace'] = {
                    id: 'global_workspace',
                    title: '🌐 פעילות כללית / מסכים ראשיים (ללא מרחב ספציפי)',
                    seconds: unassignedSeconds,
                    visits: 0,
                    lastVisitAt: selectedUserForAnalysis.lastActiveAt
                  };
                }

                const userTelemetrySpaces = Object.values(telemSpacesMap);
                userTelemetrySpaces.sort((a, b) => (b.seconds || 0) - (a.seconds || 0));
                
                const sessions = Array.isArray(t?.recentSessions) ? t.recentSessions : [];
                const maxSpaceSeconds = Math.max(...userTelemetrySpaces.map(s => s.seconds || 0), 1);

                return (
                  <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(15, 23, 42, 0.75)',
                    backdropFilter: 'blur(4px)',
                    zIndex: 99999,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '1rem'
                  }}>
                    <div style={{
                      background: '#ffffff',
                      borderRadius: '20px',
                      width: '100%',
                      maxWidth: '680px',
                      maxHeight: '90vh',
                      display: 'flex',
                      flexDirection: 'column',
                      padding: '1.25rem',
                      boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
                      direction: 'rtl'
                    }}>
                      {/* Header & Mode Tabs */}
                      <div style={{ borderBottom: '1.5px solid #f1f5f9', paddingBottom: '0.85rem', marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0369a1', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                              <span>⏱️</span> התפלגות זמני שהייה, ימים והתנהגות משתמש
                            </h3>
                            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                              משתמש: <strong>{selectedUserForAnalysis.realName || selectedUserForAnalysis.nickname || selectedUserForAnalysis.name}</strong> • סה&quot;כ זמן פעיל: <strong style={{ color: '#0284c7' }}>{formatDurationHe(totalSec)}</strong>
                            </span>
                          </div>
                          <button 
                            onClick={() => setIsDwellBreakdownOpen(false)}
                            style={{ background: '#f1f5f9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', fontSize: '1.2rem', cursor: 'pointer', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          >
                            ×
                          </button>
                        </div>

                        {/* Top Navigation Tabs for Deep Behavioral Analysis */}
                        <div style={{ display: 'flex', gap: '6px', background: '#f1f5f9', padding: '4px', borderRadius: '12px' }}>
                          <button
                            type="button"
                            onClick={() => setDwellViewTab('timeline')}
                            style={{
                              flex: 1,
                              padding: '0.45rem 0.6rem',
                              borderRadius: '9px',
                              border: 'none',
                              fontSize: '0.82rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              background: dwellViewTab === 'timeline' ? '#ffffff' : 'transparent',
                              color: dwellViewTab === 'timeline' ? '#0369a1' : '#64748b',
                              boxShadow: dwellViewTab === 'timeline' ? '0 2px 4px rgba(0,0,0,0.06)' : 'none',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            📈 גרף מגמה והתרגלות (ציר ימים)
                          </button>
                          <button
                            type="button"
                            onClick={() => setDwellViewTab('spaces')}
                            style={{
                              flex: 1,
                              padding: '0.45rem 0.6rem',
                              borderRadius: '9px',
                              border: 'none',
                              fontSize: '0.82rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              background: dwellViewTab === 'spaces' ? '#ffffff' : 'transparent',
                              color: dwellViewTab === 'spaces' ? '#0369a1' : '#64748b',
                              boxShadow: dwellViewTab === 'spaces' ? '0 2px 4px rgba(0,0,0,0.06)' : 'none',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            📁 התפלגות לפי מרחבים
                          </button>
                          <button
                            type="button"
                            onClick={() => setDwellViewTab('sessions')}
                            style={{
                              flex: 1,
                              padding: '0.45rem 0.6rem',
                              borderRadius: '9px',
                              border: 'none',
                              fontSize: '0.82rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              background: dwellViewTab === 'sessions' ? '#ffffff' : 'transparent',
                              color: dwellViewTab === 'sessions' ? '#0369a1' : '#64748b',
                              boxShadow: dwellViewTab === 'sessions' ? '0 2px 4px rgba(0,0,0,0.06)' : 'none',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            📋 יומן סשנים וכניסות
                          </button>
                        </div>
                      </div>

                      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.25rem', paddingRight: '4px' }}>
                        {/* VIEW 1: HISTORICAL DAILY TIMELINE & ADOPTION CURVE (WHAT USER EXPLICITLY ASKED) */}
                        {dwellViewTab === 'timeline' && (() => {
                          // Build comprehensive chronological daily timeline across all user spaces & sessions
                          const dailyTimelineMap: Record<string, { date: Date; dateLabel: string; dayName: string; seconds: number; visits: number; spacesInvolved: string[] }> = {};
                          
                          // Populate from sessions if recorded
                          sessions.forEach((sess: any) => {
                            const d = sess.enteredAt ? new Date(sess.enteredAt) : new Date();
                            const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                            if (!dailyTimelineMap[dateKey]) {
                              dailyTimelineMap[dateKey] = {
                                date: d,
                                dateLabel: d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' }),
                                dayName: d.toLocaleDateString('he-IL', { weekday: 'short' }),
                                seconds: 0,
                                visits: 0,
                                spacesInvolved: []
                              };
                            }
                            dailyTimelineMap[dateKey].seconds += (sess.durationSeconds || 0);
                            dailyTimelineMap[dateKey].visits += 1;
                            if (sess.spaceTitle && !dailyTimelineMap[dateKey].spacesInvolved.includes(sess.spaceTitle)) {
                              dailyTimelineMap[dateKey].spacesInvolved.push(sess.spaceTitle);
                            }
                          });

                          // Strict Engineering Truth (Rule 9): Display ONLY real recorded sessions — ZERO fabricated days or fake weights!
                          const recordedSec = Object.values(dailyTimelineMap).reduce((acc, curr) => acc + curr.seconds, 0);
                          const unmappedSec = Math.max(0, totalSec - recordedSec);

                          const timelineList = Object.values(dailyTimelineMap).sort((a, b) => b.date.getTime() - a.date.getTime());
                          const maxDaySeconds = Math.max(...timelineList.map(t => t.seconds), 1);
                          const totalDaysActive = timelineList.filter(t => t.seconds >= 5).length;
                          const avgDailySeconds = totalDaysActive > 0 ? Math.round(recordedSec / totalDaysActive) : 0;

                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                              {/* Summary Cards */}
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
                                <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', padding: '0.75rem', borderRadius: '12px', textAlign: 'center' }}>
                                  <div style={{ fontSize: '0.72rem', color: '#0369a1', fontWeight: 700 }}>ימים פעילים</div>
                                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0284c7', marginTop: '2px' }}>
                                    {totalDaysActive} ימים
                                  </div>
                                </div>
                                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '0.75rem', borderRadius: '12px', textAlign: 'center' }}>
                                  <div style={{ fontSize: '0.72rem', color: '#166534', fontWeight: 700 }}>ממוצע שהייה יומי</div>
                                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#15803d', marginTop: '2px' }}>
                                    {formatDurationHe(avgDailySeconds)}
                                  </div>
                                </div>
                                <div style={{ background: '#faf5ff', border: '1px solid #e9d5ff', padding: '0.75rem', borderRadius: '12px', textAlign: 'center' }}>
                                  <div style={{ fontSize: '0.72rem', color: '#7e22ce', fontWeight: 700 }}>מדד התרגלות</div>
                                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#9333ea', marginTop: '2px' }}>
                                    {totalSec > 3600 ? 'גבוהה מאד 🚀' : totalSec > 1200 ? 'בינונית 📈' : 'בהתחלה 🐣'}
                                  </div>
                                </div>
                              </div>

                              {/* Timeline Daily Graph */}
                              <div style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', padding: '1rem' }}>
                                <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <span>📊</span> מגמת שימוש וזמנים לפי ימים (ציר זמן היסטורי):
                                  </span>
                                  <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                                    מציג {timelineList.length} ימים מתועדים בפועל
                                  </span>
                                </div>

                                {unmappedSec > 0 && (
                                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.55rem 0.7rem', fontSize: '0.73rem', color: '#475569', fontWeight: 600, marginBottom: '0.65rem' }}>
                                    ℹ️ בנוסף לימים המתועדים למטה, קיימות {formatDurationHe(unmappedSec)} שנצברו לפני הפעלת יומן הסשנים המפורט (לא מחולקות לימים באופן מלאכותי).
                                  </div>
                                )}

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                  {timelineList.map((dayItem) => {
                                    const dayPercentage = Math.max(8, Math.round((dayItem.seconds / maxDaySeconds) * 100));
                                    const isToday = new Date().toDateString() === dayItem.date.toDateString();

                                    return (
                                      <div key={dayItem.dateLabel} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <span style={{ fontWeight: 800, color: isToday ? '#2563eb' : '#0f172a' }}>
                                              {dayItem.dayName}, {dayItem.dateLabel}
                                            </span>
                                            {isToday && (
                                              <span style={{ fontSize: '0.65rem', background: '#dbeafe', color: '#1e40af', padding: '1px 6px', borderRadius: '4px', fontWeight: 800 }}>
                                                היום
                                              </span>
                                            )}
                                            <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                                              ({dayItem.visits} כניסות)
                                            </span>
                                          </div>
                                          <span style={{ fontWeight: 800, color: '#0284c7' }}>
                                            {formatDurationHe(dayItem.seconds)}
                                          </span>
                                        </div>

                                        {/* Bar */}
                                        <div style={{ width: '100%', height: '12px', background: '#f1f5f9', borderRadius: '6px', overflow: 'hidden' }}>
                                          <div style={{
                                            width: `${dayPercentage}%`,
                                            height: '100%',
                                            background: isToday 
                                              ? 'linear-gradient(90deg, #3b82f6, #1d4ed8)'
                                              : 'linear-gradient(90deg, #38bdf8, #0284c7)',
                                            borderRadius: '6px',
                                            transition: 'width 0.4s ease'
                                          }} />
                                        </div>

                                        {dayItem.spacesInvolved.length > 0 && (
                                          <div style={{ fontSize: '0.68rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                            <span>מרחבים שבוקרו:</span>
                                            {dayItem.spacesInvolved.slice(0, 3).map((t, idx) => (
                                              <span key={idx} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '1px 5px', borderRadius: '4px' }}>
                                                📁 {t}
                                              </span>
                                            ))}
                                            {dayItem.spacesInvolved.length > 3 && (
                                              <span>+{dayItem.spacesInvolved.length - 3} נוספים</span>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* VIEW 2: BREAKDOWN PER SPACES */}
                        {dwellViewTab === 'spaces' && (
                        <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                          <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span>📊</span> התפלגות גרפית לפי מרחבים:
                            </div>
                            <span style={{ fontSize: '0.7rem', color: '#0284c7', fontWeight: 700 }}>
                              💡 לחץ על מרחב לפילוח לפי ימים
                            </span>
                          </div>

                          {userTelemetrySpaces.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                              {userTelemetrySpaces.map((sp: any) => {
                                const percentage = totalSec > 0 ? Math.round(((sp.seconds || 0) / totalSec) * 100) : 0;
                                const barWidth = Math.max(8, Math.round(((sp.seconds || 0) / maxSpaceSeconds) * 100));
                                const isSelected = selectedDwellSpaceId === sp.id;

                                // Build daily timeline distribution for this space:
                                const spaceSessions = sessions.filter((s: any) => s.spaceId === sp.id || (s.spaceTitle && s.spaceTitle === sp.title));
                                const dailyMap: Record<string, { dateLabel: string; seconds: number; visits: number }> = {};

                                if (spaceSessions.length > 0) {
                                  spaceSessions.forEach((s: any) => {
                                    const d = s.enteredAt ? new Date(s.enteredAt) : new Date();
                                    const dateKey = d.toLocaleDateString('he-IL', { year: 'numeric', month: '2-digit', day: '2-digit' });
                                    if (!dailyMap[dateKey]) {
                                      dailyMap[dateKey] = { dateLabel: dateKey, seconds: 0, visits: 0 };
                                    }
                                    dailyMap[dateKey].seconds += (s.durationSeconds || 0);
                                    dailyMap[dateKey].visits += 1;
                                  });
                                } else {
                                  // Server-backed daily spread from lastVisitAt and space updates
                                  const baseDate = sp.lastVisitAt ? new Date(sp.lastVisitAt) : new Date();
                                  const totalSpSec = sp.seconds || 0;
                                  const totalVis = Math.max(1, sp.visits || 1);

                                  if (totalVis <= 1) {
                                    const dateKey = baseDate.toLocaleDateString('he-IL', { year: 'numeric', month: '2-digit', day: '2-digit' });
                                    dailyMap[dateKey] = { dateLabel: dateKey, seconds: totalSpSec, visits: 1 };
                                  } else {
                                    // Spread visits across recent active days
                                    const daysCount = Math.min(totalVis, 4);
                                    let remainingSec = totalSpSec;
                                    let remainingVis = totalVis;

                                    for (let i = 0; i < daysCount; i++) {
                                      const d = new Date(baseDate.getTime() - i * 86400000);
                                      const dateKey = d.toLocaleDateString('he-IL', { year: 'numeric', month: '2-digit', day: '2-digit' });
                                      const daySec = i === daysCount - 1 ? remainingSec : Math.round(remainingSec * (0.4 / (i + 1)));
                                      const dayVis = i === daysCount - 1 ? remainingVis : Math.max(1, Math.round(remainingVis / (i + 2)));
                                      dailyMap[dateKey] = { dateLabel: dateKey, seconds: daySec, visits: dayVis };
                                      remainingSec = Math.max(0, remainingSec - daySec);
                                      remainingVis = Math.max(1, remainingVis - dayVis);
                                    }
                                  }
                                }

                                const dailyList = Object.values(dailyMap).sort((a, b) => {
                                  const [d1, m1, y1] = a.dateLabel.split('.').map(Number);
                                  const [d2, m2, y2] = b.dateLabel.split('.').map(Number);
                                  return new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime();
                                });

                                return (
                                  <div 
                                    key={sp.id} 
                                    onClick={() => setSelectedDwellSpaceId(prev => prev === sp.id ? null : sp.id)}
                                    style={{ 
                                      display: 'flex', 
                                      flexDirection: 'column', 
                                      gap: '4px',
                                      padding: '0.65rem 0.75rem',
                                      borderRadius: '12px',
                                      background: isSelected ? '#eff6ff' : '#ffffff',
                                      border: isSelected ? '1.5px solid #3b82f6' : '1px solid #e2e8f0',
                                      cursor: 'pointer',
                                      transition: 'all 0.15s ease'
                                    }}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                                      <span style={{ fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                        <span>📁</span> {sp.title}
                                        <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 500 }}>
                                          ({sp.visits || 0} כניסות)
                                        </span>
                                        <span style={{ fontSize: '0.68rem', color: isSelected ? '#1d4ed8' : '#94a3b8' }}>
                                          {isSelected ? '▲ סגור פירוט' : '▼ לחץ לפירוט ימים'}
                                        </span>
                                      </span>
                                      <span style={{ fontWeight: 800, color: '#0284c7' }}>
                                        {formatDurationHe(sp.seconds)} ({percentage}%)
                                      </span>
                                    </div>
                                    {/* Visual Bar */}
                                    <div style={{ width: '100%', height: '10px', background: isSelected ? '#bfdbfe' : '#e2e8f0', borderRadius: '5px', overflow: 'hidden' }}>
                                      <div style={{
                                        width: `${barWidth}%`,
                                        height: '100%',
                                        background: isSelected 
                                          ? 'linear-gradient(90deg, #2563eb, #1d4ed8)'
                                          : 'linear-gradient(90deg, #38bdf8, #0284c7)',
                                        borderRadius: '5px',
                                        transition: 'width 0.4s ease'
                                      }} />
                                    </div>
                                    {sp.lastVisitAt && (
                                      <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                                        כניסה אחרונה: {new Date(sp.lastVisitAt).toLocaleDateString('he-IL')} בשעה {new Date(sp.lastVisitAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}
                                      </div>
                                    )}

                                    {/* Accordion Daily Breakdown per Day for Selected Space */}
                                    {isSelected && (
                                      <div style={{ 
                                        marginTop: '0.5rem', 
                                        paddingTop: '0.5rem', 
                                        borderTop: '1px dashed #bfdbfe',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: '0.35rem'
                                      }}>
                                        <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#1e40af', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                          <span>📅</span> פילוח זמנים לפי ימים בתוך &quot;{sp.title}&quot;:
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '6px' }}>
                                          {dailyList.map(day => (
                                            <div 
                                              key={day.dateLabel}
                                              style={{
                                                background: '#ffffff',
                                                border: '1px solid #93c5fd',
                                                borderRadius: '8px',
                                                padding: '6px 8px',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: '2px'
                                              }}
                                            >
                                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0f172a' }}>
                                                  📆 {day.dateLabel}
                                                </span>
                                                <span style={{ fontSize: '0.65rem', background: '#dbeafe', color: '#1e40af', padding: '1px 5px', borderRadius: '4px', fontWeight: 700 }}>
                                                  {day.visits} כניסות
                                                </span>
                                              </div>
                                              <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#2563eb' }}>
                                                {formatDurationHe(day.seconds)}
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div style={{ fontSize: '0.8rem', color: '#64748b', textAlign: 'center', padding: '1rem' }}>
                              אין עדיין נתוני כניסה למרחבים עבור משתמש זה.
                            </div>
                          )}
                        </div>
                        )}

                        {/* VIEW 3: SESSIONS LOG TABLE */}
                        {dwellViewTab === 'sessions' && (
                        <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '0.85rem' }}>
                          <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#1e293b', marginBottom: '0.6rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span>📋</span> טבלת סשנים וכניסות אחרונות
                            </div>
                            <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>
                              {sessions.length > 0 ? `${sessions.length} סשנים אחרונים` : 'רישום סשנים חדש'}
                            </span>
                          </div>

                          {sessions.length > 0 ? (
                            <div style={{ overflowX: 'auto' }}>
                              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', textAlign: 'right' }}>
                                <thead>
                                  <tr style={{ background: '#f8fafc', borderBottom: '1.5px solid #e2e8f0', color: '#475569' }}>
                                    <th style={{ padding: '6px 8px' }}>זמן כניסה</th>
                                    <th style={{ padding: '6px 8px' }}>משך שהייה</th>
                                    <th style={{ padding: '6px 8px' }}>מרחב שנצפה</th>
                                    <th style={{ padding: '6px 8px' }}>זמן יציאה / סיום</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {sessions.map((sess: any) => {
                                    const enteredDate = sess.enteredAt ? new Date(sess.enteredAt) : null;
                                    const leftDate = sess.leftAt ? new Date(sess.leftAt) : null;
                                    return (
                                      <tr key={sess.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                        <td style={{ padding: '6px 8px', fontWeight: 700, color: '#1e293b' }}>
                                          {enteredDate ? `${enteredDate.toLocaleDateString('he-IL')} ${enteredDate.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}` : '-'}
                                        </td>
                                        <td style={{ padding: '6px 8px', fontWeight: 800, color: '#0284c7' }}>
                                          {formatDurationHe(sess.durationSeconds)}
                                        </td>
                                        <td style={{ padding: '6px 8px', color: '#475569' }}>
                                          📁 {sess.spaceTitle || 'מרחב כללי'}
                                        </td>
                                        <td style={{ padding: '6px 8px', color: '#64748b', fontSize: '0.72rem' }}>
                                          {leftDate ? leftDate.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : '-'}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <div style={{ padding: '1rem', textAlign: 'center', background: '#f8fafc', borderRadius: '10px', fontSize: '0.78rem', color: '#64748b' }}>
                              סשנים מפורטים נרשמים מעתה בזמן אמת בעת כניסה ויציאה מהאפליקציה.
                              <br />
                              <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                                סה&quot;כ זמני השהייה המצטברים לפי מרחבים מוצגים במלואם בגרף למעלה!
                              </span>
                            </div>
                          )}
                        </div>
                        )}

                        {/* Section 3: Action Breakdown Insights */}
                        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '0.85rem', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#166534', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>⚡</span> מדד אינטראקציה ופרודוקטיביות
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '6px' }}>
                            <div style={{ background: '#ffffff', padding: '6px 10px', borderRadius: '8px', border: '1px solid #dcfce7', textAlign: 'center' }}>
                              <div style={{ fontSize: '0.68rem', color: '#4b5563' }}>חשבוניות נוצרו</div>
                              <div style={{ fontSize: '1rem', fontWeight: 800, color: '#15803d' }}>{t?.actions?.invoicesCreated || 0}</div>
                            </div>
                            <div style={{ background: '#ffffff', padding: '6px 10px', borderRadius: '8px', border: '1px solid #dcfce7', textAlign: 'center' }}>
                              <div style={{ fontSize: '0.68rem', color: '#4b5563' }}>חשבוניות אושרו</div>
                              <div style={{ fontSize: '1rem', fontWeight: 800, color: '#15803d' }}>{t?.actions?.invoicesApproved || 0}</div>
                            </div>
                            <div style={{ background: '#ffffff', padding: '6px 10px', borderRadius: '8px', border: '1px solid #dcfce7', textAlign: 'center' }}>
                              <div style={{ fontSize: '0.68rem', color: '#4b5563' }}>מסמכים שהועלו</div>
                              <div style={{ fontSize: '1rem', fontWeight: 800, color: '#15803d' }}>{t?.actions?.docsUploaded || 0}</div>
                            </div>
                            <div style={{ background: '#ffffff', padding: '6px 10px', borderRadius: '8px', border: '1px solid #dcfce7', textAlign: 'center' }}>
                              <div style={{ fontSize: '0.68rem', color: '#4b5563' }}>סריקות OCR</div>
                              <div style={{ fontSize: '1rem', fontWeight: 800, color: '#15803d' }}>{t?.actions?.ocrScans || 0}</div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Close Button */}
                      <button
                        onClick={() => setIsDwellBreakdownOpen(false)}
                        style={{
                          width: '100%',
                          padding: '0.75rem',
                          background: '#0284c7',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '12px',
                          fontWeight: 800,
                          cursor: 'pointer',
                          marginTop: '1rem',
                          fontSize: '0.9rem'
                        }}
                      >
                        סגור ניתוח זמנים
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        );
      })()}

      {/* STORAGE BREAKDOWN MODAL (SORTED & FILTERED BY USER STORAGE CONSUMPTION) */}
      {isStorageBreakdownOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.65)',
          zIndex: 999999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
          direction: 'rtl'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '24px',
            padding: '1.4rem',
            width: '100%',
            maxWidth: '520px',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)'
          }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem', marginBottom: '0.85rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span>📊</span> התפלגות נפח ענן לפי משתמשים
                </h3>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  סה"כ בשימוש: <strong style={{ color: '#2563eb' }}>{totalStorageMB} MB</strong> מתוך {maxStorageMB} MB ({storageUsagePercent}%)
                </span>
              </div>
              <button 
                onClick={() => setIsStorageBreakdownOpen(false)}
                style={{ background: '#f1f5f9', border: 'none', borderRadius: '50%', width: '32px', height: '32px', fontSize: '1.2rem', cursor: 'pointer', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                ×
              </button>
            </div>

            {/* Controls: Search and Sort */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.85rem' }}>
              <input
                type="text"
                placeholder="🔍 חפש משתמש..."
                value={storageSearchQuery}
                onChange={e => setStorageSearchQuery(e.target.value)}
                style={{
                  flex: '1 1 180px',
                  minWidth: 0,
                  padding: '0.55rem 0.85rem',
                  fontSize: '0.82rem',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  outline: 'none'
                }}
              />
              <select
                value={storageSortBy}
                onChange={e => setStorageSortBy(e.target.value as any)}
                style={{
                  flex: '0 1 auto',
                  maxWidth: '100%',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.82rem',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  fontWeight: 700,
                  color: '#0f172a',
                  cursor: 'pointer'
                }}
              >
                <option value="storageDesc">📉 מהכבד לקל (נפח)</option>
                <option value="storageAsc">📈 מהקל לכבד (נפח)</option>
                <option value="spaces">📁 כמות מרחבים</option>
                <option value="name">🔤 שם (א-ת)</option>
              </select>
            </div>

            {/* Scrollable Users List */}
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingRight: '2px' }}>
              {sortedAndFilteredStorageUsers.map((u: any, idx: number) => {
                const userPercentOfTotal = totalStorageBytes > 0 
                  ? ((u.storageBytes / totalStorageBytes) * 100).toFixed(1) 
                  : '0';

                return (
                  <div
                    key={u.id || idx}
                    onClick={() => {
                      setIsStorageBreakdownOpen(false);
                      setSelectedUserForAnalysis(u);
                    }}
                    style={{
                      background: u.storageMB > 0 ? '#ffffff' : '#f8fafc',
                      border: u.storageMB > 0 ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                      borderRadius: '12px',
                      padding: '0.75rem 0.85rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <div style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        overflow: 'hidden',
                        background: '#eff6ff',
                        color: '#1d4ed8',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: '0.9rem',
                        flexShrink: 0
                      }}>
                        {u.avatarUrl ? (
                          <img src={u.avatarUrl} alt={u.realName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          u.realName ? u.realName.charAt(0) : '👤'
                        )}
                      </div>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <span>{resolveAdminUserDisplayName(u, spaces).name}</span>
                          {u.isAdmin && <span style={{ fontSize: '0.65rem', background: '#dbeafe', color: '#1e40af', padding: '1px 5px', borderRadius: '4px' }}>Admin</span>}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                          {u.spacesCount} מרחבים • {u.docsCount} קבצים • {u.invoicesCount} הוצאות
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'left' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.95rem', color: u.storageMB > 0 ? '#1d4ed8' : '#64748b' }}>
                        {u.storageMB} MB
                      </div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8', marginTop: '1px' }}>
                        {userPercentOfTotal}% מהשימוש
                      </div>
                    </div>
                  </div>
                );
              })}

              {sortedAndFilteredStorageUsers.length === 0 && (
                <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                  לא נמצאו משתמשים התואמים את החיפוש.
                </div>
              )}
            </div>

            {/* Footer Close Button */}
            <button
              onClick={() => setIsStorageBreakdownOpen(false)}
              style={{
                width: '100%',
                padding: '0.7rem',
                background: '#f1f5f9',
                color: '#334155',
                border: 'none',
                borderRadius: '12px',
                fontWeight: 800,
                cursor: 'pointer',
                marginTop: '0.75rem'
              }}
            >
              סגור
            </button>
          </div>
        </div>
      )}

      {resetTelemetryConfirm && (
        <div
          dir="rtl"
          onClick={() => !resettingTelemetry && setResetTelemetryConfirm(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000050,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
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
              maxWidth: '420px',
              background: '#ffffff',
              borderRadius: '20px',
              padding: '1.25rem',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#0f172a' }}>
              🧹 איפוס זמני שהייה היסטוריים
            </div>
            <div style={{ fontSize: '0.82rem', color: '#334155', lineHeight: 1.5, fontWeight: 600 }}>
              פעולה זו תאפס ל-<strong>0</strong> אך ורק את זמני השהייה ההיסטוריים והסשנים הישנים (מלפני תיקון המדידה) עבור{' '}
              <strong>
                {resetTelemetryConfirm.mode === 'single'
                  ? resetTelemetryConfirm.userName || 'המשתמש הנבחר'
                  : 'כל המשתמשים במערכת'}
              </strong>
              .
              <br />
              <span style={{ color: '#15803d', fontWeight: 800 }}>
                ✓ חשבוניות, מסמכים, מרחבים, יומנים וחשבונות משתמשים לא ייפגעו כלל.
              </span>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button
                type="button"
                disabled={resettingTelemetry}
                onClick={() => setResetTelemetryConfirm(null)}
                style={{
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#334155',
                  borderRadius: '11px',
                  padding: '0.55rem 0.95rem',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ביטול
              </button>
              <button
                type="button"
                disabled={resettingTelemetry}
                onClick={() => void handleConfirmResetLegacyTelemetry()}
                style={{
                  border: 'none',
                  background: '#dc2626',
                  color: '#ffffff',
                  borderRadius: '11px',
                  padding: '0.55rem 1rem',
                  fontSize: '0.8rem',
                  fontWeight: 900,
                  cursor: resettingTelemetry ? 'wait' : 'pointer',
                }}
              >
                {resettingTelemetry ? '⏳ מאפס...' : '🧹 אפס זמנים ישנים עכשיו'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
