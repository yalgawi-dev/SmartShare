'use client';

import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarEventAttachment } from '@/types/calendar';
import { uploadBlobToStorage } from '@/lib/firebase';
import { isVideoFile, uploadAndCompressVideo } from '@/services/videoUploadService';

export interface VaultDocOption {
  id: string;
  title?: string;
  url: string;
  type?: string;
  fileSize?: number;
}

/** Compresses any image File/Blob to a lightweight WebP Native Binary Blob (Zero Base64 — Rule 21). */
async function compressAttachmentImageToWebP(file: File): Promise<Blob> {
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objUrl;
    });
    const maxDim = 1600;
    let w = img.naturalWidth || img.width || 1200;
    let h = img.naturalHeight || img.height || 1200;
    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, w, h);
    const webp = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.82)
    );
    return webp && webp.size > 0 ? webp : file;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function isImageFile(file: File): boolean {
  if (file.type?.toLowerCase().startsWith('image/')) return true;
  return /\.(jpg|jpeg|png|webp|gif|bmp|heic|heif|avif)$/i.test(file.name || '');
}

function isAudioFile(file: File): boolean {
  if (file.type?.toLowerCase().startsWith('audio/')) return true;
  return /\.(mp3|m4a|wav|ogg|webm|aac)$/i.test(file.name || '');
}

interface CalendarEventAttachmentsComposerProps {
  spaceId: string;
  attachments: CalendarEventAttachment[];
  onChange: (next: CalendarEventAttachment[]) => void;
  vaultDocuments?: VaultDocOption[];
}

