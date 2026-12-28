'use client';

import {
  collection,
  doc,
  deleteDoc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  arrayUnion,
  limit,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { KidsGradeBand } from '@/utils/kidsStudyEngine';
import type { KidsCustomVocabItem } from '@/utils/kidsExamPriorityEngine';

export type ClassSubjectId =
  | 'homeroom'
  | 'english'
  | 'math'
  | 'science'
  | 'hebrew'
  | 'bible'
  | 'history'
  | 'geography'
  | 'literature'
  | 'civics'
  | 'cs'
  | 'pe'
  | 'art'
  | 'arabic'
  | 'custom';

export const CLASS_SUBJECT_META: Record<
  ClassSubjectId,
  { label: string; emoji: string; color: string; bg: string }
> = {
  homeroom: { label: 'מחנך/ת', emoji: '🏫', color: '#4f46e5', bg: '#eef2ff' },
  english: { label: 'אנגלית', emoji: '🇬🇧', color: '#2563eb', bg: '#eff6ff' },
  math: { label: 'חשבון / מתמטיקה', emoji: '🔢', color: '#ea580c', bg: '#fff7ed' },
  hebrew: { label: 'עברית / לשון', emoji: '📖', color: '#0891b2', bg: '#ecfeff' },
  science: { label: 'מדעים', emoji: '🔬', color: '#059669', bg: '#ecfdf5' },
  bible: { label: 'תנ״ך', emoji: '📜', color: '#7c3aed', bg: '#f5f3ff' },
  history: { label: 'היסטוריה', emoji: '🏛️', color: '#b45309', bg: '#fffbeb' },
  geography: { label: 'גאוגרפיה', emoji: '🌍', color: '#0d9488', bg: '#f0fdfa' },
  literature: { label: 'ספרות', emoji: '📚', color: '#be185d', bg: '#fdf2f8' },
  civics: { label: 'אזרחות', emoji: '⚖️', color: '#1d4ed8', bg: '#eff6ff' },
  cs: { label: 'מחשבים / סייבר', emoji: '💻', color: '#4338ca', bg: '#eef2ff' },
  pe: { label: 'חינוך גופני', emoji: '⚽', color: '#15803d', bg: '#f0fdf4' },
  art: { label: 'אמנות / מוזיקה', emoji: '🎨', color: '#c026d3', bg: '#fdf4ff' },
  arabic: { label: 'ערבית', emoji: '🗣️', color: '#0369a1', bg: '#f0f9ff' },
  custom: { label: 'מקצוע אחר', emoji: '➕', color: '#334155', bg: '#f1f5f9' },
};

export interface ClassTeacherInfo {
  uid: string;
  name: string;
  subject: ClassSubjectId;
  customSubjectLabel?: string;
  role: 'homeroom' | 'subject';
  joinedAt: string;
}

export interface ClassWeeklyChallenge {
  id: string;
  title: string;
  subject: ClassSubjectId;
  dueDate: string; // YYYY-MM-DD
  focusWeight: number; // default 0.90 (90% focus in games!)
  rewardLabel?: string; // e.g. "שעה במגרש ל-3 המובילים!"
  vocab?: KidsCustomVocabItem[];
  createdByUid: string;
  createdByName: string;
  createdAt: string;
}

export type ExactGradeLevel = 'א׳' | 'ב׳' | 'ג׳' | 'ד׳' | 'ה׳' | 'ו׳';

export const EXACT_GRADE_LEVELS: Array<{ level: ExactGradeLevel; band: KidsGradeBand }> = [
  { level: 'א׳', band: 'g1_2' },
  { level: 'ב׳', band: 'g1_2' },
  { level: 'ג׳', band: 'g3_4' },
  { level: 'ד׳', band: 'g3_4' },
  { level: 'ה׳', band: 'g5_6' },
  { level: 'ו׳', band: 'g5_6' },
];

export function normalizeSchoolKey(schoolName?: string, cityName?: string): string {
  const clean = `${schoolName || ''} ${cityName || ''}`
    .replace(/בית\s*ספר|בי״ס|בי"ס|ביה״ס|ביה"ס/g, '')
    .replace(/[^\u0590-\u05FFA-Za-z0-9]/g, '')
    .toLowerCase()
    .trim();
  return clean;
}

export interface SchoolDirectoryEntry {
  schoolKey: string;
  name: string;
  city: string;
  /** Admin can enable/disable any school (e.g. only active/paying schools can operate!) */
  isActive?: boolean;
  /** Marks paying B2B licensed schools vs free pilot schools */
  isPaidLicense?: boolean;
  createdAt?: string;
}

export interface SchoolsPolicySettings {
  /** Default false: ONLY Super Admin can add schools so the list stays clean with zero typos! */
  allowUsersToAddSchools: boolean;
  /** Default false: when true, teachers can ONLY pick schools with isPaidLicense === true */
  restrictToLicensedOnly: boolean;
  updatedAt?: string;
}

const DEFAULT_SCHOOLS_POLICY: SchoolsPolicySettings = {
  allowUsersToAddSchools: false,
  restrictToLicensedOnly: false,
};

const DEFAULT_SEED_SCHOOLS: SchoolDirectoryEntry[] = [
  { schoolKey: normalizeSchoolKey('הדקל', 'תל אביב'), name: 'הדקל', city: 'תל אביב', isActive: true, isPaidLicense: false },
  { schoolKey: normalizeSchoolKey('אוסישקין', 'רמת השרון'), name: 'אוסישקין', city: 'רמת השרון', isActive: true, isPaidLicense: false },
  { schoolKey: normalizeSchoolKey('אילן רמון', 'ראשון לציון'), name: 'אילן רמון', city: 'ראשון לציון', isActive: true, isPaidLicense: false },
  { schoolKey: normalizeSchoolKey('רמז', 'פתח תקווה'), name: 'רמז', city: 'פתח תקווה', isActive: true, isPaidLicense: false },
  { schoolKey: normalizeSchoolKey('היובל', 'הוד השרון'), name: 'היובל', city: 'הוד השרון', isActive: true, isPaidLicense: false },
  { schoolKey: normalizeSchoolKey('אופקים', 'חיפה'), name: 'אופקים', city: 'חיפה', isActive: true, isPaidLicense: false },
  { schoolKey: normalizeSchoolKey('יפה נוף', 'ירושלים'), name: 'יפה נוף', city: 'ירושלים', isActive: true, isPaidLicense: false },
  { schoolKey: normalizeSchoolKey('נעמי שמר', 'מודיעין'), name: 'נעמי שמר', city: 'מודיעין', isActive: true, isPaidLicense: false },
  { schoolKey: normalizeSchoolKey('הארזים', 'באר שבע'), name: 'הארזים', city: 'באר שבע', isActive: true, isPaidLicense: false },
  { schoolKey: normalizeSchoolKey('בן גוריון', 'נתניה'), name: 'בן גוריון', city: 'נתניה', isActive: true, isPaidLicense: false },
];

export async function fetchSchoolsPolicy(): Promise<SchoolsPolicySettings> {
  try {
    const snap = await getDoc(doc(db, 'system_settings', 'schools_policy'));
    if (snap.exists()) {
      const data = snap.data() as Partial<SchoolsPolicySettings>;
      return {
        allowUsersToAddSchools: Boolean(data.allowUsersToAddSchools),
        restrictToLicensedOnly: Boolean(data.restrictToLicensedOnly),
        updatedAt: data.updatedAt,
      };
    }
  } catch (err) {
    console.warn('[KidsClassService] fetchSchoolsPolicy warning:', err);
  }
  return DEFAULT_SCHOOLS_POLICY;
}

export async function updateSchoolsPolicy(
  patch: Partial<SchoolsPolicySettings>
): Promise<void> {
  await setDoc(
    doc(db, 'system_settings', 'schools_policy'),
    {
      ...patch,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

export async function fetchSchoolsDirectory(options?: {
  includeDisabled?: boolean;
  licensedOnly?: boolean;
}): Promise<SchoolDirectoryEntry[]> {
  const byKey = new Map<string, SchoolDirectoryEntry>();
  DEFAULT_SEED_SCHOOLS.forEach((s) => byKey.set(s.schoolKey, s));
  try {
    const snap = await getDocs(query(collection(db, 'schools'), limit(250)));
    snap.docs.forEach((d) => {
      const data = d.data() as SchoolDirectoryEntry;
      if (data?.name && data?.schoolKey) {
        byKey.set(data.schoolKey, {
          ...data,
          isActive: data.isActive !== false,
          isPaidLicense: Boolean(data.isPaidLicense),
        });
      }
    });
  } catch (err) {
    console.warn('[KidsClassService] fetchSchoolsDirectory warning:', err);
  }
  return Array.from(byKey.values())
    .filter((s) => (options?.includeDisabled ? true : s.isActive !== false))
    .filter((s) => (options?.licensedOnly ? Boolean(s.isPaidLicense) : true))
    .sort((a, b) => a.name.localeCompare(b.name, 'he'));
}

export async function registerSchoolInDirectory(
  name: string,
  city: string,
  extra?: { isActive?: boolean; isPaidLicense?: boolean }
): Promise<SchoolDirectoryEntry | null> {
  const cleanName = name.trim();
  const cleanCity = city.trim();
  if (!cleanName) return null;
  const schoolKey = normalizeSchoolKey(cleanName, cleanCity);
  if (!schoolKey) return null;
  const entry: SchoolDirectoryEntry = {
    schoolKey,
    name: cleanName,
    city: cleanCity,
    isActive: extra?.isActive ?? true,
    isPaidLicense: extra?.isPaidLicense ?? false,
    createdAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'schools', schoolKey), entry, { merge: true });
  return entry;
}

export async function updateSchoolEntry(
  schoolKey: string,
  patch: Partial<Pick<SchoolDirectoryEntry, 'isActive' | 'isPaidLicense' | 'name' | 'city'>>
): Promise<void> {
  await setDoc(doc(db, 'schools', schoolKey), patch, { merge: true });
}

export async function deleteSchoolFromDirectory(schoolKey: string): Promise<void> {
  await deleteDoc(doc(db, 'schools', schoolKey));
}

export interface KidsClassDoc {
  id: string;
  name: string; // e.g. "כיתה ב׳ תפוז" or "כיתה ה׳2"
  gradeLevel?: ExactGradeLevel; // Exact grade for Grade-Level Tournaments (א׳..ו׳)
  classSection?: string; // e.g. "1", "2", "תפוז", "אננס"
  schoolName?: string; // e.g. "הדקל"
  cityName?: string; // e.g. "תל אביב"
  schoolKey?: string; // Normalized school+city key for School-vs-School Tournaments
  regionName?: string; // e.g. "מרכז"
  gradeBand: KidsGradeBand;
  joinCode: string; // e.g. "CLS4821"
  teacherInviteCode: string; // e.g. "TCH9312"
  ownerTeacherUid: string;
  teachers: Record<string, ClassTeacherInfo>;
  teacherUids: string[];
  studentUids: string[];
  parentUids: string[];
  /** Unified query array so subscribeMyClasses runs in 1 single indexed Firestore query! */
  allParticipantUids: string[];
  activeWeeklyChallenge?: ClassWeeklyChallenge | null;
  createdAt: string;
  updatedAt: string;
}

export interface KidsClassMember {
  uid: string;
  displayName: string;
  gamerTag?: string;
  heroId?: string;
  /** Strictly decoupled from familyXp so home chores NEVER skew Class League! */
  classXp: number;
  /** Anti-Superman daily capped contribution to Class/Grade/School tournament (max 300/day) */
  dailyCappedXp: number;
  cappedDateKey: string;
  weeklyTournamentXp: number;
  completedAssignmentIds: string[];
  parentUids: string[];
  joinedAt: string;
  updatedAt: string;
}

export interface KidsClassAssignment {
  id: string;
  title: string;
  description?: string;
  subject: ClassSubjectId;
  kind: 'homework' | 'exam' | 'challenge';
  dueDate: string; // YYYY-MM-DD
  teacherUid: string;
  teacherName: string;
  createdAt: string;
}

export const DAILY_TOURNAMENT_XP_CAP_PER_STUDENT = 300;

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function makeCode(prefix: string): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}${num}`;
}

export function buildClassJoinUrl(joinCode: string): string {
  return `https://smart-share-tvwn-delta.vercel.app/calendar?joinClass=${encodeURIComponent(joinCode)}`;
}

/**
 * ADR-023 Anti-Superman Fairness Formula for Class / Grade / School Tournaments:
 * ClassScore = AvgCappedXp * (0.5 + 0.5 * ParticipationRate)
 * Ensures one genius student or a larger class NEVER wins alone!
 */
export function computeFairClassTournamentScore(members: KidsClassMember[]): {
  fairScore: number;
  avgCappedXp: number;
  participationRate: number;
  activeCount: number;
  totalCount: number;
} {
  const totalCount = members.length;
  if (totalCount === 0) {
    return { fairScore: 0, avgCappedXp: 0, participationRate: 0, activeCount: 0, totalCount: 0 };
  }
  const activeCount = members.filter((m) => (m.weeklyTournamentXp || 0) > 0 || (m.classXp || 0) > 0).length;
  const totalCapped = members.reduce((sum, m) => sum + Math.max(0, Number(m.weeklyTournamentXp || 0)), 0);
  const avgCappedXp = totalCapped / totalCount;
  const participationRate = activeCount / totalCount;
  const fairScore = Math.round(avgCappedXp * (0.5 + 0.5 * participationRate));
  return {
    fairScore,
    avgCappedXp: Math.round(avgCappedXp),
    participationRate: Math.round(participationRate * 100),
    activeCount,
    totalCount,
  };
}

/**
 * Create a brand-new Class in 10 seconds with Student/Parent code (CLS-XXXX) & Multi-Teacher code (TCH-XXXX).
 */
export async function createKidsClass(params: {
  name: string;
  gradeLevel?: ExactGradeLevel;
  classSection?: string;
  schoolName?: string;
  cityName?: string;
  gradeBand: KidsGradeBand;
  teacherUid: string;
  teacherName: string;
  teacherSubject: ClassSubjectId;
}): Promise<KidsClassDoc> {
  const id = `cls_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const joinCode = makeCode('CLS');
  const teacherInviteCode = makeCode('TCH');

  const teacherInfo: ClassTeacherInfo = {
    uid: params.teacherUid,
    name: params.teacherName || 'מורה',
    subject: params.teacherSubject,
    role: params.teacherSubject === 'homeroom' ? 'homeroom' : 'subject',
    joinedAt: now,
  };

  const normalizedSchoolKey = normalizeSchoolKey(params.schoolName, params.cityName);

  const docData: KidsClassDoc = {
    id,
    name: params.name.trim(),
    ...(params.gradeLevel ? { gradeLevel: params.gradeLevel } : {}),
    ...(params.classSection?.trim() ? { classSection: params.classSection.trim() } : {}),
    ...(params.schoolName?.trim() ? { schoolName: params.schoolName.trim() } : {}),
    ...(params.cityName?.trim() ? { cityName: params.cityName.trim() } : {}),
    ...(normalizedSchoolKey ? { schoolKey: normalizedSchoolKey } : {}),
    gradeBand: params.gradeBand,
    joinCode,
    teacherInviteCode,
    ownerTeacherUid: params.teacherUid,
    teachers: { [params.teacherUid]: teacherInfo },
    teacherUids: [params.teacherUid],
    studentUids: [],
    parentUids: [],
    allParticipantUids: [params.teacherUid],
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(doc(db, 'classes', id), docData);
  return docData;
}

/**
 * Join a class by code as:
 * - Student (`CLSxxxx`) -> creates isolated doc in `classes/{id}/members/{uid}`
 * - Parent Observer (`CLSxxxx`) -> links to specific child (or class overview) with strict privacy
 * - Co-Teacher (`TCHxxxx`) -> adds subject teacher (English/Math/Science/Bible) to `teachers` map!
 */
export async function joinKidsClassByCode(params: {
  code: string;
  uid: string;
  displayName: string;
  role: 'student' | 'parent' | 'teacher';
  teacherSubject?: ClassSubjectId;
  linkedChildUid?: string;
}): Promise<{ ok: true; classDoc: KidsClassDoc } | { ok: false; error: string }> {
  const clean = params.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) {
    return { ok: false, error: 'נא להזין קוד כיתה תקין.' };
  }

  const field = params.role === 'teacher' ? 'teacherInviteCode' : 'joinCode';
  const q = query(collection(db, 'classes'), where(field, '==', clean), limit(1));
  const snap = await getDocs(q);
  if (snap.empty) {
    return {
      ok: false,
      error:
        params.role === 'teacher'
          ? `קוד מורים "${clean}" לא נמצא. בקש מהמחנך את קוד ה־TCH.`
          : `קוד כיתה "${clean}" לא נמצא. בדוק את הקוד מול המורה.`,
    };
  }

  const classSnap = snap.docs[0];
  const classData = classSnap.data() as KidsClassDoc;
  const now = new Date().toISOString();

  if (params.role === 'teacher') {
    const subj = params.teacherSubject || 'english';
    const nextTeachers = {
      ...(classData.teachers || {}),
      [params.uid]: {
        uid: params.uid,
        name: params.displayName || 'מורה',
        subject: subj,
        role: subj === 'homeroom' ? 'homeroom' : 'subject',
        joinedAt: now,
      } as ClassTeacherInfo,
    };
    await updateDoc(doc(db, 'classes', classData.id), {
      teachers: nextTeachers,
      teacherUids: arrayUnion(params.uid),
      allParticipantUids: arrayUnion(params.uid),
      updatedAt: now,
    });
    return {
      ok: true,
      classDoc: { ...classData, teachers: nextTeachers },
    };
  }

  if (params.role === 'parent') {
    await updateDoc(doc(db, 'classes', classData.id), {
      parentUids: arrayUnion(params.uid),
      allParticipantUids: arrayUnion(params.uid),
      updatedAt: now,
    });
    if (params.linkedChildUid) {
      try {
        await updateDoc(doc(db, 'classes', classData.id, 'members', params.linkedChildUid), {
          parentUids: arrayUnion(params.uid),
          updatedAt: now,
        });
      } catch {
        // child doc may be created when child joins
      }
    }
    return { ok: true, classDoc: classData };
  }

  // Student join -> create isolated student member doc in Subcollection!
  const memberRef = doc(db, 'classes', classData.id, 'members', params.uid);
  const memberDoc: KidsClassMember = {
    uid: params.uid,
    displayName: params.displayName || 'תלמיד/ה',
    classXp: 0,
    dailyCappedXp: 0,
    cappedDateKey: todayKey(),
    weeklyTournamentXp: 0,
    completedAssignmentIds: [],
    parentUids: [],
    joinedAt: now,
    updatedAt: now,
  };
  await setDoc(memberRef, memberDoc, { merge: true });
  await updateDoc(doc(db, 'classes', classData.id), {
    studentUids: arrayUnion(params.uid),
    allParticipantUids: arrayUnion(params.uid),
    updatedAt: now,
  });

  return { ok: true, classDoc: classData };
}

export function subscribeMyClasses(
  uid: string,
  onUpdate: (classes: KidsClassDoc[]) => void
): () => void {
  if (!uid) return () => {};
  const q = query(
    collection(db, 'classes'),
    where('allParticipantUids', 'array-contains', uid),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as KidsClassDoc);
      list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      onUpdate(list);
    },
    (err) => {
      console.warn('[KidsClassService] subscribeMyClasses warning:', err);
    }
  );
}

export function subscribeClassAssignments(
  classId: string,
  onUpdate: (assignments: KidsClassAssignment[]) => void
): () => void {
  if (!classId) return () => {};
  const q = query(
    collection(db, 'classes', classId, 'assignments'),
    orderBy('dueDate', 'asc'),
    limit(80)
  );
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(snap.docs.map((d) => d.data() as KidsClassAssignment));
    },
    (err) => {
      console.warn('[KidsClassService] subscribeClassAssignments warning:', err);
    }
  );
}

export function subscribeClassMembers(
  classId: string,
  onUpdate: (members: KidsClassMember[]) => void
): () => void {
  if (!classId) return () => {};
  const q = query(collection(db, 'classes', classId, 'members'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as KidsClassMember);
      list.sort((a, b) => (b.classXp || 0) - (a.classXp || 0));
      onUpdate(list);
    },
    (err) => {
      console.warn('[KidsClassService] subscribeClassMembers warning:', err);
    }
  );
}

export async function createClassAssignment(
  classId: string,
  params: {
    title: string;
    description?: string;
    subject: ClassSubjectId;
    kind: 'homework' | 'exam' | 'challenge';
    dueDate: string;
    teacherUid: string;
    teacherName: string;
  }
): Promise<KidsClassAssignment> {
  const id = `asg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const payload: KidsClassAssignment = {
    id,
    title: params.title.trim(),
    ...(params.description?.trim() ? { description: params.description.trim() } : {}),
    subject: params.subject,
    kind: params.kind,
    dueDate: params.dueDate,
    teacherUid: params.teacherUid,
    teacherName: params.teacherName,
    createdAt: now,
  };
  await setDoc(doc(db, 'classes', classId, 'assignments', id), payload);
  return payload;
}

export async function toggleStudentAssignmentDone(
  classId: string,
  studentUid: string,
  assignmentId: string,
  currentlyDone: boolean,
  currentCompletedIds: string[]
): Promise<void> {
  const nextIds = currentlyDone
    ? currentCompletedIds.filter((id) => id !== assignmentId)
    : Array.from(new Set([...currentCompletedIds, assignmentId]));
  await updateDoc(doc(db, 'classes', classId, 'members', studentUid), {
    completedAssignmentIds: nextIds,
    updatedAt: new Date().toISOString(),
  });
}

export interface KidsClassBehaviorLog {
  id: string;
  studentUid: string;
  studentName: string;
  parentUids: string[];
  kind: 'bonus' | 'private_note';
  xpDelta: number;
  reason: string;
  teacherUid: string;
  teacherName: string;
  createdAt: string;
}

/**
 * Stage 3: Set Weekly Class Challenge (90% Focus Priority + Teacher Reward for Top-3 / Class!).
 */
export async function setClassWeeklyChallenge(
  classId: string,
  params: {
    title: string;
    subject: ClassSubjectId;
    dueDate: string;
    rewardLabel: string;
    teacherUid: string;
    teacherName: string;
  }
): Promise<ClassWeeklyChallenge> {
  const now = new Date().toISOString();
  const challenge: ClassWeeklyChallenge = {
    id: `chl_${Date.now()}`,
    title: params.title.trim(),
    subject: params.subject,
    dueDate: params.dueDate,
    focusWeight: 0.9,
    rewardLabel: params.rewardLabel.trim() || '🏆 שעה במגרש / פרס כיתתי',
    createdByUid: params.teacherUid,
    createdByName: params.teacherName,
    createdAt: now,
  };
  await updateDoc(doc(db, 'classes', classId), {
    activeWeeklyChallenge: challenge,
    updatedAt: now,
  });
  return challenge;
}

/**
 * Stage 4: Teacher 1-Tap Bonus (+XP with Anti-Superman 300/day cap) OR Private Parent Reflection Note!
 * Private notes NEVER appear on public leaderboards — visible ONLY to teacher, student & parent.
 */
export async function sendClassBehaviorFeedback(
  classId: string,
  member: KidsClassMember,
  params: {
    kind: 'bonus' | 'private_note';
    xpDelta: number;
    reason: string;
    teacherUid: string;
    teacherName: string;
  }
): Promise<void> {
  const id = `beh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const logEntry: KidsClassBehaviorLog = {
    id,
    studentUid: member.uid,
    studentName: member.displayName,
    parentUids: member.parentUids || [],
    kind: params.kind,
    xpDelta: params.kind === 'bonus' ? Math.max(0, params.xpDelta) : 0,
    reason: params.reason.trim(),
    teacherUid: params.teacherUid,
    teacherName: params.teacherName,
    createdAt: now,
  };
  await setDoc(doc(db, 'classes', classId, 'behaviorLogs', id), logEntry);

  if (params.kind === 'bonus' && params.xpDelta > 0) {
    const today = todayKey();
    const prevDaily = member.cappedDateKey === today ? Number(member.dailyCappedXp || 0) : 0;
    const allowedTournamentAdd = Math.max(
      0,
      Math.min(params.xpDelta, DAILY_TOURNAMENT_XP_CAP_PER_STUDENT - prevDaily)
    );
    await updateDoc(doc(db, 'classes', classId, 'members', member.uid), {
      classXp: Number(member.classXp || 0) + params.xpDelta,
      dailyCappedXp: prevDaily + allowedTournamentAdd,
      cappedDateKey: today,
      weeklyTournamentXp: Number(member.weeklyTournamentXp || 0) + allowedTournamentAdd,
      updatedAt: now,
    });
  }
}

export function subscribeClassBehaviorLogs(
  classId: string,
  uid: string,
  isTeacher: boolean,
  onUpdate: (logs: KidsClassBehaviorLog[]) => void
): () => void {
  if (!classId || !uid) return () => {};
  const colRef = collection(db, 'classes', classId, 'behaviorLogs');
  const q = isTeacher
    ? query(colRef, orderBy('createdAt', 'desc'), limit(40))
    : query(colRef, where('studentUid', '==', uid), limit(30));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as KidsClassBehaviorLog);
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(list);
    },
    (err) => {
      console.warn('[KidsClassService] subscribeClassBehaviorLogs warning:', err);
    }
  );
}
