'use client';

import React, { useMemo, useState } from 'react';
import type { StandaloneCalendarLayer } from '@/services/calendarLayerService';
import {
  GRADE_BAND_META,
  type KidsCustomStudyItem,
  type KidsGradeBand,
} from '@/utils/kidsStudyEngine';

interface ParentHubStudyMaterialBuilderProps {
  layer: StandaloneCalendarLayer;
  onSaveStudyItems: (
    layerId: string,
    nextItems: KidsCustomStudyItem[],
    nextCustomSubjects: string[]
  ) => Promise<void>;
}

const BUILTIN_SUBJECTS: Array<{ key: string; label: string; icon: string }> = [
  { key: 'math', label: 'מתמטיקה', icon: '🔢' },
  { key: 'english', label: 'אנגלית', icon: '🇬🇧' },
  { key: 'hebrew', label: 'עברית', icon: '📖' },
  { key: 'general', label: 'ידע כללי', icon: '🌍' },
  { key: 'science', label: 'מדעים', icon: '🧪' },
  { key: 'history', label: 'היסטוריה', icon: '📜' },
  { key: 'bible', label: 'תנ״ך', icon: '🕊️' },
];

const GRADE_BANDS: KidsGradeBand[] = ['g1_2', 'g3_4', 'g5_6', 'g7_9', 'g10_12'];