export const CalendarEventAttachmentsComposer: React.FC<CalendarEventAttachmentsComposerProps> = ({
  spaceId,
  attachments,
  onChange,
  vaultDocuments = [],
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [uploadingLabel, setUploadingLabel] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [showVaultPicker, setShowVaultPicker] = useState(false);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;

    setUploadError(null);
    const added: CalendarEventAttachment[] = [];

    for (const file of fileList) {
      const safeName = file.name || `attachment_${Date.now()}`;
      try {
        if (isVideoFile(file)) {
          // Reuse Single-Source-of-Truth Cloud FFmpeg Video Compression Engine (Rule 2 & 4!)
          setUploadingLabel(`🎬 מעלה ומכווץ סרטון (${safeName})...`);
          setUploadPercent(0);
          const res = await uploadAndCompressVideo(file, {
            targetFolder: 'spaces/media',
            spaceId: spaceId || 'calendar',
            fileName: safeName,
            onProgress: (pct) => setUploadPercent(Math.round(pct)),
            onStage: (stage) => {
              if (stage.includes('מכווץ') || stage === 'compressing') {
                setUploadingLabel(`🎬 מכווץ סרטון בענן (${safeName})...`);
              }
            },
          });
          added.push({
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: 'video',
            name: safeName,
            url: res.url,
            thumbnailUrl: res.thumbnailUrl,
            mimeType: 'video/mp4',
            sizeBytes: res.compressedBytes,
          });
        } else if (isImageFile(file)) {
          setUploadingLabel(`🖼️ מכווץ ל-WebP ומעלה (${safeName})...`);
          setUploadPercent(10);
          const webpBlob = await compressAttachmentImageToWebP(file);
          const path = `spaces/${spaceId || 'calendar'}/calendar_attachments/${Date.now()}_${Math.random().toString(36).slice(2, 6)}.webp`;
          const url = await uploadBlobToStorage(webpBlob, path, (pct) => setUploadPercent(Math.round(pct)));
          added.push({
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: 'image',
            name: safeName.replace(/\.[^.]+$/, '.webp'),
            url,
            mimeType: 'image/webp',
            sizeBytes: webpBlob.size,
          });
        } else if (isAudioFile(file)) {
          setUploadingLabel(`🎵 מעלה קובץ שמע (${safeName})...`);
          setUploadPercent(0);
          const ext = (safeName.match(/\.([a-z0-9]+)$/i)?.[1] || 'mp3').toLowerCase();
          const path = `spaces/${spaceId || 'calendar'}/calendar_attachments/${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
          const url = await uploadBlobToStorage(file, path, (pct) => setUploadPercent(Math.round(pct)));
          added.push({
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: 'audio',
            name: safeName,
            url,
            mimeType: file.type || 'audio/mpeg',
            sizeBytes: file.size,
          });
        } else {
          // Any document: PDF, DWF, DWFX, DWG, DXF, DOCX, XLSX, PPTX, etc. — Native Binary Blob (Zero Base64!)
          setUploadingLabel(`📄 מעלה מסמך (${safeName})...`);
          setUploadPercent(0);
          const ext = (safeName.match(/\.([a-z0-9]{2,6})$/i)?.[1] || 'bin').toLowerCase();
          const path = `spaces/${spaceId || 'calendar'}/calendar_attachments/${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
          const url = await uploadBlobToStorage(file, path, (pct) => setUploadPercent(Math.round(pct)));
          added.push({
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: 'document',
            name: safeName,
            url,
            mimeType: file.type || 'application/octet-stream',
            sizeBytes: file.size,
          });
        }
      } catch (err) {
        console.error('[CalendarAttachments] Upload failed:', err);
        setUploadError(`העלאת "${safeName}" נכשלה. בדוק חיבור לאינטרנט ונסה שוב.`);
      }
    }

    setUploadingLabel(null);
    setUploadPercent(0);
    if (added.length > 0) {
      onChange([...attachments, ...added]);
    }
  };

  const startAudioRecording = async () => {
    setUploadError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setUploadError('הקלטת הודעה קולית אינה נתמכת בדפדפן זה.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      const startedAt = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setIsRecordingAudio(false);
        const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        setRecordingSec(0);

        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        if (blob.size < 200) return;

        try {
          setUploadingLabel('🎙️ שומר הודעה קולית בענן...');
          setUploadPercent(0);
          const ext = mime.includes('mp4') ? 'm4a' : 'webm';
          const path = `spaces/${spaceId || 'calendar'}/calendar_attachments/voice_${Date.now()}.${ext}`;
          const url = await uploadBlobToStorage(blob, path, (pct) => setUploadPercent(Math.round(pct)));
          const voiceAtt: CalendarEventAttachment = {
            id: `voice_${Date.now()}`,
            kind: 'audio',
            name: `הודעה קולית (${durationSec} שנ׳)`,
            url,
            mimeType: mime,
            sizeBytes: blob.size,
            durationSec,
          };
          onChange([...attachments, voiceAtt]);
        } catch (err) {
          console.error('[CalendarAttachments] Voice upload failed:', err);
          setUploadError('שמירת ההודעה הקולית נכשלה.');
        } finally {
          setUploadingLabel(null);
          setUploadPercent(0);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingAudio(true);
      setRecordingSec(0);
      timerRef.current = setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch {
      setUploadError('לא ניתנה הרשאה למיקרופון להקלטת הודעה קולית.');
    }
  };

  const stopAudioRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleAttachFromVault = (doc: VaultDocOption) => {
    if (attachments.some((a) => a.vaultDocId === doc.id || a.url === doc.url)) {
      setShowVaultPicker(false);
      return;
    }
    const lowerUrl = (doc.url || '').toLowerCase();
    const kind: CalendarEventAttachment['kind'] = isVideoFile(doc.url)
      ? 'video'
      : doc.type === 'image' || /\.(webp|jpg|jpeg|png)$/i.test(lowerUrl.split('?')[0])
        ? 'image'
        : 'document';
    onChange([
      ...attachments,
      {
        id: `vault_${doc.id}_${Date.now()}`,
        kind,
        name: doc.title || 'מסמך מהתיקיות',
        url: doc.url,
        sizeBytes: doc.fileSize,
        vaultDocId: doc.id,
      },
    ]);
    setShowVaultPicker(false);
  };

  const fmtTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="*/*"
        onChange={handleFilesSelected}
        style={{ display: 'none' }}
      />

      {/* Action Buttons Row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          disabled={Boolean(uploadingLabel) || isRecordingAudio}
          onClick={() => fileInputRef.current?.click()}
          style={{
            padding: '0.34rem 0.6rem',
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            background: '#f8fafc',
            color: '#334155',
            fontSize: '0.73rem',
            fontWeight: 800,
            cursor: uploadingLabel || isRecordingAudio ? 'not-allowed' : 'pointer',
          }}
        >
          📎 צרף קובץ / תמונה / וידאו
        </button>

        {!isRecordingAudio ? (
          <button
            type="button"
            disabled={Boolean(uploadingLabel)}
            onClick={startAudioRecording}
            style={{
              padding: '0.34rem 0.6rem',
              borderRadius: '10px',
              border: '1px solid #fecaca',
              background: '#fef2f2',
              color: '#dc2626',
              fontSize: '0.73rem',
              fontWeight: 800,
              cursor: uploadingLabel ? 'not-allowed' : 'pointer',
            }}
          >
            🎙️ הודעה קולית
          </button>
        ) : (
          <button
            type="button"
            onClick={stopAudioRecording}
            style={{
              padding: '0.34rem 0.72rem',
              borderRadius: '10px',
              border: '1.5px solid #dc2626',
              background: '#dc2626',
              color: '#ffffff',
              fontSize: '0.73rem',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ⏹️ עצור הקלטה ({fmtTimer(recordingSec)})
          </button>
        )}

        {vaultDocuments.length > 0 && (
          <button
            type="button"
            disabled={Boolean(uploadingLabel) || isRecordingAudio}
            onClick={() => setShowVaultPicker((v) => !v)}
            style={{
              padding: '0.34rem 0.6rem',
              borderRadius: '10px',
              border: showVaultPicker ? '1.5px solid #0891b2' : '1px solid #bae6fd',
              background: showVaultPicker ? '#e0f2fe' : '#f0f9ff',
              color: '#0369a1',
              fontSize: '0.73rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            📁 מהתיקיות
          </button>
        )}
      </div>

      {/* Vault Quick Picker */}
      {showVaultPicker && vaultDocuments.length > 0 && (
        <div
          style={{
            background: '#f0f9ff',
            border: '1px solid #bae6fd',
            borderRadius: '11px',
            padding: '0.45rem',
            maxHeight: '150px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.28rem',
          }}
        >
          <span style={{ fontSize: '0.7rem', fontWeight: 900, color: '#0369a1' }}>
            בחר מסמך קיים מהתיקיות (0 נפח כפול):
          </span>
          {vaultDocuments.slice(0, 20).map((doc) => (
            <button
              key={doc.id}
              type="button"
              onClick={() => handleAttachFromVault(doc)}
              style={{
                textAlign: 'right',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                borderRadius: '8px',
                padding: '0.32rem 0.5rem',
                fontSize: '0.74rem',
                fontWeight: 700,
                color: '#0f172a',
                cursor: 'pointer',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              📄 {doc.title || 'מסמך'}
            </button>
          ))}
        </div>
      )}

      {/* Real-Time Cloud Upload Progress Bar (Rule 21) */}
      {uploadingLabel && (
        <div
          style={{
            background: '#eef2ff',
            border: '1px solid #c7d2fe',
            borderRadius: '10px',
            padding: '0.4rem 0.6rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', fontWeight: 800, color: '#3730a3' }}>
            <span>☁️ {uploadingLabel}</span>
            <span>{uploadPercent}%</span>
          </div>
          <div style={{ height: '5px', background: '#c7d2fe', borderRadius: '999px', overflow: 'hidden' }}>
            <div style={{ width: `${Math.max(6, uploadPercent)}%`, height: '100%', background: '#4f46e5', transition: 'width 0.15s ease' }} />
          </div>
        </div>
      )}

      {uploadError && (
        <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#dc2626' }}>
          ⚠️ {uploadError}
        </div>
      )}

      {/* Attached Items Chips */}
      {attachments.length > 0 && (
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          {attachments.map((att) => (
            <div
              key={att.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                background: '#eef2ff',
                border: '1px solid #c7d2fe',
                borderRadius: '9px',
                padding: '0.24rem 0.5rem',
                fontSize: '0.72rem',
                fontWeight: 800,
                color: '#3730a3',
                maxWidth: '100%',
              }}
            >
              <span>{att.kind === 'video' ? '🎬' : att.kind === 'audio' ? '🎙️' : att.kind === 'image' ? '🖼️' : '📄'}</span>
              <span style={{ maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {att.name}
              </span>
              <button
                type="button"
                onClick={() => onChange(attachments.filter((a) => a.id !== att.id))}
                style={{
                  border: 'none',
                  background: '#fee2e2',
                  color: '#dc2626',
                  borderRadius: '50%',
                  width: '18px',
                  height: '18px',
                  fontSize: '0.65rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title="הסר קובץ מצורף"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Renders attached media/documents inline inside an event card:
 * - Audio: playable inline voice message bar
 * - Video: playable inline video player (with poster thumbnail)
 * - Image: clickable WebP preview thumbnail
 * - Document: clean clickable document pill (PDF / DWF / Office / etc.)
 */
export const CalendarEventAttachmentsViewer: React.FC<{
  attachments?: CalendarEventAttachment[];
}> = ({ attachments }) => {
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  if (!attachments || attachments.length === 0) return null;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.4rem',
        marginTop: '0.4rem',
        width: '100%',
      }}
    >
      {attachments.map((att) => {
        if (att.kind === 'audio') {
          return (
            <div
              key={att.id}
              style={{
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '10px',
                padding: '0.38rem 0.5rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#b91c1c' }}>
                🎙️ {att.name}
              </span>
              <audio controls preload="metadata" src={att.url} style={{ width: '100%', height: '34px' }} />
            </div>
          );
        }

        if (att.kind === 'video') {
          return (
            <div
              key={att.id}
              style={{
                background: '#0f172a',
                borderRadius: '10px',
                overflow: 'hidden',
                border: '1px solid #334155',
              }}
            >
              <video
                controls
                playsInline
                preload="metadata"
                poster={att.thumbnailUrl}
                src={att.url}
                style={{ width: '100%', maxHeight: '210px', display: 'block', background: '#000' }}
              />
              <div style={{ padding: '0.25rem 0.5rem', fontSize: '0.68rem', fontWeight: 700, color: '#cbd5e1' }}>
                🎬 {att.name}
              </div>
            </div>
          );
        }

        if (att.kind === 'image') {
          return (
            <button
              key={att.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxImage({ url: att.url, name: att.name || 'תמונה מצורפת' });
              }}
              title={att.name || 'צפה בתמונה'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '68px',
                height: '68px',
                padding: 0,
                background: '#f8fafc',
                border: '1.5px solid #cbd5e1',
                borderRadius: '12px',
                overflow: 'hidden',
                cursor: 'pointer',
                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.08)',
                flexShrink: 0,
              }}
            >
              <img
                src={att.url}
                alt={att.name || 'תמונה מצורפת'}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </button>
          );
        }

        return (
          <a
            key={att.id}
            href={att.url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: '9px',
              padding: '0.34rem 0.6rem',
              textDecoration: 'none',
              color: '#1d4ed8',
              fontSize: '0.74rem',
              fontWeight: 800,
              maxWidth: '100%',
            }}
          >
            <span>📄</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {att.name}
            </span>
          </a>
        );
      })}
      {lightboxImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => {
              e.stopPropagation();
              setLightboxImage(null);
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1000090,
              background: 'rgba(2, 6, 23, 0.94)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                top: 'max(14px, env(safe-area-inset-top))',
                left: '14px',
                right: '14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.6rem',
                zIndex: 2,
              }}
            >
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="סגור תצוגת תמונה"
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.25)',
                  background: 'rgba(15, 23, 42, 0.8)',
                  color: '#ffffff',
                  fontSize: '1.1rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                ✕
              </button>
              <a
                href={lightboxImage.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: '0.45rem 0.85rem',
                  borderRadius: '999px',
                  background: 'rgba(255,255,255,0.14)',
                  border: '1px solid rgba(255,255,255,0.25)',
                  color: '#ffffff',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
              >
                ↗ פתח מקור
              </a>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: '100%',
                maxHeight: '84dvh',
                objectFit: 'contain',
                borderRadius: '14px',
                boxShadow: '0 20px 60px rgba(0, 0, 0, 0.7)',
              }}
            />
          </div>,
          document.body
        )}
    </div>
  );
};
