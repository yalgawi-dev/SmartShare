'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  buildClassJoinUrl,
  CLASS_SUBJECT_META,
  computeFairClassTournamentScore,
  createClassAssignment,
  createKidsClass,
  EXACT_GRADE_LEVELS,
  fetchSchoolsDirectory,
  fetchSchoolsPolicy,
  joinKidsClassByCode,
  registerSchoolInDirectory,
  sendClassBehaviorFeedback,
  setClassWeeklyChallenge,
  subscribeClassAssignments,
  subscribeClassBehaviorLogs,
  subscribeClassMembers,
  subscribeMyClasses,
  toggleStudentAssignmentDone,
  type ClassSubjectId,
  type ExactGradeLevel,
  type KidsClassAssignment,
  type KidsClassBehaviorLog,
  type KidsClassDoc,
  type KidsClassMember,
  type SchoolDirectoryEntry,
  type SchoolsPolicySettings,
} from '@/services/kidsClassService';
import type { KidsGradeBand } from '@/utils/kidsStudyEngine';

interface CalendarClassHubModalProps {
  userId: string;
  userName: string;
  initialJoinCode?: string;
  initialClassId?: string;
  onClose: () => void;
}

const SUBJECT_LIST: ClassSubjectId[] = [
  'homeroom',
  'english',
  'math',
  'hebrew',
  'science',
  'bible',
  'history',
  'geography',
  'literature',
  'civics',
  'cs',
  'pe',
  'art',
  'arabic',
  'custom',
];

