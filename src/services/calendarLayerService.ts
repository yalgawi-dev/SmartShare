'use client';

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { CalendarEventItem } from '@/types/calendar';
import type { CalendarDateRange } from './calendarService';
import type { KidsCustomStudyItem, KidsGradeBand, KidsStudySubject } from '@/utils/kidsStudyEngine';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';
import { getStudyWeekKey, extractEnglishVocabWord } from '@/utils/kidsStudyEngine';
import { applyUnifiedGameXpTaper } from '@/utils/kidsEconomyEngine';

/**
 * Single Source of Truth for Spaced Repetition vocabulary mastery updates:
 * - Correctly answered English words are added to `masteredWords` (cap 500) and removed from `weakWords`.
 * - Missed English words are placed at the front of `weakWords` (cap 40) so they return automatically.
 */
function mergeWordMastery(
  prevMastered: string[] | undefined,
  prevWeak: string[] | undefined,
  correctWords: string[] | undefined,
  wrongWords: string[] | undefined
): { masteredWords: string[]; weakWords: string[] } {
  const masteredMap = new Map<string, string>();
  (Array.isArray(prevMastered) ? prevMastered : []).forEach((w) => {
    const clean = String(w || '').trim();
    if (clean) masteredMap.set(clean.toLowerCase(), clean);
  });

  const weakMap = new Map<string, string>();
  // Put newly missed words FIRST so they surface soonest in the next battle/session
  // Strict mutual-exclusion invariant: a word missed now is NOT mastered until solved again!
  (Array.isArray(wrongWords) ? wrongWords : []).forEach((w) => {
    const clean = String(w || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    weakMap.set(key, clean);
    masteredMap.delete(key);
  });
  (Array.isArray(prevWeak) ? prevWeak : []).forEach((w) => {
    const clean = String(w || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!weakMap.has(key)) {
      weakMap.set(key, clean);
    }
  });

  (Array.isArray(correctWords) ? correctWords : []).forEach((w) => {
    const clean = String(w || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    masteredMap.set(key, clean);
    weakMap.delete(key);
  });

  // Final disjoint-set safety guard: no word can ever exist in both masteredWords and weakWords
  weakMap.forEach((_val, key) => {
    masteredMap.delete(key);
  });

  return {
    masteredWords: Array.from(masteredMap.values()).slice(-500),
    weakWords: Array.from(weakMap.values()).slice(0, 40),
  };
}

export interface CalendarLayerMember {
  id: string;
  name: string;
  phone?: string;
  role: 'owner' | 'partner';
  joinedAt: string;
}

export type KidsThemeId = 'galaxy' | 'cyber' | 'matrix' | 'fire';

export interface KidsXpHistoryEntry {
  id: string;
  date: string; // YYYY-MM-DD
  delta: number;
  source: 'chest' | 'study' | 'bonus';
  label: string;
  createdAt: string;
}

export interface StudyAttemptRecord {
  id: string;
  date: string; // YYYY-MM-DD
  timestamp: string; // ISO
  subject: 'math' | 'english' | 'hebrew' | 'general';
  topicLabel?: string;
  prompt: string;
  chosenOption: string; // empty string if skipped
  correctOption: string;
  isCorrect: boolean;
  skipped?: boolean;
  /** Number of hints used before solving (0 = solved completely independently!) */
  hintsUsed?: number;
  mode: 'daily' | 'weekly_boss' | 'curriculum' | 'arena' | 'spelling';
}

export interface KidsLayerProgress {
  xp: number;
  streakDays: number;
  lastActiveDate: string; // YYYY-MM-DD
  completedCount: number;
  /** Duolingo-style Streak Freeze shields (1 earned per 7-day streak, starts with 1) */
  streakFreezes?: number;
  /** Lifetime completed reward challenges */
  challengesWon?: number;
  /** Kid's chosen gaming avatar emoji & neon theme (IKEA Effect!) */
  avatarEmoji?: string;
  themeId?: KidsThemeId;
  /** YYYY-MM-DD of last opened Daily Mystery Chest (max 1 per day) */
  lastChestDate?: string;
  /** Challenge round number for which the 50% Midway Mega Chest was already claimed */
  midwayChestClaimedRound?: number;
  /** When true, the kid's NEXT approved task awards 2x XP! */
  activeDoubleXp?: boolean;
  /** Golden Keys collected from approved tasks (3 keys unlock the Epic Treasure Vault!) */
  goldenKeys?: number;
  /** Collector badges unlocked from Mystery Chests & milestones */
  badges?: string[];
  /** Daily Brain Quest (Study Challenge) adaptive mastery fields */
  lastStudyDate?: string; // YYYY-MM-DD (anti-cheat: 1 XP-granting quest/day)
  studySkillLevel?: number; // 1..5 adaptive difficulty inside grade band
  /** Duolingo-style word-level mastery tracking (updated from Arena & Daily Study!) */
  masteredWords?: string[];
  weakWords?: string[];
  studyTotalAnswered?: number;
  studyTotalCorrect?: number;
  studyPerfectDays?: number;
  /** Recently practiced prompts for Spaced Repetition Weekly Review */
  recentStudyPrompts?: string[];
  /** ISO week key (e.g. 2026-W51) when the Weekly Boss Exam was already completed */
  lastBossWeekKey?: string;
  /** Non-task XP ledger (Mystery Chests, Daily Study Quests, Parent Bonuses) so Profile Chart & Feed match 100%! */
  xpHistory?: KidsXpHistoryEntry[];
  /** Permanent per-day XP totals (`YYYY-MM-DD -> total XP`) retained for 90 days so past days NEVER shrink when xpHistory rotates! */
  dailyXpTotals?: Record<string, number>;
  /** Curriculum Unit IDs mastered at 90%+ (each awards a 1-time 🧰 Treasure Chest!) */
  completedCurriculumUnits?: string[];
  /** Capped log (last 50) of individual questions & answers so parents can see exact progress & weak spots */
  studyAttemptLog?: StudyAttemptRecord[];
  /** Streak day milestones already rewarded (e.g. [3, 7, 14]) so each milestone awards its bonus once per streak cycle */
  streakMilestonesClaimed?: number[];
  /** Claimed tiered exam vocab milestone chests (e.g. ['2026-12-28::50', '2026-12-28::80', '2026-12-28::100']) */
  claimedExamMilestones?: string[];
  /** Kids Brain Arena (Boss Battle & Skin Shop) separate coin currency — NEVER spends parent reward XP! */
  arenaCoins?: number;
  ownedHeroIds?: string[];
  equippedHeroId?: string;
  arenaWins?: number;
  /** Consumable Arena Power-Ups inventory (bought with Arena Coins, used inside Boss Battles!) */
  arenaPowerUps?: {
    shield?: number;
    freeze?: number;
    rage?: number;
  };
  /** Cloud-synced 2.5D Adventure World progression (stages, unlocked vehicles, weapons, upgrades, companion pets, item levels & daily quests) */
  adventureProgress?: {
    stage: number;
    unlockedVehicles: string[];
    activeVehicle?: string;
    unlockedWeapons: string[];
    activeWeapon?: string;
    unlockedUpgrades: string[];
    /** Companion pets hatched from Roblox Pet Eggs */
    ownedPetIds?: string[];
    equippedPetId?: string;
    /** World Rescue Album counts per animal ID (e.g. { pet_dolphin: 3, pet_lion: 1 }) */
    rescuedPetCounts?: Record<string, number>;
    /** Upgrade levels (Lv.1..Lv.10) for vehicles & weapons (Phase C) */
    itemLevels?: Record<string, number>;
    /** Daily quests state keyed by YYYY-MM-DD (Phase C) */
    dailyQuests?: {
      date: string;
      progress: Record<string, number>;
      claimedIds: string[];
    };
  };
}

export interface KidsXpRules {
  task?: number;
  homework?: number;
  lesson?: number;
  /** Parent-configurable target XP per completed game stage (Adventure / Boss Arena). Default 100. */
  gameStageXp?: number;
  /** Parent-configurable target XP per word/spelling/study round. Default 120. */
  studyRoundXp?: number;
  /** Parent-configurable Supercharge boost multiplier (15 min timer after study). Default 2.5. */
  boostMultiplier?: number;
  /** Parent-configurable daily full-rate XP budget across ALL games combined (Soft Taper 40%->20% above it, NEVER 0!). Default 450. */
  dailyGameXpBudget?: number;
}

export const KIDS_STREAK_MILESTONES: ReadonlyArray<{ days: number; bonusXp: number; label: string }> = [
  { days: 3, bonusXp: 15, label: 'רצף 3 ימים 🔥' },
  { days: 7, bonusXp: 30, label: 'שבוע ברצף 🏆' },
  { days: 14, bonusXp: 60, label: 'אלוף 14 ימים 👑' },
];

export function evaluateStreakMilestoneBonus(
  nextStreak: number,
  prevClaimed?: number[]
): { bonusXp: number; milestoneLabel: string | null; nextClaimed: number[] } {
  const claimed = Array.isArray(prevClaimed) ? prevClaimed.filter((d) => d <= nextStreak) : [];
  for (const m of KIDS_STREAK_MILESTONES) {
    if (nextStreak >= m.days && !claimed.includes(m.days)) {
      return {
        bonusXp: m.bonusXp,
        milestoneLabel: m.label,
        nextClaimed: [...claimed, m.days],
      };
    }
  }
  return { bonusXp: 0, milestoneLabel: null, nextClaimed: claimed };
}

/**
 * DRY Single-Source-of-Truth aggregator for permanent per-day XP totals (retains 90 days).
 * Guarantees past days NEVER shrink or disappear when `xpHistory` rotates!
 */
function mergeDailyXpTotals(
  prevTotals: Record<string, number> | undefined,
  prevHistory: KidsXpHistoryEntry[] | undefined,
  addedEntries: KidsXpHistoryEntry[]
): Record<string, number> {
  const next: Record<string, number> = { ...(prevTotals || {}) };
  // One-time backfill from existing xpHistory for dates not yet recorded in dailyXpTotals
  if (Array.isArray(prevHistory) && prevHistory.length > 0) {
    const historyByDate: Record<string, number> = {};
    for (const h of prevHistory) {
      if (h?.date && typeof h.delta === 'number' && h.delta > 0) {
        historyByDate[h.date] = (historyByDate[h.date] || 0) + h.delta;
      }
    }
    for (const [iso, sum] of Object.entries(historyByDate)) {
      if ((next[iso] || 0) < sum) {
        next[iso] = sum;
      }
    }
  }
  for (const e of addedEntries) {
    if (e?.date && typeof e.delta === 'number' && e.delta > 0) {
      next[e.date] = (next[e.date] || 0) + e.delta;
    }
  }
  // Keep only the 90 most recent ISO dates so Firestore doc size stays tiny
  const keys = Object.keys(next).sort();
  if (keys.length > 90) {
    for (const oldKey of keys.slice(0, keys.length - 90)) {
      delete next[oldKey];
    }
  }
  return next;
}

export interface KidsMemberGoalOverride {
  rewardTitle?: string;
  goalXp?: number;
}

export interface StandaloneCalendarLayer {
  id: string;
  title: string;
  icon: string;
  color: string;
  mode: 'parenting' | 'general';
  /** Enables assigning shared calendar tasks to a specific partner ("אחראי לביצוע") — default true on shared layers */
  enableTaskAssignee?: boolean;
  /** Opt-in: auto-rollover incomplete tasks from past dates to today (default false; never moves appointments/meetings!) */
  autoRolloverIncompleteTasks?: boolean;
  /** Enables Teen/Kids gamification (XP, daily streak, reward progress) ONLY for non-owner kids in this layer */
  isKidsLayer?: boolean;
  kidsRewardGoalXp?: number;
  kidsRewardTitle?: string;
  /** Optional parent-editable XP values per activity type (defaults: task=10, homework=20, lesson=30) */
  kidsXpRules?: KidsXpRules;
  /** Optional target deadline YYYY-MM-DD marked with 🏆 on the calendar grid */
  kidsRewardDeadline?: string;
  /** Anti-cheat: require 1-tap parent approval before kid task completion awards XP (default true) */
  kidsRequireParentApproval?: boolean;
  /** Daily Brain Quest (Study Challenge) parent configuration */
  kidsStudyEnabled?: boolean;
  kidsStudyGrade?: KidsGradeBand;
  kidsStudySubject?: KidsStudySubject;
  kidsStudyQuestionCount?: 3 | 5;
  /** Optional parent-pinned focus unit ID from CURRICULUM_UNITS (legacy single pin) */
  kidsFocusUnitId?: string;
  /** Optional parent-pinned multiple focus unit IDs from CURRICULUM_UNITS (shown first with "⭐ מומלץ") */
  kidsFocusUnitIds?: string[];
  /** Optional parent-entered English vocabulary list (supports examDate, examTitle, examEventId & cumulative archive!) */
  kidsCustomVocab?: KidsCustomVocabItem[];
  /** Custom subject-based study questions entered by Parent/Teacher (supports age/grade scope + custom manual subjects!) */
  kidsCustomStudyItems?: KidsCustomStudyItem[];
  /** Custom manual subject names added by Parent/Teacher (e.g. 'מדעים', 'גיאוגרפיה', 'היסטוריה') */
  kidsCustomSubjects?: string[];
  /** Parent/Teacher Game Controls: IDs of specific games temporarily locked/blocked for this child */
  kidsBlockedGameIds?: string[];
  /** Parental Gate (Rule 22 — COPPA/App Store/Google Play): allows anonymous gamerTag on Weekly Top-10 Global Leaderboard */
  kidsLeaderboardGlobalOptIn?: boolean;
  /** Optional per-kid reward & goal overrides when multiple kids share one layer (e.g. איתי והילי) */
  kidsOverridesByUser?: Record<string, KidsMemberGoalOverride>;
  kidsProgressByUser?: Record<string, KidsLayerProgress>;
  ownerId: string;
  ownerName: string;
  memberIds: string[];
  members: CalendarLayerMember[];
  inviteCode: string;
  linkedSpaceId?: string;
  createdAt: string;
  updatedAt?: string;
}

function sanitize<T>(data: T): T {
  if (data === null || data === undefined) return data;
  if (Array.isArray(data)) {
    return data.filter((item) => item !== undefined).map((item) => sanitize(item)) as unknown as T;
  }
  if (typeof data === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(data as Record<string, any>)) {
      if (v !== undefined) out[k] = sanitize(v);
    }
    return out as T;
  }
  return data;
}

/**
 * Subscribe to all standalone Calendar Layers where the user is an owner or partner.
 */
export function subscribeUserCalendarLayers(
  userId: string,
  onUpdate: (layers: StandaloneCalendarLayer[]) => void
): () => void {
  if (!userId) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, 'calendar_layers'),
    where('memberIds', 'array-contains', userId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: StandaloneCalendarLayer[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...(d.data() as Omit<StandaloneCalendarLayer, 'id'>) });
      });
      list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
      onUpdate(list);
    },
    (err) => {
      console.warn('[CalendarLayers] subscription warning:', err);
      onUpdate([]);
    }
  );
}

