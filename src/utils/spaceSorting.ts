/**
 * Single source of truth for Space priority sorting, pinning, and usage tracking.
 * DRY Rule: Used by both the Home Page (src/app/page.tsx) and Settings (src/app/settings/page.tsx).
 */

const PINNED_SPACES_STORAGE_KEY = 'smartshare_pinned_spaces_v1';

export function getPinnedSpaceIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PINNED_SPACES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string' && id.trim().length > 0) : [];
  } catch {
    return [];
  }
}

export function savePinnedSpaceIdsLocal(ids: string[]): string[] {
  const unique = Array.from(new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0)));
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PINNED_SPACES_STORAGE_KEY, JSON.stringify(unique));
    } catch {}
  }
  return unique;
}

export function recordSpaceVisit(spaceId: string) {
  if (typeof window === 'undefined' || !spaceId) return;
  try {
    const visitsKey = `space_visits_${spaceId}`;
    const lastActiveKey = `space_last_active_${spaceId}`;
    const currentVisits = parseInt(localStorage.getItem(visitsKey) || '0', 10);
    localStorage.setItem(visitsKey, (currentVisits + 1).toString());
    localStorage.setItem(lastActiveKey, Date.now().toString());
  } catch {
    // Ignore storage quota or disabled errors
  }
}

export function getSpaceUsageMetrics(spaceId: string): { visits: number; lastActive: number } {
  if (typeof window === 'undefined' || !spaceId) return { visits: 0, lastActive: 0 };
  try {
    const visits = parseInt(localStorage.getItem(`space_visits_${spaceId}`) || '0', 10);
    const lastActive = parseInt(localStorage.getItem(`space_last_active_${spaceId}`) || '0', 10);
    return {
      visits: Number.isFinite(visits) ? visits : 0,
      lastActive: Number.isFinite(lastActive) ? lastActive : 0,
    };
  } catch {
    return { visits: 0, lastActive: 0 };
  }
}

/**
 * Safely parses ISO strings or epoch numbers into milliseconds.
 * Returns 0 (NEVER NaN!) for human strings like "עודכן עכשיו".
 */
function safeTimestamp(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (typeof val === 'string' && val.trim().length > 0) {
    const t = Date.parse(val);
    if (Number.isFinite(t) && t > 0) return t;
  }
  return 0;
}

/**
 * Computes the true latest real activity timestamp of a space from both local visits
 * AND cloud records (documents, invoices, sharing wall items) so active flagship spaces
 * NEVER drop to the bottom when localStorage resets or on a new device!
 */
function getEffectiveSpaceActivityMs(space: any): number {
  const metrics = getSpaceUsageMetrics(space.id);
  let latest = metrics.lastActive;

  const consider = (val: unknown) => {
    const ts = safeTimestamp(val);
    if (ts > latest) latest = ts;
  };

  consider(space.updatedAt);
  consider(space.createdAt);

  if (Array.isArray(space.invoices)) {
    for (const inv of space.invoices) {
      consider(inv?.createdAt);
      consider(inv?.updatedAt);
    }
  }
  if (Array.isArray(space.documents)) {
    for (const d of space.documents) {
      consider(d?.createdAt);
    }
  }
  if (Array.isArray(space.fileShareItems)) {
    for (const fs of space.fileShareItems) {
      consider(fs?.createdAt);
      consider(fs?.shareLink?.lastViewedAt);
    }
  }

  return latest;
}

/**
 * Clean, deterministic WhatsApp/Apple-style space ordering:
 * 1. Pinned spaces ALWAYS stay locked at the very top (in pin order)
 * 2. Remaining spaces sorted by true latest activity (local visit OR latest cloud expense/doc/share)
 * 3. Tie-breaker: higher visit count -> newest creation date (zero NaN bugs!)
 */
export function sortSpacesByUsagePriority<T extends { id: string; createdAt?: string; updatedAt?: string }>(
  spacesList: T[],
  pinnedSpaceIds?: string[]
): T[] {
  const pinned = Array.isArray(pinnedSpaceIds) ? pinnedSpaceIds : getPinnedSpaceIds();
  const pinnedIndexMap = new Map<string, number>();
  pinned.forEach((id, idx) => pinnedIndexMap.set(id, idx));

  return [...spacesList].sort((a, b) => {
    // 1. Pinned spaces ALWAYS stay on top
    const pinA = pinnedIndexMap.has(a.id) ? pinnedIndexMap.get(a.id)! : -1;
    const pinB = pinnedIndexMap.has(b.id) ? pinnedIndexMap.get(b.id)! : -1;
    if (pinA >= 0 && pinB < 0) return -1;
    if (pinA < 0 && pinB >= 0) return 1;
    if (pinA >= 0 && pinB >= 0) return pinA - pinB;

    // 2. True latest activity (local visit + real cloud activity inside the space)
    const activeA = getEffectiveSpaceActivityMs(a);
    const activeB = getEffectiveSpaceActivityMs(b);
    if (activeA !== activeB) {
      return activeB - activeA;
    }

    // 3. Visit count tie-breaker
    const metricsA = getSpaceUsageMetrics(a.id);
    const metricsB = getSpaceUsageMetrics(b.id);
    if (metricsA.visits !== metricsB.visits) {
      return metricsB.visits - metricsA.visits;
    }

    // 4. Safe creation date fallback (never NaN)
    return safeTimestamp(b.createdAt) - safeTimestamp(a.createdAt);
  });
}
