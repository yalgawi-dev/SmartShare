'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { createPortal } from 'react-dom';
import ContactSelector, { SelectedContact } from '../../common/ContactSelector';
import { useSpaces } from '../../../app/context/SpacesContext';
import { useAuth } from '../../../app/context/AuthContext';

export function PartnersInviteModal({ 
  space, 
  initialScopeFolder,
  onClose 
}: { 
  space: any; 
  initialScopeFolder?: any;
  onClose: () => void;
}) {
  const { spaces, createPendingInvite, updateFileShareItems } = useSpaces() as any;
  const { allUsers } = useAuth();
  const [successData, setSuccessData] = useState<{name: string, phone: string, text: string} | null>(null);
  const [copied, setCopied] = useState(false);
  const [isInviting, setIsInviting] = useState(false);
  const [partnerName, setPartnerName] = useState('');
  const [isRetroactive, setIsRetroactive] = useState(false);
  const [allocationMode, setAllocationMode] = useState<'from_creator' | 'equal' | 'proportional' | 'custom'>('from_creator');
  const [customShare, setCustomShare] = useState('10');
  const isFinancial = space.features?.includes('finance');
  const isSharedOnly = Boolean(space?.settings?.sharedExpensesOnly || space?.settings?.disableSettlements);

  // Scoped Access for FileShare / Vault: All Space vs Specific Folder
  const availableFolders = useMemo(() => {
    return Array.isArray(space.fileShareItems) ? space.fileShareItems.filter((i: any) => i.type === 'folder' && !i.deletedAt) : [];
  }, [space.fileShareItems]);

  const [scopeType, setScopeType] = useState<'all' | 'folder'>(() => initialScopeFolder ? 'folder' : 'all');
  const [selectedFolderId, setSelectedFolderId] = useState<string>(() => initialScopeFolder?.id || (availableFolders.length > 0 ? availableFolders[0].id : ''));
  const [partnerFolderRole, setPartnerFolderRole] = useState<'admin' | 'viewer'>('admin');

  // Existing active partners (excluding creator)
  const validMembers = useMemo(() => {
    return (space.members || []).filter((m: any) => m.isActive !== false && m.userId !== space.creatorId);
  }, [space.members, space.creatorId]);

  const creatorName = space.createdBy || 'יוצר המרחב';
  const currentCreatorShare = space.settings?.mySharePercentage ?? (validMembers.length > 0 ? Number((100 / (validMembers.length + 1)).toFixed(1)) : 100);

  // Manual shares state for custom mode
  const [manualShares, setManualShares] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    validMembers.forEach((m: any) => {
      initial[m.userId] = m.sharePercentage ?? Number((100 / (validMembers.length + 1)).toFixed(1));
    });
    return initial;
  });
  const [manualCreatorShare, setManualCreatorShare] = useState<number>(() => currentCreatorShare);
  const [manualGuestShare, setManualGuestShare] = useState<number>(10);
  const [confirmAsNewPartner, setConfirmAsNewPartner] = useState<boolean>(false);

  // Smart similarity detection against existing members and pending invites
  const matchCandidate = useMemo(() => {
    const query = partnerName.trim().toLowerCase();
    if (query.length < 2) return null;

    const allExisting: { name: string; type: 'member' | 'pending'; token?: string; userId?: string }[] = [];
    (space.members || []).forEach((m: any) => {
      if (m.name && m.userId !== space.creatorId && m.name !== 'שותף מוזמן') {
        allExisting.push({ name: m.name, type: 'member', userId: m.userId });
      }
    });
    (space.pendingInvites || []).forEach((inv: any) => {
      if (inv.name && inv.name !== 'שותף מוזמן') {
        allExisting.push({ name: inv.name, type: 'pending', token: inv.token, userId: inv.targetUserId });
      }
    });

    for (const item of allExisting) {
      const candidate = item.name.trim().toLowerCase();
      const isExact = candidate === query;
      const isSub = (candidate.length >= 3 && query.length >= 3) && (candidate.includes(query) || query.includes(candidate));
      if (isExact || isSub) {
        return {
          ...item,
          isExact,
          displayName: item.name
        };
      }
    }
    return null;
  }, [partnerName, space.members, space.pendingInvites, space.creatorId]);

  // Calculate planned shares based on mode
  const { plannedGuestShare, plannedCreatorShare, plannedPartnerShares } = useMemo(() => {
    if (!isFinancial) return { plannedGuestShare: 0, plannedCreatorShare: 100, plannedPartnerShares: {} };
    const totalCount = validMembers.length + 2; // existing partners + creator + new guest

    if (allocationMode === 'equal') {
      const totalPeople = validMembers.length + 2; // existing partners + creator + new guest
      const eachShare = Number((100 / totalPeople).toFixed(1));
      const pShares: Record<string, number> = {};
      let partnersSum = 0;
      validMembers.forEach((m: any) => {
        pShares[m.userId] = eachShare;
        partnersSum += eachShare;
      });
      const gShare = eachShare;
      const cShare = Number((100 - partnersSum - gShare).toFixed(1));
      return {
        plannedGuestShare: gShare,
        plannedCreatorShare: cShare,
        plannedPartnerShares: pShares
      };
    }

    if (allocationMode === 'proportional' && validMembers.length > 0) {
      const gShare = Math.min(99, Math.max(1, Number(customShare) || 10));
      const remaining = Math.max(0, 100 - gShare);
      
      let totalExisting = currentCreatorShare;
      validMembers.forEach((m: any) => {
        totalExisting += (m.sharePercentage ?? 0);
      });
      if (totalExisting <= 0) totalExisting = 100;

      const pShares: Record<string, number> = {};
      let partnersAssigned = 0;
      validMembers.forEach((m: any) => {
        const curr = m.sharePercentage ?? (100 / (validMembers.length + 1));
        const newP = Number(((curr / totalExisting) * remaining).toFixed(1));
        pShares[m.userId] = newP;
        partnersAssigned += newP;
      });

      const cShare = Number((100 - partnersAssigned - gShare).toFixed(1));
      return {
        plannedGuestShare: gShare,
        plannedCreatorShare: Math.max(0, cShare),
        plannedPartnerShares: pShares
      };
    }

    if (allocationMode === 'custom') {
      return {
        plannedGuestShare: manualGuestShare,
        plannedCreatorShare: manualCreatorShare,
        plannedPartnerShares: manualShares
      };
    }

    // Default: 'from_creator'
    const gShare = Math.min(100, Math.max(1, Number(customShare) || 10));
    const pShares: Record<string, number> = {};
    validMembers.forEach((m: any) => {
      pShares[m.userId] = m.sharePercentage ?? Number((100 / (validMembers.length + 1)).toFixed(1));
    });
    const cShare = Number(Math.max(0, currentCreatorShare - gShare).toFixed(1));

    return {
      plannedGuestShare: gShare,
      plannedCreatorShare: cShare,
      plannedPartnerShares: pShares
    };
  }, [allocationMode, customShare, validMembers, currentCreatorShare, manualGuestShare, manualCreatorShare, manualShares]);

  const totalCalculated = useMemo(() => {
    let sum = plannedGuestShare + plannedCreatorShare;
    Object.values(plannedPartnerShares).forEach(v => { sum += v; });
    return Number(sum.toFixed(1));
  }, [plannedGuestShare, plannedCreatorShare, plannedPartnerShares]);

  const isBalanced = !isFinancial || Math.abs(totalCalculated - 100) < 0.2;

  const handleGenerateLink = async (contactName?: string, targetUserId?: string) => {
    if (!isBalanced) {
      alert('סך כל האחוזים חייב להגיע בדיוק ל-100% לפני יצירת ההזמנה');
      return null;
    }

    const token = 'guest_' + Math.random().toString(36).substr(2, 9);
    
    // Build clean, short invite link (no sensitive plan JSON in URL)
    const url = new URL('/space/' + space.id, window.location.origin);
    url.searchParams.set('invite', token);
    const link = url.toString();

    let resolvedName = (contactName || partnerName || '').trim();
    if (confirmAsNewPartner && matchCandidate && resolvedName.toLowerCase() === matchCandidate.displayName.toLowerCase()) {
      resolvedName = `${resolvedName} (חדש)`;
    }

    // Resolve targetUserId automatically if the inviter typed a name of an existing authenticated partner/user
    let effectiveTargetUserId = targetUserId;
    if (!effectiveTargetUserId && resolvedName && !confirmAsNewPartner) {
      const q = resolvedName.toLowerCase();
      for (const s of (spaces || [])) {
        const foundMember = (s.members || []).find((m: any) => {
          if (!m.userId || String(m.userId).startsWith('guest_') || m.userId === space.creatorId) return false;
          const mName = (m.name || '').trim().toLowerCase();
          return mName === q || (q.length >= 3 && mName.split(' ')[0] === q);
        });
        if (foundMember) {
          effectiveTargetUserId = foundMember.userId;
          break;
        }
      }
      if (!effectiveTargetUserId && Array.isArray(allUsers) && allUsers.length > 0) {
        const foundUser = allUsers.find((u: any) => {
          if (!u.id || u.isAnonymous || u.id === space.creatorId) return false;
          const hasIdentity = Boolean(u.phone || u.email || (u.realName && u.realName !== 'אורח' && u.realName !== 'אורח אנונימי'));
          if (!hasIdentity) return false;
          const rName = (u.realName || '').trim().toLowerCase();
          const nName = (u.nickname || '').trim().toLowerCase();
          return rName === q || nName === q || (q.length >= 3 && rName.split(' ')[0] === q);
        });
        if (foundUser) {
          effectiveTargetUserId = foundUser.id;
        }
      }
    }

    await createPendingInvite(space.id, {
      token,
      name: resolvedName,
      isRetroactive,
      guestShare: plannedGuestShare,
      creatorShare: plannedCreatorShare,
      partnerShares: plannedPartnerShares, 
      targetUserId: effectiveTargetUserId
    });

    // If invitation is scoped to a specific folder in FileShare, immediately assign the partner or pending token to the folder
    if (scopeType === 'folder' && selectedFolderId && updateFileShareItems && Array.isArray(space.fileShareItems)) {
      try {
        const targetFolder = availableFolders.find((f: any) => f.id === selectedFolderId);
        const folderNameForText = targetFolder?.name || 'תיקייה ספציפית';
        const partnerIdentifier = effectiveTargetUserId || `pending_${token}`;
        
        const updatedItems = space.fileShareItems.map((item: any) => {
          if (item.id === selectedFolderId) {
            const currentAllowed = Array.isArray(item.allowedPartners) ? [...item.allowedPartners] : [];
            const nextAllowed = currentAllowed.filter((id: string) => id !== '__only_me__' && id !== '__creator_vault_secret__');
            if (!nextAllowed.includes(partnerIdentifier)) nextAllowed.push(partnerIdentifier);

            const currentConfigs = Array.isArray(item.folderPartners) ? [...item.folderPartners] : [];
            const nextConfigs = currentConfigs.filter((fp: any) => fp.partnerId !== partnerIdentifier);
            nextConfigs.push({
              partnerId: partnerIdentifier,
              name: resolvedName,
              role: partnerFolderRole,
              partnerType: 'general',
              assignedAt: Date.now()
            });

            return {
              ...item,
              allowedPartners: nextAllowed,
              folderPartners: nextConfigs
            };
          }
          return item;
        });

        await updateFileShareItems(space.id, updatedItems);
      } catch (scopeErr) {
        console.warn('Failed to auto-bind folder scope:', scopeErr);
      }
    }

    const shareTitle = 'הזמנה להצטרפות למרחב ' + space.title;
    const greeting = resolvedName ? `היי ${resolvedName}! 👋` : 'היי! 👋';
    const cleanCreator = creatorName ? `${creatorName}` : 'מנהל המרחב';
    const folderScopeNotice = (scopeType === 'folder' && selectedFolderId)
      ? `\n📁 הוגדרה עבורך גישת ${partnerFolderRole === 'admin' ? 'ניהול' : 'צפייה'} ייעודית בתיקיית "${availableFolders.find((f: any) => f.id === selectedFolderId)?.name || 'פרויקט'}".`
      : '';
    
    const shareText = isFinancial 
      ? `${greeting}\n\n${cleanCreator} הזמין אותך להצטרף כשותף למרחב:\n🌟 "${space.title}"${folderScopeNotice}\n\n🤝 הוגדר עבורך חלק של ${plannedGuestShare}% בפרויקט.\n\nלהצטרפות וכניסה ישירה:\n👇\n${link}` 
      : `${greeting}\n\n${cleanCreator} הזמין אותך לשתף פעולה במרחב:\n🌟 "${space.title}"${folderScopeNotice}\n\nלהצטרפות וכניסה ישירה:\n👇\n${link}`;

    return { link, shareTitle, shareText };
  };

  const handleContactSelect = async (contact: SelectedContact) => {
    setIsInviting(true);
    const data = await handleGenerateLink(contact.name, contact.userId);
    if (!data) {
      setIsInviting(false);
      return;
    }
    
    if (contact.userId && !String(contact.userId).startsWith('guest_')) {
      let realPhone = contact.phone;
      if (realPhone === 'משתמש פנימי' || realPhone === 'שותף קיים במערכת') {
        try {
          const userDoc = await getDoc(doc(db, 'users', contact.userId));
          if (userDoc.exists() && userDoc.data().phone) {
            realPhone = userDoc.data().phone;
          } else {
            realPhone = '';
          }
        } catch (e) {
          console.error("Failed to fetch user phone", e);
          realPhone = '';
        }
      }
      
      // In-app success state (partner is now immediately active in space.members!)
      setSuccessData({
        name: contact.name,
        phone: realPhone,
        text: data.shareText
      });
      setIsInviting(false);
    } else {
      // External WhatsApp flow
      const whatsappUrl = `https://wa.me/${contact.phone.replace(/\D/g, '')}?text=${encodeURIComponent(data.shareText)}`;
      window.open(whatsappUrl, '_blank');
      onClose();
      setIsInviting(false);
    }
  };

  const [inviteType, setInviteType] = useState<'single' | 'group'>('single');
  const [step, setStep] = useState<1 | 2>(1);
  const [inviteMethod, setInviteMethod] = useState<'existing_user' | 'whatsapp' | 'link'>('existing_user');

  const handleGenerateGroupLink = () => {
    const url = new URL('/space/' + space.id, window.location.origin);
    url.searchParams.set('groupInvite', 'true');
    url.searchParams.set('inviter', creatorName);
    if (space.creatorId) {
      url.searchParams.set('inviterId', space.creatorId);
    }
    const link = url.toString();
    const shareTitle = `הזמנה להצטרפות למרחב ${space.title}`;
    const cleanCreator = creatorName ? `${creatorName}` : 'מנהל המרחב';
    const shareText = `היי לכולם! 📢\n\n${cleanCreator} מזמין אתכם להצטרף למרחב:\n🌟 "${space.title}"\n\nלהצטרפות ורישום למרחב לחצו כאן:\n👇\n${link}\n\n*לתשומת לבכם: הגישה למרחב תתקבל ברגע ש-${cleanCreator} יאשר את הצטרפותכם.*`;
    return { link, shareTitle, shareText };
  };

  const handleGroupNativeShare = async () => {
    const data = handleGenerateGroupLink();
    if (navigator.share) {
      try {
        await navigator.share({
          title: data.shareTitle,
          text: data.shareText,
        });
      } catch (err) {
        console.error('Error sharing group link:', err);
      }
    } else {
      handleGroupCopy();
    }
    onClose();
  };

  const handleGroupCopy = () => {
    const data = handleGenerateGroupLink();
    navigator.clipboard.writeText(data.shareText);
    setCopied(true);
    setTimeout(() => { setCopied(false); onClose(); }, 1500);
  };

  const handleGroupWhatsApp = () => {
    const data = handleGenerateGroupLink();
    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(data.shareText)}`;
    window.open(whatsappUrl, '_blank');
    onClose();
  };

  const handleNativeShare = async () => {
    const data = await handleGenerateLink(partnerName.trim() || undefined);
    if (!data) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: data.shareTitle,
          text: data.shareText,
        });
      } catch (err) {
        console.error('Error sharing:', err);
      }
    } else {
      // Fallback: copy the complete personalized invitation text
      navigator.clipboard.writeText(data.shareText);
      setCopied(true);
    }
    onClose();
  };

  const handlePersonalWhatsApp = async () => {
    const data = await handleGenerateLink(partnerName.trim() || undefined);
    if (!data) return;
    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(data.shareText)}`;
    window.open(whatsappUrl, '_blank');
    onClose();
  };

  const handleCopy = async () => {
    const data = await handleGenerateLink(partnerName.trim() || undefined);
    if (!data) return;
    // Copy the full invitation text including personal greeting and link
    navigator.clipboard.writeText(data.shareText);
    setCopied(true);
    setTimeout(() => { setCopied(false); onClose(); }, 1500);
  };


  return createPortal(
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', zIndex: 999999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ background: 'white', padding: '1.75rem', borderRadius: '20px', width: '100%', maxWidth: '440px', maxHeight: '90vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.25rem', color: '#1e293b', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)' }}>
        
        {isInviting ? (
          <div style={{ textAlign: 'center', padding: '2rem 0', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ width: '40px', height: '40px', border: '3px solid #f1f5f9', borderTop: '3px solid #3b82f6', borderRadius: '50%', animation: 'spin 1s linear infinite', marginBottom: '1rem' }} />
            <p style={{ color: '#64748b', fontWeight: 'bold' }}>שולח הזמנה...</p>
            <style>{`
              @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
            `}</style>
          </div>
        ) : successData ? (
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <div style={{ width: '60px', height: '60px', background: '#22c55e', color: 'white', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem' }}>
              <svg width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"></path></svg>
            </div>
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.25rem' }}>השותף צורף למרחב בהצלחה! 🎉</h3>
            <p style={{ margin: '0 0 1rem', color: '#64748b', lineHeight: '1.5' }}>
              המשתמש <strong>{successData.name}</strong> מאומת באפליקציה ולכן צורף מיידית כשותף פעיל במרחב. המרחב כבר מופיע ברשימת המרחבים שלו ללא צורך באישור נוסף!
            </p>
            
            {successData.phone && (
              <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '12px', border: '1px dashed #cbd5e1', marginBottom: '1.5rem' }}>
                <p style={{ fontSize: '0.85rem', color: '#475569', margin: '0 0 0.75rem 0' }}>כתוספת (אופציונלי), תוכל לשלוח לו גם תזכורת אישית בווטסאפ:</p>
                <button onClick={() => {
                  const whatsappUrl = `https://wa.me/${successData.phone.replace(/\D/g, '')}?text=${encodeURIComponent(successData.text)}`;
                  window.open(whatsappUrl, '_blank');
                  onClose();
                }} style={{ width: '100%', padding: '0.75rem', background: '#25D366', color: 'white', border: 'none', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                  <svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                  שלח תזכורת (לא חובה)
                </button>
              </div>
            )}
            <button onClick={onClose} style={{ width: '100%', padding: '0.75rem', background: '#f1f5f9', color: '#334155', border: 'none', borderRadius: '10px', fontWeight: 'bold', cursor: 'pointer' }}>
              הבנתי, סגור חלון
            </button>
          </div>
        ) : (
          <div style={{ width: '100%' }}>
          {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <h3 style={{ margin: 0, color: '#0f172a', fontSize: '1.25rem', fontWeight: 800 }}>
                {inviteType === 'group' ? 'הזמנת קבוצה (ועד בית / שיתוף מרובה)' : (isFinancial ? 'הזמנת שותף פיננסי' : 'הזמנת שותף למרחב')}
              </h3>
              <span style={{ fontSize: '0.75rem', background: '#e0e7ff', color: '#4338ca', padding: '2px 6px', borderRadius: '6px', fontWeight: 'bold' }}>v6.8.61</span>
            </div>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>
              {step === 1 ? 'שלב 1 מתוך 2: הגדרת סוג ההזמנה והיקף הגישה' : 'שלב 2 מתוך 2: בחירת המוזמן ואופן השליחה'}
            </p>
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: '#64748b' }}>×</button>
        </div>

        {/* ================= STEP 1: הגדרת גישה ותחום ================= */}
        {step === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {/* Step 1: קוביה מעוצבת סוג ההזמנה */}
            <div style={{ 
              background: '#f0f7ff', 
              border: '1.5px solid #bfdbfe', 
              borderRadius: '16px', 
              padding: '0.85rem', 
              boxShadow: '0 2px 6px rgba(59, 130, 246, 0.05)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem' }}>
                <span style={{ background: '#2563eb', color: 'white', borderRadius: '8px', padding: '2px 8px', fontSize: '0.75rem', fontWeight: 800 }}>סוג שותף</span>
                <span style={{ fontSize: '0.9rem', fontWeight: 800, color: '#1e3a8a' }}>למי מיועדת ההזמנה?</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', background: '#ffffff', padding: '0.35rem', borderRadius: '12px', border: '1px solid #dbeafe' }}>
                <button
                  type="button"
                  onClick={() => setInviteType('single')}
                  style={{
                    padding: '0.65rem 0.5rem',
                    borderRadius: '10px',
                    border: inviteType === 'single' ? '2px solid #2563eb' : 'none',
                    background: inviteType === 'single' ? '#eff6ff' : 'transparent',
                    color: inviteType === 'single' ? '#1e40af' : '#64748b',
                    fontWeight: 800,
                    fontSize: '0.9rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                    transition: 'all 0.2s'
                  }}
                >
                  <span>👤</span>
                  <span>הזמנת יחיד</span>
                  <span style={{ fontSize: '0.7rem', color: '#16a34a', fontWeight: 'bold' }}>(מיידי)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setInviteType('group')}
                  style={{
                    padding: '0.65rem 0.5rem',
                    borderRadius: '10px',
                    border: inviteType === 'group' ? '2px solid #4f46e5' : 'none',
                    background: inviteType === 'group' ? '#eef2ff' : 'transparent',
                    color: inviteType === 'group' ? '#3730a3' : '#64748b',
                    fontWeight: 800,
                    fontSize: '0.9rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                    transition: 'all 0.2s'
                  }}
                >
                  <span>👥</span>
                  <span>הזמנת קבוצה</span>
                  <span style={{ fontSize: '0.7rem', color: '#d97706', fontWeight: 'bold' }}>(דורש אישור)</span>
                </button>
              </div>
            </div>

            {/* Partnership Privacy Guardrail — prevents accidentally mixing unrelated partners in one Space! */}
            {validMembers.length > 0 && (
              <div
                dir="rtl"
                style={{
                  background: '#fffbeb',
                  border: '1.5px solid #fcd34d',
                  borderRadius: '14px',
                  padding: '0.75rem 0.9rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                }}
              >
                <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#92400e', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <span>🛡️</span>
                  <span>שים לב לפרטיות השותפים במרחב</span>
                </div>
                <div style={{ fontSize: '0.76rem', color: '#78350f', lineHeight: 1.5 }}>
                  כל שותף שתזמין לכאן יראה את כל הנכסים, המסמכים והשותפים שכבר נמצאים במרחב (
                  <strong>
                    {validMembers
                      .slice(0, 3)
                      .map((m: any) => m.name || 'שותף')
                      .join(', ')}
                    {validMembers.length > 3 ? ` ועוד ${validMembers.length - 3}` : ''}
                  </strong>
                  ). אם אין ביניהם קשר עסקי — פתח מרחב נפרד לשותפות החדשה!
                </div>
                <Link
                  href="/space/new"
                  onClick={onClose}
                  style={{
                    alignSelf: 'flex-start',
                    textDecoration: 'none',
                    background: '#ffffff',
                    border: '1px solid #f59e0b',
                    color: '#92400e',
                    borderRadius: '9px',
                    padding: '0.35rem 0.75rem',
                    fontSize: '0.75rem',
                    fontWeight: 900,
                  }}
                >
                  ➕ פתח מרחב נפרד לשותפות חדשה
                </Link>
              </div>
            )}

            {/* Scoped Area Selector (All Space vs Specific Folder) */}
            {availableFolders.length > 0 && (
              <div style={{
                background: '#f8fafc',
                border: '1.5px solid #e2e8f0',
                borderRadius: '16px',
                padding: '0.85rem',
                boxShadow: '0 2px 6px rgba(0, 0, 0, 0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <span style={{ background: '#475569', color: 'white', borderRadius: '8px', padding: '2px 8px', fontSize: '0.75rem', fontWeight: 800 }}>היקף שותפות</span>
                    <span style={{ fontSize: '0.9rem', fontWeight: 800, color: '#1e293b' }}>לאיזה תחום השותף מצטרף?</span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', marginBottom: '0.6rem' }}>
                  <button
                    type="button"
                    onClick={() => setScopeType('all')}
                    style={{
                      padding: '0.65rem 0.5rem',
                      borderRadius: '10px',
                      border: scopeType === 'all' ? '2px solid var(--primary, #4f46e5)' : '1px solid #cbd5e1',
                      background: scopeType === 'all' ? 'rgba(99, 102, 241, 0.08)' : '#ffffff',
                      color: scopeType === 'all' ? 'var(--primary, #4f46e5)' : '#475569',
                      fontWeight: 800,
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem'
                    }}
                  >
                    <span>🌐</span>
                    <span>כל המרחב (מלא)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setScopeType('folder')}
                    style={{
                      padding: '0.65rem 0.5rem',
                      borderRadius: '10px',
                      border: scopeType === 'folder' ? '2px solid #059669' : '1px solid #cbd5e1',
                      background: scopeType === 'folder' ? '#ecfdf5' : '#ffffff',
                      color: scopeType === 'folder' ? '#047857' : '#475569',
                      fontWeight: 800,
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem'
                    }}
                  >
                    <span>📁</span>
                    <span>תיקייה ספציפית בלבד</span>
                  </button>
                </div>

                {scopeType === 'folder' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px dashed #cbd5e1' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#334155' }}>בחר תיקייה לשיוך:</label>
                      <select
                        value={selectedFolderId}
                        onChange={e => setSelectedFolderId(e.target.value)}
                        style={{
                          padding: '0.55rem 0.75rem',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e1',
                          fontSize: '0.88rem',
                          fontWeight: 700,
                          background: '#ffffff',
                          color: '#0f172a'
                        }}
                      >
                        {availableFolders.map((f: any) => (
                          <option key={f.id} value={f.id}>📁 {f.name}</option>
                        ))}
                      </select>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#334155' }}>הרשאת השותף בתיקייה:</span>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => setPartnerFolderRole('admin')}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            border: partnerFolderRole === 'admin' ? '1.5px solid #059669' : '1px solid #cbd5e1',
                            background: partnerFolderRole === 'admin' ? '#ecfdf5' : '#ffffff',
                            color: partnerFolderRole === 'admin' ? '#047857' : '#64748b',
                            fontWeight: 800,
                            fontSize: '0.78rem',
                            cursor: 'pointer'
                          }}
                        >
                          ⚡ מנהל תיקייה (העלאה ועריכה)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPartnerFolderRole('viewer')}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            border: partnerFolderRole === 'viewer' ? '1.5px solid #3b82f6' : '1px solid #cbd5e1',
                            background: partnerFolderRole === 'viewer' ? '#eff6ff' : '#ffffff',
                            color: partnerFolderRole === 'viewer' ? '#1d4ed8' : '#64748b',
                            fontWeight: 800,
                            fontSize: '0.78rem',
                            cursor: 'pointer'
                          }}
                        >
                          👁️ צפייה בלבד
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Financial Sharing Controls (If applicable and not folder scoped) */}
            {inviteType === 'single' && isFinancial && !isSharedOnly && scopeType !== 'folder' && space.features?.includes("finance") && (
              <>
                <div style={{ 
                  background: '#faf5ff', 
                  border: '1.5px solid #e9d5ff', 
                  borderRadius: '16px', 
                  padding: '0.85rem', 
                  boxShadow: '0 2px 6px rgba(147, 51, 234, 0.05)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem' }}>
                    <span style={{ background: '#7c3aed', color: 'white', borderRadius: '8px', padding: '2px 8px', fontSize: '0.75rem', fontWeight: 800 }}>חלוקת אחוזים</span>
                    <span style={{ fontSize: '0.9rem', fontWeight: 800, color: '#581c87' }}>איך לחשב את אחוזי ההשתתפות?</span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => setAllocationMode('from_creator')}
                      style={{
                        padding: '0.6rem 0.5rem',
                        borderRadius: '10px',
                        border: allocationMode === 'from_creator' ? '2px solid var(--primary, #3b82f6)' : '1px solid #e2e8f0',
                        background: allocationMode === 'from_creator' ? 'rgba(59, 130, 246, 0.08)' : '#f8fafc',
                        color: allocationMode === 'from_creator' ? 'var(--primary, #3b82f6)' : '#475569',
                        fontWeight: allocationMode === 'from_creator' ? 'bold' : 'normal',
                        cursor: 'pointer',
                        fontSize: '0.8rem',
                        textAlign: 'center'
                      }}
                    >
                      👑 מהיוצר בלבד
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllocationMode('equal')}
                      style={{
                        padding: '0.6rem 0.5rem',
                        borderRadius: '10px',
                        border: allocationMode === 'equal' ? '2px solid var(--primary, #3b82f6)' : '1px solid #e2e8f0',
                        background: allocationMode === 'equal' ? 'rgba(59, 130, 246, 0.08)' : '#f8fafc',
                        color: allocationMode === 'equal' ? 'var(--primary, #3b82f6)' : '#475569',
                        fontWeight: allocationMode === 'equal' ? 'bold' : 'normal',
                        cursor: 'pointer',
                        fontSize: '0.8rem',
                        textAlign: 'center'
                      }}
                    >
                      ⚖️ שווה בשווה
                    </button>
                    {validMembers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAllocationMode('proportional')}
                        style={{
                          padding: '0.6rem 0.5rem',
                          borderRadius: '10px',
                          border: allocationMode === 'proportional' ? '2px solid var(--primary, #3b82f6)' : '1px solid #e2e8f0',
                          background: allocationMode === 'proportional' ? 'rgba(59, 130, 246, 0.08)' : '#f8fafc',
                          color: allocationMode === 'proportional' ? 'var(--primary, #3b82f6)' : '#475569',
                          fontWeight: allocationMode === 'proportional' ? 'bold' : 'normal',
                          cursor: 'pointer',
                          fontSize: '0.8rem',
                          textAlign: 'center'
                        }}
                      >
                        📉 דילול יחסי (3+)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAllocationMode('custom')}
                      style={{
                        padding: '0.6rem 0.5rem',
                        borderRadius: '10px',
                        border: allocationMode === 'custom' ? '2px solid var(--primary, #3b82f6)' : '1px solid #e2e8f0',
                        background: allocationMode === 'custom' ? 'rgba(59, 130, 246, 0.08)' : '#f8fafc',
                        color: allocationMode === 'custom' ? 'var(--primary, #3b82f6)' : '#475569',
                        fontWeight: allocationMode === 'custom' ? 'bold' : 'normal',
                        cursor: 'pointer',
                        fontSize: '0.8rem',
                        textAlign: 'center',
                        gridColumn: validMembers.length === 0 ? 'span 2' : 'auto'
                      }}
                    >
                      ✍️ התאמה ידנית
                    </button>
                  </div>
                </div>

                {/* Share input for from_creator and proportional */}
                {(allocationMode === 'from_creator' || allocationMode === 'proportional') && (
                  <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '500', color: '#334155' }}>
                        אחוז לשותף החדש:
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <input 
                          type="number" 
                          min="1" 
                          max="99"
                          value={customShare}
                          onChange={e => setCustomShare(e.target.value)}
                          onFocus={e => { const el = e.target; setTimeout(() => el.select(), 10); }}
                          onClick={e => (e.target as HTMLInputElement).select()}
                          style={{ width: '65px', padding: '0.4rem', borderRadius: '8px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 'bold' }}
                        />
                        <span style={{ fontWeight: 'bold', color: '#64748b' }}>%</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Custom manual editor */}
                {allocationMode === 'custom' && (
                  <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: '12px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: 'bold' }}>👑 {creatorName} (יוצר):</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <input 
                          type="number" 
                          value={manualCreatorShare} 
                          onChange={e => setManualCreatorShare(Number(e.target.value) || 0)}
                          onFocus={e => { const el = e.target; setTimeout(() => el.select(), 10); }}
                          onClick={e => (e.target as HTMLInputElement).select()}
                          style={{ width: '60px', padding: '0.3rem', borderRadius: '6px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 'bold' }}
                        />
                        <span>%</span>
                      </div>
                    </div>
                    {validMembers.map((m: any) => (
                      <div key={m.userId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.85rem' }}>👤 {m.name}:</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <input 
                            type="number" 
                            value={manualShares[m.userId] ?? 0} 
                            onChange={e => setManualShares({ ...manualShares, [m.userId]: Number(e.target.value) || 0 })}
                            onFocus={e => { const el = e.target; setTimeout(() => el.select(), 10); }}
                            onClick={e => (e.target as HTMLInputElement).select()}
                            style={{ width: '60px', padding: '0.3rem', borderRadius: '6px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 'bold' }}
                          />
                          <span>%</span>
                        </div>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #e2e8f0', paddingTop: '0.5rem' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--primary)' }}>🆕 {partnerName.trim() || 'שותף חדש'}:</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <input 
                          type="number" 
                          value={manualGuestShare} 
                          onChange={e => setManualGuestShare(Number(e.target.value) || 0)}
                          onFocus={e => { const el = e.target; setTimeout(() => el.select(), 10); }}
                          onClick={e => (e.target as HTMLInputElement).select()}
                          style={{ width: '60px', padding: '0.3rem', borderRadius: '6px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 'bold' }}
                        />
                        <span>%</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Live Preview Breakdown */}
                <div style={{ background: '#f1f5f9', padding: '0.75rem 1rem', borderRadius: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 'bold', color: '#475569' }}>
                      תצוגה מקדימה: חלוקת האחוזים החדשה
                    </span>
                    <span style={{ fontSize: '0.8rem', fontWeight: 'bold', color: isBalanced ? '#10b981' : '#ef4444' }}>
                      סה״כ: {totalCalculated}% {isBalanced ? '✓' : '(לא מאוזן)'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.85rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>👑 {creatorName}:</span>
                      <span style={{ fontWeight: 'bold' }}>{plannedCreatorShare}%</span>
                    </div>
                    {validMembers.map((m: any) => (
                      <div key={m.userId} style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>👤 {m.name}:</span>
                        <span style={{ fontWeight: 'bold' }}>{plannedPartnerShares[m.userId]}%</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--primary, #3b82f6)', fontWeight: 'bold' }}>
                      <span>🆕 {partnerName.trim() || 'שותף מוזמן'}:</span>
                      <span>{plannedGuestShare}%</span>
                    </div>
                  </div>
                </div>

                {/* Retroactive Invoices */}
                {space.invoices && space.invoices.length > 0 && (
                  <div style={{ 
                    background: '#fffbeb', 
                    border: '1.5px solid #fde68a', 
                    borderRadius: '16px', 
                    padding: '0.85rem', 
                    boxShadow: '0 2px 6px rgba(217, 119, 6, 0.05)'
                  }}>
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', cursor: 'pointer' }}>
                      <input 
                        type="checkbox" 
                        checked={isRetroactive} 
                        onChange={e => setIsRetroactive(e.target.checked)}
                        style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: '#d97706' }}
                      />
                      <div>
                        <div style={{ fontWeight: 'bold', color: '#0f172a', fontSize: '0.95rem' }}>חיוב רטרואקטיבי בהוצאות קודמות</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.2rem', lineHeight: '1.4' }}>
                          {isRetroactive ? 
                            'השותף ישתתף בכל ההוצאות שהיו במרחב מיום פתיחתו.' : 
                            'ברירת מחדל: השותף פטור מהוצאות עבר ויחויב רק מהוצאות עתידיות והלאה.'}
                        </div>
                      </div>
                    </label>
                  </div>
                )}
              </>
            )}

            {/* Next Step Button */}
            <button
              type="button"
              onClick={() => setStep(2)}
              disabled={scopeType !== 'folder' && !isBalanced}
              style={{
                width: '100%',
                padding: '0.9rem',
                marginTop: '0.5rem',
                background: (scopeType !== 'folder' && !isBalanced) ? '#cbd5e1' : 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                color: 'white',
                border: 'none',
                borderRadius: '14px',
                fontWeight: 800,
                fontSize: '1rem',
                cursor: (scopeType !== 'folder' && !isBalanced) ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                boxShadow: (scopeType !== 'folder' && !isBalanced) ? 'none' : '0 4px 14px rgba(79, 70, 229, 0.35)',
                transition: 'all 0.2s'
              }}
            >
              <span>המשך לשלב 2: בחירת איש קשר ושליחה</span>
              <span>←</span>
            </button>
          </div>
        )}

        {/* ================= STEP 2: בחירת איש קשר ושליחה ================= */}
        {step === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {inviteType === 'group' ? (
              /* Group Invite Layout */
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '0.25rem 0' }}>
                <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '16px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.5rem' }}>
                    <span style={{ fontSize: '1.3rem' }}>📢</span>
                    <span style={{ fontWeight: 800, color: '#1e293b', fontSize: '1rem' }}>שליחה מרוכזת לקבוצת ווטסאפ</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b', lineHeight: 1.5 }}>
                    מתאים לקבוצות של 10, 20 או 30 משתתפים (כגון ועד בית או צוות). שולחים קישור יחיד לכולם.
                    כל מי שנרשם דרך הקישור <strong>יהיה נעול</strong> ויראה הודעה: <em>&quot;הגישה תתקבל ברגע ש-{creatorName} יאשר את הצטרפותכם&quot;</em>.
                  </p>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <button
                    onClick={handleGroupWhatsApp}
                    style={{
                      width: '100%',
                      padding: '1rem',
                      background: '#25D366',
                      color: 'white',
                      border: 'none',
                      borderRadius: '14px',
                      fontWeight: 800,
                      fontSize: '1.05rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.6rem',
                      boxShadow: '0 8px 16px -4px rgba(37, 211, 102, 0.4)'
                    }}
                  >
                    <svg width="22" height="22" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                    <span>שלח קישור ישירות לקבוצת ווטסאפ</span>
                  </button>

                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    {typeof navigator !== 'undefined' && 'share' in navigator && (
                      <button
                        onClick={handleGroupNativeShare}
                        style={{
                          flex: 1,
                          padding: '0.85rem',
                          background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                          color: 'white',
                          border: 'none',
                          borderRadius: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.4rem'
                        }}
                      >
                        <span>📤</span>
                        <span>שתף ביישומים</span>
                      </button>
                    )}
                    <button
                      onClick={handleGroupCopy}
                      style={{
                        flex: 1,
                        padding: '0.85rem',
                        background: '#f8fafc',
                        color: '#0f172a',
                        border: '1px solid #cbd5e1',
                        borderRadius: '12px',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      {copied ? '✓ הועתק!' : '📋 העתק הודעה'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* Single Partner 3-Way Choice: In-app partner vs WhatsApp vs Direct Link */
              <>
                {/* 3 Tabs to select sending channel */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#334155' }}>בחר איך לצרף או לשלוח לשותף:</span>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.35rem', background: '#f1f5f9', padding: '4px', borderRadius: '12px' }}>
                    <button
                      type="button"
                      onClick={() => setInviteMethod('existing_user')}
                      style={{
                        padding: '0.6rem 0.3rem',
                        borderRadius: '9px',
                        border: inviteMethod === 'existing_user' ? '1.5px solid #4f46e5' : 'none',
                        background: inviteMethod === 'existing_user' ? '#ffffff' : 'transparent',
                        color: inviteMethod === 'existing_user' ? '#4f46e5' : '#64748b',
                        fontWeight: 800,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.2rem',
                        boxShadow: inviteMethod === 'existing_user' ? '0 2px 4px rgba(0,0,0,0.06)' : 'none'
                      }}
                    >
                      <span style={{ fontSize: '1.1rem' }}>👥</span>
                      <span>שותף קיים</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setInviteMethod('whatsapp')}
                      style={{
                        padding: '0.6rem 0.3rem',
                        borderRadius: '9px',
                        border: inviteMethod === 'whatsapp' ? '1.5px solid #16a34a' : 'none',
                        background: inviteMethod === 'whatsapp' ? '#ffffff' : 'transparent',
                        color: inviteMethod === 'whatsapp' ? '#15803d' : '#64748b',
                        fontWeight: 800,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.2rem',
                        boxShadow: inviteMethod === 'whatsapp' ? '0 2px 4px rgba(0,0,0,0.06)' : 'none'
                      }}
                    >
                      <span style={{ fontSize: '1.1rem' }}>💬</span>
                      <span>הודעת ווטסאפ</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setInviteMethod('link')}
                      style={{
                        padding: '0.6rem 0.3rem',
                        borderRadius: '9px',
                        border: inviteMethod === 'link' ? '1.5px solid #2563eb' : 'none',
                        background: inviteMethod === 'link' ? '#ffffff' : 'transparent',
                        color: inviteMethod === 'link' ? '#1d4ed8' : '#64748b',
                        fontWeight: 800,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.2rem',
                        boxShadow: inviteMethod === 'link' ? '0 2px 4px rgba(0,0,0,0.06)' : 'none'
                      }}
                    >
                      <span style={{ fontSize: '1.1rem' }}>🔗</span>
                      <span>קישור להעתקה</span>
                    </button>
                  </div>
                </div>

                {/* TAB 1: Existing App User (Direct instant add, no WhatsApp required) */}
                {inviteMethod === 'existing_user' && (
                  <div style={{
                    background: '#f8fafc',
                    border: '1.5px solid #cbd5e1',
                    borderRadius: '16px',
                    padding: '0.9rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.6rem'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#1e293b' }}>
                      <span style={{ fontSize: '1.1rem' }}>⚡</span>
                      <div style={{ fontSize: '0.85rem', fontWeight: 800 }}>חיבור ישיר של שותף מהמערכת:</div>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b', lineHeight: 1.4 }}>
                      בחר איש קשר רשום במערכת. המרחב יתווסף לחשבונו ישירות ובאופן מיידי ללא צורך בשליחת קישורים!
                    </p>
                    <div style={{ marginTop: '0.25rem' }}>
                      <ContactSelector onSelect={handleContactSelect} title="בחר שותף מהרשימה:" />
                    </div>
                  </div>
                )}

                {/* TAB 2: Direct WhatsApp Send */}
                {inviteMethod === 'whatsapp' && (
                  <div style={{
                    background: '#f0fdf4',
                    border: '1.5px solid #bbf7d0',
                    borderRadius: '16px',
                    padding: '0.9rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.75rem'
                  }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <label style={{ fontSize: '0.85rem', color: '#166534', fontWeight: 'bold' }}>
                        👤 שם או כינוי של המוזמן (שיופיע בהודעה):
                      </label>
                      <input
                        type="text"
                        placeholder="לדוגמה: תומר, לינוי, דני"
                        value={partnerName}
                        onChange={e => {
                          setPartnerName(e.target.value);
                          setConfirmAsNewPartner(false);
                        }}
                        style={{
                          padding: '0.7rem 0.85rem',
                          borderRadius: '10px',
                          border: '1px solid #86efac',
                          fontSize: '0.95rem',
                          outline: 'none',
                          background: '#ffffff',
                          color: '#0f172a'
                        }}
                      />
                    </div>

                    <p style={{ margin: 0, fontSize: '0.78rem', color: '#15803d', lineHeight: 1.4 }}>
                      לחיצה על הכפתור תפתח את אפליקציית ווטסאפ עם הודעת הזמנה מותאמת אישית וקישור כניסה ייעודי.
                    </p>

                    <button
                      onClick={handlePersonalWhatsApp}
                      style={{
                        width: '100%',
                        padding: '0.9rem',
                        background: '#25D366',
                        color: 'white',
                        border: 'none',
                        borderRadius: '12px',
                        fontWeight: 800,
                        fontSize: '1rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.6rem',
                        boxShadow: '0 4px 12px rgba(37, 211, 102, 0.25)'
                      }}
                    >
                      <svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                      <span>שלח הזמנה ישירות בווטסאפ</span>
                    </button>
                  </div>
                )}

                {/* TAB 3: Copy Link & Share */}
                {inviteMethod === 'link' && (
                  <div style={{
                    background: '#eff6ff',
                    border: '1.5px solid #bfdbfe',
                    borderRadius: '16px',
                    padding: '0.9rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.75rem'
                  }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <label style={{ fontSize: '0.85rem', color: '#1e40af', fontWeight: 'bold' }}>
                        👤 שם או כינוי (מומלץ להתאמת ההזמנה):
                      </label>
                      <input
                        type="text"
                        placeholder="לדוגמה: תומר, לינוי, דני"
                        value={partnerName}
                        onChange={e => {
                          setPartnerName(e.target.value);
                          setConfirmAsNewPartner(false);
                        }}
                        style={{
                          padding: '0.7rem 0.85rem',
                          borderRadius: '10px',
                          border: '1px solid #93c5fd',
                          fontSize: '0.95rem',
                          outline: 'none',
                          background: '#ffffff',
                          color: '#0f172a'
                        }}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
                      <button 
                        onClick={handleCopy} 
                        style={{ 
                          flex: 1, 
                          display: 'flex', 
                          alignItems: 'center', 
                          justifyContent: 'center', 
                          gap: '0.5rem', 
                          background: copied ? '#16a34a' : 'var(--primary, #3b82f6)', 
                          color: 'white', 
                          padding: '0.85rem', 
                          borderRadius: '12px', 
                          border: 'none', 
                          cursor: 'pointer', 
                          fontWeight: 'bold', 
                          fontSize: '0.95rem',
                          boxShadow: '0 4px 12px rgba(59, 130, 246, 0.25)'
                        }}
                      >
                        {copied ? '✓ ההזמנה הועתקה!' : '📋 העתק הודעת הזמנה'}
                      </button>

                      {typeof navigator !== 'undefined' && 'share' in navigator && (
                        <button 
                          onClick={handleNativeShare} 
                          style={{ 
                            flex: 1, 
                            display: 'flex', 
                            alignItems: 'center', 
                            justifyContent: 'center', 
                            gap: '0.5rem', 
                            background: '#ffffff', 
                            color: '#1e293b', 
                            padding: '0.85rem', 
                            borderRadius: '12px', 
                            border: '1px solid #cbd5e1', 
                            cursor: 'pointer', 
                            fontWeight: 'bold', 
                            fontSize: '0.95rem' 
                          }}
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
                          שיתוף נוסף
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Back button to Step 1 */}
            <button
              type="button"
              onClick={() => setStep(1)}
              style={{
                width: '100%',
                padding: '0.7rem',
                marginTop: '0.25rem',
                background: '#f8fafc',
                color: '#475569',
                border: '1px solid #cbd5e1',
                borderRadius: '12px',
                fontWeight: 700,
                fontSize: '0.88rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem'
              }}
            >
              <span>→</span>
              <span>חזור לשלב 1: הגדרת גישה ותחום</span>
            </button>
          </div>
        )}
        </div>
        )}
      </div>
    </div>,
    document.body
  );
}