/**
 * Creates a brand-new standalone Calendar Layer independent of any Space.
 */
export async function createStandaloneCalendarLayer(params: {
  title: string;
  icon: string;
  color: string;
  mode: 'parenting' | 'general';
  ownerId: string;
  ownerName: string;
  ownerPhone?: string;
  linkedSpaceId?: string;
  kidsConfig?: {
    isKidsLayer: boolean;
    kidsStudyEnabled: boolean;
    kidsStudyGrade: KidsGradeBand;
    kidsStudySubject?: KidsStudySubject;
    kidsRewardGoalXp: number;
    kidsRewardTitle: string;
    kidsRequireParentApproval?: boolean;
  };
}): Promise<StandaloneCalendarLayer> {
  const id = `cal_layer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const inviteCode = `cl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();

  const layer: StandaloneCalendarLayer = {
    id,
    title: params.title.trim(),
    icon: params.icon || '📅',
    color: params.color || '#4f46e5',
    mode: params.mode || 'general',
    ...(params.kidsConfig
      ? {
          isKidsLayer: params.kidsConfig.isKidsLayer,
          kidsStudyEnabled: params.kidsConfig.kidsStudyEnabled,
          kidsStudyGrade: params.kidsConfig.kidsStudyGrade,
          kidsStudySubject: params.kidsConfig.kidsStudySubject || 'mix',
          kidsRewardGoalXp: params.kidsConfig.kidsRewardGoalXp,
          kidsRewardTitle: params.kidsConfig.kidsRewardTitle,
          kidsRequireParentApproval: params.kidsConfig.kidsRequireParentApproval ?? true,
        }
      : {}),
    ownerId: params.ownerId,
    ownerName: params.ownerName || 'משתמש',
    memberIds: [params.ownerId],
    members: [
      {
        id: params.ownerId,
        name: params.ownerName || 'משתמש',
        ...(params.ownerPhone ? { phone: params.ownerPhone } : {}),
        role: 'owner',
        joinedAt: now,
      },
    ],
    inviteCode,
    ...(params.linkedSpaceId ? { linkedSpaceId: params.linkedSpaceId } : {}),
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(doc(db, 'calendar_layers', id), sanitize(layer));
  return layer;
}

/**
 * Joins a user into a standalone Calendar Layer using its inviteCode (`/calendar?joinLayer=<code>`).
 */
export async function joinCalendarLayerByInviteCode(
  inviteCode: string,
  joiner: { id: string; name: string; phone?: string }
): Promise<{ joined: boolean; layerTitle?: string; layerId?: string }> {
  if (!inviteCode || !joiner.id) return { joined: false };
  try {
    const q = query(
      collection(db, 'calendar_layers'),
      where('inviteCode', '==', inviteCode)
    );
    const snap = await getDocs(q);
    if (snap.empty) return { joined: false };

    const layerDoc = snap.docs[0];
    const data = layerDoc.data() as StandaloneCalendarLayer;
    const memberIds = Array.isArray(data.memberIds) ? [...data.memberIds] : [];
    const members = Array.isArray(data.members) ? [...data.members] : [];

    if (!memberIds.includes(joiner.id)) {
      memberIds.push(joiner.id);
      members.push({
        id: joiner.id,
        name: joiner.name || 'שותף',
        ...(joiner.phone ? { phone: joiner.phone } : {}),
        role: 'partner',
        joinedAt: new Date().toISOString(),
      });
      await updateDoc(doc(db, 'calendar_layers', layerDoc.id), sanitize({
        memberIds,
        members,
        updatedAt: new Date().toISOString(),
      }));
    }

    return { joined: true, layerTitle: data.title, layerId: layerDoc.id };
  } catch (err) {
    console.warn('[CalendarLayers] join error:', err);
    return { joined: false };
  }
}

export async function addDirectPartnerToCalendarLayer(
  layer: StandaloneCalendarLayer,
  partner: { id: string; name: string; phone?: string }
): Promise<boolean> {
  if (!layer.id || !partner.id || partner.id === layer.ownerId) return false;
  const memberIds = Array.isArray(layer.memberIds) ? [...layer.memberIds] : [];
  const members = Array.isArray(layer.members) ? [...layer.members] : [];
  if (memberIds.includes(partner.id)) return true;
  memberIds.push(partner.id);
  members.push({
    id: partner.id,
    name: partner.name || 'שותף',
    ...(partner.phone ? { phone: partner.phone } : {}),
    role: 'partner',
    joinedAt: new Date().toISOString(),
  });
  await updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
    memberIds,
    members,
    updatedAt: new Date().toISOString(),
  }));
  return true;
}

