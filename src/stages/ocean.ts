import { withCache, type CacheOptions } from '../cache';
import { config } from '../config';
import { cleanDomain } from '../domain';
import { request } from '../http';
import type { Company } from '../types';

type OceanCompany = {
  domain?: string;
  name?: string;
};

type OceanResponse = {
  companies?: Array<{ company?: OceanCompany; relevance?: string }>;
};

export async function findLookalikes(
  seed: string,
  opts: { limit: number },
  cache: CacheOptions,
): Promise<Company[]> {
  const key = `ocean:${seed}:${opts.limit}`;
  const res = await withCache(key, () =>
    request<OceanResponse>('https://api.ocean.io/v3/search/companies', {
      method: 'POST',
      headers: { 'x-api-token': config.ocean.apiToken },
      body: { companiesFilters: { lookalikeDomains: [seed] }, size: opts.limit },
    }), cache);

  const rows = res.companies ?? [];
  const seen = new Set<string>([cleanDomain(seed)]);
  const out: Company[] = [];

  for (const row of rows) {
    const domain = cleanDomain(row.company?.domain ?? '');
    if (!domain || seen.has(domain)) continue;
    seen.add(domain);
    out.push({ domain, name: row.company?.name, grade: row.relevance });
  }

  return out.slice(0, opts.limit);
}
