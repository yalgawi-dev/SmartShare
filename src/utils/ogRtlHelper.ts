/**
 * Visual BiDi helper for Satori (`next/og` ImageResponse).
 *
 * Satori renders text runs left-to-right without HarfBuzz BiDi reordering,
 * which causes raw Hebrew strings to appear mirrored. This helper converts
 * logical Hebrew (including mixed numbers like "גולדה 20 חדרה" and English
 * brand names like "MySpace") into exact visual order for crisp RTL output.
 */

const HEBREW_RE = /[\u0590-\u05FF]/;
const LTR_TOKEN_RE = /^[A-Za-z0-9@._/:+#%-]+$/;

const MIRROR_CHAR_MAP: Record<string, string> = {
  '(': ')',
  ')': '(',
  '[': ']',
  ']': '[',
  '{': '}',
  '}': '{',
  '<': '>',
  '>': '<',
};

function reverseHebrewRun(str: string): string {
  return Array.from(str)
    .reverse()
    .map((ch) => MIRROR_CHAR_MAP[ch] ?? ch)
    .join('');
}

/**
 * Converts a single logical RTL line into visual LTR order for Satori.
 * Pure English/numeric strings without Hebrew are returned untouched.
 */
export function toSatoriRtlLine(input: string): string {
  const text = (input || '').trim();
  if (!text || !HEBREW_RE.test(text)) return text;

  // Tokenize preserving whitespace and separating Hebrew words from LTR tokens
  const tokens = text.match(/[\u0590-\u05FF"'׳״]+|[A-Za-z0-9]+(?:[._:/+-][A-Za-z0-9]+)*|\s+|[^\s\u0590-\u05FFA-Za-z0-9]+/g);
  if (!tokens) return text;

  const visualTokens = tokens
    .slice()
    .reverse()
    .map((tok) => {
      if (HEBREW_RE.test(tok)) {
        return reverseHebrewRun(tok);
      }
      if (LTR_TOKEN_RE.test(tok)) {
        return tok;
      }
      if (/^\s+$/.test(tok)) {
        return ' ';
      }
      return Array.from(tok)
        .reverse()
        .map((ch) => MIRROR_CHAR_MAP[ch] ?? ch)
        .join('');
    });

  return visualTokens.join('');
}

/**
 * Word-wraps a logical Hebrew string into up to `maxLines` lines
 * BEFORE applying Satori visual reordering per line, so multi-line titles
 * read top-to-bottom and right-to-left cleanly.
 */
export function wrapSatoriRtlLines(
  input: string,
  maxCharsPerLine = 26,
  maxLines = 2
): string[] {
  const clean = (input || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const words = clean.split(' ');
  const logicalLines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine || !current) {
      current = candidate;
    } else {
      logicalLines.push(current);
      current = word;
      if (logicalLines.length >= maxLines - 1) {
        // Put remaining words on the last line and truncate cleanly if needed
        const idx = words.indexOf(word);
        const rest = words.slice(idx).join(' ');
        current =
          rest.length > maxCharsPerLine + 2
            ? `${rest.slice(0, maxCharsPerLine - 1).trim()}...`
            : rest;
        break;
      }
    }
  }
  if (current) logicalLines.push(current);

  return logicalLines.slice(0, maxLines).map(toSatoriRtlLine);
}