export async function removePartnerFromCalendarLayer(
  layer: StandaloneCalendarLayer,
  partnerId: string
): Promise<void> {
  if (!layer.id || partnerId === layer.ownerId) return;
  const nextMemberIds = (layer.memberIds || []).filter((id) => id !== partnerId);
  const nextMembers = (layer.members || []).filter((m) => m.id !== partnerId);
  await updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
    memberIds: nextMemberIds,
    members: nextMembers,
    updatedAt: new Date().toISOString(),
  }));
}

export async function updateStandaloneCalendarLayer(
  layerId: string,
  patch: Partial<
    Pick<
      StandaloneCalendarLayer,
      | 'title'
      | 'icon'
      | 'color'
      | 'mode'
      | 'enableTaskAssignee'
      | 'autoRolloverIncompleteTasks'
      | 'isKidsLayer'
      | 'kidsRewardGoalXp'
      | 'kidsRewardTitle'
      | 'kidsRewardDeadline'
      | 'kidsRequireParentApproval'
      | 'kidsXpRules'
      | 'kidsStudyEnabled'
      | 'kidsStudyGrade'
      | 'kidsStudySubject'
      | 'kidsStudyQuestionCount'
      | 'kidsFocusUnitId'
      | 'kidsFocusUnitIds'
      | 'kidsCustomVocab'
      | 'kidsCustomStudyItems'
      | 'kidsCustomSubjects'
      | 'kidsBlockedGameIds'
      | 'kidsLeaderboardGlobalOptIn'
      | 'kidsOverridesByUser'
    >
  >
): Promise<void> {
  if (!layerId) return;
  const writePromise = updateDoc(
    doc(db, 'calendar_layers', layerId),
    sanitize({
      ...patch,
      updatedAt: new Date().toISOString(),
    })
  );
  // Prevent Firestore WebChannel stalls on weak mobile cellular from hanging "שומר..." forever!
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error('השמירה לענן התעכבה (בדוק קליטה ונסה שוב)')),
      8500
    );
  });
  try {
    await Promise.race([writePromise, timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

/**
 * Smart weighted XP calculator for Kids/Teens tasks & lessons:
 * - Explicit `ev.kidsXpValue` always wins
 * - Private lesson / tutoring / club attendance = 30 XP
 * - Homework / exam prep / practice = 20 XP
 * - Regular task = 10 XP
 */
export function computeEventKidsXp(
  ev: Pick<CalendarEventItem, 'title' | 'kidsXpValue'>,
  layer?: Pick<StandaloneCalendarLayer, 'kidsXpRules'> | null
): number {
  if (typeof ev.kidsXpValue === 'number' && Number.isFinite(ev.kidsXpValue)) {
    if (ev.kidsXpValue <= 0) return 0; // Explicitly excluded from reward calculation!
    return Math.round(ev.kidsXpValue);
  }
  const rules = layer?.kidsXpRules;
  const lessonXp = Math.max(1, Math.round(Number(rules?.lesson) || 30));
  const homeworkXp = Math.max(1, Math.round(Number(rules?.homework) || 20));
  const taskXp = Math.max(1, Math.round(Number(rules?.task) || 10));
  const t = String(ev.title || '').toLowerCase();
  if (/שיעור פרטי|חוג|אימון|פילאטיס|כדורגל|כדורסל|שחייה|פסנתר|גיטרה|מורה/.test(t)) return lessonXp;
  if (/שיעורי בית|מבחן|בחינה|תרגול|עבודה|מטלה|למידה/.test(t)) return homeworkXp;
  return taskXp;
}

/**
 * Awards XP & updates Daily Streak (with automatic Duolingo-style Streak Freeze 🧊!) for a kid/teen.
 * Returns whether the reward goal was just crossed on this action.
 */
export async function awardKidsLayerXp(
  layer: StandaloneCalendarLayer,
  userId: string,
  deltaXp: number
): Promise<{ nextXp: number; nextStreak: number; justReachedGoal: boolean; usedStreakFreeze: boolean; usedDoubleXp: boolean; effectiveDeltaXp: number }> {
  if (!layer?.id || !userId || deltaXp <= 0 || (layer.ownerId && userId === layer.ownerId)) {
    return { nextXp: 0, nextStreak: 0, justReachedGoal: false, usedStreakFreeze: false, usedDoubleXp: false, effectiveDeltaXp: 0 };
  }
  const now = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayIso = fmt(now);
  const yesterdayIso = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const twoDaysAgoIso = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2));

  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
  };
  const prevFreezes = typeof prev.streakFreezes === 'number' ? prev.streakFreezes : 1;
  const usedDoubleXp = Boolean(prev.activeDoubleXp);
  const effectiveDeltaXp = usedDoubleXp ? deltaXp * 2 : deltaXp;
  const nextXp = (prev.xp || 0) + effectiveDeltaXp;

  let nextStreak = 1;
  let nextFreezes = prevFreezes;
  let usedStreakFreeze = false;

  if (prev.lastActiveDate === todayIso) {
    nextStreak = Math.max(1, prev.streakDays || 1);
  } else if (prev.lastActiveDate === yesterdayIso) {
    nextStreak = (prev.streakDays || 0) + 1;
    if (nextStreak % 7 === 0) nextFreezes = Math.min(3, nextFreezes + 1);
  } else if (prev.lastActiveDate === twoDaysAgoIso && prevFreezes > 0 && (prev.streakDays || 0) > 0) {
    nextStreak = (prev.streakDays || 0) + 1;
    nextFreezes = Math.max(0, prevFreezes - 1);
    usedStreakFreeze = true;
  } else {
    nextStreak = 1;
  }

  const streakReward = evaluateStreakMilestoneBonus(nextStreak, prev.streakMilestonesClaimed);
  const totalNextXp = nextXp + streakReward.bonusXp;
  const milestoneHistoryEntry: KidsXpHistoryEntry | null =
    streakReward.bonusXp > 0 && streakReward.milestoneLabel
      ? {
          id: `streak_${nextStreak}_${Date.now()}`,
          date: todayIso,
          delta: streakReward.bonusXp,
          source: 'bonus',
          label: `🎁 בונוס ${streakReward.milestoneLabel}`,
          createdAt: new Date().toISOString(),
        }
      : null;

  const nextProgress: KidsLayerProgress = {
    ...prev,
    xp: totalNextXp,
    streakDays: nextStreak,
    lastActiveDate: todayIso,
    completedCount: (prev.completedCount || 0) + 1,
    streakFreezes: nextFreezes,
    challengesWon: prev.challengesWon || 0,
    activeDoubleXp: false,
    goldenKeys: deltaXp > 0 ? Math.min(9, (prev.goldenKeys || 0) + 1) : (prev.goldenKeys || 0),
    streakMilestonesClaimed: streakReward.nextClaimed,
    ...(milestoneHistoryEntry
      ? {
          xpHistory: [milestoneHistoryEntry, ...(Array.isArray(prev.xpHistory) ? prev.xpHistory : [])].slice(0, 250),
          dailyXpTotals: mergeDailyXpTotals(prev.dailyXpTotals, prev.xpHistory, [milestoneHistoryEntry]),
        }
      : {}),
  };

  await updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
    [`kidsProgressByUser.${userId}`]: nextProgress,
    updatedAt: new Date().toISOString(),
  }));

  const override = layer.kidsOverridesByUser?.[userId];
  const goal = Number(override?.goalXp || layer.kidsRewardGoalXp || 200);
  const justReachedGoal = goal > 0 && (prev.xp || 0) < goal && totalNextXp >= goal;
  return { nextXp: totalNextXp, nextStreak, justReachedGoal, usedStreakFreeze, usedDoubleXp, effectiveDeltaXp: effectiveDeltaXp + streakReward.bonusXp };
}

