const str = (k: string, fallback = '') => process.env[k] ?? fallback;
const num = (k: string, fallback: number) => {
  const v = process.env[k];
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
};

export const config = {
  ocean: {
    apiToken: str('OCEAN_API_TOKEN'),
    limit: num('OCEAN_LIMIT', 10),
  },
  prospeo: {
    apiKey: str('PROSPEO_API_KEY'),
    seniorities: str('PROSPEO_SENIORITIES', 'C-Suite,Vice President')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    perDomain: num('PROSPEO_PER_DOMAIN', 3),
  },
  brevo: {
    apiKey: str('BREVO_API_KEY'),
    senderName: str('BREVO_SENDER_NAME'),
    senderEmail: str('BREVO_SENDER_EMAIL'),
  },
  gemini: {
    apiKey: str('GEMINI_API_KEY'),
    model: str('GEMINI_MODEL', 'gemini-flash-latest'),
  },
  run: {
    concurrency: num('CONCURRENCY', 4),
  },
};

export function requireEnv(keys: string[]) {
  const missing = keys.filter((k) => !process.env[k]);
  if (missing.length) {
    console.error('Missing required env vars: ' + missing.join(', '));
    console.error('Copy .env.example to .env and fill them in.');
    process.exit(1);
  }
}

export function brevoReady() {
  return Boolean(config.brevo.apiKey && config.brevo.senderEmail && config.brevo.senderName);
}
