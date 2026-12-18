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

/**
 * Standalone Admin Calendar Usage & Engagement Analytics Panel (Rule 6, 13, 16, 22).
 * Shows who opened the calendar, how often, peak hours (00-23), PWA vs Browser, and CSV export.
 */
export const CalendarAnalyticsPanel: React.FC = () => {
  const [daysBack, setDaysBack] = useState<7 | 30>(7);
  const [logs, setLogs] = useState<CalendarVisitLog[]>([]);
  const [loading, setLoading] = useState(true);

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

  const stats = useMemo(() => {
    const todayCount = logs.filter((l) => l.dateYmd === todayYmd).length;
    const uniqueUsers = new Set(logs.map((l) => l.userId)).size;
    const pwaCount = logs.filter((l) => l.isPwa).length;
    const pwaPct = logs.length > 0 ? Math.round((pwaCount / logs.length) * 100) : 0;

    // 24-hour distribution (0..23)
    const hourCounts = Array.from({ length: 24 }, () => 0);
    logs.forEach((l) => {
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
        count: logs.filter((l) => l.dateYmd === ymd).length,
        isToday: ymd === todayYmd,
      });
    }
    const maxDayCount = Math.max(1, ...dailyBuckets.map((b) => b.count));

    // Per-user breakdown
    const byUserMap = new Map<
      string,
      {
        userId: string;
        userName: string;
        isKid: boolean;
        totalVisits: number;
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
        activeDays: new Set<string>(),
        hourHist: {},
        lastTimestamp: l.timestamp,
        lastDevice: l.deviceType,
        pwaVisits: 0,
      };
      cur.totalVisits += 1;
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

    const userRows = Array.from(byUserMap.values())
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
          peakHourLabel: `${String(topH).padStart(2, '0')}:00`,
          pwaRatio: Math.round((u.pwaVisits / Math.max(1, u.totalVisits)) * 100),
        };
      })
      .sort((a, b) => b.totalVisits - a.totalVisits);

    return {
      todayCount,
      uniqueUsers,
      pwaPct,
      hourCounts,
      maxHourCount,
      peakHour,
      dailyBuckets,
      maxDayCount,
      userRows,
    };
  }, [logs, todayYmd]);

  const handleExportCsv = () => {
    const header = ['שם משתמש', 'תפקיד', 'סה״כ כניסות', 'ימים פעילים', 'שעת שיא', '% אייקון PWA', 'מכשיר', 'כניסה אחרונה'];
    const rows = stats.userRows.map((u) => [
      u.userName,
      u.isKid ? 'ילד/נוער' : 'משתמש',
      String(u.totalVisits),
      String(u.activeDaysCount),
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
    a.download = `calendar_usage_${daysBack}d_${todayYmd}.csv`;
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
          </h3>
          <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600 }}>
            מעקב אמיתי (כל 15 דק׳): מי נכנס, באיזו שעה, ובאיזו תדירות (אייקון PWA מול דפדפן)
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
          {stats.userRows.length > 0 && (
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

      {/* 4 KPI Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '0.55rem' }}>
        {[
          { label: 'כניסות היום', value: stats.todayCount, color: '#2563eb', bg: '#eff6ff' },
          { label: `כניסות (${daysBack} ימים)`, value: logs.length, color: '#7c3aed', bg: '#f5f3ff' },
          { label: 'משתמשים פעילים', value: stats.uniqueUsers, color: '#059669', bg: '#ecfdf5' },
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
            <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#475569' }}>{kpi.label}</span>
            <span style={{ fontSize: '1.25rem', fontWeight: 900, color: kpi.color }}>{kpi.value}</span>
          </div>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '1rem', fontSize: '0.82rem', color: '#64748b', fontWeight: 700 }}>
          ⏳ טוען נתוני כניסות...
        </div>
      ) : logs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '1rem', background: '#f8fafc', borderRadius: '12px', fontSize: '0.8rem', color: '#64748b', fontWeight: 700 }}>
          המעקב הופעל עכשיו! ברגע שמשתמשים ייכנסו ליומן (כולל אתה ואיתי), תראה כאן את כל הגרפים, השעות והתדירות בזמן אמת.
        </div>
      ) : (
        <>
          {/* 2 Charts Grid: Daily Trend + Peak Hours (00-23) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
            {/* Daily 7-Day Bar Chart */}
            <div style={{ background: '#f8fafc', borderRadius: '14px', padding: '0.75rem', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a', marginBottom: '0.5rem' }}>
                📈 כניסות ב-7 הימים האחרונים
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
                <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#0f172a' }}>⏰ שעות פעילות (00–23)</span>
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

          {/* Per-User Frequency Table */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', color: '#475569', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>משתמש</th>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>כניסות</th>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>ימים פעילים</th>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>שעת שיא</th>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>אייקון PWA</th>
                  <th style={{ padding: '0.5rem 0.6rem', fontWeight: 800 }}>כניסה אחרונה</th>
                </tr>
              </thead>
              <tbody>
                {stats.userRows.map((u) => (
                  <tr key={u.userId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.55rem 0.6rem', fontWeight: 800, color: '#0f172a' }}>
                      {u.isKid ? '🎮 ' : '👤 '}{u.userName}
                    </td>
                    <td style={{ padding: '0.55rem 0.6rem', fontWeight: 900, color: '#2563eb' }}>{u.totalVisits}</td>
                    <td style={{ padding: '0.55rem 0.6rem', fontWeight: 700, color: '#334155' }}>{u.activeDaysCount}</td>
                    <td style={{ padding: '0.55rem 0.6rem', fontWeight: 800, color: '#ea580c' }}>{u.peakHourLabel}</td>
                    <td style={{ padding: '0.55rem 0.6rem', fontWeight: 700, color: u.pwaRatio >= 50 ? '#059669' : '#64748b' }}>
                      {u.pwaRatio}% ({u.lastDevice})
                    </td>
                    <td style={{ padding: '0.55rem 0.6rem', fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap' }}>
                      {formatDateTimeHe(u.lastTimestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
