'use client';

import React, { useEffect, useRef, useState } from 'react';
import { uploadBlobToStorage, uploadImageToStorage } from '@/lib/firebase';
import { compressImage } from '@/utils/imageOptimizer';
import { isVideoFile, uploadAndCompressVideo } from '@/services/videoUploadService';
import {
  sendContractMessage,
  subscribeContractMessages,
  updateContractMessageStatus,
} from '@/services/contractLedgerService';
import type { ContractLedgerMessage } from '@/types/contractLedger';

interface ContractMessagesPanelProps {
  spaceId: string;
  ledgerId: string;
  senderRole: 'owner' | 'counterparty';
  senderId: string;
  senderName: string;
  counterpartyLabel: string;
  onOpenAttachment: (doc: { url: string; title: string; type?: string; thumbnailUrl?: string }) => void;
  onLogIssueAsExpense?: (issueMessage: ContractLedgerMessage) => void;
  onCountChange?: (count: number) => void;
}

const ISSUE_STATUS_META: Record<'open' | 'in_progress' | 'resolved', { label: string; bg: string; color: string; border: string }> = {
  open: { label: '🔴 תקלה פתוחה', bg: '#fef2f2', color: '#991b1b', border: '#fecaca' },
  in_progress: { label: '🟡 בטיפול', bg: '#fffbeb', color: '#92400e', border: '#fde68a' },
  resolved: { label: '✅ טופל', bg: '#ecfdf5', color: '#065f46', border: '#a7f3d0' },
};

/**
 * DRY Single Source of Truth: Bidirectional Timestamped Messages, Fault/Issue Reporting & Document Thread.
 * Shared between Landlord/Space Owner (`ContractLedgerDetailModal`) and External Tenant/Counterparty (`/contract/[code]`).
 * Reuses existing Cloud FFmpeg video compression (`uploadAndCompressVideo`), WebP image optimizer, and Native Blob uploads (Rule 21).
 */
