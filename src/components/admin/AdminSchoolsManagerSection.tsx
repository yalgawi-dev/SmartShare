'use client';

import React, { useEffect, useState } from 'react';
import {
  deleteSchoolFromDirectory,
  fetchSchoolsDirectory,
  fetchSchoolsPolicy,
  registerSchoolInDirectory,
  updateSchoolEntry,
  updateSchoolsPolicy,
  type SchoolDirectoryEntry,
  type SchoolsPolicySettings,
} from '@/services/kidsClassService';

export const AdminSchoolsManagerSection: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [policy, setPolicy] = useState<SchoolsPolicySettings>({
    allowUsersToAddSchools: false,
    restrictToLicensedOnly: false,
  });
  const [schools, setSchools] = useState<SchoolDirectoryEntry[]>([]);
  const [newName, setNewName] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newPaid, setNewPaid] = useState(true);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [pol, list] = await Promise.all([
        fetchSchoolsPolicy(),
        fetchSchoolsDirectory({ includeDisabled: true }),
      ]);
      setPolicy(pol);
      setSchools(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadAll();
    }
  }, [open]);

  const showNotice = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2600);
  };

  const handleTogglePolicy = async (key: 'allowUsersToAddSchools' | 'restrictToLicensedOnly') => {
    setBusy(true);
    try {
      const nextVal = !policy[key];
      await updateSchoolsPolicy({ [key]: nextVal });
      setPolicy((prev) => ({ ...prev, [key]: nextVal }));
      showNotice(
        key === 'allowUsersToAddSchools'
          ? nextVal
            ? '🔓 משתמשים/מורים יכולים להוסיף בתי ספר לרשימה'
            : '🔒 רק אדמין יכול להוסיף בתי ספר (מניעת טעויות כתיב)'
          : nextVal
            ? '💎 מצב רישיונות: רק בתי ספר משלמים מוצגים לבחירה!'
            : '🌍 כל בתי הספר הפעילים מוצגים לבחירה'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddSchool = async () => {
    if (!newName.trim() || busy) return;
    setBusy(true);
    try {
      const added = await registerSchoolInDirectory(newName, newCity, {
        isActive: true,
        isPaidLicense: newPaid,
      });
      if (added) {
        setSchools((prev) =>
          [added, ...prev.filter((s) => s.schoolKey !== added.schoolKey)].sort((a, b) =>
            a.name.localeCompare(b.name, 'he')
          )
        );
        setNewName('');
        setNewCity('');
        showNotice(`🏫 בי״ס "${added.name}" נוסף לרשימה!`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSchoolFlag = async (
    school: SchoolDirectoryEntry,
    field: 'isActive' | 'isPaidLicense'
  ) => {
    setBusy(true);
    try {
      const nextVal = field === 'isActive' ? school.isActive === false : !school.isPaidLicense;
      await updateSchoolEntry(school.schoolKey, { [field]: nextVal });
      setSchools((prev) =>
        prev.map((s) => (s.schoolKey === school.schoolKey ? { ...s, [field]: nextVal } : s))
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSchool = async (schoolKey: string) => {
    setBusy(true);
    try {
      await deleteSchoolFromDirectory(schoolKey);
      setSchools((prev) => prev.filter((s) => s.schoolKey !== schoolKey));
      setConfirmDeleteKey(null);
      showNotice('🗑️ בית הספר הוסר מהרשימה');
    } finally {
      setBusy(false);
    }
  };

  const filtered = schools.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return s.name.toLowerCase().includes(q) || s.city.toLowerCase().includes(q);
  });

  return (
    <div
      dir="rtl"
      style={{
        background: '#ffffff',
        border: '1.5px solid #cbd5e1',
        borderRadius: '18px',
        padding: '0.95rem 1.05rem',
        marginBottom: '1rem',
        boxShadow: '0 4px 16px rgba(15,23,42,0.05)',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          width: '100%',
          border: 'none',
          background: 'transparent',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          padding: 0,
          textAlign: 'right',
        }}
      >
        <div>
          <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#0f172a' }}>
            🏫 ניהול בתי ספר, הרשאות הוספה ורישיונות (סופר־אדמין)
          </div>
          <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600, marginTop: '2px' }}>
            שליטה מלאה אילו בתי ספר קיימים במערכת, חסימת הוספה חופשית ומצב בתי ספר משלמים
          </div>
        </div>
        <span style={{ fontSize: '1.1rem', fontWeight: 900, color: '#4f46e5' }}>
          {open ? '▲' : '▼'}
        </span>
      </button>

      {open && (
        <div style={{ marginTop: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          {toast && (
            <div style={{ background: '#ecfdf5', border: '1px solid #6ee7b7', borderRadius: '11px', padding: '0.45rem 0.7rem', fontSize: '0.78rem', fontWeight: 800, color: '#047857' }}>
              {toast}
            </div>
          )}

          {/* Global Admin Policy Switches */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '0.55rem' }}>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleTogglePolicy('allowUsersToAddSchools')}
              style={{
                textAlign: 'right',
                padding: '0.68rem 0.8rem',
                borderRadius: '13px',
                border: policy.allowUsersToAddSchools ? '1.5px solid #f59e0b' : '1.5px solid #10b981',
                background: policy.allowUsersToAddSchools ? '#fffbeb' : '#ecfdf5',
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: '0.8rem', fontWeight: 900, color: '#0f172a' }}>
                {policy.allowUsersToAddSchools ? '🔓 הוספה פתוחה למורים' : '🔒 רק אדמין מוסיף בתי ספר (מומלץ)'}
              </div>
              <div style={{ fontSize: '0.69rem', color: '#475569', fontWeight: 600, marginTop: '2px' }}>
                לחץ להחלפה • מונע טעויות כתיב וכפילויות ברשימת בתי הספר
              </div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleTogglePolicy('restrictToLicensedOnly')}
              style={{
                textAlign: 'right',
                padding: '0.68rem 0.8rem',
                borderRadius: '13px',
                border: policy.restrictToLicensedOnly ? '1.5px solid #4f46e5' : '1.5px solid #cbd5e1',
                background: policy.restrictToLicensedOnly ? '#eef2ff' : '#f8fafc',
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: '0.8rem', fontWeight: 900, color: '#0f172a' }}>
                {policy.restrictToLicensedOnly ? '💎 פתוח לבתי ספר משלמים בלבד' : '🌍 פתוח לכל בתי הספר הפעילים'}
              </div>
              <div style={{ fontSize: '0.69rem', color: '#475569', fontWeight: 600, marginTop: '2px' }}>
                לחץ להחלפה • מאפשר להפעיל עבודה מסחרית רק למוסדות משלמים
              </div>
            </button>
          </div>

          {/* Admin Quick Add School Form */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 900, color: '#1e1b4b' }}>
              ➕ הוסף בית ספר מאושר חדש לרשימה:
            </div>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="שם בית הספר (למשל: הדקל)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                style={{ flex: '1 1 160px', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.84rem', fontWeight: 700 }}
              />
              <input
                type="text"
                placeholder="עיר / יישוב (למשל: תל אביב)"
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
                style={{ flex: '1 1 140px', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.84rem', fontWeight: 700 }}
              />
              <button
                type="button"
                onClick={() => setNewPaid((v) => !v)}
                style={{
                  border: newPaid ? '1.5px solid #4f46e5' : '1px solid #cbd5e1',
                  background: newPaid ? '#eef2ff' : '#ffffff',
                  color: newPaid ? '#312e81' : '#475569',
                  borderRadius: '10px',
                  padding: '0.5rem 0.75rem',
                  fontSize: '0.78rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                {newPaid ? '💎 רישיון משלם' : '🆓 פיילוט'}
              </button>
              <button
                type="button"
                disabled={busy || !newName.trim()}
                onClick={() => void handleAddSchool()}
                style={{
                  border: 'none',
                  background: '#10b981',
                  color: '#ffffff',
                  borderRadius: '10px',
                  padding: '0.55rem 1rem',
                  fontSize: '0.82rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                ➕ הוסף
              </button>
            </div>
          </div>

          {/* Schools List + Search */}
          <input
            type="text"
            placeholder={`חפש ברשימת בתי הספר (${schools.length})...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ padding: '0.52rem 0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600 }}
          />

          {loading ? (
            <div style={{ fontSize: '0.8rem', color: '#64748b', textAlign: 'center', padding: '0.75rem' }}>
              טוען בתי ספר...
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '300px', overflowY: 'auto' }}>
              {filtered.map((s) => {
                const active = s.isActive !== false;
                return (
                  <div
                    key={s.schoolKey}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      flexWrap: 'wrap',
                      padding: '0.55rem 0.7rem',
                      borderRadius: '12px',
                      background: active ? '#ffffff' : '#f1f5f9',
                      border: active ? '1px solid #e2e8f0' : '1px dashed #94a3b8',
                      opacity: active ? 1 : 0.7,
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 900, fontSize: '0.84rem', color: '#0f172a' }}>
                        🏫 בי״ס {s.name}
                      </span>
                      {s.city && (
                        <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700, marginRight: '0.4rem' }}>
                          • {s.city}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleSchoolFlag(s, 'isPaidLicense')}
                        style={{
                          border: s.isPaidLicense ? '1px solid #6366f1' : '1px solid #cbd5e1',
                          background: s.isPaidLicense ? '#eef2ff' : '#f8fafc',
                          color: s.isPaidLicense ? '#3730a3' : '#64748b',
                          borderRadius: '8px',
                          padding: '3px 8px',
                          fontSize: '0.7rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        {s.isPaidLicense ? '💎 משלם' : '🆓 פיילוט'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleSchoolFlag(s, 'isActive')}
                        style={{
                          border: active ? '1px solid #10b981' : '1px solid #ef4444',
                          background: active ? '#ecfdf5' : '#fef2f2',
                          color: active ? '#047857' : '#b91c1c',
                          borderRadius: '8px',
                          padding: '3px 8px',
                          fontSize: '0.7rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                        }}
                      >
                        {active ? '✅ פעיל' : '⛔ מושבת'}
                      </button>
                      {confirmDeleteKey === s.schoolKey ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteSchool(s.schoolKey)}
                          style={{
                            border: 'none',
                            background: '#dc2626',
                            color: '#ffffff',
                            borderRadius: '8px',
                            padding: '3px 8px',
                            fontSize: '0.7rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                          }}
                        >
                          אשר מחיקה
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(s.schoolKey)}
                          style={{
                            border: '1px solid #fecaca',
                            background: '#fff1f2',
                            color: '#be123c',
                            borderRadius: '8px',
                            padding: '3px 7px',
                            fontSize: '0.7rem',
                            fontWeight: 900,
                            cursor: 'pointer',
                          }}
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
