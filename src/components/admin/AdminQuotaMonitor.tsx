'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  DailyCloudTelemetry,
  MonthlyCloudTelemetry,
  subscribeDailyCloudTelemetry,
  subscribeMonthlyCloudTelemetry,
} from '@/services/cloudQuotaTelemetry';

interface AdminQuotaMonitorProps {
  spaces: any[];
  allUsers?: any[];
}

const FIVE_GB_BYTES = 5 * 1024 * 1024 * 1024;
const ONE_GB_BYTES = 1 * 1024 * 1024 * 1024;
const MONTHLY_FUNCTIONS_FREE_GB_SEC = 400_000;
const MONTHLY_OCR_FREE_TIER = 1_000; // Google Vision free tier: 1,000 units/month

function formatBytesHuman(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function getGaugeColors(pct: number): {
  bar: string;
  bg: string;
  text: string;
  badge: string;
  statusLabel: string;
} {
  if (pct >= 90) {
    return {
      bar: 'linear-gradient(90deg, #ef4444, #dc2626)',
      bg: '#fee2e2',
      text: '#991b1b',
      badge: '#fef2f2',
      statusLabel: '🔴 קרוב/עבר את גבול החינם',
    };
  }
  if (pct >= 70) {
    return {
      bar: 'linear-gradient(90deg, #f59e0b, #ea580c)',
      bg: '#fef3c7',
      text: '#92400e',
      badge: '#fffbeb',
      statusLabel: '🟠 מתקרב לגבול החינם',
    };
  }
  return {
    bar: 'linear-gradient(90deg, #10b981, #059669)',
    bg: '#dcfce7',
    text: '#065f46',
    badge: '#ecfdf5',
    statusLabel: '🟢 בטוח בתוך החינם',
  };
}

interface QuotaGaugeBarProps {
  icon: string;
  title: string;
  usedLabel: string;
  freeLimitLabel: string;
  percent: number;
  resetCycleLabel: string;
  subDetail?: string;
}

const QuotaGaugeBar: React.FC<QuotaGaugeBarProps> = ({
  icon,
  title,
  usedLabel,
  freeLimitLabel,
  percent,
  resetCycleLabel,
  subDetail,
}) => {
  const clamped = Math.min(100, Math.max(0, percent));
  const colors = getGaugeColors(percent);

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '14px',
        padding: '0.85rem 0.95rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.45rem',
      }}
    >
      {/* Top row: Title + Status pill */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <span style={{ fontSize: '1.05rem' }}>{icon}</span>
          <span style={{ fontSize: '0.86rem', fontWeight: 800, color: '#0f172a' }}>{title}</span>
        </div>
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: 800,
            color: colors.text,
            background: colors.badge,
            border: `1px solid ${colors.bg}`,
            padding: '2px 8px',
            borderRadius: '999px',
          }}
        >
          {colors.statusLabel} ({percent.toFixed(1)}%)
        </span>
      </div>

      {/* Horizontal Progress Bar (full width = 100% of Free Tier) */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '16px',
          borderRadius: '999px',
          background: '#f1f5f9',
          border: '1px solid #cbd5e1',
          overflow: 'hidden',
        }}
      >
        {/* 70% warning marker line */}
        <div
          title="70% מגבול החינם"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            right: '70%',
            width: '1.5px',
            background: 'rgba(245, 158, 11, 0.55)',
            zIndex: 2,
          }}
        />
        {/* 90% danger marker line */}
        <div
          title="90% מגבול החינם"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            right: '90%',
            width: '1.5px',
            background: 'rgba(239, 68, 68, 0.65)',
            zIndex: 2,
          }}
        />
        <div
          style={{
            height: '100%',
            width: `${Math.max(clamped, clamped > 0 ? 2 : 0)}%`,
            background: colors.bar,
            borderRadius: '999px',
            transition: 'width 0.35s ease',
          }}
        />
      </div>

      {/* Bottom scale labels: Used on right, Free Limit on left (RTL) */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.75rem',
          gap: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontWeight: 800, color: '#1e293b' }}>
          בשימוש: <span style={{ color: colors.text }}>{usedLabel}</span>
        </span>
        <span style={{ fontWeight: 700, color: '#475569' }}>
          גבול חינם: <strong>{freeLimitLabel}</strong>
        </span>
      </div>

      {/* Cycle & Sub-detail */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.7rem',
          color: '#64748b',
          gap: '0.5rem',
          flexWrap: 'wrap',
          borderTop: '1px dashed #e2e8f0',
          paddingTop: '0.35rem',
        }}
      >
        <span>{resetCycleLabel}</span>
        {subDetail && <span style={{ fontWeight: 700, color: '#334155' }}>{subDetail}</span>}
      </div>
    </div>
  );
};

