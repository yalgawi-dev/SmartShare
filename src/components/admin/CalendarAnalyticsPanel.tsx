'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarVisitLog, fetchCalendarVisitLogs } from '@/services/calendarAnalyticsService';

const HEBREW_SHORT_DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

function toLocalYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateTimeHe(iso: string): string {
  try {
    const d = new Date(iso);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm} • ${hh}:${mi}`;
  } catch {
    return iso;
  }
}

function formatDwellHe(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  if (sec === 0) return '—';
  if (sec < 60) return `${sec} שנ׳`;
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (mins < 60) return remSec >= 15 ? `${mins} דק׳ ו-${remSec} שנ׳` : `${mins} דק׳`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs} שע׳ ו-${remMins} דק׳` : `${hrs} שע׳`;
}

/**
 * Standalone Admin Calendar Usage & Engagement Analytics Panel (Rule 6, 13, 16, 22).
 * Supports both Global Overview and 1-tap Per-User Deep-Dive (personal charts, dwell time & visit timeline).
 */
export const CalendarAnalyticsPanel: React.FC = () => {
  const [daysBack, setDaysBack] = useState<7 | 30>(7);
  const [logs, setLogs] = useState<CalendarVisitLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const loadLogs = useCallback(async (days: 7 | 30) => {
    setLoading(true);
    try {
      const data = await fetchCalendarVisitLogs(days);
      setLogs(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs(daysBack);
  }, [daysBack, loadLogs]);

  const todayYmd = toLocalYmd(new Date());

  // Always compute full user directory from all logs so the user filter bar & table stay intact
  const userRows = useMemo(() => {
    const byUserMap = new Map<
      string,
      {
        userId: string;
        userName: string;
        isKid: boolean;
        totalVisits: number;
        totalDwellSec: number;
        activeDays: Set<string>;
        hourHist: Record<number, number>;
        lastTimestamp: string;
        lastDevice: string;
        pwaVisits: number;
      }
    >();

    logs.forEach((l) => {
      const cur = byUserMap.get(l.userId) || {
        userId: l.userId,
        userName: l.userName || 'משתמש',
        isKid: Boolean(l.isKidAccount),
        totalVisits: 0,
        totalDwellSec: 0,
        activeDays: new Set<string>(),
        hourHist: {},
        lastTimestamp: l.timestamp,
        lastDevice: l.deviceType,
        pwaVisits: 0,
      };
      cur.totalVisits += 1;
      cur.totalDwellSec += Math.max(0, Number(l.dwellSeconds || 0));
      cur.activeDays.add(l.dateYmd);
      cur.hourHist[l.hour] = (cur.hourHist[l.hour] || 0) + 1;
      if (l.isPwa) cur.pwaVisits += 1;
      if (l.isKidAccount) cur.isKid = true;
      if (l.timestamp > cur.lastTimestamp) {
        cur.lastTimestamp = l.timestamp;
        cur.lastDevice = l.deviceType;
        if (l.userName) cur.userName = l.userName;
      }
      byUserMap.set(l.userId, cur);
    });

    return Array.from(byUserMap.values())
      .map((u) => {
        let topH = 0;
        let topC = -1;
        Object.entries(u.hourHist).forEach(([h, c]) => {
          if (c > topC) {
            topC = c;
            topH = Number(h);
          }
        });
        return {
          ...u,
          activeDaysCount: u.activeDays.size,
          avgDwellSec: u.totalVisits > 0 ? Math.round(u.totalDwellSec / u.totalVisits) : 0,
          peakHourLabel: `${String(topH).padStart(2, '0')}:00`,
          pwaRatio: Math.round((u.pwaVisits / Math.max(1, u.totalVisits)) * 100),
        };
      })
      .sort((a, b) => b.totalVisits - a.totalVisits);
  }, [logs]);

  const selectedUserRow = useMemo(
    () => (selectedUserId ? userRows.find((u) => u.userId === selectedUserId) || null : null),
    [selectedUserId, userRows]
  );

  // Scoped logs (either all users or the selected single user)
  const scopedLogs = useMemo(
    () => (selectedUserId ? logs.filter((l) => l.userId === selectedUserId) : logs),
    [logs, selectedUserId]
  );

  const stats = useMemo(() => {
    const todayCount = scopedLogs.filter((l) => l.dateYmd === todayYmd).length;
    const uniqueUsers = new Set(scopedLogs.map((l) => l.userId)).size;
    const activeDays = new Set(scopedLogs.map((l) => l.dateYmd)).size;
    const totalDwellSec = scopedLogs.reduce((sum, l) => sum + Math.max(0, Number(l.dwellSeconds || 0)), 0);
    const avgDwellSec = scopedLogs.length > 0 ? Math.round(totalDwellSec / scopedLogs.length) : 0;
    const pwaCount = scopedLogs.filter((l) => l.isPwa).length;
    const pwaPct = scopedLogs.length > 0 ? Math.round((pwaCount / scopedLogs.length) * 100) : 0;

    // 24-hour distribution (0..23)
    const hourCounts = Array.from({ length: 24 }, () => 0);
    scopedLogs.forEach((l) => {
      if (typeof l.hour === 'number' && l.hour >= 0 && l.hour <= 23) {
        hourCounts[l.hour] += 1;
      }
    });
    const maxHourCount = Math.max(1, ...hourCounts);
    let peakHour = 0;
    hourCounts.forEach((c, h) => {
      if (c > hourCounts[peakHour]) peakHour = h;
    });

    // Last 7 days daily trend
    const dailyBuckets: Array<{ ymd: string; label: string; count: number; isToday: boolean }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const ymd = toLocalYmd(d);
      dailyBuckets.push({
        ymd,
        label: HEBREW_SHORT_DAYS[d.getDay()],
        count: scopedLogs.filter((l) => l.dateYmd === ymd).length,
        isToday: ymd === todayYmd,
      });
    }
    const maxDayCount = Math.max(1, ...dailyBuckets.map((b) => b.count));

    return {
      todayCount,
      uniqueUsers,
      activeDays,
      totalDwellSec,
      avgDwellSec,
      pwaPct,
      hourCounts,
      maxHourCount,
      peakHour,
      dailyBuckets,
      maxDayCount,
    };
  }, [scopedLogs, todayYmd]);

  const handleExportCsv = () => {
    const header = [
      'שם משתמש',
      'תפקיד',
      'סה״כ כניסות',
      'ימים פעילים',
      'זמן שהייה מצטבר',
      'ממוצע לביקור',
      'שעת שיא',
      '% אייקון PWA',
      'מכשיר',
      'כניסה אחרונה',
    ];
    const rowsToExport = selectedUserRow ? [selectedUserRow] : userRows;
    const rows = rowsToExport.map((u) => [
      u.userName,
      u.isKid ? 'ילד/נוער' : 'משתמש',
      String(u.totalVisits),
      String(u.activeDaysCount),
      formatDwellHe(u.totalDwellSec),
      formatDwellHe(u.avgDwellSec),
      u.peakHourLabel,
      `${u.pwaRatio}%`,
      u.lastDevice,
      formatDateTimeHe(u.lastTimestamp),
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = selectedUserRow
      ? `calendar_user_${selectedUserRow.userName}_${daysBack}d_${todayYmd}.csv`
      : `calendar_usage_${daysBack}d_${todayYmd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      dir="rtl"
      style={{
        background: '#ffffff',
        borderRadius: '20px',
        border: '1px solid #e2e8f0',
        padding: '1.1rem',
        marginBottom: '1.25rem',
        boxShadow: '0 4px 16px rgba(15, 23, 42, 0.05)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      {/* Header + Controls */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 900, color: '#0f172a' }}>
            📅 דוח כניסות ותדירות שימוש ביומן
            {selectedUserRow ? ` — ${selectedUserRow.userName}` : ''}
          </h3>
          <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600 }}>
            לחץ על כל משתמש לניתוח עומק אישי (שעות פעילות, זמן שהייה אמיתי וציר זמן כניסות)
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          {([7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDaysBack(d)}
              style={{
                border: daysBack === d ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                background: daysBack === d ? '#eff6ff' : '#ffffff',
                color: daysBack === d ? '#1d4ed8' : '#475569',
                borderRadius: '999px',
                padding: '0.28rem 0.68rem',
                fontSize: '0.74rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {d} ימים
            </button>
          ))}
          <button
            type="button"
            onClick={() => void loadLogs(daysBack)}
            style={{
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              color: '#334155',
              borderRadius: '999px',
              padding: '0.28rem 0.62rem',
              fontSize: '0.74rem',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            🔄 רענן
          </button>
          {userRows.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              style={{
                border: 'none',
                background: '#059669',
                color: '#ffffff',
                borderRadius: '999px',
                padding: '0.28rem 0.72rem',
                fontSize: '0.74rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              📥 אקסל CSV
            </button>
          )}
        </div>
      </div>

      {/* 1-Tap Per-User Filter Bar */}
      {userRows.length > 0 && (
        <div style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto', paddingBottom: '2px' }}>
          <button
            type="button"
            onClick={() => setSelectedUserId(null)}
            style={{
              border: selectedUserId === null ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
              background: selectedUserId === null ? '#2563eb' : '#f8fafc',
              color: selectedUserId === null ? '#ffffff' : '#334155',
              borderRadius: '999px',
              padding: '0.3rem 0.72rem',
              fontSize: '0.73rem',
              fontWeight: 800,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            👥 כל המשתמשים ({userRows.length})
          </button>
          {userRows.map((u) => {
            const active = selectedUserId === u.userId;
            return (
              <button
                key={u.userId}
                type="button"
                onClick={() => setSelectedUserId(active ? null : u.userId)}
                style={{
                  border: active ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                  background: active ? '#eff6ff' : '#ffffff',
                  color: active ? '#1d4ed8' : '#334155',
                  borderRadius: '999px',
                  padding: '0.3rem 0.72rem',
                  fontSize: '0.73rem',
                  fontWeight: active ? 900 : 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {u.isKid ? '🎮 ' : '👤 '}
                {u.userName} ({u.totalVisits})
              </button>
            );
          })}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))', gap: '0.55rem' }}>
        {[
          { label: 'כניסות היום', value: stats.todayCount, color: '#2563eb', bg: '#eff6ff' },
          { label: `כניסות (${daysBack} ימים)`, value: scopedLogs.length, color: '#7c3aed', bg: '#f5f3ff' },
          selectedUserRow
            ? { label: 'ימים פעילים', value: stats.activeDays, color: '#059669', bg: '#ecfdf5' }
            : { label: 'משתמשים פעילים', value: stats.uniqueUsers, color: '#059669', bg: '#ecfdf5' },
          {
            label: selectedUserRow ? `זמן שהייה (ממוצע ${formatDwellHe(stats.avgDwellSec)})` : 'זמן שהייה מצטבר',
            value: formatDwellHe(stats.totalDwellSec),
            color: '#0f766e',
            bg: '#f0fdfa',
          },
          { label: 'פתיחה מאייקון PWA', value: `${stats.pwaPct}%`, color: '#ea580c', bg: '#fff7ed' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            style={{
              background: kpi.bg,
              borderRadius: '14px',
              padding: '0.68rem 0.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.15rem',
            }}
          >
            <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#475569' }}>{kpi.label}</span>
            <span style={{ fontSize: '1.14rem', fontWeight: 900, color: kpi.color }}>{kpi.value}</span>
          </div>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '1rem', fontSize: '0.82rem', color: '#64748b', fontWeight: 700 }}>
          ⏳ טוען נתוני כניסות...
        </div>
      ) : logs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '1rem', background: '#f8fafc', borderRadius: '12px', fontSize: '0.8rem', color: '#64748b', fontWeight: 700 }}>
          המעקב פעיל! ברגע שמשתמשים ייכנסו ליומן (כולל אתה ואיתי), תראה כאן את כל הגרפים, השעות, זמן השהייה והתדירות בזמן אמת.
        </div>
      ) : (
        <>
          {/* 2 Charts Grid: Daily Trend + Peak Hours (00-23) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
            {/* Daily 7-Day Bar Chart */}
            <div style={{ background: '#f8fafc', borderRadius: '14px', padding: '0.75rem', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a', marginBottom: '0.5rem' }}>
                📈 כניסות ב-7 הימים האחרונים{selectedUserRow ? ` (${selectedUserRow.userName})` : ''}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '0.3rem', alignItems: 'end', height: '86px' }}>
                {stats.dailyBuckets.map((b) => {
                  const hPct = Math.max(b.count > 0 ? 15 : 5, Math.round((b.count / stats.maxDayCount) * 100));
                  return (
                    <div key={b.ymd} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', height: '100%', justifyContent: 'flex-end' }}>
                      {b.count > 0 && <span style={{ fontSize: '0.62rem', fontWeight: 800, color: '#2563eb' }}>{b.count}</span>}
                      <div style={{ width: '100%', maxWidth: '22px', height: `${hPct}%`, borderRadius: '5px 5px 2px 2px', background: b.isToday ? '#2563eb' : '#93c5fd' }} />
                      <span style={{ fontSize: '0.65rem', fontWeight: b.isToday ? 900 : 700, color: b.isToday ? '#2563eb' : '#64748b' }}>{b.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Hourly Peak Activity (00-23) */}
            <div style={{ background: '#f8fafc', borderRadius: '14px', padding: '0.75rem', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a' }}>
                  ⏰ שעות פעילות (00–23){selectedUserRow ? ` — ${selectedUserRow.userName}` : ''}
                </span>
                <span style={{ fontSize: '0.7rem', fontWeight: 900, color: '#ea580c', background: '#fff7ed', padding: '1px 7px', borderRadius: '999px' }}>
                  שיא: {String(stats.peakHour).padStart(2, '0')}:00
                </span>
              </div>
              <div dir="ltr" style={{ display: 'grid', gridTemplateColumns: 'repeat(24, 1fr)', gap: '2px', alignItems: 'end', height: '74px' }}>
                {stats.hourCounts.map((c, h) => {
                  const hPct = Math.max(c > 0 ? 16 : 5, Math.round((c / stats.maxHourCount) * 100));
                  return (
                    <div
                      key={h}
                      title={`${String(h).padStart(2, '0')}:00 — ${c} כניסות`}
                      style={{
                        height: `${hPct}%`,
                        borderRadius: '3px 3px 1px 1px',
                        background: c > 0 ? (h === stats.peakHour ? '#ea580c' : '#6366f1') : '#e2e8f0',
                      }}
                    />
                  );
                })}
              </div>
              <div dir="ltr" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.62rem', color: '#64748b', fontWeight: 700, marginTop: '4px' }}>
                <span>00:00</span>
                <span>06:00</span>
                <span>12:00</span>
                <span>18:00</span>
                <span>23:00</span>
              </div>
            </div>
          </div>

          {/* Per-User Visit Timeline (shown when a specific user is selected) */}
          {selectedUserRow && (
            <div style={{ background: '#f8fafc', borderRadius: '14px', padding: '0.8rem', border: '1px solid #dbeafe' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 900, color: '#1e3a8a' }}>
                  🕒 ציר זמן כניסות — {selectedUserRow.userName} ({scopedLogs.length})
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedUserId(null)}
                  style={{
                    border: 'none',
                    background: '#e2e8f0',
                    color: '#334155',
                    borderRadius: '999px',
                    padding: '2px 9px',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  חזרה לכל המשתמשים ✕
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: '220px', overflowY: 'auto' }}>
                {scopedLogs.slice(0, 40).map((log) => (
                  <div
                    key={log.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      background: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '0.45rem 0.65rem',
                      fontSize: '0.73rem',
                    }}
                  >
                    <span style={{ fontWeight: 800, color: '#0f172a' }}>{formatDateTimeHe(log.timestamp)}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 800, color: '#0f766e', background: '#f0fdfa', padding: '1px 7px', borderRadius: '999px' }}>
                        ⏱️ {formatDwellHe(Number(log.dwellSeconds || 0))}
                      </span>
                      <span style={{ fontWeight: 700, color: log.isPwa ? '#059669' : '#64748b', background: '#f1f5f9', padding: '1px 7px', borderRadius: '999px' }}>
                        {log.isPwa ? '📱 PWA' : '🌐 דפדפן'} ({log.deviceType})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Per-User Clickable Frequency Table */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', color: '#475569', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>משתמש (לחץ לניתוח)</th>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>כניסות</th>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>ימים פעילים</th>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>זמן שהייה</th>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>שעת שיא</th>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>אייקון PWA</th>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>כניסה אחרונה</th>
                </tr>
              </thead>
              <tbody>
                {userRows.map((u) => {
                  const isSel = selectedUserId === u.userId;
                  return (
                    <tr
                      key={u.userId}
                      onClick={() => setSelectedUserId(isSel ? null : u.userId)}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        background: isSel ? '#eff6ff' : 'transparent',
                        cursor: 'pointer',
                      }}
                    >
                      <td style={{ padding: '0.55rem 0.6rem', fontWeight: 800, color: isSel ? '#1d4ed8' : '#0f172a' }}>
                        {u.isKid ? '🎮 ' : '👤 '}{u.userName}
                      </td>
                      <td style={{ padding: '0.55rem 0.6rem', fontWeight: 900, color: '#2563eb' }}>{u.totalVisits}</td>
                      <td style={{ padding: '0.55rem 0.6rem', fontWeight: 700, color: '#334155' }}>{u.activeDaysCount}</td>
                      <td style={{ padding: '0.55rem 0.6rem', fontWeight: 800, color: '#0f766e', whiteSpace: 'nowrap' }}>
                        {formatDwellHe(u.totalDwellSec)}
                      </td>
                      <td style={{ padding: '0.55rem 0.6rem', fontWeight: 800, color: '#ea580c' }}>{u.peakHourLabel}</td>
                      <td style={{ padding: '0.55rem 0.6rem', fontWeight: 700, color: u.pwaRatio >= 50 ? '#059669' : '#64748b' }}>
                        {u.pwaRatio}% ({u.lastDevice})
                      </td>
                      <td style={{ padding: '0.55rem 0.6rem', fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap' }}>
                        {formatDateTimeHe(u.lastTimestamp)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
