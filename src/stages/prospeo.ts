import { withCache, type CacheOptions } from '../cache';
import { config } from '../config';
import { request } from '../http';
import type { Contact } from '../types';

type Email = {
  revealed?: boolean;
  email?: string;
};

type Job = {
  current?: boolean;
  duration_in_months?: number;
};

type Person = {
  person_id?: string;
  first_name?: string;
  last_name?: string;
  current_job_title?: string;
  headline?: string;
  job_history?: Job[];
  linkedin_url?: string;
  email?: Email;
};

type Company = {
  name?: string;
  description?: string;
};

type SearchResponse = {
  results?: Array<{ person?: Person; company?: Company }>;
};

type EnrichResponse = {
  person?: Person;
};

const headers = () => ({ 'X-KEY': config.prospeo.apiKey });

export async function findDecisionMakers(
  domain: string,
  opts: { seniorities: string[]; perDomain: number; companyName?: string },
  cache: CacheOptions,
): Promise<Contact[]> {
  const key = `prospeo:${domain}:${opts.seniorities.join(',')}:${opts.perDomain}`;
  const res = await withCache(key, () =>
    request<SearchResponse>('https://api.prospeo.io/search-person', {
      method: 'POST',
      headers: headers(),
      body: {
        page: 1,
        filters: {
          company: { websites: { include: [domain] } },
          person_seniority: { include: opts.seniorities },
        },
      },
    }), cache);

  const rows = res.results ?? [];
  const contacts: Contact[] = [];

  for (const row of rows) {
    const p = row.person;
    if (!p?.person_id || !p.linkedin_url) continue;
    const first = p.first_name ?? '';
    const last = p.last_name ?? '';
    const current = p.job_history?.find((j) => j.current);
    contacts.push({
      firstName: first,
      lastName: last,
      fullName: `${first} ${last}`.trim() || 'there',
      title: p.current_job_title ?? '',
      linkedinUrl: p.linkedin_url,
      personId: p.person_id,
      companyDomain: domain,
      companyName: row.company?.name ?? opts.companyName,
      headline: p.headline,
      tenureYears: years(current?.duration_in_months),
      companyPitch: pitch(row.company?.description),
    });
    if (contacts.length >= opts.perDomain) break;
  }

  return contacts;
}

function years(months?: number) {
  if (!months || months < 12) return undefined;
  return Math.round(months / 12);
}

// The raw description is a few paragraphs; keep the first sentence or two as a hook.
function pitch(desc?: string) {
  if (!desc) return undefined;
  const text = desc.replace(/\s+/g, ' ').trim();
  if (text.length <= 220) return text;
  const cut = text.slice(0, 220);
  const stop = cut.lastIndexOf('. ');
  return (stop > 80 ? cut.slice(0, stop + 1) : cut).trim();
}

// Search only returns masked emails, so reveal the real address per person.
export async function resolveEmail(personId: string, cache: CacheOptions): Promise<string | null> {
  const res = await withCache(`prospeo-email:${personId}`, () =>
    request<EnrichResponse>('https://api.prospeo.io/enrich-person', {
      method: 'POST',
      headers: headers(),
      body: { data: { person_id: personId }, only_verified_email: true },
    }), cache);

  const email = res.person?.email;
  if (email?.revealed && email.email) return email.email;
  return null;
}
