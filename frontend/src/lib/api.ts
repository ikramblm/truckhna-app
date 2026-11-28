export class ApiError extends Error {
  status: number;
  code: string;
  details?: { path: string; message: string }[];
  constructor(status: number, code: string, message?: string, details?: { path: string; message: string }[]) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type Opts = { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal };

/** Thin fetch wrapper: same-origin cookie session + CSRF header on every request. */
export async function api<T = any>(path: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'TRUCKhna', Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(`/api${path}`, {
    method: opts.method || (body ? 'POST' : 'GET'),
    headers, body, credentials: 'same-origin', signal: opts.signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data?.error || {};
    const err = new ApiError(res.status, e.code || 'NETWORK_ERROR', e.message, e.details);
    if (res.status === 402) window.dispatchEvent(new CustomEvent('th:subscription-required'));
    throw err;
  }
  return data as T;
}

export const qs = (o: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const img = (path?: string | null) => (path ? `/uploads/${path}` : '');
