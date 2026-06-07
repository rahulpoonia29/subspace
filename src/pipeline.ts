import type { CacheOptions } from './cache';
import { mapPool } from './concurrency';
import { startDraft, type DraftSession } from './agent/copywriter';
import { findLookalikes } from './stages/ocean';
import { findDecisionMakers, resolveEmail } from './stages/prospeo';
import type { Company, Contact, Reporter, RunOptions } from './types';

export type RunResult = {
  seed: string;
  companies: Company[];
  contacts: Contact[];
  drafts: DraftSession[];
};

export async function buildOutreach(
  seed: string,
  options: RunOptions,
  reporter: Reporter,
): Promise<RunResult> {
  const cache: CacheOptions = { enabled: options.cache, refresh: options.refresh };

  const s1 = reporter.stage('Ocean.io  lookalike companies');
  const companies = await findLookalikes(seed, { limit: options.limit }, cache);
  s1.done(`${companies.length} companies`);

  const s2 = reporter.stage('Prospeo  decision makers');
  let seen2 = 0;
  const perCompany = await mapPool(companies, options.concurrency, async (company) => {
    const found = await findDecisionMakers(
      company.domain,
      { seniorities: options.seniorities, perDomain: options.perDomain, companyName: company.name },
      cache,
    ).catch(() => [] as Contact[]);
    s2.update(`${++seen2}/${companies.length}`);
    return found;
  });
  const contacts = dedupe(perCompany.flat());
  s2.done(`${contacts.length} unique contacts`);

  const s3 = reporter.stage('Prospeo  verified emails');
  let seen3 = 0;
  const resolved = await mapPool(contacts, options.concurrency, async (contact) => {
    const email = await resolveEmail(contact.personId, cache).catch(() => null);
    s3.update(`${++seen3}/${contacts.length}`);
    return email ? { ...contact, email } : null;
  });
  const reachable = resolved.filter((c): c is NonNullable<typeof c> => c !== null);
  s3.done(`${reachable.length} with verified email`);

  const s4 = reporter.stage('Copywriter  drafting emails');
  let seen4 = 0;
  const drafts = await mapPool(reachable, options.concurrency, async (contact) => {
    const draft = await startDraft(contact);
    s4.update(`${++seen4}/${reachable.length}`);
    return draft;
  });
  s4.done(`${drafts.length} drafts ready`);

  return { seed, companies, contacts: reachable, drafts };
}

function dedupe(contacts: Contact[]): Contact[] {
  const seen = new Set<string>();
  return contacts.filter((c) => {
    const key = c.linkedinUrl.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