export const ParentHubStudyMaterialBuilder: React.FC<ParentHubStudyMaterialBuilderProps> = ({
  layer,
  onSaveStudyItems,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [selectedSubjectKey, setSelectedSubjectKey] = useState<string>('general');
  const [isAddingCustomSubject, setIsAddingCustomSubject] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [gradeScope, setGradeScope] = useState<'all' | KidsGradeBand>(layer.kidsStudyGrade || 'all');
  const [questionText, setQuestionText] = useState('');
  const [answerText, setAnswerText] = useState('');
  const [wrongText, setWrongText] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string>('');

  const items = useMemo<KidsCustomStudyItem[]>(
    () => (Array.isArray(layer.kidsCustomStudyItems) ? layer.kidsCustomStudyItems : []),
    [layer.kidsCustomStudyItems]
  );

  const customSubjects = useMemo<string[]>(
    () => (Array.isArray(layer.kidsCustomSubjects) ? layer.kidsCustomSubjects : []),
    [layer.kidsCustomSubjects]
  );

  const allSubjects = useMemo(() => {
    const base = [...BUILTIN_SUBJECTS];
    customSubjects.forEach((name) => {
      const cleaned = name.trim();
      if (!cleaned) return;
      if (!base.some((s) => s.label === cleaned || s.key === cleaned)) {
        base.push({ key: `custom_${cleaned}`, label: cleaned, icon: '📌' });
      }
    });
    return base;
  }, [customSubjects]);

  const activeSubjectObj =
    allSubjects.find((s) => s.key === selectedSubjectKey) || allSubjects[0];

  const handleAddCustomSubject = async () => {
    const cleaned = newSubjectName.trim();
    if (!cleaned) return;
    const nextSubjects = customSubjects.includes(cleaned)
      ? customSubjects
      : [...customSubjects, cleaned];
    setSaving(true);
    try {
      await onSaveStudyItems(layer.id, items, nextSubjects);
      setSelectedSubjectKey(`custom_${cleaned}`);
      setNewSubjectName('');
      setIsAddingCustomSubject(false);
      setFeedback(`✅ המקצוע "${cleaned}" נוסף לרשימה!`);
      window.setTimeout(() => setFeedback(''), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleAddStudyItem = async () => {
    const q = questionText.trim();
    const a = answerText.trim();
    if (!q || !a) return;
    const wrongList = wrongText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const newItem: KidsCustomStudyItem = {
      id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      subjectKey: activeSubjectObj.key,
      subjectLabel: activeSubjectObj.label,
      gradeScope,
      question: q,
      answer: a,
      ...(wrongList.length > 0 ? { wrongOptions: wrongList } : {}),
      addedAt: new Date().toISOString(),
    };
    setSaving(true);
    try {
      await onSaveStudyItems(layer.id, [newItem, ...items], customSubjects);
      setQuestionText('');
      setAnswerText('');
      setWrongText('');
      setFeedback(`✅ נשמר ל"${activeSubjectObj.label}" וייכנס אוטומטית למשחקים!`);
      window.setTimeout(() => setFeedback(''), 2800);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    setSaving(true);
    try {
      await onSaveStudyItems(
        layer.id,
        items.filter((it) => it.id !== id),
        customSubjects
      );
    } finally {
      setSaving(false);
    }
  };

  const groupedBySubject = useMemo(() => {
    const map = new Map<string, KidsCustomStudyItem[]>();
    items.forEach((it) => {
      const arr = map.get(it.subjectLabel) || [];
      arr.push(it);
      map.set(it.subjectLabel, arr);
    });
    return Array.from(map.entries());
  }, [items]);

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: '18px',
        boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
        overflow: 'hidden',
      }}
    >
      {/* Collapsed 1-Line Apple Accordion Header (Only opens when tapped!) */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        style={{
          width: '100%',
          border: 'none',
          background: '#ffffff',
          padding: '0.85rem 0.95rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          cursor: 'pointer',
          textAlign: 'right',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
          <span style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f172a' }}>
            ➕ הוסף חומר לימודי לפי מקצוע וגיל
          </span>
          {items.length > 0 && (
            <span
              style={{
                background: '#eef2ff',
                color: '#4338ca',
                fontSize: '0.68rem',
                fontWeight: 900,
                padding: '0.1rem 0.48rem',
                borderRadius: '999px',
              }}
            >
              {items.length} שאלות
            </span>
          )}
        </div>
        <span style={{ color: '#64748b', fontWeight: 900, fontSize: '0.88rem' }}>
          {expanded ? '⌃' : '⌄'}
        </span>
      </button>

      {expanded && (
        <div
          style={{
            padding: '0 0.95rem 0.95rem',
            borderTop: '1px solid #f1f5f9',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.7rem',
            paddingTop: '0.75rem',
          }}
        >
          {/* 1. Subject Selector + Manual Custom Subject Creator */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#475569' }}>
              1. בחר מקצוע (או הוסף מקצוע חדש ידנית):
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.32rem' }}>
              {allSubjects.map((s) => {
                const active = s.key === activeSubjectObj.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setSelectedSubjectKey(s.key)}
                    style={{
                      border: active ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                      background: active ? '#eef2ff' : '#f8fafc',
                      color: active ? '#3730a3' : '#334155',
                      borderRadius: '999px',
                      padding: '0.3rem 0.62rem',
                      fontSize: '0.73rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    {s.icon} {s.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setIsAddingCustomSubject((v) => !v)}
                style={{
                  border: '1.5px dashed #7c3aed',
                  background: '#faf5ff',
                  color: '#6d28d9',
                  borderRadius: '999px',
                  padding: '0.3rem 0.62rem',
                  fontSize: '0.73rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                ➕ מקצוע חדש
              </button>
            </div>

            {isAddingCustomSubject && (
              <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.2rem' }}>
                <input
                  type="text"
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder="שם המקצוע (למשל: גיאוגרפיה, פיזיקה...)"
                  style={{
                    flex: 1,
                    padding: '0.5rem 0.7rem',
                    borderRadius: '10px',
                    border: '1.5px solid #c4b5fd',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  disabled={saving || !newSubjectName.trim()}
                  onClick={() => void handleAddCustomSubject()}
                  style={{
                    border: 'none',
                    borderRadius: '10px',
                    padding: '0.5rem 0.85rem',
                    background: '#7c3aed',
                    color: '#ffffff',
                    fontSize: '0.76rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  הוסף
                </button>
              </div>
            )}
          </div>

          {/* 2. Age / Grade Band Scope (General for all ages OR specific grade!) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#475569' }}>
              2. התאמת גיל (חומר כללי או לשכבת גיל ספציפית):
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.32rem' }}>
              <button
                type="button"
                onClick={() => setGradeScope('all')}
                style={{
                  border: gradeScope === 'all' ? '1.5px solid #059669' : '1px solid #cbd5e1',
                  background: gradeScope === 'all' ? '#ecfdf5' : '#f8fafc',
                  color: gradeScope === 'all' ? '#047857' : '#334155',
                  borderRadius: '999px',
                  padding: '0.28rem 0.6rem',
                  fontSize: '0.72rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                🌐 כללי (לכל הגילאים)
              </button>
              {GRADE_BANDS.map((gb) => {
                const active = gradeScope === gb;
                return (
                  <button
                    key={gb}
                    type="button"
                    onClick={() => setGradeScope(gb)}
                    style={{
                      border: active ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                      background: active ? '#e0f2fe' : '#f8fafc',
                      color: active ? '#0369a1' : '#334155',
                      borderRadius: '999px',
                      padding: '0.28rem 0.6rem',
                      fontSize: '0.72rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                    }}
                  >
                    {GRADE_BAND_META[gb].short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Question & Answer Entry */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <input
              type="text"
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder={`שאלה / מושג ב${activeSubjectObj.label} (למשל: מהי בירת יפן?)`}
              style={{
                width: '100%',
                padding: '0.58rem 0.75rem',
                borderRadius: '11px',
                border: '1px solid #cbd5e1',
                fontSize: '0.8rem',
                fontWeight: 700,
                boxSizing: 'border-box',
              }}
            />
            <input
              type="text"
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              placeholder="התשובה הנכונה (למשל: טוקיו)"
              style={{
                width: '100%',
                padding: '0.58rem 0.75rem',
                borderRadius: '11px',
                border: '1.5px solid #86efac',
                background: '#f0fdf4',
                fontSize: '0.8rem',
                fontWeight: 800,
                boxSizing: 'border-box',
              }}
            />
            <input
              type="text"
              value={wrongText}
              onChange={(e) => setWrongText(e.target.value)}
              placeholder="תשובות שגויות אופציונליות מופרדות בפסיק (למשל: סיאול, בייג׳ינג, בנגקוק)"
              style={{
                width: '100%',
                padding: '0.52rem 0.75rem',
                borderRadius: '11px',
                border: '1px solid #e2e8f0',
                fontSize: '0.75rem',
                fontWeight: 600,
                boxSizing: 'border-box',
              }}
            />
            <button
              type="button"
              disabled={saving || !questionText.trim() || !answerText.trim()}
              onClick={() => void handleAddStudyItem()}
              style={{
                width: '100%',
                padding: '0.66rem',
                borderRadius: '12px',
                border: 'none',
                background:
                  !questionText.trim() || !answerText.trim()
                    ? '#cbd5e1'
                    : 'linear-gradient(135deg, #4f46e5, #2563eb)',
                color: '#ffffff',
                fontSize: '0.82rem',
                fontWeight: 900,
                cursor: !questionText.trim() || !answerText.trim() ? 'not-allowed' : 'pointer',
              }}
            >
              {saving ? '⏳ שומר...' : `💾 שמור חומר ל${activeSubjectObj.label}`}
            </button>
          </div>

          {feedback && (
            <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#059669', textAlign: 'center' }}>
              {feedback}
            </div>
          )}

          {/* 4. Saved Material Grouped by Subject */}
          {groupedBySubject.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.2rem' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 900, color: '#475569' }}>
                חומר שמור שמופיע במשחקים ({items.length}):
              </div>
              {groupedBySubject.map(([subjName, list]) => (
                <div
                  key={subjName}
                  style={{
                    background: '#f8fafc',
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    padding: '0.55rem 0.7rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                  }}
                >
                  <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#1e293b' }}>
                    📌 {subjName} ({list.length})
                  </div>
                  {list.map((it) => (
                    <div
                      key={it.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.45rem',
                        background: '#ffffff',
                        borderRadius: '9px',
                        padding: '0.42rem 0.55rem',
                        border: '1px solid #f1f5f9',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a' }}>
                          {it.question}
                        </div>
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#059669' }}>
                          ✓ {it.answer} •{' '}
                          <span style={{ color: '#64748b' }}>
                            {it.gradeScope === 'all' ? '🌐 כללי' : GRADE_BAND_META[it.gradeScope].short}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteItem(it.id)}
                        title="מחק שאלה"
                        style={{
                          border: 'none',
                          background: '#fee2e2',
                          color: '#dc2626',
                          borderRadius: '8px',
                          padding: '0.28rem 0.45rem',
                          fontSize: '0.72rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        🗑️
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
