import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const DIR = '.cache';
const DAY = 24 * 60 * 60 * 1000;

type Entry<T> = { at: number; value: T };

export type CacheOptions = { enabled: boolean; refresh: boolean };

function fileFor(key: string) {
  return join(DIR, createHash('sha256').update(key).digest('hex') + '.json');
}

export async function withCache<T>(
  key: string,
  load: () => Promise<T>,
  opts: CacheOptions,
  ttl = DAY,
): Promise<T> {
  if (!opts.enabled) return load();
  const file = fileFor(key);

  if (!opts.refresh) {
    try {
      const entry = JSON.parse(await readFile(file, 'utf8')) as Entry<T>;
      if (Date.now() - entry.at < ttl) return entry.value;
    } catch {
      // miss or stale, fall through and reload
    }
  }

  const value = await load();
  await mkdir(DIR, { recursive: true });
  await writeFile(file, JSON.stringify({ at: Date.now(), value } satisfies Entry<T>));
  return value;
}
