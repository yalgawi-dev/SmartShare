'use client';

import React, { useEffect, useState } from 'react';

interface VaultDockActionsProps {
  onOpenScanner: (mode: 'camera' | 'upload', category: 'receipt' | 'document') => void;
  onSmartAddFolder: () => void;
  primaryButtonStyle: React.CSSProperties;
  secondaryButtonStyle: React.CSSProperties;
}

/**
 * Single Source of Truth for Vault / Documents Floating Action Dock buttons
 * across ALL Flagship Space shells (Co-Parenting, Rental, Finance).
 * Tracks live Vault hierarchy state (`smartshare:shelf_opened` / `smartshare:shelf_closed` /
 * `smartshare:hierarchy_state`) and always triggers the unified context-aware
 * `smartshare:vault_smart_add_folder` action inside `DocumentsWidget`.
 */
export const VaultDockActions: React.FC<VaultDockActionsProps> = ({
  onOpenScanner,
  onSmartAddFolder,
  primaryButtonStyle,
  secondaryButtonStyle,
}) => {
  const [isInShelf, setIsInShelf] = useState(false);

  useEffect(() => {
    const handleOpen = () => setIsInShelf(true);
    const handleClose = () => setIsInShelf(false);
    const handleHierarchy = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail && 'shelfId' in detail) {
        setIsInShelf(Boolean(detail.shelfId));
      }
    };

    window.addEventListener('smartshare:shelf_opened', handleOpen);
    window.addEventListener('smartshare:shelf_closed', handleClose);
    window.addEventListener('smartshare:hierarchy_state', handleHierarchy);
    window.dispatchEvent(new CustomEvent('smartshare:request_hierarchy_state'));
    return () => {
      window.removeEventListener('smartshare:shelf_opened', handleOpen);
      window.removeEventListener('smartshare:shelf_closed', handleClose);
      window.removeEventListener('smartshare:hierarchy_state', handleHierarchy);
    };
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => onOpenScanner('camera', 'document')}
        style={primaryButtonStyle}
      >
        <span>📷</span>
        <span>סרוק מסמך</span>
      </button>
      <button
        type="button"
        onClick={() => onOpenScanner('upload', 'document')}
        style={secondaryButtonStyle}
      >
        <span>📥</span>
        <span>ייבוא</span>
      </button>
      <button
        type="button"
        onClick={onSmartAddFolder}
        style={secondaryButtonStyle}
        title={isInShelf ? 'צור תיקייה חדשה במיקום הנוכחי' : 'צור נושא / תיקייה ראשית חדשה'}
      >
        <span style={{ fontSize: '1.05rem', fontWeight: 900, lineHeight: 1 }}>+</span>
        <span>{isInShelf ? 'תיקייה' : 'נושא חדש'}</span>
      </button>
    </>
  );
};