export const ContractMessagesPanel: React.FC<ContractMessagesPanelProps> = ({
  spaceId,
  ledgerId,
  senderRole,
  senderId,
  senderName,
  counterpartyLabel,
  onOpenAttachment,
  onLogIssueAsExpense,
  onCountChange,
}) => {
  const [messages, setMessages] = useState<ContractLedgerMessage[]>([]);
  const [text, setText] = useState('');
  const [isIssueMode, setIsIssueMode] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [uploadStage, setUploadStage] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [sending, setSending] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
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
    setUploadStage(null);
    setUploadPercent(0);
    try {
      let attachmentUrl: string | undefined;
      let attachmentThumbnailUrl: string | undefined;
      let attachmentName: string | undefined;
      let attachmentType: 'image' | 'video' | 'pdf' | 'file' | undefined;

      if (pendingFile) {
        const folder = `vault/${spaceId}/contracts/${ledgerId}/messages`;
        attachmentName = pendingFile.name;

        if (isVideoFile(pendingFile)) {
          // DRY reuse of server-side Cloud FFmpeg video compression engine!
          const vid = await uploadAndCompressVideo(pendingFile, {
            targetFolder: 'vault',
            spaceId,
            fileName: pendingFile.name,
            onStage: (s) => setUploadStage(s),
            onProgress: (p) => setUploadPercent(p),
          });
          attachmentUrl = vid.url;
          attachmentThumbnailUrl = vid.thumbnailUrl;
          attachmentType = 'video';
        } else if (pendingFile.type.startsWith('image/')) {
          setUploadStage('☁️ מכווץ ומעלה תמונה לענן...');
          setUploadPercent(45);
          const webp = await compressImage(pendingFile, 1600, 1600, 0.84);
          attachmentUrl = await uploadImageToStorage(webp, `${folder}/${Date.now()}.webp`, (p) => setUploadPercent(p));
          attachmentThumbnailUrl = attachmentUrl;
          attachmentType = 'image';
        } else {
          setUploadStage('☁️ מעלה קובץ לענן...');
          const ext = pendingFile.name.split('.').pop()?.toLowerCase() || 'pdf';
          attachmentUrl = await uploadBlobToStorage(
            pendingFile,
            `${folder}/${Date.now()}.${ext}`,
            (p) => setUploadPercent(p),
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
        ...(attachmentUrl ? { attachmentUrl, attachmentThumbnailUrl, attachmentName, attachmentType } : {}),
        ...(isIssueMode ? { isIssueReport: true, issueStatus: 'open' as const } : {}),
      });

      setText('');
      setPendingFile(null);
      setIsIssueMode(false);
    } catch (err: any) {
      setErrMsg(err?.message || 'שגיאה בשליחת ההודעה.');
    } finally {
      setSending(false);
      setUploadStage(null);
      setUploadPercent(0);
    }
  };

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', minHeight: '280px' }}>
      {/* Quick Fault / Issue Report Bar (Separate Photo & Video inputs for 100% Android & iOS support!) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '0.35rem' }}>
        <button
          type="button"
          onClick={() => {
            setIsIssueMode(true);
            photoInputRef.current?.click();
          }}
          style={{
            border: isIssueMode ? '1.5px solid #dc2626' : '1px solid #fda4af',
            background: isIssueMode ? '#fee2e2' : '#fff1f2',
            color: '#9f1239',
            borderRadius: '10px',
            padding: '0.45rem 0.5rem',
            fontSize: '0.73rem',
            fontWeight: 900,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          📷 צלם תמונה
        </button>
        <button
          type="button"
          onClick={() => {
            setIsIssueMode(true);
            videoInputRef.current?.click();
          }}
          style={{
            border: '1px solid #f0abfc',
            background: '#fdf4ff',
            color: '#86198f',
            borderRadius: '10px',
            padding: '0.45rem 0.5rem',
            fontSize: '0.73rem',
            fontWeight: 900,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          🎬 צלם / העלה סרטון
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          style={{
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: '#334155',
            borderRadius: '10px',
            padding: '0.45rem 0.6rem',
            fontSize: '0.73rem',
            fontWeight: 800,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          📄 מסמך
        </button>
      </div>

      {/* Live Cloud Upload / FFmpeg Compression Progress */}
      {uploadStage && (
        <div style={{ padding: '0.5rem 0.7rem', background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', fontWeight: 800, color: '#3730a3' }}>
            <span>{uploadStage}</span>
            <span>{uploadPercent}%</span>
          </div>
          <div style={{ height: '5px', background: '#dbeafe', borderRadius: '999px', marginTop: '4px', overflow: 'hidden' }}>
            <div style={{ width: `${uploadPercent}%`, height: '100%', background: '#4f46e5', transition: 'width 0.25s' }} />
          </div>
        </div>
      )}

      {/* Messages Thread */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
          maxHeight: '330px',
          overflowY: 'auto',
          padding: '0.55rem',
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '14px',
        }}
      >
        {messages.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '1.5rem 0.8rem', color: '#64748b', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem' }}>
            <div style={{ fontSize: '1.8rem' }}>💬</div>
            <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>
              ערוץ הודעות, תקלות ותיעוד מול {counterpartyLabel}
            </div>
            <div style={{ fontSize: '0.74rem', lineHeight: 1.5, maxWidth: '300px' }}>
              ניתן לדווח על תקלות בצירוף תמונה או וידאו (דחוס אוטומטית בענן), להעביר קריאות מונים ומסמכים — הכל נשמר עם חותמת זמן לשני הצדדים.
            </div>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.senderRole === senderRole;
            const dt = new Date(m.createdAt);
            const timeLabel = Number.isNaN(dt.getTime())
              ? ''
              : `${dt.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' })} • ${dt.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`;
            const statusKey = m.issueStatus || 'open';
            const statusMeta = ISSUE_STATUS_META[statusKey];

            return (
              <div
                key={m.id}
                style={{
                  alignSelf: isMine ? 'flex-start' : 'flex-end',
                  maxWidth: '88%',
                  background: m.isIssueReport
                    ? '#ffffff'
                    : isMine
                      ? 'linear-gradient(135deg, #4f46e5, #2563eb)'
                      : '#ffffff',
                  color: m.isIssueReport || !isMine ? '#0f172a' : '#ffffff',
                  border: m.isIssueReport ? `1.5px solid ${statusMeta.border}` : isMine ? 'none' : '1px solid #e2e8f0',
                  borderRadius: isMine ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                  padding: '0.55rem 0.75rem',
                  boxShadow: '0 2px 6px rgba(15, 23, 42, 0.06)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.32rem',
                }}
              >
                {m.isIssueReport && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 900, background: statusMeta.bg, color: statusMeta.color, padding: '2px 8px', borderRadius: '999px', border: `1px solid ${statusMeta.border}` }}>
                      {statusMeta.label}
                    </span>
                    <span style={{ fontSize: '0.66rem', fontWeight: 800, color: '#64748b' }}>🔧 דיווח תקלה</span>
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    fontSize: '0.67rem',
                    fontWeight: 800,
                    opacity: !m.isIssueReport && isMine ? 0.9 : 0.72,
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
                  m.attachmentType === 'video' ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAttachment({
                          url: m.attachmentUrl!,
                          title: m.attachmentName || 'סרטון תקלה / תיעוד',
                          type: 'video',
                          thumbnailUrl: m.attachmentThumbnailUrl,
                        })
                      }
                      style={{
                        border: '1px solid #f0abfc',
                        padding: m.attachmentThumbnailUrl ? 0 : '0.45rem 0.65rem',
                        background: '#fae8ff',
                        color: '#86198f',
                        cursor: 'pointer',
                        borderRadius: '10px',
                        overflow: 'hidden',
                        position: 'relative',
                        marginTop: '2px',
                        fontSize: '0.75rem',
                        fontWeight: 900,
                      }}
                    >
                      {m.attachmentThumbnailUrl ? (
                        <div style={{ position: 'relative' }}>
                          <img
                            src={m.attachmentThumbnailUrl}
                            alt="סרטון מצורף"
                            style={{ maxWidth: '100%', maxHeight: '165px', display: 'block', objectFit: 'cover' }}
                          />
                          <span
                            style={{
                              position: 'absolute',
                              inset: 0,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: 'rgba(15, 23, 42, 0.32)',
                              color: '#ffffff',
                              fontSize: '0.82rem',
                              fontWeight: 900,
                            }}
                          >
                            ▶️ צפה בסרטון
                          </span>
                        </div>
                      ) : (
                        '🎬 צפה בסרטון המצורף ▶'
                      )}
                    </button>
                  ) : m.attachmentType === 'image' ? (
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
                        border: !m.isIssueReport && isMine ? '1px solid rgba(255,255,255,0.35)' : '1px solid #cbd5e1',
                        background: !m.isIssueReport && isMine ? 'rgba(255,255,255,0.16)' : '#f8fafc',
                        color: !m.isIssueReport && isMine ? '#ffffff' : '#1e40af',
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

                {/* Landlord Issue Handling Controls */}
                {m.isIssueReport && senderRole === 'owner' && (
                  <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', paddingTop: '0.25rem', borderTop: '1px dashed #e2e8f0' }}>
                    {statusKey !== 'in_progress' && statusKey !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => void updateContractMessageStatus(spaceId, ledgerId, m.id, 'in_progress')}
                        style={{ border: '1px solid #fde68a', background: '#fffbeb', color: '#92400e', borderRadius: '7px', padding: '2px 8px', fontSize: '0.69rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        🟡 סמן בטיפול
                      </button>
                    )}
                    {statusKey !== 'resolved' ? (
                      <button
                        type="button"
                        onClick={() => void updateContractMessageStatus(spaceId, ledgerId, m.id, 'resolved')}
                        style={{ border: 'none', background: '#059669', color: '#ffffff', borderRadius: '7px', padding: '2px 8px', fontSize: '0.69rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        ✅ סמן כטופל
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void updateContractMessageStatus(spaceId, ledgerId, m.id, 'open')}
                        style={{ border: '1px solid #cbd5e1', background: '#f8fafc', color: '#475569', borderRadius: '7px', padding: '2px 8px', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        ↩️ פתח מחדש
                      </button>
                    )}
                    {onLogIssueAsExpense && (
                      <button
                        type="button"
                        onClick={() => onLogIssueAsExpense(m)}
                        style={{ border: '1px solid #fda4af', background: '#fff1f2', color: '#9f1239', borderRadius: '7px', padding: '2px 8px', fontSize: '0.69rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        🔧 תעד כהוצאת תיקון
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Issue Mode Indicator */}
      {isIssueMode && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fff1f2', border: '1px solid #fda4af', borderRadius: '9px', padding: '0.35rem 0.6rem', fontSize: '0.72rem', fontWeight: 800, color: '#9f1239' }}>
          <span>🔧 ההודעה תישלח כדיווח תקלה עם מעקב סטטוס</span>
          <button type="button" onClick={() => setIsIssueMode(false)} style={{ border: 'none', background: 'transparent', color: '#9f1239', fontWeight: 900, cursor: 'pointer' }}>
            ביטול
          </button>
        </div>
      )}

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
          <span>
            {isVideoFile(pendingFile) ? '🎬 ' : '📎 '}
            {pendingFile.name}
            {isVideoFile(pendingFile) ? ' (יידחס אוטומטית בשרת)' : ''}
          </span>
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

      {/* Hidden Native File & Dedicated Photo / Video Inputs (prevents Android Photo-Only picker!) */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          setPendingFile(e.target.files?.[0] || null);
          e.target.value = '';
        }}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          setPendingFile(e.target.files?.[0] || null);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf,.doc,.docx,image/*,video/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          setPendingFile(e.target.files?.[0] || null);
          e.target.value = '';
        }}
      />

      {/* Composer Bar */}
      <form
        onSubmit={handleSend}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.4rem',
        }}
      >
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="צרף תמונה, סרטון או PDF"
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
          placeholder={isIssueMode ? 'תאר את התקלה בקצרה (למשל: נזילה מתחת לכיור)...' : 'כתוב הודעה או תיעוד...'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{
            flex: 1,
            minWidth: 0,
            boxSizing: 'border-box',
            padding: '0.55rem 0.75rem',
            borderRadius: '11px',
            border: isIssueMode ? '1.5px solid #fda4af' : '1px solid #cbd5e1',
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
            background:
              !text.trim() && !pendingFile
                ? '#cbd5e1'
                : isIssueMode
                  ? 'linear-gradient(135deg, #be123c, #e11d48)'
                  : 'linear-gradient(135deg, #4f46e5, #2563eb)',
            color: '#ffffff',
            fontSize: '0.8rem',
            fontWeight: 900,
            cursor: sending ? 'wait' : 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {sending ? '⏳' : isIssueMode ? 'דווח' : 'שלח'}
        </button>
      </form>
    </div>
  );
};
