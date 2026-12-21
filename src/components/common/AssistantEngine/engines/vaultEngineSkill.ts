import { agentActionRegistry } from '../assistantActionRegistry';
import type { HostActionRuntimeContext } from '../assistantActionExecutor';
import { findAccessibleSpaces } from './engineHelpers';

/**
 * Unified Apple-Style Vault & Documents Engine (`vault_engine`).
 * Single tool handling ALL document/folder operations across any number of spaces:
 * - `search` (find documents/PDFs/folders by keyword across accessible spaces)
 * - `list_folder` (list folders & documents in a specific space)
 * - `create_folder` (create a new open-by-default 🌐 folder inside a space's Vault)
 */
export function registerVaultEngineSkill(): void {
  agentActionRegistry.register({
    schema: {
      name: 'vault_engine',
      description:
        'מנוע הכספת והמסמכים המאוחד — חיפוש מסמכים ותיקיות בכל המרחבים (search), הצגת תוכן תיקיות במרחב (list_folder), ויצירת תיקייה חדשה פתוחה לכולם כברירת מחדל (create_folder).',
      riskLevel: 'low',
      requiresConfirmation: false,
      parameters: {
        action: {
          type: 'string',
          description: '"search" | "list_folder" | "create_folder"',
          required: true,
        },
        query: { type: 'string', description: 'מילת חיפוש למסמך או תיקייה (ל-search)', required: false },
        folderName: { type: 'string', description: 'שם התיקייה (ל-create_folder או list_folder)', required: false },
        parentFolderName: { type: 'string', description: 'אופציונלי: שם תיקיית האב או המדף שבתוכו ליצור תת-תיקייה (למשל "הילי" או "מסמכי ילדים")', required: false },
        parentFolderId: { type: 'string', description: 'אופציונלי: מזהה תיקיית האב', required: false },
        shelfId: { type: 'string', description: 'אופציונלי: מזהה המדף (נושא)', required: false },
        spaceName: { type: 'string', description: 'אופציונלי: שם המרחב (למשל "גולדה 20")', required: false },
        spaceId: { type: 'string', description: 'אופציונלי: מזהה המרחב', required: false },
      },
    },
    execute: async (params, rawCtx) => {
      const ctx = rawCtx as HostActionRuntimeContext;
      const action = String(params.action || 'search').trim().toLowerCase();
      const spaceNeedle = String(params.spaceName || '').trim().toLowerCase();

      const spaces = findAccessibleSpaces(rawCtx, (s) => {
        if (params.spaceId && s.id !== params.spaceId) return false;
        if (spaceNeedle && !String(s.title || '').toLowerCase().includes(spaceNeedle)) return false;
        return true;
      });

      if (spaces.length === 0) {
        return { success: false, message: 'לא נמצא מרחב תואם לחיפוש בכספת.' };
      }

      // ── 1. CREATE FOLDER (Default Open to All 🌐 — Rule 20!) ──
      if (action === 'create_folder') {
        const folderName = String(params.folderName || params.query || '').trim();
        if (!folderName) return { success: false, message: 'נא לציין שם לתיקייה החדשה.' };
        const targetSpace = spaces[0];
        if (!ctx.spacesApi?.addDocumentFolder) {
          return { success: false, message: 'פעולת יצירת תיקייה אינה זמינה כרגע.' };
        }
        const activeFolders: any[] = Array.isArray(targetSpace.documentFolders)
          ? targetSpace.documentFolders.filter((f: any) => !f.deletedAt)
          : [];
        const activeShelves: any[] = Array.isArray(targetSpace.shelves)
          ? targetSpace.shelves.filter((s: any) => !s.deletedAt)
          : [];

        let parentFolder: any = null;
        if (params.parentFolderId) {
          parentFolder = activeFolders.find((f) => f.id === params.parentFolderId) || null;
        }
        const parentNeedle = String(params.parentFolderName || '').trim().toLowerCase();
        if (!parentFolder && parentNeedle) {
          parentFolder =
            activeFolders.find((f) => String(f.name || '').trim().toLowerCase() === parentNeedle) ||
            activeFolders.find((f) => String(f.name || '').toLowerCase().includes(parentNeedle)) ||
            null;
        }

        let resolvedShelfId: string | undefined =
          params.shelfId ||
          parentFolder?.shelfId ||
          (parentNeedle
            ? activeShelves.find((s) => String(s.name || '').toLowerCase().includes(parentNeedle))?.id
            : undefined) ||
          activeShelves[0]?.id;

        const createdFolderId = ctx.spacesApi.addDocumentFolder(targetSpace.id, {
          name: folderName,
          shelfId: resolvedShelfId,
          parentId: parentFolder?.id || null,
          allowedPartners: [], // Rule 20: Open to all (🌐) by default
        });

        const urlParams = new URLSearchParams({ tab: 'documents' });
        if (resolvedShelfId) urlParams.set('shelfId', resolvedShelfId);
        if (createdFolderId) urlParams.set('folderId', createdFolderId);
        const locationText = parentFolder?.name ? ` בתוך "${parentFolder.name}"` : '';

        return {
          success: true,
          message: `📁 נוצרה התיקייה "${folderName}"${locationText} (🌐 פתוחה לכל חברי המרחב) במרחב "${targetSpace.title}".`,
          proofUrl: `/space/${targetSpace.id}?${urlParams.toString()}`,
          proofLabel: '📁 פתח תיקייה',
        };
      }

      // ── 2. LIST FOLDERS & DOCS IN SPACE ──
      if (action === 'list_folder') {
        const sp = spaces[0];
        const folders: any[] = Array.isArray(sp.documentFolders) ? sp.documentFolders.filter((f: any) => !f.deletedAt) : [];
        const docs: any[] = Array.isArray(sp.documents) ? sp.documents.filter((d: any) => !d.deletedAt) : [];
        const fNeedle = String(params.folderName || '').trim().toLowerCase();

        if (fNeedle) {
          const matchedFolder = folders.find((f) => String(f.name || '').toLowerCase().includes(fNeedle));
          if (!matchedFolder) {
            return { success: true, message: `לא נמצאה תיקייה בשם "${params.folderName}" במרחב "${sp.title}".` };
          }
          const inFolder = docs.filter((d) => d.folderId === matchedFolder.id);
          const vis = matchedFolder.visibility === 'restricted' ? '🔒 מוגבלת' : '🌐 פתוחה לכולם';
          if (inFolder.length === 0) {
            return {
              success: true,
              message: `📁 תיקייה "${matchedFolder.name}" (${vis}) במרחב "${sp.title}" ריקה כרגע.`,
              proofUrl: `/space/${sp.id}?tab=vault`,
              proofLabel: '📁 פתח תיקייה',
            };
          }
          return {
            success: true,
            message: `📁 תיקייה "${matchedFolder.name}" (${vis}) — ${inFolder.length} מסמכים:\n${inFolder.slice(0, 8).map((d) => `• ${d.name || d.title || 'מסמך'}`).join('\n')}`,
            proofUrl: `/space/${sp.id}?tab=vault`,
            proofLabel: '📁 פתח תיקייה',
          };
        }

        const folderLines = folders.slice(0, 8).map((f) => {
          const count = docs.filter((d) => d.folderId === f.id).length;
          return `• ${f.visibility === 'restricted' ? '🔒' : '🌐'} ${f.name} (${count} קבצים)`;
        });
        return {
          success: true,
          message: `📁 בכספת של "${sp.title}" יש ${folders.length} תיקיות ו-${docs.length} מסמכים:\n${folderLines.join('\n') || 'אין תיקיות עדיין.'}`,
          proofUrl: `/space/${sp.id}?tab=vault`,
          proofLabel: '📁 פתח כספת',
        };
      }

      // ── 3. SEARCH ACROSS ALL ACCESSIBLE SPACES ──
      const needle = String(params.query || params.folderName || '').trim().toLowerCase();
      if (!needle) {
        return { success: false, message: 'נא לציין מילת חיפוש למסמך או לתיקייה.' };
      }

      const hits: string[] = [];
      let firstSpaceId = '';

      spaces.forEach((sp: any) => {
        const folders: any[] = Array.isArray(sp.documentFolders) ? sp.documentFolders.filter((f: any) => !f.deletedAt) : [];
        const docs: any[] = Array.isArray(sp.documents) ? sp.documents.filter((d: any) => !d.deletedAt) : [];
        folders.forEach((f) => {
          if (String(f.name || '').toLowerCase().includes(needle)) {
            if (!firstSpaceId) firstSpaceId = sp.id;
            hits.push(`• 📁 תיקייה "${f.name}" במרחב "${sp.title}" (${f.visibility === 'restricted' ? '🔒 מוגבלת' : '🌐 פתוחה'})`);
          }
        });
        docs.forEach((d) => {
          const name = String(d.name || d.title || '');
          if (name.toLowerCase().includes(needle)) {
            if (!firstSpaceId) firstSpaceId = sp.id;
            const parent = folders.find((f) => f.id === d.folderId);
            hits.push(`• 📄 "${name}" במרחב "${sp.title}"${parent ? ` › ${parent.name}` : ''}`);
          }
        });
      });

      if (hits.length === 0) {
        return { success: true, message: `לא מצאתי מסמכים או תיקיות עם השם "${params.query || params.folderName}".` };
      }

      return {
        success: true,
        message: `🔍 נמצאו ${hits.length} תוצאות בכספת:\n${hits.slice(0, 8).join('\n')}`,
        proofUrl: firstSpaceId ? `/space/${firstSpaceId}?tab=vault` : undefined,
        proofLabel: '📁 פתח כספת',
      };
    },
  });
}
