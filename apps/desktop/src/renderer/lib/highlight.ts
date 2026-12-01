export interface HighlightSegment {
  text: string;
  highlighted: boolean;
}

export function parseSearchKeywords(query: string): string[] {
  return query
    .trim()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0 && !token.startsWith('#'));
}

/**
 * Splits text into non-overlapping segments marking case-insensitive keyword matches (S1).
 * Pure function suitable for safe React rendering without HTML injection.
 */
export function splitHighlightedSegments(
  text: string,
  keywords: readonly string[],
): HighlightSegment[] {
  if (!text || keywords.length === 0) {
    return [{ text, highlighted: false }];
  }

  const lowerText = text.toLowerCase();
  const normalizedKeywords = Array.from(
    new Set(
      keywords
        .map((k) => k.trim().toLowerCase())
        .filter((k) => k.length > 0),
    ),
  );

  if (normalizedKeywords.length === 0) {
    return [{ text, highlighted: false }];
  }

  const ranges: Array<[number, number]> = [];
  for (const kw of normalizedKeywords) {
    let startIdx = 0;
    while (startIdx < lowerText.length) {
      const matchIdx = lowerText.indexOf(kw, startIdx);
      if (matchIdx === -1) {
        break;
      }
      ranges.push([matchIdx, matchIdx + kw.length]);
      startIdx = matchIdx + kw.length;
    }
  }

  if (ranges.length === 0) {
    return [{ text, highlighted: false }];
  }

  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);

  const merged: Array<[number, number]> = [];
  for (const [start, end] of ranges) {
    const prev = merged[merged.length - 1];
    if (!prev || start > prev[1]) {
      merged.push([start, end]);
    } else if (end > prev[1]) {
      prev[1] = end;
    }
  }

  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start), highlighted: false });
    }
    segments.push({ text: text.slice(start, end), highlighted: true });
    cursor = end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), highlighted: false });
  }

  return segments;
}
