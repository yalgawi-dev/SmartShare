// @ts-nocheck
import React, { useState, useRef } from 'react';
import ScannerModal from '../ScannerModal';
import { useSpaces } from '../../../app/context/SpacesContext';
import {
  computePrivateDebtEquivalent,
  computeSharedPoolEquivalent,
  SHARED_POOL_PAYER_ID,
  type TransferFundingSource,
} from '../../../utils/partnerSettlementMath';
import { PartnerSettlementGuideModal } from './PartnerSettlementGuideModal';

export function FinanceTransferModal({
  user,
  validMembers,
  handleAddExpense,
  onClose,
  preselectedFromId,
  preselectedTargetId,
  preselectedAmount,
  receiverSharePercent = 50,
  spaceId
}: any) {
  const tab = 'transfer' as const;

  const { getTokenForSpace, getRoleForSpace, spaces } = useSpaces();
  const space = spaces.find(s => s.id === spaceId);
  const myRole = space ? getRoleForSpace(space.id) : 'none';
  const isCreatorMe = myRole === 'creator' || (space?.creatorId && user?.id === space.creatorId);
  const myEffectiveId = user?.id || 'me';
  const [fundingSource, setFundingSource] = useState<TransferFundingSource>('private_partner');
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [payerId, setPayerId] = useState(preselectedFromId || myEffectiveId);
  const [targetId, setTargetId] = useState(preselectedTargetId || '');
  const basePrivateAmount =
    typeof preselectedAmount === 'number' && !Number.isNaN(preselectedAmount) && preselectedAmount > 0
      ? Math.round(preselectedAmount * 100) / 100
      : 0;
  const sharedEquivalentForPreselected =
    basePrivateAmount > 0 ? computeSharedPoolEquivalent(basePrivateAmount, receiverSharePercent) : 0;
  const [amount, setAmount] = useState(basePrivateAmount > 0 ? String(basePrivateAmount) : '');
  const [note, setNote] = useState('');
  const [proofImage, setProofImage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSelectFundingSource = (nextSource: TransferFundingSource) => {
    if (nextSource === fundingSource) return;
    setFundingSource(nextSource);
    const curNum = parseFloat(amount);
    if (nextSource === 'shared_pool') {
      if (sharedEquivalentForPreselected > 0 && Math.abs((curNum || 0) - basePrivateAmount) < 1) {
        setAmount(String(sharedEquivalentForPreselected));
      } else if (!Number.isNaN(curNum) && curNum > 0) {
        setAmount(String(computeSharedPoolEquivalent(curNum, receiverSharePercent)));
      }
      if (!targetId) {
        setTargetId(myEffectiveId);
      }
    } else {
      if (basePrivateAmount > 0 && Math.abs((curNum || 0) - sharedEquivalentForPreselected) < 1) {
        setAmount(String(basePrivateAmount));
      } else if (!Number.isNaN(curNum) && curNum > 0) {
        setAmount(String(computePrivateDebtEquivalent(curNum, receiverSharePercent)));
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setProofImage(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      let attachmentUrl = null;
      if (proofImage) {
        try {
          const { uploadImageToStorage } = await import('../../../lib/firebase');
          const { downscaleBase64 } = await import('../../../utils/imageOptimizer');
          const optimized = await downscaleBase64(proofImage, 1200, 0.8);
          const filename = `transfers/${spaceId}/${Date.now()}_proof.webp`;
          attachmentUrl = await uploadImageToStorage(optimized, filename);
        } catch (uploadErr) {
          console.error("Proof upload failed:", uploadErr);
        }
      }

      const formElement = document.createElement('form');
      
      const amountInput = document.createElement('input');
      amountInput.name = 'amount';
      amountInput.value = amount;
      formElement.appendChild(amountInput);

      const targetInput = document.createElement('input');
      targetInput.name = 'targetId';
      targetInput.value = targetId;
      formElement.appendChild(targetInput);

      const noteInput = document.createElement('input');
      noteInput.name = 'note';
      noteInput.value = note;
      formElement.appendChild(noteInput);
      
      const fakeEvent = {
        preventDefault: () => {},
        currentTarget: formElement,
      } as unknown as React.FormEvent<HTMLFormElement>;

      const effectivePayerId = fundingSource === 'shared_pool' ? SHARED_POOL_PAYER_ID : payerId;
      await handleAddExpense(fakeEvent, {
        overrideCategory: 'העברה/קיזוז',
        customPayerId: effectivePayerId,
        fundingSource,
        attachmentUrl,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} onClick={onClose}>
      <div 
        style={{ background: 'var(--bg-card)', width: '100%', maxWidth: '600px', borderTopLeftRadius: '24px', borderTopRightRadius: '24px', padding: '1.75rem 1.5rem 5.5rem', display: 'flex', flexDirection: 'column', gap: '1.35rem', animation: 'slideUp 0.3s ease-out', maxHeight: '90vh', overflowY: 'auto' }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 900, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
            💸 רישום העברה / החזר
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              style={{
                border: '1px solid #93c5fd',
                background: '#eff6ff',
                color: '#1d4ed8',
                borderRadius: '999px',
                padding: '0.32rem 0.65rem',
                fontSize: '0.75rem',
                fontWeight: 800,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              ❓ הסבר
            </button>
            <button onClick={onClose} style={{ background: 'var(--bg-hover)', border: 'none', width: '34px', height: '34px', borderRadius: '50%', cursor: 'pointer', fontSize: '1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>✕</button>
          </div>
        </div>

        <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          {/* Funding Source Selector in Simple Everyday Hebrew */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <label style={{ fontSize: '0.86rem', color: 'var(--text-primary)', fontWeight: 800 }}>
              מאיפה הכסף הגיע?
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
              <button
                type="button"
                onClick={() => handleSelectFundingSource('private_partner')}
                style={{
                  borderRadius: '14px',
                  padding: '0.72rem 0.6rem',
                  border: fundingSource === 'private_partner' ? '2px solid var(--primary)' : '1px solid var(--border-light)',
                  background: fundingSource === 'private_partner' ? 'rgba(99, 102, 241, 0.09)' : 'rgba(0,0,0,0.02)',
                  textAlign: 'right',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.22rem',
                }}
              >
                <span style={{ fontSize: '0.84rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                  👤 מהכיס של השותף
                </span>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                  העברה אישית מהחשבון שלו (או אחרי חלוקת מכירה)
                </span>
                {basePrivateAmount > 0 && (
                  <span style={{ fontSize: '0.75rem', fontWeight: 900, color: 'var(--primary)', marginTop: '2px' }}>
                    לסגירת חוב: ₪{basePrivateAmount.toLocaleString('he-IL')}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSelectFundingSource('shared_pool')}
                style={{
                  borderRadius: '14px',
                  padding: '0.72rem 0.6rem',
                  border: fundingSource === 'shared_pool' ? '2px solid #0284c7' : '1px solid var(--border-light)',
                  background: fundingSource === 'shared_pool' ? 'rgba(2, 132, 199, 0.09)' : 'rgba(0,0,0,0.02)',
                  textAlign: 'right',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.22rem',
                }}
              >
                <span style={{ fontSize: '0.84rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                  🏦 מכסף משותף
                </span>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                  מקופה, הלוואה משותפת או מכירה לפני חלוקה (100% החזר)
                </span>
                {sharedEquivalentForPreselected > 0 && (
                  <span style={{ fontSize: '0.75rem', fontWeight: 900, color: '#0284c7', marginTop: '2px' }}>
                    החזר מלא: ₪{sharedEquivalentForPreselected.toLocaleString('he-IL')}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>
              {fundingSource === 'shared_pool' ? 'כמה כסף משכת בפועל מהכסף המשותף? (₪)' : 'סכום שהועבר (₪)'}
            </label>
            <input 
              type="number" 
              value={amount}
              onChange={e => setAmount(e.target.value)}
              required 
              min="0.01" 
              step="0.01" 
              inputMode="decimal"
              placeholder="0.00" 
              style={{ padding: '0.875rem', borderRadius: '12px', border: '1.5px solid ' + (fundingSource === 'shared_pool' ? '#0284c7' : 'var(--primary)'), fontSize: '1.5rem', background: '#fff', fontWeight: 'bold', color: fundingSource === 'shared_pool' ? '#0284c7' : 'var(--primary)' }} 
            />
            {fundingSource === 'shared_pool' && (
              <div
                style={{
                  marginTop: '0.35rem',
                  padding: '0.65rem 0.8rem',
                  borderRadius: '12px',
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  color: '#1e3a8a',
                  fontSize: '0.76rem',
                  lineHeight: 1.48,
                  fontWeight: 700,
                }}
              >
                {Number(amount) > 0 ? (
                  <>
                    💡 <strong>למה רושמים כאן ₪{Number(amount).toLocaleString('he-IL')}?</strong> כי זה כסף משותף ששייך לשניכם יחד — משיכה של ₪{Number(amount).toLocaleString('he-IL')} מאפסת במדויק <strong>₪{computePrivateDebtEquivalent(Number(amount), receiverSharePercent).toLocaleString('he-IL')}</strong> מהיתרה בין השותפים, בלי שתהפוך לחייב!
                  </>
                ) : (
                  <>
                    💡 הזן את <strong>מלוא הסכום</strong> שמשכת מהכסף המשותף (למשל ₪10,000 על הוצאה של ₪10,000) — המערכת תאזן את היתרה בין השותפים אוטומטית!
                  </>
                )}
              </div>
            )}
          </div>

          {fundingSource === 'shared_pool' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>מי קיבל את ההחזר מהכסף המשותף?</label>
              <select
                required
                value={targetId}
                onChange={e => setTargetId(e.target.value)}
                style={{ padding: '0.875rem', borderRadius: '12px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'rgba(0,0,0,0.02)' }}
              >
                <option value="" disabled>בחר מי קיבל</option>
                <option value={myEffectiveId}>{user?.realName || 'אני'}</option>
                {validMembers.filter((m: any) => m.userId !== 'virtual_treasury_member').map((m: any) => (
                  <option key={'shared_to_'+m.userId} value={m.userId}>{m.name}</option>
                ))}
              </select>
            </div>
          ) : tab === 'transfer' ? (
            <div style={{ display: 'flex', gap: '1rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', flex: 1 }}>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>מאת (משלם)</label>
                <select 
                  required 
                  value={payerId}
                  onChange={e => setPayerId(e.target.value)}
                  style={{ padding: '0.875rem', borderRadius: '12px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'rgba(0,0,0,0.02)' }}
                >
                  <option value={myEffectiveId}>{user?.realName || 'אני'}</option>
                  {validMembers.filter((m: any) => m.userId !== 'virtual_treasury_member').map((m: any) => (
                    <option key={'from_'+m.userId} value={m.userId}>{m.name}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', flex: 1 }}>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>אל (מקבל)</label>
                <select 
                  required 
                  value={targetId}
                  onChange={e => setTargetId(e.target.value)}
                  style={{ padding: '0.875rem', borderRadius: '12px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'rgba(0,0,0,0.02)' }}
                >
                  <option value="" disabled>בחר מקבל</option>
                  <option value={myEffectiveId}>{user?.realName || 'אני'}</option>
                  {validMembers.filter((m: any) => m.userId !== 'virtual_treasury_member').map((m: any) => (
                    <option key={'to_'+m.userId} value={m.userId}>{m.name}</option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>מי קיבל את הכסף אליו?</label>
              <select 
                required 
                value={incomeHolderId}
                onChange={e => setIncomeHolderId(e.target.value)}
                style={{ padding: '0.875rem', borderRadius: '12px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'rgba(0,0,0,0.02)' }}
              >
                <option value={myEffectiveId}>{user?.realName || 'אני'}</option>
                {validMembers.filter((m: any) => m.userId !== 'virtual_treasury_member').map((m: any) => (
                  <option key={'held_'+m.userId} value={m.userId}>{m.name}</option>
                ))}
              </select>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>הערה (אופציונלי)</label>
            <input 
              type="text" 
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="למשל: סגירת חוב, תשלום מלקוח..." 
              style={{ padding: '0.875rem', borderRadius: '12px', border: '1px solid var(--border-light)', fontSize: '1rem', background: 'rgba(0,0,0,0.02)' }} 
            />
          </div>

          {/* Proof Attachment */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', background: 'rgba(0,0,0,0.02)', padding: '0.875rem', borderRadius: '12px', border: '1px dashed var(--border-light)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--text-secondary)' }}>
                📎 הוכחת העברה / אסמכתא (אופציונלי)
              </span>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={() => setIsScanning(true)}
                  style={{ background: 'var(--bg-card)', border: '1px solid var(--primary)', color: 'var(--primary)', padding: '0.4rem 0.75rem', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                  title="פתח סורק מסמכים"
                >
                  <span>📷</span>
                  <span>סרוק מסמך</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{ background: 'var(--bg-card)', border: '1px solid var(--border-light)', padding: '0.4rem 0.75rem', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                  title="בחר מגלריה / קבצים"
                >
                  <span>📁</span>
                  <span>{proofImage ? 'החלף קובץ' : 'בחר קובץ'}</span>
                </button>
              </div>
            </div>
            
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/*,application/pdf"
              style={{ display: 'none' }}
            />

            {proofImage && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'white', padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <img src={proofImage} alt="אסמכתא" style={{ width: '40px', height: '40px', objectFit: 'cover', borderRadius: '6px' }} />
                  <span style={{ fontSize: '0.8rem', color: '#10b981', fontWeight: 'bold' }}>✓ אסמכתא מצורפת</span>
                </div>
                <button
                  type="button"
                  onClick={() => setProofImage(null)}
                  style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '1.1rem', cursor: 'pointer', padding: '0.2rem 0.5rem' }}
                  title="הסר צילום"
                >
                  ✕
                </button>
              </div>
            )}
          </div>

          <button 
            type="submit" 
            disabled={isSubmitting}
            style={{ marginTop: '0.5rem', background: tab==='transfer' ? 'var(--primary)' : '#10b981', color: 'white', border: 'none', borderRadius: '16px', padding: '1rem', fontSize: '1.1rem', fontWeight: 'bold', cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.7 : 1, boxShadow: tab==='transfer' ? '0 4px 12px rgba(99,102,241,0.3)' : '0 4px 12px rgba(16,185,129,0.3)' }}
          >
            {isSubmitting ? 'מבצע ומעלה אסמכתא...' : 'אישור וביצוע'}
          </button>
        </form>
      </div>

      {showGuideModal && (
        <PartnerSettlementGuideModal
          onClose={() => setShowGuideModal(false)}
          samplePrivateAmount={basePrivateAmount > 0 ? basePrivateAmount : 5000}
          sampleSharedAmount={sharedEquivalentForPreselected > 0 ? sharedEquivalentForPreselected : 10000}
        />
      )}

      {isScanning && typeof document !== 'undefined' && (
        <ScannerModal
          hasFinance
          maxBytes={3000000}
          onClose={() => setIsScanning(false)}
          onComplete={(imgDataUrl) => {
            setProofImage(imgDataUrl);
            setIsScanning(false);
          }}
        />
      )}
    </div>
  );
}