export interface ChestRewardResult {
  kind: 'xp' | 'double_xp' | 'freeze' | 'badge';
  emoji: string;
  title: string;
  subtitle: string;
  xpAwarded: number;
  justReachedGoal: boolean;
}

const RARE_BADGES = ['🥷 נינג׳ת התמדה', '⚡ מהיר כברק', '🚀 כוכב עולה', '🦁 לב אריה', '👑 אלוף השבוע', '🔥 בלתי ניתן לעצירה'];

/**
 * Opens a FREE Daily Mystery Chest (max 1/day) or 50% Midway Mega Chest (max 1/round).
 * 100% App Store compliant (zero paid lootboxes, keeps kids checking their calendar daily!).
 */
export async function claimKidsDailyChest(
  layer: StandaloneCalendarLayer,
  userId: string,
  chestType: 'daily' | 'midway' | 'key_vault'
): Promise<ChestRewardResult | null> {
  if (!layer?.id || !userId) return null;
  const now = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayIso = fmt(now);
  const yesterdayIso = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
    goldenKeys: 0,
    badges: [],
  };
  const currentRound = prev.challengesWon || 0;

  if (chestType === 'daily' && prev.lastChestDate === todayIso) return null;
  if (chestType === 'midway' && prev.midwayChestClaimedRound === currentRound) return null;
  if (chestType === 'key_vault' && (prev.goldenKeys || 0) < 3) return null;

  const nextStreak =
    prev.lastActiveDate === todayIso
      ? Math.max(1, prev.streakDays || 1)
      : prev.lastActiveDate === yesterdayIso
        ? (prev.streakDays || 0) + 1
        : Math.max(1, prev.streakDays || 1);

  let reward: ChestRewardResult;
  const nextProgress: KidsLayerProgress = {
    ...prev,
    streakDays: nextStreak,
    lastActiveDate: todayIso,
    ...(chestType === 'daily'
      ? { lastChestDate: todayIso }
      : chestType === 'midway'
        ? { midwayChestClaimedRound: currentRound }
        : { goldenKeys: Math.max(0, (prev.goldenKeys || 0) - 3) }),
  };

  if (chestType === 'key_vault') {
    const ownedBadges = Array.isArray(prev.badges) ? prev.badges : [];
    const availableBadges = RARE_BADGES.filter((b) => !ownedBadges.includes(b));
    const bonusBadge = availableBadges.length > 0 ? availableBadges[Math.floor(Math.random() * availableBadges.length)] : null;
    if (bonusBadge) nextProgress.badges = [...ownedBadges, bonusBadge];
    nextProgress.xp = (prev.xp || 0) + 25;
    nextProgress.activeDoubleXp = true;
    reward = {
      kind: 'double_xp',
      emoji: '🧰',
      title: bonusBadge ? `+25 ⭐ + ⚡ 2x XP + ${bonusBadge}!` : '+25 ⭐ + כוח ⚡ 2x XP!',
      subtitle: 'פתחת את תיבת האוצר של 3 המפתחות! המשימה הבאה שלך שווה כפול!',
      xpAwarded: 25,
      justReachedGoal: false,
    };
  } else if (chestType === 'midway') {
    nextProgress.xp = (prev.xp || 0) + 15;
    nextProgress.activeDoubleXp = true;
    reward = {
      kind: 'double_xp',
      emoji: '💎',
      title: '+15 ⭐ + כוח 2x XP!',
      subtitle: 'הגעת לחצי הדרך! המשימה הבאה שתבצע תהיה שווה כפול!',
      xpAwarded: 15,
      justReachedGoal: false,
    };
  } else {
    const roll = Math.random();
    const ownedBadges = Array.isArray(prev.badges) ? prev.badges : [];
    const availableBadges = RARE_BADGES.filter((b) => !ownedBadges.includes(b));

    if (roll < 0.35 && !prev.activeDoubleXp) {
      nextProgress.activeDoubleXp = true;
      nextProgress.xp = (prev.xp || 0) + 5;
      reward = {
        kind: 'double_xp',
        emoji: '⚡',
        title: 'כוח 2x XP + 5 נק׳!',
        subtitle: 'המשימה הבאה שתשלים היום תהיה שווה כפול נקודות!',
        xpAwarded: 5,
        justReachedGoal: false,
      };
    } else if (roll < 0.65) {
      nextProgress.xp = (prev.xp || 0) + 10;
      reward = {
        kind: 'xp',
        emoji: '⭐',
        title: '+10 נקודות בונוס!',
        subtitle: 'מתנת התמדה על שנכנסת לבדוק את היומן היום 🔥',
        xpAwarded: 10,
        justReachedGoal: false,
      };
    } else if (roll < 0.85 && availableBadges.length > 0) {
      const pickedBadge = availableBadges[Math.floor(Math.random() * availableBadges.length)];
      nextProgress.badges = [...ownedBadges, pickedBadge];
      nextProgress.xp = (prev.xp || 0) + 5;
      reward = {
        kind: 'badge',
        emoji: '👑',
        title: `תג נדיר: ${pickedBadge}!`,
        subtitle: 'נוסף לאוסף התגים שלך + 5 נקודות בונוס ⭐',
        xpAwarded: 5,
        justReachedGoal: false,
      };
    } else {
      nextProgress.streakFreezes = Math.min(3, (typeof prev.streakFreezes === 'number' ? prev.streakFreezes : 1) + 1);
      nextProgress.xp = (prev.xp || 0) + 5;
      reward = {
        kind: 'freeze',
        emoji: '🧊',
        title: 'מגן רצף + 5 נק׳!',
        subtitle: 'המגן ישמור על הרצף שלך גם אם תפספס יום אחד!',
        xpAwarded: 5,
        justReachedGoal: false,
      };
    }
  }

  const override = layer.kidsOverridesByUser?.[userId];
  const goal = Number(override?.goalXp || layer.kidsRewardGoalXp || 200);
  reward.justReachedGoal = goal > 0 && (prev.xp || 0) < goal && (nextProgress.xp || 0) >= goal;

  if (reward.xpAwarded > 0) {
    const chestLabel =
      chestType === 'key_vault'
        ? '🧰 תיבת אוצר (3 מפתחות)'
        : chestType === 'midway'
          ? '💎 תיבת אמצע דרך (50%)'
          : '🎁 תיבת הפתעה יומית';
    const entry: KidsXpHistoryEntry = {
      id: `chest_${Date.now()}`,
      date: todayIso,
      delta: reward.xpAwarded,
      source: 'chest',
      label: `${chestLabel}: ${reward.title}`,
      createdAt: new Date().toISOString(),
    };
    nextProgress.xpHistory = [entry, ...(Array.isArray(prev.xpHistory) ? prev.xpHistory : [])].slice(0, 250);
    nextProgress.dailyXpTotals = mergeDailyXpTotals(prev.dailyXpTotals, prev.xpHistory, [entry]);
  }

  await updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
    [`kidsProgressByUser.${userId}`]: nextProgress,
    updatedAt: new Date().toISOString(),
  }));

  return reward;
}

/**
 * Saves the kid's chosen character avatar & neon theme inside their Kids Layer progress.
 */
export async function updateKidsProfileStyle(
  layer: StandaloneCalendarLayer,
  userId: string,
  style: { avatarEmoji?: string; themeId?: KidsThemeId }
): Promise<void> {
  if (!layer?.id || !userId) return;
  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
  };
  await updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
    [`kidsProgressByUser.${userId}`]: {
      ...prev,
      ...(style.avatarEmoji ? { avatarEmoji: style.avatarEmoji } : {}),
      ...(style.themeId ? { themeId: style.themeId } : {}),
    },
    updatedAt: new Date().toISOString(),
  }));
}

/**
 * Starts a fresh reward challenge round for a kid after redeeming their prize,
 * preserving their daily streak and incrementing lifetime `challengesWon` trophies!
 */
export interface StudySessionResult {
  xpAwarded: number;
  usedDoubleXp: boolean;
  earnedKey: boolean;
  nextSkillLevel: number;
  leveledUp: boolean;
  justReachedGoal: boolean;
  nextXp: number;
  isPractice: boolean;
}

/**
 * Records a completed Daily Brain Quest (Study Challenge):
 * - Adaptive mastery adjusts skillLevel (1..5) based on accuracy.
 * - First session of the day awards +5 ⭐ per correct answer (x2 if Double-XP active!) + 1 🔑 Golden Key on 100%!
 * - Extra sessions on the same day run in unlimited Practice Mode (updates mastery, 0 extra XP).
 */
