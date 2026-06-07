type Options = {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  retries?: number;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function backoff(attempt: number) {
  return Math.round(500 * 2 ** attempt + Math.random() * 250);
}

function retryAfter(res: Response) {
  const h = res.headers.get('retry-after');
  if (!h) return null;
  const secs = Number(h);
  return Number.isFinite(secs) ? secs * 1000 : null;
}

export async function request<T>(url: string, opts: Options = {}): Promise<T> {
  const { method = 'GET', headers = {}, body, retries = 3 } = opts;
  let attempt = 0;
  while (true) {
    const res = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (res.ok) return (await res.json()) as T;

    const transient = res.status === 429 || res.status >= 500;
    if (transient && attempt < retries) {
      await sleep(retryAfter(res) ?? backoff(attempt));
      attempt++;
      continue;
    }

    const detail = await res.text().catch(() => '');
    throw new Error(`${method} ${url} failed ${res.status}: ${detail.slice(0, 200)}`);
  }
}
