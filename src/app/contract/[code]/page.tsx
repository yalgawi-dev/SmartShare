'use client';

import React, { use, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/context/AuthContext';
import { saveLinkedContract } from '@/services/linkedContractsService';
import { uploadBlobToStorage, uploadImageToStorage } from '@/lib/firebase';
import { compressImage } from '@/utils/imageOptimizer';
import UniversalViewerModal from '@/components/common/ViewerEngine/UniversalViewerModal';
import { ContractMessagesPanel } from '@/components/widgets/Finance/Contracts/ContractMessagesPanel';
import {
  addContractAttachment,
  addContractClaim,
  computeLedgerTotals,
  confirmContractPaymentByCounterparty,
  markCounterpartyConnected,
  resolveContractInviteCode,
  subscribeContractMessages,
  subscribeSingleContractLedger,
} from '@/services/contractLedgerService';
import {
  CONTRACT_DOCUMENT_ACCEPT,
  type ContractLedger,
  type ContractPaymentMethod,
  type UtilityBillType,
} from '@/types/contractLedger';

const METHOD_LABELS: Record<ContractPaymentMethod, string> = {
  transfer: '🏦 העברה בנקאית',
  cash: '💵 מזומן',
  check: '🧾 צ׳ק',
  bit: '📱 ביט / פייבוקס',
  credit: '💳 אשראי',
};

const UTILITY_LABELS: Record<UtilityBillType, string> = {
  arnona: '🏛️ ארנונה',
  electricity: '⚡ חשמל',
  water: '💧 מים',
  vaad: '🏢 ועד בית',
  gas: '🔥 גז',
  other: '📄 אחר',
};

export default function CounterpartyContractPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const router = useRouter();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [ledger, setLedger] = useState<ContractLedger | null>(null);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [isStandaloneApp, setIsStandaloneApp] = useState(false);
  const [isIosDevice, setIsIosDevice] = useState(false);
  const [showIosInstallGuide, setShowIosInstallGuide] = useState(false);
  const [savedToApp, setSavedToApp] = useState(false);
  const [viewerDoc, setViewerDoc] = useState<{ url: string; title: string; type?: string; thumbnailUrl?: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'payments' | 'messages' | 'milestones' | 'docs' | 'utilities'>('payments');
  const [messagesCount, setMessagesCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  // Vendor invoice claim form
  const [showClaimForm, setShowClaimForm] = useState(false);
  const [claimTitle, setClaimTitle] = useState('');
  const [claimAmount, setClaimAmount] = useState('');
  const [claimFile, setClaimFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Rental utility upload
  const [utilityType, setUtilityType] = useState<UtilityBillType>('arnona');
  const [utilityPeriod, setUtilityPeriod] = useState('');
  const [utilityAmount, setUtilityAmount] = useState('');
  const utilityInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let unsub: (() => void) | null = null;
    let active = true;

    resolveContractInviteCode(code).then((resolved) => {
      if (!active) return;
      if (!resolved) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      unsub = subscribeSingleContractLedger(resolved.spaceId, resolved.ledgerId, (docData) => {
        if (!active) return;
        if (!docData) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        setLedger(docData);
        setLoading(false);
        void saveLinkedContract(docData, user?.id).then(() => setSavedToApp(true));
        if (!docData.counterpartyJoinedAt) {
          void markCounterpartyConnected(
            resolved.spaceId,
            resolved.ledgerId,
            docData.counterpartyName || 'צד שני'
          );
        }
      });
    });

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [code, user?.id]);

  // Detect standalone PWA / native wrapper + Android 1-Tap install prompt vs iOS guide (Rules 19 & 22)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ua = navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true ||
      Boolean((window as any).Capacitor?.isNativePlatform?.());
    setIsIosDevice(isIos);
    setIsStandaloneApp(isStandalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleInstallOrSaveApp = async () => {
    if (ledger) {
      await saveLinkedContract(ledger, user?.id);
      setSavedToApp(true);
    }
    if (deferredInstallPrompt) {
      // Android 1-Tap Native Install Dialog (Rule 19)
      deferredInstallPrompt.prompt();
      try {
        const res = await deferredInstallPrompt.userChoice;
        if (res?.outcome === 'accepted') {
          setDeferredInstallPrompt(null);
          flash('✅ האפליקציה מותקנת! הדירה שלך כבר שמורה במסך הבית.');
        }
      } catch {}
      return;
    }
    if (isIosDevice) {
      // Apple iOS guided instructions (Rule 19)
      setShowIosInstallGuide((prev) => !prev);
      return;
    }
    flash('✅ הדירה נשמרה באפליקציה שלך! ניתן להיכנס אליה תמיד ממסך הבית.');
  };

  useEffect(() => {
    if (!ledger?.spaceId || !ledger?.id) return;
    return subscribeContractMessages(ledger.spaceId, ledger.id, (list) => setMessagesCount(list.length));
  }, [ledger?.spaceId, ledger?.id]);

  const totals = useMemo(() => (ledger ? computeLedgerTotals(ledger) : null), [ledger]);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 3500);
  };

  const uploadFile = async (file: File, folder: string): Promise<string> => {
    if (file.type.startsWith('image/')) {
      const webp = await compressImage(file, 1600, 1600, 0.84);
      return uploadImageToStorage(webp, `${folder}/${Date.now()}.webp`);
    }
    const ext = file.name.split('.').pop()?.toLowerCase() || 'pdf';
    return uploadBlobToStorage(file, `${folder}/${Date.now()}.${ext}`, undefined, file.name);
  };

  const handleConfirmPayment = async (paymentId: string) => {
    if (!ledger) return;
    await confirmContractPaymentByCounterparty(
      ledger.spaceId,
      ledger.id ? ledger : ledger,
      paymentId,
      ledger.counterpartyName || 'צד שני'
    );
    flash('✅ אישורך נרשם ותועד בהצלחה!');
  };

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledger || !claimTitle.trim() || !(Number(claimAmount) > 0)) return;
    setSubmitting(true);
    try {
      let attachmentUrl: string | undefined = undefined;
      if (claimFile) {
        attachmentUrl = await uploadFile(claimFile, `vault/${ledger.spaceId}/contracts/${ledger.id}`);
      }
      await addContractClaim(ledger.spaceId, ledger, {
        title: claimTitle.trim(),
        amount: Number(claimAmount),
        date: new Date().toISOString().slice(0, 10),
        ...(attachmentUrl ? { attachmentUrl } : {}),
        submittedBy: `counterparty_${ledger.inviteCode}`,
        submittedByName: ledger.counterpartyName || 'ספק',
      });
      setClaimTitle('');
      setClaimAmount('');
      setClaimFile(null);
      setShowClaimForm(false);
      flash('⏳ החשבונית / דרישת התשלום הועברה למנהל הפרויקט לאישור ותשלום!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadUtility = async (file: File | undefined) => {
    if (!file || !ledger) return;
    setSubmitting(true);
    try {
      const url = await uploadFile(file, `vault/${ledger.spaceId}/contracts/${ledger.id}`);
      const title = `${UTILITY_LABELS[utilityType]}${utilityPeriod ? ` — ${utilityPeriod}` : ''}`;
      await addContractAttachment(ledger.spaceId, ledger, {
        kind: 'utility',
        title,
        url,
        mimeType: file.type,
        fileSize: file.size,
        utilityType,
        periodLabel: utilityPeriod || undefined,
        amount: Number(utilityAmount) || undefined,
        uploadedBy: `counterparty_${ledger.inviteCode}`,
        uploadedByName: ledger.counterpartyName || 'שוכר',
      });
      setUtilityPeriod('');
      setUtilityAmount('');
      flash(`✅ אישור התשלום "${title}" הועלה בהצלחה!`);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div dir="rtl" style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', fontFamily: 'Heebo, sans-serif' }}>
        <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#475569' }}>⏳ טוען את הכרטיסייה האישית שלך...</div>
      </div>
    );
  }

  if (notFound || !ledger || !totals) {
    return (
      <div dir="rtl" style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', background: '#f8fafc', textAlign: 'center' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>🔒</div>
        <h2 style={{ margin: 0, color: '#0f172a' }}>הקישור אינו זמין</h2>
        <p style={{ color: '#64748b', fontSize: '0.88rem' }}>ייתכן שהכרטיסייה נמחקה או שהקישור שגוי.</p>
      </div>
    );
  }

  const regularDocs = (ledger.attachments || []).filter((a) => a.kind !== 'utility');
  const utilityDocs = (ledger.attachments || []).filter((a) => a.kind === 'utility');

  return (
    <div dir="rtl" style={{ minHeight: '100dvh', background: '#f1f5f9', padding: '0.85rem 0.65rem 3rem' }}>
      <div style={{ maxWidth: '540px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {/* Branded Header Card */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '20px',
            padding: '1rem 1.05rem',
            boxShadow: '0 8px 28px rgba(15, 23, 42, 0.08)',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#4f46e5', background: '#eef2ff', padding: '3px 9px', borderRadius: '999px' }}>
              🔒 כרטיסייה אישית מאובטחת • MySpace
            </span>
            <span style={{ fontSize: '0.7rem', color: '#059669', fontWeight: 800 }}>
              🟢 מחובר/ת כ-{ledger.counterpartyName}
            </span>
          </div>

          <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 900, color: '#0f172a' }}>
            {ledger.profile === 'rental' ? '🏠' : ledger.profile === 'client' ? '💼' : '👷'} {ledger.title}
          </h1>

          {/* Balance Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
            <div style={{ background: '#f8fafc', borderRadius: '10px', padding: '0.5rem', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.66rem', color: '#64748b', fontWeight: 700 }}>סה״כ הסכם</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>{totals.totalContract.toLocaleString('he-IL')} ₪</div>
            </div>
            <div style={{ background: '#ecfdf5', borderRadius: '10px', padding: '0.5rem', border: '1px solid #a7f3d0' }}>
              <div style={{ fontSize: '0.66rem', color: '#065f46', fontWeight: 700 }}>שולם בפועל</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#059669' }}>{totals.totalPaid.toLocaleString('he-IL')} ₪</div>
            </div>
            <div style={{ background: '#f8fafc', borderRadius: '10px', padding: '0.5rem', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.66rem', color: '#64748b', fontWeight: 700 }}>יתרה פתוחה</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#1e293b' }}>{totals.remaining.toLocaleString('he-IL')} ₪</div>
            </div>
          </div>

          <div style={{ height: '8px', borderRadius: '999px', background: '#e2e8f0', overflow: 'hidden' }}>
            <div style={{ width: `${totals.percentPaid}%`, height: '100%', background: 'linear-gradient(90deg, #10b981, #059669)' }} />
          </div>

          {/* Direct App Access Bar — lets the tenant/counterparty save & open directly from the App Home without links */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              flexWrap: 'wrap',
              paddingTop: '0.45rem',
              borderTop: '1px solid #f1f5f9',
            }}
          >
            <span style={{ fontSize: '0.73rem', fontWeight: 800, color: savedToApp ? '#047857' : '#475569' }}>
              {savedToApp ? '✓ שמור באפליקציה שלך לגישה ישירה' : '📲 שמור גישה ישירה ללא לינקים'}
            </span>
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              {!isStandaloneApp && (deferredInstallPrompt || isIosDevice) && (
                <button
                  type="button"
                  onClick={handleInstallOrSaveApp}
                  style={{
                    padding: '0.35rem 0.7rem',
                    borderRadius: '10px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #0f766e, #0284c7)',
                    color: '#ffffff',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    boxShadow: '0 4px 10px rgba(15, 118, 110, 0.25)',
                  }}
                >
                  📲 התקן כאפליקציה
                </button>
              )}
              <button
                type="button"
                onClick={() => router.push('/')}
                style={{
                  padding: '0.35rem 0.7rem',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#0f172a',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                🏠 למסך הבית
              </button>
            </div>
          </div>

          {showIosInstallGuide && isIosDevice && (
            <div
              style={{
                background: '#f0f9ff',
                border: '1px solid #bae6fd',
                borderRadius: '12px',
                padding: '0.7rem 0.85rem',
                fontSize: '0.78rem',
                color: '#0c4a6e',
                lineHeight: 1.5,
              }}
            >
              <div style={{ fontWeight: 900, marginBottom: '0.25rem' }}>🍏 הוספת האפליקציה למסך הבית ב-iPhone / iPad:</div>
              1. לחץ על כפתור השיתוף <strong>🧭 (ריבוע עם חץ למעלה)</strong> בתחתית Safari.<br />
              2. גלול מטה ובחר <strong>&quot;הוסף למסך הבית&quot; (Add to Home Screen)</strong>.<br />
              3. בפתיחת האפליקציה, הדירה שלך כבר תמתין לך מיד במסך הבית!
            </div>
          )}

          {(ledger.contractUrl || ledger.entryVideoUrl) && (
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              {ledger.contractUrl && (
                <button
                  type="button"
                  onClick={() => setViewerDoc({ url: ledger.contractUrl!, title: `הסכם — ${ledger.title}` })}
                  style={{ border: '1px solid #c7d2fe', background: '#eef2ff', color: '#3730a3', borderRadius: '9px', padding: '5px 10px', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  📄 צפה בהסכם החתום
                </button>
              )}
              {ledger.entryVideoUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setViewerDoc({
                      url: ledger.entryVideoUrl!,
                      title: `סרטון כניסה — ${ledger.title}`,
                      type: 'video',
                      thumbnailUrl: ledger.entryVideoThumbUrl,
                    })
                  }
                  style={{ border: '1px solid #f0abfc', background: '#fae8ff', color: '#86198f', borderRadius: '9px', padding: '5px 10px', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  🎬 צפה בסרטון כניסה לדירה
                </button>
              )}
            </div>
          )}
        </div>

        {toast && (
          <div style={{ padding: '0.6rem 0.9rem', borderRadius: '12px', background: '#059669', color: '#fff', fontSize: '0.82rem', fontWeight: 800, textAlign: 'center' }}>
            {toast}
          </div>
        )}

        {/* Navigation Tabs */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: ledger.profile === 'rental' ? 'repeat(5, 1fr)' : 'repeat(4, 1fr)',
            gap: '3px',
            background: '#ffffff',
            padding: '5px',
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
          }}
        >
          {[
            { id: 'payments' as const, label: `💳 תשלומים (${ledger.payments.length})` },
            { id: 'messages' as const, label: `💬 הודעות (${messagesCount})` },
            { id: 'milestones' as const, label: `🏁 לוח (${ledger.milestones.length})` },
            { id: 'docs' as const, label: `📄 מסמכים (${regularDocs.length})` },
            ...(ledger.profile === 'rental' ? [{ id: 'utilities' as const, label: `⚡ חשבונות (${utilityDocs.length})` }] : []),
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              style={{
                border: 'none',
                borderRadius: '10px',
                padding: '0.48rem 0.2rem',
                background: activeTab === t.id ? '#4f46e5' : 'transparent',
                color: activeTab === t.id ? '#ffffff' : '#475569',
                fontSize: '0.73rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab 1: Payments & Real Counterparty Confirmation */}
        {activeTab === 'payments' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {ledger.profile === 'vendor' && (
              <>
                <button
                  type="button"
                  onClick={() => setShowClaimForm((v) => !v)}
                  style={{ width: '100%', padding: '0.65rem', borderRadius: '12px', border: '1.5px solid #f59e0b', background: '#fffbeb', color: '#92400e', fontSize: '0.84rem', fontWeight: 900, cursor: 'pointer' }}
                >
                  ⏳ + הגש חשבונית / דרישת תשלום
                </button>
                {showClaimForm && (
                  <form onSubmit={handleSubmitClaim} style={{ background: '#ffffff', border: '1px solid #fde68a', borderRadius: '14px', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <input type="text" required placeholder="תיאור העבודה / החשבונית..." value={claimTitle} onChange={(e) => setClaimTitle(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }} />
                    <input type="number" required min={1} placeholder="סכום מבוקש (₪)" value={claimAmount} onChange={(e) => setClaimAmount(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: '0.55rem', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }} />
                    <input type="file" accept={CONTRACT_DOCUMENT_ACCEPT} onChange={(e) => setClaimFile(e.target.files?.[0] || null)} style={{ fontSize: '0.76rem' }} />
                    <button type="submit" disabled={submitting} style={{ padding: '0.58rem', borderRadius: '10px', border: 'none', background: '#d97706', color: '#fff', fontWeight: 900, cursor: 'pointer' }}>
                      {submitting ? 'שולח...' : 'שלח דרישת תשלום'}
                    </button>
                  </form>
                )}
              </>
            )}

            {ledger.payments.length === 0 ? (
              <div style={{ background: '#fff', borderRadius: '14px', padding: '1.5rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.84rem' }}>
                עדיין לא נרשמו תשלומים בכרטיסייה זו.
              </div>
            ) : (
              ledger.payments.map((p) => (
                <div
                  key={p.id}
                  style={{
                    background: '#ffffff',
                    borderRadius: '14px',
                    padding: '0.8rem 0.9rem',
                    border: p.counterpartyConfirmedAt ? '1px solid #a7f3d0' : '1.5px solid #fcd34d',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.96rem', fontWeight: 900, color: '#059669' }}>
                      {Number(p.amount).toLocaleString('he-IL')} ₪
                    </span>
                    <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700 }}>
                      {p.date} • {METHOD_LABELS[p.method]}
                    </span>
                  </div>
                  {p.note && <div style={{ fontSize: '0.78rem', color: '#334155' }}>{p.note}</div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                    {p.counterpartyConfirmedAt ? (
                      <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#047857', background: '#ecfdf5', padding: '4px 10px', borderRadius: '999px' }}>
                        ✅ אישרת תשלום זה ({new Date(p.counterpartyConfirmedAt).toLocaleDateString('he-IL')})
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleConfirmPayment(p.id)}
                        style={{
                          border: 'none',
                          borderRadius: '10px',
                          padding: '0.48rem 0.85rem',
                          background: 'linear-gradient(135deg, #059669, #10b981)',
                          color: '#ffffff',
                          fontSize: '0.78rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        ✅ אני מאשר/ת תשלום זה
                      </button>
                    )}
                    {p.attachmentUrl && (
                      <button
                        type="button"
                        onClick={() => setViewerDoc({ url: p.attachmentUrl!, title: `אסמכתא — ${p.amount} ₪` })}
                        style={{ border: 'none', background: 'transparent', color: '#2563eb', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        🧾 צפה בצילום צ׳ק / קבלה
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab 2: Milestones */}
        {activeTab === 'milestones' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {ledger.milestones.map((ms) => (
              <div key={ms.id} style={{ background: ms.status === 'paid' ? '#f0fdf4' : '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.7rem 0.85rem' }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0f172a' }}>
                  {ms.status === 'paid' ? '✅' : ms.status === 'partial' ? '🟠' : '⬜'} {ms.title}
                </div>
                <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '2px' }}>
                  {Number(ms.paidAmount || 0).toLocaleString('he-IL')} / {Number(ms.amount).toLocaleString('he-IL')} ₪
                  {ms.dueDate ? ` • מועד: ${ms.dueDate.split('-').reverse().join('.')}` : ''}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tab 3: Docs & Entry Video */}
        {activeTab === 'docs' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {regularDocs.length === 0 ? (
              <div style={{ background: '#fff', borderRadius: '14px', padding: '1.5rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.84rem' }}>
                אין מסמכים מצורפים עדיין.
              </div>
            ) : (
              regularDocs.map((att) => (
                <div
                  key={att.id}
                  onClick={() => setViewerDoc({ url: att.url, title: att.title, type: att.kind === 'entry_video' ? 'video' : undefined, thumbnailUrl: att.thumbnailUrl })}
                  style={{ background: '#fff', borderRadius: '12px', padding: '0.7rem 0.85rem', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                >
                  <span style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0f172a' }}>
                    {att.kind === 'entry_video' ? '🎬' : att.kind === 'contract' ? '📄' : '🧾'} {att.title}
                  </span>
                  <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#4f46e5' }}>צפה ↗</span>
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab: Bidirectional Messages & Document Log */}
        {activeTab === 'messages' && (
          <div style={{ background: '#ffffff', borderRadius: '16px', padding: '0.85rem', border: '1px solid #e2e8f0' }}>
            <ContractMessagesPanel
              spaceId={ledger.spaceId}
              ledgerId={ledger.id}
              senderRole="counterparty"
              senderId={`cp_${ledger.inviteCode || ledger.id}`}
              senderName={ledger.counterpartyConnectedName || ledger.counterpartyName || 'שוכר / צד שני'}
              counterpartyLabel={ledger.title}
              onOpenAttachment={(doc) => setViewerDoc(doc)}
              onCountChange={setMessagesCount}
            />
          </div>
        )}

        {/* Tab 4: Utility Bills Upload (Rental) */}
        {activeTab === 'utilities' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <input ref={utilityInputRef} type="file" accept={CONTRACT_DOCUMENT_ACCEPT} style={{ display: 'none' }} onChange={(e) => { void handleUploadUtility(e.target.files?.[0]); e.target.value = ''; }} />
            <div style={{ background: '#fff', borderRadius: '14px', padding: '0.85rem', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#0f172a' }}>⚡ העלה אישור תשלום (ארנונה / חשמל / מים / ועד בית)</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                <select value={utilityType} onChange={(e) => setUtilityType(e.target.value as UtilityBillType)} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', background: '#fff' }}>
                  {(Object.keys(UTILITY_LABELS) as UtilityBillType[]).map((u) => (
                    <option key={u} value={u}>{UTILITY_LABELS[u]}</option>
                  ))}
                </select>
                <input type="text" placeholder="תקופה (למשל ינו-פבר)" value={utilityPeriod} onChange={(e) => setUtilityPeriod(e.target.value)} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }} />
              </div>
              <input type="number" placeholder="סכום ששולם (₪)" value={utilityAmount} onChange={(e) => setUtilityAmount(e.target.value)} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.5rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }} />
              <button type="button" disabled={submitting} onClick={() => utilityInputRef.current?.click()} style={{ padding: '0.58rem', borderRadius: '10px', border: 'none', background: '#2563eb', color: '#fff', fontSize: '0.82rem', fontWeight: 900, cursor: 'pointer' }}>
                {submitting ? 'מעלה...' : '📎 צרף קבלת תשלום'}
              </button>
            </div>

            {utilityDocs.map((att) => (
              <div key={att.id} onClick={() => setViewerDoc({ url: att.url, title: att.title })} style={{ background: '#fff', borderRadius: '12px', padding: '0.65rem 0.85rem', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>{att.title}</div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{att.amount ? `${att.amount.toLocaleString('he-IL')} ₪ • ` : ''}{new Date(att.uploadedAt).toLocaleDateString('he-IL')}</div>
                </div>
                <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#059669' }}>✅ צפה ↗</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {viewerDoc && (
        <UniversalViewerModal
          docs={[viewerDoc]}
          initialIndex={0}
          onClose={() => setViewerDoc(null)}
        />
      )}
    </div>
  );
}
