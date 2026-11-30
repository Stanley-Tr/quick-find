import path from 'node:path';
import { QuickFindError } from './errors.js';
import type { ItemType } from './types.js';

export interface NormalizedTarget {
  target: string;
  normalizedTarget: string;
  fileName: string;
}

/**
 * Normalizes a Windows file path for deduplication while preserving the original
 * trimmed string for display and OS launching (A3).
 *
 * Rules:
 * - Trim surrounding whitespace.
 * - Convert all forward slashes `/` to Windows backslashes `\`.
 * - Preserve leading UNC prefix `\\` while collapsing redundant internal backslashes.
 * - Strip trailing backslashes except drive root (`C:\`) or UNC root (`\\server\share`).
 * - Lowercase the normalized key for Windows case-insensitive comparison.
 */
export function normalizeFilePath(rawTarget: string): NormalizedTarget {
  const target = rawTarget.trim();
  if (target.length === 0) {
    throw new QuickFindError('INVALID_INPUT', 'File path must not be empty.');
  }

  let unified = target.replaceAll('/', '\\');
  const isUnc = unified.startsWith('\\\\');

  if (isUnc) {
    const body = unified.slice(2).replace(/\\+/g, '\\');
    unified = `\\\\${body}`;
  } else {
    unified = unified.replace(/\\+/g, '\\');
  }

  // Strip trailing slashes except for Windows drive roots like `C:\`
  if (/^[a-zA-Z]:\\$/.test(unified)) {
    // Keep drive root trailing slash
  } else if (unified.length > 1) {
    unified = unified.replace(/\\+$/, '');
    if (/^[a-zA-Z]:$/.test(unified)) {
      unified = `${unified}\\`;
    }
  }

  const normalizedTarget = unified.toLowerCase();
  const fileName = path.win32.basename(unified);

  return {
    target,
    normalizedTarget,
    fileName,
  };
}

/**
 * Normalizes a URL for deduplication while strictly preserving pathname, search
 * query parameters, and hash (A3 & Rule 4).
 *
 * Rules:
 * - Trim surrounding whitespace.
 * - Parse with standard WHATWG `URL`; only protocol & host are lowercased.
 * - Preserve exact case of pathname, search, and hash.
 * - Never collapse distinct pages sharing the same domain.
 */
export function normalizeUrl(rawTarget: string): NormalizedTarget {
  const target = rawTarget.trim();
  if (target.length === 0) {
    throw new QuickFindError('INVALID_INPUT', 'URL must not be empty.');
  }

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    throw new QuickFindError('INVALID_INPUT', `Invalid URL: "${target}"`);
  }

  if (!parsed.protocol) {
    throw new QuickFindError('INVALID_INPUT', `Invalid URL protocol: "${target}"`);
  }

  // WHATWG URL automatically lowercases `protocol` and `host`, while preserving
  // exact case in `pathname`, `search`, and `hash`.
  const normalizedTarget = parsed.href;

  return {
    target,
    normalizedTarget,
    fileName: '',
  };
}

export function normalizeTarget(type: ItemType, rawTarget: string): NormalizedTarget {
  if (type === 'file') {
    return normalizeFilePath(rawTarget);
  }
  if (type === 'url') {
    return normalizeUrl(rawTarget);
  }
  throw new QuickFindError('INVALID_INPUT', `Unsupported item type: "${String(type)}"`);
}
