import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config';
import type { DraftSession } from './agent/copywriter';

const RUNS = 'runs';
const DRAFTS = 'drafts';

function stamp(seed: string) {
  const when = new Date().toISOString().replace(/[:.]/g, '-');
  return `${seed.replace(/[^a-z0-9.]/gi, '_')}-${when}`;
}

function slug(name: string) {
  return name.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'contact';
}

// One .eml per recipient, the same shape an inbox would show, ready to send by hand.
export async function saveDrafts(seed: string, drafts: DraftSession[]): Promise<string> {
  const dir = join(DRAFTS, stamp(seed));
  await mkdir(dir, { recursive: true });
  const fromName = config.brevo.senderName || 'Vocallabs';
  const fromEmail = config.brevo.senderEmail || 'outreach@vocallabs.ai';
  const date = new Date().toUTCString();

  for (const d of drafts) {
    const c = d.contact;
    const eml =
      `From: ${fromName} <${fromEmail}>\n` +
      `To: ${c.fullName} <${c.email}>\n` +
      `Subject: ${d.draft.subject}\n` +
      `Date: ${date}\n` +
      `Content-Type: text/plain; charset=utf-8\n\n` +
      `${d.draft.body}\n`;
    await writeFile(join(dir, slug(c.fullName) + '.eml'), eml);
  }
  return dir;
}

export async function saveRun(seed: string, payload: unknown): Promise<string> {
  await mkdir(RUNS, { recursive: true });
  const path = join(RUNS, stamp(seed) + '.json');
  await writeFile(path, JSON.stringify(payload, null, 2));
  return path;
}
