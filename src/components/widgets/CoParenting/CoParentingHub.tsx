'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Space, useSpaces } from '@/app/context/SpacesContext';
import { useAuth } from '@/app/context/AuthContext';
import { CalendarChild, SmartCalendarConfig, SwapRequestItem } from '@/types/calendar';
import {
  createDefaultCalendarConfig,
  resolveDayCustody,
  toYMD,
} from '@/utils/calendarCustodyEngine';
import {
  respondToCustodySwap,
  saveCalendarConfig,
  subscribeCalendarConfig,
  subscribeCalendarSwaps,
} from '@/services/calendarService';
import { triggerPushNotification } from '@/utils/notifications';
import { ChildProfileModal } from './ChildProfileModal';
import { CoParentingSettingsModal } from './CoParentingSettingsModal';

interface CoParentingHubProps {
  space: Space;
  activePartnersCount: number;
  activeTab: string;
  onSelectTab: (tab: string) => void;
  onOpenPartnersModal: () => void;
}

/**
 * Flagship Co-Parenting Landing Hub rendered at the top of `coparenting` template spaces.
 * Gives parents instant clarity: Today's custody status, pending swap approvals, circular
 * child avatars with 1-tap profile & auto-linked Vault folder, and standalone Family Settings.
 */
export const CoParentingHub: React.FC<CoParentingHubProps> = ({
  space,
  activePartnersCount,
  activeTab,
  onSelectTab,
  onOpenPartnersModal,
}) => {
  const { user } = useAuth();
  const { addShelf, addDocumentFolder } = useSpaces();

  const [config, setConfig] = useState<SmartCalendarConfig | null>(null);
  const [swaps, setSwaps] = useState<SwapRequestItem[]>([]);
  const [selectedChildModal, setSelectedChildModal] = useState<{ open: boolean; child: CalendarChild | null }>({
    open: false,
    child: null,
  });
  const [showFamilySettings, setShowFamilySettings] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 3200);
  };

  useEffect(() => {
    if (!space?.id) return;
    const unsubCfg = subscribeCalendarConfig(space.id, setConfig);
    const unsubSwaps = subscribeCalendarSwaps(space.id, setSwaps);
    return () => {
      unsubCfg();
      unsubSwaps();
    };
  }, [space?.id]);

  const effectiveConfig = useMemo<SmartCalendarConfig>(() => {
    if (config) return config;
    return createDefaultCalendarConfig(
      user?.realName || user?.nickname || 'הורה א׳',
      user?.id
    );
  }, [config, user?.realName, user?.nickname, user?.id]);

  const todayYMD = toYMD(new Date());
  const todayCustody = useMemo(
    () => resolveDayCustody(todayYMD, effectiveConfig, swaps),
    [todayYMD, effectiveConfig, swaps]
  );

  const pendingSwaps = useMemo(
    () => swaps.filter((sw) => sw.status === 'pending'),
    [swaps]
  );

  /** Ensures a dedicated Vault folder exists for this child under the 'מסמכי ילדים' shelf (Rule 20: open to all parents). */
  const ensureChildVaultFolder = (child: CalendarChild): string => {
    const existingById = child.vaultFolderId
      ? (space.documentFolders || []).find((f) => f.id === child.vaultFolderId && !f.deletedAt)
      : null;
    if (existingById) return existingById.id;

    // Find or create the 'מסמכי ילדים' shelf
    let childrenShelf = (space.shelves || []).find(
      (s) => !s.deletedAt && (s.id.startsWith('shelf-coparent-children') || s.name.includes('מסמכי ילדים'))
    );
    let shelfId = childrenShelf?.id;
    if (!shelfId) {
      shelfId = addShelf(space.id, {
        name: 'מסמכי ילדים',
        icon: '👧',
        color: '#0891b2',
        allowedPartners: [],
      } as any);
    }

    // Check if a folder with the child's name already exists on that shelf
    const existingByName = (space.documentFolders || []).find(
      (f) => !f.deletedAt && f.shelfId === shelfId && f.name === child.name
    );
    if (existingByName) return existingByName.id;

    return addDocumentFolder(space.id, {
      name: child.name,
      shelfId,
      parentFolderId: null,
      allowedPartners: [],
    } as any);
  };

  const handleSaveChild = async (savedChild: CalendarChild) => {
    const folderId = ensureChildVaultFolder(savedChild);
    const enrichedChild: CalendarChild = { ...savedChild, vaultFolderId: folderId };
    const exists = effectiveConfig.children.some((c) => c.id === enrichedChild.id);
    const nextChildren = exists
      ? effectiveConfig.children.map((c) => (c.id === enrichedChild.id ? enrichedChild : c))
      : [...effectiveConfig.children, enrichedChild];

    await saveCalendarConfig(space.id, {
      ...effectiveConfig,
      mode: 'parenting',
      children: nextChildren,
    });
    showToast(exists ? `✅ הכרטיס של ${enrichedChild.name} עודכן!` : `🎉 ${enrichedChild.name} נוסף/ה ונפתחה תיקיית מסמכים אוטומטית!`);
  };

  const handleDeleteChild = async (childId: string) => {
    const nextChildren = effectiveConfig.children.filter((c) => c.id !== childId);
    await saveCalendarConfig(space.id, {
      ...effectiveConfig,
      children: nextChildren,
    });
    showToast('כרטיס הילד/ה הוסר.');
  };

  const handleOpenChildVaultFolder = (child: CalendarChild) => {
    ensureChildVaultFolder(child);
    onSelectTab('documents');
  };

  const handleRespondPendingSwap = async (sw: SwapRequestItem, decision: 'approved' | 'declined') => {
    await respondToCustodySwap(space.id, sw.id, decision, user?.id || 'me');
    if (sw.requestedBy && sw.requestedBy !== user?.id && sw.requestedBy !== 'me') {
      const myName = user?.realName || user?.nickname || 'ההורה השני';
      const dateDesc = sw.returnDate ? `${sw.targetDate} תמורת ${sw.returnDate}` : sw.targetDate;
      void triggerPushNotification(
        [sw.requestedBy],
        decision === 'approved' ? '✅ החלפת היום אושרה!' : '❌ בקשת החלפת היום נדחתה',
        `${myName} ${decision === 'approved' ? 'אישר/ה' : 'דחה/תה'} את ההחלפה לתאריך ${dateDesc}.`,
        { tag: 'calendar_swap_response' }
      );
    }
    showToast(decision === 'approved' ? '✅ ההחלפה אושרה ועודכנה ביומן!' : '❌ בקשת ההחלפה נדחתה.');
  };

  const pA = effectiveConfig.parents.parent_a;
  const pB = effectiveConfig.parents.parent_b;
  const todayHostLabel =
    todayCustody.overallParent === 'parent_a'
      ? pA.name
      : todayCustody.overallParent === 'parent_b'
      ? pB.name
      : 'פיצול בין ההורים';
  const todayHostColor =
    todayCustody.overallParent === 'parent_a'
      ? pA.color
      : todayCustody.overallParent === 'parent_b'
      ? pB.color
      : '#6d28d9';

  const showOnboardingStrip = effectiveConfig.children.length === 0;

  return (
    <section
      dir="rtl"
      style={{
        background: 'linear-gradient(145deg, #ffffff 0%, #f5f3ff 55%, #eef2ff 100%)',
        border: '1.5px solid #c7d2fe',
        borderRadius: '22px',
        padding: '1rem 1.05rem',
        marginBottom: '1rem',
        boxShadow: '0 8px 26px rgba(79, 70, 229, 0.08)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
      }}
    >
      {/* Top Hero Row: Title + Live Today Status + Standalone Family Settings Button */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.6rem', flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <span style={{ fontSize: '1.35rem' }}>👨‍👩‍👧‍👦</span>
            <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 900, color: '#1e1b4b' }}>
              {space.title || 'הורות משותפת'}
            </h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.32rem' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                background: `${todayHostColor}18`,
                color: todayHostColor,
                border: `1px solid ${todayHostColor}45`,
                padding: '3px 10px',
                borderRadius: '999px',
                fontSize: '0.76rem',
                fontWeight: 900,
              }}
            >
              <span>●</span>
              <span>היום אצל {todayHostLabel}</span>
            </span>
            <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700 }}>
              • שעת חילוף: {effectiveConfig.custodyPattern.handoverTime || '16:00'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowFamilySettings(true)}
          style={{
            border: '1px solid #c7d2fe',
            background: '#ffffff',
            color: '#3730a3',
            borderRadius: '12px',
            padding: '0.45rem 0.78rem',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            boxShadow: '0 2px 6px rgba(79,70,229,0.08)',
          }}
        >
          <span>⚙️</span>
          <span>הגדרות משפחה וילדים</span>
        </button>
      </div>

      {/* Pending Swap Approval Banner (1-tap Approve / Decline) */}
      {pendingSwaps.length > 0 && (
        <div
          style={{
            background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
            border: '1.5px dashed #d97706',
            borderRadius: '14px',
            padding: '0.7rem 0.85rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          {pendingSwaps.slice(0, 2).map((sw) => {
            const toName = effectiveConfig.parents[sw.toParent]?.name || sw.toParent;
            return (
              <div key={sw.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#92400e' }}>
                  ⏳ <strong>בקשת החלפת יום ממתינה:</strong> {sw.targetDate}
                  {sw.returnDate ? ` ↔ ${sw.returnDate}` : ''} (אל {toName})
                </div>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button
                    type="button"
                    onClick={() => handleRespondPendingSwap(sw, 'approved')}
                    style={{ border: 'none', background: '#059669', color: '#fff', borderRadius: '8px', padding: '0.32rem 0.68rem', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    ✅ אשר
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRespondPendingSwap(sw, 'declined')}
                    style={{ border: 'none', background: '#dc2626', color: '#fff', borderRadius: '8px', padding: '0.32rem 0.68rem', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    ❌ דחה
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Children Circular Avatar Strip */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', overflowX: 'auto', paddingBottom: '2px' }}>
        {effectiveConfig.children.map((child) => (
          <button
            key={child.id}
            type="button"
            onClick={() => setSelectedChildModal({ open: true, child })}
            style={{
              border: 'none',
              background: 'transparent',
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.28rem',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '50%',
                border: `2.5px solid ${child.color}`,
                background: '#ffffff',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.6rem',
                boxShadow: '0 4px 10px rgba(15,23,42,0.1)',
              }}
            >
              {child.avatarUrl ? (
                <img src={child.avatarUrl} alt={child.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                child.emoji || '👧'
              )}
            </div>
            <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#1e293b', maxWidth: '64px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {child.name}
            </span>
          </button>
        ))}

        {/* Add Child Circle */}
        <button
          type="button"
          onClick={() => setSelectedChildModal({ open: true, child: null })}
          style={{
            border: 'none',
            background: 'transparent',
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.28rem',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '50%',
              border: '2px dashed #6366f1',
              background: 'rgba(99, 102, 241, 0.08)',
              color: '#4f46e5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.35rem',
              fontWeight: 900,
            }}
          >
            +
          </div>
          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#4f46e5' }}>הוסף ילד/ה</span>
        </button>
      </div>

      {/* Gentle 3-Step Onboarding Strip (auto-disappears once first child is added) */}
      {showOnboardingStrip && (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '0.65rem 0.85rem',
            fontSize: '0.76rem',
            color: '#475569',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <span>
            ✨ <strong>התחלה מהירה:</strong> 1. הוסף את הילדים (תיפתח תיקיית מסמכים אוטומטית לכל ילד) • 2. הגדר זמני שהות • 3. הזמן את ההורה השני (אופציונלי).
          </span>
        </div>
      )}

      {/* 4 Clean Quick Navigation Pills */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
        {[
          { id: 'smart_calendar', label: '📅 יומן משמורת' },
          { id: 'documents', label: '📁 מסמכים וילדים' },
          { id: 'summary', label: '💰 הוצאות משותפות' },
        ].map((pill) => {
          const isActive =
            pill.id === 'documents'
              ? activeTab === 'documents' || activeTab === 'shelves'
              : activeTab === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => onSelectTab(pill.id)}
              style={{
                padding: '0.52rem 0.35rem',
                borderRadius: '12px',
                border: isActive ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                background: isActive ? '#4f46e5' : '#ffffff',
                color: isActive ? '#ffffff' : '#334155',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {toastMsg && (
        <div style={{ background: '#0f172a', color: '#fff', padding: '0.45rem 0.75rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 700, textAlign: 'center' }}>
          {toastMsg}
        </div>
      )}

      {/* Child Profile View/Edit Modal */}
      {selectedChildModal.open && (
        <ChildProfileModal
          spaceId={space.id}
          child={selectedChildModal.child}
          onClose={() => setSelectedChildModal({ open: false, child: null })}
          onSave={handleSaveChild}
          onDelete={handleDeleteChild}
          onOpenChildVaultFolder={handleOpenChildVaultFolder}
        />
      )}

      {/* Standalone Family & Custody Settings Modal */}
      {showFamilySettings && (
        <CoParentingSettingsModal
          spaceTitle={space.title || 'הורות משותפת'}
          config={effectiveConfig}
          activePartnersCount={activePartnersCount}
          onClose={() => setShowFamilySettings(false)}
          onSaveConfig={async (next) => {
            await saveCalendarConfig(space.id, next);
            showToast('✅ הגדרות המשמורת נשמרו!');
          }}
          onSelectChild={(child) => {
            setShowFamilySettings(false);
            setSelectedChildModal({ open: true, child });
          }}
          onOpenChildVaultFolder={handleOpenChildVaultFolder}
          onOpenPartnersModal={onOpenPartnersModal}
          onOpenVaultTab={() => onSelectTab('documents')}
        />
      )}
    </section>
  );
};