export const CalendarClassHubModal: React.FC<CalendarClassHubModalProps> = ({
  userId,
  userName,
  initialJoinCode,
  initialClassId,
  onClose,
}) => {
  const [myClasses, setMyClasses] = useState<KidsClassDoc[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(initialClassId || null);
  const [viewMode, setViewMode] = useState<'list' | 'create' | 'join'>(
    initialJoinCode ? 'join' : 'list'
  );

  // Create class form (Exact Grade א׳..ו׳ + Section 1/2/תפוז/אננס + School & City!)
  const [gradeLevel, setGradeLevel] = useState<ExactGradeLevel>('ה׳');
  const [classSection, setClassSection] = useState('1');
  const [schoolName, setSchoolName] = useState('');
  const [cityName, setCityName] = useState('');
  const [schoolsList, setSchoolsList] = useState<SchoolDirectoryEntry[]>([]);
  const [schoolsPolicy, setSchoolsPolicy] = useState<SchoolsPolicySettings>({
    allowUsersToAddSchools: false,
    restrictToLicensedOnly: false,
  });
  const [showSchoolSuggestions, setShowSchoolSuggestions] = useState(false);
  const [cityQuery, setCityQuery] = useState('');
  const [officialCities, setOfficialCities] = useState<string[]>([]);
  const [loadingCities, setLoadingCities] = useState(false);
  const [showCityDropdown, setShowCityDropdown] = useState(false);
  const [officialSchools, setOfficialSchools] = useState<
    Array<{ semel: string; name: string; city: string; stage: string }>
  >([]);
  const [loadingSchools, setLoadingSchools] = useState(false);
  const [gradeBand, setGradeBand] = useState<KidsGradeBand>('g5_6');
  const [teacherSubject, setTeacherSubject] = useState<ClassSubjectId>('homeroom');
  const [customSubjectInput, setCustomSubjectInput] = useState('');
  const [savedCustomSubjects, setSavedCustomSubjects] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('smartshare_teacher_custom_subjects_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((s) => typeof s === 'string') : [];
    } catch {
      return [];
    }
  });

  // Fetch official Israeli localities from data.gov.il via cached /api/israel-schools
  useEffect(() => {
    if (viewMode !== 'create' || !showCityDropdown) return;
    let alive = true;
    setLoadingCities(true);
    const t = window.setTimeout(() => {
      fetch(`/api/israel-schools?mode=cities&q=${encodeURIComponent(cityQuery.trim())}`)
        .then((r) => r.json())
        .then((d) => {
          if (alive && d?.ok && Array.isArray(d.cities)) setOfficialCities(d.cities);
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setLoadingCities(false);
        });
    }, 140);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [viewMode, showCityDropdown, cityQuery]);

  // Fetch official Ministry of Education active schools for the selected city!
  useEffect(() => {
    if (viewMode !== 'create' || !cityName.trim()) {
      setOfficialSchools([]);
      return;
    }
    let alive = true;
    setLoadingSchools(true);
    fetch(`/api/israel-schools?mode=schools&city=${encodeURIComponent(cityName.trim())}`)
      .then((r) => r.json())
      .then((d) => {
        if (alive && d?.ok && Array.isArray(d.schools)) setOfficialSchools(d.schools);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoadingSchools(false);
      });
    return () => {
      alive = false;
    };
  }, [viewMode, cityName]);

  // Join class form
  const [joinCode, setJoinCode] = useState(initialJoinCode || '');
  const [joinRole, setJoinRole] = useState<'student' | 'parent' | 'teacher'>(
    initialJoinCode?.toUpperCase().startsWith('TCH') ? 'teacher' : 'student'
  );
  const [joinTeacherSubject, setJoinTeacherSubject] = useState<ClassSubjectId>('english');

  // Active class details
  const [classTab, setClassTab] = useState<'schedule' | 'challenge' | 'behavior'>('schedule');
  const [assignments, setAssignments] = useState<KidsClassAssignment[]>([]);
  const [members, setMembers] = useState<KidsClassMember[]>([]);
  const [behaviorLogs, setBehaviorLogs] = useState<KidsClassBehaviorLog[]>([]);
  const [subjectFilter, setSubjectFilter] = useState<ClassSubjectId | 'all'>('all');
  const [showAddAssignment, setShowAddAssignment] = useState(false);
  const [newAsgTitle, setNewAsgTitle] = useState('');
  const [newAsgKind, setNewAsgKind] = useState<'homework' | 'exam' | 'challenge'>('homework');
  const [newAsgDueDate, setNewAsgDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return d.toISOString().slice(0, 10);
  });

  // Stage 3: Weekly Challenge Form (90% focus + Teacher Reward!)
  const [challengeTitle, setChallengeTitle] = useState('');
  const [challengeReward, setChallengeReward] = useState('⚽ שעה במגרש ל־3 המובילים!');
  const [challengeDueDate, setChallengeDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().slice(0, 10);
  });

  // Stage 4: Private Note Draft for a selected student
  const [noteTargetMember, setNoteTargetMember] = useState<KidsClassMember | null>(null);
  const [privateNoteText, setPrivateNoteText] = useState('');

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeMyClasses(userId, (list) => {
      setMyClasses(list);
      if (!selectedClassId && list.length > 0 && !initialJoinCode) {
        setSelectedClassId(list[0].id);
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const activeClass = useMemo(
    () => myClasses.find((c) => c.id === selectedClassId) || null,
    [myClasses, selectedClassId]
  );

  const isTeacherInActive = Boolean(activeClass?.teacherUids?.includes(userId));

  useEffect(() => {
    if (!activeClass?.id) {
      setAssignments([]);
      setMembers([]);
      setBehaviorLogs([]);
      return;
    }
    const u1 = subscribeClassAssignments(activeClass.id, setAssignments);
    const u2 = subscribeClassMembers(activeClass.id, setMembers);
    const u3 = subscribeClassBehaviorLogs(activeClass.id, userId, isTeacherInActive, setBehaviorLogs);
    return () => {
      u1();
      u2();
      u3();
    };
  }, [activeClass?.id, userId, isTeacherInActive]);

  const myTeacherMeta = activeClass?.teachers?.[userId];
  const myStudentMember = members.find((m) => m.uid === userId) || null;
  const fairStats = useMemo(() => computeFairClassTournamentScore(members), [members]);

  // Detect exam date collision with another teacher's subject!
  const collidingExamOnDate = useMemo(() => {
    if (newAsgKind !== 'exam' || !newAsgDueDate) return null;
    return (
      assignments.find((a) => a.kind === 'exam' && a.dueDate === newAsgDueDate) || null
    );
  }, [assignments, newAsgKind, newAsgDueDate]);

  const filteredAssignments = useMemo(() => {
    if (subjectFilter === 'all') return assignments;
    return assignments.filter((a) => a.subject === subjectFilter);
  }, [assignments, subjectFilter]);

  useEffect(() => {
    void fetchSchoolsPolicy().then((pol) => {
      setSchoolsPolicy(pol);
      return fetchSchoolsDirectory({ licensedOnly: pol.restrictToLicensedOnly }).then(setSchoolsList);
    });
  }, []);

  const filteredSchools = useMemo(() => {
    const q = schoolName.trim().toLowerCase();
    if (!q) return schoolsList.slice(0, 6);
    return schoolsList
      .filter((s) => s.name.toLowerCase().includes(q) || s.city.toLowerCase().includes(q))
      .slice(0, 6);
  }, [schoolsList, schoolName]);

  const composedClassName = `כיתה ${gradeLevel}${classSection.trim() ? ` ${classSection.trim()}` : ''}`;

  const handleCreateClass = async () => {
    if (!classSection.trim() || busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      if (schoolName.trim() && schoolsPolicy.allowUsersToAddSchools) {
        await registerSchoolInDirectory(schoolName, cityName);
      }
      const created = await createKidsClass({
        name: composedClassName,
        gradeLevel,
        classSection: classSection.trim(),
        schoolName,
        cityName,
        gradeBand,
        teacherUid: userId,
        teacherName: userName,
        teacherSubject,
      });
      setSelectedClassId(created.id);
      setViewMode('list');
      setClassSection('1');
      setSchoolName('');
      setCityName('');
      setStatusMsg({ ok: true, text: `🏫 ${created.name} נפתחה! קוד הצטרפות: ${created.joinCode}` });
    } catch (err) {
      console.error('[ClassHub] Create failed:', err);
      setStatusMsg({ ok: false, text: 'שגיאה בפתיחת הכיתה. נסה שוב.' });
    } finally {
      setBusy(false);
    }
  };

  const handleJoinClass = async () => {
    if (!joinCode.trim() || busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await joinKidsClassByCode({
        code: joinCode,
        uid: userId,
        displayName: userName,
        role: joinRole,
        teacherSubject: joinRole === 'teacher' ? joinTeacherSubject : undefined,
      });
      if (!res.ok) {
        setStatusMsg({ ok: false, text: 'error' in res ? res.error : 'שגיאה בהצטרפות' });
      } else {
        setSelectedClassId(res.classDoc.id);
        setViewMode('list');
        setJoinCode('');
        setStatusMsg({ ok: true, text: `🎉 הצטרפת בהצלחה לכיתה "${res.classDoc.name}"!` });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAssignment = async () => {
    if (!activeClass || !newAsgTitle.trim() || busy) return;
    setBusy(true);
    try {
      await createClassAssignment(activeClass.id, {
        title: newAsgTitle,
        subject: myTeacherMeta?.subject || 'homeroom',
        kind: newAsgKind,
        dueDate: newAsgDueDate,
        teacherUid: userId,
        teacherName: userName,
      });
      setNewAsgTitle('');
      setShowAddAssignment(false);
      setStatusMsg({ ok: true, text: '✅ פורסם ליומן של כל הכיתה וההורים!' });
    } finally {
      setBusy(false);
    }
  };

  const handleWhatsAppShareClass = (cls: KidsClassDoc, forTeachers = false) => {
    const code = forTeachers ? cls.teacherInviteCode : cls.joinCode;
    const url = buildClassJoinUrl(code);
    const msg = forTeachers
      ? `👩‍🏫 הזמנה לצוות המורים של "${cls.name}"!\nהצטרפו כדי לפרסם שיעורי בית ולראות את לוח המבחנים הכיתתי המשותף.\nקוד מורים: ${code}\n${url}`
      : `🏫 ברוכים הבאים ליומן הכיתה של "${cls.name}"!\nתלמידים והורים — לחצו להצטרפות ללוח המבחנים, שיעורי הבית ואתגרי הלמידה:\nקוד כיתה: ${code}\n${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(buildClassJoinUrl(code));
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // ignore
    }
  };

  const modalNode = (
    <div
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2147483642,
        background: 'rgba(15, 23, 42, 0.74)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Heebo", sans-serif',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '540px',
          height: '92dvh',
          borderRadius: '26px 26px 0 0',
          background: '#f8fafc',
          color: '#0f172a',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 -16px 48px rgba(15,23,42,0.35)',
        }}
      >
        {/* Top Header */}
        <div
          style={{
            padding: '0.9rem 1rem',
            background: 'linear-gradient(135deg, #1e1b4b, #312e81)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '1.05rem', fontWeight: 900 }}>🏫 מרכז הכיתות והמורים</div>
            <div style={{ fontSize: '0.72rem', color: '#c7d2fe', fontWeight: 700 }}>
              לוח מבחנים ושיעורי בית משותף • ריבוי מורים • טורניר כיתתי הוגן
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'rgba(255,255,255,0.12)',
              color: '#ffffff',
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* Navigation Strip — Clean 3-column grid so tabs NEVER clip on narrow mobile screens */}
        <div
          style={{
            padding: '0.5rem 0.7rem',
            background: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '0.35rem',
          }}
        >
          <button
            type="button"
            onClick={() => setViewMode('list')}
            style={{
              border: 'none',
              borderRadius: '10px',
              padding: '0.42rem 0.25rem',
              fontSize: '0.73rem',
              fontWeight: 900,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              background: viewMode === 'list' ? '#4f46e5' : '#f1f5f9',
              color: viewMode === 'list' ? '#ffffff' : '#334155',
            }}
          >
            🏫 הכיתות ({myClasses.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('create')}
            style={{
              border: 'none',
              borderRadius: '10px',
              padding: '0.42rem 0.25rem',
              fontSize: '0.73rem',
              fontWeight: 900,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              background: viewMode === 'create' ? '#10b981' : '#ecfdf5',
              color: viewMode === 'create' ? '#ffffff' : '#047857',
            }}
          >
            ➕ פתח כיתה
          </button>
          <button
            type="button"
            onClick={() => setViewMode('join')}
            style={{
              border: 'none',
              borderRadius: '10px',
              padding: '0.42rem 0.25rem',
              fontSize: '0.73rem',
              fontWeight: 900,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              background: viewMode === 'join' ? '#2563eb' : '#eff6ff',
              color: viewMode === 'join' ? '#ffffff' : '#1d4ed8',
            }}
          >
            🔑 הצטרף בקוד
          </button>
        </div>

        {statusMsg && (
          <div
            style={{
              margin: '0.55rem 0.85rem 0',
              padding: '0.5rem 0.75rem',
              borderRadius: '12px',
              fontSize: '0.78rem',
              fontWeight: 800,
              background: statusMsg.ok ? '#ecfdf5' : '#fef2f2',
              border: statusMsg.ok ? '1px solid #6ee7b7' : '1px solid #fca5a5',
              color: statusMsg.ok ? '#047857' : '#b91c1c',
            }}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Main Scrollable Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0.8rem 0.85rem 1.2rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          {/* CREATE CLASS VIEW */}
          {viewMode === 'create' && (
            <div style={{ background: '#ffffff', borderRadius: '18px', padding: '1rem', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ fontSize: '0.95rem', fontWeight: 900 }}>🏫 פתיחת כיתה חדשה ב־15 שניות</div>

              <div>
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#475569', marginBottom: '0.3rem' }}>
                  1. בחר שכבה מדויקת (לטורניר השכבתי):
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '0.35rem' }}>
                  {EXACT_GRADE_LEVELS.map((item) => (
                    <button
                      key={item.level}
                      type="button"
                      onClick={() => {
                        setGradeLevel(item.level);
                        setGradeBand(item.band);
                      }}
                      style={{
                        padding: '0.48rem 0.2rem',
                        borderRadius: '10px',
                        border: gradeLevel === item.level ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                        background: gradeLevel === item.level ? '#eef2ff' : '#ffffff',
                        color: gradeLevel === item.level ? '#312e81' : '#334155',
                        fontWeight: 900,
                        fontSize: '0.86rem',
                        cursor: 'pointer',
                      }}
                    >
                      {item.level}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#475569', marginBottom: '0.3rem' }}>
                  2. מספר או שם הכיתה (למשל: 1, 2, תפוז, אננס, אלון):
                </div>
                <input
                  type="text"
                  placeholder="1 / 2 / תפוז / אננס..."
                  value={classSection}
                  onChange={(e) => setClassSection(e.target.value)}
                  style={{ width: '100%', padding: '0.68rem', borderRadius: '12px', border: '1.5px solid #cbd5e1', fontSize: '0.9rem', fontWeight: 700 }}
                />
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#4f46e5', marginTop: '4px' }}>
                  תצוגה: {composedClassName}
                </div>
              </div>

              {/* Step 3A: Official Israel City Picker (1,331 official localities from data.gov.il — ZERO overflow!) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#475569' }}>
                  3. בחר עיר / יישוב (מרשימת היישובים הרשמית):
                </div>
                <input
                  type="text"
                  placeholder="הקלד עיר או יישוב (למשל: חדרה, חיפה, תל אביב)..."
                  value={cityQuery || cityName}
                  onFocus={() => setShowCityDropdown(true)}
                  onChange={(e) => {
                    setCityQuery(e.target.value);
                    setCityName('');
                    setSchoolName('');
                    setShowCityDropdown(true);
                  }}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '0.62rem 0.75rem',
                    borderRadius: '12px',
                    border: cityName ? '1.5px solid #16a34a' : '1.5px solid #cbd5e1',
                    fontSize: '0.86rem',
                    fontWeight: 700,
                  }}
                />
                {showCityDropdown && (
                  <div
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #cbd5e1',
                      borderRadius: '12px',
                      padding: '0.3rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.2rem',
                      maxHeight: '165px',
                      overflowY: 'auto',
                    }}
                  >
                    {loadingCities ? (
                      <div style={{ padding: '0.6rem', textAlign: 'center', fontSize: '0.76rem', color: '#64748b' }}>
                        טוען רשימת יישובים רשמית...
                      </div>
                    ) : officialCities.length === 0 ? (
                      <div style={{ padding: '0.6rem', textAlign: 'center', fontSize: '0.76rem', color: '#94a3b8' }}>
                        לא נמצא יישוב תואם
                      </div>
                    ) : (
                      officialCities.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            setCityName(c);
                            setCityQuery(c);
                            setSchoolName('');
                            setShowCityDropdown(false);
                            setShowSchoolSuggestions(true);
                          }}
                          style={{
                            textAlign: 'right',
                            border: 'none',
                            background: '#ffffff',
                            borderRadius: '8px',
                            padding: '0.45rem 0.65rem',
                            fontSize: '0.8rem',
                            fontWeight: 800,
                            color: '#0f172a',
                            cursor: 'pointer',
                          }}
                        >
                          📍 {c}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Step 3B: Official Ministry of Education School Picker for the chosen city! */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#475569' }}>
                  4. בחר בית ספר {cityName ? `ב${cityName} (מאגר משרד החינוך)` : '(בחר קודם יישוב)'}:
                </div>
                <input
                  type="text"
                  placeholder={cityName ? `חפש בית ספר ב${cityName}...` : 'בחר יישוב למעלה תחילה...'}
                  value={schoolName}
                  onFocus={() => setShowSchoolSuggestions(true)}
                  onChange={(e) => {
                    setSchoolName(e.target.value);
                    setShowSchoolSuggestions(true);
                  }}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '0.62rem 0.75rem',
                    borderRadius: '12px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '0.86rem',
                    fontWeight: 700,
                  }}
                />
                {showSchoolSuggestions && (cityName || schoolName.trim()) && (() => {
                  const q = schoolName.trim().toLowerCase();
                  const govMatches = officialSchools.filter(
                    (s) => !q || s.name.toLowerCase().includes(q) || s.stage.toLowerCase().includes(q)
                  );
                  const dirMatches = !cityName ? filteredSchools : [];
                  return (
                    <div
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: '12px',
                        padding: '0.35rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.25rem',
                        maxHeight: '190px',
                        overflowY: 'auto',
                      }}
                    >
                      {loadingSchools ? (
                        <div style={{ padding: '0.7rem', textAlign: 'center', fontSize: '0.76rem', color: '#64748b' }}>
                          טוען בתי ספר רשמיים ב{cityName} ממשרד החינוך...
                        </div>
                      ) : govMatches.length > 0 ? (
                        govMatches.slice(0, 80).map((s) => (
                          <button
                            key={`${s.semel}_${s.name}`}
                            type="button"
                            onClick={() => {
                              setSchoolName(s.name);
                              setCityName(s.city);
                              setShowSchoolSuggestions(false);
                            }}
                            style={{
                              textAlign: 'right',
                              border: 'none',
                              background: '#ffffff',
                              borderRadius: '9px',
                              padding: '0.45rem 0.6rem',
                              fontSize: '0.78rem',
                              fontWeight: 800,
                              color: '#0f172a',
                              cursor: 'pointer',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.4rem',
                            }}
                          >
                            <span style={{ minWidth: 0 }}>🏫 {s.name}</span>
                            <span style={{ color: '#64748b', fontWeight: 700, fontSize: '0.7rem', whiteSpace: 'nowrap', flexShrink: 0 }}>
                              {s.stage}
                            </span>
                          </button>
                        ))
                      ) : dirMatches.length > 0 ? (
                        dirMatches.map((s) => (
                          <button
                            key={s.schoolKey}
                            type="button"
                            onClick={() => {
                              setSchoolName(s.name);
                              setCityName(s.city);
                              setCityQuery(s.city);
                              setShowSchoolSuggestions(false);
                            }}
                            style={{
                              textAlign: 'right',
                              border: 'none',
                              background: '#ffffff',
                              borderRadius: '9px',
                              padding: '0.42rem 0.6rem',
                              fontSize: '0.78rem',
                              fontWeight: 800,
                              color: '#0f172a',
                              cursor: 'pointer',
                              display: 'flex',
                              justifyContent: 'space-between',
                            }}
                          >
                            <span>🏫 {s.name}</span>
                            <span style={{ color: '#64748b', fontWeight: 700 }}>{s.city}</span>
                          </button>
                        ))
                      ) : (
                        <div style={{ padding: '0.55rem', textAlign: 'center', fontSize: '0.75rem', color: '#64748b' }}>
                          לא נמצאו בתי ספר תואמים ב{cityName || 'רשימה'}
                        </div>
                      )}
                      {schoolName.trim() &&
                        !govMatches.some((s) => s.name.trim() === schoolName.trim()) && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (schoolsPolicy.allowUsersToAddSchools) {
                                const added = await registerSchoolInDirectory(schoolName, cityName);
                                if (added) {
                                  setSchoolsList((prev) => [added, ...prev.filter((x) => x.schoolKey !== added.schoolKey)]);
                                }
                              }
                              setShowSchoolSuggestions(false);
                            }}
                            style={{
                              textAlign: 'right',
                              border: '1px dashed #10b981',
                              background: '#ecfdf5',
                              borderRadius: '9px',
                              padding: '0.45rem 0.6rem',
                              fontSize: '0.77rem',
                              fontWeight: 900,
                              color: '#047857',
                              cursor: 'pointer',
                            }}
                          >
                            ➕ השתמש ב-&quot;{schoolName.trim()}&quot;{cityName ? ` (${cityName})` : ''}
                          </button>
                        )}
                    </div>
                  );
                })()}
              </div>
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#475569', marginBottom: '0.35rem' }}>
                  5. המקצוע שלי בכיתה:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                  {SUBJECT_LIST.map((sId) => {
                    const meta = CLASS_SUBJECT_META[sId];
                    const active = teacherSubject === sId;
                    return (
                      <button
                        key={sId}
                        type="button"
                        onClick={() => setTeacherSubject(sId)}
                        style={{
                          padding: '0.36rem 0.62rem',
                          borderRadius: '999px',
                          border: active ? `2px solid ${meta.color}` : '1px solid #cbd5e1',
                          background: active ? meta.bg : '#ffffff',
                          color: active ? meta.color : '#334155',
                          fontWeight: 800,
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                        }}
                      >
                        {meta.emoji} {meta.label}
                      </button>
                    );
                  })}
                  {savedCustomSubjects.map((customLabel) => {
                    const active = teacherSubject === 'custom' && customSubjectInput === customLabel;
                    return (
                      <button
                        key={customLabel}
                        type="button"
                        onClick={() => {
                          setTeacherSubject('custom');
                          setCustomSubjectInput(customLabel);
                        }}
                        style={{
                          padding: '0.36rem 0.62rem',
                          borderRadius: '999px',
                          border: active ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                          background: active ? '#eef2ff' : '#ffffff',
                          color: active ? '#312e81' : '#334155',
                          fontWeight: 800,
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                        }}
                      >
                        ✨ {customLabel}
                      </button>
                    );
                  })}
                </div>
                {teacherSubject === 'custom' && (
                  <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.45rem' }}>
                    <input
                      type="text"
                      value={customSubjectInput}
                      onChange={(e) => setCustomSubjectInput(e.target.value)}
                      placeholder="הקלד שם מקצוע (למשל: פיזיקה, רובוטיקה, תיאטרון)..."
                      style={{
                        flex: 1,
                        minWidth: 0,
                        boxSizing: 'border-box',
                        padding: '0.5rem 0.7rem',
                        borderRadius: '10px',
                        border: '1.5px solid #4f46e5',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                      }}
                    />
                    <button
                      type="button"
                      disabled={!customSubjectInput.trim()}
                      onClick={() => {
                        const clean = customSubjectInput.trim();
                        if (!clean) return;
                        setSavedCustomSubjects((prev) => {
                          const next = [clean, ...prev.filter((x) => x !== clean)].slice(0, 12);
                          try {
                            window.localStorage.setItem('smartshare_teacher_custom_subjects_v1', JSON.stringify(next));
                          } catch {}
                          return next;
                        });
                      }}
                      style={{
                        border: 'none',
                        borderRadius: '10px',
                        padding: '0.5rem 0.75rem',
                        background: customSubjectInput.trim() ? '#4f46e5' : '#cbd5e1',
                        color: '#ffffff',
                        fontSize: '0.78rem',
                        fontWeight: 900,
                        cursor: customSubjectInput.trim() ? 'pointer' : 'not-allowed',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      שמור
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={busy || !classSection.trim()}
                onClick={() => void handleCreateClass()}
                style={{
                  border: 'none',
                  borderRadius: '14px',
                  padding: '0.82rem',
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.94rem',
                  cursor: busy ? 'wait' : 'pointer',
                }}
              >
                {busy ? 'מקים כיתה...' : '✅ פתח כיתה וקבל קוד לוואטסאפ!'}
              </button>
            </div>
          )}

          {/* JOIN CLASS VIEW */}
          {viewMode === 'join' && (
            <div style={{ background: '#ffffff', borderRadius: '18px', padding: '1rem', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ fontSize: '0.95rem', fontWeight: 900 }}>🔑 הצטרפות לכיתה בקוד אחד</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
                {[
                  { id: 'student' as const, label: '🎒 תלמיד/ה' },
                  { id: 'parent' as const, label: '👀 הורה מפקח' },
                  { id: 'teacher' as const, label: '👩‍🏫 מורה נוסף' },
                ].map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setJoinRole(r.id)}
                    style={{
                      padding: '0.55rem 0.3rem',
                      borderRadius: '12px',
                      border: joinRole === r.id ? '2px solid #2563eb' : '1px solid #cbd5e1',
                      background: joinRole === r.id ? '#eff6ff' : '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.76rem',
                      cursor: 'pointer',
                    }}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              {joinRole === 'teacher' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                  {SUBJECT_LIST.map((sId) => {
                    const meta = CLASS_SUBJECT_META[sId];
                    const active = joinTeacherSubject === sId;
                    return (
                      <button
                        key={sId}
                        type="button"
                        onClick={() => setJoinTeacherSubject(sId)}
                        style={{
                          padding: '0.35rem 0.65rem',
                          borderRadius: '999px',
                          border: active ? `2px solid ${meta.color}` : '1px solid #cbd5e1',
                          background: active ? meta.bg : '#ffffff',
                          color: active ? meta.color : '#334155',
                          fontWeight: 800,
                          fontSize: '0.74rem',
                          cursor: 'pointer',
                        }}
                      >
                        {meta.emoji} {meta.label}
                      </button>
                    );
                  })}
                </div>
              )}
              <input
                type="text"
                dir="ltr"
                placeholder={joinRole === 'teacher' ? 'קוד מורים (למשל TCH4821)' : 'קוד כיתה (למשל CLS4821)'}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                style={{
                  padding: '0.75rem',
                  borderRadius: '13px',
                  border: '2px solid #3b82f6',
                  fontSize: '1.1rem',
                  fontWeight: 900,
                  textAlign: 'center',
                  letterSpacing: '2px',
                }}
              />
              <button
                type="button"
                disabled={busy || joinCode.trim().length < 4}
                onClick={() => void handleJoinClass()}
                style={{
                  border: 'none',
                  borderRadius: '14px',
                  padding: '0.82rem',
                  background: 'linear-gradient(135deg, #2563eb, #4f46e5)',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '0.94rem',
                  cursor: busy ? 'wait' : 'pointer',
                }}
              >
                {busy ? 'מצטרף...' : '🚀 הצטרף לכיתה עכשיו!'}
              </button>
            </div>
          )}

          {/* CLASS LIST & ACTIVE CLASS DASHBOARD */}
          {viewMode === 'list' && (
            <>
              {myClasses.length === 0 ? (
                <div style={{ background: '#ffffff', borderRadius: '18px', padding: '1.5rem 1rem', textAlign: 'center', border: '1px dashed #cbd5e1' }}>
                  <div style={{ fontSize: '2.5rem' }}>🏫</div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 900, marginTop: '0.4rem' }}>
                    עדיין אינך מחובר לכיתה
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.25rem' }}>
                    מורה? פתח כיתה ב־15 שניות. תלמיד או הורה? הזן את קוד הכיתה מהמורה!
                  </div>
                </div>
              ) : (
                <>
                  {/* Class Switcher Pills */}
                  {myClasses.length > 1 && (
                    <div style={{ display: 'flex', gap: '0.4rem', overflowX: 'auto' }}>
                      {myClasses.map((cls) => (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => setSelectedClassId(cls.id)}
                          style={{
                            border: cls.id === activeClass?.id ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                            background: cls.id === activeClass?.id ? '#eef2ff' : '#ffffff',
                            color: '#1e1b4b',
                            borderRadius: '12px',
                            padding: '0.4rem 0.75rem',
                            fontWeight: 900,
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          🏫 {cls.name}
                        </button>
                      ))}
                    </div>
                  )}

                  {activeClass && (
                    <>
                      {/* Active Class Header + Anti-Superman Fair Tournament Score */}
                      <div
                        style={{
                          background: 'linear-gradient(135deg, #1e1b4b, #312e81)',
                          color: '#ffffff',
                          borderRadius: '18px',
                          padding: '0.9rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.55rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontSize: '1.02rem', fontWeight: 900 }}>
                              🏫 {activeClass.name} {activeClass.schoolName ? `• ${activeClass.schoolName}` : ''}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: '#c7d2fe', fontWeight: 700, marginTop: '2px' }}>
                              מורים מחוברים:{' '}
                              {Object.values(activeClass.teachers || {})
                                .map((t) => `${CLASS_SUBJECT_META[t.subject]?.emoji || '👩‍🏫'} ${t.name} (${CLASS_SUBJECT_META[t.subject]?.label || ''})`)
                                .join(' • ')}
                            </div>
                          </div>
                          <div style={{ textAlign: 'center', background: 'rgba(250,204,21,0.18)', border: '1px solid #facc15', borderRadius: '12px', padding: '0.3rem 0.6rem' }}>
                            <div style={{ fontSize: '0.62rem', color: '#fde68a', fontWeight: 800 }}>ציון טורניר הוגן</div>
                            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#fde047' }}>🏆 {fairStats.fairScore}</div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', fontSize: '0.68rem', color: '#e0e7ff', fontWeight: 800 }}>
                          <span>👥 {fairStats.totalCount} תלמידים</span>
                          <span>•</span>
                          <span>🔥 השתתפות: {fairStats.participationRate}%</span>
                          <span>•</span>
                          <span>⭐ ממוצע כיתתי: {fairStats.avgCappedXp}</span>
                        </div>

                        {/* Teacher Invite Codes Bar */}
                        {isTeacherInActive && (
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', marginTop: '0.2rem' }}>
                            <button
                              type="button"
                              onClick={() => handleWhatsAppShareClass(activeClass, false)}
                              style={{
                                border: 'none',
                                borderRadius: '11px',
                                padding: '0.52rem 0.4rem',
                                background: '#22c55e',
                                color: '#ffffff',
                                fontWeight: 900,
                                fontSize: '0.74rem',
                                cursor: 'pointer',
                              }}
                            >
                              📲 שלח קוד לכיתה ({activeClass.joinCode})
                            </button>
                            <button
                              type="button"
                              onClick={() => handleWhatsAppShareClass(activeClass, true)}
                              style={{
                                border: '1px solid rgba(255,255,255,0.3)',
                                borderRadius: '11px',
                                padding: '0.52rem 0.4rem',
                                background: 'rgba(255,255,255,0.12)',
                                color: '#ffffff',
                                fontWeight: 900,
                                fontSize: '0.74rem',
                                cursor: 'pointer',
                              }}
                            >
                              👩‍🏫 צרף מורה ({activeClass.teacherInviteCode})
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopyCode(activeClass.joinCode)}
                              style={{
                                gridColumn: '1 / -1',
                                border: '1px solid rgba(255,255,255,0.2)',
                                borderRadius: '10px',
                                padding: '0.35rem',
                                background: 'rgba(255,255,255,0.08)',
                                color: '#e0e7ff',
                                fontWeight: 800,
                                fontSize: '0.7rem',
                                cursor: 'pointer',
                              }}
                            >
                              {copiedCode === activeClass.joinCode ? '✅ קישור הכיתה הועתק!' : '📋 העתק קישור הצטרפות לכיתה'}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* 3 Clean Class Sub-Tabs (Schedule | Weekly Challenge & Top-10 | Behavior & Private Parent Notes) */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.35rem', background: '#e2e8f0', padding: '4px', borderRadius: '13px' }}>
                        {[
                          { id: 'schedule' as const, label: '📅 לוח ומטלות' },
                          { id: 'challenge' as const, label: '🏆 אתגר וטופ 10' },
                          { id: 'behavior' as const, label: '⭐ משוב והורים' },
                        ].map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setClassTab(t.id)}
                            style={{
                              border: 'none',
                              borderRadius: '10px',
                              padding: '0.46rem 0.25rem',
                              fontSize: '0.74rem',
                              fontWeight: 900,
                              cursor: 'pointer',
                              background: classTab === t.id ? '#ffffff' : 'transparent',
                              color: classTab === t.id ? '#1e1b4b' : '#475569',
                              boxShadow: classTab === t.id ? '0 2px 6px rgba(15,23,42,0.08)' : 'none',
                            }}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>

                      {classTab === 'schedule' && (
                        <>
                      {/* Subject Filter Pills (Apple 3D Multi-Subject Clarity!) */}
                      <div style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto', paddingBottom: '2px' }}>
                        <button
                          type="button"
                          onClick={() => setSubjectFilter('all')}
                          style={{
                            border: 'none',
                            borderRadius: '999px',
                            padding: '0.34rem 0.7rem',
                            fontSize: '0.74rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                            background: subjectFilter === 'all' ? '#0f172a' : '#e2e8f0',
                            color: subjectFilter === 'all' ? '#ffffff' : '#334155',
                          }}
                        >
                          ⭐ כל המקצועות ({assignments.length})
                        </button>
                        {SUBJECT_LIST.map((sId) => {
                          const meta = CLASS_SUBJECT_META[sId];
                          const cnt = assignments.filter((a) => a.subject === sId).length;
                          if (cnt === 0 && subjectFilter !== sId) return null;
                          return (
                            <button
                              key={sId}
                              type="button"
                              onClick={() => setSubjectFilter(sId)}
                              style={{
                                border: subjectFilter === sId ? `2px solid ${meta.color}` : '1px solid #cbd5e1',
                                borderRadius: '999px',
                                padding: '0.32rem 0.65rem',
                                fontSize: '0.74rem',
                                fontWeight: 900,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                                background: meta.bg,
                                color: meta.color,
                              }}
                            >
                              {meta.emoji} {meta.label} ({cnt})
                            </button>
                          );
                        })}
                      </div>

                      {/* Teacher Quick-Add Assignment / Exam */}
                      {isTeacherInActive && (
                        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '0.75rem', border: '1px solid #e2e8f0' }}>
                          {!showAddAssignment ? (
                            <button
                              type="button"
                              onClick={() => setShowAddAssignment(true)}
                              style={{
                                width: '100%',
                                border: '1.5px dashed #4f46e5',
                                borderRadius: '12px',
                                padding: '0.6rem',
                                background: '#eef2ff',
                                color: '#312e81',
                                fontWeight: 900,
                                fontSize: '0.84rem',
                                cursor: 'pointer',
                              }}
                            >
                              ➕ פרסם שיעורי בית / מבחן לכל הכיתה ({CLASS_SUBJECT_META[myTeacherMeta?.subject || 'homeroom'].label})
                            </button>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.35rem' }}>
                                {[
                                  { id: 'homework' as const, label: '📝 שיעורי בית' },
                                  { id: 'exam' as const, label: '🎯 מבחן/הכתבה' },
                                  { id: 'challenge' as const, label: '🏆 אתגר שבועי' },
                                ].map((k) => (
                                  <button
                                    key={k.id}
                                    type="button"
                                    onClick={() => setNewAsgKind(k.id)}
                                    style={{
                                      padding: '0.42rem',
                                      borderRadius: '10px',
                                      border: newAsgKind === k.id ? '2px solid #4f46e5' : '1px solid #cbd5e1',
                                      background: newAsgKind === k.id ? '#eef2ff' : '#ffffff',
                                      fontWeight: 900,
                                      fontSize: '0.74rem',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {k.label}
                                  </button>
                                ))}
                              </div>
                              <input
                                type="text"
                                placeholder="כותרת (למשל: הכתבה 15 מילים / עמ׳ 42 תרגילים 1-5)"
                                value={newAsgTitle}
                                onChange={(e) => setNewAsgTitle(e.target.value)}
                                style={{ padding: '0.62rem', borderRadius: '11px', border: '1.5px solid #cbd5e1', fontSize: '0.86rem', fontWeight: 700 }}
                              />
                              <input
                                type="date"
                                value={newAsgDueDate}
                                onChange={(e) => setNewAsgDueDate(e.target.value)}
                                style={{ padding: '0.55rem', borderRadius: '11px', border: '1.5px solid #cbd5e1', fontSize: '0.84rem', fontWeight: 700 }}
                              />
                              {collidingExamOnDate && (
                                <div style={{ background: '#fff7ed', border: '1px solid #fb923c', borderRadius: '10px', padding: '0.45rem 0.65rem', fontSize: '0.74rem', fontWeight: 800, color: '#9a3412' }}>
                                  ⚠️ שים לב: יש כבר מבחן ב־{CLASS_SUBJECT_META[collidingExamOnDate.subject]?.label} ({collidingExamOnDate.title}) בתאריך {collidingExamOnDate.dueDate}!
                                </div>
                              )}
                              <div style={{ display: 'flex', gap: '0.4rem' }}>
                                <button
                                  type="button"
                                  disabled={busy || !newAsgTitle.trim()}
                                  onClick={() => void handleCreateAssignment()}
                                  style={{
                                    flex: 1,
                                    border: 'none',
                                    borderRadius: '11px',
                                    padding: '0.62rem',
                                    background: '#4f46e5',
                                    color: '#ffffff',
                                    fontWeight: 900,
                                    cursor: 'pointer',
                                  }}
                                >
                                  ✅ פרסם לכיתה
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShowAddAssignment(false)}
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '11px',
                                    padding: '0.62rem 0.85rem',
                                    background: '#f8fafc',
                                    color: '#475569',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                  }}
                                >
                                  ביטול
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Shared Class Assignments & Exam Schedule */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#334155' }}>
                          📅 לוח שיעורי בית ומבחנים של הכיתה:
                        </div>
                        {filteredAssignments.length === 0 ? (
                          <div style={{ fontSize: '0.78rem', color: '#64748b', background: '#ffffff', borderRadius: '13px', padding: '0.8rem', textAlign: 'center', border: '1px solid #e2e8f0' }}>
                            אין עדיין מטלות או מבחנים פתוחים בסינון זה.
                          </div>
                        ) : (
                          filteredAssignments.map((asg) => {
                            const meta = CLASS_SUBJECT_META[asg.subject] || CLASS_SUBJECT_META.homeroom;
                            const isDoneByMe = Boolean(
                              myStudentMember?.completedAssignmentIds?.includes(asg.id)
                            );
                            const doneCount = members.filter((m) =>
                              m.completedAssignmentIds?.includes(asg.id)
                            ).length;
                            return (
                              <div
                                key={asg.id}
                                style={{
                                  background: '#ffffff',
                                  borderRadius: '14px',
                                  padding: '0.7rem 0.8rem',
                                  borderRight: `4px solid ${meta.color}`,
                                  borderTop: '1px solid #e2e8f0',
                                  borderBottom: '1px solid #e2e8f0',
                                  borderLeft: '1px solid #e2e8f0',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '0.5rem',
                                }}
                              >
                                <div style={{ flex: 1 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                                    <span style={{ fontSize: '0.68rem', fontWeight: 900, background: meta.bg, color: meta.color, padding: '1px 7px', borderRadius: '999px' }}>
                                      {meta.emoji} {meta.label}
                                    </span>
                                    <span style={{ fontSize: '0.68rem', fontWeight: 800, color: asg.kind === 'exam' ? '#dc2626' : '#475569' }}>
                                      {asg.kind === 'exam' ? '🎯 מבחן' : asg.kind === 'challenge' ? '🏆 אתגר' : '📝 שיעורי בית'} • {asg.dueDate}
                                    </span>
                                  </div>
                                  <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#0f172a', marginTop: '3px' }}>
                                    {asg.title}
                                  </div>
                                  <div style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 700 }}>
                                    {asg.teacherName} {isTeacherInActive ? `• הוגש ע״י ${doneCount}/${members.length} תלמידים` : ''}
                                  </div>
                                </div>

                                {myStudentMember && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void toggleStudentAssignmentDone(
                                        activeClass.id,
                                        userId,
                                        asg.id,
                                        isDoneByMe,
                                        myStudentMember.completedAssignmentIds || []
                                      )
                                    }
                                    style={{
                                      border: isDoneByMe ? '1.5px solid #10b981' : '1.5px solid #cbd5e1',
                                      borderRadius: '11px',
                                      padding: '0.45rem 0.65rem',
                                      background: isDoneByMe ? '#ecfdf5' : '#f8fafc',
                                      color: isDoneByMe ? '#047857' : '#334155',
                                      fontWeight: 900,
                                      fontSize: '0.74rem',
                                      cursor: 'pointer',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {isDoneByMe ? '✅ בוצע!' : 'סמן בוצע'}
                                  </button>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                        </>
                      )}

                      {/* STAGE 3 TAB: WEEKLY CHALLENGE (90% FOCUS) + CLASS TOP-10 LEADERBOARD */}
                      {classTab === 'challenge' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                          {activeClass.activeWeeklyChallenge ? (
                            <div style={{ background: 'linear-gradient(135deg, #fef3c7, #fde68a)', border: '1.5px solid #f59e0b', borderRadius: '16px', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                              <div style={{ fontSize: '0.72rem', fontWeight: 900, color: '#92400e' }}>
                                🎯 אתגר השבוע הפעיל (90% מיקוד במשחקים!) • עד {activeClass.activeWeeklyChallenge.dueDate}
                              </div>
                              <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#0f172a' }}>
                                {CLASS_SUBJECT_META[activeClass.activeWeeklyChallenge.subject]?.emoji}{' '}
                                {activeClass.activeWeeklyChallenge.title}
                              </div>
                              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#b45309' }}>
                                🎁 פרס המורה: {activeClass.activeWeeklyChallenge.rewardLabel}
                              </div>
                            </div>
                          ) : (
                            <div style={{ background: '#ffffff', borderRadius: '14px', padding: '0.8rem', border: '1px dashed #cbd5e1', fontSize: '0.78rem', color: '#64748b', textAlign: 'center' }}>
                              טרם הוגדר אתגר שבועי לכיתה.
                            </div>
                          )}

                          {isTeacherInActive && (
                            <div style={{ background: '#ffffff', borderRadius: '15px', padding: '0.8rem', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                              <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#1e1b4b' }}>
                                🏆 הגדר/עדכן אתגר שבועי לכיתה (90% מיקוד):
                              </div>
                              <input
                                type="text"
                                placeholder="נושא האתגר (למשל: 25 מילים באנגלית ליום חמישי)"
                                value={challengeTitle}
                                onChange={(e) => setChallengeTitle(e.target.value)}
                                style={{ padding: '0.6rem', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.84rem', fontWeight: 700 }}
                              />
                              <input
                                type="text"
                                placeholder="פרס למובילים / לכיתה (למשל: שעה במגרש ל־3 המובילים!)"
                                value={challengeReward}
                                onChange={(e) => setChallengeReward(e.target.value)}
                                style={{ padding: '0.6rem', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 700 }}
                              />
                              <div style={{ display: 'flex', gap: '0.4rem' }}>
                                <input
                                  type="date"
                                  value={challengeDueDate}
                                  onChange={(e) => setChallengeDueDate(e.target.value)}
                                  style={{ flex: 1, padding: '0.5rem', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', fontWeight: 700 }}
                                />
                                <button
                                  type="button"
                                  disabled={busy || !challengeTitle.trim()}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      await setClassWeeklyChallenge(activeClass.id, {
                                        title: challengeTitle,
                                        subject: myTeacherMeta?.subject || 'english',
                                        dueDate: challengeDueDate,
                                        rewardLabel: challengeReward,
                                        teacherUid: userId,
                                        teacherName: userName,
                                      });
                                      setChallengeTitle('');
                                      setStatusMsg({ ok: true, text: '🏆 אתגר השבוע הופעל לכל הכיתה במיקוד 90%!' });
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                  style={{
                                    border: 'none',
                                    borderRadius: '10px',
                                    padding: '0.55rem 0.9rem',
                                    background: '#f59e0b',
                                    color: '#ffffff',
                                    fontWeight: 900,
                                    fontSize: '0.8rem',
                                    cursor: 'pointer',
                                  }}
                                >
                                  🚀 הפעל אתגר
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Positive Class Top-10 Leaderboard (classXp ONLY — separated from familyXp!) */}
                          <div style={{ background: '#ffffff', borderRadius: '16px', padding: '0.85rem', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                            <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>
                              🥇 מובילי הכיתה השבוע (ניקוד כיתתי בלבד):
                            </div>
                            {members.length === 0 ? (
                              <div style={{ fontSize: '0.76rem', color: '#64748b', textAlign: 'center', padding: '0.5rem' }}>
                                עדיין אין תלמידים בכיתה — שלח את הקוד {activeClass.joinCode} לוואטסאפ!
                              </div>
                            ) : (
                              members.slice(0, 10).map((m, idx) => (
                                <div
                                  key={m.uid}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    padding: '0.5rem 0.65rem',
                                    borderRadius: '12px',
                                    background: idx === 0 ? '#fef9c3' : idx < 3 ? '#f0fdf4' : '#f8fafc',
                                    border: idx === 0 ? '1px solid #facc15' : '1px solid #e2e8f0',
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                    <span style={{ fontSize: '1rem', fontWeight: 900 }}>
                                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                                    </span>
                                    <span style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>
                                      {m.displayName}
                                    </span>
                                  </div>
                                  <span style={{ fontSize: '0.82rem', fontWeight: 900, color: '#4f46e5' }}>
                                    ⭐ {m.classXp || 0}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}

                      {/* STAGE 4 TAB: TEACHER BONUSES & PRIVATE PARENT REFLECTION NOTES */}
                      {classTab === 'behavior' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                          {isTeacherInActive && (
                            <div style={{ background: '#ffffff', borderRadius: '16px', padding: '0.85rem', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                              <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>
                                👩‍🏫 מתן בונוס התנהגות / הערה פרטית להורים:
                              </div>
                              <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>
                                בונוסים מקדמים בליגה הכיתתית. הערות משמעת נשלחות בפרטיות מוחלטת להורה ולילד בלבד!
                              </div>
                              {members.map((m) => (
                                <div
                                  key={m.uid}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '0.4rem',
                                    padding: '0.5rem 0.65rem',
                                    borderRadius: '12px',
                                    background: '#f8fafc',
                                    border: '1px solid #e2e8f0',
                                  }}
                                >
                                  <span style={{ fontSize: '0.84rem', fontWeight: 900 }}>{m.displayName}</span>
                                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={async () => {
                                        setBusy(true);
                                        try {
                                          await sendClassBehaviorFeedback(activeClass.id, m, {
                                            kind: 'bonus',
                                            xpDelta: 20,
                                            reason: '🌟 התנהגות מצוינת ואחריות בכיתה!',
                                            teacherUid: userId,
                                            teacherName: userName,
                                          });
                                          setStatusMsg({ ok: true, text: `🌟 נשלח בונוס +20 ⭐ ל־${m.displayName}!` });
                                        } finally {
                                          setBusy(false);
                                        }
                                      }}
                                      style={{
                                        border: 'none',
                                        borderRadius: '9px',
                                        padding: '0.38rem 0.6rem',
                                        background: '#10b981',
                                        color: '#ffffff',
                                        fontWeight: 900,
                                        fontSize: '0.72rem',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      🌟 +20 ⭐
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setNoteTargetMember(m);
                                        setPrivateNoteText('');
                                      }}
                                      style={{
                                        border: '1px solid #f59e0b',
                                        borderRadius: '9px',
                                        padding: '0.38rem 0.6rem',
                                        background: '#fffbeb',
                                        color: '#b45309',
                                        fontWeight: 900,
                                        fontSize: '0.72rem',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      📩 הערה להורה
                                    </button>
                                  </div>
                                </div>
                              ))}

                              {noteTargetMember && (
                                <div style={{ background: '#fffbeb', border: '1.5px solid #f59e0b', borderRadius: '13px', padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                                  <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#92400e' }}>
                                    📩 הערה פרטית להורי {noteTargetMember.displayName} (התלמיד יראה שזה נשלח להורים):
                                  </div>
                                  <input
                                    type="text"
                                    placeholder="למשל: לא הכין שיעורי בית היום / הפרעה בשיעור"
                                    value={privateNoteText}
                                    onChange={(e) => setPrivateNoteText(e.target.value)}
                                    style={{ padding: '0.55rem', borderRadius: '10px', border: '1px solid #fbbf24', fontSize: '0.82rem', fontWeight: 700 }}
                                  />
                                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                                    <button
                                      type="button"
                                      disabled={busy || !privateNoteText.trim()}
                                      onClick={async () => {
                                        setBusy(true);
                                        try {
                                          await sendClassBehaviorFeedback(activeClass.id, noteTargetMember, {
                                            kind: 'private_note',
                                            xpDelta: 0,
                                            reason: privateNoteText,
                                            teacherUid: userId,
                                            teacherName: userName,
                                          });
                                          setStatusMsg({ ok: true, text: `📩 הערה פרטית נשלחה להורי ${noteTargetMember.displayName}.` });
                                          setNoteTargetMember(null);
                                          setPrivateNoteText('');
                                        } finally {
                                          setBusy(false);
                                        }
                                      }}
                                      style={{ flex: 1, border: 'none', borderRadius: '9px', padding: '0.5rem', background: '#d97706', color: '#ffffff', fontWeight: 900, fontSize: '0.78rem', cursor: 'pointer' }}
                                    >
                                      שלח בפרטיות להורים
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setNoteTargetMember(null)}
                                      style={{ border: '1px solid #cbd5e1', borderRadius: '9px', padding: '0.5rem 0.75rem', background: '#ffffff', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
                                    >
                                      ביטול
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Private Feedback History Feed */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#334155' }}>
                              📋 היסטוריית בונוסים והודעות להורים:
                            </div>
                            {behaviorLogs.length === 0 ? (
                              <div style={{ fontSize: '0.76rem', color: '#64748b', background: '#ffffff', borderRadius: '13px', padding: '0.75rem', textAlign: 'center', border: '1px solid #e2e8f0' }}>
                                אין עדיין הודעות משוב.
                              </div>
                            ) : (
                              behaviorLogs.map((log) => (
                                <div
                                  key={log.id}
                                  style={{
                                    background: log.kind === 'bonus' ? '#f0fdf4' : '#fffbeb',
                                    border: log.kind === 'bonus' ? '1px solid #86efac' : '1px solid #fcd34d',
                                    borderRadius: '12px',
                                    padding: '0.6rem 0.75rem',
                                  }}
                                >
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', fontWeight: 900, color: log.kind === 'bonus' ? '#047857' : '#92400e' }}>
                                    <span>
                                      {log.kind === 'bonus' ? `🌟 בונוס +${log.xpDelta} ⭐` : '📩 הערה פרטית (נשלחה להורים)'} • {log.studentName}
                                    </span>
                                    <span>{log.teacherName}</span>
                                  </div>
                                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>
                                    {log.reason}
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalNode, document.body);
};
