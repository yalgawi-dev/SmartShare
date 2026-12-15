/**
 * Universal Domain-Scoped Prompt Router & Top-K Space Retriever (O(1) Scale for 1,000+ Spaces).
 *
 * Cuts prompt bloat by 80%–95% across ALL domains (Calendar, Booking, General, and 1,000-Space Workspaces):
 * - Never sends heavy finance/vault instructions or DOM trees to Calendar, Booking, or General queries.
 * - For Workspace queries, scores & selects ONLY Top-2 relevant spaces in full detail (O(1) token budget!).
 */

export type PromptDomain = 'calendar' | 'booking' | 'general' | 'workspace';

export function classifyPromptDomain(query: string, activeRoute?: string): PromptDomain {
  const q = String(query || '').toLowerCase().trim();

  // 0. Explicit Calendar Move / Reschedule intent MUST route to 'calendar' BEFORE 'workspace' (so "העבר פגישה מיום ג ליום ד" never triggers file-move!)
  const isCalendarMoveIntent =
    /(העבר|תעביר|להעביר|הזז|תזיז|דחה|תדחה|הקדם|תקדים|שנה שעה|שנה תאריך)/.test(q) &&
    (/(פגישה|שיעור|תור|רופא|אורתודנט|יומן|מיום|ליום|לשעה|בשעה|מחר|היום|\d{1,2}:\d{2}|1[0-9]00|2[0-3]00)/.test(q) ||
      Boolean(activeRoute?.startsWith('/calendar')));
  if (isCalendarMoveIntent) return 'calendar';

  // 1. Explicit Workspace / Finance / Vault / Partners / Admin / UI-Navigation keywords -> full workspace domain
  const isWorkspaceIntent =
    /כסף|כספים|חשבונית|חשבוניות|הוצא|הכנס|מאזן|חוב|שילמתי|שילם|שכירות|נכס|דירה|חוזה|כספת|מסמך|מסמכים|קובץ|קבצים|תיקיי|מדף|הרשא|שותף|שותפ|מרחב|העבר|העתק|שתף|תקציב|ספק|דוח|אדמין|משתמשים|רשומים|פתח|תפתח|נווט|עבור ל|תמונת מצב|סיכום בוקר|סיכום יומי|איך |מה היכולות|תקלה|באג|finance|invoice|vault|space|rent|partner/i.test(
      q
    );
  if (isWorkspaceIntent) return 'workspace';

  // 2. Booking Studio domain (appointments, slots, blocking time, clients)
  const isBookingIntent =
    /תורים|תור השבוע|התורים|יומן העסק|חסימת זמן|תחסמי|חסום זמן|לקוחות|הכנסות תורים|booking/i.test(q);
  if (isBookingIntent) return 'booking';

  // 3. Calendar creation / event scheduling domain (1-call direct skill `calendar_create_event`)
  const isCalendarCreateIntent =
    /תכניס|תקבע|תוסיפ|תרשמ|פגישה|שיעור|רופא|אורתודנט|חוג|תזכורת|יומן|מחר ב|היום ב|בשעה|\d{1,2}:\d{2}/i.test(q);
  if (isCalendarCreateIntent) return 'calendar';

  // 4. General knowledge / drafting / off-topic question (no workspace/calendar/booking keywords)
  if (q.length >= 3 && !activeRoute?.includes('/admin')) {
    return 'general';
  }

  return 'workspace';
}

/**
 * O(1) Top-K Space Retriever: even if a user has 1,000 spaces, only sends full details for
 * the Top-K (default 2) most relevant spaces + a tiny index of up to 12 titles!
 */