export const AdminQuotaMonitor: React.FC<AdminQuotaMonitorProps> = ({ spaces, allUsers = [] }) => {
  const [monthly, setMonthly] = useState<MonthlyCloudTelemetry | null>(null);
  const [daily, setDaily] = useState<DailyCloudTelemetry | null>(null);

  useEffect(() => {
    const u1 = subscribeMonthlyCloudTelemetry(setMonthly);
    const u2 = subscribeDailyCloudTelemetry(setDaily);
    return () => {
      u1();
      u2();
    };
  }, []);

  // 1. Live Cumulative Storage Calculation across all active spaces (docs, fileshare, videos, invoices)
  const storageStats = useMemo(() => {
    let totalBytes = 0;
    let videoCount = 0;
    let totalFiles = 0;

    const activeSpaces = (spaces || []).filter(
      (s: any) => !s.deletedAt && !s.isDeleted && s.status !== 'permanently_deleted'
    );

    activeSpaces.forEach((s: any) => {
      (s.documents || []).forEach((d: any) => {
        if (d.deletedAt) return;
        totalFiles++;
        if (d.type === 'video') videoCount++;
        const pagesLen = Array.isArray(d.pages) && d.pages.length > 0 ? d.pages.length : 1;
        totalBytes += Number(d.fileSize) || pagesLen * 250 * 1024;
      });
      (s.fileShareItems || []).forEach((item: any) => {
        if (item.deletedAt || item.type === 'folder') return;
        totalFiles++;
        if (item.fileType === 'video') videoCount++;
        totalBytes += Number(item.size) || 250 * 1024;
      });
      (s.mediaItems || []).forEach((m: any) => {
        if (!m.url) return;
        totalFiles++;
        if (m.type === 'video') videoCount++;
        totalBytes += m.type === 'video' ? 8 * 1024 * 1024 : 300 * 1024;
      });
      (s.invoices || []).forEach((inv: any) => {
        if (inv.receiptUrl || inv.imageUrl) {
          totalFiles++;
          totalBytes += 200 * 1024;
        }
      });
    });

    return { totalBytes, videoCount, totalFiles };
  }, [spaces]);

  // 2. Total OCR scans across users this month (fallback to cumulative user ocrCount)
  const totalOcrCount = useMemo(() => {
    const fromUsers = (allUsers || []).reduce(
      (acc: number, u: any) => acc + (Number(u?.ocrCount) || 0),
      0
    );
    return Math.max(fromUsers, monthly?.ocrScansCount || 0);
  }, [allUsers, monthly?.ocrScansCount]);

  // Dynamic reset countdowns
  const { daysLeftInMonth, hoursLeftToday } = useMemo(() => {
    const now = new Date();
    const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysLeft = Math.max(1, lastDayOfMonth - now.getDate() + 1);
    const hoursLeft = Math.max(1, 24 - now.getHours());
    return { daysLeftInMonth: daysLeft, hoursLeftToday: hoursLeft };
  }, []);

  const storagePct = (storageStats.totalBytes / FIVE_GB_BYTES) * 100;
  const functionsGbSec = monthly?.videoGbSecondsUsed || 0;
  const functionsPct = (functionsGbSec / MONTHLY_FUNCTIONS_FREE_GB_SEC) * 100;
  const dailyEgressBytes = daily?.egressBytesEstimated || 0;
  const dailyEgressPct = (dailyEgressBytes / ONE_GB_BYTES) * 100;
  const ocrPct = (totalOcrCount / MONTHLY_OCR_FREE_TIER) * 100;

  return (
    <div
      dir="rtl"
      style={{
        background: 'linear-gradient(180deg, #f8fafc 0%, #eef2ff 100%)',
        border: '1.5px solid #c7d2fe',
        borderRadius: '18px',
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        boxShadow: '0 6px 20px rgba(79, 70, 229, 0.08)',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 900, color: '#1e1b4b' }}>
            📊 בקרת הוצאות וניצול מכסות חינמיות (Firebase)
          </h3>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.75rem', color: '#475569' }}>
            כל פס מייצג 100% ממכסת החינם — מתמלא בזמן אמת ומתריע ב-70% (כתום) וב-90% (אדום).
          </p>
        </div>
        <a
          href="https://console.firebase.google.com/project/myspace-da215/usage"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            padding: '0.4rem 0.72rem',
            borderRadius: '10px',
            background: '#4f46e5',
            color: '#ffffff',
            fontSize: '0.74rem',
            fontWeight: 800,
            textDecoration: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          🔗 דוח חיוב רשמי ב-Firebase ↗
        </a>
      </div>

      {/* 4 Visual Free-Tier Gauges */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        <QuotaGaugeBar
          icon="📦"
          title="אחסון קבצים וסרטונים בענן (Firebase Storage)"
          usedLabel={formatBytesHuman(storageStats.totalBytes)}
          freeLimitLabel="5 GB חינם"
          percent={storagePct}
          resetCycleLabel="📦 נפח מצטבר (מתפנה כשמוחקים קבצים)"
          subDetail={`${storageStats.totalFiles} קבצים • ${storageStats.videoCount} סרטונים`}
        />

        <QuotaGaugeBar
          icon="🎬"
          title="דחיסות וידאו בענן (Cloud Functions — FFmpeg)"
          usedLabel={`${monthly?.videoCompressionsCount || 0} סרטונים (${functionsGbSec.toLocaleString()} GB-sec)`}
          freeLimitLabel="400,000 GB-sec (~10,000 סרטונים/חודש)"
          percent={functionsPct}
          resetCycleLabel={`📅 מתאפס ב-1 לחודש הבא (בעוד ${daysLeftInMonth} ימים)`}
          subDetail={
            monthly?.videoBytesSaved
              ? `💾 נחסכו החודש: ${formatBytesHuman(monthly.videoBytesSaved)}`
              : 'חיסכון אוטומטי של ~75%-85% לכל סרטון'
          }
        />

        <QuotaGaugeBar
          icon="⬇️"
          title="תעבורת צפייה והורדות יומית (Storage Egress)"
          usedLabel={formatBytesHuman(dailyEgressBytes)}
          freeLimitLabel="1 GB ליום (~30 GB/חודש)"
          percent={dailyEgressPct}
          resetCycleLabel={`🔄 מתאפס מדי יום בחצות (בעוד ~${hoursLeftToday} שעות)`}
          subDetail={`העלאות וידאו היום: ${daily?.videoUploadsCount || 0}`}
        />

        <QuotaGaugeBar
          icon="🤖"
          title="סריקות OCR / AI (חשבוניות ומסמכים)"
          usedLabel={`${totalOcrCount.toLocaleString()} סריקות`}
          freeLimitLabel="1,000 יחידות/חודש (Vision Free Tier)"
          percent={ocrPct}
          resetCycleLabel={`📅 מתאפס ב-1 לחודש הבא (בעוד ${daysLeftInMonth} ימים)`}
          subDetail="כולל מעקב סריקות מכל המשתמשים"
        />
      </div>

      {/* Transparency Note (Rule 11) */}
      <div
        style={{
          fontSize: '0.7rem',
          color: '#64748b',
          background: 'rgba(255,255,255,0.75)',
          borderRadius: '10px',
          padding: '0.5rem 0.7rem',
          border: '1px solid #e2e8f0',
          lineHeight: 1.45,
        }}
      >
        ℹ️ <strong>שקיפות מדידה:</strong> נתוני האחסון, הדחיסות והסריקות נספרים ישירות מתוך האפליקציה בזמן אמת. תעבורת צפייה חיצונית ישירה מ-CDN של Google מדווחת במדויק בדוח הרשמי של Firebase (כפתור למעלה). מומלץ להגדיר ב-Google Cloud התראת תקציב (Budget Alert) על $2 לביטחון מלא.
      </div>
    </div>
  );
};
