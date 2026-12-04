'use client';

import React, { useEffect, useRef, useState } from 'react';
import { uploadBlobToStorage, uploadImageToStorage } from '@/lib/firebase';
import { compressImage } from '@/utils/imageOptimizer';
import {
  sendContractMessage,
  subscribeContractMessages,
} from '@/services/contractLedgerService';
import type { ContractLedgerMessage } from '@/types/contractLedger';

interface ContractMessagesPanelProps {
  spaceId: string;
  ledgerId: string;
  senderRole: 'owner' | 'counterparty';
  senderId: string;
  senderName: string;
  counterpartyLabel: string;
  onOpenAttachment: (doc: { url: string; title: string }) => void;
  onCountChange?: (count: number) => void;
}

/**
 * DRY Single Source of Truth: Bidirectional Timestamped Messages & Document Thread.
 * Shared between Landlord/Space Owner (`ContractLedgerDetailModal`) and External Tenant/Counterparty (`/contract/[code]`).
 * Zero Base64: all image/PDF attachments upload via compressed WebP or Native Blob (`uploadBlobToStorage`).
 */
export const ContractMessagesPanel: React.FC<ContractMessagesPanelProps> = ({
  spaceId,
  ledgerId,
  senderRole,
  senderId,
  senderName,
  counterpartyLabel,
  onOpenAttachment,
  onCountChange,
}) => {
  const [messages, setMessages] = useState<ContractLedgerMessage[]>([]);
  const [text, setText] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsub = subscribeContractMessages(spaceId, ledgerId, (list) => {
      setMessages(list);
      onCountChange?.(list.length);
    });
    return unsub;
  }, [spaceId, ledgerId, onCountChange]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !pendingFile) return;
    setSending(true);
    setErrMsg(null);
    try {
      let attachmentUrl: string | undefined;
      let attachmentName: string | undefined;
      let attachmentType: 'image' | 'pdf' | 'file' | undefined;

      if (pendingFile) {
        const folder = `vault/${spaceId}/contracts/${ledgerId}/messages`;
        attachmentName = pendingFile.name;
        if (pendingFile.type.startsWith('image/')) {
          const webp = await compressImage(pendingFile, 1600, 1600, 0.84);
          attachmentUrl = await uploadImageToStorage(webp, `${folder}/${Date.now()}.webp`);
          attachmentType = 'image';
        } else {
          const ext = pendingFile.name.split('.').pop()?.toLowerCase() || 'pdf';
          attachmentUrl = await uploadBlobToStorage(
            pendingFile,
            `${folder}/${Date.now()}.${ext}`,
            undefined,
            pendingFile.name
          );
          attachmentType = ext === 'pdf' || pendingFile.type === 'application/pdf' ? 'pdf' : 'file';
        }
      }

      await sendContractMessage(spaceId, ledgerId, {
        senderRole,
        senderId,
        senderName,
        text: text.trim(),
        ...(attachmentUrl ? { attachmentUrl, attachmentName, attachmentType } : {}),
      });

      setText('');
      setPendingFile(null);
    } catch (err: any) {
      setErrMsg(err?.message || 'שגיאה בשליחת ההודעה.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', minHeight: '280px' }}>
      {/* Messages Thread */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
          maxHeight: '340px',
          overflowY: 'auto',
          padding: '0.55rem',
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '14px',
        }}
      >
        {messages.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '1.6rem 0.8rem', color: '#64748b', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem' }}>
            <div style={{ fontSize: '1.8rem' }}>💬</div>
            <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>
              ערוץ הודעות ותיעוד מול {counterpartyLabel}
            </div>
            <div style={{ fontSize: '0.74rem', lineHeight: 1.5, maxWidth: '300px' }}>
              השאר כאן הודעות, בקשות תחזוקה, קריאות מונים או מסמכים חתומים. הכל נשמר עם חותמת זמן וגלוי לשני הצדדים.
            </div>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.senderRole === senderRole;
            const dt = new Date(m.createdAt);
            const timeLabel = Number.isNaN(dt.getTime())
              ? ''
              : `${dt.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' })} • ${dt.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`;

            return (
              <div
                key={m.id}
                style={{
                  alignSelf: isMine ? 'flex-start' : 'flex-end',
                  maxWidth: '86%',
                  background: isMine
                    ? 'linear-gradient(135deg, #4f46e5, #2563eb)'
                    : '#ffffff',
                  color: isMine ? '#ffffff' : '#0f172a',
                  border: isMine ? 'none' : '1px solid #e2e8f0',
                  borderRadius: isMine ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                  padding: '0.55rem 0.75rem',
                  boxShadow: '0 2px 6px rgba(15, 23, 42, 0.06)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.3rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    fontSize: '0.67rem',
                    fontWeight: 800,
                    opacity: isMine ? 0.9 : 0.72,
                  }}
                >
                  <span>
                    {m.senderRole === 'owner' ? '🏠 ' : '👤 '}
                    {m.senderName}
                  </span>
                  <span dir="ltr">{timeLabel}</span>
                </div>

                {m.text && (
                  <div style={{ fontSize: '0.82rem', lineHeight: 1.48, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {m.text}
                  </div>
                )}

                {m.attachmentUrl && (
                  m.attachmentType === 'image' ? (
                    <button
                      type="button"
                      onClick={() => onOpenAttachment({ url: m.attachmentUrl!, title: m.attachmentName || 'תמונה מצורפת' })}
                      style={{ border: 'none', padding: 0, background: 'transparent', cursor: 'pointer', borderRadius: '9px', overflow: 'hidden', marginTop: '2px' }}
                    >
                      <img
                        src={m.attachmentUrl}
                        alt={m.attachmentName || 'קובץ מצורף'}
                        style={{ maxWidth: '100%', maxHeight: '170px', borderRadius: '9px', display: 'block', objectFit: 'cover' }}
                      />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenAttachment({ url: m.attachmentUrl!, title: m.attachmentName || 'מסמך מצורף' })}
                      style={{
                        border: isMine ? '1px solid rgba(255,255,255,0.35)' : '1px solid #cbd5e1',
                        background: isMine ? 'rgba(255,255,255,0.16)' : '#f8fafc',
                        color: isMine ? '#ffffff' : '#1e40af',
                        borderRadius: '9px',
                        padding: '0.4rem 0.6rem',
                        fontSize: '0.74rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        textAlign: 'right',
                      }}
                    >
                      📎 {m.attachmentName || 'צפה במסמך המצורף'} ↗
                    </button>
                  )
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Pending Attachment Preview */}
      {pendingFile && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.4rem',
            background: '#eef2ff',
            border: '1px solid #c7d2fe',
            borderRadius: '10px',
            padding: '0.4rem 0.65rem',
            fontSize: '0.74rem',
            fontWeight: 800,
            color: '#3730a3',
          }}
        >
          <span>📎 {pendingFile.name}</span>
          <button
            type="button"
            onClick={() => setPendingFile(null)}
            style={{ border: 'none', background: 'transparent', color: '#dc2626', fontWeight: 900, cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {errMsg && (
        <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#991b1b', background: '#fee2e2', padding: '0.4rem 0.6rem', borderRadius: '8px' }}>
          ⚠️ {errMsg}
        </div>
      )}

      {/* Composer Bar */}
      <form
        onSubmit={handleSend}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.4rem',
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf,.pdf,.doc,.docx"
          style={{ display: 'none' }}
          onChange={(e) => {
            setPendingFile(e.target.files?.[0] || null);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="צרף תמונה או מסמך PDF"
          style={{
            width: '38px',
            height: '38px',
            borderRadius: '11px',
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            fontSize: '1.05rem',
            cursor: 'pointer',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          📎
        </button>
        <input
          type="text"
          placeholder="כתוב הודעה או תיעוד..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{
            flex: 1,
            minWidth: 0,
            boxSizing: 'border-box',
            padding: '0.55rem 0.75rem',
            borderRadius: '11px',
            border: '1px solid #cbd5e1',
            fontSize: '0.82rem',
            background: '#ffffff',
          }}
        />
        <button
          type="submit"
          disabled={sending || (!text.trim() && !pendingFile)}
          style={{
            border: 'none',
            borderRadius: '11px',
            padding: '0.55rem 0.9rem',
            background: !text.trim() && !pendingFile ? '#cbd5e1' : 'linear-gradient(135deg, #4f46e5, #2563eb)',
            color: '#ffffff',
            fontSize: '0.8rem',
            fontWeight: 900,
            cursor: sending ? 'wait' : 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {sending ? '⏳' : 'שלח'}
        </button>
      </form>
    </div>
  );
};