export function selectTopKSpaces(
  query: string,
  allSpaces: any[],
  activeSpaceId: string,
  maxFull = 2
): any[] {
  if (!Array.isArray(allSpaces) || allSpaces.length === 0) return [];
  const q = String(query || '').toLowerCase();

  const scored = allSpaces.map((sp) => {
    let score = 0;
    const title = String(sp?.title || '').trim().toLowerCase();
    if (title.length >= 2 && q.includes(title)) score += 100;
    else if (title.length >= 3) {
      const words = title.split(/\s+/).filter((w) => w.length >= 2);
      for (const w of words) {
        if (q.includes(w)) score += 30;
      }
    }
    if (activeSpaceId && sp?.id === activeSpaceId) score += 45;
    // Boost if a member/partner name in this space is mentioned in the query
    if (Array.isArray(sp?.members)) {
      for (const m of sp.members) {
        const mName = String(m?.name || '').trim().toLowerCase();
        if (mName.length >= 2 && q.includes(mName)) {
          score += 35;
          break;
        }
      }
    }
    return { sp, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const fullSpaces = scored.slice(0, maxFull).map((x) => x.sp);
  const fullIds = new Set(fullSpaces.map((s) => s?.id));
  const indexOnly = scored
    .filter((x) => !fullIds.has(x.sp?.id))
    .slice(0, 12)
    .map((x) => ({ id: x.sp?.id, title: x.sp?.title, template: x.sp?.template }));

  return [...fullSpaces, ...indexOnly];
}

export function filterToolsForDomain(allTools: any[], domain: PromptDomain): any[] {
  if (!Array.isArray(allTools)) return [];
  if (domain === 'general') return [];
  if (domain === 'calendar') {
    return allTools.filter((t) => {
      const n = String(t?.name || '');
      return n === 'calendar_create_event' || n === 'calendar_move_event';
    });
  }
  if (domain === 'booking') {
    return allTools.filter((t) => String(t?.name || '').startsWith('booking_studio_'));
  }
  return allTools;
}

/**
 * Builds a razor-thin, Apple-grade prompt (~600–2,000 tokens) for Calendar, Booking, and General domains
 * so Gemini never wastes 10,000+ tokens reading irrelevant finance/vault/DOM rules!
 */
export function buildSlimDomainSystemPrompt(params: {
  domain: Exclude<PromptDomain, 'workspace'>;
  universalTimeAnchor: string;
  effectiveUserName: string;
  canAnswerGeneralKnowledge: boolean;
  filteredTools: any[];
  formattedHistory: string;
  spaceTitlesHint: string[];
}): string {
  const {
    domain,
    universalTimeAnchor,
    effectiveUserName,
    canAnswerGeneralKnowledge,
    filteredTools,
    formattedHistory,
    spaceTitlesHint,
  } = params;

  const baseRules = `אתה דנה, העוזרת האישית החכמה של MySpace.
משתמש מחובר: ${effectiveUserName}.
חוקי סגנון: עברית טבעית, אנושית, קצרה וישירה (1–3 משפטים, ללא כוכביות Markdown, ולעולם אל תאמר "כמודל שפה"). כתוב שמות אנשים בעברית.
היסטוריה אחרונה:
${formattedHistory}`;

  if (domain === 'general') {
    return `${baseRules}
${universalTimeAnchor}
${canAnswerGeneralKnowledge
  ? 'גישת Admin/Pro פעילה: ענה בצורה מועילה, חדה וקצרה (עד 2–3 משפטים) על שאלת הידע הכללי או הניסוח. אם המידע דורש אינטרנט חי (כמו מזג אוויר בזמן אמת), אמור זאת בקצרה ובטבעיות.'
  : 'גישה רגילה (ללא Pro): השב בנימוס ובקצרה: "אני דנה, העוזרת של MySpace — כרגע אני עוזרת בניהול היומן, התורים, הכספים והמסמכים שלך. מענה חופשי לשאלות כלליות וניסוחים יגיע בקרוב בגרסת Pro."'}

החזר JSON תקני בלבד:
{"intentType":"read_only","answer":"...","continueExploring":false,"proposedAction":null,"proposedPlan":null}`;
  }

  if (domain === 'calendar') {
    return `${baseRules}
${universalTimeAnchor}
מרחבים/שכבות זמינות (רק אם המשתמש ציין שם במפורש): ${JSON.stringify(spaceTitlesHint.slice(0, 15))}
כלי זמין: ${JSON.stringify(filteredTools)}

חוקי יומן:
1. להוספת פגישה/שיעור/תור/רופא/משימה חדשה — החזר proposedAction עם tool="calendar_create_event" ו-"continueExploring": false.
2. להעברת / דחיית / הקדמת / שינוי שעה או יום של פגישה קיימת ("העבר", "תעבירי", "תזיזי", "דחה", "הקדם", "שנה שעה") — החזר תמיד proposedAction עם tool="calendar_move_event" (לעולם אל תיצור כפילות עם calendar_create_event!).
3. פרטיות ברירת מחדל: אם המשתמש לא ציין שם יומן משותף במפורש (כמו "איתי והילי" או "גירושין") — השאר layerName ריק כדי שיישמר ביומן האישי בלבד!
4. תרגם תאריך ל-YYYY-MM-DD לפי עוגן הזמן ושעה ל-HH:mm (24 שעות, למשל 3:30 אחה״צ = 15:30, 1900 = 19:00).

החזר JSON תקני בלבד:
{"intentType":"action_mutation","answer":"...","continueExploring":false,"proposedAction":{"tool":"calendar_create_event או calendar_move_event","title":"...","summary":"...","details":[],"params":{...}},"proposedPlan":null}`;
  }

  // domain === 'booking'
  return `${baseRules}
${universalTimeAnchor}
כלים זמינים לניהול תורים: ${JSON.stringify(filteredTools)}

חוקים: השתמש בכלי booking_studio_summary לשליפת תורים/הכנסות או booking_studio_block_time לחסימת זמן, עם continueExploring: false.
החזר JSON תקני בלבד:
{"intentType":"read_only","answer":"...","continueExploring":false,"proposedAction":null | {"tool":"...","title":"...","summary":"...","details":[],"params":{}},"proposedPlan":null}`;
}
