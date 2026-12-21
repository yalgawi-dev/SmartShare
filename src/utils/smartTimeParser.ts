/**
 * Single Source of Truth for natural Hebrew & digital time extraction from quick-add text.
 * Supports:
 * - "שעה 1315" / "בשעה 1315" / "ב-1315" -> "13:15"
 * - "13:15" / "9:30" / "ב-14:30" / "בשעה 08:45" / "שעה 14.30" -> "13:15" / "09:30" / ...
 * - "בשעה 9 וחצי" / "שעה 14 וחצי" / "ב-8 וחצי" -> "09:30" / "14:30" / "08:30"
 * - "בשעה 9 ורבע" / "שעה 16 ורבע" -> "09:15" / "16:15"
 * - "שעה 9" / "בשעה 16" / "ב-8" -> "09:00" / "16:00" / "08:00"
 */

export interface SmartTimeParseResult {
  time: string | null; // "HH:mm"
  matchedText: string | null;
  cleanedText: string;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

const isValidTime = (h: number, m: number): boolean =>
  Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59;

const cleanResidualText = (raw: string, matched: string): string => {
  const without = raw
    .replace(matched, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s.,;:\-–]+$/g, '')
    .replace(/^[\s.,;:\-–]+/g, '')
    .trim();
  return without || raw.trim();
};

export function extractSmartTimeFromText(input: string): SmartTimeParseResult {
  const text = String(input || '');
  if (!text.trim()) {
    return { time: null, matchedText: null, cleanedText: '' };
  }

  // 1. Explicit colon format with optional Hebrew prefix: "בשעה 13:15", "שעה 9:30", "ב-14:00", "13:15"
  const colonRegex = /(?:^|[\s.,;()\-–])((?:ל?ב?שעה\s+|ב[-–\s]?|ל[-–\s]?)?(\d{1,2}):(\d{2}))(?=$|[\s.,;()\-–!?])/;
  const colonMatch = text.match(colonRegex);
  if (colonMatch) {
    const h = Number(colonMatch[2]);
    const m = Number(colonMatch[3]);
    if (isValidTime(h, m)) {
      const matchedText = colonMatch[1];
      return {
        time: `${pad2(h)}:${pad2(m)}`,
        matchedText,
        cleanedText: cleanResidualText(text, matchedText),
      };
    }
  }

  // 2. Explicit Hebrew prefix + 4-digit compact time: "שעה 1315", "בשעה 0830", "ב-1430"
  const compactPrefixedRegex = /(?:^|[\s.,;()\-–])((?:ל?ב?שעה\s+|ב[-–\s]?|ל[-–\s]?)(\d{2})(\d{2}))(?=$|[\s.,;()\-–!?])/;
  const compactPrefixedMatch = text.match(compactPrefixedRegex);
  if (compactPrefixedMatch) {
    const h = Number(compactPrefixedMatch[2]);
    const m = Number(compactPrefixedMatch[3]);
    if (isValidTime(h, m)) {
      const matchedText = compactPrefixedMatch[1];
      return {
        time: `${pad2(h)}:${pad2(m)}`,
        matchedText,
        cleanedText: cleanResidualText(text, matchedText),
      };
    }
  }

  // 3. Explicit Hebrew prefix + dot separator: "שעה 13.15", "בשעה 9.30", "ב-14.45"
  const dotPrefixedRegex = /(?:^|[\s.,;()\-–])((?:ל?ב?שעה\s+|ב[-–\s]?|ל[-–\s]?)(\d{1,2})\.(\d{2}))(?=$|[\s.,;()\-–!?])/;
  const dotPrefixedMatch = text.match(dotPrefixedRegex);
  if (dotPrefixedMatch) {
    const h = Number(dotPrefixedMatch[2]);
    const m = Number(dotPrefixedMatch[3]);
    if (isValidTime(h, m)) {
      const matchedText = dotPrefixedMatch[1];
      return {
        time: `${pad2(h)}:${pad2(m)}`,
        matchedText,
        cleanedText: cleanResidualText(text, matchedText),
      };
    }
  }

  // 4. Explicit Hebrew prefix + hour + "וחצי" / "ורבע": "בשעה 9 וחצי", "שעה 14 ורבע", "ב-8 וחצי"
  const halfQuarterRegex = /(?:^|[\s.,;()\-–])((?:ל?ב?שעה\s+|ב[-–\s]?|ל[-–\s]?)(\d{1,2})\s+(וחצי|ורבע))(?=$|[\s.,;()\-–!?])/;
  const halfQuarterMatch = text.match(halfQuarterRegex);
  if (halfQuarterMatch) {
    const h = Number(halfQuarterMatch[2]);
    const m = halfQuarterMatch[3] === 'וחצי' ? 30 : 15;
    if (isValidTime(h, m)) {
      const matchedText = halfQuarterMatch[1];
      return {
        time: `${pad2(h)}:${pad2(m)}`,
        matchedText,
        cleanedText: cleanResidualText(text, matchedText),
      };
    }
  }

  // 5. Explicit Hebrew prefix + standalone hour: "שעה 9", "בשעה 16", "ב-14"
  const hourOnlyRegex = /(?:^|[\s.,;()\-–])((?:ל?ב?שעה\s+|ב[-–])(\d{1,2}))(?=$|[\s.,;()\-–!?])/;
  const hourOnlyMatch = text.match(hourOnlyRegex);
  if (hourOnlyMatch) {
    const h = Number(hourOnlyMatch[2]);
    if (isValidTime(h, 0)) {
      const matchedText = hourOnlyMatch[1];
      return {
        time: `${pad2(h)}:00`,
        matchedText,
        cleanedText: cleanResidualText(text, matchedText),
      };
    }
  }

  return { time: null, matchedText: null, cleanedText: text.trim() };
}