export async function completeKidsStudySession(
  layer: StandaloneCalendarLayer,
  userId: string,
  correctCount: number,
  totalCount: number,
  mode: 'daily' | 'weekly_boss' = 'daily',
  promptsSeen: string[] = [],
  attempts: StudyAttemptRecord[] = []
): Promise<StudySessionResult> {
  // Parent/Owner preview runs NEVER record the parent as a student in kidsProgressByUser!
  if (layer.ownerId && userId === layer.ownerId) {
    return {
      xpAwarded: 0,
      usedDoubleXp: false,
      earnedKey: false,
      nextSkillLevel: 2,
      leveledUp: false,
      justReachedGoal: false,
      nextXp: 0,
      isPractice: true,
    };
  }
  const now = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayIso = fmt(now);
  const yesterdayIso = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const currentWeekKey = getStudyWeekKey(now);

  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
    goldenKeys: 0,
    studySkillLevel: 2,
    studyTotalAnswered: 0,
    studyTotalCorrect: 0,
    studyPerfectDays: 0,
    recentStudyPrompts: [],
  };

  const isBoss = mode === 'weekly_boss';
  const isPractice = isBoss ? prev.lastBossWeekKey === currentWeekKey : prev.lastStudyDate === todayIso;
  const accuracy = totalCount > 0 ? correctCount / totalCount : 0;
  const curSkill = Math.max(1, Math.min(5, Number(prev.studySkillLevel || 2)));
  const passedBoss = isBoss && accuracy >= 0.8;
  const nextSkillLevel =
    passedBoss || accuracy >= 0.99
      ? Math.min(5, curSkill + 1)
      : accuracy <= 0.34
        ? Math.max(1, curSkill - 1)
        : curSkill;
  const leveledUp = nextSkillLevel > curSkill;

  // Honor parent's custom studyRoundXp (default 120 XP) so parent settings apply consistently across Study & Spelling!
  const targetStudyXp = Math.max(20, Number(layer.kidsXpRules?.studyRoundXp ?? 120));
  const scaledDailyXp = totalCount > 0 ? Math.round((correctCount / totalCount) * targetStudyXp) : 0;
  // Never award 0 XP for genuine effort: even repeat same-day practice earns a fair 35% effort bonus!
  const baseXp = isPractice
    ? Math.max(correctCount > 0 ? 15 : 0, Math.round(scaledDailyXp * 0.35))
    : isBoss
      ? passedBoss
        ? Math.max(targetStudyXp, 120)
        : Math.round(scaledDailyXp * 0.7)
      : scaledDailyXp;
  const usedDoubleXp = Boolean(!isPractice && baseXp > 0 && prev.activeDoubleXp);
  const xpAwarded = usedDoubleXp ? baseXp * 2 : baseXp;
  const keysAwarded = isPractice ? 0 : isBoss ? (passedBoss ? 2 : 0) : totalCount > 0 && correctCount === totalCount ? 1 : 0;
  const earnedKey = keysAwarded > 0;

  const nextStreak =
    prev.lastActiveDate === todayIso
      ? Math.max(1, prev.streakDays || 1)
      : prev.lastActiveDate === yesterdayIso
        ? (prev.streakDays || 0) + 1
        : Math.max(1, prev.streakDays || 1);

  const streakReward = evaluateStreakMilestoneBonus(nextStreak, prev.streakMilestonesClaimed);
  const totalXpAwarded = xpAwarded + streakReward.bonusXp;

  const mergedPrompts = Array.from(
    new Set([...(Array.isArray(promptsSeen) ? promptsSeen : []), ...(Array.isArray(prev.recentStudyPrompts) ? prev.recentStudyPrompts : [])])
  ).slice(0, 24);

  const newEntries: KidsXpHistoryEntry[] = [];
  if (xpAwarded > 0) {
    newEntries.push({
      id: `study_${Date.now()}`,
      date: todayIso,
      delta: xpAwarded,
      source: 'study',
      label: isPractice
        ? `🧠 אימון בונוס (${correctCount}/${totalCount})`
        : isBoss
          ? `🏆 אתגר האלופים השבועי (${correctCount}/${totalCount})`
          : `🧠 אתגר לימודי יומי (${correctCount}/${totalCount})`,
      createdAt: new Date().toISOString(),
    });
  }
  if (streakReward.bonusXp > 0 && streakReward.milestoneLabel) {
    newEntries.push({
      id: `streak_${nextStreak}_${Date.now() + 1}`,
      date: todayIso,
      delta: streakReward.bonusXp,
      source: 'bonus',
      label: `🎁 בונוס ${streakReward.milestoneLabel}`,
      createdAt: new Date().toISOString(),
    });
  }

  const sessionCorrectWords: string[] = [];
  const sessionWrongWords: string[] = [];
  (Array.isArray(attempts) ? attempts : []).forEach((a) => {
    if (a.subject !== 'english') return;
    const word = extractEnglishVocabWord(a.prompt, a.correctOption);
    if (!word) return;
    if (a.isCorrect) sessionCorrectWords.push(word);
    else sessionWrongWords.push(word);
  });
  const wordMastery = mergeWordMastery(prev.masteredWords, prev.weakWords, sessionCorrectWords, sessionWrongWords);

  const nextXp = (prev.xp || 0) + totalXpAwarded;
  const nextProgress: KidsLayerProgress = {
    ...prev,
    xp: nextXp,
    streakDays: nextStreak,
    lastActiveDate: todayIso,
    ...(isBoss ? { lastBossWeekKey: currentWeekKey } : { lastStudyDate: todayIso }),
    activeDoubleXp: usedDoubleXp ? false : prev.activeDoubleXp,
    goldenKeys: Math.min(9, (prev.goldenKeys || 0) + keysAwarded),
    streakMilestonesClaimed: streakReward.nextClaimed,
    studySkillLevel: nextSkillLevel,
    studyTotalAnswered: (prev.studyTotalAnswered || 0) + totalCount,
    studyTotalCorrect: (prev.studyTotalCorrect || 0) + correctCount,
    studyPerfectDays: (prev.studyPerfectDays || 0) + (earnedKey ? 1 : 0),
    recentStudyPrompts: mergedPrompts,
    masteredWords: wordMastery.masteredWords,
    weakWords: wordMastery.weakWords,
    ...(newEntries.length > 0
      ? {
          xpHistory: [...newEntries, ...(Array.isArray(prev.xpHistory) ? prev.xpHistory : [])].slice(0, 250),
          dailyXpTotals: mergeDailyXpTotals(prev.dailyXpTotals, prev.xpHistory, newEntries),
        }
      : {}),
    ...(Array.isArray(attempts) && attempts.length > 0
      ? { studyAttemptLog: [...attempts, ...(Array.isArray(prev.studyAttemptLog) ? prev.studyAttemptLog : [])].slice(0, 100) }
      : {}),
  };

  if (layer?.id && userId) {
    // Race Firestore ACK against a 4.5s network timeout so a flaky mobile connection NEVER freezes the child on "⏳ מחשב פרס..."!
    // Firestore SDK still persists and retries the write automatically in the background.
    const writePromise = updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
      [`kidsProgressByUser.${userId}`]: nextProgress,
      updatedAt: new Date().toISOString(),
    })).catch((err) => {
      console.warn('[completeKidsStudySession] Firestore sync warning:', err);
    });
    await Promise.race([
      writePromise,
      new Promise<void>((resolve) => setTimeout(resolve, 4500)),
    ]);
  }

  const override = layer.kidsOverridesByUser?.[userId];
  const goal = Number(override?.goalXp || layer.kidsRewardGoalXp || 200);
  const justReachedGoal = goal > 0 && (prev.xp || 0) < goal && nextXp >= goal;

  return {
    xpAwarded: totalXpAwarded,
    usedDoubleXp,
    earnedKey,
    nextSkillLevel,
    leveledUp,
    justReachedGoal,
    nextXp,
    isPractice,
  };
}

export interface CurriculumUnitCompletionResult {
  passed90: boolean;
  unlockedChest: boolean;
  xpAwarded: number;
  earnedKey: boolean;
  justReachedGoal: boolean;
  nextXp: number;
}

/**
 * Completes a Curriculum Study Unit (Mini-Lesson + 5 focused questions).
 * Scoring 90%+ (e.g. 5/5) unlocks a 1-time 🧰 Treasure Chest (+15 ⭐ + 1 🔑 Golden Key + 🏅 Mastery Badge)!
 */
