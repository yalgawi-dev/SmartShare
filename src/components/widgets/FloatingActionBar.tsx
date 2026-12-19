'use client';

import { createPortal } from 'react-dom';
import { useRef, useState, useEffect } from 'react';

export function FloatingActionBar({
  hasFinance,
  hasScanner,
  isAddingExpense,
  isScannerOpen,
  hasVault,
  showVaultTimeline = false,
  hasPartners,
  hasActivePartners,
  hasFileShare,
  partnersCount,
  activeTab,
  setActiveTab,
  onAddExpense,
  onOpenScanner,
  onOpenPartners,
  hasChat,
  onOpenGroupChat,
  onOpenInvite,
  onFileUpload
}: {
  hasFinance: boolean;
  hasScanner: boolean;
  isAddingExpense: boolean;
  isScannerOpen: boolean;
  hasVault?: boolean;
  hasFileShare?: boolean;
  showVaultTimeline?: boolean;
  hasPartners?: boolean;
  hasActivePartners?: boolean;
  partnersCount?: number;
  activeTab?: 'summary' | 'transactions' | 'inbox' | 'shelves' | 'documents' | 'fileshare' | 'smart_calendar';
  setActiveTab?: (tab: 'summary' | 'transactions' | 'inbox' | 'shelves' | 'documents' | 'fileshare' | 'smart_calendar') => void;
  onAddExpense: () => void;
  onOpenScanner: (mode?: 'camera' | 'upload', category?: 'receipt' | 'document' | 'image') => void;
  onOpenPartners?: () => void;
  hasChat?: boolean;
  onOpenGroupChat?: () => void;
  onOpenInvite?: () => void;
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [isInShelf, setIsInShelf] = useState(false);
  const [isContractsMode, setIsContractsMode] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onFinanceMode = (e: Event) => {
      const mode = (e as CustomEvent)?.detail?.mode;
      setIsContractsMode(mode === 'contracts');
    };
    window.addEventListener('smartshare:finance_mode_change', onFinanceMode);
    return () => window.removeEventListener('smartshare:finance_mode_change', onFinanceMode);
  }, []);
  const [isFileShareSubfolder, setIsFileShareSubfolder] = useState(false);
  const [isFileshareIncoming, setIsFileshareIncoming] = useState(false);
  const [activeShelfId, setActiveShelfId] = useState<string | null>(null);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [shelfSubTab, setShelfSubTab] = useState<'timeline' | 'vault'>('vault');
  const [isVaultTab, setIsVaultTab] = useState(false);
  const [timelineSortOrder, setTimelineSortOrder] = useState<'desc' | 'asc'>('desc');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isAnnouncementOpen, setIsAnnouncementOpen] = useState(false);
  useEffect(() => {
    const handleOpen = (e?: any) => {
      setIsInShelf(true);
      if (e?.detail?.shelfId) setActiveShelfId(e.detail.shelfId);
      if (e?.detail?.subTab) setShelfSubTab(e.detail.subTab);
    };
    const handleClose = () => {
      setIsInShelf(false);
      setActiveShelfId(null);
      setActiveFolderId(null);
      setShelfSubTab('vault');
      if (setActiveTab) {
        setActiveTab('shelves');
      }
    };
    const handleHierarchyState = (e?: any) => {
      if (e?.detail) {
        if ('shelfId' in e.detail) setActiveShelfId(e.detail.shelfId || null);
        if ('folderId' in e.detail) setActiveFolderId(e.detail.folderId || null);
      }
    };
    const handleSubTab = (e: any) => {
      if (e?.detail) {
        setShelfSubTab(e.detail);
        if (setActiveTab) {
          if (e.detail === 'timeline' && activeTab !== 'shelves') setActiveTab('shelves');
          if (e.detail === 'vault' && activeTab !== 'documents') setActiveTab('documents');
        }
      }
    };
    const handleVaultOn = () => setIsVaultTab(true);
    const handleVaultOff = () => setIsVaultTab(false);
    const handleTriggerUpload = () => fileInputRef.current?.click();
    const handlePreviewOpen = () => setIsPreviewOpen(true);
    const handlePreviewClose = () => setIsPreviewOpen(false);
    const handleAnnouncementOpen = () => setIsAnnouncementOpen(true);
    const handleAnnouncementClose = () => setIsAnnouncementOpen(false);
    const handleSortChanged = (e: any) => {
      if (e?.detail?.sortOrder) setTimelineSortOrder(e.detail.sortOrder);
    };

    const handleFileShareFolderEntered = () => setIsFileShareSubfolder(true);
    const handleFileShareFolderExited = () => setIsFileShareSubfolder(false);

    window.addEventListener('smartshare:fileshare_folder_entered', handleFileShareFolderEntered);
    window.addEventListener('smartshare:fileshare_folder_exited', handleFileShareFolderExited);
    const handleFileShareSubtab = (e?: any) => {
      setIsFileshareIncoming(Boolean(e?.detail?.isIncoming));
    };
    window.addEventListener('smartshare:fileshare_subtab', handleFileShareSubtab);
    window.addEventListener('smartshare:hierarchy_state', handleHierarchyState);
    window.addEventListener('smartshare:trigger_file_upload', handleTriggerUpload);
    window.addEventListener("smartshare:shelf_opened", handleOpen);
    window.addEventListener("smartshare:shelf_closed", handleClose);
    window.addEventListener("smartshare:shelf_subtab_changed", handleSubTab);
    window.addEventListener("smartshare:vault_tab_active", handleVaultOn);
    window.addEventListener("smartshare:vault_tab_inactive", handleVaultOff);
    window.addEventListener("smartshare:preview_open", handlePreviewOpen);
    window.addEventListener("smartshare:preview_closed", handlePreviewClose);
    window.addEventListener("smartshare:announcement_modal_open", handleAnnouncementOpen);
    window.addEventListener("smartshare:announcement_modal_closed", handleAnnouncementClose);
    window.addEventListener("smartshare:timeline_sort_changed", handleSortChanged);
    return () => {
      window.removeEventListener("smartshare:shelf_opened", handleOpen);
      window.removeEventListener("smartshare:shelf_closed", handleClose);
      window.removeEventListener("smartshare:shelf_subtab_changed", handleSubTab);
      window.removeEventListener("smartshare:vault_tab_active", handleVaultOn);
      window.removeEventListener("smartshare:vault_tab_inactive", handleVaultOff);
      window.removeEventListener('smartshare:fileshare_folder_entered', handleFileShareFolderEntered);
      window.removeEventListener('smartshare:fileshare_folder_exited', handleFileShareFolderExited);
      window.removeEventListener('smartshare:fileshare_subtab', handleFileShareSubtab);
      window.removeEventListener('smartshare:hierarchy_state', handleHierarchyState);
      window.removeEventListener('smartshare:trigger_file_upload', handleTriggerUpload);
      window.removeEventListener("smartshare:preview_open", handlePreviewOpen);
      window.removeEventListener("smartshare:preview_closed", handlePreviewClose);
      window.removeEventListener("smartshare:announcement_modal_open", handleAnnouncementOpen);
      window.removeEventListener("smartshare:announcement_modal_closed", handleAnnouncementClose);
      window.removeEventListener("smartshare:timeline_sort_changed", handleSortChanged);
    };
  }, [setActiveTab, activeTab]);

  if (isAddingExpense || isScannerOpen || isPreviewOpen || isAnnouncementOpen || !mounted) return null;

  // When outside a shelf:
  // 1. If space has no finance, or activeTab is 'documents' or empty/summary without finance, default to 'shelves' only if hasVault is active
  // 2. If hasFileShare and no finance, resolve to 'fileshare'
  const effectiveTab = !isInShelf && (activeTab === 'documents' || (!hasFinance && (activeTab === 'summary' || !activeTab)))
    ? (hasVault ? 'shelves' : hasFileShare ? 'fileshare' : (activeTab || 'summary'))
    : activeTab;
  const isShelvesActive = isInShelf ? shelfSubTab === 'timeline' : effectiveTab === 'shelves';
  const isDocsActive = isInShelf ? shelfSubTab === 'vault' : effectiveTab === 'documents';
  const isSummaryActive = !isInShelf && hasFinance && (effectiveTab === 'summary' || !effectiveTab);
  const isCalendarActive = effectiveTab === 'smart_calendar';
  const isFinanceTab = effectiveTab === 'summary' || effectiveTab === 'transactions' || effectiveTab === 'inbox' || !effectiveTab;

  // Context-Aware Clean 5-Item Floating Dock when inside Vendors/Clients/Rental Contracts mode!
  if (isContractsMode && !isInShelf && hasFinance && isFinanceTab) {
    return createPortal(
      <div
        dir="rtl"
        style={{
          position: 'fixed',
          bottom: '1.25rem',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '94%',
          maxWidth: '400px',
          background: '#ffffff',
          border: '1px solid rgba(0,0,0,0.08)',
          borderRadius: '24px',
          padding: '0.45rem 0.6rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-around',
          boxShadow: '0 20px 40px rgba(0,0,0,0.15), 0 1px 3px rgba(0,0,0,0.1)',
          zIndex: 99999,
        }}
      >
        <button
          type="button"
          onClick={() => {
            window.dispatchEvent(new CustomEvent('smartshare:finance_switch_partners'));
            setActiveTab?.('summary');
          }}
          style={{ border: 'none', background: 'transparent', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', cursor: 'pointer', color: '#475569', minWidth: '52px' }}
        >
          <span style={{ fontSize: '1.2rem' }}>🤝</span>
          <span style={{ fontSize: '0.66rem', fontWeight: 700 }}>התחשבנות</span>
        </button>

        {hasVault && (
          <button
            type="button"
            onClick={() => setActiveTab?.('shelves')}
            style={{ border: 'none', background: 'transparent', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', cursor: 'pointer', color: '#475569', minWidth: '52px' }}
          >
            <span style={{ fontSize: '1.2rem' }}>📁</span>
            <span style={{ fontSize: '0.66rem', fontWeight: 700 }}>מסמכים</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('smartshare:contracts_quick_add'))}
          title="כרטיסייה חדשה"
          style={{
            width: '54px',
            height: '54px',
            borderRadius: '50%',
            border: 'none',
            background: 'linear-gradient(135deg, #4f46e5, #2563eb)',
            color: '#ffffff',
            fontSize: '1.65rem',
            fontWeight: 900,
            cursor: 'pointer',
            marginTop: '-22px',
            boxShadow: '0 8px 20px rgba(79, 70, 229, 0.42)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          +
        </button>

        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('smartshare:open_reports'))}
          style={{ border: 'none', background: 'transparent', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', cursor: 'pointer', color: '#475569', minWidth: '52px' }}
        >
          <span style={{ fontSize: '1.2rem' }}>📊</span>
          <span style={{ fontSize: '0.66rem', fontWeight: 700 }}>דוחות</span>
        </button>

        {hasPartners && onOpenPartners && (
          <button
            type="button"
            onClick={() => onOpenPartners()}
            style={{ border: 'none', background: 'transparent', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', cursor: 'pointer', color: '#475569', minWidth: '52px' }}
          >
            <span style={{ fontSize: '1.2rem' }}>👥</span>
            <span style={{ fontSize: '0.66rem', fontWeight: 700 }}>שותפים</span>
          </button>
        )}
      </div>,
      document.body
    );
  }

  return createPortal(
    <div style={{
      position: 'fixed',
      bottom: '1.5rem',
      left: '50%',
      transform: 'translateX(-50%)',
      width: '98%',
      maxWidth: '420px',
      background: '#ffffff',
      border: '1px solid rgba(0,0,0,0.08)',
      borderRadius: '24px',
      padding: '0.4rem',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      boxShadow: '0 20px 40px rgba(0,0,0,0.15), 0 1px 3px rgba(0,0,0,0.1)',
      zIndex: 99999,
      animation: 'slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
    }}>
      
      <input 
        type="file" 
        accept="*/*,image/*,video/*,.mp4,.mov,.webm,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.dwg,.dxf,.dwf,.dwfx" 
        style={{ display: 'none' }} 
        ref={fileInputRef}
        onChange={onFileUpload}
      />
      
      {/* Right side (RTL Start) - Tabs & Navigation */}
      <div style={{ display: 'flex', gap: '0.1rem', paddingRight: '0.1rem', flex: 1, justifyContent: 'space-evenly', alignItems: 'center' }}>
        {/* Back Button (Icon Only - Single Step Back) when inside Shelf or FileShare subfolder */}
        {(isInShelf || isFileShareSubfolder) && (
          <button 
            type="button"
            onClick={() => {
              const stepEvent = new CustomEvent('smartshare:navigate_back_one_step', {
                detail: { handled: false },
              });
              window.dispatchEvent(stepEvent);
            }}
            style={{
              background: 'rgba(59, 130, 246, 0.08)', 
              border: '1px solid #bfdbfe', 
              padding: '0.5rem 0.1rem', 
              borderRadius: '16px',
              display: 'flex', 
              flexDirection: 'column', 
              alignItems: 'center', 
              justifyContent: 'center', 
              cursor: 'pointer',
              color: '#1d4ed8',
              minWidth: '36px', 
              transition: 'all 0.2s', 
              boxShadow: '0 1px 3px rgba(59, 130, 246, 0.1)'
            }}
            title="חזור אחורה"
          >
            <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>↩️</span>
          </button>
        )}

        {isInShelf ? (
          <>
            {/* When INSIDE a Topic/Shelf: Toggle between Timeline (if enabled) and Warehouse */}
            {showVaultTimeline && (
              <button 
                onClick={() => {
                  setShelfSubTab('timeline');
                  window.dispatchEvent(new CustomEvent('smartshare:switch_shelf_subtab', { detail: 'timeline' }));
                }}
                style={{
                  background: shelfSubTab === 'timeline' ? 'rgba(59, 130, 246, 0.15)' : 'transparent', 
                  border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer',
                  color: shelfSubTab === 'timeline' ? '#2563eb' : '#64748b',
                  minWidth: '45px', transition: 'all 0.2s', boxShadow: shelfSubTab === 'timeline' ? '0 2px 8px rgba(59,130,246,0.1)' : 'none'
                }}
              >
                <span style={{ fontSize: '1.2rem' }}>⏱️</span>
                <span style={{ fontSize: '0.65rem', fontWeight: shelfSubTab === 'timeline' ? '800' : '600' }}>ציר זמן</span>
              </button>
            )}

            <button 
              onClick={() => {
                setShelfSubTab('vault');
                window.dispatchEvent(new CustomEvent('smartshare:switch_shelf_subtab', { detail: 'vault' }));
              }}
              style={{
                background: (shelfSubTab === 'vault' || !showVaultTimeline) ? 'rgba(59, 130, 246, 0.15)' : 'transparent', 
                border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer',
                color: (shelfSubTab === 'vault' || !showVaultTimeline) ? '#2563eb' : '#64748b',
                minWidth: '45px', transition: 'all 0.2s', boxShadow: (shelfSubTab === 'vault' || !showVaultTimeline) ? '0 2px 8px rgba(59,130,246,0.1)' : 'none'
              }}
            >
              <span style={{ fontSize: '1.2rem' }}>📁</span>
              <span style={{ fontSize: '0.65rem', fontWeight: (shelfSubTab === 'vault' || !showVaultTimeline) ? '800' : '600' }}>מחסן</span>
            </button>
          </>
        ) : (
          <>
            {/* When OUTSIDE in main space: Summary, Expenses, Topics */}
            {hasFinance && (
              <>
                <button 
                  onClick={() => setActiveTab && setActiveTab('summary')}
                  style={{
                    background: isSummaryActive ? 'rgba(59, 130, 246, 0.15)' : 'transparent', 
                    border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer',
                    color: isSummaryActive ? '#2563eb' : '#64748b',
                    minWidth: '45px', transition: 'all 0.2s', boxShadow: isSummaryActive ? '0 2px 8px rgba(59,130,246,0.1)' : 'none'
                  }}
                >
                  <span style={{ fontSize: '1.2rem' }}>📊</span>
                  <span style={{ fontSize: '0.65rem', fontWeight: isSummaryActive ? '800' : '600' }}>ראשי</span>
                </button>

                <button 
                  onClick={() => setActiveTab && setActiveTab('transactions')}
                  style={{
                    background: activeTab === 'transactions' ? 'rgba(59, 130, 246, 0.15)' : 'transparent', 
                    border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer',
                    color: activeTab === 'transactions' ? '#2563eb' : '#64748b',
                    minWidth: '45px', transition: 'all 0.2s', boxShadow: activeTab === 'transactions' ? '0 2px 8px rgba(59,130,246,0.1)' : 'none'
                  }}
                >
                  <span style={{ fontSize: '1.2rem' }}>🧾</span>
                  <span style={{ fontSize: '0.65rem', fontWeight: activeTab === 'transactions' ? '800' : '600' }}>הוצאות</span>
                </button>
              </>
            )}

            {hasVault && (
              <button 
                onClick={() => {
                  setActiveTab && setActiveTab('shelves');
                }}
                style={{
                  background: isShelvesActive ? 'rgba(59, 130, 246, 0.15)' : 'transparent', 
                  border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer',
                  color: isShelvesActive ? '#2563eb' : '#64748b',
                  minWidth: '45px', transition: 'all 0.2s', boxShadow: isShelvesActive ? '0 2px 8px rgba(59,130,246,0.1)' : 'none'
                }}
              >
                <span style={{ fontSize: '1.2rem' }}>🗂️</span>
                <span style={{ fontSize: '0.65rem', fontWeight: isShelvesActive ? '800' : '600' }}>מסמכים</span>
              </button>
            )}
          </>
        )}
      </div>
      {/* Center Main Action */}
      <div style={{ position: 'relative', marginTop: '-2.5rem', display: 'flex', justifyContent: 'center', flex: 0, zIndex: 10 }}>
        {(isCalendarActive || hasScanner) && (
          <div style={{
            position: 'absolute',
            top: '0.1rem',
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
        )}
        {isCalendarActive ? (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_quick_add'))}
            style={{
              position: 'relative', zIndex: 2,
              background: 'linear-gradient(135deg, #4f46e5, #2563eb)', border: 'none', padding: '0.75rem', borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
              color: 'white', boxShadow: '0 8px 20px rgba(79, 70, 229, 0.42)',
              width: '60px', height: '60px', transition: 'transform 0.2s', flexShrink: 0,
              fontSize: '1.85rem', fontWeight: 900, lineHeight: 1
            }}
            title="הוסף משימה, פגישה או הערה ליום"
          >
            +
          </button>
        ) : hasScanner && (
           <button 
             onClick={() => {
               if (isInShelf && activeShelfId) {
                 window.dispatchEvent(new CustomEvent('smartshare:open_scanner_event', {
                   detail: { shelfId: activeShelfId, folderId: activeFolderId, mode: 'camera' }
                 }));
                 return;
               }
               const cat = (activeTab === 'documents' || activeTab === 'shelves' || activeTab === 'fileshare' || isVaultTab || !hasFinance) 
                 ? 'document' 
                 : (activeTab === 'inbox' ? 'document' : 'receipt');
               onOpenScanner('camera', cat);
             }}
             style={{
               position: 'relative', zIndex: 2,
               background: 'var(--primary)', border: 'none', padding: '0.75rem', borderRadius: '50%',
               display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
               color: 'white', boxShadow: '0 8px 20px rgba(59, 130, 246, 0.4)',
               width: '60px', height: '60px', transition: 'transform 0.2s', flexShrink: 0
             }}
           >
             <span style={{ fontSize: '1.6rem' }}>📸</span>
           </button>
        )}
      </div>

      {/* Left side (RTL End) - Context-Aware Actions */}
      <div style={{ display: 'flex', gap: '0.1rem', paddingLeft: '0.1rem', flex: 1, justifyContent: 'space-evenly' }}>
        {isCalendarActive ? (
          <div style={{ display: 'flex', gap: '0.1rem', flex: 1, width: '100%', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_open_layers'))}
              style={{ background: 'transparent', border: 'none', padding: '0.45rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.18rem', cursor: 'pointer', color: '#4f46e5', minWidth: '42px', flex: 1 }}
              title="בחר שכבות יומן (אישי + מרחבים)"
            >
              <span style={{ fontSize: '1.2rem' }}>📚</span>
              <span style={{ fontSize: '0.62rem', fontWeight: 800, textAlign: 'center', lineHeight: 1.1 }}>שכבות</span>
            </button>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_toggle_swap'))}
              style={{ background: 'transparent', border: 'none', padding: '0.45rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.18rem', cursor: 'pointer', color: '#0284c7', minWidth: '42px', flex: 1 }}
              title="החלפת ימים ויזואלית על הלוח"
            >
              <span style={{ fontSize: '1.2rem' }}>🔄</span>
              <span style={{ fontSize: '0.62rem', fontWeight: 800, textAlign: 'center', lineHeight: 1.1 }}>החלף יום</span>
            </button>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('smartshare:calendar_open_settings'))}
              style={{ background: 'transparent', border: 'none', padding: '0.45rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.18rem', cursor: 'pointer', color: '#334155', minWidth: '42px', flex: 1 }}
              title="הגדרות לוח השנה, חוגים והחלפות"
            >
              <span style={{ fontSize: '1.2rem' }}>⚙️</span>
              <span style={{ fontSize: '0.62rem', fontWeight: 800, textAlign: 'center', lineHeight: 1.1 }}>הגדרות</span>
            </button>
          </div>
        ) : hasFinance && effectiveTab !== 'documents' && effectiveTab !== 'shelves' && effectiveTab !== 'fileshare' ? (
          <>
            <button 
              onClick={() => setActiveTab && setActiveTab('inbox')}
              style={{
                background: effectiveTab === 'inbox' ? 'rgba(59, 130, 246, 0.15)' : 'transparent', 
                border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer',
                color: effectiveTab === 'inbox' ? '#2563eb' : '#64748b',
                minWidth: '45px', transition: 'all 0.2s', boxShadow: effectiveTab === 'inbox' ? '0 2px 8px rgba(59,130,246,0.1)' : 'none', flex: 1
              }}
            >
              <span style={{ fontSize: '1.2rem' }}>📥</span>
              <span style={{ fontSize: '0.6rem', fontWeight: effectiveTab === 'inbox' ? '800' : '600', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '60px' }}>מחסן חשבוניות</span>
            </button>

            <button 
              onClick={() => onOpenScanner('upload', 'receipt')}
              style={{
                background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer',
                color: 'var(--text-secondary)', minWidth: '45px', transition: 'all 0.2s', flex: 1
              }}
            >
              <span style={{ fontSize: '1.2rem' }}>📄</span>
              <span style={{ fontSize: '0.6rem', fontWeight: '600', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '60px' }}>ייבוא חשבונית</span>
            </button>

            <button 
              onClick={onAddExpense}
              style={{
                background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer',
                color: 'var(--text-secondary)', minWidth: '45px', transition: 'all 0.2s', flex: 1
              }}
            >
              <span style={{ fontSize: '1.2rem' }}>💳</span>
              <span style={{ fontSize: '0.6rem', fontWeight: '600', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '60px' }}>הוצאה ידנית</span>
            </button>
          </>
        ) : (
          <>
            {/* When hasFileShare is active - Context-aware actions: Incoming Submissions vs My Files */}
            {hasFileShare && (effectiveTab === 'fileshare' || (!hasFinance && (!hasVault || !isInShelf))) && (
              isFileshareIncoming ? (
                <div style={{ display: 'flex', gap: '0.1rem', flex: 1, width: '100%', alignItems: 'center' }}>
                  <button
                    onClick={() => window.dispatchEvent(new CustomEvent('smartshare:fileshare_open_share_hub'))}
                    style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#4f46e5', minWidth: '42px', transition: 'all 0.2s', flex: 1 }}
                    title="מעקב שיתופים ונמענים"
                  >
                    <span style={{ fontSize: '1.2rem' }}>🔗</span>
                    <span style={{ fontSize: '0.6rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '58px' }}>שיתופים</span>
                  </button>

                  <button
                    onClick={() => window.dispatchEvent(new CustomEvent('smartshare:fileshare_open_guest_inbox'))}
                    style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#059669', minWidth: '42px', transition: 'all 0.2s', flex: 1 }}
                    title="הודעות מספקים ואורחים"
                  >
                    <span style={{ fontSize: '1.2rem' }}>💬</span>
                    <span style={{ fontSize: '0.6rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '58px' }}>הודעות</span>
                  </button>

                  <button
                    onClick={() => window.dispatchEvent(new CustomEvent('smartshare:fileshare_switch_my_files'))}
                    style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#0284c7', minWidth: '42px', transition: 'all 0.2s', flex: 1 }}
                    title="חזרה לקבצים שלי"
                  >
                    <span style={{ fontSize: '1.2rem' }}>📂</span>
                    <span style={{ fontSize: '0.6rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '58px' }}>הקבצים שלי</span>
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: '0.1rem', flex: 1, width: '100%', alignItems: 'center' }}>
                  <button 
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent('smartshare:fileshare_add_folder'));
                      window.dispatchEvent(new CustomEvent('smartshare:add_folder'));
                    }} 
                    style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#0284c7', minWidth: '42px', transition: 'all 0.2s', flex: 1 }}
                    title="צור תיקייה חדשה"
                  >
                    <span style={{ fontSize: '1.2rem' }}>📁⁺</span>
                    <span style={{ fontSize: '0.6rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '55px' }}>תיקייה</span>
                  </button>

                  <button 
                    onClick={() => window.dispatchEvent(new CustomEvent('smartshare:fileshare_upload'))} 
                    style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#2563eb', minWidth: '42px', transition: 'all 0.2s', flex: 1 }}
                    title="העלה קובץ חדש מהמכשיר"
                  >
                    <span style={{ fontSize: '1.2rem' }}>📤</span>
                    <span style={{ fontSize: '0.6rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '55px' }}>העלאה</span>
                  </button>

                  <button 
                    onClick={() => window.dispatchEvent(new CustomEvent('smartshare:fileshare_import'))} 
                    style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#7c3aed', minWidth: '42px', transition: 'all 0.2s', flex: 1 }}
                    title="ייבא קובץ קיים ממרחב אחר (ללא שכפול נפח)"
                  >
                    <span style={{ fontSize: '1.2rem' }}>📥</span>
                    <span style={{ fontSize: '0.6rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '55px' }}>ייבוא</span>
                  </button>
                </div>
              )
            )}

            {hasPartners && !(hasFileShare && (effectiveTab === 'fileshare' || (!hasFinance && (!hasVault || !isInShelf)))) && !(hasVault && isInShelf) && (
              <button 
                onClick={hasActivePartners ? onOpenPartners : onOpenInvite}
                style={{
                  background: 'transparent', 
                  border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer',
                  color: '#64748b',
                  minWidth: '45px', transition: 'all 0.2s', flex: 1
                }}
              >
                <span style={{ fontSize: '1.2rem', position: 'relative' }}>
                  👥
                  {hasActivePartners && partnersCount && partnersCount > 0 ? (
                    <span style={{ position: 'absolute', top: '-2px', right: '-8px', background: 'var(--primary)', color: 'white', borderRadius: '50%', fontSize: '0.6rem', width: '16px', height: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>{partnersCount}</span>
                  ) : null}
                </span>
                <span style={{ fontSize: '0.6rem', fontWeight: '600', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '60px' }}>
                  {hasActivePartners ? 'שותפים' : 'הזמן שותף'}
                </span>
              </button>
            )}

            {/* When viewing Vault Shelves (works BOTH in Documents-only spaces AND spaces with Finance + Vault!) */}
            {hasVault && !isInShelf && (effectiveTab === 'shelves' || effectiveTab === 'documents') && (
              <div style={{ display: 'flex', gap: '0.1rem', flex: 1, width: '100%', alignItems: 'center' }}>
                <button 
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('smartshare:open_new_shelf_prompt'));
                  }} 
                  style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#2563eb', minWidth: '42px', transition: 'all 0.2s', flex: 1 }}
                  title="צור נושא / מדף חדש"
                >
                  <span style={{ fontSize: '1.2rem' }}>🗂️⁺</span>
                  <span style={{ fontSize: '0.6rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '55px' }}>נושא חדש</span>
                </button>

                <button 
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('smartshare:vault_import'));
                  }} 
                  style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#7c3aed', minWidth: '42px', transition: 'all 0.2s', flex: 1 }}
                  title="ייבא מסמך ממרחב אחר (ללא שכפול נפח)"
                >
                  <span style={{ fontSize: '1.2rem' }}>📥</span>
                  <span style={{ fontSize: '0.6rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '55px' }}>ייבוא</span>
                </button>
              </div>
            )}

            {/* When INSIDE Vault Shelf: Timeline mode gets Add Station + Sort; Vault mode gets Folder/Upload/Import */}
            {hasVault && isInShelf && effectiveTab !== 'fileshare' && (
              shelfSubTab === 'timeline' ? (
                <div style={{ display: 'flex', gap: '0.15rem', flex: 1, width: '100%', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent('smartshare:add_station'));
                    }}
                    style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#4f46e5', minWidth: '48px', transition: 'all 0.2s', flex: 1.2 }}
                    title="הוסף תחנה / אירוע חדש בציר הזמן"
                  >
                    <span style={{ fontSize: '1.25rem' }}>➕</span>
                    <span style={{ fontSize: '0.62rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '64px' }}>אירוע חדש</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent('smartshare:toggle_timeline_sort'));
                    }}
                    style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#475569', minWidth: '48px', transition: 'all 0.2s', flex: 1 }}
                    title="החלף סדר מיון (מהחדש לישן / מהישן לחדש)"
                  >
                    <span style={{ fontSize: '1.2rem' }}>{timelineSortOrder === 'desc' ? '⬇️' : '⬆️'}</span>
                    <span style={{ fontSize: '0.62rem', fontWeight: '700', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '64px' }}>
                      {timelineSortOrder === 'desc' ? 'מהחדש' : 'מהישן'}
                    </span>
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: '0.1rem', flex: 1, width: '100%', alignItems: 'center' }}>
                  <button 
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent('smartshare:add_folder'));
                    }} 
                    style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#0284c7', minWidth: '38px', transition: 'all 0.2s', flex: 1 }}
                    title="צור תיקייה חדשה בתוך הנושא"
                  >
                    <span style={{ fontSize: '1.2rem' }}>📁⁺</span>
                    <span style={{ fontSize: '0.6rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '50px' }}>תיקייה</span>
                  </button>

                  <button 
                    onClick={() => {
                      fileInputRef.current?.click();
                    }} 
                    style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#2563eb', minWidth: '38px', transition: 'all 0.2s', flex: 1 }}
                    title="העלה קובץ מהמכשיר"
                  >
                    <span style={{ fontSize: '1.2rem' }}>📤</span>
                    <span style={{ fontSize: '0.6rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '50px' }}>העלאה</span>
                  </button>

                  <button 
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent('smartshare:vault_import'));
                    }} 
                    style={{ background: 'transparent', border: 'none', padding: '0.5rem 0.1rem', borderRadius: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'pointer', color: '#7c3aed', minWidth: '38px', transition: 'all 0.2s', flex: 1 }}
                    title="ייבא מסמך ממרחב אחר (ללא שכפול נפח)"
                  >
                    <span style={{ fontSize: '1.2rem' }}>📥</span>
                    <span style={{ fontSize: '0.6rem', fontWeight: '800', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'normal', maxWidth: '50px' }}>ייבוא</span>
                  </button>
                </div>
              )
            )}
          </>
        )}

      </div>
    </div>
  , document.body);
}
