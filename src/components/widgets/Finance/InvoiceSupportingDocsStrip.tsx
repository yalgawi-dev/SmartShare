'use client';

import React, { useRef, useState } from 'react';
import { uploadBlobToStorage } from '@/lib/firebase';
import type { InvoiceSupportingDoc } from '@/app/context/SpacesContext';

interface InvoiceSupportingDocsStripProps {
  spaceId: string;
  invoiceId?: string;
  docs: InvoiceSupportingDoc[];
  uploadedByName?: string;
  onChangeDocs: (next: InvoiceSupportingDoc[]) => void;
  onPreviewDoc?: (doc: InvoiceSupportingDoc) => void;
  compact?: boolean;
}

const KIND_OPTIONS: Array<{ id: NonNullable<InvoiceSupportingDoc['kind']>; label: string; icon: string }> = [
  { id: 'bank_transfer', label: 'אישור העברה', icon: '🏦' },
  { id: 'delivery_note', label: 'תעודת משלוח', icon: '📦' },
  { id: 'other', label: 'אסמכתא אחרת', icon: '📄' },
];

/**
 * DRY Single Source of Truth (Rules 2, 4, 16, 21):
 * Supporting documents attached to an expense (e.g. bank transfer confirmation, Bit screenshot, delivery note).
 * Strictly transparent to:
 * - Financial calculations & partner settlement
 * - Excel & Accountant ZIP exports
 * - Official missing-invoice orange warning triangle (stays active until a real Tax Invoice is uploaded!)
 * Zero Base64: uploads native Binary Blobs directly via `uploadBlobToStorage` with real cloud progress %.
 */