export async function completeCurriculumUnit(
  layer: StandaloneCalendarLayer,
  userId: string,
  unitId: string,
  unitTitle: string,
  correctCount: number,
  totalCount: number,
  attempts: StudyAttemptRecord[] = []
): Promise<CurriculumUnitCompletionResult> {
  const pct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
  const passed90 = pct >= 90;
  // Parent/Owner preview runs NEVER record the parent as a student in kidsProgressByUser!
  if (layer.ownerId && userId === layer.ownerId) {
    return { passed90, unlockedChest: false, xpAwarded: 0, earnedKey: false, justReachedGoal: false, nextXp: 0 };
  }
  const now = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayIso = fmt(now);
  const yesterdayIso = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
    goldenKeys: 0,
    completedCurriculumUnits: [],
  };

  const completedList = Array.isArray(prev.completedCurriculumUnits) ? prev.completedCurriculumUnits : [];
  const alreadyMastered = completedList.includes(unitId);
  const unlockedChest = passed90 && !alreadyMastered;
  // Always reward partial effort (e.g. 2/3 correct = +4..+6 XP); reserve the 🧰 Treasure Chest + 🔑 Key for 90%+!
  const partialEffortXp = !unlockedChest && correctCount > 0 ? Math.min(10, Math.max(3, correctCount * 2)) : 0;
  const baseUnitXp = unlockedChest ? 15 : partialEffortXp;
  const earnedKey = unlockedChest;

  const nextStreak =
    prev.lastActiveDate === todayIso
      ? Math.max(1, prev.streakDays || 1)
      : prev.lastActiveDate === yesterdayIso
        ? (prev.streakDays || 0) + 1
        : Math.max(1, prev.streakDays || 1);

  const streakReward = evaluateStreakMilestoneBonus(nextStreak, prev.streakMilestonesClaimed);
  const xpAwarded = baseUnitXp + streakReward.bonusXp;
  const nextXp = (prev.xp || 0) + xpAwarded;

  const unitEntries: KidsXpHistoryEntry[] = [];
  if (baseUnitXp > 0) {
    unitEntries.push({
      id: `unit_${unitId}_${Date.now()}`,
      date: todayIso,
      delta: baseUnitXp,
      source: 'study',
      label: unlockedChest
        ? `🧰 תיבת אוצר למידה: ${unitTitle} (${pct}%)`
        : `🧠 תרגול למידה: ${unitTitle} (${correctCount}/${totalCount})`,
      createdAt: new Date().toISOString(),
    });
  }
  if (streakReward.bonusXp > 0 && streakReward.milestoneLabel) {
    unitEntries.push({
      id: `streak_${nextStreak}_${Date.now() + 1}`,
      date: todayIso,
      delta: streakReward.bonusXp,
      source: 'bonus',
      label: `🎁 בונוס ${streakReward.milestoneLabel}`,
      createdAt: new Date().toISOString(),
    });
  }

  const nextProgress: KidsLayerProgress = {
    ...prev,
    xp: nextXp,
    streakDays: nextStreak,
    lastActiveDate: todayIso,
    goldenKeys: earnedKey ? Math.min(9, (prev.goldenKeys || 0) + 1) : (prev.goldenKeys || 0),
    streakMilestonesClaimed: streakReward.nextClaimed,
    studyTotalAnswered: (prev.studyTotalAnswered || 0) + totalCount,
    studyTotalCorrect: (prev.studyTotalCorrect || 0) + correctCount,
    completedCurriculumUnits: passed90 && !alreadyMastered ? [...completedList, unitId] : completedList,
    ...(unitEntries.length > 0
      ? {
          xpHistory: [...unitEntries, ...(Array.isArray(prev.xpHistory) ? prev.xpHistory : [])].slice(0, 250),
          dailyXpTotals: mergeDailyXpTotals(prev.dailyXpTotals, prev.xpHistory, unitEntries),
        }
      : {}),
    ...(Array.isArray(attempts) && attempts.length > 0
      ? { studyAttemptLog: [...attempts, ...(Array.isArray(prev.studyAttemptLog) ? prev.studyAttemptLog : [])].slice(0, 100) }
      : {}),
  };

  if (layer?.id && userId) {
    // Race Firestore ACK against a 4.5s network timeout so a flaky mobile connection NEVER freezes the child on "⏳ מחשב פרס..."!
    // Firestore SDK still persists and retries the write automatically in the background.
    const writePromise = updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
      [`kidsProgressByUser.${userId}`]: nextProgress,
      updatedAt: new Date().toISOString(),
    })).catch((err) => {
      console.warn('[completeKidsStudySession] Firestore sync warning:', err);
    });
    await Promise.race([
      writePromise,
      new Promise<void>((resolve) => setTimeout(resolve, 4500)),
    ]);
  }

  const override = layer.kidsOverridesByUser?.[userId];
  const goal = Number(override?.goalXp || layer.kidsRewardGoalXp || 200);
  const justReachedGoal = goal > 0 && (prev.xp || 0) < goal && nextXp >= goal;

  return { passed90, unlockedChest, xpAwarded, earnedKey, justReachedGoal, nextXp };
}

export async function resetKidsChallengeRound(
  layer: StandaloneCalendarLayer,
  userId: string
): Promise<void> {
  if (!layer?.id || !userId) return;
  const prev = layer.kidsProgressByUser?.[userId];
  const override = layer.kidsOverridesByUser?.[userId];
  const goal = Number(override?.goalXp || layer.kidsRewardGoalXp || 200);
  // Overdrive Carry-Over: Any extra XP earned above 100% before deadline carries into the new round!
  const carryOverXp = prev && (prev.xp || 0) > goal ? Math.min(goal - 10, (prev.xp || 0) - goal) : 0;
  const nextProgress: KidsLayerProgress = {
    ...prev,
    xp: Math.max(0, carryOverXp),
    streakDays: prev?.streakDays || 0,
    lastActiveDate: prev?.lastActiveDate || '',
    completedCount: prev?.completedCount || 0,
    streakFreezes: typeof prev?.streakFreezes === 'number' ? prev.streakFreezes : 1,
    challengesWon: (prev?.challengesWon || 0) + 1,
  };
  await updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
    [`kidsProgressByUser.${userId}`]: nextProgress,
    updatedAt: new Date().toISOString(),
  }));
}

/**
 * Self-heals generic placeholder member names ('שותף', 'אורח', '') in standalone calendar layers
 * once the user's real display name is known, so parents never see "👤 שותף" instead of their child's name!
 */
/**
 * Allows the Parent (layer owner) to rename a member directly inside the layer (e.g. fixing autofilled names to "איתי").
 */
export async function renameCalendarLayerMember(
  layer: StandaloneCalendarLayer,
  memberId: string,
  newName: string
): Promise<void> {
  const clean = String(newName || '').trim();
  if (!layer?.id || !memberId || !clean) return;
  const updatedMembers = (layer.members || []).map((m) =>
    m.id === memberId ? { ...m, name: clean } : m
  );
  await updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
    members: updatedMembers,
    updatedAt: new Date().toISOString(),
  }));
}

export async function syncMemberDisplayNameInLayers(
  layers: StandaloneCalendarLayer[],
  userId: string,
  realName: string
): Promise<void> {
  const cleanName = String(realName || '').trim();
  if (!userId || !cleanName || cleanName === 'שותף' || cleanName === 'אורח' || cleanName === 'משתמש') return;
  const placeholders = new Set(['', 'שותף', 'אורח', 'משתמש', 'partner', 'guest']);
  for (const lay of layers) {
    if (!lay?.id || !Array.isArray(lay.members)) continue;
    const idx = lay.members.findIndex((m) => m.id === userId);
    if (idx === -1) continue;
    const curName = String(lay.members[idx]?.name || '').trim().toLowerCase();
    if (!placeholders.has(curName)) continue;
    const updatedMembers = lay.members.map((m) => (m.id === userId ? { ...m, name: cleanName } : m));
    try {
      await updateDoc(doc(db, 'calendar_layers', lay.id), sanitize({
        members: updatedMembers,
        updatedAt: new Date().toISOString(),
      }));
    } catch {
      // Non-critical self-heal
    }
  }
}

export async function deleteStandaloneCalendarLayer(layerId: string): Promise<void> {
  await deleteDoc(doc(db, 'calendar_layers', layerId));
}

/**
 * Subscribe to events inside a standalone Calendar Layer (3-month sliding window).
 */
export function subscribeLayerCalendarEvents(
  layerId: string,
  onUpdate: (events: CalendarEventItem[]) => void,
  dateRange?: CalendarDateRange
): () => void {
  const colRef = collection(db, 'calendar_layers', layerId, 'events');
  const targetQuery =
    dateRange?.startDate && dateRange?.endDate
      ? query(colRef, where('date', '>=', dateRange.startDate), where('date', '<=', dateRange.endDate))
      : colRef;

  return onSnapshot(
    targetQuery,
    (snap) => {
      const items: CalendarEventItem[] = [];
      snap.forEach((d) => {
        items.push({
          id: d.id,
          ...(d.data() as Omit<CalendarEventItem, 'id'>),
          spaceId: `layer:${layerId}`,
          visibility: 'shared',
        });
      });
      items.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
      onUpdate(items);
    },
    (err) => {
      console.warn('[CalendarLayers] layer events warning:', err);
      onUpdate([]);
    }
  );
}

