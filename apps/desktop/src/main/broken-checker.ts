import fs from 'node:fs';
import type { ItemRecord } from '@quick-find/core';

const DEFAULT_CONCURRENCY = 16;

/**
 * Lightweight metadata-only existence check for local file records (L4).
 * Strictly uses `fs.promises.access(..., F_OK)` and NEVER reads file contents (S3).
 */
export async function checkBrokenFileIds(
  items: readonly ItemRecord[],
  concurrency = DEFAULT_CONCURRENCY,
): Promise<string[]> {
  const fileItems = items.filter((item) => item.type === 'file');
  const brokenIds: string[] = [];

  for (let i = 0; i < fileItems.length; i += concurrency) {
    const batch = fileItems.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(async (item) => {
        try {
          await fs.promises.access(item.target, fs.constants.F_OK);
          return null;
        } catch {
          return item.id;
        }
      }),
    );

    for (const id of results) {
      if (id !== null) {
        brokenIds.push(id);
      }
    }
  }

  return brokenIds;
}
