// Local defaults (supabase start + wrangler dev). Override with env vars to target staging.
import { execSync } from 'node:child_process';

function localKeys(): { url: string; service: string; anon: string } {
  try {
    const j = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    return { url: j.API_URL, service: j.SERVICE_ROLE_KEY, anon: j.ANON_KEY };
  } catch {
    return { url: 'http://127.0.0.1:54321', service: '', anon: '' };
  }
}
const local = process.env.SUPABASE_SERVICE_ROLE_KEY ? null : localKeys();
export const SUPABASE_URL = process.env.SUPABASE_URL ?? local?.url ?? 'http://127.0.0.1:54321';
export const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? local?.service ?? '';
export const ANON_KEY = process.env.SUPABASE_ANON_KEY ?? local?.anon ?? '';
export const WORKER_URL = process.env.WORKER_URL ?? 'http://127.0.0.1:8787';

export async function rpc<T>(fn: string, args: unknown = {}): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${fn}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}
export async function upsert(table: string, rows: unknown[]) {
  for (let i = 0; i < rows.length; i += 1000) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
      method: 'POST',
      headers: { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}`, 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(rows.slice(i, i + 1000)),
    });
    if (!res.ok) throw new Error(`${table}: ${res.status} ${await res.text()}`);
  }
}
