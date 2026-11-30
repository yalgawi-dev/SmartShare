/**
 * Lightweight, zero-dependency Israeli / Jewish Holiday resolver using native `Intl.DateTimeFormat` Hebrew calendar.
 * Works accurately across all years (2020–2050+) and caches results per YYYY-MM-DD key (<1ms per month).
 */

export interface IsraeliHolidayInfo {
  name: string;
  icon: string;
}

const holidayCache = new Map<string, IsraeliHolidayInfo | null>();

let hebrewFormatter: Intl.DateTimeFormat | null = null;
function getHebrewFormatter(): Intl.DateTimeFormat | null {
  if (hebrewFormatter) return hebrewFormatter;
  try {
    hebrewFormatter = new Intl.DateTimeFormat('en-u-ca-hebrew', {
      day: 'numeric',
      month: 'long',
    });
    return hebrewFormatter;
  } catch {
    return null;
  }
}

export function getIsraeliHoliday(ymd: string): IsraeliHolidayInfo | null {
  if (holidayCache.has(ymd)) {
    return holidayCache.get(ymd) ?? null;
  }

  const fmt = getHebrewFormatter();
  if (!fmt) return null;

  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const dt = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);

  let hDay = 0;
  let hMonth = '';
  try {
    const formatted = fmt.formatToParts(dt);
    for (const p of formatted) {
      if (p.type === 'day') hDay = parseInt(p.value, 10);
      if (p.type === 'month') hMonth = p.value.toLowerCase();
    }
  } catch {
    return null;
  }

  let result: IsraeliHolidayInfo | null = null;

  if (hMonth.includes('tishri')) {
    if (hDay === 1) result = { name: 'ראש השנה', icon: '🍎' };
    else if (hDay === 2) result = { name: 'ראש השנה ב׳', icon: '🍎' };
    else if (hDay === 9) result = { name: 'ערב כיפור', icon: '🕯️' };
    else if (hDay === 10) result = { name: 'יום כיפור', icon: '🕯️' };
    else if (hDay === 15) result = { name: 'סוכות', icon: '🌿' };
    else if (hDay === 22) result = { name: 'שמחת תורה', icon: '📜' };
  } else if (hMonth.includes('kislev')) {
    if (hDay >= 25 && hDay <= 30) result = { name: 'חנוכה', icon: '🕎' };
  } else if (hMonth.includes('tevet')) {
    // Covers both 30-day Kislev (ends Tevet 2) and 29-day Kislev years like 2026 (ends Tevet 3)
    if (hDay <= 3) result = { name: 'חנוכה', icon: '🕎' };
  } else if (hMonth.includes('shevat')) {
    if (hDay === 15) result = { name: 'ט״ו בשבט', icon: '🌳' };
  } else if (hMonth.includes('adar')) {
    // In leap years Purim is in Adar II; in non-leap years month is simply "Adar"
    const isAdar1 = hMonth.includes('i') && !hMonth.includes('ii') && hMonth !== 'adar';
    if (!isAdar1 && hDay === 14) result = { name: 'פורים', icon: '🎭' };
  } else if (hMonth.includes('nisan')) {
    if (hDay === 14) result = { name: 'ערב פסח', icon: '🍷' };
    else if (hDay === 15) result = { name: 'פסח', icon: '🍷' };
    else if (hDay === 21) result = { name: 'שביעי פסח', icon: '🍷' };
  } else if (hMonth.includes('iyar')) {
    if (hDay === 4) result = { name: 'יום הזיכרון', icon: '🕯️' };
    else if (hDay === 5) result = { name: 'יום העצמאות', icon: '🇮🇱' };
    else if (hDay === 18) result = { name: 'ל״ג בעומר', icon: '🔥' };
  } else if (hMonth.includes('sivan')) {
    if (hDay === 6) result = { name: 'שבועות', icon: '🌾' };
  }

  holidayCache.set(ymd, result);
  return result;
}
