// What the Privacy Notice promises about the database. Run against local Supabase: npm run test:privacy
import { execSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const st = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
const API: string = st.API_URL;
const ANON: string = st.ANON_KEY;
const db = new pg.Client({ connectionString: st.DB_URL });
// Reference data about infrastructure (bus stops, checkpoints, cameras) may hold positions. Nothing else may.
const REFERENCE = new Set(['places', 'stops', 'cameras']);

const anonRpc = (fn: string, body: unknown) =>
  fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${ANON}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });

let tables: string[] = [];
beforeAll(async () => {
  await db.connect();
  tables = (await db.query(`select tablename from pg_tables where schemaname = 'public'`)).rows.map((r) => r.tablename);
});
afterAll(() => db.end());

describe('privacy', () => {
  it('stores no raw coordinates or IPs', async () => {
    // 1. schema: no location / network-identity columns outside reference tables
    const cols = (await db.query(`select table_name, column_name, udt_name from information_schema.columns where table_schema = 'public'`)).rows;
    const bad = cols.filter((c) => !REFERENCE.has(c.table_name) && (
      /(^|_)(lat|lng|lon|latitude|longitude|coords?|geom|position|ip|ip_addr|user_agent|ua|fingerprint)($|_)/i.test(c.column_name) ||
      ['inet', 'cidr', 'point', 'geometry', 'geography'].includes(c.udt_name)));
    expect(bad).toEqual([]);

    // 2. behaviour: a batch carrying coordinates is rejected whole, nothing written
    const token = randomBytes(32).toString('base64url');
    await db.query(`select create_session($1, 1)`, [createHash('sha256').update(token).digest('hex')]);
    const id = randomUUID(), anon = randomUUID(); // a session sends one anonymous ID only
    const leak = await anonRpc('ingest_visits', { session_token: token, batch: [{ id, anon, zone: 'st_kranji_mrt', op: 'enter', at: Date.now(), lat: 1.4251723, lng: 103.7619712 }] });
    expect((await leak.json()).error).toBe('unexpected_fields');
    expect((await db.query(`select 1 from visits where id = $1`, [id])).rowCount).toBe(0);

    // 3. a valid visit stores only zone + times + buckets
    const ok = await anonRpc('ingest_visits', { session_token: token, batch: [{ id, anon, zone: 'st_kranji_mrt', op: 'enter', at: Date.now(), acc: 1 }] });
    expect((await ok.json()).ok).toBe(true);
    const row = (await db.query(`select * from visits where id = $1`, [id])).rows[0];
    expect(Object.keys(row).sort()).toEqual(['accuracy_bucket', 'anon_id', 'entered_at', 'exit_speed_bucket', 'exited_at', 'id', 'last_seen_at', 'rushed', 'zone_id']);

    // 4. no table outside reference data contains the coordinate we tried to send
    for (const t of tables.filter((t) => !REFERENCE.has(t))) {
      const hit = await db.query(`select 1 from public.${t} x where x::text ~ '1\\.4251723|103\\.7619712' limit 1`);
      expect(hit.rowCount, t).toBe(0);
    }
    await db.query(`delete from visits where id = $1`, [id]);

    // 5. a retired anonymous ID: its visits are deleted, it is never accepted again, and its session ends
    const vid = randomUUID();
    await anonRpc('ingest_visits', { session_token: token, batch: [{ id: vid, anon, zone: 'st_kranji_mrt', op: 'enter', at: Date.now() }] });
    expect((await (await anonRpc('retire_anon_id', { session_token: token, p_anon: anon })).json()).deleted).toBe(1);
    expect((await db.query(`select 1 from visits where anon_id = $1`, [anon])).rowCount).toBe(0);
    const token2 = randomBytes(32).toString('base64url');
    await db.query(`select create_session($1, 1)`, [createHash('sha256').update(token2).digest('hex')]);
    expect((await (await anonRpc('ingest_visits', { session_token: token, batch: [{ id: randomUUID(), anon: randomUUID(), zone: 'st_kranji_mrt', op: 'enter', at: Date.now() }] })).text())).toContain('invalid session');
    const again = await (await anonRpc('ingest_visits', { session_token: token2, batch: [{ id: randomUUID(), anon, zone: 'st_kranji_mrt', op: 'enter', at: Date.now() }] })).json();
    expect(again.skipped).toBe(1);
    expect((await db.query(`select 1 from visits where anon_id = $1`, [anon])).rowCount).toBe(0);
    await db.query(`delete from retired_ids where anon_id = $1`, [anon]);
  });

  it('publishes nothing about fewer than 5 people, and one session is one person', async () => {
    await db.query('begin');
    try { await db.query(readFileSync(new URL('./people-minimum.sql', import.meta.url), 'utf8')); } finally { await db.query('rollback'); }
  });

  it('the public key can call two functions only, and a new function starts private', async () => {
    await db.query('begin');
    try { await db.query(readFileSync(new URL('./functions-private.sql', import.meta.url), 'utf8')); } finally { await db.query('rollback'); }
  });

  it('the queue length: minutes from the colour shares, its switch and rate, and only the Worker may ask', async () => {
    await db.query('begin');
    try { await db.query(readFileSync(new URL('./road-queue.sql', import.meta.url), 'utf8')); } finally { await db.query('rollback'); }
  });
  it('the queue on every trip and its km: nothing new without the switches, a stretch not read is not clear (v1.8.0)', async () => {
    await db.query('begin');
    try { await db.query(readFileSync(new URL('./queue-every-trip.sql', import.meta.url), 'utf8')); } finally { await db.query('rollback'); }
  });
  it('long queues: the rate, whether the end is seen, the switch, and the recorded hours (v2.2.0)', async () => {
    await db.query('begin');
    try { await db.query(readFileSync(new URL('./long-queues.sql', import.meta.url), 'utf8')); } finally { await db.query('rollback'); }
  });
  it('made-up shared crossings cannot move the published times far', async () => {
    await db.query('begin');
    try { await db.query(readFileSync(new URL('./shared-data-safety.sql', import.meta.url), 'utf8')); } finally { await db.query('rollback'); }
  });

  it('anon role cannot read any table', async () => {
    const rels = (await db.query(`select c.relname, c.relkind, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','v','m')`)).rows;
    expect(rels.length).toBeGreaterThan(10);
    for (const r of rels) {
      if (r.relkind === 'r') expect(r.relrowsecurity, `RLS on ${r.relname}`).toBe(true);
      const priv = await db.query(`select has_table_privilege('anon', 'public.' || quote_ident($1), 'SELECT,INSERT,UPDATE,DELETE') p`, [r.relname]);
      expect(priv.rows[0].p, `anon privilege on ${r.relname}`).toBe(false);
      const res = await fetch(`${API}/rest/v1/${r.relname}?select=*&limit=1`, { headers: { apikey: ANON, authorization: `Bearer ${ANON}` } });
      expect(res.status, `GET ${r.relname}`).not.toBe(200);
    }
    // anon can call only ingest_visits and retire_anon_id
    const snap = await anonRpc('build_snapshot', {});
    expect(snap.status).not.toBe(200);
  });
});
