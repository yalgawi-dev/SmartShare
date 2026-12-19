import { Space } from '../app/context/SpacesContext';
import { resolveUserSpaceIdentity } from './partnerUtils';

export interface AppNotification {
  id: string;
  type: 'invoice' | 'dispute' | 'extension' | 'share' | 'system' | 'chat' | 'document';
  priority: 'high' | 'medium' | 'low';
  title: string;
  text: string;
  spaceId: string;
  spaceName: string;
  createdAt: string;
  actionable: boolean;
  chatType?: 'group' | 'p2p';
  targetId?: string;
  inviteToken?: string;
  invoiceId?: string;
  documentId?: string;
}

export function isAuthenticName(name: any): boolean {
  if (!name || typeof name !== 'string') return false;
  const str = name.trim();
  if (!str || str === 'שותף מוזמן' || str === 'שותף' || str === 'משתמש' || str === 'מוזמן') return false;
  if (str.includes('׳³') || str.includes('Ã—') || str.includes('%D7') || str.includes('ï¿½')) return false;
  return true;
}

/**
 * Robust sanitizer that detects corrupted character encoding (Latin1/UTF-8 mojibake, URI encoded leftovers, replacement characters)
 * and cleanses or converts them into readable Hebrew/English.
 */
export function sanitizeAlertText(text: any, fallback = 'הודעת מערכת'): string {
  if (!text || typeof text !== 'string') return fallback;
  let str = text.trim();

  // 1. Decode URI encoding if present (e.g. %D7%A9%D7%9C%D7%95%D7%9D)
  if (str.includes('%')) {
    try {
      str = decodeURIComponent(str);
    } catch (e) {}
  }

  // 2. Detect and fix UTF-8 mojibake (e.g. ×©×œ×•×ם)
  if (/[\u00C0-\u00FF][\u0080-\u00BF]/.test(str)) {
    try {
      const decoded = decodeURIComponent(escape(str));
      if (decoded && decoded !== str) {
        str = decoded;
      }
    } catch (e) {}
  }

  // 3. Remove replacement characters or unprintable control sequences
  str = str.replace(/[\uFFFD|ï¿½|\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();

  // 4. Detect pure gibberish: excessive special characters, high density of accented Latin letters without Hebrew
  // e.g., "Ã—Â©Ã—ÂœÃ—Â•Ã—Â" or non-letter symbols dominating the string
  const hebrewCount = (str.match(/[\u0590-\u05FF]/g) || []).length;
  const latinCount = (str.match(/[a-zA-Z]/g) || []).length;
  const numCount = (str.match(/[0-9]/g) || []).length;
  const totalReadable = hebrewCount + latinCount + numCount;

  // If there are barely any readable Hebrew/Latin/digits and lots of garbage characters
  if (str.length >= 3 && totalReadable < str.length * 0.4) {
    return fallback;
  }

  // If string contains accented Latin characters typical of double-encoded UTF-8 that failed decode (e.g. "Ã—Â")
  if (/[\u00C2-\u00DF][\u0080-\u00BF]/.test(str)) {
    return fallback;
  }

  return str.length >= 2 ? str : fallback;
}

/**
 * Single Source of Truth (DRY): Determines whether a pending invoice/transfer
 * actually requires approval from the given user (used by both Notification Center & PendingInvoicesBanner).
 */
export function doesInvoiceNeedUserApproval(inv: any, userId?: string | null, myActualId?: string | null): boolean {
  if (!inv || inv.status !== 'pending' || inv.isActive === false || inv.deletedAt) return false;
  const ids = [userId, myActualId].filter((v): v is string => Boolean(v));
  if (ids.length === 0) return false;

  if (inv.type === 'transfer') {
    return Boolean(inv.targetId && ids.includes(inv.targetId));
  }

  const approvedBy: string[] = Array.isArray(inv.approvedBy) ? inv.approvedBy : [];
  const excluded: string[] = Array.isArray(inv.excludedMembers) ? inv.excludedMembers : [];

  const isPayerOrUploader =
    inv.payerId === 'me' ||
    (inv.payerId && ids.includes(inv.payerId)) ||
    (inv.uploaderId && ids.includes(inv.uploaderId));

  if (isPayerOrUploader) return false;
  if (ids.some(id => approvedBy.includes(id))) return false;
  if (ids.some(id => excluded.includes(id))) return false;

  return true;
}

export function calculateSpaceNotifications(spaces: Space[], user: any): AppNotification[] {
  if (!user || !Array.isArray(spaces)) return [];
  const dismissedAlerts: string[] = user.dismissedAlerts || [];

  // Deduplicate spaces by space.id to guarantee no space is evaluated twice
  const uniqueSpaces = Array.from(new Map(spaces.map(s => [s.id, s])).values());
  const notifs: AppNotification[] = [];

  uniqueSpaces.forEach(space => {
    // Exclude archived/deleted spaces from notifications and counters
    if (space.status === 'pending_deletion') return;
    const { myId: myActualId, isCreator } = resolveUserSpaceIdentity(space, user);

    // STRICT SECURITY & PRIVACY GUARD:
    // Never generate notifications or expose space titles/chats for spaces where this user
    // is NOT the creator and NOT an active member!
    const isActiveMemberOfSpace =
      isCreator ||
      (space.members || []).some(
        (m: any) =>
          m &&
          m.isActive !== false &&
          m.status !== 'removed' &&
          ((user?.id && m.userId === user.id) || (myActualId && m.userId === myActualId))
      );
    if (!isActiveMemberOfSpace) return;

    const hasPartners = space.features?.includes('partners');

    // 1. Invoices (pending, missing, dispute) — strictly exclude deleted/archived invoices!
    (space.invoices || []).forEach(inv => {
      if (!inv || inv.isActive === false || (inv as any).deletedAt) return;
      const isPayerOrUploader =
        inv.payerId === user.id ||
        (myActualId && inv.payerId === myActualId) ||
        (inv as any).uploaderId === user.id ||
        (myActualId && (inv as any).uploaderId === myActualId);

      if (inv.status === 'pending' && doesInvoiceNeedUserApproval(inv, user.id, myActualId)) {
        notifs.push({
          id: 'inv-' + space.id + '-' + inv.id,
          invoiceId: inv.id,
          type: 'invoice',
          priority: 'medium',
          title: 'חשבונית ממתינה לאישורך',
          text: 'חשבונית ע"ס ' + (inv.supplier || 'ספק לא ידוע') + ' בסך ₪' + (inv.amount || 0),
          spaceId: space.id,
          spaceName: space.title || 'מרחב',
          createdAt: inv.date || space.createdAt || new Date().toISOString(),
          actionable: true
        });
      } else if (inv.status === 'dispute' && (isCreator || isPayerOrUploader)) {
        notifs.push({
          id: 'inv-' + space.id + '-' + inv.id,
          invoiceId: inv.id,
          type: 'invoice',
          priority: 'high',
          title: 'התראת מחלוקת חשבון',
          text: 'חשבונית ע"ס ' + (inv.supplier || 'ספק לא ידוע') + ' בסך ₪' + (inv.amount || 0),
          spaceId: space.id,
          spaceName: space.title || 'מרחב',
          createdAt: inv.date || space.createdAt || new Date().toISOString(),
          actionable: true
        });
      } else if (inv.status === 'missing' && isPayerOrUploader) {
        notifs.push({
          id: 'inv-' + space.id + '-' + inv.id,
          invoiceId: inv.id,
          type: 'invoice',
          priority: 'medium',
          title: 'חסרה קבלה לחשבונית',
          text: 'חשבונית ע"ס ' + (inv.supplier || 'ספק לא ידוע') + ' בסך ₪' + (inv.amount || 0),
          spaceId: space.id,
          spaceName: space.title || 'מרחב',
          createdAt: inv.date || space.createdAt || new Date().toISOString(),
          actionable: true
        });
      }

      // 1.1 Deletion Request Alert for Approving Partners
      if (inv.deletionRequest && inv.deletionRequest.status === 'pending') {
        const req = inv.deletionRequest;
        const needsMyApproval = (req.approversNeeded || []).includes(user.id) && !(req.approversAgreed || []).includes(user.id);
        if (needsMyApproval) {
          notifs.push({
            id: 'inv-del-' + space.id + '-' + inv.id,
            invoiceId: inv.id,
            type: 'invoice',
            priority: 'high',
            title: 'בקשת אישור מחיקת חשבונית',
            text: `${req.requestedBy} מבקש למחוק את החשבונית מול '${inv.supplier || 'ספק'}' (₪${inv.amount || 0})`,
            spaceId: space.id,
            spaceName: space.title || 'מרחב',
            createdAt: req.requestedAt || new Date().toISOString(),
            actionable: true
          });
        }
      }
    });

    if (hasPartners) {
      // 2. Member Alerts
      (space.members || []).forEach(member => {
        if (member.status === 'disputed' && member.disputeMessage && (isCreator || member.userId === user.id)) {
          notifs.push({
            id: 'disp-' + space.id + '-' + member.userId,
            type: 'dispute',
            priority: 'high',
            title: isCreator ? 'התראת שותף: ' + member.name : 'התראת שותפות במרחב',
            text: member.disputeMessage,
            spaceId: space.id,
            spaceName: space.title || 'מרחב',
            createdAt: member.joinedAt || space.createdAt || new Date().toISOString(),
            actionable: true
          });
        }

        if (member.extensionMessage && isCreator) {
          notifs.push({
            id: 'ext-' + space.id + '-' + member.userId,
            type: 'extension',
            priority: 'medium',
            title: 'בקשת הערכה: ' + member.name,
            text: member.extensionMessage,
            spaceId: space.id,
            spaceName: space.title || 'מרחב',
            createdAt: space.createdAt || new Date().toISOString(),
            actionable: true
          });
        }

        if (member.shareChangeRequest && isCreator) {
          notifs.push({
            id: 'share-' + space.id + '-' + member.userId,
            type: 'share',
            priority: 'high',
            title: 'שינוי אחוזים דורש אישור',
            text: 'בקשה ממתינה לשינוי של ' + member.name,
            spaceId: space.id,
            spaceName: space.title || 'מרחב',
            createdAt: space.createdAt || new Date().toISOString(),
            actionable: true
          });
        }
      });

      // 3. Pending Invites (Strictly Deduplicated per Space)
      if (isCreator && Array.isArray(space.pendingInvites) && space.pendingInvites.length > 0) {
        // Filter out invites for people who already joined
        const activeInvites = space.pendingInvites.filter((inv: any) => {
          if (!inv || !inv.token) return false;
          const alreadyJoined = (space.members || []).some((m: any) => 
            (inv.targetUserId && m.userId === inv.targetUserId) || 
            (isAuthenticName(inv.name) && m.name === inv.name.trim())
          );
          return !alreadyJoined;
        });

        const namedInvites: any[] = [];
        const genericInvites: any[] = [];

        activeInvites.forEach((inv: any) => {
          const rawName = inv.name?.trim();
          if (isAuthenticName(rawName)) {
            if (!namedInvites.some(n => n.name?.trim() === rawName)) {
              namedInvites.push(inv);
            }
          } else {
            genericInvites.push(inv);
          }
        });

        // Add named invites (distinct per person, strictly scoped to this space!)
        namedInvites.forEach(inv => {
          const notifKey = inv.token || inv.targetUserId || inv.name.trim();
          notifs.push({
            id: 'invt-' + space.id + '-' + notifKey,
            type: 'system',
            priority: 'low',
            title: 'הזמנה ממתינה',
            text: 'הזמנה ממתינה עבור ' + inv.name.trim() + ' - עדיין לא הצטרף/ה',
            spaceId: space.id,
            spaceName: space.title || 'מרחב',
            createdAt: inv.createdAt || space.createdAt || new Date().toISOString(),
            actionable: false,
            inviteToken: inv.token
          });
        });

        // Add consolidated generic invite if any exist (EXACTLY ONE notification per space!)
        if (genericInvites.length > 0) {
          const count = genericInvites.length;
          const latestInvite = genericInvites[genericInvites.length - 1];
          notifs.push({
            id: 'invt-space-' + space.id,
            type: 'system',
            priority: 'low',
            title: 'הזמנה ממתינה',
            text: count === 1 ? 'שותף הוזמן ועדיין לא הצטרף למרחב' : count + ' שותפים הוזמנו ועדיין לא הצטרפו למרחב',
            spaceId: space.id,
            spaceName: space.title || 'מרחב',
            createdAt: latestInvite.createdAt || space.createdAt || new Date().toISOString(),
            actionable: false,
            inviteToken: latestInvite.token
          });
        }
      }

      // 4. Pending Group Approval Requests (Creator/Admin only)
      if (isCreator) {
        (space.pendingGroupMembers || []).forEach((pending: any) => {
          notifs.push({
            id: 'grp-pend-' + space.id + '-' + pending.id,
            type: 'system',
            priority: 'high',
            title: 'בקשת הצטרפות לקבוצה',
            text: pending.name + ' ממתין/ה לאישורך להצטרף למרחב.',
            spaceId: space.id,
            spaceName: space.title || 'מרחב',
            createdAt: pending.requestedAt || space.createdAt || new Date().toISOString(),
            actionable: true
          });
        });
      }
    }

    // 5. Chat Notifications (Group + P2P + External Guest Share Links) - Single Source of Truth
    if (Array.isArray(space.conversations)) {
      const hasChatFeature = Boolean(space.features?.includes('chat'));
      space.conversations.forEach((convo: any) => {
        if (convo.id === 'group') {
          if (!hasChatFeature) return;
          const unreadGroup = (convo.messages || []).filter((msg: any) => {
            if (msg.senderId === user?.id || (myActualId && msg.senderId === myActualId)) return false;
            const isRead = (user?.id && msg.readBy?.includes(user?.id)) || (myActualId && msg.readBy?.includes(myActualId));
            return !isRead;
          });

          if (unreadGroup.length > 0) {
            const latestMsg = unreadGroup[unreadGroup.length - 1];
            notifs.push({
              id: 'chat-group-' + space.id + '-' + latestMsg.id,
              type: 'chat',
              chatType: 'group',
              targetId: 'group',
              priority: 'low',
              title: 'שיחה קבוצתית',
              text: 'יש לך ' + unreadGroup.length + ' הודעות חדשות בקבוצת המרחב.',
              spaceId: space.id,
              spaceName: space.title || 'מרחב',
              createdAt: latestMsg.createdAt || space.createdAt || new Date().toISOString(),
              actionable: true
            });
          }
        } else if (convo.id && convo.id.startsWith('guest_')) {
          // Guest-to-Owner conversation from external share link: visible to space creator & admins!
          if (!isCreator) return;

          const unreadGuestMessages = (convo.messages || []).filter((msg: any) => {
            if (msg.senderId === user?.id || (myActualId && msg.senderId === myActualId)) return false;
            const isRead = (user?.id && msg.readBy?.includes(user?.id)) || (myActualId && msg.readBy?.includes(myActualId));
            return !isRead;
          });

          if (unreadGuestMessages.length > 0) {
            const latestMsg = unreadGuestMessages[unreadGuestMessages.length - 1];
            notifs.push({
              id: 'chat-guest-' + space.id + '-' + convo.id + '-' + latestMsg.id,
              type: 'chat',
              chatType: 'p2p',
              targetId: convo.id,
              priority: 'high',
              title: '💬 הודעה מלקוח/אורח (קישור שיתוף)',
              text: latestMsg.text ? `"${String(latestMsg.text).slice(0, 70)}"` : `יש לך ${unreadGuestMessages.length} הודעות חדשות מאורח בקישור השיתוף.`,
              spaceId: space.id,
              spaceName: space.title || 'מרחב',
              createdAt: latestMsg.createdAt || space.createdAt || new Date().toISOString(),
              actionable: true
            });
          }
        } else {
          // P2P conversation
          const participants = convo.participants || (convo.id ? convo.id.split('_') : []);
          const isParticipant = participants.includes(myActualId) || (user?.id && participants.includes(user.id));
          if (!isParticipant) return;

          const unreadChatMessages = (convo.messages || []).filter((msg: any) => {
            if (msg.senderId === user?.id || (myActualId && msg.senderId === myActualId)) return false;
            const isRead = (user?.id && msg.readBy?.includes(user?.id)) || (myActualId && msg.readBy?.includes(myActualId));
            return !isRead;
          });

          if (unreadChatMessages.length > 0) {
            const otherId = participants.find((p) => p !== myActualId && p !== user?.id) || participants[0];
            const isOtherCreator = otherId === space.creatorId || otherId === space.createdBy || otherId === 'creator';
            let otherName = 'שותף במרחב';
            if (isOtherCreator) {
              otherName = (space as any).creatorName || (space.members?.find((m) => m.userId === space.creatorId)?.name) || space.createdBy || 'מנהל המרחב';
            } else {
              const partnerMember = (space.members || []).find((m) => m.userId === otherId);
              if (partnerMember) {
                otherName = partnerMember.name;
              } else {
                const invite = (space.pendingInvites || []).find((inv) => inv.token === otherId);
                if (invite) otherName = invite.name || 'שותף מוזמן';
              }
            }

            const latestMsg = unreadChatMessages[unreadChatMessages.length - 1];
            notifs.push({
              id: 'chat-' + space.id + '-' + otherId + '-' + latestMsg.id,
              type: 'chat',
              chatType: 'p2p',
              targetId: otherId,
              priority: 'low',
              title: 'הודעה חדשה בפרטי מאת ' + otherName,
              text: 'יש לך ' + unreadChatMessages.length + ' הודעות חדשות מאת ' + otherName + '.',
              spaceId: space.id,
              spaceName: space.title || 'מרחב',
              createdAt: latestMsg.createdAt || space.createdAt || new Date().toISOString(),
              actionable: true
            });
          }
        }
      });
    }

    // 6. Legacy fallback for old member messages
    if (space.features?.includes('chat')) {
      (space.members || []).forEach(member => {
        const legacyUnread = (member.messages || []).filter((msg: any) => {
          if (msg.readAt) return false;
          if (isCreator && msg.from === 'partner') return true;
          if (!isCreator && member.userId === user?.id && msg.from === 'creator') return true;
          return false;
        });
        if (legacyUnread.length > 0) {
          const latest = legacyUnread[legacyUnread.length - 1];
          const notifId = 'chat-' + space.id + '-' + member.userId + '-' + (latest.id || latest.date || 'legacy');
          notifs.push({
            id: notifId,
            type: 'chat',
            chatType: 'p2p',
            targetId: member.userId,
            priority: 'low',
            title: 'הודעה חדשה בפרטי',
            text: 'יש לך ' + legacyUnread.length + ' הודעות חדשות מאת ' + member.name + '.',
            spaceId: space.id,
            spaceName: space.title || 'מרחב',
            createdAt: latest.date || space.createdAt || new Date().toISOString(),
            actionable: true
          });
        }
      });
    }

    // 7. Unread Documents Added by Partners (Single Source of Truth for Document Alerts)
    if (space.features?.includes('documents') && Array.isArray(space.documents)) {
      const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
      const now = Date.now();
      const unreadDocs = space.documents.filter(doc => {
        if (!doc || doc.deletedAt) return false;
        if (doc.addedBy === user?.id || doc.addedBy === myActualId) return false;
        // Check permissions
        if (Array.isArray(doc.allowedPartners) && doc.allowedPartners.length > 0) {
          const hasAccess = isCreator || doc.allowedPartners.includes(user?.id) || doc.allowedPartners.includes(myActualId);
          if (!hasAccess) return false;
        }
        // Read status check (in Firestore or localStorage if user signed in)
        if (user?.id && Array.isArray(doc.readBy) && doc.readBy.includes(user.id)) return false;
        // Check age: within 14 days
        const docTime = new Date(doc.createdAt).getTime();
        return !isNaN(docTime) && (now - docTime < FOURTEEN_DAYS_MS);
      });

      if (unreadDocs.length > 0) {
        // Group by space or show the latest
        const latestDoc = unreadDocs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
        const uploaderName = latestDoc.addedByName || 'שותף במרחב';
        notifs.push({
          id: 'doc-unread-' + space.id + '-' + latestDoc.id,
          type: 'document',
          priority: 'medium',
          title: unreadDocs.length === 1 ? `מסמך חדש מ-${uploaderName}` : `${unreadDocs.length} מסמכים חדשים`,
          text: unreadDocs.length === 1 
            ? `${uploaderName} העלה מסמך חדש: "${latestDoc.title || 'ללא כותרת'}"`
            : `${uploaderName} ושותפים נוספים העלו ${unreadDocs.length} מסמכים חדשים שטרם פתחת.`,
          spaceId: space.id,
          spaceName: space.title || 'מרחב',
          createdAt: latestDoc.createdAt || new Date().toISOString(),
          actionable: true,
          documentId: latestDoc.id
        });
      }
    }
  });

  // STRUCTURAL DEDUPLICATION & SANITIZATION GUARANTEE:
  const seenIds = new Set<string>();
  const seenSignatures = new Set<string>();

  return notifs.map(n => ({
    ...n,
    title: sanitizeAlertText(n.title, 'התראת מערכת'),
    text: sanitizeAlertText(n.text, 'עדכון במרחב'),
    spaceName: sanitizeAlertText(n.spaceName, 'מרחב')
  })).filter(n => {
    if (dismissedAlerts.includes(n.id)) return false;
    if (n.type === 'system' && dismissedAlerts.includes('invt-space-' + n.spaceId)) return false;

    if (seenIds.has(n.id)) return false;

    const signature = (n.type + ':::' + n.spaceId + ':::' + n.title + ':::' + n.text).trim();
    if (seenSignatures.has(signature)) return false;

    seenIds.add(n.id);
    seenSignatures.add(signature);
    return true;
  });
}

export function getUnreadAlertsCount(spaces: Space[], user: any): number {
  return calculateSpaceNotifications(spaces, user).length;
}