export async function createLayerCalendarEvent(
  layerId: string,
  eventInput: Omit<CalendarEventItem, 'id' | 'createdAt'>
): Promise<CalendarEventItem> {
  const id = `lay_ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const item: CalendarEventItem = {
    ...eventInput,
    id,
    spaceId: `layer:${layerId}`,
    visibility: 'shared',
    createdAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'calendar_layers', layerId, 'events', id), sanitize(item));
  return item;
}

export async function updateLayerCalendarEvent(
  layerId: string,
  eventId: string,
  patch: Partial<Omit<CalendarEventItem, 'id' | 'createdAt'>>
): Promise<void> {
  await updateDoc(
    doc(db, 'calendar_layers', layerId, 'events', eventId),
    sanitize({ ...patch, updatedAt: new Date().toISOString() })
  );
}

export async function deleteLayerCalendarEvent(layerId: string, eventId: string): Promise<void> {
  await deleteDoc(doc(db, 'calendar_layers', layerId, 'events', eventId));
}

export async function softDeleteLayerCalendarEvent(
  layerId: string,
  eventId: string,
  deletedBy: string,
  deletedByName: string
): Promise<void> {
  await updateDoc(
    doc(db, 'calendar_layers', layerId, 'events', eventId),
    sanitize({
      deletedAt: new Date().toISOString(),
      deletedBy,
      deletedByName,
    })
  );
}

export interface KidsArenaBattleResult {
  won: boolean;
  coinsAwarded: number;
  xpAwarded: number;
  nextCoins: number;
  nextXp: number;
  justReachedGoal: boolean;
}

/**
 * Records a completed Kids Brain Arena Boss Battle (60s stylized 3D boss fight):
 * - Always rewards effort with Arena Coins (🪙) + XP (⭐)
 * - Defeating the boss grants full Victory Coins + XP + increments `arenaWins`
 */
export async function completeKidsArenaBattle(
  layer: StandaloneCalendarLayer,
  userId: string,
  params: {
    bossName: string;
    won: boolean;
    correctCount: number;
    totalAnswered: number;
    maxCombo: number;
    winCoins: number;
    winXp: number;
    correctWords?: string[];
    wrongWords?: string[];
    attempts?: StudyAttemptRecord[];
    /** Optional exact coin balance override when coins were spent on vehicles/upgrades in Adventure World */
    exactCoinsAfterSession?: number;
    /** Optional cloud-synced Adventure World stage & upgrades snapshot */
    adventureProgress?: KidsLayerProgress['adventureProgress'];
    /** True for pure study modes (Dictation / Spelling / WordMatch) — ALWAYS 100% full XP with zero taper! */
    isPureStudy?: boolean;
  }
): Promise<KidsArenaBattleResult> {
  const now = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayIso = fmt(now);
  const yesterdayIso = fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
    goldenKeys: 0,
    arenaCoins: 0,
    ownedHeroIds: ['hero-ninja'],
    equippedHeroId: 'hero-ninja',
    arenaWins: 0,
  };

  const comboBonus = Math.min(15, Math.max(0, (params.maxCombo - 1) * 4));
  const coinsAwarded = params.won
    ? params.winCoins + comboBonus
    : Math.min(20, Math.max(5, params.correctCount * 5));
  const rawBaseXp = params.won
    ? params.winXp
    : params.correctCount > 0
      ? Math.min(10, Math.max(3, params.correctCount * 2))
      : 0;
  // Single-Source-of-Truth Daily Game XP Soft Taper (NEVER 0 — keeps kids playing & learning while protecting parent forecasts!)
  const todayHistorySum = (Array.isArray(prev.xpHistory) ? prev.xpHistory : [])
    .filter((h) => h?.date === todayIso && typeof h.delta === 'number' && h.delta > 0)
    .reduce((acc, h) => acc + h.delta, 0);
  const earnedTodayXp = Math.max(Number(prev.dailyXpTotals?.[todayIso] || 0), todayHistorySum);
  const taper = applyUnifiedGameXpTaper({
    rawXp: rawBaseXp,
    earnedTodayXp,
    dailyBudget: layer.kidsXpRules?.dailyGameXpBudget,
    isPureStudy: Boolean(params.isPureStudy),
  });
  const baseXp = taper.finalXp;

  const nextStreak =
    prev.lastActiveDate === todayIso
      ? Math.max(1, prev.streakDays || 1)
      : prev.lastActiveDate === yesterdayIso
        ? (prev.streakDays || 0) + 1
        : Math.max(1, prev.streakDays || 1);

  const streakReward = evaluateStreakMilestoneBonus(nextStreak, prev.streakMilestonesClaimed);
  const xpAwarded = baseXp + streakReward.bonusXp;
  const nextXp = (prev.xp || 0) + xpAwarded;
  const nextCoins =
    typeof params.exactCoinsAfterSession === 'number'
      ? Math.max(0, Math.round(params.exactCoinsAfterSession))
      : (prev.arenaCoins || 0) + coinsAwarded;

  const newEntries: KidsXpHistoryEntry[] = [];
  if (baseXp > 0) {
    newEntries.push({
      id: `arena_${Date.now()}`,
      date: todayIso,
      delta: baseXp,
      source: 'study',
      label: params.won
        ? `⚔️ ניצחון בזירה מול ${params.bossName} (+${coinsAwarded} 🪙)`
        : `⚔️ אימון בזירה מול ${params.bossName} (${params.correctCount} נכונות)`,
      createdAt: new Date().toISOString(),
    });
  }
  if (streakReward.bonusXp > 0 && streakReward.milestoneLabel) {
    newEntries.push({
      id: `streak_${nextStreak}_${Date.now() + 1}`,
      date: todayIso,
      delta: streakReward.bonusXp,
      source: 'bonus',
      label: `🎁 בונוס ${streakReward.milestoneLabel}`,
      createdAt: new Date().toISOString(),
    });
  }

  const arenaAccuracy = params.totalAnswered > 0 ? params.correctCount / params.totalAnswered : 0;
  const curSkill = Math.max(1, Math.min(5, Number(prev.studySkillLevel || 2)));
  const nextSkillLevel =
    params.won && arenaAccuracy >= 0.85
      ? Math.min(5, curSkill + 1)
      : arenaAccuracy <= 0.35 && params.totalAnswered >= 3
        ? Math.max(1, curSkill - 1)
        : curSkill;
  const wordMastery = mergeWordMastery(prev.masteredWords, prev.weakWords, params.correctWords, params.wrongWords);

  const nextProgress: KidsLayerProgress = {
    ...prev,
    xp: nextXp,
    streakDays: nextStreak,
    lastActiveDate: todayIso,
    streakMilestonesClaimed: streakReward.nextClaimed,
    arenaCoins: nextCoins,
    arenaWins: (prev.arenaWins || 0) + (params.won ? 1 : 0),
    ownedHeroIds: Array.isArray(prev.ownedHeroIds) && prev.ownedHeroIds.length > 0 ? prev.ownedHeroIds : ['hero-ninja'],
    equippedHeroId: prev.equippedHeroId || 'hero-ninja',
    studySkillLevel: nextSkillLevel,
    studyTotalAnswered: (prev.studyTotalAnswered || 0) + params.totalAnswered,
    studyTotalCorrect: (prev.studyTotalCorrect || 0) + params.correctCount,
    masteredWords: wordMastery.masteredWords,
    weakWords: wordMastery.weakWords,
    ...(newEntries.length > 0
      ? {
          xpHistory: [...newEntries, ...(Array.isArray(prev.xpHistory) ? prev.xpHistory : [])].slice(0, 250),
          dailyXpTotals: mergeDailyXpTotals(prev.dailyXpTotals, prev.xpHistory, newEntries),
        }
      : {}),
    ...(Array.isArray(params.attempts) && params.attempts.length > 0
      ? { studyAttemptLog: [...params.attempts, ...(Array.isArray(prev.studyAttemptLog) ? prev.studyAttemptLog : [])].slice(0, 100) }
      : {}),
    ...(params.adventureProgress ? { adventureProgress: params.adventureProgress } : {}),
  };

  if (layer?.id && userId) {
    // Race Firestore ACK against a 4.5s network timeout so a flaky mobile connection NEVER freezes the child on "⏳ מחשב פרס..."!
    // Firestore SDK still persists and retries the write automatically in the background.
    const writePromise = updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
      [`kidsProgressByUser.${userId}`]: nextProgress,
      updatedAt: new Date().toISOString(),
    })).catch((err) => {
      console.warn('[completeKidsStudySession] Firestore sync warning:', err);
    });
    await Promise.race([
      writePromise,
      new Promise<void>((resolve) => setTimeout(resolve, 4500)),
    ]);
  }

  const override = layer.kidsOverridesByUser?.[userId];
  const goal = Number(override?.goalXp || layer.kidsRewardGoalXp || 200);
  const justReachedGoal = goal > 0 && (prev.xp || 0) < goal && nextXp >= goal;
  return { won: params.won, coinsAwarded, xpAwarded, nextCoins, nextXp, justReachedGoal };
}

/**
 * Instant Roblox-style Cloud Save for Adventure World purchases & stage unlocks:
 * Persists unlocked vehicles (Jeep/Heli), weapons, car upgrades, and exact remaining coins
 * IMMEDIATELY on click so the child NEVER loses a purchased item even if they close the app or press Back!
 */
export async function saveKidsAdventurePurchase(
  layer: StandaloneCalendarLayer,
  userId: string,
  exactCoins: number,
  adventureProgress: NonNullable<KidsLayerProgress['adventureProgress']>
): Promise<void> {
  if (!layer?.id || !userId) return;
  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
    goldenKeys: 0,
    arenaCoins: 0,
    ownedHeroIds: ['hero-ninja'],
    equippedHeroId: 'hero-ninja',
    arenaWins: 0,
  };
  const nextProgress: KidsLayerProgress = {
    ...prev,
    arenaCoins: Math.max(0, Math.round(exactCoins)),
    adventureProgress,
  };
  await updateDoc(
    doc(db, 'calendar_layers', layer.id),
    sanitize({
      [`kidsProgressByUser.${userId}`]: nextProgress,
      updatedAt: new Date().toISOString(),
    })
  );
}

/**
 * Purchases a 3D Hero skin using Arena Coins (🪙) or equips an already-owned Hero.
 */
export async function purchaseOrEquipKidsHero(
  layer: StandaloneCalendarLayer,
  userId: string,
  heroId: string,
  costCoins: number
): Promise<{ ok: boolean; reason?: 'not_enough_coins'; nextCoins: number }> {
  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
    arenaCoins: 0,
    ownedHeroIds: ['hero-ninja'],
    equippedHeroId: 'hero-ninja',
  };

  const owned = Array.from(new Set(['hero-ninja', ...(Array.isArray(prev.ownedHeroIds) ? prev.ownedHeroIds : [])]));
  const currentCoins = Math.max(0, Number(prev.arenaCoins || 0));

  let nextCoins = currentCoins;
  let nextOwned = owned;
  if (!owned.includes(heroId)) {
    if (currentCoins < costCoins) {
      return { ok: false, reason: 'not_enough_coins', nextCoins: currentCoins };
    }
    nextCoins = currentCoins - costCoins;
    nextOwned = [...owned, heroId];
  }

  const nextProgress: KidsLayerProgress = {
    ...prev,
    arenaCoins: nextCoins,
    ownedHeroIds: nextOwned,
    equippedHeroId: heroId,
  };

  if (layer?.id && userId) {
    // Race Firestore ACK against a 4.5s network timeout so a flaky mobile connection NEVER freezes the child on "⏳ מחשב פרס..."!
    // Firestore SDK still persists and retries the write automatically in the background.
    const writePromise = updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
      [`kidsProgressByUser.${userId}`]: nextProgress,
      updatedAt: new Date().toISOString(),
    })).catch((err) => {
      console.warn('[completeKidsStudySession] Firestore sync warning:', err);
    });
    await Promise.race([
      writePromise,
      new Promise<void>((resolve) => setTimeout(resolve, 4500)),
    ]);
  }

  return { ok: true, nextCoins };
}

/**
 * Purchases a consumable Arena Power-Up (`shield` | `freeze` | `rage`) using Arena Coins (🪙).
 * Never touches Parent Reward XP (⭐).
 */
export async function purchaseKidsArenaPowerUp(
  layer: StandaloneCalendarLayer,
  userId: string,
  powerUpId: 'shield' | 'freeze' | 'rage',
  costCoins: number
): Promise<{
  ok: boolean;
  reason?: 'not_enough_coins';
  nextCoins: number;
  nextPowerUps: { shield: number; freeze: number; rage: number };
}> {
  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
    arenaCoins: 0,
    ownedHeroIds: ['hero-ninja'],
    equippedHeroId: 'hero-ninja',
  };

  const currentCoins = Math.max(0, Number(prev.arenaCoins || 0));
  const curInv = {
    shield: Math.max(0, Number(prev.arenaPowerUps?.shield || 0)),
    freeze: Math.max(0, Number(prev.arenaPowerUps?.freeze || 0)),
    rage: Math.max(0, Number(prev.arenaPowerUps?.rage || 0)),
  };

  if (currentCoins < costCoins) {
    return { ok: false, reason: 'not_enough_coins', nextCoins: currentCoins, nextPowerUps: curInv };
  }

  const nextCoins = currentCoins - costCoins;
  const nextPowerUps = {
    ...curInv,
    [powerUpId]: Math.min(9, curInv[powerUpId] + 1),
  };

  const nextProgress: KidsLayerProgress = {
    ...prev,
    arenaCoins: nextCoins,
    arenaPowerUps: nextPowerUps,
  };

  if (layer?.id && userId) {
    // Race Firestore ACK against a 4.5s network timeout so a flaky mobile connection NEVER freezes the child on "⏳ מחשב פרס..."!
    // Firestore SDK still persists and retries the write automatically in the background.
    const writePromise = updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
      [`kidsProgressByUser.${userId}`]: nextProgress,
      updatedAt: new Date().toISOString(),
    })).catch((err) => {
      console.warn('[completeKidsStudySession] Firestore sync warning:', err);
    });
    await Promise.race([
      writePromise,
      new Promise<void>((resolve) => setTimeout(resolve, 4500)),
    ]);
  }

  return { ok: true, nextCoins, nextPowerUps };
}

/**
 * Consumes 1 unit of an Arena Power-Up during a live Boss Battle.
 */
export async function consumeKidsArenaPowerUp(
  layer: StandaloneCalendarLayer,
  userId: string,
  powerUpId: 'shield' | 'freeze' | 'rage'
): Promise<{ ok: boolean; nextPowerUps: { shield: number; freeze: number; rage: number } }> {
  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
  };
  const curInv = {
    shield: Math.max(0, Number(prev.arenaPowerUps?.shield || 0)),
    freeze: Math.max(0, Number(prev.arenaPowerUps?.freeze || 0)),
    rage: Math.max(0, Number(prev.arenaPowerUps?.rage || 0)),
  };
  if (curInv[powerUpId] <= 0) {
    return { ok: false, nextPowerUps: curInv };
  }
  const nextPowerUps = {
    ...curInv,
    [powerUpId]: curInv[powerUpId] - 1,
  };
  const nextProgress: KidsLayerProgress = {
    ...prev,
    arenaPowerUps: nextPowerUps,
  };
  if (layer?.id && userId) {
    // Race Firestore ACK against a 4.5s network timeout so a flaky mobile connection NEVER freezes the child on "⏳ מחשב פרס..."!
    // Firestore SDK still persists and retries the write automatically in the background.
    const writePromise = updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
      [`kidsProgressByUser.${userId}`]: nextProgress,
      updatedAt: new Date().toISOString(),
    })).catch((err) => {
      console.warn('[completeKidsStudySession] Firestore sync warning:', err);
    });
    await Promise.race([
      writePromise,
      new Promise<void>((resolve) => setTimeout(resolve, 4500)),
    ]);
  }
  return { ok: true, nextPowerUps };
}

/**
 * Claims a 1-time Tiered Exam Vocab Milestone Chest (50% Bronze / 80% Silver / 100% Gold)
 * Idempotent per examKey::percent so each exam milestone can only be claimed once.
 */
export async function claimKidsExamMilestoneChest(
  layer: StandaloneCalendarLayer,
  userId: string,
  params: {
    milestoneKey: string;
    tierTitle: string;
    examTitle: string;
    xpReward: number;
    coinsReward: number;
  }
): Promise<{
  ok: boolean;
  alreadyClaimed?: boolean;
  xpAwarded: number;
  coinsAwarded: number;
  nextXp: number;
  nextCoins: number;
}> {
  const prev: KidsLayerProgress = layer.kidsProgressByUser?.[userId] || {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    completedCount: 0,
    streakFreezes: 1,
    challengesWon: 0,
    arenaCoins: 0,
    ownedHeroIds: ['hero-ninja'],
    equippedHeroId: 'hero-ninja',
  };

  const prevClaimed = Array.isArray(prev.claimedExamMilestones) ? prev.claimedExamMilestones : [];
  if (prevClaimed.includes(params.milestoneKey)) {
    return {
      ok: false,
      alreadyClaimed: true,
      xpAwarded: 0,
      coinsAwarded: 0,
      nextXp: prev.xp || 0,
      nextCoins: prev.arenaCoins || 0,
    };
  }

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const xpAwarded = Math.max(0, Math.round(params.xpReward));
  const coinsAwarded = Math.max(0, Math.round(params.coinsReward));
  const nextXp = (prev.xp || 0) + xpAwarded;
  const nextCoins = (prev.arenaCoins || 0) + coinsAwarded;
  const nextClaimed = [...prevClaimed, params.milestoneKey].slice(-60);

  const historyEntry: KidsXpHistoryEntry = {
    id: `exam_chest_${Date.now()}`,
    date: todayIso,
    delta: xpAwarded,
    source: 'chest',
    label: `🎁 ${params.tierTitle} — ${params.examTitle} (+${coinsAwarded} 🪙)`,
    createdAt: now.toISOString(),
  };

  const nextProgress: KidsLayerProgress = {
    ...prev,
    xp: nextXp,
    arenaCoins: nextCoins,
    claimedExamMilestones: nextClaimed,
    xpHistory: [historyEntry, ...(Array.isArray(prev.xpHistory) ? prev.xpHistory : [])].slice(0, 250),
    dailyXpTotals: mergeDailyXpTotals(prev.dailyXpTotals, prev.xpHistory, [historyEntry]),
  };

  if (layer?.id && userId) {
    await updateDoc(doc(db, 'calendar_layers', layer.id), sanitize({
      [`kidsProgressByUser.${userId}`]: nextProgress,
      updatedAt: now.toISOString(),
    }));
  }

  return {
    ok: true,
    xpAwarded,
    coinsAwarded,
    nextXp,
    nextCoins,
  };
}