export const InvoiceSupportingDocsStrip: React.FC<InvoiceSupportingDocsStripProps> = ({
  spaceId,
  invoiceId,
  docs,
  uploadedByName,
  onChangeDocs,
  onPreviewDoc,
  compact = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedKind, setSelectedKind] = useState<NonNullable<InvoiceSupportingDoc['kind']>>('bank_transfer');
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    setErrorMsg(null);
    setUploadPercent(0);
    const kindMeta = KIND_OPTIONS.find((k) => k.id === selectedKind) || KIND_OPTIONS[0];
    const added: InvoiceSupportingDoc[] = [];

    try {
      for (const file of files) {
        const cleanName = file.name.replace(/\.[^/.]+$/, '').trim();
        const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
        const storagePath = `supporting_docs/${spaceId}/${invoiceId || 'draft'}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
        const url = await uploadBlobToStorage(
          file,
          storagePath,
          (pct) => setUploadPercent(pct),
          `${kindMeta.label}${cleanName ? ` — ${cleanName}` : ''}`
        );

        added.push({
          id: `sup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          url,
          title: cleanName ? `${kindMeta.label} (${cleanName})` : kindMeta.label,
          kind: selectedKind,
          mimeType: file.type || undefined,
          uploadedAt: new Date().toISOString(),
          uploadedBy: uploadedByName,
        });
      }
      onChangeDocs([...docs, ...added]);
    } catch (err: any) {
      console.error('[SupportingDocs] upload failed:', err);
      setErrorMsg('שגיאה בהעלאת המסמך הנלווה. נסה שוב.');
    } finally {
      setUploadPercent(null);
    }
  };

  const handleUpdateDocKind = (docId: string, nextKind: NonNullable<InvoiceSupportingDoc['kind']>) => {
    const nextMeta = KIND_OPTIONS.find((k) => k.id === nextKind) || KIND_OPTIONS[0];
    const updated = docs.map((d) => {
      if (d.id !== docId) return d;
      const oldPrefixes = KIND_OPTIONS.map((k) => k.label);
      let nextTitle = d.title || nextMeta.label;
      let replaced = false;
      for (const pref of oldPrefixes) {
        if (nextTitle.startsWith(pref)) {
          nextTitle = `${nextMeta.label}${nextTitle.slice(pref.length)}`;
          replaced = true;
          break;
        }
      }
      if (!replaced) {
        nextTitle = `${nextMeta.label} (${nextTitle})`;
      }
      return { ...d, kind: nextKind, title: nextTitle };
    });
    onChangeDocs(updated);
  };

  const handleOpenDoc = (doc: InvoiceSupportingDoc) => {
    if (onPreviewDoc) {
      onPreviewDoc(doc);
      return;
    }
    if (typeof window !== 'undefined') {
      window.open(doc.url, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      dir="rtl"
      onClick={(e) => e.stopPropagation()}
      style={{
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        boxSizing: 'border-box',
        overflow: 'hidden',
        background: '#f8fafc',
        border: '1px solid #cbd5e1',
        borderRadius: '13px',
        padding: compact ? '0.62rem 0.72rem' : '0.72rem 0.85rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.48rem',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,application/pdf,.pdf"
        onChange={handleFilePick}
        style={{ display: 'none' }}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <span style={{ fontSize: '0.9rem' }}>🏦</span>
          <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a' }}>
            מסמכים נלווים / אישורי העברה {docs.length > 0 ? `(${docs.length})` : ''}
          </span>
        </div>
        <button
          type="button"
          disabled={uploadPercent !== null}
          onClick={() => fileInputRef.current?.click()}
          style={{
            border: '1px solid #94a3b8',
            background: '#ffffff',
            color: '#0f172a',
            borderRadius: '999px',
            padding: '0.26rem 0.65rem',
            fontSize: '0.72rem',
            fontWeight: 800,
            cursor: uploadPercent !== null ? 'wait' : 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {uploadPercent !== null ? `☁️ ${uploadPercent}%` : '+ צרף אסמכתא'}
        </button>
      </div>

      {/* Kind Quick Selector — Crisp 3-Column Mobile Grid (Zero ellipsis clipping, also updates single existing doc!) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.3rem', width: '100%' }}>
        {KIND_OPTIONS.map((opt) => {
          const active = docs.length === 1 ? (docs[0].kind || 'bank_transfer') === opt.id : selectedKind === opt.id;
          const shortLabel = opt.id === 'bank_transfer' ? 'העברה' : opt.id === 'delivery_note' ? 'משלוח' : 'אסמכתא';
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setSelectedKind(opt.id);
                if (docs.length === 1 && docs[0].kind !== opt.id) {
                  handleUpdateDocKind(docs[0].id, opt.id);
                }
              }}
              style={{
                border: active ? '1.5px solid #0284c7' : '1px solid #e2e8f0',
                background: active ? '#e0f2fe' : '#ffffff',
                color: active ? '#0369a1' : '#475569',
                borderRadius: '999px',
                padding: '4px 6px',
                fontSize: '0.72rem',
                fontWeight: 800,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                textAlign: 'center',
              }}
            >
              {opt.icon} {shortLabel}
            </button>
          );
        })}
      </div>

      {uploadPercent !== null && (
        <div style={{ width: '100%', height: '5px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
          <div style={{ width: `${Math.max(8, uploadPercent)}%`, height: '100%', background: '#0284c7', transition: 'width 0.15s ease' }} />
        </div>
      )}

      {errorMsg && (
        <div style={{ fontSize: '0.72rem', color: '#dc2626', fontWeight: 800 }}>⚠️ {errorMsg}</div>
      )}

      {docs.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
          {docs.map((doc) => {
            const icon = KIND_OPTIONS.find((k) => k.id === doc.kind)?.icon || '📄';
            const confirming = confirmDeleteId === doc.id;
            return (
              <div
                key={doc.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.4rem',
                  width: '100%',
                  maxWidth: '100%',
                  minWidth: 0,
                  boxSizing: 'border-box',
                  overflow: 'hidden',
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '0.4rem 0.55rem',
                }}
              >
                <button
                  type="button"
                  onClick={() => handleOpenDoc(doc)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    minWidth: 0,
                    flex: 1,
                    textAlign: 'right',
                    cursor: 'pointer',
                    color: '#0369a1',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                  }}
                >
                  <span>{icon}</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {doc.title}
                  </span>
                </button>
                {confirming ? (
                  <div style={{ display: 'flex', gap: '0.25rem', flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeDocs(docs.filter((d) => d.id !== doc.id));
                        setConfirmDeleteId(null);
                      }}
                      style={{
                        border: 'none',
                        borderRadius: '7px',
                        padding: '2px 7px',
                        background: '#dc2626',
                        color: '#ffffff',
                        fontSize: '0.67rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      מחק
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      style={{
                        border: '1px solid #cbd5e1',
                        borderRadius: '7px',
                        padding: '2px 6px',
                        background: '#ffffff',
                        color: '#475569',
                        fontSize: '0.67rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      ביטול
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(doc.id)}
                    title="הסר מסמך נלווה"
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: '#94a3b8',
                      fontSize: '0.74rem',
                      cursor: 'pointer',
                      padding: '2px 4px',
                      flexShrink: 0,
                    }}
                  >
                    ✕
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div style={{ fontSize: '0.66rem', color: '#64748b', lineHeight: 1.35 }}>
        שקוף לחישובים, לאקסל ול-ZIP — התראת חוסר החשבונית (⚠️) נשארת פעילה עד צירוף חשבונית מס.
      </div>
    </div>
  );
};
