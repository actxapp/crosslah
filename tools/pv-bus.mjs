// Monthly: LTA DataMall "Passenger Volume by Bus Stops" -> our stops only -> Supabase stop_volume (latest 3 months kept),
// then refresh the typical-week pattern that every estimate uses (see migration prior_from_lta).
// Runs in GitHub Actions (too heavy for the Worker's free CPU budget). No dependencies.
// Env: LTA_DATAMALL_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Optional: MONTH=YYYYMM (default: two months ago).
import { inflateRawSync } from 'node:zlib';

const { LTA_DATAMALL_KEY: KEY, SUPABASE_URL: URL_, SUPABASE_SERVICE_ROLE_KEY: SR } = process.env;
if (!KEY || !URL_ || !SR) throw new Error('LTA_DATAMALL_KEY, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 2);
const month = process.env.MONTH || `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

const rpc = async (fn, body) => {
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SR, authorization: `Bearer ${SR}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${fn} ${r.status} ${await r.text()}`);
  return r.json();
};

// 1. our stop codes
const codes = new Set((await rpc('crowd_targets', {})).map((t) => t.code));

// 2. the month's download link, then the zip
const meta = await fetch(`https://datamall2.mytransport.sg/ltaodataservice/PV/Bus?Date=${month}`, { headers: { AccountKey: KEY, accept: 'application/json' } });
if (!meta.ok) throw new Error(`PV/Bus ${meta.status}`);
const link = (await meta.json()).value?.[0]?.Link;
if (!link) throw new Error(`no file for ${month}`);
const zip = Buffer.from(await (await fetch(link)).arrayBuffer());

// 3. first file in the zip (local header: sig 0x04034b50; method 8 = deflate)
if (zip.readUInt32LE(0) !== 0x04034b50) throw new Error('not a zip');
const method = zip.readUInt16LE(8), nameLen = zip.readUInt16LE(26), extraLen = zip.readUInt16LE(28);
let size = zip.readUInt32LE(18);
const start = 30 + nameLen + extraLen;
if (size === 0) { // sizes in the central directory (data descriptor)
  const cd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  size = zip.readUInt32LE(cd + 20);
}
const raw = zip.subarray(start, start + size);
const csv = (method === 8 ? inflateRawSync(raw) : raw).toString('utf8');

// 4. YEAR_MONTH,DAY_TYPE,TIME_PER_HOUR,PT_TYPE,PT_CODE,TOTAL_TAP_IN_VOLUME,TOTAL_TAP_OUT_VOLUME
const [head, ...lines] = csv.trim().split(/\r?\n/);
const col = Object.fromEntries(head.split(',').map((h, i) => [h.trim(), i]));
const rows = [];
for (const line of lines) {
  const c = line.split(',');
  const code = c[col.PT_CODE].padStart(5, '0');
  if (!codes.has(code)) continue;
  rows.push({
    code, day_type: /WEEKDAY/i.test(c[col.DAY_TYPE]) ? 'weekday' : 'weekend', hour: Number(c[col.TIME_PER_HOUR]),
    in: Number(c[col.TOTAL_TAP_IN_VOLUME]), out: Number(c[col.TOTAL_TAP_OUT_VOLUME]),
  });
}
const n = await rpc('ingest_stop_volume', { p_month: month, p_rows: rows });
console.log(`${month}: ${n} rows for ${codes.size} stops`);
// 5. re-derive the typical-week pattern (hour shape per direction) from the last 3 loaded months
console.log(`typical-week pattern: ${await rpc('refresh_prior_shape', {})} hourly factors`);
